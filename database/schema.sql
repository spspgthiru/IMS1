-- database/schema.sql

PRAGMA foreign_keys = ON;

-- Roles master
CREATE TABLE IF NOT EXISTS roles (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL UNIQUE,
    description TEXT,
    permissions TEXT,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- Departments
CREATE TABLE IF NOT EXISTS departments (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL UNIQUE,
    code TEXT,
    is_active INTEGER DEFAULT 1,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- Users
CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    username TEXT NOT NULL UNIQUE,
    password_hash TEXT NOT NULL,
    full_name TEXT,
    email TEXT,
    department_id INTEGER,
    role_id INTEGER,
    is_active INTEGER DEFAULT 1,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (department_id) REFERENCES departments(id),
    FOREIGN KEY (role_id) REFERENCES roles(id)
);

-- Items
CREATE TABLE IF NOT EXISTS items (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    category TEXT,
    unit TEXT,
    min_quantity INTEGER DEFAULT 0,
    qr_code TEXT UNIQUE,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- NOTE: column has_serial added via application migration logic (handled in code)

-- table for individual units when serial tracking is enabled
CREATE TABLE IF NOT EXISTS item_units (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    item_id INTEGER NOT NULL,
    serial_number TEXT NOT NULL,
    status TEXT DEFAULT 'in_stock',
    issued_to TEXT,
    issued_date TEXT,
    reference TEXT,
    notes TEXT,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (item_id) REFERENCES items(id)
);

-- Stock
CREATE TABLE IF NOT EXISTS stock (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    item_id INTEGER NOT NULL,
    quantity_on_hand INTEGER DEFAULT 0,
    quantity_reserved INTEGER DEFAULT 0,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (item_id) REFERENCES items(id) ON DELETE CASCADE
);

-- Stock movement history
CREATE TABLE IF NOT EXISTS stock_history (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  item_id INTEGER NOT NULL,
  movement_type TEXT NOT NULL,          -- 'RECEIVE' or 'ISSUE'
  quantity INTEGER NOT NULL,
  stock_before INTEGER NOT NULL,
  stock_after INTEGER NOT NULL,
  reference TEXT,
  issued_to TEXT,
  serial_number TEXT,
  created_by INTEGER,
  parent_history_id INTEGER,
  entry_mode TEXT DEFAULT 'NORMAL',     -- NORMAL / REVERSAL / VOID / ADJUSTMENT
  correction_reason TEXT,
  is_void INTEGER DEFAULT 0,
  void_reason TEXT,
  corrected_by INTEGER,
  corrected_at TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (item_id) REFERENCES items(id),
  FOREIGN KEY (created_by) REFERENCES users(id)
);

-- NOTE: column serial_number added via application migration logic (handled in code)

CREATE TABLE IF NOT EXISTS stock_corrections (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  history_id INTEGER NOT NULL,
  related_history_id INTEGER,
  action TEXT NOT NULL,
  reason TEXT NOT NULL,
  performed_by INTEGER,
  performed_at TEXT DEFAULT CURRENT_TIMESTAMP,
  details TEXT,
  FOREIGN KEY (history_id) REFERENCES stock_history(id),
  FOREIGN KEY (related_history_id) REFERENCES stock_history(id),
  FOREIGN KEY (performed_by) REFERENCES users(id)
);

CREATE TABLE IF NOT EXISTS scrap_locations (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  code TEXT,
  name TEXT NOT NULL UNIQUE,
  is_active INTEGER DEFAULT 1,
  created_at TEXT DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS scrap_records (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  source_type TEXT NOT NULL,
  item_id INTEGER,
  legacy_item_name TEXT,
  legacy_category TEXT,
  legacy_unit TEXT,
  has_serial INTEGER DEFAULT 0,
  serial_numbers TEXT,
  quantity INTEGER NOT NULL,
  department_id INTEGER,
  scrap_location_id INTEGER,
  reason TEXT NOT NULL,
  remarks TEXT,
  status TEXT NOT NULL DEFAULT 'SCRAP_POOL',
  current_batch_id INTEGER,
  handed_to TEXT,
  handover_reference TEXT,
  handover_date TEXT,
  closed_by INTEGER,
  closed_at TEXT,
  created_by INTEGER,
  created_at TEXT DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (item_id) REFERENCES items(id),
  FOREIGN KEY (department_id) REFERENCES departments(id),
  FOREIGN KEY (scrap_location_id) REFERENCES scrap_locations(id),
  FOREIGN KEY (created_by) REFERENCES users(id)
);

CREATE TABLE IF NOT EXISTS scrap_batches (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  batch_code TEXT UNIQUE,
  status TEXT NOT NULL DEFAULT 'OPEN',
  remarks TEXT,
  created_by INTEGER,
  created_at TEXT DEFAULT CURRENT_TIMESTAMP,
  approved_by INTEGER,
  approved_at TEXT,
  updated_at TEXT DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (created_by) REFERENCES users(id),
  FOREIGN KEY (approved_by) REFERENCES users(id)
);

CREATE TABLE IF NOT EXISTS scrap_batch_items (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  batch_id INTEGER NOT NULL,
  scrap_id INTEGER NOT NULL,
  decision TEXT NOT NULL DEFAULT 'PENDING',
  decision_remarks TEXT,
  decided_by INTEGER,
  decided_at TEXT,
  created_at TEXT DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (batch_id) REFERENCES scrap_batches(id),
  FOREIGN KEY (scrap_id) REFERENCES scrap_records(id),
  FOREIGN KEY (decided_by) REFERENCES users(id),
  UNIQUE(batch_id, scrap_id)
);

CREATE TABLE IF NOT EXISTS scrap_documents (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  batch_id INTEGER NOT NULL,
  file_name TEXT NOT NULL,
  file_path TEXT NOT NULL,
  uploaded_by INTEGER,
  uploaded_at TEXT DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (batch_id) REFERENCES scrap_batches(id),
  FOREIGN KEY (uploaded_by) REFERENCES users(id)
);

CREATE TABLE IF NOT EXISTS scrap_history (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  scrap_id INTEGER,
  batch_id INTEGER,
  action TEXT NOT NULL,
  from_status TEXT,
  to_status TEXT,
  remarks TEXT,
  done_by INTEGER,
  done_at TEXT DEFAULT CURRENT_TIMESTAMP,
  details TEXT,
  FOREIGN KEY (scrap_id) REFERENCES scrap_records(id),
  FOREIGN KEY (batch_id) REFERENCES scrap_batches(id),
  FOREIGN KEY (done_by) REFERENCES users(id)
);
