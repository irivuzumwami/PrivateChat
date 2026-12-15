const path = require('path');

const allowedTypes = {
    '.pdf': { mime: 'application/pdf' },
    '.jpg': { mime: 'image/jpeg' },
    '.jpeg': { mime: 'image/jpeg' },
    '.png': { mime: 'image/png' },
    '.webp': { mime: 'image/webp' },
    '.gif': { mime: 'image/gif' },
    '.avif': { mime: 'image/avif' }
};

function cleanFilename(originalName) {
    const leaf = path.basename(String(originalName || '').replace(/\\/g, '/'));
    const cleaned = leaf.replace(/[\u0000-\u001f\u007f]/g, '').trim();
    if (!cleaned || cleaned.length > 255 || cleaned === '.' || cleaned === '..') {
        throw new Error('The filename is empty or too long.');
    }
    return cleaned;
}

async function validateUploadedFile(file) {
    if (!file?.buffer?.length) throw new Error('Choose a file before uploading.');

    const originalFilename = cleanFilename(file.originalname);
    const extension = path.extname(originalFilename).toLowerCase();
    const rule = allowedTypes[extension];
    if (!rule) throw new Error('This file type is not supported.');

    const declaredMime = String(file.mimetype || '').toLowerCase();
    if (declaredMime !== 'application/octet-stream' && declaredMime !== rule.mime) {
        throw new Error('The file type does not match its filename.');
    }

    const { fileTypeFromBuffer } = await import('file-type');
    const detected = await fileTypeFromBuffer(file.buffer);
    if (detected?.mime !== rule.mime) {
        throw new Error('The file contents do not match a supported file type.');
    }

    return { originalFilename, extension, mimeType: rule.mime };
}

module.exports = { validateUploadedFile, cleanFilename, MAX_FILE_SIZE: 1_048_576 };
