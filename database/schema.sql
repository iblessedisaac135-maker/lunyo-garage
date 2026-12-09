-- Lunyo Garage Management System (LGMS)
-- Location: Lunyo, Entebbe, Uganda (near Kambarage / Nyerere Barracks)
-- Functional Requirements: FR-06 (Customer Registration), FR-08 (Customer Profile), FR-10 (Customer Data Protection & Record Ownership)

PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  full_name TEXT NOT NULL CHECK (length(trim(full_name)) BETWEEN 2 AND 100),
  email TEXT NOT NULL UNIQUE,
  phone_e164 TEXT NOT NULL UNIQUE CHECK (phone_e164 GLOB '+[1-9]*'),
  password_hash TEXT NOT NULL,
  -- Supports preserved staff/admin roles while self-registration hardcodes 'customer' on server
  role TEXT NOT NULL DEFAULT 'customer' CHECK (role IN ('customer', 'staff', 'admin')),
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'suspended')),
  created_at_eat_iso TEXT NOT NULL,
  created_at_eat_display TEXT NOT NULL,
  updated_at_eat_iso TEXT NOT NULL,
  updated_at_eat_display TEXT NOT NULL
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
  updated_at_eat_display TEXT NOT NULL,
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

CREATE TABLE IF NOT EXISTS service_requests (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  customer_id INTEGER NOT NULL,
  vehicle_id INTEGER,
  service_type TEXT NOT NULL,
  description TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'Submitted' CHECK (status IN ('Submitted', 'Reviewed', 'Approved', 'Cancelled')),
  created_at_eat_iso TEXT NOT NULL,
  created_at_eat_display TEXT NOT NULL,
  FOREIGN KEY (customer_id) REFERENCES customers(id) ON DELETE CASCADE,
  FOREIGN KEY (vehicle_id) REFERENCES vehicles(id) ON DELETE SET NULL
);

CREATE TABLE IF NOT EXISTS appointment_requests (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  customer_id INTEGER NOT NULL,
  vehicle_id INTEGER,
  preferred_date TEXT NOT NULL,
  preferred_time TEXT NOT NULL,
  reason TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'Pending' CHECK (status IN ('Pending', 'Confirmed', 'Rescheduled', 'Cancelled')),
  created_at_eat_iso TEXT NOT NULL,
  created_at_eat_display TEXT NOT NULL,
  FOREIGN KEY (customer_id) REFERENCES customers(id) ON DELETE CASCADE,
  FOREIGN KEY (vehicle_id) REFERENCES vehicles(id) ON DELETE SET NULL
);

CREATE TABLE IF NOT EXISTS repair_jobs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  customer_id INTEGER NOT NULL,
  vehicle_id INTEGER,
  job_code TEXT NOT NULL UNIQUE,
  title TEXT NOT NULL,
  diagnosis_notes TEXT,
  status TEXT NOT NULL DEFAULT 'Open' CHECK (status IN ('Open', 'In Progress', 'Completed', 'Delivered')),
  updated_at_eat_iso TEXT NOT NULL,
  updated_at_eat_display TEXT NOT NULL,
  FOREIGN KEY (customer_id) REFERENCES customers(id) ON DELETE CASCADE,
  FOREIGN KEY (vehicle_id) REFERENCES vehicles(id) ON DELETE SET NULL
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
  customer_id INTEGER,
  token_hash TEXT NOT NULL UNIQUE,
  expires_at_ms INTEGER NOT NULL,
  created_at_eat_iso TEXT NOT NULL,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  FOREIGN KEY (customer_id) REFERENCES customers(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS email_change_requests (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL,
  customer_id INTEGER NOT NULL,
  current_email TEXT NOT NULL,
  pending_email TEXT NOT NULL,
  token_hash TEXT NOT NULL UNIQUE,
  expires_at_ms INTEGER NOT NULL,
  verified_at_eat_iso TEXT DEFAULT NULL,
  created_at_eat_iso TEXT NOT NULL,
  created_at_eat_display TEXT NOT NULL,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  FOREIGN KEY (customer_id) REFERENCES customers(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS password_reset_tokens (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL,
  customer_id INTEGER,
  channel TEXT NOT NULL CHECK (channel IN ('email', 'phone')),
  identifier_masked TEXT NOT NULL,
  token_hash TEXT NOT NULL UNIQUE,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'used', 'revoked')),
  expires_at_ms INTEGER NOT NULL,
  expires_at_eat_display TEXT NOT NULL,
  used_at_eat_iso TEXT DEFAULT NULL,
  used_at_eat_display TEXT DEFAULT NULL,
  requested_ip TEXT,
  created_at_eat_iso TEXT NOT NULL,
  created_at_eat_display TEXT NOT NULL,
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
CREATE INDEX IF NOT EXISTS idx_service_requests_customer_id ON service_requests(customer_id);
CREATE INDEX IF NOT EXISTS idx_appointment_requests_customer_id ON appointment_requests(customer_id);
CREATE INDEX IF NOT EXISTS idx_repair_jobs_customer_id ON repair_jobs(customer_id);
CREATE INDEX IF NOT EXISTS idx_service_history_customer_id ON service_history(customer_id);
CREATE INDEX IF NOT EXISTS idx_sessions_token_hash ON sessions(token_hash);
CREATE INDEX IF NOT EXISTS idx_email_change_user_id ON email_change_requests(user_id);
CREATE INDEX IF NOT EXISTS idx_email_change_token_hash ON email_change_requests(token_hash);
CREATE INDEX IF NOT EXISTS idx_password_reset_token_hash ON password_reset_tokens(token_hash);
CREATE INDEX IF NOT EXISTS idx_password_reset_user_id ON password_reset_tokens(user_id);
CREATE INDEX IF NOT EXISTS idx_audit_logs_target_customer ON audit_logs(target_customer_id);
