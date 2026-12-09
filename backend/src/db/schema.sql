PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS branches (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  city TEXT NOT NULL,
  region TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS customers (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  segment TEXT NOT NULL CHECK (segment IN ('Retail', 'SME', 'Corporate')),
  branch_id TEXT NOT NULL REFERENCES branches(id),
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS onboarding_applications (
  id TEXT PRIMARY KEY,
  customer_id TEXT NOT NULL REFERENCES customers(id),
  branch_id TEXT NOT NULL REFERENCES branches(id),
  segment TEXT NOT NULL CHECK (segment IN ('Retail', 'SME', 'Corporate')),
  status TEXT NOT NULL CHECK (status IN ('approved', 'rejected', 'pending')),
  submitted_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS transactions (
  id TEXT PRIMARY KEY,
  customer_id TEXT NOT NULL REFERENCES customers(id),
  amount REAL NOT NULL CHECK (amount >= 0),
  type TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_customers_branch ON customers(branch_id);
CREATE INDEX IF NOT EXISTS idx_applications_customer ON onboarding_applications(customer_id);
CREATE INDEX IF NOT EXISTS idx_applications_branch_date ON onboarding_applications(branch_id, submitted_at);
CREATE INDEX IF NOT EXISTS idx_transactions_customer_date ON transactions(customer_id, created_at);
