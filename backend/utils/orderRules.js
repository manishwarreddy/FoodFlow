const { toIdString } = require("./ownership");

const roundMoney = (value) => Math.round((value + Number.EPSILON) * 100) / 100;

const ALLOWED_TRANSITIONS = {
  Pending: ["Confirmed", "Cancelled"],
  Confirmed: ["Preparing", "Cancelled"],
  Preparing: ["Out for delivery", "Cancelled"],
  "Out for delivery": ["Delivered", "Cancelled"],
  Delivered: [],
  Cancelled: [],
};

const CUSTOMER_CANCELLABLE_STATUSES = ["Pending", "Confirmed"];

const canTransitionStatus = (currentStatus, nextStatus) => {
  const allowed = ALLOWED_TRANSITIONS[currentStatus];
  return Array.isArray(allowed) && allowed.includes(nextStatus);
};

const canCancelOrder = (order, user) => {
  if (!order || !user) return false;
  if (order.status === "Delivered" || order.status === "Cancelled") {
    return false;
  }
  if (user.role === "admin" || user.role === "restaurant_owner") {
    return canTransitionStatus(order.status, "Cancelled");
  }
  return CUSTOMER_CANCELLABLE_STATUSES.includes(order.status);
};

const validateAndComputeOrderItems = (requestedItems, menuItemsById, restaurantId) => {
  if (!Array.isArray(requestedItems) || requestedItems.length === 0) {
    return { error: "At least one menu item is required to place an order." };
  }

  const normalizedRestaurantId = toIdString(restaurantId);
  const aggregatedQuantities = new Map();

  for (const entry of requestedItems) {
    if (!entry || typeof entry !== "object") {
      return { error: "Each order item must be an object." };
    }
    const itemId = toIdString(entry.menuItemId || entry.itemId);
    const quantity = entry.quantity;
    if (!itemId || !/^[a-f\d]{24}$/i.test(itemId)) {
      return { error: "Each order item must include a valid menuItemId." };
    }
    if (
      typeof quantity !== "number" ||
      !Number.isInteger(quantity) ||
      quantity < 1 ||
      quantity > 99
    ) {
      return { error: "Item quantities must be positive integers between 1 and 99." };
    }
    const nextQty = (aggregatedQuantities.get(itemId) || 0) + quantity;
    if (nextQty > 99) {
      return { error: "Total quantity for a single item cannot exceed 99." };
    }
    aggregatedQuantities.set(itemId, nextQty);
  }

  const orderItems = [];
  let subtotalAmount = 0;

  for (const [itemId, quantity] of aggregatedQuantities.entries()) {
    const menuItem = menuItemsById.get(itemId);
    if (!menuItem) {
      return { error: "One or more selected menu items do not exist.", status: 404 };
    }
    if (toIdString(menuItem.restaurant) !== normalizedRestaurantId) {
      return {
        error: `Menu item "${menuItem.name}" does not belong to the selected restaurant.`,
        status: 400,
      };
    }
    if (!menuItem.isAvailable) {
      return {
        error: `Menu item "${menuItem.name}" is currently unavailable.`,
        status: 400,
      };
    }
    if (
      typeof menuItem.price !== "number" ||
      !Number.isFinite(menuItem.price) ||
      menuItem.price <= 0
    ) {
      return {
        error: `Menu item "${menuItem.name}" has an invalid price.`,
        status: 400,
      };
    }

    const unitPrice = roundMoney(menuItem.price);
    const subtotal = roundMoney(unitPrice * quantity);
    subtotalAmount = roundMoney(subtotalAmount + subtotal);

    orderItems.push({
      menuItem: menuItem._id,
      name: menuItem.name,
      unitPrice,
      quantity,
      subtotal,
    });
  }

  return { orderItems, subtotalAmount };
};

const evaluatePromotion = (promotion, { subtotalAmount, restaurantId, now = new Date() }) => {
  if (!promotion) {
    return { error: "Promotion code is invalid or not found." };
  }
  if (!promotion.isActive) {
    return { error: "This promotion is not currently active." };
  }
  const start = new Date(promotion.startDate);
  const expiry = new Date(promotion.expiryDate);
  if (Number.isNaN(start.getTime()) || Number.isNaN(expiry.getTime())) {
    return { error: "This promotion has invalid validity dates." };
  }
  if (now < start) {
    return { error: "This promotion has not started yet." };
  }
  if (now > expiry) {
    return { error: "This promotion has expired." };
  }
  if (promotion.restaurant) {
    if (toIdString(promotion.restaurant) !== toIdString(restaurantId)) {
      return { error: "This promotion is not valid for the selected restaurant." };
    }
  }
  const minOrderAmount = promotion.minOrderAmount || 0;
  if (subtotalAmount < minOrderAmount) {
    return {
      error: `Minimum order amount of INR ${minOrderAmount.toFixed(2)} is required for this promotion.`,
    };
  }

  let discountAmount = 0;
  if (promotion.discountType === "percentage") {
    if (
      typeof promotion.discountValue !== "number" ||
      !Number.isFinite(promotion.discountValue) ||
      promotion.discountValue <= 0 ||
      promotion.discountValue > 100
    ) {
      return { error: "This promotion has an invalid percentage discount value." };
    }
    discountAmount = roundMoney((subtotalAmount * promotion.discountValue) / 100);
    if (
      typeof promotion.maxDiscount === "number" &&
      Number.isFinite(promotion.maxDiscount) &&
      promotion.maxDiscount > 0
    ) {
      discountAmount = Math.min(discountAmount, roundMoney(promotion.maxDiscount));
    }
  } else if (promotion.discountType === "fixed") {
    if (
      typeof promotion.discountValue !== "number" ||
      !Number.isFinite(promotion.discountValue) ||
      promotion.discountValue <= 0
    ) {
      return { error: "This promotion has an invalid fixed discount value." };
    }
    discountAmount = roundMoney(promotion.discountValue);
  } else {
    return { error: "This promotion has an unsupported discount type." };
  }

  discountAmount = Math.min(discountAmount, roundMoney(subtotalAmount));
  const totalAmount = roundMoney(Math.max(0, subtotalAmount - discountAmount));

  return {
    discountAmount,
    totalAmount,
    snapshot: {
      promotion: promotion._id,
      code: promotion.code || "",
      title: promotion.title,
      discountType: promotion.discountType,
      discountValue: promotion.discountValue,
      discountAmount,
    },
  };
};

module.exports = {
  roundMoney,
  ALLOWED_TRANSITIONS,
  CUSTOMER_CANCELLABLE_STATUSES,
  canTransitionStatus,
  canCancelOrder,
  validateAndComputeOrderItems,
  evaluatePromotion,
};
