const assert = require("node:assert/strict");
const http = require("node:http");
const test = require("node:test");
const express = require("express");
const jwt = require("jsonwebtoken");

const {
  canCancelOrder,
  canTransitionStatus,
  evaluatePromotion,
  validateAndComputeOrderItems,
} = require("../utils/orderRules");
const { canManageRestaurant, isOwnerOfRestaurant } = require("../utils/ownership");
const User = require("../models/User");
const Promotion = require("../models/Promotion");
const { normalizePromotionCode } = require("../models/Promotion");
const { validatePromotionInput } = require("../controllers/promotionController");
const orderRoutes = require("../routes/orderRoutes");
const promotionRoutes = require("../routes/promotionRoutes");
const analyticsRoutes = require("../routes/analyticsRoutes");

const ID_REST_1 = "507f1f77bcf86cd799439011";
const ID_REST_2 = "507f1f77bcf86cd799439012";
const ID_ITEM_1 = "507f1f77bcf86cd799439021";
const ID_ITEM_2 = "507f1f77bcf86cd799439022";
const ID_ITEM_UNAVAILABLE = "507f1f77bcf86cd799439023";
const ID_ITEM_OTHER_REST = "507f1f77bcf86cd799439024";
const ID_OWNER_1 = "507f1f77bcf86cd799439031";
const ID_OWNER_2 = "507f1f77bcf86cd799439032";
const ID_CUSTOMER = "507f1f77bcf86cd799439041";
const ID_ADMIN = "507f1f77bcf86cd799439051";

const buildMenuMap = () =>
  new Map([
    [
      ID_ITEM_1,
      { _id: ID_ITEM_1, restaurant: ID_REST_1, name: "Masala Dosa", price: 180, isAvailable: true },
    ],
    [
      ID_ITEM_2,
      { _id: ID_ITEM_2, restaurant: ID_REST_1, name: "Filter Coffee", price: 60.5, isAvailable: true },
    ],
    [
      ID_ITEM_UNAVAILABLE,
      { _id: ID_ITEM_UNAVAILABLE, restaurant: ID_REST_1, name: "Seasonal Special", price: 250, isAvailable: false },
    ],
    [
      ID_ITEM_OTHER_REST,
      { _id: ID_ITEM_OTHER_REST, restaurant: ID_REST_2, name: "Ramen Bowl", price: 320, isAvailable: true },
    ],
  ]);

test("order pricing uses database prices and ignores frontend price tampering", () => {
  const result = validateAndComputeOrderItems(
    [
      { menuItemId: ID_ITEM_1, quantity: 2, unitPrice: 1, subtotal: 2, price: 1 },
      { menuItemId: ID_ITEM_2, quantity: 1, unitPrice: 0 },
    ],
    buildMenuMap(),
    ID_REST_1
  );

  assert.equal(result.error, undefined);
  assert.equal(result.orderItems.length, 2);
  assert.equal(result.orderItems[0].unitPrice, 180);
  assert.equal(result.orderItems[0].subtotal, 360);
  assert.equal(result.orderItems[1].unitPrice, 60.5);
  assert.equal(result.subtotalAmount, 420.5);
});

test("order validation rejects missing, cross-restaurant, unavailable, and invalid quantity items", () => {
  const menuMap = buildMenuMap();

  assert.ok(validateAndComputeOrderItems([], menuMap, ID_REST_1).error);
  assert.equal(
    validateAndComputeOrderItems([{ menuItemId: "507f1f77bcf86cd799439099", quantity: 1 }], menuMap, ID_REST_1).status,
    404
  );
  assert.match(
    validateAndComputeOrderItems([{ menuItemId: ID_ITEM_OTHER_REST, quantity: 1 }], menuMap, ID_REST_1).error,
    /does not belong/
  );
  assert.match(
    validateAndComputeOrderItems([{ menuItemId: ID_ITEM_UNAVAILABLE, quantity: 1 }], menuMap, ID_REST_1).error,
    /unavailable/
  );
  assert.ok(validateAndComputeOrderItems([{ menuItemId: ID_ITEM_1, quantity: 0 }], menuMap, ID_REST_1).error);
  assert.ok(validateAndComputeOrderItems([{ menuItemId: ID_ITEM_1, quantity: -2 }], menuMap, ID_REST_1).error);
  assert.ok(validateAndComputeOrderItems([{ menuItemId: ID_ITEM_1, quantity: 1.5 }], menuMap, ID_REST_1).error);
  // Aggregating duplicate line items exceeding 99 must be rejected
  assert.match(
    validateAndComputeOrderItems(
      [
        { menuItemId: ID_ITEM_1, quantity: 60 },
        { menuItemId: ID_ITEM_1, quantity: 40 },
      ],
      menuMap,
      ID_REST_1
    ).error,
    /exceed 99/
  );
});

test("order status transitions and cancellation rules enforce business logic", () => {
  assert.equal(canTransitionStatus("Pending", "Confirmed"), true);
  assert.equal(canTransitionStatus("Pending", "Delivered"), false);
  assert.equal(canTransitionStatus("Confirmed", "Preparing"), true);
  assert.equal(canTransitionStatus("Preparing", "Out for delivery"), true);
  assert.equal(canTransitionStatus("Out for delivery", "Delivered"), true);
  assert.equal(canTransitionStatus("Delivered", "Cancelled"), false);
  assert.equal(canTransitionStatus("Cancelled", "Confirmed"), false);

  assert.equal(canCancelOrder({ status: "Pending" }, { role: "customer" }), true);
  assert.equal(canCancelOrder({ status: "Confirmed" }, { role: "customer" }), true);
  assert.equal(canCancelOrder({ status: "Preparing" }, { role: "customer" }), false);
  assert.equal(canCancelOrder({ status: "Preparing" }, { role: "restaurant_owner" }), true);
  assert.equal(canCancelOrder({ status: "Delivered" }, { role: "admin" }), false);
});

test("promotion evaluation handles percentage caps, fixed discounts, expiry, inactivity, minimum order, and restaurant scope", () => {
  const now = new Date("2026-12-27T12:00:00Z");
  const validPercent = {
    _id: "507f1f77bcf86cd799439061",
    title: "Save 20%",
    code: "SAVE20",
    discountType: "percentage",
    discountValue: 20,
    minOrderAmount: 300,
    maxDiscount: 100,
    startDate: "2026-12-01T00:00:00Z",
    expiryDate: "2027-01-31T00:00:00Z",
    isActive: true,
    restaurant: ID_REST_1,
  };

  const applied = evaluatePromotion(validPercent, { subtotalAmount: 1000, restaurantId: ID_REST_1, now });
  assert.equal(applied.error, undefined);
  assert.equal(applied.discountAmount, 100);
  assert.equal(applied.totalAmount, 900);

  assert.match(
    evaluatePromotion(validPercent, { subtotalAmount: 200, restaurantId: ID_REST_1, now }).error,
    /Minimum order/
  );
  assert.match(
    evaluatePromotion(validPercent, { subtotalAmount: 500, restaurantId: ID_REST_2, now }).error,
    /not valid for the selected restaurant/
  );
  assert.match(
    evaluatePromotion({ ...validPercent, isActive: false }, { subtotalAmount: 500, restaurantId: ID_REST_1, now }).error,
    /not currently active/
  );
  assert.match(
    evaluatePromotion({ ...validPercent, expiryDate: "2026-12-20T00:00:00Z" }, { subtotalAmount: 500, restaurantId: ID_REST_1, now }).error,
    /expired/
  );
  assert.match(
    evaluatePromotion({ ...validPercent, startDate: "2027-01-01T00:00:00Z" }, { subtotalAmount: 500, restaurantId: ID_REST_1, now }).error,
    /not started/
  );

  const fixedPromo = {
    ...validPercent,
    discountType: "fixed",
    discountValue: 500,
    maxDiscount: null,
    restaurant: null,
  };
  const capped = evaluatePromotion(fixedPromo, { subtotalAmount: 350, restaurantId: ID_REST_2, now });
  assert.equal(capped.discountAmount, 350);
  assert.equal(capped.totalAmount, 0);

  // Defense-in-depth checks for invalid discount values
  assert.match(
    evaluatePromotion({ ...validPercent, discountValue: 150 }, { subtotalAmount: 500, restaurantId: ID_REST_1, now }).error,
    /invalid percentage/
  );
  assert.match(
    evaluatePromotion({ ...fixedPromo, discountValue: -10 }, { subtotalAmount: 500, restaurantId: ID_REST_2, now }).error,
    /invalid fixed/
  );
});

test("ownership helpers prevent cross-owner access while allowing admin", () => {
  const rest1 = { _id: ID_REST_1, owner: ID_OWNER_1 };
  const owner1 = { _id: ID_OWNER_1, role: "restaurant_owner" };
  const owner2 = { _id: ID_OWNER_2, role: "restaurant_owner" };
  const customer = { _id: ID_CUSTOMER, role: "customer" };
  const admin = { _id: ID_ADMIN, role: "admin" };

  assert.equal(isOwnerOfRestaurant(owner1, rest1), true);
  assert.equal(isOwnerOfRestaurant(owner2, rest1), false);
  assert.equal(canManageRestaurant(owner1, rest1), true);
  assert.equal(canManageRestaurant(owner2, rest1), false);
  assert.equal(canManageRestaurant(customer, rest1), false);
  assert.equal(canManageRestaurant(admin, rest1), true);
});

const requestJson = (port, method, reqPath, token) =>
  new Promise((resolve, reject) => {
    const req = http.request(
      {
        hostname: "127.0.0.1",
        port,
        path: reqPath,
        method,
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      },
      (res) => {
        res.resume();
        res.on("end", () => resolve(res.statusCode));
      }
    );
    req.on("error", reject);
    req.end();
  });

test("orders, promotions, and analytics routes enforce role-based authorization", async () => {
  const previousSecret = process.env.JWT_SECRET;
  const previousFindById = User.findById;
  const secret = "test-secret-for-phase2-authorization-checks-123456";
  process.env.JWT_SECRET = secret;

  const users = new Map([
    [ID_CUSTOMER, { _id: ID_CUSTOMER, role: "customer" }],
    [ID_OWNER_1, { _id: ID_OWNER_1, role: "restaurant_owner" }],
    [ID_ADMIN, { _id: ID_ADMIN, role: "admin" }],
  ]);

  User.findById = (id) => ({
    select: async () => users.get(id) || null,
  });

  const app = express();
  app.use(express.json());
  app.use("/api/orders", orderRoutes);
  app.use("/api/promotions", promotionRoutes);
  app.use("/api/analytics", analyticsRoutes);

  const server = await new Promise((resolve) => {
    const s = app.listen(0, "127.0.0.1", () => resolve(s));
  });
  const { port } = server.address();

  const customerToken = jwt.sign({ userId: ID_CUSTOMER, role: "customer" }, secret, { algorithm: "HS256" });
  const ownerToken = jwt.sign({ userId: ID_OWNER_1, role: "restaurant_owner" }, secret, { algorithm: "HS256" });

  try {
    // Unauthenticated requests are rejected with 401
    assert.equal(await requestJson(port, "GET", "/api/orders/my-orders"), 401);
    assert.equal(await requestJson(port, "GET", "/api/orders"), 401);
    assert.equal(await requestJson(port, "POST", "/api/promotions"), 401);
    assert.equal(await requestJson(port, "GET", "/api/analytics/admin"), 401);
    assert.equal(await requestJson(port, "GET", "/api/analytics/owner"), 401);

    // Customers cannot access admin or owner endpoints
    assert.equal(await requestJson(port, "GET", "/api/orders", customerToken), 403);
    assert.equal(await requestJson(port, "PUT", `/api/orders/${ID_REST_1}/status`, customerToken), 403);
    assert.equal(await requestJson(port, "POST", "/api/promotions", customerToken), 403);
    assert.equal(await requestJson(port, "DELETE", `/api/promotions/${ID_REST_1}`, customerToken), 403);
    assert.equal(await requestJson(port, "GET", "/api/analytics/admin", customerToken), 403);
    assert.equal(await requestJson(port, "GET", "/api/analytics/owner", customerToken), 403);

    // Restaurant owners cannot access admin-only endpoints
    assert.equal(await requestJson(port, "POST", "/api/promotions", ownerToken), 403);
    assert.equal(await requestJson(port, "GET", "/api/analytics/admin", ownerToken), 403);
  } finally {
    process.env.JWT_SECRET = previousSecret;
    User.findById = previousFindById;
    await new Promise((resolve) => server.close(resolve));
  }
});

test("Promotion unique partial index is MongoDB-compatible and normalizes codes consistently", () => {
  const indexes = Promotion.schema.indexes();
  const codeIndexes = indexes.filter(([keys]) => keys.code === 1);
  assert.equal(codeIndexes.length, 1, "expected exactly one index on Promotion.code");

  const [, options] = codeIndexes[0];
  assert.equal(options.unique, true);
  assert.deepEqual(options.partialFilterExpression, { code: { $type: "string" } });
  const serialized = JSON.stringify(options.partialFilterExpression);
  assert.doesNotMatch(serialized, /\$ne|\$not/);

  const basePromo = {
    title: "Test Offer",
    discountType: "percentage",
    discountValue: 10,
    startDate: "2026-12-01T00:00:00Z",
    expiryDate: "2027-01-31T00:00:00Z",
  };

  // Two different coded promotions produce distinct uppercase string keys.
  const coded1 = validatePromotionInput({ ...basePromo, code: " save10 " }, true);
  const coded2 = validatePromotionInput({ ...basePromo, code: "save20" }, true);
  assert.equal(coded1.error, undefined);
  assert.equal(coded2.error, undefined);
  assert.equal(coded1.fields.code, "SAVE10");
  assert.equal(coded2.fields.code, "SAVE20");
  assert.notEqual(coded1.fields.code, coded2.fields.code);

  // Duplicate promotion codes differing only in case/whitespace normalize to the same key.
  const dup = validatePromotionInput({ ...basePromo, code: "  SaVe10  " }, true);
  assert.equal(dup.fields.code, coded1.fields.code);

  // Multiple promotions without codes store null (excluded from $type: "string" partial index).
  const noCode1 = new Promotion({ ...basePromo, createdBy: ID_ADMIN });
  const noCode2 = new Promotion({ ...basePromo, code: null, createdBy: ID_ADMIN });
  assert.equal(noCode1.code, null);
  assert.equal(noCode2.code, null);

  // Empty and whitespace-only codes normalize to null in both controller and schema.
  const emptyInput = validatePromotionInput({ ...basePromo, code: "" }, true);
  const spaceInput = validatePromotionInput({ ...basePromo, code: "   \t  " }, true);
  assert.equal(emptyInput.error, undefined);
  assert.equal(spaceInput.error, undefined);
  assert.equal(emptyInput.fields.code, null);
  assert.equal(spaceInput.fields.code, null);
  assert.equal(normalizePromotionCode(""), null);
  assert.equal(normalizePromotionCode("   \t  "), null);
  assert.equal(new Promotion({ ...basePromo, code: "", createdBy: ID_ADMIN }).code, null);
  assert.equal(new Promotion({ ...basePromo, code: "   ", createdBy: ID_ADMIN }).code, null);
});
