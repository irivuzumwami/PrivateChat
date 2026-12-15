const sequelize = require('./database');
const { sessionStore } = require('./session');

let initialization;

function initializeDatabase() {
    if (!initialization) {
        initialization = (async () => {
            await sequelize.authenticate();
            // Vercel instances must not race schema synchronization per cold start.
            // Run `npm run db:sync` once against Neon before deployment instead.
            if (!process.env.VERCEL && !process.env.VERCEL_ENV) {
                await sequelize.sync();
                await sessionStore.sync();
            }
            // Add online-presence storage without a broad production sync. This
            // idempotent DDL is safe across concurrent Vercel cold starts.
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
