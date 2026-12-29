const mongoose = require("mongoose");
const Order = require("../models/Order");
const { ORDER_STATUSES, PAYMENT_METHODS } = require("../models/Order");
const Restaurant = require("../models/Restaurant");
const MenuItem = require("../models/MenuItem");
const Promotion = require("../models/Promotion");
const {
  canCancelOrder,
  canTransitionStatus,
  evaluatePromotion,
  roundMoney,
  validateAndComputeOrderItems,
} = require("../utils/orderRules");
const { canManageRestaurant, getOwnedRestaurantIds, toIdString } = require("../utils/ownership");

const OBJECT_ID_PATTERN = /^[a-f\d]{24}$/i;
const DEFAULT_PAGE = 1;
const DEFAULT_LIMIT = 15;
const MAX_LIMIT = 100;

const isValidId = (id) => typeof id === "string" && OBJECT_ID_PATTERN.test(id);

const parsePositiveInteger = (value, defaultValue) => {
  if (value === undefined) return defaultValue;
  if (typeof value !== "string" || !/^[1-9]\d*$/.test(value)) return null;
  const parsed = Number(value);
  return Number.isSafeInteger(parsed) ? parsed : null;
};

const toSafeOrder = (order) => ({
  id: order._id.toString(),
  customerId: !order.customer
    ? null
    : typeof order.customer === "object" && order.customer._id
      ? order.customer._id.toString()
      : order.customer.toString(),
  customerName:
    order.customer && typeof order.customer === "object" && order.customer.name
      ? order.customer.name
      : undefined,
  customerEmail:
    order.customer && typeof order.customer === "object" && order.customer.email
      ? order.customer.email
      : undefined,
  restaurantId: !order.restaurant
    ? null
    : typeof order.restaurant === "object" && order.restaurant._id
      ? order.restaurant._id.toString()
      : order.restaurant.toString(),
  restaurantName:
    order.restaurant && typeof order.restaurant === "object" && order.restaurant.name
      ? order.restaurant.name
      : undefined,
  restaurantCuisine:
    order.restaurant && typeof order.restaurant === "object" && order.restaurant.cuisine
      ? order.restaurant.cuisine
      : undefined,
  items: order.items.map((item) => ({
    menuItemId: item.menuItem.toString(),
    name: item.name,
    unitPrice: item.unitPrice,
    quantity: item.quantity,
    subtotal: item.subtotal,
  })),
  subtotalAmount: order.subtotalAmount,
  discountAmount: order.discountAmount || 0,
  totalAmount: order.totalAmount,
  currency: order.currency || "INR",
  promotion: order.promotion
    ? {
        promotionId: order.promotion.promotion ? order.promotion.promotion.toString() : null,
        code: order.promotion.code || "",
        title: order.promotion.title || "",
        discountType: order.promotion.discountType,
        discountValue: order.promotion.discountValue,
        discountAmount: order.promotion.discountAmount || 0,
      }
    : null,
  deliveryAddress: order.deliveryAddress,
  contact: order.contact,
  paymentMethod: order.paymentMethod,
  paymentStatus: order.paymentStatus,
  status: order.status,
  cancellationReason: order.cancellationReason || "",
  cancelledAt: order.cancelledAt || null,
  deliveredAt: order.deliveredAt || null,
  createdAt: order.createdAt,
  updatedAt: order.updatedAt,
});

const validateAddress = (address) => {
  if (!address || typeof address !== "object" || Array.isArray(address)) {
    return { error: "A valid delivery address is required." };
  }
  const street = typeof address.street === "string" ? address.street.trim() : "";
  const city = typeof address.city === "string" ? address.city.trim() : "";
  const state = typeof address.state === "string" ? address.state.trim() : "";
  const postalCode = typeof address.postalCode === "string" ? address.postalCode.trim() : "";
  const instructions = typeof address.instructions === "string" ? address.instructions.trim() : "";

  if (!street || !city || !postalCode) {
    return { error: "Street, city, and postal code are required." };
  }
  return { address: { street, city, state, postalCode, instructions } };
};

const validateContact = (contact, user) => {
  if (!contact || typeof contact !== "object" || Array.isArray(contact)) {
    return { error: "Customer contact details are required." };
  }
  const name =
    typeof contact.name === "string" && contact.name.trim()
      ? contact.name.trim()
      : user.name;
  const phone = typeof contact.phone === "string" ? contact.phone.trim() : "";
  const email =
    typeof contact.email === "string" && contact.email.trim()
      ? contact.email.trim().toLowerCase()
      : user.email;

  if (!phone) {
    return { error: "A contact phone number is required." };
  }
  return { contact: { name, phone, email } };
};

const createOrder = async (req, res) => {
  const body = req.body || {};
  const { restaurantId, items, deliveryAddress, contact, paymentMethod, promoCode } = body;

  if (!isValidId(restaurantId)) {
    return res.status(400).json({ message: "A valid restaurantId is required." });
  }

  const chosenPaymentMethod = paymentMethod || "Cash on Delivery";
  if (!PAYMENT_METHODS.includes(chosenPaymentMethod)) {
    return res.status(400).json({
      message: "Only Cash on Delivery is currently supported. Online payment is not yet integrated.",
    });
  }

  const addressResult = validateAddress(deliveryAddress);
  if (addressResult.error) {
    return res.status(400).json({ message: addressResult.error });
  }

  const contactResult = validateContact(contact, req.user);
  if (contactResult.error) {
    return res.status(400).json({ message: contactResult.error });
  }

  if (!Array.isArray(items) || items.length === 0) {
    return res.status(400).json({ message: "At least one menu item is required." });
  }

  const requestedIds = [
    ...new Set(
      items
        .map((entry) => entry && (entry.menuItemId || entry.itemId))
        .filter((id) => isValidId(id))
        .map((id) => id.toLowerCase())
    ),
  ];

  const session = await mongoose.startSession();
  try {
    let createdOrder = null;
    let failure = null;

    await session.withTransaction(async () => {
      const restaurant = await Restaurant.findOne({
        _id: restaurantId.toLowerCase(),
        isActive: true,
      })
        .select("_id name isActive")
        .session(session)
        .lean();

      if (!restaurant) {
        failure = { status: 404, message: "Active restaurant not found." };
        return;
      }

      const menuDocs = await MenuItem.find({
        _id: { $in: requestedIds },
      })
        .select("_id restaurant name price isAvailable")
        .session(session)
        .lean();

      const menuItemsById = new Map(
        menuDocs.map((doc) => [doc._id.toString().toLowerCase(), doc])
      );

      // Prices, subtotals, and totals are always computed strictly from database values.
      const computed = validateAndComputeOrderItems(items, menuItemsById, restaurant._id);
      if (computed.error) {
        failure = { status: computed.status || 400, message: computed.error };
        return;
      }

      let discountAmount = 0;
      let totalAmount = roundMoney(computed.subtotalAmount);
      let promotionSnapshot = null;

      if (typeof promoCode === "string" && promoCode.trim()) {
        const promoDoc = await Promotion.findOne({
          code: promoCode.trim().toUpperCase(),
        })
          .session(session)
          .lean();

        const promoResult = evaluatePromotion(promoDoc, {
          subtotalAmount: computed.subtotalAmount,
          restaurantId: restaurant._id,
        });

        if (promoResult.error) {
          failure = { status: 400, message: promoResult.error };
          return;
        }

        discountAmount = promoResult.discountAmount;
        totalAmount = promoResult.totalAmount;
        promotionSnapshot = promoResult.snapshot;
      }

      const [orderDoc] = await Order.create(
        [
          {
            customer: req.user._id,
            restaurant: restaurant._id,
            items: computed.orderItems,
            subtotalAmount: computed.subtotalAmount,
            discountAmount,
            totalAmount,
            currency: "INR",
            promotion: promotionSnapshot,
            deliveryAddress: addressResult.address,
            contact: contactResult.contact,
            paymentMethod: chosenPaymentMethod,
            paymentStatus: "Pending",
            status: "Pending",
          },
        ],
        { session }
      );

      createdOrder = orderDoc;
    });

    if (failure) {
      return res.status(failure.status).json({ message: failure.message });
    }

    const populated = await Order.findById(createdOrder._id)
      .populate({ path: "restaurant", select: "name cuisine" })
      .populate({ path: "customer", select: "name email" })
      .lean();

    return res.status(201).json({
      message: "Order placed successfully.",
      order: toSafeOrder(populated),
    });
  } catch (error) {
    console.error("Order creation failed:", error.message);
    return res.status(500).json({ message: "Unable to place your order right now." });
  } finally {
    await session.endSession().catch(() => {});
  }
};

const getMyOrders = async (req, res) => {
  const page = parsePositiveInteger(req.query.page, DEFAULT_PAGE);
  const limit = parsePositiveInteger(req.query.limit, DEFAULT_LIMIT);
  if (!page || !limit || limit > MAX_LIMIT) {
    return res.status(400).json({
      message: `Page and limit must be positive integers; limit cannot exceed ${MAX_LIMIT}.`,
    });
  }

  const filter = { customer: req.user._id };
  const skip = (page - 1) * limit;

  try {
    const [orders, total] = await Promise.all([
      Order.find(filter)
        .populate({ path: "restaurant", select: "name cuisine" })
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit)
        .lean(),
      Order.countDocuments(filter),
    ]);

    return res.status(200).json({
      orders: orders.map(toSafeOrder),
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit),
      },
    });
  } catch (error) {
    console.error("My orders lookup failed:", error.message);
    return res.status(500).json({ message: "Unable to retrieve your orders right now." });
  }
};

const getOrders = async (req, res) => {
  const page = parsePositiveInteger(req.query.page, DEFAULT_PAGE);
  const limit = parsePositiveInteger(req.query.limit, DEFAULT_LIMIT);
  if (!page || !limit || limit > MAX_LIMIT) {
    return res.status(400).json({
      message: `Page and limit must be positive integers; limit cannot exceed ${MAX_LIMIT}.`,
    });
  }

  const filter = {};

  if (req.query.status) {
    if (!ORDER_STATUSES.includes(req.query.status)) {
      return res.status(400).json({ message: "Invalid order status filter." });
    }
    filter.status = req.query.status;
  }

  try {
    if (req.user.role === "restaurant_owner") {
      const ownedIds = await getOwnedRestaurantIds(req.user._id, Restaurant);
      if (ownedIds.length === 0) {
        return res.status(200).json({
          orders: [],
          pagination: { page, limit, total: 0, totalPages: 0 },
        });
      }
      if (req.query.restaurantId) {
        if (!isValidId(req.query.restaurantId)) {
          return res.status(400).json({ message: "A valid restaurantId is required." });
        }
        const targetId = req.query.restaurantId.toLowerCase();
        const isOwned = ownedIds.some((id) => id.toString().toLowerCase() === targetId);
        if (!isOwned) {
          return res.status(403).json({
            message: "You do not have permission to view orders for this restaurant.",
          });
        }
        filter.restaurant = targetId;
      } else {
        filter.restaurant = { $in: ownedIds };
      }
    } else if (req.user.role === "admin") {
      if (req.query.restaurantId) {
        if (!isValidId(req.query.restaurantId)) {
          return res.status(400).json({ message: "A valid restaurantId is required." });
        }
        filter.restaurant = req.query.restaurantId.toLowerCase();
      }
    } else {
      return res.status(403).json({ message: "You do not have permission to access this resource." });
    }

    const skip = (page - 1) * limit;
    const [orders, total] = await Promise.all([
      Order.find(filter)
        .populate({ path: "restaurant", select: "name cuisine" })
        .populate({ path: "customer", select: "name email" })
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit)
        .lean(),
      Order.countDocuments(filter),
    ]);

    return res.status(200).json({
      orders: orders.map(toSafeOrder),
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit),
      },
    });
  } catch (error) {
    console.error("Orders listing failed:", error.message);
    return res.status(500).json({ message: "Unable to retrieve orders right now." });
  }
};

const getOrderById = async (req, res) => {
  if (!isValidId(req.params.id)) {
    return res.status(400).json({ message: "A valid order ID is required." });
  }

  try {
    const order = await Order.findById(req.params.id.toLowerCase())
      .populate({ path: "restaurant", select: "name cuisine owner" })
      .populate({ path: "customer", select: "name email" })
      .lean();

    if (!order) {
      return res.status(404).json({ message: "Order not found." });
    }

    const isCustomerOwner = toIdString(order.customer) === toIdString(req.user._id);
    const isAuthorizedManager = canManageRestaurant(req.user, order.restaurant);

    if (!isCustomerOwner && !isAuthorizedManager) {
      return res.status(403).json({
        message: "You do not have permission to view this order.",
      });
    }

    return res.status(200).json({ order: toSafeOrder(order) });
  } catch (error) {
    console.error("Order lookup failed:", error.message);
    return res.status(500).json({ message: "Unable to retrieve this order right now." });
  }
};

const updateOrderStatus = async (req, res) => {
  if (!isValidId(req.params.id)) {
    return res.status(400).json({ message: "A valid order ID is required." });
  }

  const nextStatus = req.body && req.body.status;
  if (!ORDER_STATUSES.includes(nextStatus)) {
    return res.status(400).json({
      message: `Status must be one of: ${ORDER_STATUSES.join(", ")}.`,
    });
  }

  try {
    const order = await Order.findById(req.params.id.toLowerCase())
      .populate({ path: "restaurant", select: "name cuisine owner" })
      .populate({ path: "customer", select: "name email" });

    if (!order) {
      return res.status(404).json({ message: "Order not found." });
    }

    if (!canManageRestaurant(req.user, order.restaurant)) {
      return res.status(403).json({
        message: "You do not have permission to update this order status.",
      });
    }

    if (!canTransitionStatus(order.status, nextStatus)) {
      return res.status(400).json({
        message: `Cannot transition order from "${order.status}" to "${nextStatus}".`,
      });
    }

    order.status = nextStatus;
    if (nextStatus === "Delivered") {
      order.deliveredAt = new Date();
      if (order.paymentMethod === "Cash on Delivery") {
        order.paymentStatus = "Paid";
      }
    } else if (nextStatus === "Cancelled") {
      order.cancelledAt = new Date();
      order.cancelledBy = req.user._id;
      if (typeof req.body.reason === "string" && req.body.reason.trim()) {
        order.cancellationReason = req.body.reason.trim().slice(0, 300);
      }
    }

    await order.save();

    return res.status(200).json({
      message: `Order status updated to ${nextStatus}.`,
      order: toSafeOrder(order),
    });
  } catch (error) {
    console.error("Order status update failed:", error.message);
    return res.status(500).json({ message: "Unable to update order status right now." });
  }
};

const cancelOrder = async (req, res) => {
  if (!isValidId(req.params.id)) {
    return res.status(400).json({ message: "A valid order ID is required." });
  }

  try {
    const order = await Order.findById(req.params.id.toLowerCase())
      .populate({ path: "restaurant", select: "name cuisine owner" })
      .populate({ path: "customer", select: "name email" });

    if (!order) {
      return res.status(404).json({ message: "Order not found." });
    }

    const isCustomerOwner = toIdString(order.customer) === toIdString(req.user._id);
    const isAuthorizedManager = canManageRestaurant(req.user, order.restaurant);

    if (!isCustomerOwner && !isAuthorizedManager) {
      return res.status(403).json({
        message: "You do not have permission to cancel this order.",
      });
    }

    if (!canCancelOrder(order, req.user)) {
      return res.status(400).json({
        message: `Orders in "${order.status}" status cannot be cancelled by your account.`,
      });
    }

    order.status = "Cancelled";
    order.cancelledAt = new Date();
    order.cancelledBy = req.user._id;
    if (req.body && typeof req.body.reason === "string" && req.body.reason.trim()) {
      order.cancellationReason = req.body.reason.trim().slice(0, 300);
    }

    await order.save();

    return res.status(200).json({
      message: "Order cancelled successfully.",
      order: toSafeOrder(order),
    });
  } catch (error) {
    console.error("Order cancellation failed:", error.message);
    return res.status(500).json({ message: "Unable to cancel this order right now." });
  }
};

module.exports = {
  createOrder,
  getMyOrders,
  getOrders,
  getOrderById,
  updateOrderStatus,
  cancelOrder,
};
