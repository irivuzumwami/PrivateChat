
const { Sequelize } = require('sequelize');
const pg = require('pg');
require('dotenv').config();

if (!process.env.DATABASE_URL) {
    throw new Error('DATABASE_URL is missing from environment variables.');
}

const databaseUrl = new URL(process.env.DATABASE_URL);

const sequelize = new Sequelize(
    databaseUrl.pathname.slice(1),
    decodeURIComponent(databaseUrl.username),
    decodeURIComponent(databaseUrl.password),
    {
        host: databaseUrl.hostname,
        port: Number(databaseUrl.port) || 5432,
        dialect: 'postgres',
        dialectModule: pg,
        logging: false,
        dialectOptions: {
            ssl: {
                rejectUnauthorized: false
            },
            // Give Neon time to wake a scaled-to-zero compute on a cold start.
            connectionTimeoutMillis: 20000
        },
        pool: {
            max: 2,
            min: 0,
            acquire: 30000,
            idle: 10000
        }
    }
);

module.exports = sequelize;
