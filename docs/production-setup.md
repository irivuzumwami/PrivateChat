# Production connection and notifications

Production uses Neon PostgreSQL and the Vercel `DATABASE_URL` and `SESSION_SECRET` variables. Browser requests use same-origin HTTPS URLs. On Vercel, chat history, message sends, unread counts, and online presence use authenticated HTTP requests backed by Neon; Socket.IO is disabled because Vercel functions do not provide a shared in-memory connection state.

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

Background delivery requires `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, and `VAPID_SUBJECT` in Vercel. Generate a key pair locally with `npx web-push generate-vapid-keys`, add the values to the relevant Vercel environments, and deploy. Each member then enables alerts from the notification menu on each device. Use the same key pair for deployments that must honor existing subscriptions; rotating keys requires members to subscribe again.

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
