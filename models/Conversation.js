
const { DataTypes } = require('sequelize');
const sequelize = require('../config/database');

const Conversation = sequelize.define('Conversation', {
    id: {
        type: DataTypes.UUID,
        defaultValue: DataTypes.UUIDV4,
        primaryKey: true
    },
    name: {
        type: DataTypes.STRING(100),
        allowNull: true
    },
    type: {
        type: DataTypes.ENUM('private', 'group'),
        allowNull: false,
        defaultValue: 'private'
    },
    createdBy: {
        type: DataTypes.UUID,
        allowNull: false
    }
}, {
    tableName: 'conversations',
    timestamps: true
});

module.exports = Conversation;
