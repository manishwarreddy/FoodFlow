const upload = require("../config/upload");

const createImageUploadMiddleware = (resourceName, uploadMiddleware = upload) => {
  const uploadSingleImage = uploadMiddleware.single("image");

  return function uploadImageFile(req, res, next) {
    uploadSingleImage(req, res, (error) => {
      if (!error) {
        return next();
      }

      if (error.code === "LIMIT_FILE_SIZE") {
        return res.status(413).json({ message: "Image files must not exceed 5 MB." });
      }

      if (
        error.message ===
        "Only JPG, JPEG, PNG, and WEBP image files are allowed."
      ) {
        return res.status(400).json({ message: error.message });
      }

      if (typeof error.code === "string" && error.code.startsWith("LIMIT_")) {
        return res
          .status(400)
          .json({ message: "Provide exactly one image in the image field." });
      }

      console.error(`${resourceName} image upload middleware failed.`);
      return res
        .status(500)
        .json({ message: `Unable to upload the ${resourceName} image right now.` });
    });
  };
};

module.exports = createImageUploadMiddleware;
