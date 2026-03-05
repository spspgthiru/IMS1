const nodemailer = require('nodemailer');
const dbManager = require('../config/database');
const logger = require('../utils/logger');

const EMAIL_SETTINGS_KEY = 'email_settings';
const EMAIL_LAST_SENT_KEY = 'email_alert_last_sent_at';
const SCRAP_ALERT_SETTINGS_KEY = 'scrap_alert_settings';
const SCRAP_ALERT_LAST_SENT_KEY = 'scrap_alert_last_sent_at';

const DEFAULT_EMAIL_SETTINGS = {
  enabled: false,
  schedule: 'weekly',
  smtp_host: '192.168.0.3',
  smtp_port: 587,
  from_email: '',
  from_password: ''
};

const DEFAULT_SCRAP_ALERT_SETTINGS = {
  enabled: false,
  threshold_count: 5,
  schedule: 'weekly'
};

function normalizeEmailSettings(input = {}) {
  const scheduleRaw = String(input.schedule || DEFAULT_EMAIL_SETTINGS.schedule).toLowerCase();
  const allowed = ['daily', 'weekly', 'monthly'];
  const schedule = allowed.includes(scheduleRaw) ? scheduleRaw : DEFAULT_EMAIL_SETTINGS.schedule;

  return {
    enabled: input.enabled === true || input.enabled === 1 || input.enabled === '1',
    schedule,
    smtp_host: String(input.smtp_host || DEFAULT_EMAIL_SETTINGS.smtp_host).trim(),
    smtp_port: parseInt(input.smtp_port, 10) || DEFAULT_EMAIL_SETTINGS.smtp_port,
    from_email: String(input.from_email || '').trim(),
    from_password: String(input.from_password || '')
  };
}

function getEmailSettings(db) {
  const row = db.prepare('SELECT value FROM system_settings WHERE key = ?').get(EMAIL_SETTINGS_KEY);
  if (!row || !row.value) return { ...DEFAULT_EMAIL_SETTINGS };
  try {
    const parsed = JSON.parse(row.value);
    return normalizeEmailSettings({ ...DEFAULT_EMAIL_SETTINGS, ...parsed });
  } catch (err) {
    logger.warn('Failed parsing email settings, using defaults');
    return { ...DEFAULT_EMAIL_SETTINGS };
  }
}

function saveEmailSettings(db, settingsInput) {
  const settings = normalizeEmailSettings(settingsInput);
  db.prepare(`
    INSERT INTO system_settings (key, value, updated_at)
    VALUES (?, ?, CURRENT_TIMESTAMP)
    ON CONFLICT(key) DO UPDATE SET
      value = excluded.value,
      updated_at = CURRENT_TIMESTAMP
  `).run(EMAIL_SETTINGS_KEY, JSON.stringify(settings));
  return settings;
}

function normalizeScrapAlertSettings(input = {}) {
  const scheduleRaw = String(input.schedule || DEFAULT_SCRAP_ALERT_SETTINGS.schedule).toLowerCase();
  const allowed = ['daily', 'weekly', 'monthly'];
  const schedule = allowed.includes(scheduleRaw) ? scheduleRaw : DEFAULT_SCRAP_ALERT_SETTINGS.schedule;
  return {
    enabled: input.enabled === true || input.enabled === 1 || input.enabled === '1',
    threshold_count: parseInt(input.threshold_count, 10) || DEFAULT_SCRAP_ALERT_SETTINGS.threshold_count,
    schedule
  };
}

function getScrapAlertSettings(db) {
  const row = db.prepare('SELECT value FROM system_settings WHERE key = ?').get(SCRAP_ALERT_SETTINGS_KEY);
  if (!row || !row.value) return { ...DEFAULT_SCRAP_ALERT_SETTINGS };
  try {
    return normalizeScrapAlertSettings(JSON.parse(row.value));
  } catch (err) {
    return { ...DEFAULT_SCRAP_ALERT_SETTINGS };
  }
}

function saveScrapAlertSettings(db, input) {
  const settings = normalizeScrapAlertSettings(input);
  db.prepare(`
    INSERT INTO system_settings (key, value, updated_at)
    VALUES (?, ?, CURRENT_TIMESTAMP)
    ON CONFLICT(key) DO UPDATE SET
      value = excluded.value,
      updated_at = CURRENT_TIMESTAMP
  `).run(SCRAP_ALERT_SETTINGS_KEY, JSON.stringify(settings));
  return settings;
}

function getLastSentAt(db) {
  const row = db.prepare('SELECT value FROM system_settings WHERE key = ?').get(EMAIL_LAST_SENT_KEY);
  if (!row || !row.value) return null;
  return row.value;
}

function setLastSentAt(db, isoString) {
  db.prepare(`
    INSERT INTO system_settings (key, value, updated_at)
    VALUES (?, ?, CURRENT_TIMESTAMP)
    ON CONFLICT(key) DO UPDATE SET
      value = excluded.value,
      updated_at = CURRENT_TIMESTAMP
  `).run(EMAIL_LAST_SENT_KEY, isoString);
}

function getScrapLastSentAt(db) {
  const row = db.prepare('SELECT value FROM system_settings WHERE key = ?').get(SCRAP_ALERT_LAST_SENT_KEY);
  if (!row || !row.value) return null;
  return row.value;
}

function setScrapLastSentAt(db, isoString) {
  db.prepare(`
    INSERT INTO system_settings (key, value, updated_at)
    VALUES (?, ?, CURRENT_TIMESTAMP)
    ON CONFLICT(key) DO UPDATE SET
      value = excluded.value,
      updated_at = CURRENT_TIMESTAMP
  `).run(SCRAP_ALERT_LAST_SENT_KEY, isoString);
}

function isDue(schedule, lastSentAt, now = new Date()) {
  if (!lastSentAt) return true;
  const last = new Date(lastSentAt);
  if (Number.isNaN(last.getTime())) return true;

  const diffMs = now.getTime() - last.getTime();
  const oneDay = 24 * 60 * 60 * 1000;
  if (schedule === 'daily') return diffMs >= oneDay;
  if (schedule === 'weekly') return diffMs >= 7 * oneDay;
  return diffMs >= 30 * oneDay; // monthly
}

function createTransporter(settings) {
  const config = {
    host: settings.smtp_host,
    port: settings.smtp_port,
    secure: false,
    auth: {
      user: settings.from_email,
      pass: settings.from_password
    },
    tls: {
      rejectUnauthorized: false
    }
  };
  return nodemailer.createTransport(config);
}

function getLowStockRows(db) {
  return db.prepare(`
    SELECT
      i.id AS item_id,
      i.name,
      i.min_quantity,
      i.department_id,
      COALESCE(s.quantity_on_hand, 0) AS quantity_on_hand
    FROM items i
    LEFT JOIN stock s ON s.item_id = i.id
    WHERE i.min_quantity IS NOT NULL
      AND i.min_quantity > 0
      AND COALESCE(s.quantity_on_hand, 0) < i.min_quantity
    ORDER BY i.name ASC
  `).all();
}

function getAlertRecipientsForLowStock(db, lowRows) {
  const departments = new Set();
  lowRows.forEach(row => {
    if (row.department_id) departments.add(row.department_id);
  });

  const recipients = new Set();
  if (departments.size === 0) {
    return [];
  }

  const depIds = Array.from(departments);
  const placeholders = depIds.map(() => '?').join(',');

  const rows = db.prepare(`
    SELECT DISTINCT u.email
    FROM users u
    LEFT JOIN roles r ON r.id = u.role_id
    WHERE u.is_active = 1
      AND u.email IS NOT NULL
      AND TRIM(u.email) <> ''
      AND (
        u.department_id IN (${placeholders})
        OR (r.name = 'department_admin' AND u.department_id IN (${placeholders}))
      )
  `).all(...depIds, ...depIds);

  rows.forEach(r => recipients.add(String(r.email).trim()));
  return Array.from(recipients);
}

function buildLowStockHtml(lowRows) {
  const rowsHtml = lowRows.map(r => (
    `<tr>
      <td style="padding:6px 8px;border:1px solid #ddd;">${r.name}</td>
      <td style="padding:6px 8px;border:1px solid #ddd;color:#b91c1c;">${r.quantity_on_hand || 0}</td>
      <td style="padding:6px 8px;border:1px solid #ddd;color:#b45309;">${r.min_quantity}</td>
    </tr>`
  )).join('');

  return `
    <div style="font-family:Arial,sans-serif;">
      <h3>Low Stock Alert</h3>
      <p>The following items are below minimum stock:</p>
      <table style="border-collapse:collapse; width:100%;">
        <thead>
          <tr>
            <th style="padding:6px 8px;border:1px solid #ddd;text-align:left;">Item</th>
            <th style="padding:6px 8px;border:1px solid #ddd;text-align:left;">On Hand</th>
            <th style="padding:6px 8px;border:1px solid #ddd;text-align:left;">Min Qty</th>
          </tr>
        </thead>
        <tbody>${rowsHtml}</tbody>
      </table>
    </div>
  `;
}

function getScrapPoolRows(db) {
  return db.prepare(`
    SELECT
      s.id,
      s.source_type,
      s.quantity,
      s.reason,
      s.created_at,
      s.department_id,
      COALESCE(i.name, s.legacy_item_name) AS item_name
    FROM scrap_records s
    LEFT JOIN items i ON i.id = s.item_id
    WHERE s.status = 'SCRAP_POOL'
    ORDER BY s.created_at DESC, s.id DESC
  `).all();
}

function buildScrapAlertHtml(rows) {
  const body = rows.map(r => `
    <tr>
      <td style="padding:6px 8px;border:1px solid #ddd;">${r.item_name || ''}</td>
      <td style="padding:6px 8px;border:1px solid #ddd;">${r.source_type}</td>
      <td style="padding:6px 8px;border:1px solid #ddd;">${r.quantity}</td>
      <td style="padding:6px 8px;border:1px solid #ddd;">${r.reason || ''}</td>
    </tr>
  `).join('');
  return `
    <div style="font-family:Arial,sans-serif;">
      <h3>Scrap Pool Alert</h3>
      <p>Scrap pool item count has crossed configured threshold.</p>
      <table style="border-collapse:collapse; width:100%;">
        <thead>
          <tr>
            <th style="padding:6px 8px;border:1px solid #ddd;text-align:left;">Item</th>
            <th style="padding:6px 8px;border:1px solid #ddd;text-align:left;">Source</th>
            <th style="padding:6px 8px;border:1px solid #ddd;text-align:left;">Qty</th>
            <th style="padding:6px 8px;border:1px solid #ddd;text-align:left;">Reason</th>
          </tr>
        </thead>
        <tbody>${body}</tbody>
      </table>
    </div>
  `;
}

async function sendTestEmail(db, payload) {
  const saved = getEmailSettings(db);
  const merged = normalizeEmailSettings({ ...saved, ...payload });
  const toEmail = String(payload.to_email || '').trim();

  if (!toEmail) {
    throw new Error('To email is required');
  }
  if (!merged.smtp_host || !merged.smtp_port || !merged.from_email || !merged.from_password) {
    throw new Error('SMTP host, port, from email and password are required');
  }

  const transporter = createTransporter(merged);
  await transporter.sendMail({
    from: merged.from_email,
    to: toEmail,
    subject: 'IMS Test Email',
    text: 'Test email from IMS settings page.',
    html: '<p>Test email from IMS settings page.</p>'
  });
}

async function sendLowStockAlertsNow(db, settingsOverride = null) {
  const settings = settingsOverride ? normalizeEmailSettings(settingsOverride) : getEmailSettings(db);
  if (!settings.smtp_host || !settings.smtp_port || !settings.from_email || !settings.from_password) {
    throw new Error('Email settings are incomplete');
  }

  const lowRows = getLowStockRows(db);
  if (lowRows.length === 0) {
    return { sent: false, reason: 'No low stock items' };
  }

  const recipients = getAlertRecipientsForLowStock(db, lowRows);
  if (recipients.length === 0) {
    return { sent: false, reason: 'No recipients found' };
  }

  const transporter = createTransporter(settings);
  await transporter.sendMail({
    from: settings.from_email,
    to: recipients.join(','),
    subject: `IMS Low Stock Alert (${settings.schedule})`,
    text: `Low stock items count: ${lowRows.length}`,
    html: buildLowStockHtml(lowRows)
  });

  return { sent: true, recipientsCount: recipients.length, lowItemsCount: lowRows.length };
}

async function sendScrapAlertNow(db, emailSettings, scrapSettings, options = {}) {
  const ignoreThreshold = !!options.ignore_threshold;
  const rows = getScrapPoolRows(db);
  if (!ignoreThreshold && rows.length <= scrapSettings.threshold_count) {
    return { sent: false, reason: `Scrap pool count (${rows.length}) not above threshold (${scrapSettings.threshold_count})` };
  }
  if (rows.length === 0) {
    return { sent: false, reason: 'No items in scrap pool' };
  }
  const recipients = db.prepare(`
    SELECT DISTINCT u.email
    FROM users u
    LEFT JOIN roles r ON r.id = u.role_id
    WHERE u.is_active = 1
      AND u.email IS NOT NULL
      AND TRIM(u.email) <> ''
      AND r.name IN ('department_admin', 'super_admin')
  `).all().map(r => String(r.email).trim());
  if (recipients.length === 0) return { sent: false, reason: 'No recipients found' };

  const transporter = createTransporter(emailSettings);
  await transporter.sendMail({
    from: emailSettings.from_email,
    to: recipients.join(','),
    subject: `IMS Scrap Pool Alert (${scrapSettings.schedule})`,
    text: `Scrap pool count ${rows.length} is above threshold ${scrapSettings.threshold_count}.`,
    html: buildScrapAlertHtml(rows.slice(0, 50))
  });
  return { sent: true, recipientsCount: recipients.length, scrapCount: rows.length };
}

async function runScheduledCheck() {
  const db = dbManager.getInstance();
  const emailSettings = getEmailSettings(db);
  const now = new Date();

  if (emailSettings.enabled) {
    const lastSentAt = getLastSentAt(db);
    if (isDue(emailSettings.schedule, lastSentAt, now)) {
      try {
        const result = await sendLowStockAlertsNow(db, emailSettings);
        if (result.sent) {
          setLastSentAt(db, now.toISOString());
          logger.info(`Low stock alert email sent to ${result.recipientsCount} recipient(s)`);
        } else {
          // mark cycle as checked so it doesn't retry every minute
          setLastSentAt(db, now.toISOString());
          logger.info(`Low stock alert skipped: ${result.reason}`);
        }
      } catch (err) {
        logger.error(`Low stock alert send failed: ${err.message}`);
      }
    }
  }

  const scrapSettings = getScrapAlertSettings(db);
  if (scrapSettings.enabled && emailSettings.enabled) {
    const scrapLastSentAt = getScrapLastSentAt(db);
    if (isDue(scrapSettings.schedule, scrapLastSentAt, now)) {
      try {
        const result = await sendScrapAlertNow(db, emailSettings, scrapSettings);
        if (result.sent) {
          setScrapLastSentAt(db, now.toISOString());
          logger.info(`Scrap alert email sent to ${result.recipientsCount} recipient(s)`);
        } else {
          // mark cycle as checked so it doesn't retry every minute
          setScrapLastSentAt(db, now.toISOString());
          logger.info(`Scrap alert skipped: ${result.reason}`);
        }
      } catch (err) {
        logger.error(`Scrap alert send failed: ${err.message}`);
      }
    }
  }
}

function startEmailAlertScheduler() {
  // Run once after startup
  runScheduledCheck().catch(err => logger.error(`Initial scheduler check failed: ${err.message}`));
  // Check every minute for due schedule
  setInterval(() => {
    runScheduledCheck().catch(err => logger.error(`Scheduler check failed: ${err.message}`));
  }, 60 * 1000);
  logger.info('Email alert scheduler started (check every 1 minute)');
}

module.exports = {
  DEFAULT_EMAIL_SETTINGS,
  DEFAULT_SCRAP_ALERT_SETTINGS,
  normalizeEmailSettings,
  getEmailSettings,
  saveEmailSettings,
  normalizeScrapAlertSettings,
  getScrapAlertSettings,
  saveScrapAlertSettings,
  sendTestEmail,
  sendLowStockAlertsNow,
  sendScrapAlertNow,
  startEmailAlertScheduler
};
