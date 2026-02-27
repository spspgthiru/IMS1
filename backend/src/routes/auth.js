// backend/src/routes/auth.js
const express = require('express');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const dbManager = require('../config/database');

const router = express.Router();

router.post('/login', (req, res) => {
  try {
    const { username, password } = req.body;

    if (!username || !password) {
      return res.status(400).json({
        success: false,
        message: 'Username and password are required'
      });
    }

    const db = dbManager.getInstance();

    // ✅ CHANGE 1: Add department_id to SELECT
    const user = db.prepare(`
      SELECT u.id, u.username, u.password_hash, u.full_name, u.email,
             u.is_active, u.department_id,
             r.id AS role_id, r.name AS role_name
      FROM users u
      LEFT JOIN roles r ON u.role_id = r.id
      WHERE u.username = ?
    `).get(username);

    if (!user) {
      return res.status(401).json({
        success: false,
        message: 'Invalid username or password'
      });
    }

    if (!user.is_active) {
      return res.status(403).json({
        success: false,
        message: 'User is disabled'
      });
    }

    const match = bcrypt.compareSync(password, user.password_hash);
    if (!match) {
      return res.status(401).json({
        success: false,
        message: 'Invalid username or password'
      });
    }

    // ✅ CHANGE 2: Add department_id to JWT payload
    const payload = {
      id: user.id,
      username: user.username,
      role: user.role_name,
      department_id: user.department_id
    };

    const token = jwt.sign(payload, process.env.JWT_SECRET || 'secret', {
      expiresIn: process.env.JWT_EXPIRY || '8h'
    });

    // ✅ CHANGE 3: Add department_id to response user object
    return res.json({
      success: true,
      message: 'Login successful',
      token,
      user: {
        id: user.id,
        username: user.username,
        full_name: user.full_name,
        email: user.email,
        role: user.role_name,
        department_id: user.department_id
      }
    });
  } catch (err) {
    console.error('Login error:', err.message);
    return res.status(500).json({
      success: false,
      message: 'Internal server error'
    });
  }
});

module.exports = router;
