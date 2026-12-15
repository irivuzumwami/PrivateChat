# Production connection and notifications

The production deployment currently has `DATABASE_URL` and `SESSION_SECRET`. Vercel runtime logs show the API executing successfully, but also show Socket.IO refusing connections because `REDIS_URL` is absent. No 5xx API requests appeared in the 30-minute request window checked on 15 December 2026. The browser's offline page is a service-worker fallback; the current worker version bypasses navigation caching and updates on page load.

## Cross-instance live chat

Vercel WebSockets are supported, but a connection can be pinned to one function instance while another member connects to a different instance. The existing Redis Socket.IO adapter handles that cross-instance relay. It deliberately refuses socket connections when Redis is not configured.

1. Add a managed Redis database through the Vercel Marketplace or another Redis provider.
2. Add its TLS connection URL as `REDIS_URL` in Vercel for Production and Preview. It should use `rediss://` where the provider requires TLS.
3. Redeploy after the variable is available. Do not put the URL in source control or paste it into chat.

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
