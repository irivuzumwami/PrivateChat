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
        })().catch((error) => {
            initialization = null;
            throw error;
        });
    }
    return initialization;
}

module.exports = initializeDatabase;
