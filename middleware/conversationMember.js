const { User, ConversationMember } = require('../models');

async function requireActiveConversationMember(req, res, next) {
    try {
        const userId = req.session.user.id;
        const [user, membership] = await Promise.all([
            User.findOne({ where: { id: userId, status: 'active' }, attributes: ['id'] }),
            ConversationMember.findOne({ where: { conversationId: req.params.id, userId }, attributes: ['id'] })
        ]);
        if (!user) return res.status(403).json({ success: false, message: 'This account is not active.' });
        if (!membership) return res.status(403).json({ success: false, message: 'You are not a member of this conversation.' });
        next();
    } catch (error) {
        console.error('Could not verify conversation membership:', error);
        res.status(500).json({ success: false, message: 'Could not authorize this file action.' });
    }
}

module.exports = { requireActiveConversationMember };
