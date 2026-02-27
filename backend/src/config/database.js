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

      this.initializeSchema();
      this.insertDefaultRoles();

      return true;
    } catch (error) {
      logger.error('Database initialization error: ' + error.message);
      throw error;
    }
  }

  initializeSchema() {
    const schemaPath = path.join(__dirname, '../../../database/schema.sql');

    if (!fs.existsSync(schemaPath)) {
      logger.warn('Schema file not found, skipping initialization');
      return;
    }

    const schema = fs.readFileSync(schemaPath, 'utf-8');
    const statements = schema.split(';').filter(stmt => stmt.trim());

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
