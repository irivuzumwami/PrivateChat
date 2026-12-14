
const User = require('./User');
const Conversation = require('./Conversation');
const ConversationMember = require('./ConversationMember');
const Message = require('./Message');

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

module.exports = {
    User,
    Conversation,
    ConversationMember,
    Message
};
