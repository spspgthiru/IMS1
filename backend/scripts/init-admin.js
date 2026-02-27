// backend/scripts/init-admin.js
require('dotenv').config();
const bcrypt = require('bcryptjs');
const dbManager = require('../src/config/database');

async function run() {
  try {
    dbManager.initialize();
    const db = dbManager.getInstance();

    const username = 'admin';
    const password = 'admin123';
    const fullName = 'Super Admin';
    const email = 'admin@example.com';

    // Check if user already exists
    const existing = db.prepare('SELECT * FROM users WHERE username = ?').get(username);
    if (existing) {
      console.log('Admin user already exists, skipping.');
      process.exit(0);
    }

    // Get super_admin role id
    const role = db.prepare('SELECT id FROM roles WHERE name = ?').get('super_admin');
    if (!role) {
      console.error('super_admin role not found. Check roles table.');
      process.exit(1);
    }

    // Hash password
    const salt = bcrypt.genSaltSync(10);
    const hash = bcrypt.hashSync(password, salt);

    // Insert admin user (department_id NULL for now)
    const stmt = db.prepare(`
      INSERT INTO users (username, password_hash, full_name, email, department_id, role_id, is_active)
      VALUES (?, ?, ?, ?, NULL, ?, 1)
    `);

    const info = stmt.run(username, hash, fullName, email, role.id);

    console.log('Admin user created with id:', info.lastInsertRowid);
    console.log('Username:', username);
    console.log('Password:', password);

    process.exit(0);
  } catch (err) {
    console.error('Error creating admin user:', err.message);
    process.exit(1);
  }
}

run();
