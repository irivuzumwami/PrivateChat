
// Keep this path's case identical to the tracked filename; Vercel runs Linux.
const User = require('./user');
const Conversation = require('./Conversation');
const ConversationMember = require('./ConversationMember');
const Message = require('./Message');
const MessageAttachment = require('./MessageAttachment');
const AccountRequest = require('./AccountRequest');
const PushSubscription = require('./PushSubscription');

// User relationships
User.hasMany(Conversation, {
    foreignKey: 'createdBy',
    as: 'createdConversations'
});

Conversation.belongsTo(User, {
    foreignKey: 'createdBy',
    as: 'creator'
});

// Conversation membership
User.hasMany(ConversationMember, {
    foreignKey: 'userId'
});

ConversationMember.belongsTo(User, {
    foreignKey: 'userId'
});

Conversation.hasMany(ConversationMember, {
    foreignKey: 'conversationId'
});

ConversationMember.belongsTo(Conversation, {
    foreignKey: 'conversationId'
});

// Message relationships
User.hasMany(Message, {
    foreignKey: 'senderId'
});

Message.belongsTo(User, {
    foreignKey: 'senderId',
    as: 'sender'
});

Conversation.hasMany(Message, {
    foreignKey: 'conversationId'
});

Message.belongsTo(Conversation, {
    foreignKey: 'conversationId'
});

Message.hasOne(MessageAttachment, {
    foreignKey: 'messageId',
    as: 'attachment',
    onDelete: 'CASCADE'
});

MessageAttachment.belongsTo(Message, {
    foreignKey: 'messageId',
    as: 'message'
});

Conversation.hasMany(MessageAttachment, {
    foreignKey: 'conversationId',
    as: 'attachments'
});

MessageAttachment.belongsTo(Conversation, { foreignKey: 'conversationId' });
User.hasMany(MessageAttachment, { foreignKey: 'senderId' });
MessageAttachment.belongsTo(User, { foreignKey: 'senderId', as: 'sender' });

User.hasMany(PushSubscription, { foreignKey: 'userId', onDelete: 'CASCADE' });
PushSubscription.belongsTo(User, { foreignKey: 'userId' });

module.exports = {
    User,
    Conversation,
    ConversationMember,
    Message,
    MessageAttachment,
    AccountRequest,
    PushSubscription
};
