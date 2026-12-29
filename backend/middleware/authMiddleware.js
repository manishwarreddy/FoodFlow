const jwt = require("jsonwebtoken");
const User = require("../models/User");

const OBJECT_ID_PATTERN = /^[a-f\d]{24}$/i;

const protect = async (req, res, next) => {
  const authorizationHeader = req.get("Authorization");

  if (!authorizationHeader) {
    return res.status(401).json({ message: "Authorization header is required." });
  }

  const bearerMatch = /^Bearer ([^\s]+)$/i.exec(authorizationHeader);
  if (!bearerMatch) {
    return res
      .status(401)
      .json({ message: "Authorization header must use the Bearer token format." });
  }

  const jwtSecret = process.env.JWT_SECRET;
  if (typeof jwtSecret !== "string" || jwtSecret.length < 32) {
    console.error("Authentication unavailable: JWT_SECRET is missing or too short.");
    return res.status(500).json({ message: "Authentication is temporarily unavailable." });
  }

  let decodedToken;
  try {
    decodedToken = jwt.verify(bearerMatch[1], jwtSecret, {
      algorithms: ["HS256"],
    });
  } catch (error) {
    const message =
      error.name === "TokenExpiredError" ? "Token has expired." : "Invalid token.";
    return res.status(401).json({ message });
  }

  if (
    !decodedToken ||
    typeof decodedToken !== "object" ||
    typeof decodedToken.userId !== "string" ||
    !OBJECT_ID_PATTERN.test(decodedToken.userId)
  ) {
    return res.status(401).json({ message: "Invalid token." });
  }

  try {
    // Explicitly exclude the password even though the schema also hides it by default.
    const user = await User.findById(decodedToken.userId).select("-password");
    if (!user) {
      return res.status(401).json({ message: "The authenticated user no longer exists." });
    }

    req.user = user;
    return next();
  } catch (error) {
    console.error("Authentication lookup failed:", error.message);
    return res.status(500).json({ message: "Unable to authenticate this request." });
  }
};

const authorize =
  (...allowedRoles) =>
  (req, res, next) => {
    if (!req.user) {
      return res.status(401).json({ message: "Authentication is required." });
    }

    if (!allowedRoles.includes(req.user.role)) {
      return res.status(403).json({ message: "You do not have permission to access this resource." });
    }

    return next();
  };

const optionalProtect = async (req, _res, next) => {
  const authorizationHeader = req.get("Authorization");
  if (!authorizationHeader) {
    return next();
  }

  const bearerMatch = /^Bearer ([^\s]+)$/i.exec(authorizationHeader);
  const jwtSecret = process.env.JWT_SECRET;
  if (!bearerMatch || typeof jwtSecret !== "string" || jwtSecret.length < 32) {
    return next();
  }

  let decodedToken;
  try {
    decodedToken = jwt.verify(bearerMatch[1], jwtSecret, {
      algorithms: ["HS256"],
    });
  } catch {
    return next();
  }

  if (
    !decodedToken ||
    typeof decodedToken !== "object" ||
    typeof decodedToken.userId !== "string" ||
    !OBJECT_ID_PATTERN.test(decodedToken.userId)
  ) {
    return next();
  }

  try {
    const user = await User.findById(decodedToken.userId).select("-password");
    if (user) {
      req.user = user;
    }
  } catch {
    // Proceed without elevated context if the optional lookup fails.
  }

  return next();
};

module.exports = { protect, authorize, optionalProtect };
