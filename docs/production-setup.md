# Production connection and notifications

Production uses Neon PostgreSQL and host-provided `DATABASE_URL` and `SESSION_SECRET` variables. Browser requests use same-origin HTTPS URLs. Vercel-specific deployment configuration remains in place until a replacement is validated.

## Persistent Node.js hosting

Run `npm start`, which starts `server.js` and listens on the host-provided `PORT`. Set `NODE_ENV=production`; production schema changes must use explicit migration scripts rather than Sequelize sync at process startup. `/healthz` is a database-independent HTTP health endpoint. The Neon database stores messages, conversations, sessions, push subscriptions, and online-presence records.

When Vercel environment flags are absent, `app.js` attaches Socket.IO to the persistent HTTP server. The current Socket.IO connection and online-socket counts are in process memory. One app instance works without Redis; multiple instances need a Socket.IO Redis adapter and appropriate load-balancer handling. This repository does not currently include a Redis adapter or Redis client.

File uploads use Vercel Blob when `FILE_STORAGE_PROVIDER=vercel-blob` and `BLOB_READ_WRITE_TOKEN` are set. Alternatively, use `FILE_STORAGE_PROVIDER=local` only with a provider-mounted persistent directory configured through `UPLOAD_DIR`. Production refuses to write new uploads to the default ephemeral application directory.

## Online presence

The chat page sends an authenticated heartbeat every 15 seconds. A member is considered online for 45 seconds after their most recent heartbeat. Presence is stored in the additive `user_presence` table and does not modify users, conversations, messages, or sessions. The table is created with idempotent DDL when the database first connects. A newly online member produces an in-app toast with the PrivateChat logo. Background notifications require VAPID configuration and an enabled browser push subscription.

To create the table manually instead, run the idempotent migration against the production Neon database:

```powershell
$env:ENV_FILE = '.env.production.local'
npm run db:add-presence
Remove-Item Env:ENV_FILE
```

The command is idempotent. It only creates the presence table and its index.

## Background browser notifications

Background delivery requires `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, and `VAPID_SUBJECT` in the app host environment. Keep the same key pair when moving hosts if existing subscriptions must continue working; rotating keys requires members to subscribe again. Each member enables alerts from the notification menu on each device.

Push subscriptions are stored per user in Neon. Expired subscriptions are removed when a push service returns 404 or 410. Push payloads are sent to other active members and the service worker displays the PrivateChat logo.

## Existing additive database updates

The conversation read cursor adds a nullable column without deleting or rewriting messages. The push-subscriptions table is created by `db:sync`. To apply these existing schema updates:

```powershell
$env:ENV_FILE = '.env.production.local'
npm run db:add-read-cursor
npm run db:sync
Remove-Item Env:ENV_FILE
```

Keep `.env.production.local` private; it contains production secrets and is ignored by Git. These commands do not reset or replace the database.
