// backend/src/routes/departments.js
const express = require('express');
const authMiddleware = require('../middleware/auth');
const dbManager = require('../config/database');

const router = express.Router();
router.use(authMiddleware);

// GET /api/departments -> list all departments
router.get('/', (req, res) => {
  try {
	  if (req.user?.role !== 'super_admin') {
  return res.status(403).json({
    success: false,
    message: 'Only super admin can [action] departments'
  });
}
	  
    const db = dbManager.getInstance();
    const rows = db.prepare(`
      SELECT id, name, code, is_active, created_at
      FROM departments
      ORDER BY name ASC
    `).all();

    res.json({
      success: true,
      data: rows
    });
  } catch (err) {
    console.error('GET /departments error:', err.message);
    res.status(500).json({
      success: false,
      message: 'Failed to fetch departments'
    });
  }
});


// GET /api/departments/:id
router.get('/:id', (req, res) => {
  try {
	  if (req.user?.role !== 'super_admin') {
  return res.status(403).json({
    success: false,
    message: 'Only super admin can [action] departments'
  });
}
    const db = dbManager.getInstance();
    const deptId = parseInt(req.params.id, 10);

    const dept = db.prepare(`
      SELECT id, code, name, is_active, created_at
      FROM departments 
      WHERE id = ?
    `).get(deptId);

    if (!dept) {
      return res.status(404).json({
        success: false,
        message: 'Department not found'
      });
    }

    res.json({
      success: true,
      data: dept
    });
  } catch (err) {
    console.error('GET /departments/:id error:', err.message);
    res.status(500).json({
      success: false,
      message: 'Failed to fetch department'
    });
  }
});


// PUT /api/departments/:id
router.put('/:id', (req, res) => {
  try {
	  if (req.user?.role !== 'super_admin') {
  return res.status(403).json({
    success: false,
    message: 'Only super admin can [action] departments'
  });
}
    const db = dbManager.getInstance();
    const deptId = parseInt(req.params.id, 10);
    const { code, name, description } = req.body;

    if (!name) {
      return res.status(400).json({
        success: false,
        message: 'Department name is required'
      });
    }

        const result = db.prepare(`
      UPDATE departments 
      SET code = ?, name = ?
      WHERE id = ?
    `).run(code || null, name, deptId);


    if (result.changes === 0) {
      return res.status(404).json({
        success: false,
        message: 'Department not found'
      });
    }

    res.json({
      success: true,
      message: 'Department updated successfully'
    });
  } catch (err) {
    console.error('PUT /departments/:id error:', err.message);
    res.status(500).json({
      success: false,
      message: 'Failed to update department'
    });
  }
});

// DELETE /api/departments/:id
router.delete('/:id', (req, res) => {
  try {
	  if (req.user?.role !== 'super_admin') {
  return res.status(403).json({
    success: false,
    message: 'Only super admin can [action] departments'
  });
}
    const db = dbManager.getInstance();
    const deptId = parseInt(req.params.id, 10);

    // Check if department used by users
    const userCount = db.prepare('SELECT COUNT(*) as count FROM users WHERE department_id = ?').get(deptId);
    if (userCount.count > 0) {
      return res.status(400).json({
        success: false,
        message: 'Cannot delete department with assigned users'
      });
    }

    const result = db.prepare('DELETE FROM departments WHERE id = ?').run(deptId);

    if (result.changes === 0) {
      return res.status(404).json({
        success: false,
        message: 'Department not found'
      });
    }

    res.json({
      success: true,
      message: 'Department deleted successfully'
    });
  } catch (err) {
    console.error('DELETE /departments/:id error:', err.message);
    res.status(500).json({
      success: false,
      message: 'Failed to delete department'
    });
  }
});



// POST /api/departments -> create new department
router.post('/', (req, res) => {
  try {
	  if (req.user?.role !== 'super_admin') {
  return res.status(403).json({
    success: false,
    message: 'Only super admin can [action] departments'
  });
}
    const { name, code } = req.body;

    if (!name || !name.trim()) {
      return res.status(400).json({
        success: false,
        message: 'Department name is required'
      });
    }

    const db = dbManager.getInstance();

    const stmt = db.prepare(`
      INSERT INTO departments (name, code, is_active)
      VALUES (?, ?, 1)
    `);

    const info = stmt.run(name.trim(), code ? code.trim() : null);

    const row = db.prepare(`
      SELECT id, name, code, is_active, created_at
      FROM departments
      WHERE id = ?
    `).get(info.lastInsertRowid);

    res.status(201).json({
      success: true,
      message: 'Department created',
      data: row
    });
  } catch (err) {
    console.error('POST /departments error:', err.message);
    let msg = 'Failed to create department';
    if (err.message && err.message.includes('UNIQUE')) {
      msg = 'Department name already exists';
    }
    res.status(500).json({
      success: false,
      message: msg
    });
  }
});

module.exports = router;
