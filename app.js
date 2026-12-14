
require('dotenv').config();

const express = require('express');
const path = require('path');
const { sessionMiddleware } = require('./config/session');

const app = express();

function requirePageAuth(req, res, next) {
    if (!req.session.user) return res.redirect('/login');
    next();
}

function requirePageAdmin(req, res, next) {
    if (req.session.user?.role !== 'admin') return res.redirect('/chat');
    next();
}

app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use(sessionMiddleware);
app.use(express.static(path.join(__dirname, 'public')));

app.use('/api/auth', require('./routes/authRoutes'));
app.use('/api/users', require('./routes/userRoutes'));
app.use('/api/conversations', require('./routes/conversationRoutes'));

app.get('/', (req, res) => {
    if (!req.session.user) return res.redirect('/login');
    return res.redirect(req.session.user.role === 'admin' ? '/admin' : '/chat');
});

app.get('/login', (req, res) => {
    if (req.session.user) return res.redirect(req.session.user.role === 'admin' ? '/admin' : '/chat');
    res.sendFile(path.join(__dirname, 'views', 'login.html'));
});

app.get('/admin', requirePageAuth, requirePageAdmin, (req, res) => {
    res.sendFile(path.join(__dirname, 'views', 'admin.html'));
});

app.get('/chat', requirePageAuth, (req, res) => {
    res.sendFile(path.join(__dirname, 'views', 'chat.html'));
});

module.exports = app;
