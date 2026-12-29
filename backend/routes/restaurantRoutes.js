const express = require("express");
const { protect, authorize, optionalProtect } = require("../middleware/authMiddleware");
const createImageUploadMiddleware = require("../middleware/imageUpload");
const {
  createRestaurant,
  getRestaurants,
  getRestaurantById,
  updateRestaurant,
  deleteRestaurant,
  validateRestaurantImageId,
  authorizeRestaurantImageManage,
  uploadRestaurantImage,
} = require("../controllers/restaurantController");

const router = express.Router();
const uploadRestaurantImageFile = createImageUploadMiddleware("restaurant");

router.post("/", protect, authorize("admin"), createRestaurant);
router.post(
  "/:id/image",
  protect,
  authorize("admin", "restaurant_owner"),
  validateRestaurantImageId,
  authorizeRestaurantImageManage,
  uploadRestaurantImageFile,
  uploadRestaurantImage
);
router.get("/", optionalProtect, getRestaurants);
router.get("/:id", optionalProtect, getRestaurantById);
router.put("/:id", protect, authorize("admin", "restaurant_owner"), updateRestaurant);
router.delete("/:id", protect, authorize("admin"), deleteRestaurant);

module.exports = router;
