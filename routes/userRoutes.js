const express = require('express');
const { requireAdmin } = require('../middleware/auth');
const { listUsers, createMember, updateMemberStatus } = require('../controllers/userController');

const router = express.Router();
router.use(requireAdmin);
router.get('/', listUsers);
router.post('/', createMember);
router.patch('/:id/status', updateMemberStatus);

module.exports = router;
