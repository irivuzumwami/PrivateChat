const { Op } = require('sequelize');
const { User, Conversation, ConversationMember, Message } = require('../models');

async function isMember(conversationId, userId) {
    return Boolean(await ConversationMember.findOne({ where: { conversationId, userId } }));
}

exports.listConversations = async (req, res) => {
    try {
        const memberships = await ConversationMember.findAll({ where: { userId: req.session.user.id }, attributes: ['conversationId'] });
        const ids = memberships.map((row) => row.conversationId);
        const conversations = await Conversation.findAll({ where: { id: { [Op.in]: ids } }, order: [['updatedAt', 'DESC']] });
        const result = await Promise.all(conversations.map(async (conversation) => {
            const [memberships, latest] = await Promise.all([
                ConversationMember.findAll({ where: { conversationId: conversation.id }, include: [{ model: User, attributes: ['id', 'fullName', 'status'] }] }),
                Message.findOne({ where: { conversationId: conversation.id }, include: [{ model: User, as: 'sender', attributes: ['fullName'] }], order: [['createdAt', 'DESC']] })
            ]);
            let name = conversation.name;
            if (conversation.type === 'private') {
                const other = memberships.find((membership) => membership.userId !== req.session.user.id);
                name = other?.User?.fullName || 'Private conversation';
            }
            return { id: conversation.id, name: name || 'Group conversation', type: conversation.type, latestMessage: latest ? { content: latest.content, senderId: latest.senderId, senderName: latest.sender?.fullName || 'Member', createdAt: latest.createdAt } : null };
        }));
        result.sort((a, b) => new Date(b.latestMessage?.createdAt || 0) - new Date(a.latestMessage?.createdAt || 0));
        res.json({ success: true, conversations: result });
    } catch (error) {
        console.error('Could not load conversations:', error);
        res.status(500).json({ success: false, message: 'Could not load conversations.' });
    }
};

exports.listPeople = async (req, res) => {
    try {
        const users = await User.findAll({ where: { status: 'active', id: { [Op.ne]: req.session.user.id } }, attributes: ['id', 'fullName'], order: [['fullName', 'ASC']] });
        res.json({ success: true, users });
    } catch (error) {
        console.error('Could not load members:', error);
        res.status(500).json({ success: false, message: 'Could not load members.' });
    }
};

exports.createConversation = async (req, res) => {
    const type = req.body.type;
    let requested = Array.isArray(req.body.memberIds) ? [...new Set(req.body.memberIds)] : [];
    const userId = req.session.user.id;
    if (!['private', 'group'].includes(type)) return res.status(400).json({ success: false, message: 'Choose a private or group conversation.' });
    if (type === 'group') {
        const activeUsers = await User.findAll({ where: { status: 'active' }, attributes: ['id'] });
        requested = activeUsers.map((user) => user.id);
    } else if (!requested.includes(userId)) requested.push(userId);
    if (requested.length < 2 || requested.length > 3 || (type === 'private' && requested.length !== 2)) return res.status(400).json({ success: false, message: 'Private conversations need two members; groups can include up to three.' });
    try {
        const users = await User.findAll({ where: { id: { [Op.in]: requested }, status: 'active' }, attributes: ['id'] });
        if (users.length !== requested.length) return res.status(400).json({ success: false, message: 'All conversation members must have active accounts.' });
        if (type === 'group') {
            const activeCount = await User.count({ where: { status: 'active' } });
            if (requested.length !== 3 || activeCount !== 3) return res.status(400).json({ success: false, message: 'The group conversation includes all three active accounts.' });
            const existingGroup = await Conversation.findOne({ where: { type: 'group' } });
            if (existingGroup) return res.status(409).json({ success: false, message: 'The group conversation already exists.' });
        } else {
            const existing = await Conversation.findAll({ where: { type: 'private' }, include: [{ model: ConversationMember, required: true, where: { userId: { [Op.in]: requested } } }] });
            for (const conversation of existing) {
                const memberIds = (await ConversationMember.findAll({ where: { conversationId: conversation.id }, attributes: ['userId'] })).map((row) => row.userId);
                if (memberIds.length === 2 && requested.every((id) => memberIds.includes(id))) return res.status(409).json({ success: false, message: 'A private conversation already exists for these members.' });
            }
        }
        const conversation = await Conversation.create({ type, name: type === 'group' ? 'PrivateChat group' : null, createdBy: userId });
        await ConversationMember.bulkCreate(requested.map((memberId) => ({ conversationId: conversation.id, userId: memberId })));
        res.status(201).json({ success: true, conversation: { id: conversation.id, name: conversation.name, type: conversation.type } });
    } catch (error) {
        console.error('Could not create conversation:', error);
        res.status(500).json({ success: false, message: 'Could not create conversation.' });
    }
};

exports.getMessages = async (req, res) => {
    try {
        if (!await isMember(req.params.id, req.session.user.id)) return res.status(403).json({ success: false, message: 'You are not a member of this conversation.' });
        const limit = Math.min(Math.max(Number.parseInt(req.query.limit, 10) || 50, 1), 100);
        const where = { conversationId: req.params.id };
        if (req.query.before && Number.isFinite(Date.parse(req.query.before))) {
            const timestamp = new Date(req.query.before);
            where[Op.and] = [{ [Op.or]: [
                { createdAt: { [Op.lt]: timestamp } },
                ...(req.query.beforeId ? [{ createdAt: timestamp, id: { [Op.lt]: req.query.beforeId } }] : [])
            ] }];
        }
        const rows = await Message.findAll({ where, include: [{ model: User, as: 'sender', attributes: ['id', 'fullName'] }], order: [['createdAt', 'DESC'], ['id', 'DESC']], limit });
        res.json({ success: true, messages: rows.reverse().map((message) => ({ id: message.id, conversationId: message.conversationId, senderId: message.senderId, senderName: message.sender?.fullName || 'Member', content: message.content, createdAt: message.createdAt })) });
    } catch (error) {
        console.error('Could not load messages:', error);
        res.status(500).json({ success: false, message: 'Could not load messages.' });
    }
};

exports.getUnreadCount = async (req, res) => {
    try {
        if (!await isMember(req.params.id, req.session.user.id)) return res.status(403).json({ success: false, message: 'You are not a member of this conversation.' });
        const where = { conversationId: req.params.id, senderId: { [Op.ne]: req.session.user.id } };
        if (req.query.after && Number.isFinite(Date.parse(req.query.after))) where.createdAt = { [Op.gt]: new Date(req.query.after) };
        const count = await Message.count({ where });
        res.json({ success: true, count });
    } catch (error) {
        console.error('Could not load unread count:', error);
        res.status(500).json({ success: false, message: 'Could not load unread count.' });
    }
};

exports.markConversationRead = async (req, res) => {
    try {
        if (!await isMember(req.params.id, req.session.user.id)) return res.status(403).json({ success: false, message: 'You are not a member of this conversation.' });
        res.json({ success: true, readAt: new Date().toISOString() });
    } catch (error) {
        console.error('Could not mark conversation read:', error);
        res.status(500).json({ success: false, message: 'Could not mark conversation as read.' });
    }
};
