import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

const DATA_DIR = path.resolve(process.cwd(), 'data');
const DB_FILE = path.join(DATA_DIR, 'lunyo_garage.db');
const SCHEMA_FILE = path.resolve(process.cwd(), 'database', 'schema.sql');

let dbInstance: DatabaseSync | null = null;

export function getDatabase(): DatabaseSync {
  if (dbInstance) {
    return dbInstance;
  }

  fs.mkdirSync(DATA_DIR, { recursive: true });

  const db = new DatabaseSync(DB_FILE);
  db.exec('PRAGMA foreign_keys = ON;');
  db.exec('PRAGMA journal_mode = WAL;');
  db.exec('PRAGMA busy_timeout = 5000;');

  const schemaSql = fs.readFileSync(SCHEMA_FILE, 'utf8');
  db.exec(schemaSql);

  const userCols = db.prepare('PRAGMA table_info(users)').all() as Array<{ name: string }>;
  if (!userCols.some((col) => col.name === 'updated_at_eat_display')) {
    db.exec("ALTER TABLE users ADD COLUMN updated_at_eat_display TEXT NOT NULL DEFAULT ''");
    db.exec(
      "UPDATE users SET updated_at_eat_display = created_at_eat_display WHERE updated_at_eat_display = ''",
    );
  }

  const custCols = db.prepare('PRAGMA table_info(customers)').all() as Array<{ name: string }>;
  if (!custCols.some((col) => col.name === 'updated_at_eat_display')) {
    db.exec("ALTER TABLE customers ADD COLUMN updated_at_eat_display TEXT NOT NULL DEFAULT ''");
    db.exec(
      "UPDATE customers SET updated_at_eat_display = created_at_eat_display WHERE updated_at_eat_display = ''",
    );
  }

  dbInstance = db;
  return db;
}

export function runInTransaction<T>(fn: (db: DatabaseSync) => T): T {
  const db = getDatabase();
  db.exec('BEGIN IMMEDIATE;');
  try {
    const result = fn(db);
    db.exec('COMMIT;');
    return result;
  } catch (error) {
    try {
      db.exec('ROLLBACK;');
    } catch {
      // Ignore rollback errors if transaction already aborted
    }
    throw error;
  }
}
