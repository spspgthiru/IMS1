const express = require('express');
const authMiddleware = require('../middleware/auth');
const dbManager = require('../config/database');
const {
  getEmailSettings,
  saveEmailSettings,
  sendTestEmail,
  getScrapAlertSettings,
  saveScrapAlertSettings,
  sendLowStockAlertsNow,
  sendScrapAlertNow
} = require('../services/emailAlerts');
const { getAiSettings, saveAiSettings } = require('../services/aiItemVerify');

const router = express.Router();
router.use(authMiddleware);

function ensureSuperAdmin(req, res) {
  if (req.user?.role !== 'super_admin') {
    res.status(403).json({
      success: false,
      message: 'Only super admin can access settings'
    });
    return false;
  }
  return true;
}

router.get('/email', (req, res) => {
  try {
    if (!ensureSuperAdmin(req, res)) return;
    const db = dbManager.getInstance();
    const settings = getEmailSettings(db);
    res.json({ success: true, data: settings });
  } catch (err) {
    res.status(500).json({
      success: false,
      message: 'Failed to load email settings'
    });
  }
});

router.put('/email', (req, res) => {
  try {
    if (!ensureSuperAdmin(req, res)) return;
    const db = dbManager.getInstance();
    const settings = saveEmailSettings(db, req.body || {});
    res.json({
      success: true,
      message: 'Email settings saved',
      data: settings
    });
  } catch (err) {
    res.status(500).json({
      success: false,
      message: 'Failed to save email settings'
    });
  }
});

router.post('/email/test', async (req, res) => {
  try {
    if (!ensureSuperAdmin(req, res)) return;
    const db = dbManager.getInstance();
    await sendTestEmail(db, req.body || {});
    res.json({
      success: true,
      message: 'Test email sent successfully'
    });
  } catch (err) {
    res.status(400).json({
      success: false,
      message: err.message || 'Test email failed'
    });
  }
});

router.get('/ai', (req, res) => {
  try {
    const db = dbManager.getInstance();
    const settings = getAiSettings(db);
    // Super admin gets full AI config; other roles only need enabled flag.
    if (req.user?.role === 'super_admin') {
      return res.json({ success: true, data: settings });
    }
    return res.json({
      success: true,
      data: { enabled: !!settings.enabled }
    });
  } catch (err) {
    res.status(500).json({
      success: false,
      message: 'Failed to load AI settings'
    });
  }
});

router.put('/ai', (req, res) => {
  try {
    if (!ensureSuperAdmin(req, res)) return;
    const db = dbManager.getInstance();
    const settings = saveAiSettings(db, req.body || {});
    res.json({
      success: true,
      message: 'AI settings saved',
      data: settings
    });
  } catch (err) {
    res.status(500).json({
      success: false,
      message: 'Failed to save AI settings'
    });
  }
});

router.get('/scrap-alert', (req, res) => {
  try {
    if (!ensureSuperAdmin(req, res)) return;
    const db = dbManager.getInstance();
    const settings = getScrapAlertSettings(db);
    res.json({ success: true, data: settings });
  } catch (err) {
    res.status(500).json({
      success: false,
      message: 'Failed to load scrap alert settings'
    });
  }
});

router.put('/scrap-alert', (req, res) => {
  try {
    if (!ensureSuperAdmin(req, res)) return;
    const db = dbManager.getInstance();
    const settings = saveScrapAlertSettings(db, req.body || {});
    res.json({
      success: true,
      message: 'Scrap alert settings saved',
      data: settings
    });
  } catch (err) {
    res.status(500).json({
      success: false,
      message: 'Failed to save scrap alert settings'
    });
  }
});

router.post('/alerts/trigger', async (req, res) => {
  try {
    if (!ensureSuperAdmin(req, res)) return;
    const db = dbManager.getInstance();
    const type = String(req.body?.type || '').trim().toLowerCase();
    if (!['low_stock', 'scrap', 'both'].includes(type)) {
      return res.status(400).json({
        success: false,
        message: 'type must be low_stock, scrap, or both'
      });
    }

    const emailSettings = getEmailSettings(db);
    const scrapSettings = getScrapAlertSettings(db);
    const result = {};

    if (type === 'low_stock' || type === 'both') {
      result.low_stock = await sendLowStockAlertsNow(db, emailSettings);
    }
    if (type === 'scrap' || type === 'both') {
      result.scrap = await sendScrapAlertNow(db, emailSettings, scrapSettings, { ignore_threshold: true });
    }

    res.json({
      success: true,
      message: 'Manual alert trigger completed',
      data: result
    });
  } catch (err) {
    res.status(400).json({
      success: false,
      message: err.message || 'Failed to trigger alerts'
    });
  }
});

module.exports = router;
