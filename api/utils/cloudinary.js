const cloudinary = require('cloudinary').v2;

cloudinary.config({
    cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
    api_key: process.env.CLOUDINARY_API_KEY,
    api_secret: process.env.CLOUDINARY_API_SECRET,
    secure: true,
});

// Uploads an in-memory image and resolves to its https URL.
const uploadProfilePhoto = (buffer) =>
    new Promise((resolve, reject) => {
        cloudinary.uploader
            .upload_stream(
                { folder: 'bracu-chaka/profiles', width: 300, crop: 'scale', resource_type: 'image' },
                (err, result) => (err ? reject(err) : resolve(result.secure_url))
            )
            .end(buffer);
    });

module.exports = { uploadProfilePhoto };
