const fs = require("fs/promises");
const path = require("path");
const sharp = require("sharp");

// Avoid libvips retaining cached file descriptors on Windows.
sharp.cache(false);

const uploadsDirectory = path.resolve(__dirname, "..", "uploads");
const MAX_IMAGE_PIXELS = 40_000_000;
const MAX_IMAGE_SIZE_BYTES = 5 * 1024 * 1024;
const ALLOWED_IMAGE_TYPES = {
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".png": "image/png",
  ".webp": "image/webp",
};
const FORMATS_BY_EXTENSION = {
  ".jpg": "jpeg",
  ".jpeg": "jpeg",
  ".png": "png",
  ".webp": "webp",
};
const FILESYSTEM_ERROR_CODES = new Set([
  "EACCES",
  "EIO",
  "EMFILE",
  "ENFILE",
  "ENOENT",
  "EPERM",
]);

const resolveUploadedImagePath = (imagePath) => {
  if (typeof imagePath !== "string" || !imagePath.startsWith("/uploads/")) {
    return null;
  }

  const filename = imagePath.slice("/uploads/".length);
  if (!/^[a-f0-9]{32}\.(?:jpe?g|png|webp)$/i.test(filename)) {
    return null;
  }

  const resolvedPath = path.resolve(uploadsDirectory, filename);
  return path.dirname(resolvedPath) === uploadsDirectory ? resolvedPath : null;
};

const validateUploadedImage = async (filePath) => {
  const resolvedPath = resolveUploadedImagePath(
    `/uploads/${path.basename(filePath || "")}`,
  );
  if (!resolvedPath) {
    return false;
  }

  const expectedFormat = FORMATS_BY_EXTENSION[path.extname(resolvedPath).toLowerCase()];
  let imageBuffer;
  const fileHandle = await fs.open(resolvedPath, "r");
  try {
    const stats = await fileHandle.stat();
    if (
      !stats.isFile() ||
      stats.size === 0 ||
      stats.size > MAX_IMAGE_SIZE_BYTES
    ) {
      return false;
    }
    imageBuffer = await fileHandle.readFile();
  } finally {
    await fileHandle.close();
  }

  const decoderOptions = {
    failOn: "warning",
    limitInputPixels: MAX_IMAGE_PIXELS,
    sequentialRead: true,
  };

  try {
    const metadata = await sharp(imageBuffer, decoderOptions).metadata();
    if (
      metadata.format !== expectedFormat ||
      !Number.isInteger(metadata.width) ||
      !Number.isInteger(metadata.height) ||
      metadata.width <= 0 ||
      metadata.height <= 0 ||
      (metadata.pages !== undefined && metadata.pages > 1)
    ) {
      return false;
    }

    await sharp(imageBuffer, decoderOptions)
      .resize({ width: 1, height: 1, fit: "inside" })
      .toBuffer();
    return true;
  } catch (error) {
    if (FILESYSTEM_ERROR_CODES.has(error.code)) {
      throw error;
    }
    return false;
  }
};

const RETRYABLE_UNLINK_CODES = new Set(["EBUSY", "EPERM"]);
const UNLINK_RETRY_DELAYS_MS = [50, 100, 200];

const waitMs = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const deleteUploadedImage = async (
  imagePath,
  { unlink = fs.unlink, sleep = waitMs } = {},
) => {
  const resolvedPath = resolveUploadedImagePath(imagePath);
  if (!resolvedPath) {
    return { status: "skipped" };
  }

  for (let attempt = 0; attempt <= UNLINK_RETRY_DELAYS_MS.length; attempt += 1) {
    try {
      await unlink(resolvedPath);
      return { status: "deleted" };
    } catch (error) {
      if (error.code === "ENOENT") {
        return { status: "missing" };
      }
      if (
        RETRYABLE_UNLINK_CODES.has(error.code) &&
        attempt < UNLINK_RETRY_DELAYS_MS.length
      ) {
        await sleep(UNLINK_RETRY_DELAYS_MS[attempt]);
        continue;
      }
      return { status: "failed", code: error.code };
    }
  }
};

const reportCleanupFailure = (result) => {
  if (result.status === "failed") {
    console.error("Uploaded image cleanup failed.", result.code || "UNKNOWN");
  }
};

const cleanupNewUploadedImage = async (imagePath) => {
  const result = await deleteUploadedImage(imagePath);
  reportCleanupFailure(result);
  return result;
};

const cleanUploadedImage = async (
  imagePath,
  {
    restaurantModel,
    menuItemModel,
    excludeRestaurantIds = [],
    excludeMenuItemIds = [],
    deleteFile = deleteUploadedImage,
  } = {},
) => {
  if (!resolveUploadedImagePath(imagePath)) {
    return { status: "skipped" };
  }

  if (
    !restaurantModel ||
    typeof restaurantModel.exists !== "function" ||
    !menuItemModel ||
    typeof menuItemModel.exists !== "function"
  ) {
    console.error("Uploaded image reference check failed; file was retained.");
    return { status: "failed", reason: "reference-check" };
  }

  const restaurantFilter = { image: imagePath };
  const menuItemFilter = { image: imagePath };
  if (excludeRestaurantIds.length > 0) {
    restaurantFilter._id = { $nin: excludeRestaurantIds };
  }
  if (excludeMenuItemIds.length > 0) {
    menuItemFilter._id = { $nin: excludeMenuItemIds };
  }

  try {
    const [restaurantReference, menuItemReference] = await Promise.all([
      restaurantModel.exists(restaurantFilter),
      menuItemModel.exists(menuItemFilter),
    ]);
    if (restaurantReference || menuItemReference) {
      return { status: "referenced" };
    }
  } catch (error) {
    console.error(
      "Uploaded image reference check failed; file was retained.",
      error.code || "UNKNOWN",
    );
    return { status: "failed", reason: "reference-check" };
  }

  const result = await deleteFile(imagePath);
  reportCleanupFailure(result);
  return result;
};

module.exports = {
  ALLOWED_IMAGE_TYPES,
  MAX_IMAGE_SIZE_BYTES,
  UPLOADS_DIRECTORY: uploadsDirectory,
  cleanUploadedImage,
  cleanupNewUploadedImage,
  deleteUploadedImage,
  resolveUploadedImagePath,
  validateUploadedImage,
};
