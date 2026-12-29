const crypto = require("crypto");
const fs = require("fs/promises");
const path = require("path");
const multer = require("multer");
const {
  ALLOWED_IMAGE_TYPES,
  MAX_IMAGE_SIZE_BYTES,
  UPLOADS_DIRECTORY,
} = require("../utils/uploadedImages");

const storage = multer.diskStorage({
  destination: (req, file, callback) => {
    fs.mkdir(UPLOADS_DIRECTORY, { recursive: true }).then(
      () => callback(null, UPLOADS_DIRECTORY),
      callback
    );
  },
  filename: (req, file, callback) => {
    const extension = path.extname(file.originalname).toLowerCase();
    callback(null, `${crypto.randomBytes(16).toString("hex")}${extension}`);
  },
});

const fileFilter = (req, file, callback) => {
  const extension = path.extname(file.originalname).toLowerCase();
  const expectedMimeType = ALLOWED_IMAGE_TYPES[extension];

  if (!expectedMimeType || file.mimetype.toLowerCase() !== expectedMimeType) {
    return callback(
      new Error("Only JPG, JPEG, PNG, and WEBP image files are allowed.")
    );
  }

  return callback(null, true);
};

const upload = multer({
  storage,
  fileFilter,
  limits: { fileSize: MAX_IMAGE_SIZE_BYTES },
});

module.exports = upload;
