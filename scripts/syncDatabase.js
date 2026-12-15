require('dotenv').config({ path: process.env.ENV_FILE || '.env' });
require('../models');
const sequelize = require('../config/database');
const { sessionStore } = require('../config/session');

(async () => {
    try {
        await sequelize.authenticate();
        await sequelize.sync();
        await sessionStore.sync();
        console.log('Neon schema sync complete (existing tables were not altered).');
    } catch (error) {
        console.error('Neon schema sync failed:', error.name, error.original?.code || error.message);
        process.exitCode = 1;
    } finally {
        await sequelize.close();
    }
})();
