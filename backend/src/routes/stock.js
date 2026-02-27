// backend/src/routes/stock.js
const express = require('express');
const dbManager = require('../config/database');

const router = express.Router();


// GET /api/stock/low -> items where on hand < min_quantity
router.get('/low', (req, res) => {
  try {
    const db = dbManager.getInstance();

    const rows = db.prepare(`
      SELECT
        i.id AS item_id,
        i.name,
        i.min_quantity,
        COALESCE(s.quantity_on_hand, 0) AS quantity_on_hand
      FROM items i
      LEFT JOIN stock s ON s.item_id = i.id
      WHERE i.min_quantity IS NOT NULL
        AND i.min_quantity > 0
        AND COALESCE(s.quantity_on_hand, 0) < i.min_quantity
      ORDER BY i.name ASC
    `).all();

    res.json({
      success: true,
      data: rows
    });
  } catch (err) {
    console.error('GET /stock/low error:', err.message);
    res.status(500).json({
      success: false,
      message: 'Failed to fetch low stock items'
    });
  }
});

// GET /api/stock -> list current stock with item details
router.get('/', (req, res) => {
  try {
    const db = dbManager.getInstance();
    const rows = db.prepare(`
      SELECT
        i.id AS item_id,
        i.name,
        i.category,
        i.unit,
        i.min_quantity,
        s.quantity_on_hand,
        s.quantity_reserved,
        (s.quantity_on_hand - s.quantity_reserved) AS quantity_available,
        i.location_id,
        l.name AS location_name
      FROM items i
      LEFT JOIN stock s ON s.item_id = i.id
      LEFT JOIN locations l ON i.location_id = l.id
      ORDER BY i.id DESC
    `).all();

    res.json({
      success: true,
      data: rows
    });
  } catch (err) {
    console.error('GET /stock error:', err.message);
    res.status(500).json({
      success: false,
      message: 'Failed to fetch stock'
    });
  }
});


// POST /api/stock/receive -> increase stock for an item
router.post('/receive', (req, res) => {
  try {
    const db = dbManager.getInstance();
    const { item_id, quantity, reference } = req.body;

    const qty = parseInt(quantity, 10);
    if (!item_id || !qty || qty <= 0) {
      return res.status(400).json({
        success: false,
        message: 'Invalid item or quantity'
      });
    }

    // Check item exists
    const item = db.prepare('SELECT * FROM items WHERE id = ?').get(item_id);
    if (!item) {
      return res.status(404).json({
        success: false,
        message: 'Item not found'
      });
    }

    // current stock (on hand)
    const stockRow = db.prepare(`
      SELECT quantity_on_hand AS on_hand
      FROM stock
      WHERE item_id = ?
    `).get(item_id);

    const before = stockRow ? stockRow.on_hand : 0;
    const after = before + qty;

    const tx = db.transaction(() => {
      // ensure stock row exists
      if (!stockRow) {
        db.prepare(`
          INSERT INTO stock (item_id, quantity_on_hand, quantity_reserved)
          VALUES (?, 0, 0)
        `).run(item_id);
      }

      // update stock
      db.prepare(`
        UPDATE stock
        SET quantity_on_hand = quantity_on_hand + ? 
        WHERE item_id = ?
      `).run(qty, item_id);

      // insert stock history
      db.prepare(`
        INSERT INTO stock_history (
          item_id,
          movement_type,
          quantity,
          stock_before,
          stock_after,
          reference,
          issued_to,
          created_by
        )
        VALUES (?, 'RECEIVE', ?, ?, ?, ?, NULL, NULL)
      `).run(
        item_id,
        qty,
        before,
        after,
        reference || null
      );
    });

    tx();

    const updated = db.prepare(`
      SELECT i.id AS item_id,
             i.name,
             i.category,
             i.unit,
             i.min_quantity,
             s.quantity_on_hand,
             s.quantity_reserved,
             (s.quantity_on_hand - s.quantity_reserved) AS quantity_available
      FROM items i
      LEFT JOIN stock s ON s.item_id = i.id
      WHERE i.id = ?
    `).get(item_id);

    res.json({
      success: true,
      message: 'Stock received successfully',
      data: updated
    });
  } catch (err) {
    console.error('POST /stock/receive error:', err.message);
    res.status(500).json({
      success: false,
      message: 'Failed to receive stock'
    });
  }
});


// POST /api/stock/issue -> reduce stock for an item
router.post('/issue', (req, res) => {
  try {
    const db = dbManager.getInstance();
    const { item_id, quantity, issued_to, reference } = req.body;

    const qty = parseInt(quantity, 10);
    if (!item_id || !qty || qty <= 0) {
      return res.status(400).json({
        success: false,
        message: 'Invalid item or quantity'
      });
    }

    // Check item exists
    const item = db.prepare('SELECT * FROM items WHERE id = ?').get(item_id);
    if (!item) {
      return res.status(404).json({
        success: false,
        message: 'Item not found'
      });
    }

    // Check stock
    const stockRow = db.prepare('SELECT * FROM stock WHERE item_id = ?').get(item_id);
    const onHand = stockRow ? stockRow.quantity_on_hand : 0;

    if (!stockRow || onHand < qty) {
      return res.status(400).json({
        success: false,
        message: 'Insufficient stock'
      });
    }

    const before = onHand;
    const after = before - qty;

    const tx = db.transaction(() => {
      // Update stock
      db.prepare(`
        UPDATE stock
        SET quantity_on_hand = quantity_on_hand - ?
        WHERE item_id = ?
      `).run(qty, item_id);

      // Insert stock history
      db.prepare(`
        INSERT INTO stock_history (
          item_id,
          movement_type,
          quantity,
          stock_before,
          stock_after,
          reference,
          issued_to,
          created_by
        )
        VALUES (?, 'ISSUE', ?, ?, ?, ?, ?, NULL)
      `).run(
        item_id,
        qty,
        before,
        after,
        reference || null,
        issued_to || null
      );
    });

    tx();

    const updated = db.prepare(`
      SELECT i.id AS item_id,
             i.name,
             i.category,
             i.unit,
             i.min_quantity,
             s.quantity_on_hand,
             s.quantity_reserved,
             (s.quantity_on_hand - s.quantity_reserved) AS quantity_available
      FROM items i
      LEFT JOIN stock s ON s.item_id = i.id
      WHERE i.id = ?
    `).get(item_id);

    res.json({
      success: true,
      message: 'Stock issued successfully',
      data: updated
    });
  } catch (err) {
    console.error('POST /stock/issue error:', err.message);
    res.status(500).json({
      success: false,
      message: 'Failed to issue stock'
    });
  }
});

// GET /api/stock/history?item_id=1&from=2025-12-01&to=2025-12-31
router.get('/history', (req, res) => {
  try {
    const db = dbManager.getInstance();
    const { item_id, from, to } = req.query;

    const whereParts = [];
    const params = [];

    if (item_id) {
      whereParts.push('h.item_id = ?');
      params.push(parseInt(item_id, 10));
    }

    if (from) {
      whereParts.push('h.created_at >= ?');
      params.push(from);
    }

    if (to) {
      whereParts.push('h.created_at <= ?');
      params.push(to + ' 23:59:59');
    }

    const whereSql = whereParts.length ? 'WHERE ' + whereParts.join(' AND ') : '';

    const rows = db.prepare(`
      SELECT
        h.id,
        h.item_id,
        i.name AS item_name,
        h.movement_type,
        h.quantity,
        h.stock_before,
        h.stock_after,
        h.reference,
        h.issued_to,
        h.created_by,
        u.username AS created_by_username,
        h.created_at
      FROM stock_history h
      JOIN items i ON i.id = h.item_id
      LEFT JOIN users u ON u.id = h.created_by
      ${whereSql}
      ORDER BY h.created_at ASC, h.id ASC
    `).all(...params);

    res.json({
      success: true,
      data: rows
    });
  } catch (err) {
    console.error('GET /stock/history error:', err.message);
    res.status(500).json({
      success: false,
      message: 'Failed to fetch stock history'
    });
  }
});


module.exports = router;
