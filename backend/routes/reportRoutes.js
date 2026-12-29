const express = require("express");
const { protect, authorize } = require("../middleware/authMiddleware");
const {
  exportMenu,
  exportRestaurants,
} = require("../controllers/reportController");

const router = express.Router();

router.get("/restaurants", protect, authorize("admin"), exportRestaurants);
router.get("/menu", protect, authorize("admin"), exportMenu);

module.exports = router;
