// backend/src/app.js
const express = require('express');
const cors = require('cors');
const path = require('path');
const db = require('./config/database'); // add this line
const authRoutes = require('./routes/auth');   // new
const itemRoutes = require('./routes/items');   // new
const stockRoutes = require('./routes/stock');   // new
const authMiddleware = require('./middleware/auth');
const userRoutes = require('./routes/users');
const roleRoutes = require('./routes/roles');
const departmentRoutes = require('./routes/departments');
const settingsRoutes = require('./routes/settings');
const aiRoutes = require('./routes/ai');
const scrapRoutes = require('./routes/scrap');


const app = express();

app.use(cors());


app.use(express.json());

// Static files (frontend)
app.use(express.static(path.join(__dirname, '../public')));

app.get('/health', (req, res) => {
  try {
    const dbInstance = db.getInstance();
    // Simple query: roles count
    const row = dbInstance.prepare('SELECT COUNT(*) AS count FROM roles').get();

    res.json({
      status: 'OK',
      message: 'IMS backend + DB working',
      db: true,
      roles_count: row.count
    });
  } catch (err) {
    res.status(500).json({
      status: 'ERROR',
      message: 'DB check failed',
      error: err.message
    });
  }
});
// API routes
app.use('/api/auth', authRoutes);

// All routes below this line require JWT
app.use('/api/items', authMiddleware, itemRoutes);
app.use('/api/stock', authMiddleware, stockRoutes);
app.use('/api/departments', authMiddleware, departmentRoutes);
app.use('/api/users', authMiddleware, userRoutes);
app.use('/api/roles', authMiddleware, roleRoutes);
app.use('/api/settings', authMiddleware, settingsRoutes);
app.use('/api/ai', authMiddleware, aiRoutes);
app.use('/api/scrap', authMiddleware, scrapRoutes);
module.exports = app;
