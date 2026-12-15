const sequelize = require('./database');
const { sessionStore } = require('./session');

let initialization;

function initializeDatabase() {
    if (!initialization) {
        initialization = (async () => {
            await sequelize.authenticate();
            // Keep production schema changes in explicit, idempotent migration
            // scripts. Never run Sequelize sync on each production boot.
            if (process.env.NODE_ENV !== 'production' && !process.env.VERCEL && !process.env.VERCEL_ENV) {
                await sequelize.sync();
                await sessionStore.sync();
            }
            // Add online-presence storage without a broad production sync. This
            // idempotent DDL is safe across concurrent application starts.
            await sequelize.query(`
                CREATE TABLE IF NOT EXISTS "user_presence" (
                    "userId" UUID PRIMARY KEY REFERENCES "users"("id") ON DELETE CASCADE,
                    "lastSeenAt" TIMESTAMPTZ NOT NULL DEFAULT NOW()
                )
            `);
        })().catch((error) => {
            initialization = null;
            throw error;
        });
    }
    return initialization;
}

module.exports = initializeDatabase;
