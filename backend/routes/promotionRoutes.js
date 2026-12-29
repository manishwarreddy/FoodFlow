const express = require("express");
const { protect, authorize, optionalProtect } = require("../middleware/authMiddleware");
const { promoValidateLimiter } = require("../middleware/rateLimiters");
const {
  getPromotions,
  getPromotionById,
  validatePromoCode,
  createPromotion,
  updatePromotion,
  deletePromotion,
} = require("../controllers/promotionController");

const router = express.Router();

router.get("/", optionalProtect, getPromotions);
router.post("/validate", promoValidateLimiter, protect, validatePromoCode);
router.get("/:id", optionalProtect, getPromotionById);
router.post("/", protect, authorize("admin"), createPromotion);
router.put("/:id", protect, authorize("admin"), updatePromotion);
router.delete("/:id", protect, authorize("admin"), deletePromotion);

module.exports = router;
