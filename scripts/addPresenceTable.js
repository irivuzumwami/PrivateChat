const dotenv = require('dotenv');
dotenv.config({ path: process.env.ENV_FILE || '.env' });

const sequelize = require('../config/database');

(async () => {
    try {
        await sequelize.authenticate();
        await sequelize.query(`
            CREATE TABLE IF NOT EXISTS "user_presence" (
                "userId" UUID PRIMARY KEY REFERENCES "users"("id") ON DELETE CASCADE,
                "lastSeenAt" TIMESTAMPTZ NOT NULL DEFAULT NOW()
            )
        `);
        await sequelize.query('CREATE INDEX IF NOT EXISTS "user_presence_last_seen_idx" ON "user_presence" ("lastSeenAt")');
        console.log('Online presence table is ready. Existing account and message data was not changed.');
    } catch (error) {
        console.error('Could not create online presence table:', error.name, error.original?.code || error.message);
        process.exitCode = 1;
    } finally {
        await sequelize.close();
    }
})();
