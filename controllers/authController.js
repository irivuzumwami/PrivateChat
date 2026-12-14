
const bcrypt = require('bcryptjs');
const { randomBytes, timingSafeEqual } = require('crypto');
const { OAuth2Client } = require('google-auth-library');
const sequelize = require('../config/database');
const { User, AccountRequest, Conversation, ConversationMember } = require('../models');

function googleClient() {
    const { GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, GOOGLE_CALLBACK_URL } = process.env;
    if (!GOOGLE_CLIENT_ID || !GOOGLE_CLIENT_SECRET || !GOOGLE_CALLBACK_URL) return null;
    return new OAuth2Client(GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, GOOGLE_CALLBACK_URL);
}

function finishLogin(req, res, user) {
    req.session.regenerate((error) => {
        if (error) return res.status(500).json({ success: false, message: 'Could not create login session.' });
        req.session.user = { id: user.id, fullName: user.fullName, email: user.email, role: user.role };
        req.session.save((saveError) => {
            if (saveError) return res.status(500).json({ success: false, message: 'Could not save login session.' });
            return res.json({ success: true, message: 'Login successful.', user: req.session.user });
        });
    });
}

exports.login = async (req, res) => {
    try {
        const email = typeof req.body.email === 'string' ? req.body.email.trim().toLowerCase() : '';
        const password = typeof req.body.password === 'string' ? req.body.password : '';

        if (!email || !password) {
            return res.status(400).json({
                success: false,
                message: 'Email and password are required.'
            });
        }

        const user = await User.findOne({
            where: {
                email,
                status: 'active'
            }
        });

        if (!user || !(await bcrypt.compare(password, user.passwordHash))) {
            return res.status(401).json({
                success: false,
                message: 'Invalid email or password.'
            });
        }

        finishLogin(req, res, user);

    } catch (error) {
        console.error(error);
        res.status(500).json({
            success: false,
            message: 'Login failed.'
        });
    }
};

exports.requestAccount = async (req, res) => {
    const fullName = typeof req.body.fullName === 'string' ? req.body.fullName.trim() : '';
    const email = typeof req.body.email === 'string' ? req.body.email.trim().toLowerCase() : '';
    const password = typeof req.body.password === 'string' ? req.body.password : '';
    if (!fullName || fullName.length > 100 || !/^\S+@\S+\.\S+$/.test(email) || email.length > 150 || password.length < 6 || Buffer.byteLength(password, 'utf8') > 72) {
        return res.status(400).json({ success: false, message: 'Enter your name, a valid email, and a password of at least 6 characters (maximum 72 bytes).' });
    }
    try {
        if (await User.count() >= 3) return res.status(409).json({ success: false, message: 'All three PrivateChat account slots are in use.' });
        if (await User.findOne({ where: { email } })) return res.status(409).json({ success: false, message: 'An account with this email already exists.' });
        const passwordHash = await bcrypt.hash(password, 12);
        const [request, created] = await AccountRequest.findOrCreate({
            where: { email },
            defaults: { fullName, email, passwordHash, status: 'pending' }
        });
        if (!created && request.status === 'pending') return res.status(409).json({ success: false, message: 'An account request for this email is already waiting for approval.' });
        if (!created && request.status === 'approved') return res.status(409).json({ success: false, message: 'This request was already approved. Please sign in.' });
        if (!created) await request.update({ fullName, passwordHash, status: 'pending' });
        return res.status(202).json({ success: true, message: 'Your request was sent to the administrator. You can sign in after it is approved.' });
    } catch (error) {
        if (error.name === 'SequelizeUniqueConstraintError') {
            return res.status(409).json({ success: false, message: 'An account or request with this email already exists.' });
        }
        console.error('Could not submit account request:', error.name);
        return res.status(500).json({ success: false, message: 'Could not submit your account request.' });
    }
};

exports.registerAccount = async (req, res) => {
    const fullName = typeof req.body.fullName === 'string' ? req.body.fullName.trim() : '';
    const email = typeof req.body.email === 'string' ? req.body.email.trim().toLowerCase() : '';
    const password = typeof req.body.password === 'string' ? req.body.password : '';
    if (!fullName || fullName.length > 100 || !/^\S+@\S+\.\S+$/.test(email) || email.length > 150 || password.length < 6 || Buffer.byteLength(password, 'utf8') > 72) {
        return res.status(400).json({ success: false, message: 'Enter your name, a valid email, and a password of at least 6 characters (maximum 72 bytes).' });
    }

    try {
        const passwordHash = await bcrypt.hash(password, 12);
        const result = await sequelize.transaction(async (transaction) => {
            const admin = await User.findOne({ where: { role: 'admin' }, transaction, lock: transaction.LOCK.UPDATE });
            if (!admin) return { error: 'setup' };
            const duplicate = await User.findOne({ where: sequelize.where(sequelize.fn('lower', sequelize.col('email')), email), transaction });
            if (duplicate) return { error: 'duplicate' };
            if (await User.count({ transaction }) >= 3) return { error: 'full' };
            const user = await User.create({ fullName, email, passwordHash, role: 'member', status: 'active' }, { transaction });
            const group = await Conversation.findOne({ where: { type: 'group' }, transaction, lock: transaction.LOCK.UPDATE });
            if (group) await ConversationMember.create({ conversationId: group.id, userId: user.id }, { transaction });
            await AccountRequest.destroy({ where: { email }, transaction });
            return { user };
        });

        if (result.error === 'setup') return res.status(503).json({ success: false, message: 'PrivateChat account setup is incomplete.' });
        if (result.error === 'duplicate') return res.status(409).json({ success: false, message: 'An account with this email already exists.' });
        if (result.error === 'full') return res.status(409).json({ success: false, message: 'PrivateChat is full. It supports three accounts.' });
        return res.status(201).json({ success: true, message: 'Your account is ready. You can now sign in.' });
    } catch (error) {
        if (error.name === 'SequelizeUniqueConstraintError') return res.status(409).json({ success: false, message: 'An account with this email already exists.' });
        console.error('Could not register account:', error.name);
        return res.status(500).json({ success: false, message: 'Could not create your account.' });
    }
};

exports.googleStart = (req, res) => {
    const client = googleClient();
    if (!client) return res.redirect('/login?error=google-not-configured');
    const state = randomBytes(32).toString('base64url');
    req.session.googleOAuthState = state;
    req.session.save((error) => {
        if (error) return res.redirect('/login?error=google-session');
        res.redirect(client.generateAuthUrl({ scope: ['openid', 'email', 'profile'], state, prompt: 'select_account' }));
    });
};

exports.googleCallback = async (req, res) => {
    const client = googleClient();
    const expectedState = req.session.googleOAuthState;
    delete req.session.googleOAuthState;
    if (!client || !expectedState || typeof req.query.state !== 'string') return res.redirect('/login?error=google-state');
    const expected = Buffer.from(expectedState);
    const received = Buffer.from(req.query.state);
    if (expected.length !== received.length || !timingSafeEqual(expected, received)) return res.redirect('/login?error=google-state');
    if (req.query.error || typeof req.query.code !== 'string') return res.redirect('/login?error=google-denied');

    try {
        const { tokens } = await client.getToken(req.query.code);
        if (!tokens.id_token) return res.redirect('/login?error=google-verification');
        const ticket = await client.verifyIdToken({ idToken: tokens.id_token, audience: process.env.GOOGLE_CLIENT_ID });
        const claims = ticket.getPayload();
        if (!claims?.email || claims.email_verified !== true) return res.redirect('/login?error=google-verification');
        const user = await User.findOne({ where: { email: claims.email.toLowerCase(), status: 'active' } });
        if (!user) return res.redirect('/login?error=google-unapproved');
        req.session.regenerate((error) => {
            if (error) return res.redirect('/login?error=google-session');
            req.session.user = { id: user.id, fullName: user.fullName, email: user.email, role: user.role };
            req.session.save((saveError) => {
                if (saveError) return res.redirect('/login?error=google-session');
                return res.redirect(user.role === 'admin' ? '/admin' : '/chat');
            });
        });
    } catch (error) {
        console.error('Google sign-in failed:', error.name);
        return res.redirect('/login?error=google-failed');
    }
};

exports.logout = (req, res) => {
    req.session.destroy((error) => {
        if (error) {
            return res.status(500).json({
                success: false,
                message: 'Logout failed.'
            });
        }

        res.clearCookie('connect.sid');

        res.json({
            success: true,
            message: 'Logged out successfully.'
        });
    });
};

exports.currentUser = (req, res) => {
    res.json({
        success: true,
        user: req.session.user
    });
};
