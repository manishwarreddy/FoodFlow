const DEFAULT_DEV_ORIGINS = [
  "http://localhost:5173",
  "http://127.0.0.1:5173",
];

const normalizeOrigin = (value) => {
  if (typeof value !== "string") return "";
  const cleaned = value.trim().replace(/^['"]+|['"]+$/g, "").trim();
  if (!cleaned) return "";
  try {
    const parsed = new URL(cleaned);
    if (parsed.protocol === "http:" || parsed.protocol === "https:") {
      return parsed.origin.toLowerCase();
    }
  } catch {
    // Fall back to string normalization for malformed entries (won't match valid origins).
  }
  return cleaned.replace(/\/+$/, "").toLowerCase();
};

const getAllowedOrigins = () => {
  const configured = (process.env.CORS_ORIGIN || "")
    .split(",")
    .map(normalizeOrigin)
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

const logCorsStartupConfig = () => {
  const allowed = [...getAllowedOrigins()];
  if (allowed.length === 0) {
    console.warn("CORS config: 0 allowed origins configured (all browser cross-origin requests will be rejected).");
    return;
  }
  console.log(`CORS config: ${allowed.length} allowed origin(s): ${allowed.join(", ")}`);
};

const createCorsMiddleware = () => (req, res, next) => {
  const origin = req.get("Origin");
  if (!origin) {
    if (req.method === "OPTIONS") {
      return res.sendStatus(204);
    }
    return next();
  }

  const normalizedOrigin = normalizeOrigin(origin);
  const allowedOrigins = getAllowedOrigins();

  if (!allowedOrigins.has(normalizedOrigin)) {
    console.warn(
      `CORS rejected: method=${req.method} path=${req.path} origin=${normalizedOrigin} allowedCount=${allowedOrigins.size}`
    );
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

module.exports = { createCorsMiddleware, getAllowedOrigins, normalizeOrigin, logCorsStartupConfig };
