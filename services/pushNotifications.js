const webpush = require('web-push');
const { PushSubscription } = require('../models');

function isPushConfigured() {
    return Boolean(process.env.VAPID_PUBLIC_KEY && process.env.VAPID_PRIVATE_KEY && process.env.VAPID_SUBJECT);
}

function getVapidPublicKey() {
    return isPushConfigured() ? process.env.VAPID_PUBLIC_KEY : null;
}

async function sendPushToUsers(userIds, payload) {
    if (!isPushConfigured() || !userIds.length) return;

    webpush.setVapidDetails(process.env.VAPID_SUBJECT, process.env.VAPID_PUBLIC_KEY, process.env.VAPID_PRIVATE_KEY);
    const subscriptions = await PushSubscription.findAll({ where: { userId: userIds } });
    await Promise.all(subscriptions.map(async (stored) => {
        try {
            await webpush.sendNotification({
                endpoint: stored.endpoint,
                keys: { p256dh: stored.p256dh, auth: stored.auth }
            }, JSON.stringify(payload), { TTL: 60 * 60 });
        } catch (error) {
            if (error.statusCode === 404 || error.statusCode === 410) {
                await stored.destroy();
                return;
            }
            console.error('Web Push delivery failed:', error.statusCode || error.code || 'delivery error');
        }
    }));
}

module.exports = { isPushConfigured, getVapidPublicKey, sendPushToUsers };
