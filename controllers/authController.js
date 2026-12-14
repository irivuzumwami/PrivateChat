
const bcrypt = require('bcryptjs');
const { User } = require('../models');

exports.login = async (req, res) => {
    try {
        const email = typeof req.body.email === 'string' ? req.body.email.trim().toLowerCase() : '';
        const password = typeof req.body.password === 'string' ? req.body.password : '';

        if (!email || !password) {
            return res.status(400).json({
                success: false,
                message: 'Email and password are required.'
            });
        }

        const user = await User.findOne({
            where: {
                email,
                status: 'active'
            }
        });

        if (!user || !(await bcrypt.compare(password, user.passwordHash))) {
            return res.status(401).json({
                success: false,
                message: 'Invalid email or password.'
            });
        }

        req.session.regenerate((error) => {
            if (error) {
                return res.status(500).json({
                    success: false,
                    message: 'Could not create login session.'
                });
            }

            req.session.user = {
                id: user.id,
                fullName: user.fullName,
                email: user.email,
                role: user.role
            };

            req.session.save((error) => {
                if (error) {
                    return res.status(500).json({
                        success: false,
                        message: 'Could not save login session.'
                    });
                }

                res.json({
                    success: true,
                    message: 'Login successful.',
                    user: req.session.user
                });
            });
        });

    } catch (error) {
        console.error(error);
        res.status(500).json({
            success: false,
            message: 'Login failed.'
        });
    }
};

exports.logout = (req, res) => {
    req.session.destroy((error) => {
        if (error) {
            return res.status(500).json({
                success: false,
                message: 'Logout failed.'
            });
        }

        res.clearCookie('connect.sid');

        res.json({
            success: true,
            message: 'Logged out successfully.'
        });
    });
};

exports.currentUser = (req, res) => {
    res.json({
        success: true,
        user: req.session.user
    });
};
