
const session = require('express-session');
const SequelizeStore = require('connect-session-sequelize')(session.Store);
const sequelize = require('./database');

if (!process.env.SESSION_SECRET) {
    throw new Error('SESSION_SECRET is missing from environment variables.');
}

const sessionStore = new SequelizeStore({
    db: sequelize,
    tableName: 'sessions',
    expiration: 7 * 24 * 60 * 60 * 1000,
    checkExpirationInterval: 15 * 60 * 1000
});

const sessionMiddleware = session({
    secret: process.env.SESSION_SECRET,
    store: sessionStore,
    resave: false,
    saveUninitialized: false,
    cookie: {
        httpOnly: true,
        secure: process.env.NODE_ENV === 'production',
        sameSite: 'lax',
        maxAge: 7 * 24 * 60 * 60 * 1000
    }
});

module.exports = {
    sessionMiddleware,
    sessionStore
};
