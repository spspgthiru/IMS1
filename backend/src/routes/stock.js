// backend/src/routes/stock.js
const express = require('express');
const authMiddleware = require('../middleware/auth');
const dbManager = require('../config/database');

const router = express.Router();

// enforce authentication on all stock routes
router.use(authMiddleware);

function hasCorrectionAccess(req) {
  const role = req.user?.role;
  return role === 'super_admin' || role === 'department_admin';
}

function parseSerialList(serialCsv) {
  if (!serialCsv) return [];
  return String(serialCsv)
    .split(',')
    .map(s => s.trim())
    .filter(Boolean);
}

function reverseMovementType(type) {
  return type === 'RECEIVE' ? 'ISSUE' : 'RECEIVE';
}

function applySerialReversal(db, itemId, reverseType, serials, reason, txnDate) {
  if (!Array.isArray(serials) || serials.length === 0) return;

  if (reverseType === 'ISSUE') {
    const updToIssued = db.prepare(`
      UPDATE item_units
      SET status='issued', issued_to='CORRECTION', issued_date=?, reference=?
      WHERE item_id = ? AND serial_number = ? AND status = 'in_stock'
    `);
    for (const sn of serials) {
      const res = updToIssued.run(txnDate, reason || null, itemId, sn);
      if (res.changes === 0) {
        throw new Error(`Serial ${sn} not available in stock for correction`);
      }
    }
  } else {
    const updToStock = db.prepare(`
      UPDATE item_units
      SET status='in_stock', issued_to=NULL, issued_date=NULL, reference=?
      WHERE item_id = ? AND serial_number = ?
    `);
    const insUnit = db.prepare(`
      INSERT INTO item_units (item_id, serial_number, status, reference, created_at)
      VALUES (?, ?, 'in_stock', ?, ?)
    `);
    for (const sn of serials) {
      const res = updToStock.run(reason || null, itemId, sn);
      if (res.changes === 0) {
        insUnit.run(itemId, sn, reason || null, txnDate);
      }
    }
  }
}

function insertCorrectionLog(db, payload) {
  db.prepare(`
    INSERT INTO stock_corrections (
      history_id, related_history_id, action, reason, performed_by, performed_at, details
    )
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `).run(
    payload.history_id,
    payload.related_history_id || null,
    payload.action,
    payload.reason,
    payload.performed_by || null,
    payload.performed_at || new Date().toISOString(),
    payload.details ? JSON.stringify(payload.details) : null
  );
}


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
        i.has_serial,
        s.quantity_on_hand,
        s.quantity_reserved,
        (s.quantity_on_hand - s.quantity_reserved) AS quantity_available,
        -- counts from item_units when serial tracking is enabled
        (SELECT COUNT(*) FROM item_units iu WHERE iu.item_id = i.id AND iu.status = 'in_stock') AS available_units,
        (SELECT COUNT(*) FROM item_units iu WHERE iu.item_id = i.id AND iu.status = 'issued') AS issued_units,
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
    const { item_id, quantity, reference, transaction_date, serial_numbers } = req.body;

    const qty = parseInt(quantity, 10);
    if (!item_id || !qty || qty <= 0) {
      return res.status(400).json({
        success: false,
        message: 'Invalid item or quantity'
      });
    }

    // ✅ Use provided date or current date
    const txnDate = transaction_date
      ? new Date(transaction_date).toISOString()
      : new Date().toISOString();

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

      // insert stock history, including serial numbers if provided
      db.prepare(`
        INSERT INTO stock_history (
          item_id,
          movement_type,
          quantity,
          stock_before,
          stock_after,
          reference,
          issued_to,
          serial_number,
          created_by,
          created_at
        )
        VALUES (?, 'RECEIVE', ?, ?, ?, ?, NULL, ?, ?, ?)
      `).run(
        item_id,
        qty,
        before,
        after,
        reference || null,
        serial_numbers && Array.isArray(serial_numbers) ? serial_numbers.join(',') : null,
        req.user?.id || null,
        txnDate
      );

      // if serial tracking enabled, insert units
      if (item.has_serial && Array.isArray(serial_numbers) && serial_numbers.length) {
        const insUnit = db.prepare(`
          INSERT INTO item_units (item_id, serial_number, status, reference, created_at)
          VALUES (?, ?, 'in_stock', ?, ?)
        `);
        for (const sn of serial_numbers) {
          insUnit.run(item_id, sn, reference || null, txnDate);
        }
      }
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
    const { item_id, quantity, issued_to, reference, transaction_date, selected_serials } = req.body;

    const qty = parseInt(quantity, 10);
    if (!item_id || !qty || qty <= 0) {
      return res.status(400).json({
        success: false,
        message: 'Invalid item or quantity'
      });
    }

    // ✅ Use provided date or current date
    const txnDate = transaction_date
      ? new Date(transaction_date).toISOString()
      : new Date().toISOString();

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

      // ✅ Insert stock history WITH txnDate + created_by
      db.prepare(`
        INSERT INTO stock_history (
          item_id,
          movement_type,
          quantity,
          stock_before,
          stock_after,
          reference,
          issued_to,
          serial_number,
          created_by,
          created_at
        )
        VALUES (?, 'ISSUE', ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        item_id,
        qty,
        before,
        after,
        reference || null,
        issued_to || null,
        selected_serials && Array.isArray(selected_serials) ? selected_serials.join(',') : null,
        req.user?.id || null,
        txnDate
      );

      // update item_units if applicable
      if (item.has_serial && Array.isArray(selected_serials) && selected_serials.length) {
        const updUnit = db.prepare(`
          UPDATE item_units
          SET status='issued', issued_to=?, issued_date=?, reference=?
          WHERE serial_number = ? AND item_id = ?
        `);
        for (const sn of selected_serials) {
          updUnit.run(issued_to || null, txnDate, reference || null, sn, item_id);
        }
      }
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

// POST /api/stock/reverse/:id -> create opposite transaction as correction
router.post('/reverse/:id', (req, res) => {
  try {
    if (!hasCorrectionAccess(req)) {
      return res.status(403).json({
        success: false,
        message: 'Only department_admin or super_admin can reverse transactions'
      });
    }

    const db = dbManager.getInstance();
    const historyId = parseInt(req.params.id, 10);
    const reason = String(req.body?.reason || '').trim();
    const txnDate = req.body?.transaction_date
      ? new Date(req.body.transaction_date).toISOString()
      : new Date().toISOString();

    if (!historyId) {
      return res.status(400).json({ success: false, message: 'Invalid transaction id' });
    }
    if (!reason) {
      return res.status(400).json({ success: false, message: 'Reason is required' });
    }

    const original = db.prepare(`
      SELECT h.*, i.has_serial, i.name AS item_name
      FROM stock_history h
      JOIN items i ON i.id = h.item_id
      WHERE h.id = ?
    `).get(historyId);

    if (!original) {
      return res.status(404).json({ success: false, message: 'Transaction not found' });
    }
    if ((original.entry_mode || 'NORMAL') !== 'NORMAL') {
      return res.status(400).json({
        success: false,
        message: 'Only normal transactions can be reversed'
      });
    }

    const existingCorrection = db.prepare(`
      SELECT id
      FROM stock_history
      WHERE parent_history_id = ? AND entry_mode IN ('REVERSAL', 'VOID')
      LIMIT 1
    `).get(historyId);
    if (existingCorrection) {
      return res.status(400).json({
        success: false,
        message: 'This transaction is already corrected'
      });
    }

    const reverseType = reverseMovementType(original.movement_type);
    const qty = parseInt(original.quantity, 10);
    const serials = parseSerialList(original.serial_number);
    let newHistoryId = null;

    const tx = db.transaction(() => {
      const stockRow = db.prepare(`
        SELECT quantity_on_hand AS on_hand
        FROM stock
        WHERE item_id = ?
      `).get(original.item_id);

      if (!stockRow) throw new Error('Stock row not found for item');
      const before = stockRow.on_hand || 0;

      if (reverseType === 'ISSUE' && before < qty) {
        throw new Error('Insufficient stock to reverse this transaction');
      }

      const after = reverseType === 'ISSUE' ? before - qty : before + qty;

      db.prepare(`
        UPDATE stock
        SET quantity_on_hand = ?
        WHERE item_id = ?
      `).run(after, original.item_id);

      if (original.has_serial && serials.length) {
        applySerialReversal(db, original.item_id, reverseType, serials, reason, txnDate);
      }

      const info = db.prepare(`
        INSERT INTO stock_history (
          item_id,
          movement_type,
          quantity,
          stock_before,
          stock_after,
          reference,
          issued_to,
          serial_number,
          created_by,
          created_at,
          parent_history_id,
          entry_mode,
          correction_reason
        )
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'REVERSAL', ?)
      `).run(
        original.item_id,
        reverseType,
        qty,
        before,
        after,
        `REVERSAL OF #${historyId}`,
        reverseType === 'ISSUE' ? 'CORRECTION' : null,
        serials.length ? serials.join(',') : null,
        req.user?.id || null,
        txnDate,
        historyId,
        reason
      );
      newHistoryId = info.lastInsertRowid;

      db.prepare(`
        UPDATE stock_history
        SET corrected_by = ?, corrected_at = ?
        WHERE id = ?
      `).run(req.user?.id || null, txnDate, historyId);

      insertCorrectionLog(db, {
        history_id: historyId,
        related_history_id: newHistoryId,
        action: 'REVERSAL',
        reason,
        performed_by: req.user?.id || null,
        performed_at: txnDate,
        details: { reverse_type: reverseType, quantity: qty }
      });
    });

    tx();

    res.json({
      success: true,
      message: 'Transaction reversed successfully',
      data: { original_id: historyId, reversal_id: newHistoryId }
    });
  } catch (err) {
    console.error('POST /stock/reverse/:id error:', err.message);
    res.status(400).json({
      success: false,
      message: err.message || 'Failed to reverse transaction'
    });
  }
});

// POST /api/stock/void/:id -> soft-delete with audit by creating opposite entry
router.post('/void/:id', (req, res) => {
  try {
    if (!hasCorrectionAccess(req)) {
      return res.status(403).json({
        success: false,
        message: 'Only department_admin or super_admin can void transactions'
      });
    }

    const db = dbManager.getInstance();
    const historyId = parseInt(req.params.id, 10);
    const reason = String(req.body?.reason || '').trim();
    const txnDate = req.body?.transaction_date
      ? new Date(req.body.transaction_date).toISOString()
      : new Date().toISOString();

    if (!historyId) {
      return res.status(400).json({ success: false, message: 'Invalid transaction id' });
    }
    if (!reason) {
      return res.status(400).json({ success: false, message: 'Reason is required' });
    }

    const original = db.prepare(`
      SELECT h.*, i.has_serial
      FROM stock_history h
      JOIN items i ON i.id = h.item_id
      WHERE h.id = ?
    `).get(historyId);

    if (!original) {
      return res.status(404).json({ success: false, message: 'Transaction not found' });
    }
    if (original.is_void) {
      return res.status(400).json({ success: false, message: 'Transaction is already voided' });
    }
    if ((original.entry_mode || 'NORMAL') !== 'NORMAL') {
      return res.status(400).json({ success: false, message: 'Only normal transactions can be voided' });
    }

    const existingCorrection = db.prepare(`
      SELECT id
      FROM stock_history
      WHERE parent_history_id = ? AND entry_mode IN ('REVERSAL', 'VOID')
      LIMIT 1
    `).get(historyId);
    if (existingCorrection) {
      return res.status(400).json({ success: false, message: 'This transaction is already corrected' });
    }

    const reverseType = reverseMovementType(original.movement_type);
    const qty = parseInt(original.quantity, 10);
    const serials = parseSerialList(original.serial_number);
    let newHistoryId = null;

    const tx = db.transaction(() => {
      const stockRow = db.prepare(`
        SELECT quantity_on_hand AS on_hand
        FROM stock
        WHERE item_id = ?
      `).get(original.item_id);

      if (!stockRow) throw new Error('Stock row not found for item');
      const before = stockRow.on_hand || 0;

      if (reverseType === 'ISSUE' && before < qty) {
        throw new Error('Insufficient stock to void this transaction');
      }

      const after = reverseType === 'ISSUE' ? before - qty : before + qty;

      db.prepare(`
        UPDATE stock
        SET quantity_on_hand = ?
        WHERE item_id = ?
      `).run(after, original.item_id);

      if (original.has_serial && serials.length) {
        applySerialReversal(db, original.item_id, reverseType, serials, reason, txnDate);
      }

      const info = db.prepare(`
        INSERT INTO stock_history (
          item_id,
          movement_type,
          quantity,
          stock_before,
          stock_after,
          reference,
          issued_to,
          serial_number,
          created_by,
          created_at,
          parent_history_id,
          entry_mode,
          correction_reason
        )
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'VOID', ?)
      `).run(
        original.item_id,
        reverseType,
        qty,
        before,
        after,
        `VOID OF #${historyId}`,
        reverseType === 'ISSUE' ? 'CORRECTION' : null,
        serials.length ? serials.join(',') : null,
        req.user?.id || null,
        txnDate,
        historyId,
        reason
      );
      newHistoryId = info.lastInsertRowid;

      db.prepare(`
        UPDATE stock_history
        SET is_void = 1, void_reason = ?, corrected_by = ?, corrected_at = ?
        WHERE id = ?
      `).run(reason, req.user?.id || null, txnDate, historyId);

      insertCorrectionLog(db, {
        history_id: historyId,
        related_history_id: newHistoryId,
        action: 'VOID',
        reason,
        performed_by: req.user?.id || null,
        performed_at: txnDate,
        details: { reverse_type: reverseType, quantity: qty }
      });
    });

    tx();

    res.json({
      success: true,
      message: 'Transaction voided successfully',
      data: { original_id: historyId, void_entry_id: newHistoryId }
    });
  } catch (err) {
    console.error('POST /stock/void/:id error:', err.message);
    res.status(400).json({
      success: false,
      message: err.message || 'Failed to void transaction'
    });
  }
});


// GET /api/stock/history?item_id=1&from=2025-12-01&to=2025-12-31
router.get('/history', (req, res) => {
  try {
    const db = dbManager.getInstance();
    const { item_id, from, to, type } = req.query;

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

    // ✅ CORRECT type filter
    if (type && (type === 'RECEIVE' || type === 'ISSUE')) {
      whereParts.push('h.movement_type = ?');
      params.push(type);
    }

    const whereSql = whereParts.length
      ? 'WHERE ' + whereParts.join(' AND ')
      : '';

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
        h.serial_number,
        h.created_by,
        u.username AS created_by_username,
        h.parent_history_id,
        h.entry_mode,
        h.correction_reason,
        h.is_void,
        h.void_reason,
        h.corrected_by,
        cu.username AS corrected_by_username,
        h.corrected_at,
        h.created_at
      FROM stock_history h
      JOIN items i ON i.id = h.item_id
      LEFT JOIN users u ON u.id = h.created_by
      LEFT JOIN users cu ON cu.id = h.corrected_by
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




// new route for fetching units (used by frontend issue flow)
router.get('/item-units', (req, res) => {
  try {
    const db = dbManager.getInstance();
    const { item_id, status } = req.query;
    const parts = [];
    const params = [];
    if (item_id) {
      parts.push('item_id = ?');
      params.push(parseInt(item_id, 10));
    }
    if (status) {
      parts.push('status = ?');
      params.push(status);
    }
    const where = parts.length ? 'WHERE ' + parts.join(' AND ') : '';
    const rows = db.prepare(`
      SELECT * FROM item_units ${where} ORDER BY id ASC
    `).all(...params);
    res.json({ success: true, data: rows });
  } catch (err) {
    console.error('GET /stock/item-units error:', err.message);
    res.status(500).json({ success: false, message: 'Failed to fetch item units' });
  }
});

module.exports = router;
