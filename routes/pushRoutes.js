const express = require('express');
const { requireAuth } = require('../middleware/auth');
const { getPublicKey, saveSubscription, removeSubscription } = require('../controllers/pushController');

const router = express.Router();
router.use(requireAuth);
router.get('/public-key', getPublicKey);
router.post('/subscriptions', saveSubscription);
router.delete('/subscriptions', removeSubscription);

module.exports = router;
