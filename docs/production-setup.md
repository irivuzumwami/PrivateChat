# Production connection and notifications

Production uses Neon PostgreSQL and `SESSION_SECRET`, plus an Upstash Redis Marketplace resource named `privatechat-realtime` on the Free plan in Cape Town. Vercel injects its `REDIS_URL` for Production. Preview does not have Redis configured. The latest production deployment is Ready and the browser assets include service-worker version 14.

## Cross-instance live chat

Vercel WebSockets are supported, but a connection can be pinned to one function instance while another member connects to a different instance. The Redis Socket.IO adapter handles that cross-instance relay and refuses socket connections when Redis is not configured. Production logs report the adapter ready; an unauthenticated WebSocket handshake is correctly rejected with “Authentication required.”

The adapter uses `@socket.io/redis-adapter` 8.3 and the `redis` (node-redis) 6.4 client. It requires a Redis protocol connection URL (`redis://` or TLS `rediss://`), not a provider's HTTP REST URL. The code creates a publisher and a duplicate subscriber. Redis relays Socket.IO events between function instances; Neon PostgreSQL remains the durable store for messages.

The resource is connected to Production only. If Preview deployments need realtime, connect the same resource to Preview from Vercel Storage settings. Do not copy any provider URL or token into source control.

Neon PostgreSQL remains the durable message store. Redis only coordinates live delivery; reconnecting clients reload history from Neon.

## Background browser notifications

Foreground alerts work while a browser session is open. Background delivery needs VAPID keys and a service worker push subscription.

1. Generate a VAPID key pair locally after installing dependencies:

   ```powershell
   npx web-push generate-vapid-keys
   ```

2. Add the generated values to Vercel Production and Preview as `VAPID_PUBLIC_KEY` and `VAPID_PRIVATE_KEY`. Add `VAPID_SUBJECT` as a contact such as `mailto:admin@example.com`.
3. Use the same key pair for all deployments that need to honor existing subscriptions. Rotating keys requires users to subscribe again.
4. Deploy, then each member enables alerts from the notification menu on each device.

Push payloads are sent only to other active members of the message's conversation. Expired subscriptions are removed after a push service returns 404 or 410. Push subscriptions contain endpoint and encryption keys and are stored per user in Neon.

## Additive database updates

The app adds a per-user conversation read cursor and a `push_subscriptions` table. The cursor is added without deleting or rewriting messages. Run the following once against the production Neon database before deploying code that uses these fields:

```powershell
vercel env pull .env.production.local --environment production
$env:ENV_FILE = '.env.production.local'
npm run db:add-read-cursor
npm run db:sync
Remove-Item Env:ENV_FILE
```

Keep `.env.production.local` private; it contains production secrets and is ignored by Git. `db:add-read-cursor` is idempotent. `db:sync` creates the new push-subscriptions table and does not alter existing tables.
