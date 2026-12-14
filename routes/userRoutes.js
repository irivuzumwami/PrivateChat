const express = require('express');
const { requireAdmin } = require('../middleware/auth');
const { listUsers, createMember, updateMemberStatus, updateMemberPassword, deleteMember, listAccountRequests, decideAccountRequest } = require('../controllers/userController');

const router = express.Router();
router.use(requireAdmin);
router.get('/requests', listAccountRequests);
router.patch('/requests/:id', decideAccountRequest);
router.get('/', listUsers);
router.post('/', createMember);
router.delete('/:id', deleteMember);
router.patch('/:id/status', updateMemberStatus);
router.patch('/:id/password', updateMemberPassword);

module.exports = router;
