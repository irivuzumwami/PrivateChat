
require('dotenv').config();

const readline = require('readline/promises');
const bcrypt = require('bcryptjs');
const sequelize = require('../config/database');
const { User } = require('../models');

const rl = readline.createInterface({
    input: process.stdin,
    output: process.stdout
});

async function changePassword() {
    try {
        await sequelize.authenticate();

        const email = (await rl.question('Admin email: ')).trim().toLowerCase();
        const password = await rl.question('New password: ');
        const confirmPassword = await rl.question('Confirm new password: ');

        if (password.length < 12) {
            throw new Error('Use at least 12 characters.');
        }

        if (password !== confirmPassword) {
            throw new Error('Passwords do not match.');
        }

        const admin = await User.findOne({
            where: { email, role: 'admin' }
        });

        if (!admin) {
            throw new Error('Administrator account not found.');
        }

        admin.passwordHash = await bcrypt.hash(password, 12);
        await admin.save();

        console.log('Administrator password changed successfully!');

    } catch (error) {
        console.error('Error:', error.message);
    } finally {
        rl.close();
        await sequelize.close();
    }
}

changePassword();
