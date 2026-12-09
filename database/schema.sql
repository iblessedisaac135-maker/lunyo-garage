-- Lunyo Garage Management System (LGMS)
-- Location: Lunyo, Entebbe, Uganda (near Kambarage / Nyerere Barracks)
-- Module 1: Customer Registration (FR-06) & Strict Data Isolation (FR-10)

PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  full_name TEXT NOT NULL CHECK (length(trim(full_name)) BETWEEN 2 AND 100),
  email TEXT NOT NULL UNIQUE,
  phone_e164 TEXT NOT NULL UNIQUE CHECK (phone_e164 GLOB '+2567[0-9][0-9][0-9][0-9][0-9][0-9][0-9][0-9]'),
  password_hash TEXT NOT NULL,
  -- Server-enforced role lock: self-registration can only create 'customer' accounts
  role TEXT NOT NULL DEFAULT 'customer' CHECK (role = 'customer'),
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'suspended')),
  created_at_eat_iso TEXT NOT NULL,
  created_at_eat_display TEXT NOT NULL,
  updated_at_eat_iso TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS customers (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  account_code TEXT NOT NULL UNIQUE,
  user_id INTEGER NOT NULL UNIQUE,
  full_name TEXT NOT NULL CHECK (length(trim(full_name)) BETWEEN 2 AND 100),
  phone_e164 TEXT NOT NULL UNIQUE,
  email TEXT NOT NULL UNIQUE,
  home_area TEXT DEFAULT NULL,
  created_at_eat_iso TEXT NOT NULL,
  created_at_eat_display TEXT NOT NULL,
  updated_at_eat_iso TEXT NOT NULL,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS vehicles (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  customer_id INTEGER NOT NULL,
  plate_number TEXT NOT NULL,
  make_model TEXT NOT NULL,
  vehicle_year INTEGER,
  notes TEXT,
  created_at_eat_iso TEXT NOT NULL,
  created_at_eat_display TEXT NOT NULL,
  FOREIGN KEY (customer_id) REFERENCES customers(id) ON DELETE CASCADE,
  UNIQUE (customer_id, plate_number)
);

CREATE TABLE IF NOT EXISTS service_history (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  customer_id INTEGER NOT NULL,
  vehicle_id INTEGER,
  service_type TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'Scheduled' CHECK (status IN ('Scheduled', 'In Progress', 'Completed', 'Cancelled')),
  summary TEXT NOT NULL,
  recorded_at_eat_iso TEXT NOT NULL,
  recorded_at_eat_display TEXT NOT NULL,
  FOREIGN KEY (customer_id) REFERENCES customers(id) ON DELETE CASCADE,
  FOREIGN KEY (vehicle_id) REFERENCES vehicles(id) ON DELETE SET NULL
);

CREATE TABLE IF NOT EXISTS sessions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL,
  customer_id INTEGER NOT NULL,
  token_hash TEXT NOT NULL UNIQUE,
  expires_at_ms INTEGER NOT NULL,
  created_at_eat_iso TEXT NOT NULL,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  FOREIGN KEY (customer_id) REFERENCES customers(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS audit_logs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  actor_user_id INTEGER,
  target_customer_id INTEGER,
  action TEXT NOT NULL,
  details TEXT NOT NULL,
  ip_address TEXT,
  occurred_at_eat_iso TEXT NOT NULL,
  occurred_at_eat_display TEXT NOT NULL,
  FOREIGN KEY (actor_user_id) REFERENCES users(id) ON DELETE SET NULL
);

CREATE INDEX IF NOT EXISTS idx_users_phone_e164 ON users(phone_e164);
CREATE INDEX IF NOT EXISTS idx_users_email ON users(email);
CREATE INDEX IF NOT EXISTS idx_customers_user_id ON customers(user_id);
CREATE INDEX IF NOT EXISTS idx_vehicles_customer_id ON vehicles(customer_id);
CREATE INDEX IF NOT EXISTS idx_service_history_customer_id ON service_history(customer_id);
CREATE INDEX IF NOT EXISTS idx_sessions_token_hash ON sessions(token_hash);
CREATE INDEX IF NOT EXISTS idx_audit_logs_target_customer ON audit_logs(target_customer_id);
