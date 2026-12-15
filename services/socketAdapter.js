const { createAdapter } = require('@socket.io/redis-adapter');
const { createClient } = require('redis');

let publisher;
let subscriber;

async function configureSocketAdapter(io) {
    if (!process.env.REDIS_URL) {
        const onVercel = Boolean(process.env.VERCEL || process.env.VERCEL_ENV);
        if (onVercel) console.error('Socket.IO realtime requires REDIS_URL on Vercel; socket connections will be refused until configured.');
        return { ready: !onVercel, shared: false };
    }

    publisher = createClient({ url: process.env.REDIS_URL });
    subscriber = publisher.duplicate();
    publisher.on('error', () => console.error('Socket.IO Redis publisher connection failed.'));
    subscriber.on('error', () => console.error('Socket.IO Redis subscriber connection failed.'));

    try {
        await Promise.all([publisher.connect(), subscriber.connect()]);
        io.adapter(createAdapter(publisher, subscriber));
        console.info('Socket.IO Redis adapter ready; shared realtime is enabled.');
        return { ready: true, shared: true };
    } catch (error) {
        console.error('Socket.IO Redis adapter setup failed:', error.name);
        return { ready: false, shared: false };
    }
}

module.exports = configureSocketAdapter;
