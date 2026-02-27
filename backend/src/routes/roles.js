// backend/src/routes/roles.js
const express = require('express');
const dbManager = require('../config/database');

const router = express.Router();

// GET /api/roles -> list all roles
router.get('/', (req, res) => {
  try {
    const db = dbManager.getInstance();
    const rows = db.prepare(`
      SELECT id, name, description, permissions, created_at
      FROM roles
      ORDER BY id ASC
    `).all();

    res.json({
      success: true,
      data: rows
    });
  } catch (err) {
    console.error('GET /roles error:', err.message);
    res.status(500).json({
      success: false,
      message: 'Failed to fetch roles'
    });
  }
});

module.exports = router;
