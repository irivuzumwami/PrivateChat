const bcrypt = require('bcryptjs');
const { Op, Transaction } = require('sequelize');
const sequelize = require('../config/database');
const { User, AccountRequest } = require('../models');

const publicUserFields = ['id', 'fullName', 'email', 'role', 'status', 'createdAt'];

exports.listUsers = async (req, res) => {
    try {
        const users = await User.findAll({ attributes: publicUserFields, order: [['createdAt', 'ASC']] });
        res.json({ success: true, total: users.length, users });
    } catch (error) {
        console.error('Could not list accounts:', error);
        res.status(500).json({ success: false, message: 'Could not load accounts.' });
    }
};

exports.createMember = async (req, res) => {
    const fullName = typeof req.body.fullName === 'string' ? req.body.fullName.trim() : '';
    const email = typeof req.body.email === 'string' ? req.body.email.trim().toLowerCase() : '';
    const password = typeof req.body.password === 'string' ? req.body.password : '';
    if (!fullName || fullName.length > 100 || !email || email.length > 150 || !/^\S+@\S+\.\S+$/.test(email) || password.length < 8) {
        return res.status(400).json({ success: false, message: 'Enter a valid name and email, and a password of at least 8 characters.' });
    }

    try {
        const passwordHash = await bcrypt.hash(password, 12);
        const created = await sequelize.transaction({ isolationLevel: Transaction.ISOLATION_LEVELS.READ_COMMITTED }, async (transaction) => {
            // Lock this administrator row so concurrent create requests cannot pass the account limit together.
            await User.findByPk(req.session.user.id, { transaction, lock: transaction.LOCK.UPDATE });
            const existing = await User.findOne({ where: sequelize.where(sequelize.fn('lower', sequelize.col('email')), email), transaction });
            if (existing) return { error: 'duplicate' };
            const count = await User.count({ transaction });
            if (count >= 3) return { error: 'limit' };
            const user = await User.create({ fullName, email, passwordHash, role: 'member', status: 'active' }, { transaction });
            return { user };
        });
        if (created.error === 'duplicate') return res.status(409).json({ success: false, message: 'An account with this email already exists.' });
        if (created.error === 'limit') return res.status(409).json({ success: false, message: 'PrivateChat is limited to three accounts.' });
        return res.status(201).json({ success: true, message: 'Member account created.', user: { id: created.user.id, fullName: created.user.fullName, email: created.user.email, role: created.user.role, status: created.user.status } });
    } catch (error) {
        if (error.name === 'SequelizeUniqueConstraintError') return res.status(409).json({ success: false, message: 'An account with this email already exists.' });
        console.error('Could not create member:', error);
        return res.status(500).json({ success: false, message: 'Could not create member account.' });
    }
};

exports.updateMemberStatus = async (req, res) => {
    const { status } = req.body;
    if (!['active', 'disabled'].includes(status)) return res.status(400).json({ success: false, message: 'Status must be active or disabled.' });
    try {
        const user = await User.findByPk(req.params.id);
        if (!user) return res.status(404).json({ success: false, message: 'Account not found.' });
        if (user.role !== 'member') return res.status(403).json({ success: false, message: 'Administrator accounts cannot be changed here.' });
        user.status = status;
        await user.save();
        return res.json({ success: true, message: `Account ${status === 'active' ? 'activated' : 'deactivated'}.`, user: { id: user.id, fullName: user.fullName, email: user.email, role: user.role, status: user.status } });
    } catch (error) {
        console.error('Could not update member:', error);
        return res.status(500).json({ success: false, message: 'Could not update account status.' });
    }
};

exports.listAccountRequests = async (req, res) => {
    try {
        const requests = await AccountRequest.findAll({ where: { status: 'pending' }, attributes: ['id', 'fullName', 'email', 'status', 'createdAt'], order: [['createdAt', 'ASC']] });
        res.json({ success: true, requests });
    } catch (error) {
        console.error('Could not list account requests:', error.name);
        res.status(500).json({ success: false, message: 'Could not load account requests.' });
    }
};

exports.decideAccountRequest = async (req, res) => {
    const action = req.body.action;
    if (!['approve', 'reject'].includes(action)) return res.status(400).json({ success: false, message: 'Choose approve or reject.' });
    try {
        const result = await sequelize.transaction(async (transaction) => {
            // Serialize approvals/member creation using the same admin-row lock.
            await User.findByPk(req.session.user.id, { transaction, lock: transaction.LOCK.UPDATE });
            const accountRequest = await AccountRequest.findByPk(req.params.id, { transaction, lock: transaction.LOCK.UPDATE });
            if (!accountRequest || accountRequest.status !== 'pending') return { error: 'missing' };
            if (action === 'reject') {
                await accountRequest.update({ status: 'rejected' }, { transaction });
                return { rejected: true };
            }
            if (await User.count({ transaction }) >= 3) return { error: 'limit' };
            const exists = await User.findOne({ where: sequelize.where(sequelize.fn('lower', sequelize.col('email')), accountRequest.email), transaction });
            if (exists) return { error: 'duplicate' };
            await User.create({ fullName: accountRequest.fullName, email: accountRequest.email, passwordHash: accountRequest.passwordHash, role: 'member', status: 'active' }, { transaction });
            await accountRequest.update({ status: 'approved' }, { transaction });
            return { approved: true };
        });
        if (result.error === 'missing') return res.status(404).json({ success: false, message: 'Pending request not found.' });
        if (result.error === 'limit') return res.status(409).json({ success: false, message: 'PrivateChat is limited to three accounts.' });
        if (result.error === 'duplicate') return res.status(409).json({ success: false, message: 'An account with this email already exists.' });
        return res.json({ success: true, message: result.approved ? 'Account request approved and account created.' : 'Account request rejected.' });
    } catch (error) {
        console.error('Could not decide account request:', error.name);
        res.status(500).json({ success: false, message: 'Could not update this account request.' });
    }
};
