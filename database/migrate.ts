import 'dotenv/config';
import { closeDatabasePool, ensureDatabaseSchema, isDatabaseConfigured, query } from '../src/server/db/database.ts';

async function runMigrations() {
  if (!isDatabaseConfigured()) {
    console.error(
      'ERROR: DATABASE_URL (or NETLIFY_DB_URL) is not set. Configure your PostgreSQL connection string before running migrations.',
    );
    process.exitCode = 1;
    return;
  }

  console.log('Running Entebbe Central Garage PostgreSQL schema & migrations...');
  await ensureDatabaseSchema();

  const applied = await query<{ id: string; applied_at_eat_iso: string }>(
    'SELECT id, applied_at_eat_iso FROM schema_migrations ORDER BY id ASC',
  );

  console.log('Database schema is up to date.');
  for (const row of applied.rows) {
    console.log(` - ${row.id} (applied: ${row.applied_at_eat_iso})`);
  }
}

runMigrations()
  .catch((err) => {
    console.error('Migration failed:', err);
    process.exitCode = 1;
  })
  .finally(async () => {
    await closeDatabasePool();
  });
