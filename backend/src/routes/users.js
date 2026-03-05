// backend/src/routes/users.js
const express = require('express');
const bcrypt = require('bcryptjs');
const authMiddleware = require('../middleware/auth');
const dbManager = require('../config/database');

const router = express.Router();
router.use(authMiddleware);

function getRoleById(db, roleId) {
  return db.prepare('SELECT id, name FROM roles WHERE id = ?').get(roleId);
}


// GET /api/users -> list all users with role & department
router.get('/', (req, res) => {
  try {
	  // ===== ROLE CHECK =====
    if (req.user?.role !== 'super_admin') {
      return res.status(403).json({
        success: false,
        message: 'Only super admin can view users'
      });
    }
    const db = dbManager.getInstance();
    const rows = db.prepare(`
      SELECT
        u.id,
        u.username,
        u.full_name,
        u.email,
        u.is_active,
        u.created_at,
        d.id AS department_id,
        d.name AS department_name,
        r.id AS role_id,
        r.name AS role_name
      FROM users u
      LEFT JOIN departments d ON u.department_id = d.id
      LEFT JOIN roles r ON u.role_id = r.id
      ORDER BY u.id ASC
    `).all();

    res.json({
      success: true,
      data: rows
    });
  } catch (err) {
    console.error('GET /users error:', err.message);
    res.status(500).json({
      success: false,
      message: 'Failed to fetch users'
    });
  }
});


// POST /api/users -> create new user
router.post('/', (req, res) => {
  try {
	  // ===== ROLE CHECK =====
    if (req.user?.role !== 'super_admin') {
      return res.status(403).json({
        success: false,
        message: 'Only super admin can view users'
      });
    }
    const {
      username,
      password,
      full_name,
      email,
      department_id,
      role_id,
      is_active
    } = req.body;

    if (!username || !password) {
      return res.status(400).json({
        success: false,
        message: 'Username and password are required'
      });
    }

    const db = dbManager.getInstance();

    // check username duplicate
    const existing = db.prepare('SELECT id FROM users WHERE username = ?').get(username);
    if (existing) {
      return res.status(400).json({
        success: false,
        message: 'Username already exists'
      });
    }

    // optional: validate department_id & role_id exist
    let deptId = null;
    if (department_id) {
      const dept = db.prepare('SELECT id FROM departments WHERE id = ?').get(department_id);
      if (!dept) {
        return res.status(400).json({
          success: false,
          message: 'Invalid department_id'
        });
      }
      deptId = dept.id;
    }

    let rId = null;
    let roleName = null;
    if (role_id) {
      const role = getRoleById(db, role_id);
      if (!role) {
        return res.status(400).json({
          success: false,
          message: 'Invalid role_id'
        });
      }
      rId = role.id;
      roleName = role.name;
    } else {
      return res.status(400).json({
        success: false,
        message: 'role_id is required'
      });
    }

    if (roleName !== 'super_admin' && !deptId) {
      return res.status(400).json({
        success: false,
        message: 'department_id is required for non-super_admin roles'
      });
    }

    // hash password
    const salt = bcrypt.genSaltSync(10);
    const hash = bcrypt.hashSync(password, salt);

    const stmt = db.prepare(`
      INSERT INTO users
        (username, password_hash, full_name, email, department_id, role_id, is_active)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `);

    const info = stmt.run(
      username.trim(),
      hash,
      full_name ? full_name.trim() : null,
      email ? email.trim() : null,
      deptId,
      rId,
      is_active === 0 ? 0 : 1
    );

    const row = db.prepare(`
      SELECT
        u.id,
        u.username,
        u.full_name,
        u.email,
        u.is_active,
        u.created_at,
        d.id AS department_id,
        d.name AS department_name,
        r.id AS role_id,
        r.name AS role_name
      FROM users u
      LEFT JOIN departments d ON u.department_id = d.id
      LEFT JOIN roles r ON u.role_id = r.id
      WHERE u.id = ?
    `).get(info.lastInsertRowid);

    res.status(201).json({
      success: true,
      message: 'User created',
      data: row
    });
  } catch (err) {
    console.error('POST /users error:', err.message);
    res.status(500).json({
      success: false,
      message: 'Failed to create user'
    });
  }
});

// GET /api/users/:id -> get single user
router.get('/:id', (req, res) => {
  try {
	  // ===== ROLE CHECK =====
    if (req.user?.role !== 'super_admin') {
      return res.status(403).json({
        success: false,
        message: 'Only super admin can view users'
      });
    }
    const db = dbManager.getInstance();
    const userId = parseInt(req.params.id, 10);

    const user = db.prepare(`
      SELECT
        u.id,
        u.username,
        u.full_name,
        u.email,
        u.is_active,
        u.department_id,
        u.role_id
      FROM users u
      WHERE u.id = ?
    `).get(userId);

    if (!user) {
      return res.status(404).json({
        success: false,
        message: 'User not found'
      });
    }

    res.json({
      success: true,
      data: user
    });
  } catch (err) {
    console.error('GET /users/:id error:', err.message);
    res.status(500).json({
      success: false,
      message: 'Failed to fetch user'
    });
  }
});


// PUT /api/users/:id -> update user
router.put('/:id', (req, res) => {
  try {
	  // ===== ROLE CHECK =====
    if (req.user?.role !== 'super_admin') {
      return res.status(403).json({
        success: false,
        message: 'Only super admin can view users'
      });
    }
    const db = dbManager.getInstance();
    const userId = parseInt(req.params.id, 10);

    const {
      username,
      password,        // may be null/empty -> don't change
      full_name,
      email,
      department_id,
      role_id,
      is_active
    } = req.body;

    if (!username || !username.trim()) {
      return res.status(400).json({
        success: false,
        message: 'Username is required'
      });
    }

    // validate dept
    let deptId = null;
    if (department_id) {
      const dept = db.prepare('SELECT id FROM departments WHERE id = ?').get(department_id);
      if (!dept) {
        return res.status(400).json({
          success: false,
          message: 'Invalid department_id'
        });
      }
      deptId = dept.id;
    }

    // validate role
    let rId = null;
    let roleName = null;
    if (role_id) {
      const role = getRoleById(db, role_id);
      if (!role) {
        return res.status(400).json({
          success: false,
          message: 'Invalid role_id'
        });
      }
      rId = role.id;
      roleName = role.name;
    } else {
      return res.status(400).json({
        success: false,
        message: 'role_id is required'
      });
    }

    if (roleName !== 'super_admin' && !deptId) {
      return res.status(400).json({
        success: false,
        message: 'department_id is required for non-super_admin roles'
      });
    }

    // build update query dynamically because password may be unchanged
    let sql = `
      UPDATE users
      SET username = ?, full_name = ?, email = ?, department_id = ?, role_id = ?, is_active = ?
    `;
    const params = [
      username.trim(),
      full_name ? full_name.trim() : null,
      email ? email.trim() : null,
      deptId,
      rId,
      is_active === 0 ? 0 : 1
    ];

    if (password) {
      // hash new password
      const salt = bcrypt.genSaltSync(10);
      const hash = bcrypt.hashSync(password, salt);
      sql += `, password_hash = ?`;
      params.push(hash);
    }

    sql += ` WHERE id = ?`;
    params.push(userId);

    const result = db.prepare(sql).run(...params);

    if (result.changes === 0) {
      return res.status(404).json({
        success: false,
        message: 'User not found'
      });
    }

    res.json({
      success: true,
      message: 'User updated successfully'
    });
  } catch (err) {
    console.error('PUT /users/:id error:', err.message);
    res.status(500).json({
      success: false,
      message: 'Failed to update user'
    });
  }
});

// DELETE /api/users/:id -> delete user
router.delete('/:id', (req, res) => {
  try {
	  // ===== ROLE CHECK =====
    if (req.user?.role !== 'super_admin') {
      return res.status(403).json({
        success: false,
        message: 'Only super admin can view users'
      });
    }
    const db = dbManager.getInstance();
    const userId = parseInt(req.params.id, 10);

    const result = db.prepare('DELETE FROM users WHERE id = ?').run(userId);

    if (result.changes === 0) {
      return res.status(404).json({
        success: false,
        message: 'User not found'
      });
    }

    res.json({
      success: true,
      message: 'User deleted successfully'
    });
  } catch (err) {
    console.error('DELETE /users/:id error:', err.message);
    res.status(500).json({
      success: false,
      message: 'Failed to delete user'
    });
  }
});


module.exports = router;
