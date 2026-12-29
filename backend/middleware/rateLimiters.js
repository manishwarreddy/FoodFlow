const { rateLimit } = require("express-rate-limit");

const isProduction = () => process.env.NODE_ENV === "production";

const createRateLimiter = ({ windowMs, max, message }) =>
  rateLimit({
    windowMs,
    limit: max,
    standardHeaders: "draft-8",
    legacyHeaders: false,
    message: { message },
    handler: (_req, res, _next, options) => {
      res.status(options.statusCode || 429).json(options.message);
    },
  });

const loginLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: isProduction() ? 20 : 100,
  message: "Too many login attempts. Please try again later.",
});

const registerLimiter = createRateLimiter({
  windowMs: 60 * 60 * 1000,
  max: isProduction() ? 15 : 100,
  message: "Too many registration attempts. Please try again later.",
});

const promoValidateLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: isProduction() ? 30 : 120,
  message: "Too many promotion validation attempts. Please try again later.",
});

module.exports = {
  createRateLimiter,
  loginLimiter,
  registerLimiter,
  promoValidateLimiter,
};
