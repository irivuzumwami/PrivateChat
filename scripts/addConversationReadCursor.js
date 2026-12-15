const dotenv = require('dotenv');
dotenv.config({ path: process.env.ENV_FILE || '.env' });

require('../models');
const sequelize = require('../config/database');

(async () => {
    try {
        await sequelize.authenticate();
        const queryInterface = sequelize.getQueryInterface();
        const columns = await queryInterface.describeTable('conversation_members');
        if (columns.lastReadAt) {
            console.log('Conversation read cursor already exists.');
        } else {
            const { DataTypes } = require('sequelize');
            await queryInterface.addColumn('conversation_members', 'lastReadAt', {
                type: DataTypes.DATE,
                allowNull: true
            });
            console.log('Added the non-destructive conversation read cursor column.');
        }
    } catch (error) {
        console.error('Could not add conversation read cursor:', error.name, error.original?.code || error.message);
        process.exitCode = 1;
    } finally {
        await sequelize.close();
    }
})();
