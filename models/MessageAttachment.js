const { DataTypes } = require('sequelize');
const sequelize = require('../config/database');

const MessageAttachment = sequelize.define('MessageAttachment', {
    id: { type: DataTypes.UUID, defaultValue: DataTypes.UUIDV4, primaryKey: true },
    messageId: { type: DataTypes.UUID, allowNull: false, unique: true },
    conversationId: { type: DataTypes.UUID, allowNull: false },
    senderId: { type: DataTypes.UUID, allowNull: false },
    originalFilename: { type: DataTypes.STRING(255), allowNull: false },
    storageKey: { type: DataTypes.STRING(1024), allowNull: false, unique: true },
    storageProvider: { type: DataTypes.ENUM('local', 'vercel-blob'), allowNull: false },
    mimeType: { type: DataTypes.STRING(150), allowNull: false },
    fileSize: { type: DataTypes.INTEGER, allowNull: false },
    uploadedAt: { type: DataTypes.DATE, allowNull: false, defaultValue: DataTypes.NOW }
}, {
    tableName: 'message_attachments',
    timestamps: true,
    indexes: [{ fields: ['conversationId', 'uploadedAt'] }, { fields: ['senderId'] }]
});

module.exports = MessageAttachment;
