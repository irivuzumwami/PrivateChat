const { DataTypes } = require('sequelize');
const sequelize = require('../config/database');

const AccountRequest = sequelize.define('AccountRequest', {
    id: { type: DataTypes.UUID, defaultValue: DataTypes.UUIDV4, primaryKey: true },
    fullName: { type: DataTypes.STRING(100), allowNull: false },
    email: { type: DataTypes.STRING(150), allowNull: false, unique: true },
    passwordHash: { type: DataTypes.STRING(255), allowNull: false },
    status: { type: DataTypes.ENUM('pending', 'approved', 'rejected'), allowNull: false, defaultValue: 'pending' }
}, { tableName: 'account_requests', timestamps: true });

module.exports = AccountRequest;
