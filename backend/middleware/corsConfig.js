const DEFAULT_DEV_ORIGINS = [
  "http://localhost:5173",
  "http://127.0.0.1:5173",
];

const getAllowedOrigins = () => {
  const configured = (process.env.CORS_ORIGIN || "")
    .split(",")
    .map((origin) => origin.trim().replace(/\/+$/, ""))
    .filter(Boolean);

  if (configured.length > 0) {
    return new Set(configured);
  }

  // In production, require explicit CORS_ORIGIN configuration.
  if (process.env.NODE_ENV === "production") {
    return new Set();
  }

  return new Set(DEFAULT_DEV_ORIGINS);
};

const createCorsMiddleware = () => (req, res, next) => {
  const origin = req.get("Origin");
  if (!origin) {
    if (req.method === "OPTIONS") {
      return res.sendStatus(204);
    }
    return next();
  }

  const normalizedOrigin = origin.replace(/\/+$/, "");
  const allowedOrigins = getAllowedOrigins();

  if (!allowedOrigins.has(normalizedOrigin)) {
    return res.status(403).json({
      message: "Origin is not allowed by CORS policy.",
    });
  }

  res.setHeader("Access-Control-Allow-Origin", origin);
  res.setHeader("Vary", "Origin");
  res.setHeader("Access-Control-Allow-Methods", "GET,POST,PUT,DELETE,OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type,Authorization");
  res.setHeader("Access-Control-Expose-Headers", "Content-Disposition");

  if (req.method === "OPTIONS") {
    return res.sendStatus(204);
  }

  return next();
};

module.exports = { createCorsMiddleware, getAllowedOrigins };
