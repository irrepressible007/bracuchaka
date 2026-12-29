// api/middleware/upload.js
// Images are kept in memory and passed straight to Cloudinary. Nothing is
// written to disk, which also makes uploads work on read-only hosts like Vercel.

const multer = require('multer');
const { HttpError } = require('./errors');

const upload = multer({
  storage: multer.memoryStorage(),
  // Vercel rejects request bodies over 4.5 MB, so stay below that.
  limits: { fileSize: 4 * 1024 * 1024, files: 1, fields: 20 },
});

// The file name and declared type come from the client and can be faked,
// so look at the first bytes of the file instead.
const signatures = [
  (b) => b.subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff])), // JPEG
  (b) => b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])), // PNG
  (b) => ['GIF87a', 'GIF89a'].includes(b.subarray(0, 6).toString('latin1')), // GIF
  (b) => b.subarray(0, 4).toString('latin1') === 'RIFF' && b.subarray(8, 12).toString('latin1') === 'WEBP', // WebP
];

const checkImage = (req, res, next) => {
  if (req.file && !signatures.some((matches) => matches(req.file.buffer))) {
    throw new HttpError(400, 'Please upload a JPG, PNG, GIF or WebP image.');
  }
  next();
};

module.exports = (field) => [upload.single(field), checkImage];
