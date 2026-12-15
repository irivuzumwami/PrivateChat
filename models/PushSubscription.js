const { DataTypes } = require('sequelize');
const sequelize = require('../config/database');

const PushSubscription = sequelize.define('PushSubscription', {
    id: {
        type: DataTypes.UUID,
        defaultValue: DataTypes.UUIDV4,
        primaryKey: true
    },
    userId: {
        type: DataTypes.UUID,
        allowNull: false,
        references: { model: 'users', key: 'id' },
        onDelete: 'CASCADE'
    },
    endpoint: {
        type: DataTypes.TEXT,
        allowNull: false,
        unique: true
    },
    p256dh: {
        type: DataTypes.STRING(255),
        allowNull: false
    },
    auth: {
        type: DataTypes.STRING(255),
        allowNull: false
    }
}, {
    tableName: 'push_subscriptions',
    timestamps: true,
    indexes: [{ fields: ['userId'] }]
});

module.exports = PushSubscription;
