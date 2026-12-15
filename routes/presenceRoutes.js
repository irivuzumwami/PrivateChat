const express = require('express');
const { requireAuth } = require('../middleware/auth');
const { heartbeat } = require('../controllers/presenceController');

const router = express.Router();
router.use(requireAuth);
router.post('/heartbeat', heartbeat);

module.exports = router;
