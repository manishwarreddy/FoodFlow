const mongoose = require("mongoose");
const Restaurant = require("../models/Restaurant");
const MenuItem = require("../models/MenuItem");
const User = require("../models/User");
const { canManageRestaurant } = require("../utils/ownership");
const {
  cleanUploadedImage,
  cleanupNewUploadedImage,
  validateUploadedImage,
} = require("../utils/uploadedImages");

const OBJECT_ID_PATTERN = /^[a-f\d]{24}$/i;
const SAFE_RESTAURANT_FIELDS =
  "_id name description address phone email cuisine image isActive owner createdAt updatedAt";
const DEFAULT_PAGE = 1;
const DEFAULT_LIMIT = 10;
const MAX_LIMIT = 100;
const ALLOWED_FIELDS = [
  "name",
  "description",
  "address",
  "phone",
  "email",
  "cuisine",
  "image",
  "isActive",
  "owner",
];
const STRING_FIELDS = [
  "name",
  "description",
  "address",
  "phone",
  "email",
  "cuisine",
  "image",
];
const REQUIRED_FIELDS = ["name", "address", "phone", "cuisine"];

const parsePositiveInteger = (value, defaultValue) => {
  if (value === undefined) {
    return defaultValue;
  }

  if (typeof value !== "string" || !/^[1-9]\d*$/.test(value)) {
    return null;
  }

  const parsedValue = Number(value);
  return Number.isSafeInteger(parsedValue) ? parsedValue : null;
};

const isValidRestaurantId = (id) =>
  typeof id === "string" && OBJECT_ID_PATTERN.test(id);

const validateRestaurantImageId = (req, res, next) => {
  if (!isValidRestaurantId(req.params.id)) {
    return res.status(400).json({ message: "A valid restaurant ID is required." });
  }

  return next();
};

const toSafeRestaurant = (restaurant) => ({
  id: restaurant._id.toString(),
  name: restaurant.name,
  description: restaurant.description,
  address: restaurant.address,
  phone: restaurant.phone,
  email: restaurant.email,
  cuisine: restaurant.cuisine,
  image: restaurant.image,
  isActive: restaurant.isActive,
  ownerId: restaurant.owner ? restaurant.owner.toString() : null,
  createdAt: restaurant.createdAt,
  updatedAt: restaurant.updatedAt,
});

const validateRestaurantInput = (body, isCreate) => {
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return { error: "Provide restaurant details as an object." };
  }

  const keys = Object.keys(body);
  if (keys.some((field) => !ALLOWED_FIELDS.includes(field))) {
    return { error: "One or more restaurant fields cannot be changed." };
  }

  if (keys.length === 0) {
    return { error: "Provide at least one restaurant field." };
  }

  const fields = {};
  for (const field of keys) {
    const value = body[field];

    if (STRING_FIELDS.includes(field)) {
      if (typeof value !== "string") {
        return { error: `${field} must be a string.` };
      }

      fields[field] = field === "email" ? value.trim().toLowerCase() : value.trim();
      if (REQUIRED_FIELDS.includes(field) && !fields[field]) {
        return { error: `${field} is required and cannot be empty.` };
      }
    } else if (field === "owner") {
      if (value === null || value === "") {
        fields.owner = null;
      } else if (typeof value !== "string" || !isValidRestaurantId(value)) {
        return { error: "owner must be a valid user ID or null." };
      } else {
        fields.owner = value.toLowerCase();
      }
    } else {
      if (typeof value !== "boolean") {
        return { error: "isActive must be a boolean." };
      }
      fields[field] = value;
    }
  }

  if (isCreate) {
    const missingField = REQUIRED_FIELDS.find(
      (field) => typeof fields[field] !== "string" || !fields[field]
    );
    if (missingField) {
      return { error: `${missingField} is required.` };
    }
  }

  return { fields };
};

const isValidationError = (error) =>
  error && (error.name === "ValidationError" || error.name === "CastError");

const createRestaurant = async (req, res) => {
  if (!req.user || !req.user._id) {
    return res.status(401).json({ message: "Authentication is required." });
  }

  const { fields, error } = validateRestaurantInput(req.body, true);
  if (error) {
    return res.status(400).json({ message: error });
  }

  try {
    if (fields.owner) {
      const ownerUser = await User.findById(fields.owner).select("_id role").lean();
      if (!ownerUser || ownerUser.role !== "restaurant_owner") {
        return res.status(400).json({
          message: "Assigned owner must be an existing restaurant_owner account.",
        });
      }
    }

    const restaurant = await Restaurant.create({
      ...fields,
      createdBy: req.user._id,
    });

    return res.status(201).json({
      message: "Restaurant created successfully.",
      restaurant: toSafeRestaurant(restaurant),
    });
  } catch (createError) {
    if (isValidationError(createError)) {
      return res.status(400).json({ message: "The restaurant details are invalid." });
    }

    console.error("Restaurant creation failed.");
    return res
      .status(500)
      .json({ message: "Unable to create the restaurant right now." });
  }
};

const getRestaurants = async (req, res) => {
  const query = req.query || {};
  const page = parsePositiveInteger(query.page, DEFAULT_PAGE);
  const limit = parsePositiveInteger(query.limit, DEFAULT_LIMIT);

  if (
    !page ||
    !limit ||
    limit > MAX_LIMIT ||
    !Number.isSafeInteger((page - 1) * limit)
  ) {
    return res.status(400).json({
      message: `Page and limit must be positive integers; limit cannot exceed ${MAX_LIMIT}.`,
    });
  }

  const isAdmin = req.user && req.user.role === "admin";
  const isOwnerQuery =
    req.user && req.user.role === "restaurant_owner" && query.mine === "true";
  const includeInactive = isAdmin && query.includeInactive === "true";
  const filter = isOwnerQuery
    ? { owner: req.user._id }
    : includeInactive
      ? {}
      : { isActive: true };
  const skip = (page - 1) * limit;

  try {
    const [restaurants, total] = await Promise.all([
      Restaurant.find(filter)
        .select(SAFE_RESTAURANT_FIELDS)
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit)
        .lean(),
      Restaurant.countDocuments(filter),
    ]);

    return res.status(200).json({
      restaurants: restaurants.map(toSafeRestaurant),
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit),
      },
    });
  } catch (error) {
    console.error("Restaurant list retrieval failed.");
    return res
      .status(500)
      .json({ message: "Unable to retrieve restaurants right now." });
  }
};

const getRestaurantById = async (req, res) => {
  if (!isValidRestaurantId(req.params.id)) {
    return res.status(400).json({ message: "A valid restaurant ID is required." });
  }

  const restaurantId = req.params.id.toLowerCase();
  const isAdmin = req.user && req.user.role === "admin";
  const isOwner = req.user && req.user.role === "restaurant_owner";
  const filter = isAdmin
    ? { _id: restaurantId }
    : isOwner
      ? { _id: restaurantId, $or: [{ isActive: true }, { owner: req.user._id }] }
      : { _id: restaurantId, isActive: true };

  try {
    const restaurant = await Restaurant.findOne(filter)
      .select(SAFE_RESTAURANT_FIELDS)
      .lean();

    if (!restaurant) {
      return res.status(404).json({ message: "Restaurant not found." });
    }

    return res.status(200).json({ restaurant: toSafeRestaurant(restaurant) });
  } catch (error) {
    console.error("Restaurant lookup failed.");
    return res
      .status(500)
      .json({ message: "Unable to retrieve this restaurant right now." });
  }
};

const updateRestaurant = async (req, res) => {
  if (!isValidRestaurantId(req.params.id)) {
    return res.status(400).json({ message: "A valid restaurant ID is required." });
  }

  const { fields, error } = validateRestaurantInput(req.body, false);
  if (error) {
    return res.status(400).json({ message: error });
  }

  if (
    req.user.role !== "admin" &&
    Object.prototype.hasOwnProperty.call(fields, "owner")
  ) {
    return res.status(403).json({
      message: "Only administrators can change restaurant ownership.",
    });
  }

  const hasImageUpdate = Object.prototype.hasOwnProperty.call(fields, "image");

  try {
    const currentRestaurant = await Restaurant.findById(
      req.params.id.toLowerCase()
    )
      .select("_id image owner")
      .lean();

    if (!currentRestaurant) {
      return res.status(404).json({ message: "Restaurant not found." });
    }

    if (!canManageRestaurant(req.user, currentRestaurant)) {
      return res.status(403).json({
        message: "You do not have permission to update this restaurant.",
      });
    }

    if (fields.owner) {
      const ownerUser = await User.findById(fields.owner).select("_id role").lean();
      if (!ownerUser || ownerUser.role !== "restaurant_owner") {
        return res.status(400).json({
          message: "Assigned owner must be an existing restaurant_owner account.",
        });
      }
    }

    const previousImage = currentRestaurant.image;

    const restaurant = await Restaurant.findByIdAndUpdate(
      req.params.id.toLowerCase(),
      fields,
      { new: true, runValidators: true }
    )
      .select(SAFE_RESTAURANT_FIELDS)
      .lean();

    if (!restaurant) {
      return res.status(404).json({ message: "Restaurant not found." });
    }

    if (hasImageUpdate && previousImage !== restaurant.image) {
      await cleanUploadedImage(previousImage, {
        restaurantModel: Restaurant,
        menuItemModel: MenuItem,
        excludeRestaurantIds: [restaurant._id],
      });
    }

    return res.status(200).json({
      message: "Restaurant updated successfully.",
      restaurant: toSafeRestaurant(restaurant),
    });
  } catch (updateError) {
    if (isValidationError(updateError)) {
      return res.status(400).json({ message: "The restaurant details are invalid." });
    }

    console.error("Restaurant update failed.");
    return res
      .status(500)
      .json({ message: "Unable to update this restaurant right now." });
  }
};

const uploadRestaurantImage = async (req, res) => {
  if (!req.file) {
    return res.status(400).json({ message: "An image file is required." });
  }

  let imagePersisted = false;
  try {
    if (!(await validateUploadedImage(req.file.path))) {
      await cleanupNewUploadedImage(`/uploads/${req.file.filename}`);
      return res.status(400).json({
        message: "Uploaded file contents are not a valid supported image.",
      });
    }

    const currentRestaurant = await Restaurant.findById(req.params.id.toLowerCase())
      .select("_id image owner")
      .lean();

    if (!currentRestaurant) {
      await cleanupNewUploadedImage(`/uploads/${req.file.filename}`);
      return res.status(404).json({ message: "Restaurant not found." });
    }

    if (!canManageRestaurant(req.user, currentRestaurant)) {
      await cleanupNewUploadedImage(`/uploads/${req.file.filename}`);
      return res.status(403).json({
        message: "You do not have permission to update this restaurant image.",
      });
    }

    const newImagePath = `/uploads/${req.file.filename}`;
    const restaurant = await Restaurant.findByIdAndUpdate(
      req.params.id.toLowerCase(),
      { image: newImagePath },
      { new: true, runValidators: true }
    )
      .select(SAFE_RESTAURANT_FIELDS)
      .lean();

    if (!restaurant) {
      await cleanupNewUploadedImage(`/uploads/${req.file.filename}`);
      return res.status(404).json({ message: "Restaurant not found." });
    }
    imagePersisted = true;

    if (currentRestaurant.image !== newImagePath) {
      await cleanUploadedImage(currentRestaurant.image, {
        restaurantModel: Restaurant,
        menuItemModel: MenuItem,
        excludeRestaurantIds: [restaurant._id],
      });
    }

    return res.status(200).json({
      message: "Restaurant image uploaded successfully.",
      restaurant: toSafeRestaurant(restaurant),
    });
  } catch (error) {
    if (!imagePersisted) {
      await cleanupNewUploadedImage(`/uploads/${req.file.filename}`);
    }
    console.error("Restaurant image upload failed.");
    return res
      .status(500)
      .json({ message: "Unable to upload the restaurant image right now." });
  }
};

const deleteRestaurant = async (req, res) => {
  if (!isValidRestaurantId(req.params.id)) {
    return res.status(400).json({ message: "A valid restaurant ID is required." });
  }

  const restaurantId = req.params.id.toLowerCase();
  let imagesToDelete = [];
  let menuItemIdsToDelete = [];
  let session;
  let restaurantNotFound = false;
  let transactionSucceeded = false;

  try {
    session = await mongoose.startSession();
    await session.withTransaction(async () => {
      const restaurant = await Restaurant.findById(restaurantId)
        .select("_id image")
        .session(session)
        .lean();

      if (!restaurant) {
        restaurantNotFound = true;
        return;
      }

      const menuItems = await MenuItem.find({ restaurant: restaurant._id })
        .select("_id image")
        .session(session)
        .lean();
      menuItemIdsToDelete = menuItems.map((menuItem) => menuItem._id);
      imagesToDelete = [
        restaurant.image,
        ...menuItems.map((menuItem) => menuItem.image),
      ];

      await MenuItem.deleteMany({ restaurant: restaurant._id }).session(session);
      const deletion = await Restaurant.deleteOne({ _id: restaurant._id }).session(
        session
      );

      if (deletion.deletedCount !== 1) {
        throw new Error("Restaurant deletion did not remove exactly one document.");
      }
    });
    transactionSucceeded = true;
  } catch (error) {
    console.error("Restaurant deletion failed.");
  }

  if (session) {
    try {
      await session.endSession();
    } catch (error) {
      console.error("Restaurant deletion session cleanup failed.");
    }
  }

  if (!transactionSucceeded) {
    return res
      .status(500)
      .json({ message: "Unable to delete this restaurant right now." });
  }

  if (restaurantNotFound) {
    return res.status(404).json({ message: "Restaurant not found." });
  }

  for (const imagePath of imagesToDelete) {
    await cleanUploadedImage(imagePath, {
      restaurantModel: Restaurant,
      menuItemModel: MenuItem,
      excludeRestaurantIds: [restaurantId],
      excludeMenuItemIds: menuItemIdsToDelete,
    });
  }

  return res.status(200).json({ message: "Restaurant deleted successfully." });
};

const authorizeRestaurantImageManage = async (req, res, next) => {
  try {
    const restaurant = await Restaurant.findById(req.params.id.toLowerCase())
      .select("_id owner")
      .lean();
    if (!restaurant) {
      return res.status(404).json({ message: "Restaurant not found." });
    }
    if (!canManageRestaurant(req.user, restaurant)) {
      return res.status(403).json({
        message: "You do not have permission to update this restaurant image.",
      });
    }
    return next();
  } catch {
    return res
      .status(500)
      .json({ message: "Unable to verify restaurant permissions right now." });
  }
};

module.exports = {
  createRestaurant,
  getRestaurants,
  getRestaurantById,
  updateRestaurant,
  validateRestaurantImageId,
  authorizeRestaurantImageManage,
  uploadRestaurantImage,
  deleteRestaurant,
};
