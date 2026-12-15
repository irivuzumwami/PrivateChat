
require('dotenv').config();

const express = require('express');
const compression = require('compression');
const http = require('http');
const path = require('path');
const { Server } = require('socket.io');
const { sessionMiddleware } = require('./config/session');
const initializeDatabase = require('./config/initializeDatabase');
const attachChatSocket = require('./sockets/chatSocket');

const app = express();
const onVercel = Boolean(process.env.VERCEL || process.env.VERCEL_ENV);

function requirePageAuth(req, res, next) {
    if (!req.session.user) return res.redirect('/login');
    next();
}

function requirePageAdmin(req, res, next) {
    if (req.session.user?.role !== 'admin') return res.redirect('/chat');
    next();
}

if (process.env.NODE_ENV === 'production') app.set('trust proxy', 1);

// Compress HTML, JSON, CSS, and JavaScript responses for smaller transfers.
app.use(compression());

// Static assets, including the service worker, remain available during database
// outages so clients can fetch updates instead of being stuck on a stale worker.
app.use(express.static(path.join(__dirname, 'public')));
// Socket.IO's browser client is a static asset. Vercel uses it only as an
// inert client library; HTTP polling is the supported cross-instance transport.
app.use('/socket.io', express.static(path.join(path.dirname(require.resolve('socket.io')), '../client-dist')));
app.get('/realtime-config.js', (_req, res) => {
    res.set('Cache-Control', 'no-store');
    res.type('application/javascript').send(`window.privateChatRealtimeEnabled = ${!onVercel};`);
});

// Clear the browser session cookie without waiting for a database connection.
app.get('/sign-out', (_req, res) => {
    res.set('Cache-Control', 'private, no-store, max-age=0');
    res.clearCookie('connect.sid', {
        path: '/',
        httpOnly: true,
        secure: process.env.NODE_ENV === 'production',
        sameSite: 'lax'
    });
    res.redirect(303, '/login');
});

// The public entry and sign-in page must remain available during a slow or
// unavailable database connection. Only sign-in API requests need Neon.
app.get('/', (_req, res) => {
    res.set('Cache-Control', 'private, no-store, max-age=0');
    res.redirect(302, '/login');
});

app.get('/login', (_req, res) => {
    res.set('Cache-Control', 'private, no-store, max-age=0');
    res.sendFile(path.join(__dirname, 'views', 'login.html'));
});

// A lightweight process health check for persistent hosting health probes.
app.get('/healthz', (_req, res) => {
    res.set('Cache-Control', 'no-store');
    res.status(200).json({ status: 'ok' });
});

// Vercel serves /public assets from its CDN and invokes this app for dynamic routes.
app.use(async (req, res, next) => {
    try {
        await initializeDatabase();
        next();
    } catch (error) {
        console.error('Database initialization failed:', error.name, error.original?.code || 'database error');
        res.set('Cache-Control', 'private, no-store, max-age=0');
        res.status(503).send('PrivateChat is temporarily unavailable. Please try again shortly.');
    }
});

app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use(sessionMiddleware);

// Authenticated and session-dependent HTML must always be fetched from the app.
app.use((req, res, next) => {
    res.set('Cache-Control', 'private, no-store, max-age=0');
    next();
});

// Authenticated API responses contain private conversation data. Prevent browsers
// and the Vercel edge from revalidating them into empty 304 responses.
app.use('/api', (_req, res, next) => {
    res.set('Cache-Control', 'private, no-store, max-age=0');
    next();
});

app.use('/api/auth', require('./routes/authRoutes'));
app.use('/api/users', require('./routes/userRoutes'));
app.use('/api/conversations', require('./routes/conversationRoutes'));
app.use('/api/push', require('./routes/pushRoutes'));
app.use('/api/presence', require('./routes/presenceRoutes'));

app.get('/create-account', (req, res) => {
    if (req.session.user) return res.redirect(req.session.user.role === 'admin' ? '/admin' : '/chat');
    res.sendFile(path.join(__dirname, 'views', 'create-account.html'));
});

app.get('/admin', requirePageAuth, requirePageAdmin, (req, res) => {
    res.sendFile(path.join(__dirname, 'views', 'admin.html'));
});

app.get('/chat', requirePageAuth, (req, res) => {
    res.sendFile(path.join(__dirname, 'views', 'chat.html'));
});

// Export the HTTP server so Vercel can preserve Socket.IO upgrade handling.
const server = http.createServer(app);
if (onVercel) {
    // Vercel functions can be invoked on different short-lived instances. Use
    // authenticated Neon-backed polling there instead of unreliable sockets.
    app.set('io', null);
} else {
    const io = new Server(server);
    app.set('io', io);
    attachChatSocket(io, sessionMiddleware);
}

module.exports = server;
