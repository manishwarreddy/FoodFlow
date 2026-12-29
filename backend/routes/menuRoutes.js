const express = require("express");
const { protect, authorize, optionalProtect } = require("../middleware/authMiddleware");
const createImageUploadMiddleware = require("../middleware/imageUpload");
const {
  createMenuItem,
  getMenuItems,
  getMenuItemById,
  updateMenuItem,
  deleteMenuItem,
  validateMenuItemImageId,
  authorizeMenuItemImageManage,
  uploadMenuItemImage,
} = require("../controllers/menuController");

const router = express.Router();
const uploadMenuItemImageFile = createImageUploadMiddleware("menu item");

router.post("/", protect, authorize("admin", "restaurant_owner"), createMenuItem);
router.post(
  "/:id/image",
  protect,
  authorize("admin", "restaurant_owner"),
  validateMenuItemImageId,
  authorizeMenuItemImageManage,
  uploadMenuItemImageFile,
  uploadMenuItemImage
);
router.get("/", optionalProtect, getMenuItems);
router.get("/:id", optionalProtect, getMenuItemById);
router.put("/:id", protect, authorize("admin", "restaurant_owner"), updateMenuItem);
router.delete("/:id", protect, authorize("admin", "restaurant_owner"), deleteMenuItem);

module.exports = router;
