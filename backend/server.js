require('dotenv').config();
const app = require('./src/app');
const db = require('./src/config/database');
const { startEmailAlertScheduler } = require('./src/services/emailAlerts');

const PORT = process.env.PORT || 3000;
const HOST = process.env.HOST || '0.0.0.0';

// Initialize DB before starting server
db.initialize();
startEmailAlertScheduler();

app.listen(PORT, HOST, () => {
  console.log(`IMS server running at http://${HOST}:${PORT}`);
});
