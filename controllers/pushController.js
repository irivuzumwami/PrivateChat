const { PushSubscription } = require('../models');
const { isPushConfigured, getVapidPublicKey } = require('../services/pushNotifications');

exports.getPublicKey = (_req, res) => {
    if (!isPushConfigured()) {
        return res.status(503).json({ success: false, message: 'Background notifications are not configured on the server yet.' });
    }
    return res.json({ success: true, publicKey: getVapidPublicKey() });
};

exports.saveSubscription = async (req, res) => {
    if (!isPushConfigured()) return res.status(503).json({ success: false, message: 'Background notifications are not configured on the server yet.' });
    const { endpoint, keys } = req.body || {};
    let parsedEndpoint;
    try { parsedEndpoint = new URL(endpoint); } catch { return res.status(400).json({ success: false, message: 'Invalid push subscription.' }); }
    if (parsedEndpoint.protocol !== 'https:' || parsedEndpoint.toString().length > 4096 || typeof keys?.p256dh !== 'string' || typeof keys?.auth !== 'string' || keys.p256dh.length > 255 || keys.auth.length > 255) {
        return res.status(400).json({ success: false, message: 'Invalid push subscription.' });
    }

    try {
        await PushSubscription.upsert({
            userId: req.session.user.id,
            endpoint: parsedEndpoint.toString(),
            p256dh: keys.p256dh,
            auth: keys.auth
        });
        return res.json({ success: true });
    } catch (error) {
        console.error('Could not save push subscription:', error.name);
        return res.status(500).json({ success: false, message: 'Could not enable background notifications.' });
    }
};

exports.removeSubscription = async (req, res) => {
    const endpoint = req.body?.endpoint;
    if (typeof endpoint !== 'string' || endpoint.length > 4096) return res.status(400).json({ success: false, message: 'Invalid push subscription.' });
    try {
        await PushSubscription.destroy({ where: { userId: req.session.user.id, endpoint } });
        return res.json({ success: true });
    } catch (error) {
        console.error('Could not remove push subscription:', error.name);
        return res.status(500).json({ success: false, message: 'Could not remove background notifications.' });
    }
};
