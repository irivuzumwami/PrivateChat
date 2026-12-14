const { User, ConversationMember, Message } = require('../models');

function attachChatSocket(io, sessionMiddleware) {
    io.engine.use((request, response, next) => sessionMiddleware(request, response, next));

    io.use(async (socket, next) => {
        try {
            const userId = socket.request.session?.user?.id;
            if (!userId) return next(new Error('Authentication required. Please sign in.'));
            const user = await User.findByPk(userId, { attributes: ['id', 'fullName', 'status'] });
            if (!user || user.status !== 'active') return next(new Error('This account is not active.'));
            socket.data.user = { id: user.id, fullName: user.fullName };
            next();
        } catch (error) {
            next(new Error('Could not authenticate connection.'));
        }
    });

    io.on('connection', (socket) => {
        socket.join(`user:${socket.data.user.id}`);

        socket.on('conversation:join', async (conversationId, callback = () => {}) => {
            try {
                const member = await ConversationMember.findOne({ where: { conversationId, userId: socket.data.user.id } });
                if (!member) return callback({ success: false, message: 'You are not a member of this conversation.' });
                await socket.join(`conversation:${conversationId}`);
                callback({ success: true });
            } catch (error) {
                callback({ success: false, message: 'Could not join conversation.' });
            }
        });

        socket.on('message:send', async (payload = {}, callback = () => {}) => {
            try {
                const { conversationId } = payload;
                const content = typeof payload.content === 'string' ? payload.content.trim() : '';
                if (!conversationId || !content || content.length > 4000) return callback({ success: false, message: 'Messages must contain 1 to 4000 characters.' });
                const [member, user] = await Promise.all([
                    ConversationMember.findOne({ where: { conversationId, userId: socket.data.user.id } }),
                    User.findByPk(socket.data.user.id, { attributes: ['id', 'fullName', 'status'] })
                ]);
                if (!member || !user || user.status !== 'active') return callback({ success: false, message: 'You cannot send messages to this conversation.' });
                const message = await Message.create({ conversationId, senderId: user.id, content, messageType: 'text' });
                const outgoing = { id: message.id, conversationId, senderId: user.id, senderName: user.fullName, content: message.content, createdAt: message.createdAt };
                io.to(`conversation:${conversationId}`).emit('message:new', outgoing);
                callback({ success: true, message: outgoing });
            } catch (error) {
                console.error('Could not send socket message:', error);
                callback({ success: false, message: 'Message could not be sent. Please try again.' });
            }
        });
    });
}

module.exports = attachChatSocket;
