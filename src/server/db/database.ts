import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { getConnectionString as getNetlifyDatabaseUrl } from '@netlify/database';
import { Pool, type PoolClient, type QueryResult, type QueryResultRow } from 'pg';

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

function resolveConnectionString(): string | null {
  try {
    const netlifyDbUrl = sanitizeConnectionString(getNetlifyDatabaseUrl());
    if (netlifyDbUrl) {
      return netlifyDbUrl;
    }
  } catch {
    // @netlify/database throws MissingDatabaseConnectionError when NETLIFY_DB_URL is not set
  }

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

function resolveSchemaSqlPath(): string {
  const currentDir = resolveCurrentDir();
  const candidates = [
    path.resolve(process.cwd(), 'database', 'schema.postgres.sql'),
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

export function isDatabaseConfigured(): boolean {
  return customTestPool !== null || resolveConnectionString() !== null;
}

export function getPool(): Pool {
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

  const pool = new Pool({
    connectionString,
    ssl: resolveSslOption(connectionString),
    max: 5,
    idleTimeoutMillis: 10_000,
    connectionTimeoutMillis: 12_000,
  });

  pool.on('error', (err) => {
    console.error('Unexpected PostgreSQL pool error:', err);
  });

  poolInstance = pool;
  return pool;
}

export async function ensureDatabaseSchema(): Promise<void> {
  if (schemaInitPromise) {
    return schemaInitPromise;
  }

  schemaInitPromise = (async () => {
    let client: PoolClient | null = null;
    try {
      const pool = getPool();
      const schemaSql = fs.readFileSync(resolveSchemaSqlPath(), 'utf8');
      const migrationPaths = resolveMigrationSqlPaths();
      client = await pool.connect();

      await client.query('BEGIN');
      // Advisory lock prevents race conditions when concurrent serverless cold starts run DDL
      await client.query('SELECT pg_advisory_xact_lock(74829103)');
      await client.query(schemaSql);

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
      schemaInitPromise = null;
      throw error;
    } finally {
      client?.release();
    }
  })();

  return schemaInitPromise;
}

export async function query<T extends QueryResultRow = QueryResultRow>(
  sql: string,
  params: unknown[] = [],
): Promise<QueryResult<T>> {
  await ensureDatabaseSchema();
  const pool = getPool();
  return pool.query<T>(sql, params);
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
  const pool = getPool();
  const client = await pool.connect();

  try {
    await client.query('BEGIN');
    const result = await fn(client);
    await client.query('COMMIT');
    return result;
  } catch (error) {
    try {
      await client.query('ROLLBACK');
    } catch {
      // Ignore rollback errors if transaction already aborted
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
