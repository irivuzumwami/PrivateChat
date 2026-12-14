
const express = require('express');
const { rateLimit } = require('express-rate-limit');
const router = express.Router();

const { login, logout, currentUser, requestAccount, googleStart, googleCallback } = require('../controllers/authController');

const { requireAuth } = require('../middleware/auth');

router.post('/login', login);
router.post('/account-requests', rateLimit({ windowMs: 15 * 60 * 1000, limit: 5, standardHeaders: 'draft-8', legacyHeaders: false }), requestAccount);
router.get('/google', googleStart);
router.get('/google/callback', googleCallback);
router.post('/logout', requireAuth, logout);
router.get('/me', requireAuth, currentUser);

module.exports = router;
