const Promotion = require("../models/Promotion");
const { normalizePromotionCode } = require("../models/Promotion");
const Restaurant = require("../models/Restaurant");
const { evaluatePromotion } = require("../utils/orderRules");

const OBJECT_ID_PATTERN = /^[a-f\d]{24}$/i;
const isValidId = (id) => typeof id === "string" && OBJECT_ID_PATTERN.test(id);

const toSafePromotion = (promotion) => ({
  id: promotion._id.toString(),
  title: promotion.title,
  description: promotion.description || "",
  discountType: promotion.discountType,
  discountValue: promotion.discountValue,
  minOrderAmount: promotion.minOrderAmount || 0,
  maxDiscount: promotion.maxDiscount ?? null,
  startDate: promotion.startDate,
  expiryDate: promotion.expiryDate,
  isActive: promotion.isActive,
  restaurantId: promotion.restaurant
    ? promotion.restaurant._id
      ? promotion.restaurant._id.toString()
      : promotion.restaurant.toString()
    : null,
  restaurantName:
    promotion.restaurant && typeof promotion.restaurant === "object" && promotion.restaurant.name
      ? promotion.restaurant.name
      : null,
  code: promotion.code || null,
  createdAt: promotion.createdAt,
  updatedAt: promotion.updatedAt,
});

const validatePromotionInput = (body, isCreate) => {
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return { error: "Provide promotion details as an object." };
  }

  const allowed = [
    "title",
    "description",
    "discountType",
    "discountValue",
    "minOrderAmount",
    "maxDiscount",
    "startDate",
    "expiryDate",
    "isActive",
    "restaurantId",
    "code",
  ];
  if (Object.keys(body).some((key) => !allowed.includes(key))) {
    return { error: "One or more promotion fields are not allowed." };
  }

  const fields = {};

  if (isCreate || Object.prototype.hasOwnProperty.call(body, "title")) {
    if (typeof body.title !== "string" || !body.title.trim()) {
      return { error: "Title is required." };
    }
    fields.title = body.title.trim();
  }

  if (Object.prototype.hasOwnProperty.call(body, "description")) {
    if (typeof body.description !== "string") {
      return { error: "Description must be a string." };
    }
    fields.description = body.description.trim();
  }

  if (isCreate || Object.prototype.hasOwnProperty.call(body, "discountType")) {
    if (!["percentage", "fixed"].includes(body.discountType)) {
      return { error: "Discount type must be percentage or fixed." };
    }
    fields.discountType = body.discountType;
  }

  if (isCreate || Object.prototype.hasOwnProperty.call(body, "discountValue")) {
    if (
      typeof body.discountValue !== "number" ||
      !Number.isFinite(body.discountValue) ||
      body.discountValue <= 0
    ) {
      return { error: "Discount value must be a finite number greater than zero." };
    }
    fields.discountValue = body.discountValue;
  }

  if (Object.prototype.hasOwnProperty.call(body, "minOrderAmount")) {
    if (
      typeof body.minOrderAmount !== "number" ||
      !Number.isFinite(body.minOrderAmount) ||
      body.minOrderAmount < 0
    ) {
      return { error: "Minimum order amount must be zero or greater." };
    }
    fields.minOrderAmount = body.minOrderAmount;
  }

  if (Object.prototype.hasOwnProperty.call(body, "maxDiscount")) {
    if (body.maxDiscount === null || body.maxDiscount === "") {
      fields.maxDiscount = null;
    } else if (
      typeof body.maxDiscount !== "number" ||
      !Number.isFinite(body.maxDiscount) ||
      body.maxDiscount <= 0
    ) {
      return { error: "Maximum discount must be greater than zero, or null." };
    } else {
      fields.maxDiscount = body.maxDiscount;
    }
  }

  if (isCreate || Object.prototype.hasOwnProperty.call(body, "startDate")) {
    const start = new Date(body.startDate);
    if (Number.isNaN(start.getTime())) {
      return { error: "A valid startDate is required." };
    }
    fields.startDate = start;
  }

  if (isCreate || Object.prototype.hasOwnProperty.call(body, "expiryDate")) {
    const expiry = new Date(body.expiryDate);
    if (Number.isNaN(expiry.getTime())) {
      return { error: "A valid expiryDate is required." };
    }
    fields.expiryDate = expiry;
  }

  if (Object.prototype.hasOwnProperty.call(body, "isActive")) {
    if (typeof body.isActive !== "boolean") {
      return { error: "isActive must be a boolean." };
    }
    fields.isActive = body.isActive;
  }

  if (Object.prototype.hasOwnProperty.call(body, "restaurantId")) {
    if (body.restaurantId === null || body.restaurantId === "") {
      fields.restaurant = null;
    } else if (!isValidId(body.restaurantId)) {
      return { error: "restaurantId must be a valid restaurant ID or null." };
    } else {
      fields.restaurant = body.restaurantId.toLowerCase();
    }
  }

  if (Object.prototype.hasOwnProperty.call(body, "code")) {
    const normalizedCode = normalizePromotionCode(body.code);
    if (normalizedCode === null) {
      fields.code = null;
    } else if (typeof normalizedCode !== "string" || !/^[A-Za-z0-9_-]{3,40}$/.test(normalizedCode)) {
      return {
        error: "Promo code must be 3-40 characters using letters, numbers, hyphens, or underscores.",
      };
    } else {
      fields.code = normalizedCode;
    }
  }

  return { fields };
};

const getPromotions = async (req, res) => {
  const isAdmin = req.user && req.user.role === "admin";
  const includeAll = isAdmin && req.query.includeAll === "true";
  const now = new Date();
  const filter = includeAll
    ? {}
    : {
        isActive: true,
        startDate: { $lte: now },
        expiryDate: { $gte: now },
      };

  if (req.query.restaurantId) {
    if (!isValidId(req.query.restaurantId)) {
      return res.status(400).json({ message: "A valid restaurantId is required." });
    }
    const restId = req.query.restaurantId.toLowerCase();
    filter.$or = [{ restaurant: null }, { restaurant: restId }];
  }

  try {
    const promotions = await Promotion.find(filter)
      .populate({ path: "restaurant", select: "name" })
      .sort({ expiryDate: 1, createdAt: -1 })
      .lean();

    return res.status(200).json({
      promotions: promotions.map(toSafePromotion),
    });
  } catch (error) {
    console.error("Promotion list failed:", error.message);
    return res.status(500).json({ message: "Unable to retrieve promotions right now." });
  }
};

const getPromotionById = async (req, res) => {
  if (!isValidId(req.params.id)) {
    return res.status(400).json({ message: "A valid promotion ID is required." });
  }

  const isAdmin = req.user && req.user.role === "admin";
  const now = new Date();
  const filter = isAdmin
    ? { _id: req.params.id.toLowerCase() }
    : {
        _id: req.params.id.toLowerCase(),
        isActive: true,
        startDate: { $lte: now },
        expiryDate: { $gte: now },
      };

  try {
    const promotion = await Promotion.findOne(filter)
      .populate({ path: "restaurant", select: "name" })
      .lean();

    if (!promotion) {
      return res.status(404).json({ message: "Promotion not found." });
    }

    return res.status(200).json({ promotion: toSafePromotion(promotion) });
  } catch (error) {
    console.error("Promotion lookup failed:", error.message);
    return res.status(500).json({ message: "Unable to retrieve this promotion right now." });
  }
};

const validatePromoCode = async (req, res) => {
  const { code, restaurantId, subtotalAmount } = req.body || {};
  if (typeof code !== "string" || !code.trim()) {
    return res.status(400).json({ message: "A promotion code is required." });
  }
  if (!isValidId(restaurantId)) {
    return res.status(400).json({ message: "A valid restaurantId is required." });
  }
  if (typeof subtotalAmount !== "number" || !Number.isFinite(subtotalAmount) || subtotalAmount <= 0) {
    return res.status(400).json({ message: "A valid order subtotal is required." });
  }

  try {
    const promotion = await Promotion.findOne({ code: code.trim().toUpperCase() }).lean();
    const result = evaluatePromotion(promotion, { subtotalAmount, restaurantId });
    if (result.error) {
      return res.status(400).json({ message: result.error });
    }

    return res.status(200).json({
      promotion: toSafePromotion(promotion),
      discountAmount: result.discountAmount,
      totalAmount: result.totalAmount,
      note: "Discount is recalculated and verified on the server when the order is placed.",
    });
  } catch (error) {
    console.error("Promotion validation failed:", error.message);
    return res.status(500).json({ message: "Unable to validate this promotion right now." });
  }
};

const createPromotion = async (req, res) => {
  const { fields, error } = validatePromotionInput(req.body, true);
  if (error) {
    return res.status(400).json({ message: error });
  }

  if (fields.discountType === "percentage" && fields.discountValue > 100) {
    return res.status(400).json({ message: "Percentage discount cannot exceed 100%." });
  }
  if (fields.expiryDate <= fields.startDate) {
    return res.status(400).json({ message: "Expiry date must be after start date." });
  }

  try {
    if (fields.restaurant) {
      const exists = await Restaurant.exists({ _id: fields.restaurant });
      if (!exists) {
        return res.status(404).json({ message: "Selected restaurant not found." });
      }
    }

    const promotion = await Promotion.create({
      ...fields,
      createdBy: req.user._id,
    });
    const populated = await Promotion.findById(promotion._id)
      .populate({ path: "restaurant", select: "name" })
      .lean();

    return res.status(201).json({
      message: "Promotion created successfully.",
      promotion: toSafePromotion(populated),
    });
  } catch (createError) {
    if (createError && createError.code === 11000) {
      return res.status(409).json({ message: "A promotion with that code already exists." });
    }
    console.error("Promotion creation failed:", createError.message);
    return res.status(500).json({ message: "Unable to create this promotion right now." });
  }
};

const updatePromotion = async (req, res) => {
  if (!isValidId(req.params.id)) {
    return res.status(400).json({ message: "A valid promotion ID is required." });
  }

  const { fields, error } = validatePromotionInput(req.body, false);
  if (error) {
    return res.status(400).json({ message: error });
  }
  if (Object.keys(fields).length === 0) {
    return res.status(400).json({ message: "Provide at least one field to update." });
  }

  try {
    const existing = await Promotion.findById(req.params.id.toLowerCase()).lean();
    if (!existing) {
      return res.status(404).json({ message: "Promotion not found." });
    }

    const nextType = fields.discountType || existing.discountType;
    const nextValue = fields.discountValue ?? existing.discountValue;
    if (nextType === "percentage" && nextValue > 100) {
      return res.status(400).json({ message: "Percentage discount cannot exceed 100%." });
    }

    const nextStart = fields.startDate || existing.startDate;
    const nextExpiry = fields.expiryDate || existing.expiryDate;
    if (new Date(nextExpiry) <= new Date(nextStart)) {
      return res.status(400).json({ message: "Expiry date must be after start date." });
    }

    if (fields.restaurant) {
      const exists = await Restaurant.exists({ _id: fields.restaurant });
      if (!exists) {
        return res.status(404).json({ message: "Selected restaurant not found." });
      }
    }

    const updated = await Promotion.findByIdAndUpdate(
      existing._id,
      fields,
      { new: true, runValidators: true }
    )
      .populate({ path: "restaurant", select: "name" })
      .lean();

    return res.status(200).json({
      message: "Promotion updated successfully.",
      promotion: toSafePromotion(updated),
    });
  } catch (updateError) {
    if (updateError && updateError.code === 11000) {
      return res.status(409).json({ message: "A promotion with that code already exists." });
    }
    console.error("Promotion update failed:", updateError.message);
    return res.status(500).json({ message: "Unable to update this promotion right now." });
  }
};

const deletePromotion = async (req, res) => {
  if (!isValidId(req.params.id)) {
    return res.status(400).json({ message: "A valid promotion ID is required." });
  }

  try {
    const deleted = await Promotion.findByIdAndDelete(req.params.id.toLowerCase())
      .select("_id")
      .lean();
    if (!deleted) {
      return res.status(404).json({ message: "Promotion not found." });
    }
    return res.status(200).json({ message: "Promotion deleted successfully." });
  } catch (error) {
    console.error("Promotion deletion failed:", error.message);
    return res.status(500).json({ message: "Unable to delete this promotion right now." });
  }
};

module.exports = {
  getPromotions,
  getPromotionById,
  validatePromoCode,
  validatePromotionInput,
  createPromotion,
  updatePromotion,
  deletePromotion,
  toSafePromotion,
};
