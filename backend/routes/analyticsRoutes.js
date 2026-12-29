const express = require("express");
const { protect, authorize } = require("../middleware/authMiddleware");
const { getAdminAnalytics, getOwnerAnalytics } = require("../controllers/analyticsController");

const router = express.Router();

router.get("/admin", protect, authorize("admin"), getAdminAnalytics);
router.get("/owner", protect, authorize("restaurant_owner"), getOwnerAnalytics);

module.exports = router;
