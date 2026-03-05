// backend/src/config/database.js
const Database = require('better-sqlite3');
const path = require('path');
const fs = require('fs');
const logger = require('../utils/logger');

class DatabaseManager {
  constructor() {
    this.dbPath = process.env.DB_PATH || path.join(__dirname, '../../data/ims.db');
    this.db = null;
  }

  initialize() {
    try {
      const dataDir = path.dirname(this.dbPath);
      if (!fs.existsSync(dataDir)) {
        fs.mkdirSync(dataDir, { recursive: true });
        logger.info(`Created data directory: ${dataDir}`);
      }

      this.db = new Database(this.dbPath);
      this.db.pragma('journal_mode = WAL');
      this.db.pragma('foreign_keys = ON');

      logger.info(`Database connected: ${this.dbPath}`);

      // perform any application migrations before running schema script
      this.ensureMigrations();

      this.initializeSchema();
      this.insertDefaultRoles();

      return true;
    } catch (error) {
      logger.error('Database initialization error: ' + error.message);
      throw error;
    }
  }

  // run ad-hoc migrations that can't be expressed in schema.sql
  ensureMigrations() {
    const db = this.db;
    try {
      // has_serial on items
      const cols = db.prepare("PRAGMA table_info('items')").all().map(c => c.name);
      if (!cols.includes('has_serial')) {
        db.exec('ALTER TABLE items ADD COLUMN has_serial INTEGER DEFAULT 0');
        logger.info('Migration: added has_serial column to items');
      }
    } catch (err) {
      logger.error('Migration error (items.has_serial): ' + err.message);
    }

    try {
      const cols2 = db.prepare("PRAGMA table_info('stock_history')").all().map(c => c.name);
      if (!cols2.includes('serial_number')) {
        db.exec('ALTER TABLE stock_history ADD COLUMN serial_number TEXT');
        logger.info('Migration: added serial_number column to stock_history');
      }
      if (!cols2.includes('parent_history_id')) {
        db.exec('ALTER TABLE stock_history ADD COLUMN parent_history_id INTEGER');
        logger.info('Migration: added parent_history_id column to stock_history');
      }
      if (!cols2.includes('entry_mode')) {
        db.exec("ALTER TABLE stock_history ADD COLUMN entry_mode TEXT DEFAULT 'NORMAL'");
        logger.info('Migration: added entry_mode column to stock_history');
      }
      if (!cols2.includes('correction_reason')) {
        db.exec('ALTER TABLE stock_history ADD COLUMN correction_reason TEXT');
        logger.info('Migration: added correction_reason column to stock_history');
      }
      if (!cols2.includes('is_void')) {
        db.exec('ALTER TABLE stock_history ADD COLUMN is_void INTEGER DEFAULT 0');
        logger.info('Migration: added is_void column to stock_history');
      }
      if (!cols2.includes('void_reason')) {
        db.exec('ALTER TABLE stock_history ADD COLUMN void_reason TEXT');
        logger.info('Migration: added void_reason column to stock_history');
      }
      if (!cols2.includes('corrected_by')) {
        db.exec('ALTER TABLE stock_history ADD COLUMN corrected_by INTEGER');
        logger.info('Migration: added corrected_by column to stock_history');
      }
      if (!cols2.includes('corrected_at')) {
        db.exec('ALTER TABLE stock_history ADD COLUMN corrected_at TEXT');
        logger.info('Migration: added corrected_at column to stock_history');
      }
    } catch (err) {
      logger.error('Migration error (stock_history.serial_number): ' + err.message);
    }

    try {
      db.exec(`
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
        )
      `);
      logger.info('Migration: ensured stock_corrections table');
    } catch (err) {
      logger.error('Migration error (stock_corrections): ' + err.message);
    }

    try {
      db.exec(`
        CREATE TABLE IF NOT EXISTS system_settings (
          key TEXT PRIMARY KEY,
          value TEXT,
          updated_at TEXT DEFAULT CURRENT_TIMESTAMP
        )
      `);
      logger.info('Migration: ensured system_settings table');
    } catch (err) {
      logger.error('Migration error (system_settings): ' + err.message);
    }

    try {
      db.exec(`
        CREATE TABLE IF NOT EXISTS scrap_locations (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          code TEXT,
          name TEXT NOT NULL UNIQUE,
          is_active INTEGER DEFAULT 1,
          created_at TEXT DEFAULT CURRENT_TIMESTAMP
        )
      `);
      logger.info('Migration: ensured scrap_locations table');
    } catch (err) {
      logger.error('Migration error (scrap_locations): ' + err.message);
    }

    try {
      db.exec(`
        CREATE TABLE IF NOT EXISTS scrap_records (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          source_type TEXT NOT NULL, -- MASTER_ITEM | LEGACY_ITEM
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
        )
      `);
      logger.info('Migration: ensured scrap_records table');
    } catch (err) {
      logger.error('Migration error (scrap_records): ' + err.message);
    }
    try {
      const scrapCols = db.prepare("PRAGMA table_info('scrap_records')").all().map(c => c.name);
      if (!scrapCols.includes('remarks')) db.exec('ALTER TABLE scrap_records ADD COLUMN remarks TEXT');
      if (!scrapCols.includes('handed_to')) db.exec('ALTER TABLE scrap_records ADD COLUMN handed_to TEXT');
      if (!scrapCols.includes('handover_reference')) db.exec('ALTER TABLE scrap_records ADD COLUMN handover_reference TEXT');
      if (!scrapCols.includes('handover_date')) db.exec('ALTER TABLE scrap_records ADD COLUMN handover_date TEXT');
      if (!scrapCols.includes('closed_by')) db.exec('ALTER TABLE scrap_records ADD COLUMN closed_by INTEGER');
      if (!scrapCols.includes('closed_at')) db.exec('ALTER TABLE scrap_records ADD COLUMN closed_at TEXT');
    } catch (err) {
      logger.error('Migration error (scrap_records extra cols): ' + err.message);
    }

    try {
      db.exec(`
        CREATE TABLE IF NOT EXISTS scrap_batches (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          batch_code TEXT UNIQUE,
          status TEXT NOT NULL DEFAULT 'OPEN', -- OPEN | APPROVED | PARTIAL_REJECTED | CLOSED
          remarks TEXT,
          created_by INTEGER,
          created_at TEXT DEFAULT CURRENT_TIMESTAMP,
          approved_by INTEGER,
          approved_at TEXT,
          updated_at TEXT DEFAULT CURRENT_TIMESTAMP,
          FOREIGN KEY (created_by) REFERENCES users(id),
          FOREIGN KEY (approved_by) REFERENCES users(id)
        )
      `);
      logger.info('Migration: ensured scrap_batches table');
    } catch (err) {
      logger.error('Migration error (scrap_batches): ' + err.message);
    }

    try {
      db.exec(`
        CREATE TABLE IF NOT EXISTS scrap_batch_items (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          batch_id INTEGER NOT NULL,
          scrap_id INTEGER NOT NULL,
          decision TEXT NOT NULL DEFAULT 'PENDING', -- PENDING | APPROVED | REJECTED
          decision_remarks TEXT,
          decided_by INTEGER,
          decided_at TEXT,
          created_at TEXT DEFAULT CURRENT_TIMESTAMP,
          FOREIGN KEY (batch_id) REFERENCES scrap_batches(id),
          FOREIGN KEY (scrap_id) REFERENCES scrap_records(id),
          FOREIGN KEY (decided_by) REFERENCES users(id),
          UNIQUE(batch_id, scrap_id)
        )
      `);
      logger.info('Migration: ensured scrap_batch_items table');
    } catch (err) {
      logger.error('Migration error (scrap_batch_items): ' + err.message);
    }

    try {
      db.exec(`
        CREATE TABLE IF NOT EXISTS scrap_documents (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          batch_id INTEGER NOT NULL,
          file_name TEXT NOT NULL,
          file_path TEXT NOT NULL,
          uploaded_by INTEGER,
          uploaded_at TEXT DEFAULT CURRENT_TIMESTAMP,
          FOREIGN KEY (batch_id) REFERENCES scrap_batches(id),
          FOREIGN KEY (uploaded_by) REFERENCES users(id)
        )
      `);
      logger.info('Migration: ensured scrap_documents table');
    } catch (err) {
      logger.error('Migration error (scrap_documents): ' + err.message);
    }

    try {
      db.exec(`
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
        )
      `);
      logger.info('Migration: ensured scrap_history table');
    } catch (err) {
      logger.error('Migration error (scrap_history): ' + err.message);
    }
  }

  initializeSchema() {
    const schemaPath = path.join(__dirname, '../../../database/schema.sql');

    if (!fs.existsSync(schemaPath)) {
      logger.warn('Schema file not found, skipping initialization');
      return;
    }

    const schema = fs.readFileSync(schemaPath, 'utf-8');
    const statements = schema.split(';').map(s => s.trim()).filter(stmt => stmt);

    for (const statement of statements) {
      try {
        this.db.exec(statement);
      } catch (error) {
        logger.warn(`Schema statement error (maybe duplicate): ${error.message}`);
      }
    }

    logger.info('Database schema initialized');
  }

  insertDefaultRoles() {
    const roles = [
      {
        name: 'super_admin',
        description: 'Full system access',
        permissions: JSON.stringify(['*'])
      },
      {
        name: 'department_admin',
        description: 'Department administrator',
        permissions: JSON.stringify(['items.view', 'items.create', 'items.edit', 'stock.manage'])
      },
      {
        name: 'store_keeper',
        description: 'Store management',
        permissions: JSON.stringify(['items.view', 'stock.manage'])
      },
      {
        name: 'technician',
        description: 'Technician',
        permissions: JSON.stringify(['items.view', 'stock.issue'])
      },
      {
        name: 'viewer',
        description: 'Read only',
        permissions: JSON.stringify(['items.view', 'stock.view'])
      },
      {
        name: 'auditor',
        description: 'Auditor',
        permissions: JSON.stringify(['audit.view', 'reports.view'])
      }
    ];

    const insert = this.db.prepare(
      'INSERT OR IGNORE INTO roles (name, description, permissions) VALUES (?, ?, ?)'
    );

    for (const role of roles) {
      try {
        insert.run(role.name, role.description, role.permissions);
      } catch (err) {
        logger.warn(`Role insert warning (${role.name}): ${err.message}`);
      }
    }

    logger.info('Default roles ensured');
  }

  getInstance() {
    if (!this.db) {
      throw new Error('Database not initialized');
    }
    return this.db;
  }
}

module.exports = new DatabaseManager();
