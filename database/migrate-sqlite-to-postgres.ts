import 'dotenv/config';
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { ensureDatabaseSchema, getPool, closeDatabasePool } from '../src/server/db/database.ts';

/**
 * Optional one-time migration helper to copy any existing local SQLite rows
 * into PostgreSQL safely and idempotently without modifying the SQLite database.
 *
 * Usage: DATABASE_URL="postgresql://..." npx tsx database/migrate-sqlite-to-postgres.ts
 */
async function migrateSqliteToPostgres() {
  const sqliteFile = path.resolve(process.cwd(), 'data', 'lunyo_garage.db');
  if (!fs.existsSync(sqliteFile)) {
    console.log('No local SQLite file found at data/lunyo_garage.db. Nothing to copy.');
    await ensureDatabaseSchema();
    console.log('PostgreSQL schema verified.');
    await closeDatabasePool();
    return;
  }

  await ensureDatabaseSchema();
  const sqlite = new DatabaseSync(sqliteFile, { readOnly: true });
  const pool = getPool();
  const client = await pool.connect();

  try {
    await client.query('BEGIN');

    const copyTable = async (
      tableName: string,
      columns: string[],
      conflictClause = 'ON CONFLICT DO NOTHING',
    ) => {
      const existsRow = sqlite
        .prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = ?")
        .get(tableName) as { name?: string } | undefined;
      if (!existsRow) return 0;

      const rows = sqlite.prepare(`SELECT ${columns.join(', ')} FROM ${tableName}`).all() as Array<
        Record<string, unknown>
      >;
      for (const row of rows) {
        const placeholders = columns.map((_, idx) => `$${idx + 1}`).join(', ');
        const values = columns.map((col) => row[col] ?? null);
        await client.query(
          `INSERT INTO ${tableName} (${columns.join(', ')}) VALUES (${placeholders}) ${conflictClause}`,
          values,
        );
      }

      if (columns.includes('id')) {
        await client.query(
          `SELECT setval(pg_get_serial_sequence('${tableName}', 'id'), COALESCE((SELECT MAX(id) FROM ${tableName}), 1), true)`,
        );
      }
      return rows.length;
    };

    const counts = {
      users: await copyTable('users', [
        'id',
        'full_name',
        'email',
        'phone_e164',
        'password_hash',
        'role',
        'status',
        'created_at_eat_iso',
        'created_at_eat_display',
        'updated_at_eat_iso',
        'updated_at_eat_display',
      ]),
      customers: await copyTable('customers', [
        'id',
        'account_code',
        'user_id',
        'full_name',
        'phone_e164',
        'email',
        'home_area',
        'created_at_eat_iso',
        'created_at_eat_display',
        'updated_at_eat_iso',
        'updated_at_eat_display',
      ]),
      vehicles: await copyTable('vehicles', [
        'id',
        'customer_id',
        'plate_number',
        'make_model',
        'vehicle_year',
        'notes',
        'created_at_eat_iso',
        'created_at_eat_display',
      ]),
      service_requests: await copyTable('service_requests', [
        'id',
        'customer_id',
        'vehicle_id',
        'service_type',
        'description',
        'status',
        'created_at_eat_iso',
        'created_at_eat_display',
      ]),
      appointment_requests: await copyTable('appointment_requests', [
        'id',
        'customer_id',
        'vehicle_id',
        'preferred_date',
        'preferred_time',
        'reason',
        'status',
        'created_at_eat_iso',
        'created_at_eat_display',
      ]),
      repair_jobs: await copyTable('repair_jobs', [
        'id',
        'customer_id',
        'vehicle_id',
        'job_code',
        'title',
        'diagnosis_notes',
        'status',
        'updated_at_eat_iso',
        'updated_at_eat_display',
      ]),
      service_history: await copyTable('service_history', [
        'id',
        'customer_id',
        'vehicle_id',
        'service_type',
        'status',
        'summary',
        'recorded_at_eat_iso',
        'recorded_at_eat_display',
      ]),
      sessions: await copyTable('sessions', [
        'id',
        'user_id',
        'customer_id',
        'token_hash',
        'expires_at_ms',
        'created_at_eat_iso',
      ]),
      email_change_requests: await copyTable('email_change_requests', [
        'id',
        'user_id',
        'customer_id',
        'current_email',
        'pending_email',
        'token_hash',
        'expires_at_ms',
        'verified_at_eat_iso',
        'created_at_eat_iso',
        'created_at_eat_display',
      ]),
      password_reset_tokens: await copyTable('password_reset_tokens', [
        'id',
        'user_id',
        'customer_id',
        'channel',
        'identifier_masked',
        'token_hash',
        'status',
        'expires_at_ms',
        'expires_at_eat_display',
        'used_at_eat_iso',
        'used_at_eat_display',
        'requested_ip',
        'created_at_eat_iso',
        'created_at_eat_display',
      ]),
      audit_logs: await copyTable('audit_logs', [
        'id',
        'actor_user_id',
        'target_customer_id',
        'action',
        'details',
        'ip_address',
        'occurred_at_eat_iso',
        'occurred_at_eat_display',
      ]),
    };

    await client.query('COMMIT');
    console.log('SQLite -> PostgreSQL migration completed:', counts);
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
    sqlite.close();
    await closeDatabasePool();
  }
}

migrateSqliteToPostgres().catch((err) => {
  console.error('Migration failed:', err);
  process.exit(1);
});
