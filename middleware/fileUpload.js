const multer = require('multer');
const { MAX_FILE_SIZE } = require('../services/fileValidation');

const parseSingleFile = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: MAX_FILE_SIZE, files: 1, fields: 2, parts: 3 }
}).single('file');

function receiveSingleFile(req, res, next) {
    parseSingleFile(req, res, (error) => {
        if (!error) return next();
        if (error.code === 'LIMIT_FILE_SIZE') {
            return res.status(413).json({ success: false, message: 'Files must be 1 MB (1,048,576 bytes) or smaller.' });
        }
        return res.status(400).json({ success: false, message: 'The selected file could not be uploaded.' });
    });
}

module.exports = { receiveSingleFile };
