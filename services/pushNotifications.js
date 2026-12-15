const { PushSubscription } = require('../models');

// web-push v4 is ESM-only. Keep the rest of this CommonJS application intact
// and load its module once when the first configured push is actually sent.
let webPushModulePromise;
function getWebPushModule() {
    if (!webPushModulePromise) webPushModulePromise = import('web-push');
    return webPushModulePromise;
}

function isPushConfigured() {
    return Boolean(process.env.VAPID_PUBLIC_KEY && process.env.VAPID_PRIVATE_KEY && process.env.VAPID_SUBJECT);
}

function getVapidPublicKey() {
    return isPushConfigured() ? process.env.VAPID_PUBLIC_KEY : null;
}

async function sendPushToUsers(userIds, payload) {
    if (!isPushConfigured() || !userIds.length) return;

    const webpush = await getWebPushModule();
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
            throw error;
        }
    }));
}

module.exports = { isPushConfigured, getVapidPublicKey, sendPushToUsers };
