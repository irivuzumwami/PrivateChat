const { Op } = require('sequelize');
const { User, Conversation, ConversationMember, Message, MessageAttachment } = require('../models');
const sequelize = require('../config/database');
const { validateUploadedFile, MAX_FILE_SIZE } = require('../services/fileValidation');
const { storeFile, readStoredFile, removeStoredFile } = require('../services/fileStorage');
const { sendPushToUsers } = require('../services/pushNotifications');

async function isMember(conversationId, userId) {
    return Boolean(await ConversationMember.findOne({ where: { conversationId, userId } }));
}

async function notifyConversationMembers(io, conversationId, outgoing) {
    try {
        const members = await ConversationMember.findAll({
            where: { conversationId },
            attributes: ['userId'],
            include: [{ model: User, attributes: ['id'], where: { status: 'active' }, required: true }]
        });
        if (io) for (const member of members) io.to(`user:${member.userId}`).emit('message:new', outgoing);
        const recipients = members.map((member) => member.userId).filter((userId) => String(userId) !== String(outgoing.senderId));
        const preview = outgoing.content?.trim() || (outgoing.attachment ? 'Sent an attachment' : 'New message');
        await sendPushToUsers(recipients, {
            title: outgoing.senderName || 'PrivateChat',
            body: preview.slice(0, 160),
            conversationId,
            messageId: outgoing.id
        });
    } catch (error) {
        console.error('Could not notify conversation members:', error.statusCode || error.code || error.name);
    }
}

exports.listConversations = async (req, res) => {
    try {
        const memberships = await ConversationMember.findAll({ where: { userId: req.session.user.id }, attributes: ['conversationId'] });
        const ids = memberships.map((row) => row.conversationId);
        const conversations = await Conversation.findAll({ where: { id: { [Op.in]: ids } }, order: [['updatedAt', 'DESC']] });
        const result = await Promise.all(conversations.map(async (conversation) => {
            const [memberships, latest] = await Promise.all([
                ConversationMember.findAll({ where: { conversationId: conversation.id }, include: [{ model: User, attributes: ['id', 'fullName', 'status'] }] }),
                Message.findOne({ where: { conversationId: conversation.id }, include: [{ model: User, as: 'sender', attributes: ['fullName'] }, { model: MessageAttachment, as: 'attachment' }], order: [['createdAt', 'DESC']] })
            ]);
            let name = conversation.name;
            if (conversation.type === 'private') {
                const other = memberships.find((membership) => String(membership.userId) !== String(req.session.user.id));
                name = other?.User?.fullName || 'Private conversation';
            }
            return { id: conversation.id, name: name || 'Group conversation', type: conversation.type, latestMessage: latest ? { content: latest.content, senderId: latest.senderId, senderName: latest.sender?.fullName || 'Member', createdAt: latest.createdAt, attachment: latest.attachment ? { originalFilename: latest.attachment.originalFilename } : null } : null };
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
    let requested = Array.isArray(req.body.memberIds) ? [...new Set(req.body.memberIds.filter((id) => typeof id === 'string').map((id) => id.trim()))] : [];
    const userId = String(req.session.user.id);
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
            if (requested.length < 2 || requested.length > 3 || requested.length !== activeCount) return res.status(400).json({ success: false, message: 'A group needs at least two active accounts and can include up to three.' });
            const existingGroup = await Conversation.findOne({ where: { type: 'group' } });
            if (existingGroup) {
                await ConversationMember.bulkCreate(requested.map((memberId) => ({ conversationId: existingGroup.id, userId: memberId })), { ignoreDuplicates: true });
                return res.json({ success: true, conversation: { id: existingGroup.id, name: existingGroup.name, type: existingGroup.type } });
            }
        } else {
            const existing = await Conversation.findAll({ where: { type: 'private' }, include: [{ model: ConversationMember, required: true, where: { userId: { [Op.in]: requested } } }] });
            for (const conversation of existing) {
                const memberIds = (await ConversationMember.findAll({ where: { conversationId: conversation.id }, attributes: ['userId'] })).map((row) => row.userId);
                const memberSet = new Set(memberIds.map(String));
                if (memberSet.size === 2 && requested.every((id) => memberSet.has(String(id)))) {
                    return res.json({ success: true, conversation: { id: conversation.id, name: conversation.name, type: conversation.type } });
                }
            }
        }
        const conversation = await sequelize.transaction(async (transaction) => {
            const created = await Conversation.create({ type, name: type === 'group' ? 'PrivateChat group' : null, createdBy: userId }, { transaction });
            await ConversationMember.bulkCreate(requested.map((memberId) => ({ conversationId: created.id, userId: memberId })), { transaction });
            return created;
        });
        return res.status(201).json({ success: true, conversation: { id: conversation.id, name: conversation.name, type: conversation.type } });
    } catch (error) {
        console.error('Could not create conversation:', error);
        res.status(500).json({ success: false, message: 'Could not create conversation.' });
    }
};

exports.sendMessage = async (req, res) => {
    const conversationId = req.params.id;
    const senderId = req.session.user.id;
    const content = typeof req.body.content === 'string' ? req.body.content.trim() : '';
    const messageId = typeof req.body.messageId === 'string' ? req.body.messageId : '';
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(messageId)) {
        return res.status(400).json({ success: false, message: 'Invalid message request. Please send it again.' });
    }
    if (!content || content.length > 4000) {
        return res.status(400).json({ success: false, message: 'Messages must contain 1 to 4000 characters.' });
    }
    try {
        if (!await isMember(conversationId, senderId)) return res.status(403).json({ success: false, message: 'You are not a member of this conversation.' });
        const user = await User.findOne({ where: { id: senderId, status: 'active' }, attributes: ['id', 'fullName'] });
        if (!user) return res.status(403).json({ success: false, message: 'This account is not active.' });

        let message = await Message.findByPk(messageId);
        if (message && (message.senderId !== senderId || message.conversationId !== conversationId || message.content !== content)) {
            return res.status(409).json({ success: false, message: 'This message request cannot be reused.' });
        }
        if (!message) {
            try {
                message = await Message.create({ id: messageId, conversationId, senderId, content, messageType: 'text' });
            } catch (error) {
                if (error.name !== 'SequelizeUniqueConstraintError') throw error;
                message = await Message.findByPk(messageId);
                if (!message || message.senderId !== senderId || message.conversationId !== conversationId) throw error;
            }
        }
        const outgoing = { id: message.id, conversationId, senderId, senderName: user.fullName, content: message.content, createdAt: message.createdAt };
        await notifyConversationMembers(req.app.get('io'), conversationId, outgoing);
        return res.status(200).json({ success: true, message: outgoing });
    } catch (error) {
        console.error('Could not save message:', error.name);
        return res.status(500).json({ success: false, message: 'Message could not be saved. Check your connection and retry.' });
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
        const rows = await Message.findAll({ where, include: [{ model: User, as: 'sender', attributes: ['id', 'fullName'] }, { model: MessageAttachment, as: 'attachment' }], order: [['createdAt', 'DESC'], ['id', 'DESC']], limit });
        res.json({ success: true, messages: rows.reverse().map((message) => ({ id: message.id, conversationId: message.conversationId, senderId: message.senderId, senderName: message.sender?.fullName || 'Member', content: message.content, createdAt: message.createdAt, attachment: message.attachment ? serializeAttachment(message.attachment) : null })) });
    } catch (error) {
        console.error('Could not load messages:', error);
        res.status(500).json({ success: false, message: 'Could not load messages.' });
    }
};

function serializeAttachment(attachment) {
    return {
        id: attachment.id,
        originalFilename: attachment.originalFilename,
        mimeType: attachment.mimeType,
        fileSize: attachment.fileSize,
        uploadedAt: attachment.uploadedAt
    };
}

exports.uploadFile = async (req, res) => {
    const conversationId = req.params.id;
    const senderId = req.session.user.id;
    if (!req.file) return res.status(400).json({ success: false, message: 'Choose a file before uploading.' });

    let stored;
    try {
        if (!await isMember(conversationId, senderId)) return res.status(403).json({ success: false, message: 'You are not a member of this conversation.' });
        const validated = await validateUploadedFile(req.file);
        if (req.file.size > MAX_FILE_SIZE) return res.status(413).json({ success: false, message: 'Files must be 1 MB (1,048,576 bytes) or smaller.' });
        stored = await storeFile(req.file.buffer, validated.extension, validated.mimeType);

        const created = await sequelize.transaction(async (transaction) => {
            const user = await User.findByPk(senderId, { attributes: ['id', 'fullName', 'status'], transaction });
            if (!user || user.status !== 'active') throw new Error('This account is not active.');
            const caption = typeof req.body.caption === 'string' ? req.body.caption.trim() : '';
            if (caption.length > 4000) throw new Error('The file caption is too long.');
            const message = await Message.create({
                conversationId,
                senderId,
                content: caption || `📎 ${validated.originalFilename}`,
                messageType: 'text'
            }, { transaction });
            const attachment = await MessageAttachment.create({
                messageId: message.id,
                conversationId,
                senderId,
                originalFilename: validated.originalFilename,
                storageKey: stored.storageKey,
                storageProvider: stored.storageProvider,
                mimeType: validated.mimeType,
                fileSize: req.file.size
            }, { transaction });
            return { message, attachment, user };
        });

        const outgoing = {
            id: created.message.id,
            conversationId,
            senderId,
            senderName: created.user.fullName,
            content: created.message.content,
            createdAt: created.message.createdAt,
            attachment: serializeAttachment(created.attachment)
        };
        await notifyConversationMembers(req.app.get('io'), conversationId, outgoing);
        return res.status(201).json({ success: true, message: outgoing });
    } catch (error) {
        if (stored) {
            try { await removeStoredFile({ ...stored, storageKey: stored.storageKey }); }
            catch (cleanupError) { console.error('Could not remove unlinked upload:', cleanupError.message); }
        }
        if (error.message === 'This account is not active.') return res.status(403).json({ success: false, message: error.message });
        if (error.message === 'File uploads are not configured. Set BLOB_READ_WRITE_TOKEN in the deployment environment.') return res.status(503).json({ success: false, message: 'File sharing is not configured on the server. The administrator must add BLOB_READ_WRITE_TOKEN in the deployment settings.' });
        if (['The filename is empty or too long.', 'This file type is not supported.', 'The file type does not match its filename.', 'The file contents do not match a supported file type.', 'The file caption is too long.'].includes(error.message)) {
            return res.status(400).json({ success: false, message: error.message });
        }
        console.error('Could not upload attachment:', error);
        return res.status(500).json({ success: false, message: 'Could not upload this file. Check private storage configuration and try again.' });
    }
};

exports.downloadFile = async (req, res) => {
    try {
        if (!await isMember(req.params.id, req.session.user.id)) return res.status(403).json({ success: false, message: 'You are not a member of this conversation.' });
        const attachment = await MessageAttachment.findOne({ where: { id: req.params.fileId, conversationId: req.params.id } });
        if (!attachment) return res.status(404).json({ success: false, message: 'File not found.' });

        const stream = await readStoredFile(attachment);
        if (!stream) return res.status(404).json({ success: false, message: 'Stored file was not found.' });

        const wantsInline = req.query.inline === '1' && attachment.mimeType.startsWith('image/') && ['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/avif'].includes(attachment.mimeType);
        const asciiFallback = attachment.originalFilename.replace(/[^\x20-\x7E]/g, '_').replace(/["\\]/g, '_');
        res.set({
            'Content-Type': wantsInline ? attachment.mimeType : 'application/octet-stream',
            'Content-Length': String(attachment.fileSize),
            'Content-Disposition': `${wantsInline ? 'inline' : 'attachment'}; filename="${asciiFallback}"; filename*=UTF-8''${encodeURIComponent(attachment.originalFilename)}`,
            'X-Content-Type-Options': 'nosniff',
            'Content-Security-Policy': "default-src 'none'; sandbox",
            'Cache-Control': 'private, no-store'
        });
        stream.on('error', (error) => { console.error('File stream failed:', error); if (!res.headersSent) res.status(500).end(); else res.destroy(error); });
        return stream.pipe(res);
    } catch (error) {
        console.error('Could not download attachment:', error);
        return res.status(500).json({ success: false, message: 'Could not download this file.' });
    }
};

exports.getUnreadCount = async (req, res) => {
    try {
        const membership = await ConversationMember.findOne({
            where: { conversationId: req.params.id, userId: req.session.user.id },
            attributes: ['lastReadAt']
        });
        if (!membership) return res.status(403).json({ success: false, message: 'You are not a member of this conversation.' });
        const where = { conversationId: req.params.id, senderId: { [Op.ne]: req.session.user.id } };
        if (membership.lastReadAt) where.createdAt = { [Op.gt]: membership.lastReadAt };
        const [count, latest] = await Promise.all([
            Message.count({ where }),
            Message.findOne({
                where,
                include: [{ model: User, as: 'sender', attributes: ['fullName'] }],
                order: [['createdAt', 'DESC'], ['id', 'DESC']],
                attributes: ['id', 'content', 'createdAt']
            })
        ]);
        res.json({
            success: true,
            count,
            latest: latest ? {
                senderName: latest.sender?.fullName || 'Member',
                preview: latest.content.slice(0, 160),
                createdAt: latest.createdAt
            } : null
        });
    } catch (error) {
        console.error('Could not load unread count:', error);
        res.status(500).json({ success: false, message: 'Could not load unread count.' });
    }
};

exports.markConversationRead = async (req, res) => {
    try {
        const readAt = new Date();
        const [updated] = await ConversationMember.update({ lastReadAt: readAt }, {
            where: { conversationId: req.params.id, userId: req.session.user.id }
        });
        if (!updated) return res.status(403).json({ success: false, message: 'You are not a member of this conversation.' });
        res.json({ success: true, readAt: readAt.toISOString() });
    } catch (error) {
        console.error('Could not mark conversation read:', error);
        res.status(500).json({ success: false, message: 'Could not mark conversation as read.' });
    }
};
