
require('dotenv').config();

const http = require('http');
const { Server } = require('socket.io');
const sequelize = require('./config/database');
require('./models');

const app = require('./app');
const { sessionStore } = require('./config/session');
const { sessionMiddleware } = require('./config/session');
const attachChatSocket = require('./sockets/chatSocket');

const PORT = process.env.PORT || 3000;

async function startServer() {
    try {
        await sequelize.authenticate();
        console.log('Neon PostgreSQL connected successfully!');

        await sequelize.sync();
        console.log('Database models synchronized!');

        await sessionStore.sync();
        console.log('Session table created successfully!');

        const server = http.createServer(app);
        const io = new Server(server);
        attachChatSocket(io, sessionMiddleware);

        server.listen(PORT, () => {
            console.log(`PrivateChat running at http://localhost:${PORT}`);
        });

    } catch (error) {
        console.error('Server startup failed:', error);
        process.exit(1);
    }
}

startServer();
