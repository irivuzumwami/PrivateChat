
require('dotenv').config();

const readline = require('readline/promises');
const bcrypt = require('bcryptjs');
const sequelize = require('../config/database');
const { User } = require('../models');

const rl = readline.createInterface({
    input: process.stdin,
    output: process.stdout
});

async function createAdmin() {
    try {
        await sequelize.authenticate();

        const existingAdmin = await User.findOne({
            where: { role: 'admin' }
        });

        if (existingAdmin) {
            console.log('An administrator account already exists.');
            return;
        }

        const fullName = (await rl.question('Admin full name: ')).trim();
        const email = (await rl.question('Admin email: ')).trim().toLowerCase();
        const password = await rl.question('Admin password: ');
        const confirmPassword = await rl.question('Confirm password: ');

        if (!fullName || !email || !password) {
            throw new Error('All fields are required.');
        }

        if (password.length < 8) {
            throw new Error('Password must contain at least 8 characters.');
        }

        if (password !== confirmPassword) {
            throw new Error('Passwords do not match.');
        }

        const passwordHash = await bcrypt.hash(password, 12);

        await User.create({
            fullName,
            email,
            passwordHash,
            role: 'admin',
            status: 'active'
        });

        console.log('Administrator account created successfully!');

    } catch (error) {
        console.error('Admin creation failed:', error.message);
    } finally {
        rl.close();
        await sequelize.close();
    }
}

createAdmin();
