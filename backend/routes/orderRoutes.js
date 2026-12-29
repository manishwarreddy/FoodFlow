const express = require("express");
const { protect, authorize } = require("../middleware/authMiddleware");
const {
  createOrder,
  getMyOrders,
  getOrders,
  getOrderById,
  updateOrderStatus,
  cancelOrder,
} = require("../controllers/orderController");

const router = express.Router();

router.post("/", protect, createOrder);
router.get("/my-orders", protect, getMyOrders);
router.get("/", protect, authorize("admin", "restaurant_owner"), getOrders);
router.get("/:id", protect, getOrderById);
router.put("/:id/status", protect, authorize("admin", "restaurant_owner"), updateOrderStatus);
router.post("/:id/cancel", protect, cancelOrder);

module.exports = router;
