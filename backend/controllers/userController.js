const User = require("../models/User");

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const OBJECT_ID_PATTERN = /^[a-f\d]{24}$/i;
const SAFE_USER_FIELDS = "_id name email role createdAt";
const DEFAULT_PAGE = 1;
const DEFAULT_LIMIT = 10;
const MAX_LIMIT = 100;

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

const isValidUserId = (id) => typeof id === "string" && OBJECT_ID_PATTERN.test(id);

const toSafeUser = (user) => ({
  id: user._id.toString(),
  name: user.name,
  email: user.email,
  role: user.role,
  createdAt: user.createdAt,
});

const getUsers = async (req, res) => {
  const page = parsePositiveInteger(req.query.page, DEFAULT_PAGE);
  const limit = parsePositiveInteger(req.query.limit, DEFAULT_LIMIT);

  if (!page || !limit || limit > MAX_LIMIT || !Number.isSafeInteger((page - 1) * limit)) {
    return res.status(400).json({
      message: `Page and limit must be positive integers; limit cannot exceed ${MAX_LIMIT}.`,
    });
  }

  const skip = (page - 1) * limit;
  const requestedRole = req.query.role;
  const ALLOWED_ROLE_FILTERS = ["customer", "restaurant_owner", "admin", "all"];
  if (requestedRole !== undefined && !ALLOWED_ROLE_FILTERS.includes(requestedRole)) {
    return res.status(400).json({
      message: "Invalid role filter. Use customer, restaurant_owner, admin, or all.",
    });
  }
  const userFilter =
    requestedRole === "all"
      ? {}
      : { role: requestedRole || "customer" };

  try {
    const [users, total] = await Promise.all([
      User.find(userFilter)
        .select(SAFE_USER_FIELDS)
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit)
        .lean(),
      User.countDocuments(userFilter),
    ]);

    return res.status(200).json({
      users: users.map(toSafeUser),
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit),
      },
    });
  } catch (error) {
    console.error("Customer list failed:", error.message);
    return res.status(500).json({ message: "Unable to retrieve customers right now." });
  }
};

const getUserById = async (req, res) => {
  if (!isValidUserId(req.params.id)) {
    return res.status(400).json({ message: "A valid user ID is required." });
  }

  const userId = req.params.id.toLowerCase();
  if (req.user.role !== "admin" && req.user._id.toString() !== userId) {
    return res.status(403).json({ message: "You can only view your own profile." });
  }

  try {
    const user = await User.findById(userId).select(SAFE_USER_FIELDS).lean();
    if (!user) {
      return res.status(404).json({ message: "User not found." });
    }

    return res.status(200).json({ user: toSafeUser(user) });
  } catch (error) {
    console.error("User lookup failed:", error.message);
    return res.status(500).json({ message: "Unable to retrieve this user right now." });
  }
};

const updateUser = async (req, res) => {
  if (!isValidUserId(req.params.id)) {
    return res.status(400).json({ message: "A valid user ID is required." });
  }

  const userId = req.params.id.toLowerCase();
  if (req.user.role !== "admin" && req.user._id.toString() !== userId) {
    return res.status(403).json({ message: "You can only update your own profile." });
  }

  const updates = req.body;
  if (!updates || typeof updates !== "object" || Array.isArray(updates)) {
    return res.status(400).json({ message: "Provide a name and/or email to update." });
  }

  const allowedFields = ["name", "email"];
  if (Object.keys(updates).some((field) => !allowedFields.includes(field))) {
    return res.status(400).json({ message: "Only name and email can be updated." });
  }

  const updateFields = {};
  if (Object.prototype.hasOwnProperty.call(updates, "name")) {
    if (typeof updates.name !== "string" || !updates.name.trim()) {
      return res.status(400).json({ message: "Name must be a non-empty string." });
    }
    updateFields.name = updates.name.trim();
  }

  if (Object.prototype.hasOwnProperty.call(updates, "email")) {
    if (typeof updates.email !== "string" || !updates.email.trim()) {
      return res.status(400).json({ message: "Email must be a non-empty string." });
    }

    const normalizedEmail = updates.email.trim().toLowerCase();
    if (!EMAIL_PATTERN.test(normalizedEmail)) {
      return res.status(400).json({ message: "Enter a valid email address." });
    }
    updateFields.email = normalizedEmail;
  }

  if (Object.keys(updateFields).length === 0) {
    return res.status(400).json({ message: "Provide a name and/or email to update." });
  }

  try {
    const user = await User.findByIdAndUpdate(userId, updateFields, {
      new: true,
      runValidators: true,
    })
      .select(SAFE_USER_FIELDS)
      .lean();

    if (!user) {
      return res.status(404).json({ message: "User not found." });
    }

    return res.status(200).json({
      message: "User updated successfully.",
      user: toSafeUser(user),
    });
  } catch (error) {
    if (error && error.code === 11000) {
      return res.status(409).json({ message: "An account with that email already exists." });
    }
    if (error && error.name === "ValidationError") {
      return res.status(400).json({ message: "The supplied user details are invalid." });
    }

    console.error("User update failed:", error.message);
    return res.status(500).json({ message: "Unable to update this user right now." });
  }
};

const deleteUser = async (req, res) => {
  if (!isValidUserId(req.params.id)) {
    return res.status(400).json({ message: "A valid user ID is required." });
  }

  const userId = req.params.id.toLowerCase();
  if (req.user._id.toString() === userId) {
    return res.status(400).json({ message: "You cannot delete your own admin account." });
  }

  try {
    const deletedUser = await User.findByIdAndDelete(userId).select("_id").lean();
    if (!deletedUser) {
      return res.status(404).json({ message: "User not found." });
    }

    return res.status(200).json({ message: "User deleted successfully." });
  } catch (error) {
    console.error("User deletion failed:", error.message);
    return res.status(500).json({ message: "Unable to delete this user right now." });
  }
};

const updateUserRole = async (req, res) => {
  if (!isValidUserId(req.params.id)) {
    return res.status(400).json({ message: "A valid user ID is required." });
  }

  const userId = req.params.id.toLowerCase();
  if (req.user._id.toString() === userId) {
    return res.status(400).json({ message: "You cannot change your own role." });
  }

  const role = req.body && req.body.role;
  if (!["customer", "restaurant_owner"].includes(role)) {
    return res.status(400).json({
      message: "Role must be customer or restaurant_owner.",
    });
  }

  try {
    const existing = await User.findById(userId).select("_id role").lean();
    if (!existing) {
      return res.status(404).json({ message: "User not found." });
    }
    if (existing.role === "admin") {
      return res.status(403).json({ message: "Administrator roles cannot be changed here." });
    }

    const user = await User.findByIdAndUpdate(
      userId,
      { role },
      { new: true, runValidators: true }
    )
      .select(SAFE_USER_FIELDS)
      .lean();

    return res.status(200).json({
      message: "User role updated successfully.",
      user: toSafeUser(user),
    });
  } catch (error) {
    console.error("User role update failed:", error.message);
    return res.status(500).json({ message: "Unable to update this user role right now." });
  }
};

module.exports = { getUsers, getUserById, updateUser, updateUserRole, deleteUser };
