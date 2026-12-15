const { QueryTypes } = require('sequelize');
const sequelize = require('../config/database');

const ONLINE_WINDOW_MS = 45_000;

exports.heartbeat = async (req, res) => {
    const userId = req.session.user.id;
    let becameOnline = false;
    let recipientIds = [];

    try {
        await sequelize.transaction(async (transaction) => {
            // Serialize the first heartbeat too, so two tabs do not both announce
            // the same user as newly online.
            await sequelize.query(
                'SELECT pg_advisory_xact_lock(hashtextextended(:userId, 0))',
                { replacements: { userId }, transaction }
            );
            const previousRows = await sequelize.query(
                'SELECT "lastSeenAt" FROM "user_presence" WHERE "userId" = :userId FOR UPDATE',
                { replacements: { userId }, type: QueryTypes.SELECT, transaction }
            );
            const previous = previousRows[0]?.lastSeenAt;
            becameOnline = !previous || Date.now() - new Date(previous).getTime() > ONLINE_WINDOW_MS;

            await sequelize.query(
                `INSERT INTO "user_presence" ("userId", "lastSeenAt") VALUES (:userId, NOW())
                 ON CONFLICT ("userId") DO UPDATE SET "lastSeenAt" = NOW()`,
                { replacements: { userId }, transaction }
            );

            if (becameOnline) {
                const rows = await sequelize.query(
                    `SELECT id FROM "users" WHERE status = 'active' AND id <> :userId`,
                    { replacements: { userId }, type: QueryTypes.SELECT, transaction }
                );
                recipientIds = rows.map((row) => row.id);
            }
        });

        if (becameOnline && recipientIds.length && (process.env.VERCEL || process.env.VERCEL_ENV)) {
            const { sendPushToUsers } = require('../services/pushNotifications');
            sendPushToUsers(recipientIds, {
                title: 'PrivateChat',
                body: `${req.session.user.fullName || 'A member'} is online.`,
                type: 'member-online',
                memberId: userId
            }).catch((error) => console.error('Could not send online notifications:', error.statusCode || error.code || error.name));
        }

        const members = await sequelize.query(
            `SELECT u.id, u."fullName"
             FROM "users" u
             INNER JOIN "user_presence" p ON p."userId" = u.id
             WHERE u.status = 'active' AND u.id <> :userId
               AND p."lastSeenAt" >= NOW() - INTERVAL '45 seconds'
             ORDER BY u."fullName"`,
            { replacements: { userId }, type: QueryTypes.SELECT }
        );
        res.json({ success: true, members });
    } catch (error) {
        console.error('Could not update online presence:', error.name || 'database error');
        res.status(503).json({ success: false, message: 'Online status is temporarily unavailable.' });
    }
};
