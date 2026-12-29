const Order = require("../models/Order");
const Restaurant = require("../models/Restaurant");
const { roundMoney } = require("../utils/orderRules");
const { getOwnedRestaurantIds } = require("../utils/ownership");

const OBJECT_ID_PATTERN = /^[a-f\d]{24}$/i;
const isValidId = (id) => typeof id === "string" && OBJECT_ID_PATTERN.test(id);

const computeSummaryFromMatch = async (matchStage) => {
  const [summaryRows, revenueByDate, topItems, restaurantPerformance] = await Promise.all([
    Order.aggregate([
      { $match: matchStage },
      {
        $group: {
          _id: null,
          totalOrders: { $sum: 1 },
          totalRevenue: {
            $sum: {
              $cond: [{ $eq: ["$status", "Delivered"] }, "$totalAmount", 0],
            },
          },
          pendingOrders: {
            $sum: { $cond: [{ $eq: ["$status", "Pending"] }, 1, 0] },
          },
          confirmedOrders: {
            $sum: { $cond: [{ $eq: ["$status", "Confirmed"] }, 1, 0] },
          },
          preparingOrders: {
            $sum: { $cond: [{ $eq: ["$status", "Preparing"] }, 1, 0] },
          },
          outForDeliveryOrders: {
            $sum: { $cond: [{ $eq: ["$status", "Out for delivery"] }, 1, 0] },
          },
          deliveredOrders: {
            $sum: { $cond: [{ $eq: ["$status", "Delivered"] }, 1, 0] },
          },
          cancelledOrders: {
            $sum: { $cond: [{ $eq: ["$status", "Cancelled"] }, 1, 0] },
          },
        },
      },
    ]),
    Order.aggregate([
      { $match: { ...matchStage, status: "Delivered" } },
      {
        $group: {
          _id: { $dateToString: { format: "%Y-%m-%d", date: "$createdAt" } },
          revenue: { $sum: "$totalAmount" },
          orders: { $sum: 1 },
        },
      },
      { $sort: { _id: 1 } },
      { $limit: 30 },
      {
        $project: {
          _id: 0,
          date: "$_id",
          revenue: { $round: ["$revenue", 2] },
          orders: 1,
        },
      },
    ]),
    Order.aggregate([
      { $match: { ...matchStage, status: { $ne: "Cancelled" } } },
      { $unwind: "$items" },
      {
        $group: {
          _id: "$items.name",
          quantitySold: { $sum: "$items.quantity" },
          revenue: { $sum: "$items.subtotal" },
        },
      },
      { $sort: { quantitySold: -1, revenue: -1 } },
      { $limit: 8 },
      {
        $project: {
          _id: 0,
          name: "$_id",
          quantitySold: 1,
          revenue: { $round: ["$revenue", 2] },
        },
      },
    ]),
    Order.aggregate([
      { $match: matchStage },
      {
        $group: {
          _id: "$restaurant",
          totalOrders: { $sum: 1 },
          deliveredOrders: {
            $sum: { $cond: [{ $eq: ["$status", "Delivered"] }, 1, 0] },
          },
          cancelledOrders: {
            $sum: { $cond: [{ $eq: ["$status", "Cancelled"] }, 1, 0] },
          },
          revenue: {
            $sum: { $cond: [{ $eq: ["$status", "Delivered"] }, "$totalAmount", 0] },
          },
        },
      },
      {
        $lookup: {
          from: "restaurants",
          localField: "_id",
          foreignField: "_id",
          as: "restaurant",
        },
      },
      { $unwind: { path: "$restaurant", preserveNullAndEmptyArrays: true } },
      { $sort: { revenue: -1, totalOrders: -1 } },
      { $limit: 10 },
      {
        $project: {
          _id: 0,
          restaurantId: "$_id",
          name: { $ifNull: ["$restaurant.name", "Unknown Restaurant"] },
          cuisine: { $ifNull: ["$restaurant.cuisine", ""] },
          totalOrders: 1,
          deliveredOrders: 1,
          cancelledOrders: 1,
          revenue: { $round: ["$revenue", 2] },
        },
      },
    ]),
  ]);

  const raw = summaryRows[0] || {
    totalOrders: 0,
    totalRevenue: 0,
    pendingOrders: 0,
    confirmedOrders: 0,
    preparingOrders: 0,
    outForDeliveryOrders: 0,
    deliveredOrders: 0,
    cancelledOrders: 0,
  };

  return {
    currency: "INR",
    summary: {
      totalOrders: raw.totalOrders,
      totalRevenue: roundMoney(raw.totalRevenue),
      pendingOrders: raw.pendingOrders,
      confirmedOrders: raw.confirmedOrders,
      preparingOrders: raw.preparingOrders,
      outForDeliveryOrders: raw.outForDeliveryOrders,
      deliveredOrders: raw.deliveredOrders,
      cancelledOrders: raw.cancelledOrders,
    },
    ordersByStatus: [
      { status: "Pending", count: raw.pendingOrders },
      { status: "Confirmed", count: raw.confirmedOrders },
      { status: "Preparing", count: raw.preparingOrders },
      { status: "Out for delivery", count: raw.outForDeliveryOrders },
      { status: "Delivered", count: raw.deliveredOrders },
      { status: "Cancelled", count: raw.cancelledOrders },
    ],
    revenueByDate,
    topItems,
    restaurantPerformance,
  };
};

const getAdminAnalytics = async (_req, res) => {
  try {
    const analytics = await computeSummaryFromMatch({});
    return res.status(200).json(analytics);
  } catch (error) {
    console.error("Admin analytics failed:", error.message);
    return res.status(500).json({ message: "Unable to load sales analytics right now." });
  }
};

const getOwnerAnalytics = async (req, res) => {
  try {
    const ownedIds = await getOwnedRestaurantIds(req.user._id, Restaurant);
    if (ownedIds.length === 0) {
      return res.status(200).json({
        currency: "INR",
        summary: {
          totalOrders: 0,
          totalRevenue: 0,
          pendingOrders: 0,
          confirmedOrders: 0,
          preparingOrders: 0,
          outForDeliveryOrders: 0,
          deliveredOrders: 0,
          cancelledOrders: 0,
        },
        ordersByStatus: [],
        revenueByDate: [],
        monthlySales: [],
        topItems: [],
        restaurantPerformance: [],
      });
    }

    let matchIds = ownedIds;
    if (req.query.restaurantId) {
      if (!isValidId(req.query.restaurantId)) {
        return res.status(400).json({ message: "A valid restaurantId is required." });
      }
      const targetId = req.query.restaurantId.toLowerCase();
      const matched = ownedIds.find((id) => id.toString().toLowerCase() === targetId);
      if (!matched) {
        return res.status(403).json({
          message: "You do not have permission to view analytics for this restaurant.",
        });
      }
      matchIds = [matched];
    }

    const matchStage = { restaurant: { $in: matchIds } };
    const [base, monthlySales] = await Promise.all([
      computeSummaryFromMatch(matchStage),
      Order.aggregate([
        { $match: { ...matchStage, status: "Delivered" } },
        {
          $group: {
            _id: { $dateToString: { format: "%Y-%m", date: "$createdAt" } },
            revenue: { $sum: "$totalAmount" },
            orders: { $sum: 1 },
          },
        },
        { $sort: { _id: 1 } },
        { $limit: 12 },
        {
          $project: {
            _id: 0,
            month: "$_id",
            revenue: { $round: ["$revenue", 2] },
            orders: 1,
          },
        },
      ]),
    ]);

    return res.status(200).json({ ...base, monthlySales });
  } catch (error) {
    console.error("Owner analytics failed:", error.message);
    return res.status(500).json({ message: "Unable to load restaurant analytics right now." });
  }
};

module.exports = { getAdminAnalytics, getOwnerAnalytics };
