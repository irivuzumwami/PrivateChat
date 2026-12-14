
const express = require('express');
const router = express.Router();

const {
    login,
    logout,
    currentUser
} = require('../controllers/authController');

const { requireAuth } = require('../middleware/auth');

router.post('/login', login);
router.post('/logout', requireAuth, logout);
router.get('/me', requireAuth, currentUser);

module.exports = router;
