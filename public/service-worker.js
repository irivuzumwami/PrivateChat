const CACHE_NAME = 'privatechat-static-v17';
const STATIC_ASSETS = [
    '/offline.html',
    '/manifest.webmanifest',
    '/css/app.css',
    '/css/notifications.css',
    '/js/login.js',
    '/js/create-account.js',
    '/js/admin.js',
    '/js/chat.js',
    '/js/offline.js',
    '/js/pwa.js',
    '/images/privatechat.svg',
    '/images/pwa-icon.svg',
    '/images/pwa-maskable.svg',
    '/icons/privatechat-192.png',
    '/icons/privatechat-512.png',
    '/icons/privatechat-maskable-512.png',
    '/icons/apple-touch-icon.png'
];

self.addEventListener('install', (event) => {
    // Cache assets independently. One missing CDN/static asset should not prevent
    // the updated worker from installing and taking over from a stale version.
    event.waitUntil(caches.open(CACHE_NAME).then(async (cache) => {
        await Promise.all(STATIC_ASSETS.map(async (asset) => {
            try { await cache.add(asset); } catch { /* use the network for this asset */ }
        }));
    }));
    self.skipWaiting();
});

self.addEventListener('activate', (event) => {
    event.waitUntil((async () => {
        const keys = await caches.keys();
        await Promise.all(keys.filter((key) => key.startsWith('privatechat-') && key !== CACHE_NAME).map((key) => caches.delete(key)));
        await self.clients.claim();
    })());
});

self.addEventListener('notificationclick', (event) => {
    event.notification.close();
    const conversationId = event.notification.data?.conversationId;
    const target = conversationId ? `/chat?conversation=${encodeURIComponent(conversationId)}` : '/chat';
    event.waitUntil((async () => {
        const clients = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
        for (const client of clients) {
            if (client.url.startsWith(self.location.origin) && 'focus' in client) {
                await client.navigate(target);
                return client.focus();
            }
        }
        return self.clients.openWindow(target);
    })());
});

self.addEventListener('push', (event) => {
    event.waitUntil((async () => {
        let payload = {};
        try { payload = event.data?.json() || {}; } catch {}
        const conversationId = typeof payload.conversationId === 'string' ? payload.conversationId : null;
        const memberId = typeof payload.memberId === 'string' ? payload.memberId : null;
        await self.registration.showNotification(payload.title || 'PrivateChat', {
            body: payload.body || 'You have a new message.',
            icon: '/images/privatechat.svg',
            badge: '/icons/privatechat-192.png',
            tag: conversationId ? `privatechat-${conversationId}` : payload.type === 'member-online' ? `privatechat-online-${memberId || 'member'}` : 'privatechat-message',
            data: { conversationId }
        });
    })());
});

self.addEventListener('fetch', (event) => {
    const request = event.request;
    if (request.method !== 'GET') return;
    const url = new URL(request.url);
    if (url.origin !== self.location.origin) return;

    // Let the browser handle page navigations directly. Returning a cached offline
    // page here can strand users on it after brief network, redirect, or deploy errors.
    if (request.mode === 'navigate') return;

    if (STATIC_ASSETS.includes(url.pathname)) {
        event.respondWith(caches.match(request).then((cached) => cached || fetch(request)));
    }
});
