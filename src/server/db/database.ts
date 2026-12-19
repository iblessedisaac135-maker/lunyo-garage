import { AsyncLocalStorage } from 'node:async_hooks';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Pool, type PoolClient, type QueryResult, type QueryResultRow } from 'pg';

export interface QueryableDatabasePool {
  query<T extends QueryResultRow = QueryResultRow>(
    text: string,
    values?: unknown[],
  ): Promise<QueryResult<T>>;
  connect(): Promise<PoolClient>;
  end(): Promise<void>;
  totalCount?: number;
  idleCount?: number;
  waitingCount?: number;
}

interface RequestDbContext {
  pool: QueryableDatabasePool | null;
  skipSchemaSync: boolean;
}

const requestDbStorage = new AsyncLocalStorage<RequestDbContext>();

function resolveCurrentDir(): string {
  try {
    if (typeof __dirname === 'string' && __dirname) {
      return __dirname;
    }
  } catch {
    // Ignore when __dirname is not defined in ESM
  }
  try {
    if (typeof import.meta !== 'undefined' && import.meta.url) {
      return path.dirname(fileURLToPath(import.meta.url));
    }
  } catch {
    // Fallback below
  }
  return process.cwd();
}

export class DatabaseNotConfiguredError extends Error {
  constructor(
    message = 'PostgreSQL database is not configured yet. Please enable Netlify Database or set DATABASE_URL / NETLIFY_DB_URL in your environment variables.',
  ) {
    super(message);
    this.name = 'DatabaseNotConfiguredError';
  }
}

let poolInstance: Pool | null = null;
let schemaInitPromise: Promise<void> | null = null;
let customTestPool: Pool | null = null;

const CANDIDATE_DB_ENV_KEYS = [
  'NETLIFY_DB_URL',
  'DATABASE_URL',
  'NETLIFY_DATABASE_URL',
  'NETLIFY_DB_URL_UNPOOLED',
  'NETLIFY_DATABASE_URL_UNPOOLED',
  'POSTGRES_URL',
  'POSTGRES_PRISMA_URL',
  'POSTGRESQL_URL',
  'NEON_DATABASE_URL',
  'DATABASE_PRIVATE_URL',
  'PG_URL',
] as const;

const POSTGRES_URL_PATTERN = /^postgres(?:ql)?:\/\//i;

function sanitizeConnectionString(raw: string | undefined | null): string | null {
  if (!raw) return null;
  let cleaned = raw.trim();
  if (!cleaned || cleaned === 'MY_DATABASE_URL') {
    return null;
  }

  // Handle accidental copy-paste of `psql 'postgresql://...'` from Neon / Supabase dashboards
  if (/^psql\s+/i.test(cleaned)) {
    cleaned = cleaned.replace(/^psql\s+/i, '').trim();
  }

  if (
    (cleaned.startsWith("'") && cleaned.endsWith("'")) ||
    (cleaned.startsWith('"') && cleaned.endsWith('"'))
  ) {
    cleaned = cleaned.slice(1, -1).trim();
  }

  if (!cleaned || cleaned === 'MY_DATABASE_URL') {
    return null;
  }

  if (/^https?:\/\//i.test(cleaned)) {
    console.error(
      'Database configuration warning: an HTTP/Data API URL was provided instead of a PostgreSQL connection string (postgresql://...).',
    );
    return null;
  }

  if (!POSTGRES_URL_PATTERN.test(cleaned)) {
    console.error(
      'Database configuration warning: connection string does not start with postgres:// or postgresql://.',
    );
    return null;
  }

  return cleaned;
}

function readNetlifyRuntimeEnv(key: string): string | undefined {
  try {
    const netlifyGlobal = (
      globalThis as { Netlify?: { env?: { get?: (name: string) => string | undefined } } }
    ).Netlify;
    const value = netlifyGlobal?.env?.get?.(key);
    return typeof value === 'string' ? value : undefined;
  } catch {
    return undefined;
  }
}

export function resolveDatabaseConnectionString(): string | null {
  for (const key of CANDIDATE_DB_ENV_KEYS) {
    const fromRuntime = sanitizeConnectionString(readNetlifyRuntimeEnv(key));
    if (fromRuntime) {
      return fromRuntime;
    }

    const fromProcess = sanitizeConnectionString(process.env[key]);
    if (fromProcess) {
      return fromProcess;
    }
  }

  return null;
}

function resolveConnectionString(): string | null {
  return resolveDatabaseConnectionString();
}

function resolveSslOption(connectionString: string): false | { rejectUnauthorized: boolean } {
  try {
    const parsed = new URL(connectionString);
    const sslMode = parsed.searchParams.get('sslmode')?.toLowerCase();
    const host = parsed.hostname.toLowerCase();

    if (sslMode === 'disable') {
      return false;
    }
    if (host === 'localhost' || host === '127.0.0.1' || host === '::1') {
      return sslMode === 'require' ? { rejectUnauthorized: true } : false;
    }
    if (sslMode === 'no-verify') {
      return { rejectUnauthorized: false };
    }
    return { rejectUnauthorized: true };
  } catch {
    return { rejectUnauthorized: true };
  }
}

export class DatabaseTemporarilyUnavailableError extends Error {
  readonly causeError?: unknown;

  constructor(
    message = 'Our database is waking up or temporarily busy. Please try again in a few seconds.',
    causeError?: unknown,
  ) {
    super(message);
    this.name = 'DatabaseTemporarilyUnavailableError';
    this.causeError = causeError;
  }
}

const TRANSIENT_PG_CODES = new Set([
  '08000',
  '08001',
  '08003',
  '08004',
  '08006',
  '08007',
  '08P01',
  '40001',
  '53300',
  '57P01',
  '57P02',
  '57P03',
]);

const TRANSIENT_NET_CODES = new Set([
  'ECONNRESET',
  'ECONNREFUSED',
  'ETIMEDOUT',
  'EPIPE',
  'ENOTFOUND',
  'EAI_AGAIN',
  'EHOSTUNREACH',
  'ENETUNREACH',
]);

export function isTransientDatabaseError(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false;
  const code = String((error as { code?: unknown }).code ?? '').toUpperCase();
  if (TRANSIENT_PG_CODES.has(code) || TRANSIENT_NET_CODES.has(code)) {
    return true;
  }
  const msg = error instanceof Error ? error.message.toLowerCase() : '';
  return (
    msg.includes('connection terminated') ||
    msg.includes('timeout expired') ||
    msg.includes('query read timeout') ||
    msg.includes('connection timeout') ||
    msg.includes('client has encountered a connection error') ||
    msg.includes('the database system is starting up') ||
    msg.includes('terminating connection due to administrator command') ||
    msg.includes('sorry, too many clients already') ||
    msg.includes('remaining connection slots are reserved')
  );
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function resetBrokenPool(): void {
  if (!poolInstance) return;
  const stalePool = poolInstance;
  poolInstance = null;
  stalePool.end().catch(() => {
    // Ignore errors when closing an already-broken pool
  });
}

function resolveSchemaSqlPath(): string {
  const currentDir = resolveCurrentDir();
  const candidates = [
    path.resolve(process.cwd(), 'database', 'schema.postgres.sql'),
    path.resolve(currentDir, '..', 'database', 'schema.postgres.sql'),
    path.resolve(currentDir, '..', '..', 'database', 'schema.postgres.sql'),
    path.resolve(currentDir, '..', '..', '..', 'database', 'schema.postgres.sql'),
    '/var/task/database/schema.postgres.sql',
  ];

  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) {
      return candidate;
    }
  }

  throw new Error('Could not locate database/schema.postgres.sql');
}

function resolveMigrationSqlPaths(): string[] {
  const currentDir = resolveCurrentDir();
  const dirCandidates = [
    path.resolve(process.cwd(), 'database', 'migrations'),
    path.resolve(currentDir, '..', 'database', 'migrations'),
    path.resolve(currentDir, '..', '..', 'database', 'migrations'),
    path.resolve(currentDir, '..', '..', '..', 'database', 'migrations'),
    '/var/task/database/migrations',
  ];

  for (const dir of dirCandidates) {
    if (fs.existsSync(dir)) {
      return fs
        .readdirSync(dir)
        .filter((file) => file.endsWith('.sql'))
        .sort()
        .map((file) => path.join(dir, file));
    }
  }

  return [];
}

export function runWithRequestDatabasePool<T>(
  pool: QueryableDatabasePool | null,
  fn: () => Promise<T>,
  options?: { skipSchemaSync?: boolean },
): Promise<T> {
  return requestDbStorage.run(
    {
      pool,
      skipSchemaSync: options?.skipSchemaSync ?? true,
    },
    fn,
  );
}

export function isDatabaseConfigured(): boolean {
  const ctx = requestDbStorage.getStore();
  if (ctx?.pool) return true;
  return customTestPool !== null || resolveConnectionString() !== null;
}

export function getPool(): QueryableDatabasePool {
  const ctx = requestDbStorage.getStore();
  if (ctx?.pool) {
    return ctx.pool;
  }

  if (customTestPool) {
    return customTestPool;
  }

  if (poolInstance) {
    return poolInstance;
  }

  const connectionString = resolveConnectionString();
  if (!connectionString) {
    throw new DatabaseNotConfiguredError();
  }

  const isServerless = Boolean(
    process.env.VERCEL || process.env.NETLIFY || process.env.AWS_LAMBDA_FUNCTION_NAME,
  );

  const pool = new Pool({
    connectionString,
    ssl: resolveSslOption(connectionString),
    max: isServerless ? 3 : 8,
    idleTimeoutMillis: isServerless ? 10_000 : 30_000,
    connectionTimeoutMillis: 10_000,
    query_timeout: 12_000,
    statement_timeout: 12_000,
    allowExitOnIdle: isServerless,
  });

  pool.on('error', (err) => {
    console.error('PostgreSQL pool idle error (resetting pool):', err?.message || err);
    if (poolInstance === pool) {
      resetBrokenPool();
    }
  });

  poolInstance = pool;
  return pool;
}

async function runSchemaSyncOnce(): Promise<void> {
  const pool = getPool();
  const migrationPaths = resolveMigrationSqlPaths();
  let client: PoolClient | null = null;

  try {
    client = await pool.connect();

    // Fast path: skip advisory lock & 50+ DDL statements when core tables + all migrations exist
    const quickCheck = await client.query<{
      has_users: boolean;
      has_migrations: boolean;
    }>(
      `SELECT
        to_regclass('public.users') IS NOT NULL AS has_users,
        to_regclass('public.schema_migrations') IS NOT NULL AS has_migrations`,
    );

    const hasUsers = Boolean(quickCheck.rows[0]?.has_users);
    const hasMigrations = Boolean(quickCheck.rows[0]?.has_migrations);

    if (hasUsers && hasMigrations) {
      const appliedQuick = await client.query<{ id: string }>('SELECT id FROM schema_migrations');
      const appliedSet = new Set(appliedQuick.rows.map((r) => r.id));
      const pendingMigrations = migrationPaths.filter(
        (p) => !appliedSet.has(path.basename(p, '.sql')),
      );
      if (pendingMigrations.length === 0) {
        return;
      }
    }

    const schemaSql = fs.readFileSync(resolveSchemaSqlPath(), 'utf8');

    await client.query('BEGIN');
    // Advisory lock prevents race conditions when concurrent serverless cold starts run DDL
    await client.query('SELECT pg_advisory_xact_lock(74829103)');

    const lockCheck = await client.query<{
      has_users: boolean;
      has_migrations: boolean;
    }>(
      `SELECT
        to_regclass('public.users') IS NOT NULL AS has_users,
        to_regclass('public.schema_migrations') IS NOT NULL AS has_migrations`,
    );

    if (!lockCheck.rows[0]?.has_users || !lockCheck.rows[0]?.has_migrations) {
      await client.query(schemaSql);
    }

    const appliedMigrationIds = new Set<string>();
    const migrationTableCheck = await client.query<{ exists: string | null }>(
      "SELECT to_regclass('public.schema_migrations')::text AS exists",
    );
    if (migrationTableCheck.rows[0]?.exists) {
      const appliedRes = await client.query<{ id: string }>('SELECT id FROM schema_migrations');
      for (const row of appliedRes.rows) {
        appliedMigrationIds.add(row.id);
      }
    }

    for (const migrationPath of migrationPaths) {
      const migrationId = path.basename(migrationPath, '.sql');
      if (appliedMigrationIds.has(migrationId)) {
        continue;
      }
      const migrationSql = fs.readFileSync(migrationPath, 'utf8');
      if (migrationSql.trim()) {
        await client.query(migrationSql);
      }
    }
    await client.query('COMMIT');
  } catch (error) {
    if (client) {
      try {
        await client.query('ROLLBACK');
      } catch {
        // Ignore rollback failure if transaction already aborted
      }
    }
    throw error;
  } finally {
    client?.release();
  }
}

export async function ensureDatabaseSchema(): Promise<void> {
  const ctx = requestDbStorage.getStore();
  if (ctx?.skipSchemaSync) {
    return;
  }

  if (schemaInitPromise) {
    return schemaInitPromise;
  }

  schemaInitPromise = (async () => {
    try {
      await runSchemaSyncOnce();
    } catch (firstError) {
      if (firstError instanceof DatabaseNotConfiguredError) {
        schemaInitPromise = null;
        throw firstError;
      }
      if (isTransientDatabaseError(firstError)) {
        console.warn(
          'Transient PostgreSQL error during schema verification; resetting pool and retrying once:',
          firstError instanceof Error ? firstError.message : firstError,
        );
        resetBrokenPool();
        await sleep(350);
        try {
          await runSchemaSyncOnce();
          return;
        } catch (retryError) {
          schemaInitPromise = null;
          if (isTransientDatabaseError(retryError)) {
            throw new DatabaseTemporarilyUnavailableError(undefined, retryError);
          }
          throw retryError;
        }
      }
      schemaInitPromise = null;
      throw firstError;
    }
  })();

  return schemaInitPromise;
}

export async function query<T extends QueryResultRow = QueryResultRow>(
  sql: string,
  params: unknown[] = [],
): Promise<QueryResult<T>> {
  await ensureDatabaseSchema();

  for (let attempt = 1; attempt <= 2; attempt += 1) {
    try {
      const pool = getPool();
      return await pool.query<T>(sql, params);
    } catch (error) {
      if (error instanceof DatabaseNotConfiguredError) {
        throw error;
      }
      if (isTransientDatabaseError(error)) {
        resetBrokenPool();
        if (attempt < 2) {
          console.warn(
            'Transient PostgreSQL query error; resetting pool and retrying once:',
            error instanceof Error ? error.message : error,
          );
          await sleep(250);
          continue;
        }
        throw new DatabaseTemporarilyUnavailableError(undefined, error);
      }
      throw error;
    }
  }

  throw new DatabaseTemporarilyUnavailableError();
}

export async function queryOne<T extends QueryResultRow = QueryResultRow>(
  sql: string,
  params: unknown[] = [],
): Promise<T | null> {
  const result = await query<T>(sql, params);
  return result.rows[0] ?? null;
}

export async function runInTransaction<T>(
  fn: (client: PoolClient) => Promise<T>,
): Promise<T> {
  await ensureDatabaseSchema();

  let client: PoolClient | null = null;
  let begun = false;

  // Retry only during connection acquisition or BEGIN (before executing mutations)
  for (let attempt = 1; attempt <= 2; attempt += 1) {
    try {
      const pool = getPool();
      client = await pool.connect();
      await client.query('BEGIN');
      begun = true;
      break;
    } catch (error) {
      client?.release();
      client = null;
      begun = false;

      if (error instanceof DatabaseNotConfiguredError) {
        throw error;
      }
      if (isTransientDatabaseError(error)) {
        resetBrokenPool();
        if (attempt < 2) {
          console.warn(
            'Transient PostgreSQL transaction connect error; resetting pool and retrying once:',
            error instanceof Error ? error.message : error,
          );
          await sleep(250);
          continue;
        }
        throw new DatabaseTemporarilyUnavailableError(undefined, error);
      }
      throw error;
    }
  }

  if (!client || !begun) {
    throw new DatabaseTemporarilyUnavailableError();
  }

  try {
    const result = await fn(client);
    await client.query('COMMIT');
    return result;
  } catch (error) {
    try {
      await client.query('ROLLBACK');
    } catch {
      // Ignore rollback errors if transaction already aborted
    }
    if (isTransientDatabaseError(error)) {
      resetBrokenPool();
      throw new DatabaseTemporarilyUnavailableError(undefined, error);
    }
    throw error;
  } finally {
    client.release();
  }
}

export function isUniqueViolation(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false;
  const code = (error as { code?: unknown }).code;
  if (code === '23505') return true;
  const msg = error instanceof Error ? error.message : '';
  return msg.includes('duplicate key value violates unique constraint');
}

export function getDatabasePoolDiagnostics(): {
  configured: boolean;
  schemaInitialized: boolean;
  poolActive: boolean;
  totalCount: number;
  idleCount: number;
  waitingCount: number;
} {
  const ctx = requestDbStorage.getStore();
  if (ctx) {
    return {
      configured: ctx.pool !== null || resolveConnectionString() !== null,
      schemaInitialized: true,
      poolActive: ctx.pool !== null,
      totalCount: ctx.pool?.totalCount ?? 0,
      idleCount: ctx.pool?.idleCount ?? 0,
      waitingCount: ctx.pool?.waitingCount ?? 0,
    };
  }

  return {
    configured: isDatabaseConfigured(),
    schemaInitialized: schemaInitPromise !== null,
    poolActive: poolInstance !== null,
    totalCount: poolInstance?.totalCount ?? 0,
    idleCount: poolInstance?.idleCount ?? 0,
    waitingCount: poolInstance?.waitingCount ?? 0,
  };
}

export function setDatabasePoolForTesting(
  pool: Pool | null,
  options?: { resetSchemaInit?: boolean },
): void {
  customTestPool = pool;
  if (options?.resetSchemaInit !== false) {
    schemaInitPromise = null;
  }
}

export async function closeDatabasePool(): Promise<void> {
  if (poolInstance) {
    const toClose = poolInstance;
    poolInstance = null;
    schemaInitPromise = null;
    await toClose.end();
  }
}
