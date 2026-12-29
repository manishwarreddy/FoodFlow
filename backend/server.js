const express = require("express");
const helmet = require("helmet");
const path = require("path");
const { loadEnv } = require("./config/loadEnv");

// Load environment variables from .env unless Node was launched with --env-file.
loadEnv();

const connectDB = require("./config/db");
const { createCorsMiddleware, logCorsStartupConfig } = require("./middleware/corsConfig");
const User = require("./models/User");
const Order = require("./models/Order");
const Promotion = require("./models/Promotion");
const authRoutes = require("./routes/authRoutes");
const userRoutes = require("./routes/userRoutes");
const restaurantRoutes = require("./routes/restaurantRoutes");
const menuRoutes = require("./routes/menuRoutes");
const reportRoutes = require("./routes/reportRoutes");
const promotionRoutes = require("./routes/promotionRoutes");
const orderRoutes = require("./routes/orderRoutes");
const analyticsRoutes = require("./routes/analyticsRoutes");

const app = express();
app.disable("x-powered-by");

// Security headers with cross-origin resource policy so uploaded images load in the frontend.
app.use(
  helmet({
    crossOriginResourcePolicy: { policy: "cross-origin" },
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'self'"],
        imgSrc: ["'self'", "data:", "https://images.unsplash.com"],
        styleSrc: ["'self'", "'unsafe-inline'", "https://fonts.googleapis.com"],
        fontSrc: ["'self'", "https://fonts.gstatic.com"],
        objectSrc: ["'none'"],
        frameAncestors: ["'none'"],
      },
    },
  })
);

// Configure strict CORS allowlist (explicit origins in production; localhost defaults in dev).
app.use(createCorsMiddleware());

// Cap JSON request body size to limit abuse; file uploads use Multer's separate 5 MB limit.
app.use(express.json({ limit: "1mb" }));
app.use("/uploads", express.static(path.join(__dirname, "uploads")));
app.use("/api/auth", authRoutes);
app.use("/api/users", userRoutes);
app.use("/api/restaurants", restaurantRoutes);
app.use("/api/menu", menuRoutes);
app.use("/api/reports", reportRoutes);
app.use("/api/promotions", promotionRoutes);
app.use("/api/orders", orderRoutes);
app.use("/api/analytics", analyticsRoutes);

// Read the port from environment variables, defaulting to 5000 if unset
const PORT = process.env.PORT || 5000;

// Root route to confirm the API is running
app.get("/", (req, res) => {
  res.json({ message: "Welcome to FoodFlow API" });
});

// Global error handler — never expose stack traces or internals in responses.
app.use((error, _req, res, next) => {
  if (res.headersSent) {
    return next(error);
  }

  if (error && error.type === "entity.too.large") {
    return res.status(413).json({ message: "Request payload is too large." });
  }

  if (error instanceof SyntaxError && error.status === 400 && "body" in error) {
    return res.status(400).json({ message: "Malformed JSON request body." });
  }

  console.error("Unhandled server error:", error && error.name ? error.name : "Error");
  return res.status(500).json({ message: "An unexpected error occurred." });
});

// Connect to MongoDB first, then start the Express server
const startServer = async () => {
  if (process.env.NODE_ENV === "production") {
    const jwtSecret = process.env.JWT_SECRET;
    if (typeof jwtSecret !== "string" || jwtSecret.length < 32) {
      console.error("Startup aborted: JWT_SECRET must be at least 32 characters in production.");
      process.exit(1);
    }
    if (!process.env.CORS_ORIGIN) {
      console.warn("Warning: CORS_ORIGIN is not set; browser cross-origin requests will be rejected.");
    }
  }

  await connectDB();
  // Wait for unique and query indexes before accepting traffic.
  await Promise.all([User.init(), Promotion.init(), Order.init()]);

  logCorsStartupConfig();
  const HOST = process.env.HOST || "0.0.0.0";
  app.listen(PORT, HOST, () => {
    console.log(`FoodFlow API server is running on http://${HOST}:${PORT}`);
  });
};

if (require.main === module) {
  startServer();
}

module.exports = app;
