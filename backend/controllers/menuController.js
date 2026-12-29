const Restaurant = require("../models/Restaurant");
const MenuItem = require("../models/MenuItem");
const { canManageRestaurant } = require("../utils/ownership");
const {
  cleanUploadedImage,
  cleanupNewUploadedImage,
  validateUploadedImage,
} = require("../utils/uploadedImages");

const OBJECT_ID_PATTERN = /^[a-f\d]{24}$/i;
const SAFE_MENU_ITEM_FIELDS =
  "_id restaurant name description price category image isAvailable createdAt updatedAt";
const DEFAULT_PAGE = 1;
const DEFAULT_LIMIT = 10;
const MAX_LIMIT = 100;
const ALLOWED_FIELDS = [
  "name",
  "description",
  "price",
  "category",
  "image",
  "isAvailable",
];
const STRING_FIELDS = ["name", "description", "category", "image"];
const REQUIRED_FIELDS = ["name", "price", "category"];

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

const isValidObjectId = (id) =>
  typeof id === "string" && OBJECT_ID_PATTERN.test(id);

const validateMenuItemImageId = (req, res, next) => {
  if (!isValidObjectId(req.params.id)) {
    return res.status(400).json({ message: "A valid menu item ID is required." });
  }

  return next();
};

const toSafeMenuItem = (item) => ({
  id: item._id.toString(),
  restaurantId: item.restaurant.toString(),
  name: item.name,
  description: item.description,
  price: item.price,
  category: item.category,
  image: item.image,
  isAvailable: item.isAvailable,
  createdAt: item.createdAt,
  updatedAt: item.updatedAt,
});

const validateMenuItemInput = (body, isCreate) => {
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return { error: "Provide menu item details as an object." };
  }

  const keys = Object.keys(body);
  if (keys.some((field) => !ALLOWED_FIELDS.includes(field))) {
    return { error: "One or more menu item fields cannot be changed." };
  }

  if (keys.length === 0) {
    return { error: "Provide at least one menu item field." };
  }

  const fields = {};
  for (const field of keys) {
    const value = body[field];

    if (STRING_FIELDS.includes(field)) {
      if (typeof value !== "string") {
        return { error: `${field} must be a string.` };
      }

      fields[field] = value.trim();
      if (REQUIRED_FIELDS.includes(field) && !fields[field]) {
        return { error: `${field} is required and cannot be empty.` };
      }
    } else if (field === "price") {
      if (typeof value !== "number" || !Number.isFinite(value) || value <= 0) {
        return { error: "Price must be a finite number greater than zero." };
      }
      fields.price = value;
    } else {
      if (typeof value !== "boolean") {
        return { error: "isAvailable must be a boolean." };
      }
      fields.isAvailable = value;
    }
  }

  if (isCreate) {
    const missingField = REQUIRED_FIELDS.find(
      (field) =>
        !Object.prototype.hasOwnProperty.call(fields, field) ||
        (typeof fields[field] === "string" && !fields[field])
    );
    if (missingField) {
      return { error: `${missingField} is required.` };
    }
  }

  return { fields };
};

const isValidationError = (error) =>
  error && (error.name === "ValidationError" || error.name === "CastError");

const createMenuItem = async (req, res) => {
  const body = req.body;
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return res.status(400).json({ message: "Provide menu item details as an object." });
  }

  const { restaurantId } = body;
  if (!isValidObjectId(restaurantId)) {
    return res.status(400).json({ message: "A valid restaurant ID is required." });
  }

  const itemInput = {};
  for (const [field, value] of Object.entries(body)) {
    if (field !== "restaurantId") {
      itemInput[field] = value;
    }
  }

  const { fields, error } = validateMenuItemInput(itemInput, true);
  if (error) {
    return res.status(400).json({ message: error });
  }

  try {
    const isAdmin = req.user && req.user.role === "admin";
    const isOwner = req.user && req.user.role === "restaurant_owner";
    const restaurantFilter =
      isAdmin || isOwner
        ? { _id: restaurantId.toLowerCase() }
        : { _id: restaurantId.toLowerCase(), isActive: true };
    const restaurant = await Restaurant.findOne(restaurantFilter)
      .select("_id owner isActive")
      .lean();

    if (!restaurant) {
      return res.status(404).json({ message: "Restaurant not found." });
    }

    if (!canManageRestaurant(req.user, restaurant)) {
      return res.status(403).json({
        message: "You do not have permission to add menu items to this restaurant.",
      });
    }

    if (!isAdmin && !restaurant.isActive) {
      return res.status(400).json({ message: "Cannot add items to an inactive restaurant." });
    }

    const menuItem = await MenuItem.create({
      ...fields,
      restaurant: restaurant._id,
    });

    return res.status(201).json({
      message: "Menu item created successfully.",
      menuItem: toSafeMenuItem(menuItem),
    });
  } catch (createError) {
    if (isValidationError(createError)) {
      return res.status(400).json({ message: "The menu item details are invalid." });
    }

    console.error("Menu item creation failed.");
    return res
      .status(500)
      .json({ message: "Unable to create the menu item right now." });
  }
};

const getMenuItems = async (req, res) => {
  const query = req.query || {};
  const restaurantId = query.restaurantId;
  if (!isValidObjectId(restaurantId)) {
    return res.status(400).json({ message: "A valid restaurantId is required." });
  }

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

  const normalizedRestaurantId = restaurantId.toLowerCase();
  const isAdmin = req.user && req.user.role === "admin";
  const isOwner = req.user && req.user.role === "restaurant_owner";
  const requestIncludeUnavailable = query.includeUnavailable === "true";

  try {
    const lookupFilter =
      isAdmin || isOwner
        ? { _id: normalizedRestaurantId }
        : { _id: normalizedRestaurantId, isActive: true };
    const restaurant = await Restaurant.findOne(lookupFilter)
      .select("_id owner isActive")
      .lean();
    if (!restaurant) {
      return res.status(404).json({ message: "Active restaurant not found." });
    }

    const canManage = canManageRestaurant(req.user, restaurant);
    if (!restaurant.isActive && !canManage) {
      return res.status(404).json({ message: "Active restaurant not found." });
    }

    const includeUnavailable = canManage && requestIncludeUnavailable;
    const menuFilter = includeUnavailable
      ? { restaurant: normalizedRestaurantId }
      : { restaurant: normalizedRestaurantId, isAvailable: true };

    const skip = (page - 1) * limit;
    const [menuItems, total] = await Promise.all([
      MenuItem.find(menuFilter)
        .select(SAFE_MENU_ITEM_FIELDS)
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit)
        .lean(),
      MenuItem.countDocuments(menuFilter),
    ]);

    return res.status(200).json({
      menuItems: menuItems.map(toSafeMenuItem),
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit),
      },
    });
  } catch (error) {
    console.error("Menu item list retrieval failed.");
    return res
      .status(500)
      .json({ message: "Unable to retrieve menu items right now." });
  }
};

const getMenuItemById = async (req, res) => {
  if (!isValidObjectId(req.params.id)) {
    return res.status(400).json({ message: "A valid menu item ID is required." });
  }

  try {
    const isAdmin = req.user && req.user.role === "admin";
    const filter = isAdmin
      ? { _id: req.params.id.toLowerCase() }
      : { _id: req.params.id.toLowerCase(), isAvailable: true };
    const menuItem = await MenuItem.findOne(filter)
      .select(SAFE_MENU_ITEM_FIELDS)
      .lean();

    if (!menuItem) {
      return res.status(404).json({ message: "Menu item not found." });
    }

    if (!isAdmin) {
      const activeRestaurant = await Restaurant.exists({
        _id: menuItem.restaurant,
        isActive: true,
      });
      if (!activeRestaurant) {
        return res.status(404).json({ message: "Menu item not found." });
      }
    }

    return res.status(200).json({ menuItem: toSafeMenuItem(menuItem) });
  } catch (error) {
    console.error("Menu item lookup failed.");
    return res
      .status(500)
      .json({ message: "Unable to retrieve this menu item right now." });
  }
};

const updateMenuItem = async (req, res) => {
  if (!isValidObjectId(req.params.id)) {
    return res.status(400).json({ message: "A valid menu item ID is required." });
  }

  const { fields, error } = validateMenuItemInput(req.body, false);
  if (error) {
    return res.status(400).json({ message: error });
  }

  const hasImageUpdate = Object.prototype.hasOwnProperty.call(fields, "image");

  try {
    const currentMenuItem = await MenuItem.findById(req.params.id.toLowerCase())
      .select("_id image restaurant")
      .lean();

    if (!currentMenuItem) {
      return res.status(404).json({ message: "Menu item not found." });
    }

    const restaurant = await Restaurant.findById(currentMenuItem.restaurant)
      .select("_id owner")
      .lean();
    if (!canManageRestaurant(req.user, restaurant)) {
      return res.status(403).json({
        message: "You do not have permission to update this menu item.",
      });
    }

    const previousImage = currentMenuItem.image;

    const menuItem = await MenuItem.findByIdAndUpdate(
      req.params.id.toLowerCase(),
      fields,
      { new: true, runValidators: true }
    )
      .select(SAFE_MENU_ITEM_FIELDS)
      .lean();

    if (!menuItem) {
      return res.status(404).json({ message: "Menu item not found." });
    }

    if (hasImageUpdate && previousImage !== menuItem.image) {
      await cleanUploadedImage(previousImage, {
        restaurantModel: Restaurant,
        menuItemModel: MenuItem,
        excludeMenuItemIds: [menuItem._id],
      });
    }

    return res.status(200).json({
      message: "Menu item updated successfully.",
      menuItem: toSafeMenuItem(menuItem),
    });
  } catch (updateError) {
    if (isValidationError(updateError)) {
      return res.status(400).json({ message: "The menu item details are invalid." });
    }

    console.error("Menu item update failed.");
    return res
      .status(500)
      .json({ message: "Unable to update this menu item right now." });
  }
};

const uploadMenuItemImage = async (req, res) => {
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

    const currentMenuItem = await MenuItem.findById(req.params.id.toLowerCase())
      .select("_id image restaurant")
      .lean();

    if (!currentMenuItem) {
      await cleanupNewUploadedImage(`/uploads/${req.file.filename}`);
      return res.status(404).json({ message: "Menu item not found." });
    }

    const restaurant = await Restaurant.findById(currentMenuItem.restaurant)
      .select("_id owner")
      .lean();
    if (!canManageRestaurant(req.user, restaurant)) {
      await cleanupNewUploadedImage(`/uploads/${req.file.filename}`);
      return res.status(403).json({
        message: "You do not have permission to update this menu item image.",
      });
    }

    const newImagePath = `/uploads/${req.file.filename}`;
    const menuItem = await MenuItem.findByIdAndUpdate(
      req.params.id.toLowerCase(),
      { image: newImagePath },
      { new: true, runValidators: true }
    )
      .select(SAFE_MENU_ITEM_FIELDS)
      .lean();

    if (!menuItem) {
      await cleanupNewUploadedImage(`/uploads/${req.file.filename}`);
      return res.status(404).json({ message: "Menu item not found." });
    }
    imagePersisted = true;

    if (currentMenuItem.image !== newImagePath) {
      await cleanUploadedImage(currentMenuItem.image, {
        restaurantModel: Restaurant,
        menuItemModel: MenuItem,
        excludeMenuItemIds: [menuItem._id],
      });
    }

    return res.status(200).json({
      message: "Menu item image uploaded successfully.",
      menuItem: toSafeMenuItem(menuItem),
    });
  } catch (error) {
    if (!imagePersisted) {
      await cleanupNewUploadedImage(`/uploads/${req.file.filename}`);
    }
    console.error("Menu item image upload failed.");
    return res
      .status(500)
      .json({ message: "Unable to upload the menu item image right now." });
  }
};

const deleteMenuItem = async (req, res) => {
  if (!isValidObjectId(req.params.id)) {
    return res.status(400).json({ message: "A valid menu item ID is required." });
  }

  try {
    const existingItem = await MenuItem.findById(req.params.id.toLowerCase())
      .select("_id image restaurant")
      .lean();

    if (!existingItem) {
      return res.status(404).json({ message: "Menu item not found." });
    }

    const restaurant = await Restaurant.findById(existingItem.restaurant)
      .select("_id owner")
      .lean();
    if (!canManageRestaurant(req.user, restaurant)) {
      return res.status(403).json({
        message: "You do not have permission to delete this menu item.",
      });
    }

    const menuItem = await MenuItem.findByIdAndDelete(existingItem._id)
      .select("_id image")
      .lean();

    if (!menuItem) {
      return res.status(404).json({ message: "Menu item not found." });
    }

    await cleanUploadedImage(menuItem.image, {
      restaurantModel: Restaurant,
      menuItemModel: MenuItem,
      excludeMenuItemIds: [menuItem._id],
    });

    return res.status(200).json({ message: "Menu item deleted successfully." });
  } catch (error) {
    console.error("Menu item deletion failed.");
    return res
      .status(500)
      .json({ message: "Unable to delete this menu item right now." });
  }
};

const authorizeMenuItemImageManage = async (req, res, next) => {
  try {
    const menuItem = await MenuItem.findById(req.params.id.toLowerCase())
      .select("_id restaurant")
      .lean();
    if (!menuItem) {
      return res.status(404).json({ message: "Menu item not found." });
    }
    const restaurant = await Restaurant.findById(menuItem.restaurant)
      .select("_id owner")
      .lean();
    if (!canManageRestaurant(req.user, restaurant)) {
      return res.status(403).json({
        message: "You do not have permission to update this menu item image.",
      });
    }
    return next();
  } catch {
    return res
      .status(500)
      .json({ message: "Unable to verify menu item permissions right now." });
  }
};

module.exports = {
  createMenuItem,
  getMenuItems,
  getMenuItemById,
  updateMenuItem,
  validateMenuItemImageId,
  authorizeMenuItemImageManage,
  uploadMenuItemImage,
  deleteMenuItem,
};
