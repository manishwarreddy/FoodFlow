const mongoose = require("mongoose");

const DISCOUNT_TYPES = ["percentage", "fixed"];

const normalizePromotionCode = (value) => {
  if (value === null || value === undefined) {
    return null;
  }
  if (typeof value !== "string") {
    return value;
  }
  const trimmed = value.trim();
  return trimmed ? trimmed.toUpperCase() : null;
};

const promotionSchema = new mongoose.Schema(
  {
    title: {
      type: String,
      required: true,
      trim: true,
      minlength: 1,
      maxlength: 120,
    },
    description: {
      type: String,
      trim: true,
      maxlength: 600,
      default: "",
    },
    discountType: {
      type: String,
      enum: DISCOUNT_TYPES,
      required: true,
    },
    discountValue: {
      type: Number,
      required: true,
      min: [Number.MIN_VALUE, "Discount value must be greater than zero."],
      validate: {
        validator: Number.isFinite,
        message: "Discount value must be a finite number.",
      },
    },
    minOrderAmount: {
      type: Number,
      default: 0,
      min: [0, "Minimum order amount cannot be negative."],
    },
    maxDiscount: {
      type: Number,
      default: null,
      min: [0, "Maximum discount cannot be negative."],
    },
    startDate: {
      type: Date,
      required: true,
    },
    expiryDate: {
      type: Date,
      required: true,
    },
    isActive: {
      type: Boolean,
      default: true,
    },
    restaurant: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Restaurant",
      default: null,
    },
    code: {
      type: String,
      set: normalizePromotionCode,
      maxlength: 40,
      default: null,
    },
    createdBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
  },
  { timestamps: true }
);

promotionSchema.index(
  { code: 1 },
  {
    unique: true,
    partialFilterExpression: { code: { $type: "string" } },
  }
);
promotionSchema.index({ isActive: 1, startDate: 1, expiryDate: 1 });

module.exports = mongoose.model("Promotion", promotionSchema);
module.exports.DISCOUNT_TYPES = DISCOUNT_TYPES;
module.exports.normalizePromotionCode = normalizePromotionCode;
