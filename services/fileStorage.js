const fs = require('fs/promises');
const fsSync = require('fs');
const path = require('path');
const { randomUUID } = require('crypto');
const { Readable } = require('stream');

const uploadDirectory = path.resolve(process.env.UPLOAD_DIR || path.join(__dirname, '..', 'private_uploads'));
const onVercel = Boolean(process.env.VERCEL || process.env.VERCEL_ENV);
const storageProvider = process.env.FILE_STORAGE_PROVIDER ||
    (process.env.BLOB_READ_WRITE_TOKEN || onVercel ? 'vercel-blob' : 'local');

if (!['local', 'vercel-blob'].includes(storageProvider)) {
    throw new Error('FILE_STORAGE_PROVIDER must be either "local" or "vercel-blob".');
}

function requireBlobToken() {
    if (!process.env.BLOB_READ_WRITE_TOKEN) {
        throw new Error('File uploads are not configured. Set BLOB_READ_WRITE_TOKEN or configure a persistent UPLOAD_DIR.');
    }
}

async function storeFile(buffer, extension, mimeType) {
    const randomName = `${randomUUID()}${extension}`;

    if (storageProvider === 'vercel-blob') {
        requireBlobToken();
        const { put } = await import('@vercel/blob');
        const blob = await put(`privatechat/${randomName}`, buffer, {
            access: 'private',
            addRandomSuffix: true,
            contentType: mimeType
        });
        return { storageKey: blob.url, storageProvider: 'vercel-blob' };
    }

    // Production containers commonly have ephemeral filesystems. Require an
    // explicit mount path before storing an attachment on local disk.
    if (process.env.NODE_ENV === 'production' && !process.env.UPLOAD_DIR) {
        throw new Error('File uploads are not configured. Set BLOB_READ_WRITE_TOKEN or configure a persistent UPLOAD_DIR.');
    }

    await fs.mkdir(uploadDirectory, { recursive: true });
    await fs.writeFile(path.join(uploadDirectory, randomName), buffer, { flag: 'wx', mode: 0o600 });
    return { storageKey: randomName, storageProvider: 'local' };
}

async function removeStoredFile(attachment) {
    if (attachment.storageProvider === 'vercel-blob') {
        requireBlobToken();
        const { del } = await import('@vercel/blob');
        await del(attachment.storageKey, { access: 'private' });
        return;
    }
    const filePath = path.resolve(uploadDirectory, attachment.storageKey);
    if (path.dirname(filePath) !== uploadDirectory) throw new Error('Invalid file storage key.');
    await fs.rm(filePath, { force: true });
}

async function readStoredFile(attachment) {
    if (attachment.storageProvider === 'vercel-blob') {
        requireBlobToken();
        const blobUrl = new URL(attachment.storageKey);
        if (blobUrl.protocol !== 'https:' || !blobUrl.hostname.endsWith('.private.blob.vercel-storage.com')) {
            throw new Error('Invalid private storage URL.');
        }
        const { get } = await import('@vercel/blob');
        const result = await get(attachment.storageKey, { access: 'private' });
        if (!result?.stream) return null;
        return Readable.fromWeb(result.stream);
    }

    if (!/^[0-9a-f-]{36}\.(pdf|jpg|jpeg|png|webp|gif|avif)$/i.test(attachment.storageKey)) {
        throw new Error('Invalid local file storage key.');
    }
    const filePath = path.resolve(uploadDirectory, attachment.storageKey);
    if (path.dirname(filePath) !== uploadDirectory) throw new Error('Invalid local file storage key.');
    try { await fs.access(filePath); }
    catch { return null; }
    return fsSync.createReadStream(filePath);
}

module.exports = { storeFile, readStoredFile, removeStoredFile };
