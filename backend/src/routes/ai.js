const express = require('express');
const authMiddleware = require('../middleware/auth');
const { verifyItemWithAi } = require('../services/aiItemVerify');

const router = express.Router();
router.use(authMiddleware);

router.post('/verify-item', async (req, res) => {
  try {
    if (req.user?.role === 'viewer') {
      return res.status(403).json({
        success: false,
        message: 'Viewer role cannot use AI verification'
      });
    }

    const itemName = String(req.body?.item_name || '').trim();
    if (!itemName) {
      return res.status(400).json({
        success: false,
        message: 'item_name is required'
      });
    }

    const result = await verifyItemWithAi(itemName);
    res.json({ success: true, data: result });
  } catch (err) {
    res.status(400).json({
      success: false,
      message: err.message || 'AI verification failed'
    });
  }
});

module.exports = router;
