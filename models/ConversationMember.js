
const { DataTypes } = require('sequelize');
const sequelize = require('../config/database');

const ConversationMember = sequelize.define('ConversationMember', {
    id: {
        type: DataTypes.UUID,
        defaultValue: DataTypes.UUIDV4,
        primaryKey: true
    },
    conversationId: {
        type: DataTypes.UUID,
        allowNull: false
    },
    userId: {
        type: DataTypes.UUID,
        allowNull: false
    },
    joinedAt: {
        type: DataTypes.DATE,
        defaultValue: DataTypes.NOW
    },
    lastReadAt: {
        type: DataTypes.DATE,
        allowNull: true
    }
}, {
    tableName: 'conversation_members',
    timestamps: true,
    indexes: [
        {
            unique: true,
            fields: ['conversationId', 'userId']
        }
    ]
});

module.exports = ConversationMember;
