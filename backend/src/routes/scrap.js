const express = require('express');
const path = require('path');
const fs = require('fs');
const authMiddleware = require('../middleware/auth');
const dbManager = require('../config/database');

const router = express.Router();
router.use(authMiddleware);

function canUseScrap(req) {
  return req.user?.role && req.user.role !== 'viewer';
}

function canApproveScrap(req) {
  const role = req.user?.role;
  return role === 'super_admin' || role === 'department_admin';
}

function parseSerials(input) {
  if (!input) return [];
  if (Array.isArray(input)) return input.map(x => String(x).trim()).filter(Boolean);
  return String(input).split(',').map(x => x.trim()).filter(Boolean);
}

function insertScrapHistory(db, payload) {
  db.prepare(`
    INSERT INTO scrap_history (scrap_id, batch_id, action, from_status, to_status, remarks, done_by, done_at, details)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    payload.scrap_id || null,
    payload.batch_id || null,
    payload.action,
    payload.from_status || null,
    payload.to_status || null,
    payload.remarks || null,
    payload.done_by || null,
    payload.done_at || new Date().toISOString(),
    payload.details ? JSON.stringify(payload.details) : null
  );
}

function getScrapDisplayName(row) {
  if (row.source_type === 'MASTER_ITEM') return row.item_name || '';
  return row.legacy_item_name || '';
}

router.get('/locations', (req, res) => {
  try {
    if (!canUseScrap(req)) return res.status(403).json({ success: false, message: 'No access' });
    const db = dbManager.getInstance();
    const rows = db.prepare(`
      SELECT id, code, name, is_active, created_at
      FROM scrap_locations
      WHERE is_active = 1
      ORDER BY name ASC
    `).all();
    res.json({ success: true, data: rows });
  } catch (err) {
    res.status(500).json({ success: false, message: 'Failed to load scrap locations' });
  }
});

router.post('/locations', (req, res) => {
  try {
    if (!canApproveScrap(req)) return res.status(403).json({ success: false, message: 'No access' });
    const db = dbManager.getInstance();
    const name = String(req.body?.name || '').trim();
    const code = String(req.body?.code || '').trim();
    if (!name) return res.status(400).json({ success: false, message: 'Location name is required' });
    const info = db.prepare(`
      INSERT INTO scrap_locations (code, name, is_active)
      VALUES (?, ?, 1)
    `).run(code || null, name);
    const row = db.prepare('SELECT * FROM scrap_locations WHERE id = ?').get(info.lastInsertRowid);
    res.status(201).json({ success: true, data: row });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message || 'Failed to create location' });
  }
});

router.post('/', (req, res) => {
  try {
    if (!canUseScrap(req)) return res.status(403).json({ success: false, message: 'No access' });
    const db = dbManager.getInstance();

    const sourceType = String(req.body?.source_type || '').trim();
    const qty = parseInt(req.body?.quantity, 10) || 0;
    const reason = String(req.body?.reason || '').trim();
    const remarks = String(req.body?.remarks || '').trim() || null;
    const scrapLocationId = parseInt(req.body?.scrap_location_id, 10) || null;
    const hasSerial = req.body?.has_serial ? 1 : 0;
    const serials = parseSerials(req.body?.serial_numbers);
    const createdAt = new Date().toISOString();

    if (!['MASTER_ITEM', 'LEGACY_ITEM'].includes(sourceType)) {
      return res.status(400).json({ success: false, message: 'Invalid source_type' });
    }
    if (qty <= 0) return res.status(400).json({ success: false, message: 'Quantity must be greater than 0' });
    if (!reason) return res.status(400).json({ success: false, message: 'Reason is required' });
    if (hasSerial && serials.length === 0) {
      return res.status(400).json({ success: false, message: 'Serial numbers required when has_serial is enabled' });
    }

    const departmentId = req.user?.department_id || parseInt(req.body?.department_id, 10) || null;
    let itemId = null;
    let legacyItemName = null;
    let legacyCategory = null;
    let legacyUnit = null;

    const tx = db.transaction(() => {
      if (sourceType === 'MASTER_ITEM') {
        itemId = parseInt(req.body?.item_id, 10) || 0;
        if (!itemId) throw new Error('item_id is required for master item');
        const item = db.prepare('SELECT id, has_serial, name FROM items WHERE id = ?').get(itemId);
        if (!item) throw new Error('Item not found');

        const stockRow = db.prepare('SELECT quantity_on_hand FROM stock WHERE item_id = ?').get(itemId);
        const before = stockRow ? stockRow.quantity_on_hand : 0;
        if (before < qty) throw new Error('Insufficient stock for scrap');
        const after = before - qty;

        db.prepare('UPDATE stock SET quantity_on_hand = ? WHERE item_id = ?').run(after, itemId);

        if (item.has_serial && serials.length > 0) {
          const updUnit = db.prepare(`
            UPDATE item_units
            SET status = 'scrap_pool', reference = ?, issued_date = ?
            WHERE item_id = ? AND serial_number = ? AND status = 'in_stock'
          `);
          for (const sn of serials) {
            const result = updUnit.run('SCRAP_POOL', createdAt, itemId, sn);
            if (result.changes === 0) throw new Error(`Serial ${sn} not available in stock`);
          }
        }

        db.prepare(`
          INSERT INTO stock_history (
            item_id, movement_type, quantity, stock_before, stock_after, reference, issued_to, serial_number, created_by, created_at,
            entry_mode, correction_reason
          )
          VALUES (?, 'ISSUE', ?, ?, ?, ?, ?, ?, ?, ?, 'ADJUSTMENT', ?)
        `).run(
          itemId,
          qty,
          before,
          after,
          'SCRAP_POOL',
          'SCRAP',
          serials.length ? serials.join(',') : null,
          req.user?.id || null,
          createdAt,
          reason
        );
      } else {
        legacyItemName = String(req.body?.legacy_item_name || '').trim();
        legacyCategory = String(req.body?.legacy_category || '').trim() || null;
        legacyUnit = String(req.body?.legacy_unit || '').trim() || null;
        if (!legacyItemName) throw new Error('legacy_item_name is required for legacy item');
      }

      const info = db.prepare(`
        INSERT INTO scrap_records (
          source_type, item_id, legacy_item_name, legacy_category, legacy_unit, has_serial, serial_numbers, quantity,
          department_id, scrap_location_id, reason, remarks, status, created_by, created_at, updated_at
        )
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'SCRAP_POOL', ?, ?, ?)
      `).run(
        sourceType,
        itemId,
        legacyItemName,
        legacyCategory,
        legacyUnit,
        hasSerial,
        serials.length ? serials.join(',') : null,
        qty,
        departmentId,
        scrapLocationId,
        reason,
        remarks,
        req.user?.id || null,
        createdAt,
        createdAt
      );

      insertScrapHistory(db, {
        scrap_id: info.lastInsertRowid,
        action: 'CREATE',
        to_status: 'SCRAP_POOL',
        remarks: reason,
        done_by: req.user?.id || null,
        done_at: createdAt,
        details: { source_type: sourceType, quantity: qty }
      });

      const row = db.prepare(`
        SELECT s.*, i.name AS item_name, l.name AS scrap_location_name
        FROM scrap_records s
        LEFT JOIN items i ON i.id = s.item_id
        LEFT JOIN scrap_locations l ON l.id = s.scrap_location_id
        WHERE s.id = ?
      `).get(info.lastInsertRowid);

      return row;
    });

    const created = tx();
    res.status(201).json({ success: true, message: 'Scrap item added to pool', data: created });
  } catch (err) {
    res.status(400).json({ success: false, message: err.message || 'Failed to create scrap record' });
  }
});

router.get('/pool', (req, res) => {
  try {
    if (!canUseScrap(req)) return res.status(403).json({ success: false, message: 'No access' });
    const db = dbManager.getInstance();
    const rows = db.prepare(`
      SELECT
        s.*,
        i.name AS item_name,
        l.name AS scrap_location_name,
        d.name AS department_name,
        u.username AS created_by_username
      FROM scrap_records s
      LEFT JOIN items i ON i.id = s.item_id
      LEFT JOIN scrap_locations l ON l.id = s.scrap_location_id
      LEFT JOIN departments d ON d.id = s.department_id
      LEFT JOIN users u ON u.id = s.created_by
      WHERE s.status = 'SCRAP_POOL'
      ORDER BY s.created_at DESC, s.id DESC
    `).all();
    res.json({ success: true, data: rows });
  } catch (err) {
    res.status(500).json({ success: false, message: 'Failed to load scrap pool' });
  }
});

router.put('/:id', (req, res) => {
  try {
    if (!canUseScrap(req)) return res.status(403).json({ success: false, message: 'No access' });
    const db = dbManager.getInstance();
    const scrapId = parseInt(req.params.id, 10);
    const existing = db.prepare('SELECT * FROM scrap_records WHERE id = ?').get(scrapId);
    if (!existing) return res.status(404).json({ success: false, message: 'Scrap record not found' });
    if (existing.status !== 'SCRAP_POOL') {
      return res.status(400).json({ success: false, message: 'Only pool items can be updated' });
    }

    const reason = String(req.body?.reason || existing.reason || '').trim();
    const remarks = String(req.body?.remarks || existing.remarks || '').trim() || null;
    const scrapLocationId = parseInt(req.body?.scrap_location_id, 10) || existing.scrap_location_id || null;
    const serials = parseSerials(req.body?.serial_numbers || existing.serial_numbers);

    db.prepare(`
      UPDATE scrap_records
      SET reason = ?, remarks = ?, scrap_location_id = ?, serial_numbers = ?, updated_at = ?
      WHERE id = ?
    `).run(reason, remarks, scrapLocationId, serials.join(','), new Date().toISOString(), scrapId);

    insertScrapHistory(db, {
      scrap_id: scrapId,
      action: 'UPDATE_POOL',
      from_status: 'SCRAP_POOL',
      to_status: 'SCRAP_POOL',
      remarks: 'Pool item updated',
      done_by: req.user?.id || null
    });

    res.json({ success: true, message: 'Scrap item updated' });
  } catch (err) {
    res.status(400).json({ success: false, message: err.message || 'Failed to update scrap item' });
  }
});

router.post('/batches', (req, res) => {
  try {
    if (!canUseScrap(req)) return res.status(403).json({ success: false, message: 'No access' });
    const db = dbManager.getInstance();
    const scrapIds = Array.isArray(req.body?.scrap_ids) ? req.body.scrap_ids.map(x => parseInt(x, 10)).filter(Boolean) : [];
    const remarks = String(req.body?.remarks || '').trim() || null;
    if (scrapIds.length === 0) return res.status(400).json({ success: false, message: 'Select at least one scrap item' });

    const now = new Date().toISOString();
    const tx = db.transaction(() => {
      const info = db.prepare(`
        INSERT INTO scrap_batches (status, remarks, created_by, created_at, updated_at)
        VALUES ('OPEN', ?, ?, ?, ?)
      `).run(remarks, req.user?.id || null, now, now);

      const batchId = info.lastInsertRowid;
      const batchCode = `SCRAP-${String(batchId).padStart(6, '0')}`;
      db.prepare('UPDATE scrap_batches SET batch_code = ? WHERE id = ?').run(batchCode, batchId);

      const insertItem = db.prepare(`
        INSERT INTO scrap_batch_items (batch_id, scrap_id, decision, created_at)
        VALUES (?, ?, 'PENDING', ?)
      `);
      const updateScrap = db.prepare(`
        UPDATE scrap_records
        SET status = 'IN_APPROVAL', current_batch_id = ?, updated_at = ?
        WHERE id = ? AND status = 'SCRAP_POOL'
      `);

      scrapIds.forEach(id => {
        const changed = updateScrap.run(batchId, now, id).changes;
        if (changed === 0) throw new Error(`Scrap item ${id} is not available in pool`);
        insertItem.run(batchId, id, now);
        insertScrapHistory(db, {
          scrap_id: id,
          batch_id: batchId,
          action: 'ADDED_TO_BATCH',
          from_status: 'SCRAP_POOL',
          to_status: 'IN_APPROVAL',
          remarks: `Added to ${batchCode}`,
          done_by: req.user?.id || null,
          done_at: now
        });
      });

      return { batch_id: batchId, batch_code: batchCode };
    });

    const data = tx();
    res.status(201).json({ success: true, message: 'Approval batch created', data });
  } catch (err) {
    res.status(400).json({ success: false, message: err.message || 'Failed to create batch' });
  }
});

router.get('/batches', (req, res) => {
  try {
    if (!canUseScrap(req)) return res.status(403).json({ success: false, message: 'No access' });
    const db = dbManager.getInstance();
    const rows = db.prepare(`
      SELECT
        b.*,
        u.username AS created_by_username,
        au.username AS approved_by_username,
        (SELECT COUNT(*) FROM scrap_batch_items bi WHERE bi.batch_id = b.id) AS total_items,
        (SELECT COUNT(*) FROM scrap_batch_items bi WHERE bi.batch_id = b.id AND bi.decision = 'APPROVED') AS approved_items,
        (SELECT COUNT(*) FROM scrap_batch_items bi WHERE bi.batch_id = b.id AND bi.decision = 'REJECTED') AS rejected_items,
        (SELECT COUNT(*) FROM scrap_documents sd WHERE sd.batch_id = b.id) AS doc_count
      FROM scrap_batches b
      LEFT JOIN users u ON u.id = b.created_by
      LEFT JOIN users au ON au.id = b.approved_by
      ORDER BY b.created_at DESC, b.id DESC
    `).all();
    res.json({ success: true, data: rows });
  } catch (err) {
    res.status(500).json({ success: false, message: 'Failed to fetch scrap batches' });
  }
});

router.get('/batches/:id/items', (req, res) => {
  try {
    if (!canUseScrap(req)) return res.status(403).json({ success: false, message: 'No access' });
    const db = dbManager.getInstance();
    const batchId = parseInt(req.params.id, 10);
    const items = db.prepare(`
      SELECT
        bi.*,
        s.source_type,
        s.item_id,
        s.legacy_item_name,
        s.legacy_category,
        s.legacy_unit,
        s.quantity,
        s.reason,
        s.status,
        s.serial_numbers,
        i.name AS item_name,
        l.name AS scrap_location_name
      FROM scrap_batch_items bi
      JOIN scrap_records s ON s.id = bi.scrap_id
      LEFT JOIN items i ON i.id = s.item_id
      LEFT JOIN scrap_locations l ON l.id = s.scrap_location_id
      WHERE bi.batch_id = ?
      ORDER BY bi.id ASC
    `).all(batchId);

    const docs = db.prepare(`
      SELECT id, file_name, file_path, uploaded_at
      FROM scrap_documents
      WHERE batch_id = ?
      ORDER BY id DESC
    `).all(batchId);

    res.json({ success: true, data: { items, documents: docs } });
  } catch (err) {
    res.status(500).json({ success: false, message: 'Failed to fetch batch items' });
  }
});

router.post('/batches/:id/approve', (req, res) => {
  try {
    if (!canApproveScrap(req)) return res.status(403).json({ success: false, message: 'Only department_admin/super_admin can approve' });
    const db = dbManager.getInstance();
    const batchId = parseInt(req.params.id, 10);
    const decisions = Array.isArray(req.body?.decisions) ? req.body.decisions : [];
    const now = new Date().toISOString();

    const batch = db.prepare('SELECT * FROM scrap_batches WHERE id = ?').get(batchId);
    if (!batch) return res.status(404).json({ success: false, message: 'Batch not found' });
    if (batch.status === 'APPROVED') return res.status(400).json({ success: false, message: 'Batch already approved' });

    const decisionMap = new Map();
    decisions.forEach(d => {
      const sid = parseInt(d.scrap_id, 10);
      const dec = String(d.decision || '').toUpperCase();
      if (sid && (dec === 'APPROVE' || dec === 'REJECT')) {
        decisionMap.set(sid, { decision: dec, remarks: String(d.remarks || '').trim() || null });
      }
    });

    const tx = db.transaction(() => {
      const items = db.prepare(`
        SELECT bi.*, s.*
        FROM scrap_batch_items bi
        JOIN scrap_records s ON s.id = bi.scrap_id
        WHERE bi.batch_id = ?
      `).all(batchId);

      const updBatchItem = db.prepare(`
        UPDATE scrap_batch_items
        SET decision = ?, decision_remarks = ?, decided_by = ?, decided_at = ?
        WHERE id = ?
      `);
      const updScrap = db.prepare(`
        UPDATE scrap_records
        SET status = ?, current_batch_id = ?, updated_at = ?
        WHERE id = ?
      `);

      let approvedCount = 0;
      let rejectedCount = 0;

      items.forEach(row => {
        const chosen = decisionMap.get(row.scrap_id);
        const decision = chosen ? chosen.decision : 'APPROVE';
        const remarks = chosen ? chosen.remarks : null;

        if (decision === 'REJECT') {
          rejectedCount += 1;
          updBatchItem.run('REJECTED', remarks, req.user?.id || null, now, row.id);
          updScrap.run('SCRAP_POOL', null, now, row.scrap_id);

          // Reverse stock movement for master items rejected by management
          if (row.source_type === 'MASTER_ITEM' && row.item_id) {
            const qty = parseInt(row.quantity, 10) || 0;
            const stockRow = db.prepare('SELECT quantity_on_hand FROM stock WHERE item_id = ?').get(row.item_id);
            const before = stockRow ? stockRow.quantity_on_hand : 0;
            const after = before + qty;
            db.prepare('UPDATE stock SET quantity_on_hand = ? WHERE item_id = ?').run(after, row.item_id);

            const serials = parseSerials(row.serial_numbers);
            if (serials.length > 0) {
              const updUnit = db.prepare(`
                UPDATE item_units
                SET status='in_stock', reference='SCRAP_REJECT_REVERT', issued_to=NULL, issued_date=NULL
                WHERE item_id = ? AND serial_number = ?
              `);
              serials.forEach(sn => updUnit.run(row.item_id, sn));
            }

            db.prepare(`
              INSERT INTO stock_history (
                item_id, movement_type, quantity, stock_before, stock_after, reference, issued_to, serial_number, created_by, created_at,
                entry_mode, correction_reason
              )
              VALUES (?, 'RECEIVE', ?, ?, ?, ?, ?, ?, ?, ?, 'ADJUSTMENT', ?)
            `).run(
              row.item_id,
              qty,
              before,
              after,
              `SCRAP_REJECT_BATCH_${batchId}`,
              'SCRAP',
              row.serial_numbers || null,
              req.user?.id || null,
              now,
              remarks || 'Rejected in management approval'
            );
          }

          insertScrapHistory(db, {
            scrap_id: row.scrap_id,
            batch_id: batchId,
            action: 'REJECTED_IN_BATCH',
            from_status: 'IN_APPROVAL',
            to_status: 'SCRAP_POOL',
            remarks: remarks || 'Rejected by management',
            done_by: req.user?.id || null,
            done_at: now
          });
        } else {
          approvedCount += 1;
          updBatchItem.run('APPROVED', remarks, req.user?.id || null, now, row.id);
          updScrap.run('APPROVED', batchId, now, row.scrap_id);
          insertScrapHistory(db, {
            scrap_id: row.scrap_id,
            batch_id: batchId,
            action: 'APPROVED_IN_BATCH',
            from_status: 'IN_APPROVAL',
            to_status: 'APPROVED',
            remarks: remarks || 'Approved by management',
            done_by: req.user?.id || null,
            done_at: now
          });
        }
      });

      const batchStatus = rejectedCount > 0 ? 'PARTIAL_REJECTED' : 'APPROVED';
      db.prepare(`
        UPDATE scrap_batches
        SET status = ?, approved_by = ?, approved_at = ?, updated_at = ?
        WHERE id = ?
      `).run(batchStatus, req.user?.id || null, now, now, batchId);

      insertScrapHistory(db, {
        batch_id: batchId,
        action: 'BATCH_APPROVED',
        to_status: batchStatus,
        remarks: `Approved:${approvedCount}, Rejected:${rejectedCount}`,
        done_by: req.user?.id || null,
        done_at: now
      });
    });

    tx();
    res.json({ success: true, message: 'Batch decision saved successfully' });
  } catch (err) {
    res.status(400).json({ success: false, message: err.message || 'Failed to approve/reject batch' });
  }
});

router.post('/batches/:id/document', (req, res) => {
  try {
    if (!canApproveScrap(req)) return res.status(403).json({ success: false, message: 'No access' });
    const db = dbManager.getInstance();
    const batchId = parseInt(req.params.id, 10);
    const batch = db.prepare('SELECT id FROM scrap_batches WHERE id = ?').get(batchId);
    if (!batch) return res.status(404).json({ success: false, message: 'Batch not found' });

    const fileName = String(req.body?.file_name || '').trim();
    const base64 = String(req.body?.file_content_base64 || '').trim();
    if (!fileName || !base64) {
      return res.status(400).json({ success: false, message: 'file_name and file_content_base64 are required' });
    }

    const safeName = fileName.replace(/[^a-zA-Z0-9._-]/g, '_');
    const ext = path.extname(safeName) || '.bin';
    const finalName = `batch_${batchId}_${Date.now()}${ext}`;
    const dir = path.join(__dirname, '../../public/assets/scrap-approvals');
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    const absPath = path.join(dir, finalName);
    fs.writeFileSync(absPath, Buffer.from(base64, 'base64'));

    const publicPath = `/assets/scrap-approvals/${finalName}`;
    const info = db.prepare(`
      INSERT INTO scrap_documents (batch_id, file_name, file_path, uploaded_by, uploaded_at)
      VALUES (?, ?, ?, ?, ?)
    `).run(batchId, safeName, publicPath, req.user?.id || null, new Date().toISOString());

    insertScrapHistory(db, {
      batch_id: batchId,
      action: 'UPLOAD_APPROVAL_COPY',
      remarks: safeName,
      done_by: req.user?.id || null,
      details: { file_path: publicPath }
    });

    const row = db.prepare('SELECT * FROM scrap_documents WHERE id = ?').get(info.lastInsertRowid);
    res.status(201).json({ success: true, message: 'Approval copy uploaded', data: row });
  } catch (err) {
    res.status(400).json({ success: false, message: err.message || 'Failed to upload approval copy' });
  }
});

router.post('/:id/handover', (req, res) => {
  try {
    if (!canUseScrap(req)) return res.status(403).json({ success: false, message: 'No access' });
    const db = dbManager.getInstance();
    const scrapId = parseInt(req.params.id, 10);
    const row = db.prepare('SELECT * FROM scrap_records WHERE id = ?').get(scrapId);
    if (!row) return res.status(404).json({ success: false, message: 'Scrap record not found' });
    if (row.status !== 'APPROVED') {
      return res.status(400).json({ success: false, message: 'Only approved items can be handed over' });
    }
    const handedTo = String(req.body?.handed_to || '').trim();
    const ref = String(req.body?.handover_reference || '').trim() || null;
    if (!handedTo) return res.status(400).json({ success: false, message: 'handed_to is required' });

    const now = new Date().toISOString();
    db.prepare(`
      UPDATE scrap_records
      SET status='HANDED_OVER', handed_to=?, handover_reference=?, handover_date=?, updated_at=?
      WHERE id=?
    `).run(handedTo, ref, now, now, scrapId);

    insertScrapHistory(db, {
      scrap_id: scrapId,
      action: 'HANDED_OVER',
      from_status: 'APPROVED',
      to_status: 'HANDED_OVER',
      remarks: `Handed to ${handedTo}`,
      done_by: req.user?.id || null
    });

    res.json({ success: true, message: 'Scrap item marked as handed over' });
  } catch (err) {
    res.status(400).json({ success: false, message: err.message || 'Failed to mark handover' });
  }
});

router.post('/:id/close', (req, res) => {
  try {
    if (!canApproveScrap(req)) return res.status(403).json({ success: false, message: 'No access' });
    const db = dbManager.getInstance();
    const scrapId = parseInt(req.params.id, 10);
    const row = db.prepare('SELECT * FROM scrap_records WHERE id = ?').get(scrapId);
    if (!row) return res.status(404).json({ success: false, message: 'Scrap record not found' });
    if (row.status !== 'HANDED_OVER') {
      return res.status(400).json({ success: false, message: 'Only handed-over items can be closed' });
    }

    const now = new Date().toISOString();
    db.prepare(`
      UPDATE scrap_records
      SET status='CLOSED', closed_by=?, closed_at=?, updated_at=?
      WHERE id=?
    `).run(req.user?.id || null, now, now, scrapId);

    insertScrapHistory(db, {
      scrap_id: scrapId,
      action: 'CLOSED',
      from_status: 'HANDED_OVER',
      to_status: 'CLOSED',
      remarks: 'Closed after handover',
      done_by: req.user?.id || null
    });

    res.json({ success: true, message: 'Scrap item closed' });
  } catch (err) {
    res.status(400).json({ success: false, message: err.message || 'Failed to close scrap item' });
  }
});

router.get('/', (req, res) => {
  try {
    if (!canUseScrap(req)) return res.status(403).json({ success: false, message: 'No access' });
    const db = dbManager.getInstance();
    const { status, batch_id } = req.query;
    const where = [];
    const params = [];
    if (status) {
      where.push('s.status = ?');
      params.push(String(status));
    }
    if (batch_id) {
      where.push('s.current_batch_id = ?');
      params.push(parseInt(batch_id, 10));
    }
    const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';
    const rows = db.prepare(`
      SELECT
        s.*,
        i.name AS item_name,
        l.name AS scrap_location_name,
        d.name AS department_name,
        b.batch_code
      FROM scrap_records s
      LEFT JOIN items i ON i.id = s.item_id
      LEFT JOIN scrap_locations l ON l.id = s.scrap_location_id
      LEFT JOIN departments d ON d.id = s.department_id
      LEFT JOIN scrap_batches b ON b.id = s.current_batch_id
      ${whereSql}
      ORDER BY s.created_at DESC, s.id DESC
    `).all(...params);
    const data = rows.map(r => ({
      ...r,
      item_display_name: getScrapDisplayName(r)
    }));
    res.json({ success: true, data });
  } catch (err) {
    res.status(500).json({ success: false, message: 'Failed to fetch scrap records' });
  }
});

module.exports = router;
