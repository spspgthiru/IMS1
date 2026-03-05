// backend/src/routes/items.js
const express = require('express');
const authMiddleware = require('../middleware/auth');
const dbManager = require('../config/database');

const router = express.Router();

// ===== ADD MIDDLEWARE HERE (ONCE ONLY) =====
router.use(authMiddleware);


// GET /api/items  -> list all items
router.get('/', (req, res) => {
  try {
    const db = dbManager.getInstance();
    const rows = db.prepare(`
  SELECT
    i.id,
    i.name,
    i.category,
    i.unit,
    i.min_quantity,
    i.has_serial,
    i.location_id,
    l.name AS location_name,
	i.department_id
  FROM items i
  LEFT JOIN locations l ON i.location_id = l.id
  ORDER BY i.id DESC
`).all();

    res.json({
      success: true,
      data: rows
    });
  } catch (err) {
    console.error('GET /items error:', err.message);
    res.status(500).json({
      success: false,
      message: 'Failed to fetch items'
    });
  }
});


function getOrCreateLocationId(db, locationName) {
  if (!locationName || !locationName.trim()) return null;

  const name = locationName.trim();

  // existing location?
  const existing = db.prepare('SELECT id FROM locations WHERE name = ?').get(name);
  if (existing) {
    return existing.id;
  }

  // create new
  const info = db.prepare('INSERT INTO locations (name) VALUES (?)').run(name);
  return info.lastInsertRowid;
}


// POST /api/items  -> create new item
router.post('/', (req, res) => {
  try {
    const db = dbManager.getInstance();

    // ===== ROLE CHECK =====
    const userRole = req.user?.role;
    if (userRole !== 'department_admin') {
      return res.status(403).json({
        success: false,
        message: 'Only department admins can create items'
      });
    }

    // Get department_id from logged-in user
    const departmentId = req.user?.department_id;
    if (!departmentId) {
      return res.status(403).json({
        success: false,
        message: 'User department not found'
      });
    }

    // ===== ITEM DATA =====
    const { name, category, unit, min_quantity, location, has_serial } = req.body;

    if (!name || !name.trim()) {
      return res.status(400).json({
        success: false,
        message: 'Item name is required'
      });
    }

    // ===== LOCATION HANDLING =====
    let locationId = null;
    if (location && location.trim()) {
      const trimmed = location.trim();
      const existing = db
        .prepare('SELECT id FROM locations WHERE name = ?')
        .get(trimmed);

      if (existing) {
        locationId = existing.id;
      } else {
        const insertLoc = db.prepare(
          'INSERT INTO locations (name) VALUES (?)'
        );
        const resultLoc = insertLoc.run(trimmed);
        locationId = resultLoc.lastInsertRowid;
      }
    }

    // ===== MIN QUANTITY =====
    const minQty = Number.isFinite(min_quantity)
      ? min_quantity
      : parseInt(min_quantity, 10) || 0;

    // ===== INSERT ITEM WITH DEPARTMENT_ID =====
    const stmt = db.prepare(`
      INSERT INTO items (name, category, unit, min_quantity, has_serial, location_id, department_id)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `);

    const result = stmt.run(
      name.trim(),
      category ? category.trim() : null,
      unit ? unit.trim() : null,
      minQty,
      has_serial ? 1 : 0,
      locationId,
      departmentId
    );

    return res.status(201).json({
      success: true,
      message: 'Item created successfully',
      data: { id: result.lastInsertRowid }
    });
  } catch (err) {
    console.error('POST /items error:', err.message);
    return res.status(500).json({
      success: false,
      message: 'Failed to create item'
    });
  }
});



// GET /api/items/:id -> get single item
router.get('/:id', (req, res) => {
  try {
    const db = dbManager.getInstance();
    const itemId = parseInt(req.params.id, 10);

    const item = db.prepare(`
  SELECT
    i.id,
    i.name,
    i.category,
    i.unit,
    i.min_quantity,
    i.has_serial,
    i.location_id,
    l.name AS location_name,
	i.department_id
  FROM items i
  LEFT JOIN locations l ON i.location_id = l.id
  WHERE i.id = ?
`).get(itemId);

    if (!item) {
      return res.status(404).json({
        success: false,
        message: 'Item not found'
      });
    }

    res.json({
      success: true,
      data: item
    });
  } catch (err) {
    console.error('GET /items/:id error:', err.message);
    res.status(500).json({
      success: false,
      message: 'Failed to fetch item'
    });
  }
});

// PUT /api/items/:id -> update item
router.put('/:id', (req, res) => {
  try {
    const db = dbManager.getInstance();
    
    // ===== ROLE CHECK =====
    const userRole = req.user?.role;
    if (userRole !== 'department_admin') {
      return res.status(403).json({
        success: false,
        message: 'Only department admins can edit items'
      });
    }

    const userDeptId = req.user?.department_id;
    if (!userDeptId) {
      return res.status(403).json({
        success: false,
        message: 'User department not found'
      });
    }

    const itemId = parseInt(req.params.id, 10);

    // ===== VERIFY ITEM BELONGS TO USER'S DEPARTMENT =====
    const item = db.prepare(`
      SELECT id, department_id FROM items WHERE id = ?
    `).get(itemId);

    if (!item) {
      return res.status(404).json({
        success: false,
        message: 'Item not found'
      });
    }

    if (item.department_id !== userDeptId) {
      return res.status(403).json({
        success: false,
        message: 'Cannot edit items from other departments'
      });
    }

    // ===== UPDATE ITEM =====
    const { name, category, unit, min_quantity, location, has_serial } = req.body;

    if (!name || !name.trim()) {
      return res.status(400).json({
        success: false,
        message: 'Item name is required'
      });
    }

    let locationId = item.location_id || null;
    if (location && location.trim()) {
      const trimmed = location.trim();
      const existing = db
        .prepare('SELECT id FROM locations WHERE name = ?')
        .get(trimmed);

      if (existing) {
        locationId = existing.id;
      } else {
        const insertLoc = db.prepare(
          'INSERT INTO locations (name) VALUES (?)'
        );
        const resultLoc = insertLoc.run(trimmed);
        locationId = resultLoc.lastInsertRowid;
      }
    }

    const minQty = Number.isFinite(min_quantity)
      ? min_quantity
      : parseInt(min_quantity, 10) || 0;

    const stmt = db.prepare(`
      UPDATE items
      SET name = ?, category = ?, unit = ?, min_quantity = ?, has_serial = ?, location_id = ?
      WHERE id = ?
    `);

    stmt.run(
      name.trim(),
      category ? category.trim() : null,
      unit ? unit.trim() : null,
      minQty,
      has_serial ? 1 : 0,
      locationId,
      itemId
    );

    res.json({
      success: true,
      message: 'Item updated successfully'
    });
  } catch (err) {
    console.error('PUT /items/:id error:', err.message);
    res.status(500).json({
      success: false,
      message: 'Failed to update item'
    });
  }
});


// DELETE /api/items/:id -> delete item
router.delete('/:id', (req, res) => {
  try {
    const db = dbManager.getInstance();
    
    // ===== ROLE CHECK =====
    const userRole = req.user?.role;
    if (userRole !== 'department_admin') {
      return res.status(403).json({
        success: false,
        message: 'Only department admins can delete items'
      });
    }

    const userDeptId = req.user?.department_id;
    if (!userDeptId) {
      return res.status(403).json({
        success: false,
        message: 'User department not found'
      });
    }

    const itemId = parseInt(req.params.id, 10);

    // ===== VERIFY ITEM BELONGS TO USER'S DEPARTMENT =====
    const item = db.prepare(`
      SELECT id, department_id FROM items WHERE id = ?
    `).get(itemId);

    if (!item) {
      return res.status(404).json({
        success: false,
        message: 'Item not found'
      });
    }

    if (item.department_id !== userDeptId) {
      return res.status(403).json({
        success: false,
        message: 'Cannot delete items from other departments'
      });
    }

    // ===== DELETE ITEM =====
    const stmt = db.prepare('DELETE FROM items WHERE id = ?');
    stmt.run(itemId);

    res.json({
      success: true,
      message: 'Item deleted successfully'
    });
  } catch (err) {
    console.error('DELETE /items/:id error:', err.message);
    res.status(500).json({
      success: false,
      message: 'Failed to delete item'
    });
  }
});





module.exports = router;
