
require('dotenv').config();

require('./models');
const initializeDatabase = require('./config/initializeDatabase');
const server = require('./app');

const PORT = process.env.PORT || 3000;

async function startServer() {
    try {
        await initializeDatabase();
        console.log('Neon PostgreSQL connected successfully!');
        if (process.env.NODE_ENV !== 'production' && !process.env.VERCEL && !process.env.VERCEL_ENV) {
            console.log('Database models synchronized!');
            console.log('Session table created successfully!');
        }

        server.listen(PORT, () => {
            console.log(`PrivateChat running at http://localhost:${PORT}`);
        });

    } catch (error) {
        console.error('Server startup failed:', error.name, error.original?.code || error.message);
        process.exit(1);
    }
}

startServer();
