const assert = require("node:assert/strict");
const http = require("node:http");
const test = require("node:test");
const express = require("express");

const app = require("../server");
const { createRateLimiter } = require("../middleware/rateLimiters");

const sendRequest = ({ port, method = "GET", path = "/", headers = {}, body }) =>
  new Promise((resolve, reject) => {
    const req = http.request(
      { hostname: "127.0.0.1", port, method, path, headers },
      (res) => {
        const chunks = [];
        res.on("data", (chunk) => chunks.push(chunk));
        res.on("end", () => {
          resolve({
            status: res.statusCode,
            headers: res.headers,
            text: Buffer.concat(chunks).toString("utf8"),
          });
        });
      }
    );
    req.on("error", reject);
    if (body !== undefined) {
      req.write(body);
    }
    req.end();
  });

const startServer = (expressApp) =>
  new Promise((resolve) => {
    const server = expressApp.listen(0, "127.0.0.1", () => resolve(server));
  });

test("Helmet sets security headers and hides x-powered-by", async () => {
  const server = await startServer(app);
  const { port } = server.address();

  try {
    const res = await sendRequest({ port, path: "/" });
    assert.equal(res.status, 200);
    assert.equal(res.headers["x-powered-by"], undefined);
    assert.equal(res.headers["x-content-type-options"], "nosniff");
    assert.equal(res.headers["cross-origin-resource-policy"], "cross-origin");
    assert.ok(res.headers["content-security-policy"]);
    assert.match(res.headers["content-security-policy"], /default-src 'self'/);
    assert.match(res.headers["content-security-policy"], /frame-ancestors 'none'/);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});

test("CORS allows configured dev origin, supports OPTIONS preflight, and rejects unapproved origins", async () => {
  const prevEnv = process.env.NODE_ENV;
  const prevOrigins = process.env.CORS_ORIGIN;
  delete process.env.CORS_ORIGIN;
  process.env.NODE_ENV = "development";

  const server = await startServer(app);
  const { port } = server.address();

  try {
    const allowed = await sendRequest({
      port,
      path: "/",
      headers: { Origin: "http://localhost:5173" },
    });
    assert.equal(allowed.status, 200);
    assert.equal(allowed.headers["access-control-allow-origin"], "http://localhost:5173");
    assert.equal(allowed.headers["access-control-allow-headers"], "Content-Type,Authorization");

    const preflight = await sendRequest({
      port,
      method: "OPTIONS",
      path: "/api/orders",
      headers: {
        Origin: "http://localhost:5173",
        "Access-Control-Request-Method": "POST",
        "Access-Control-Request-Headers": "Authorization,Content-Type",
      },
    });
    assert.equal(preflight.status, 204);
    assert.equal(preflight.headers["access-control-allow-origin"], "http://localhost:5173");

    const rejected = await sendRequest({
      port,
      path: "/",
      headers: { Origin: "https://evil.example.com" },
    });
    assert.equal(rejected.status, 403);
    assert.equal(rejected.headers["access-control-allow-origin"], undefined);

    // Production mode requires explicit CORS_ORIGIN and rejects localhost by default
    process.env.NODE_ENV = "production";
    const prodRejected = await sendRequest({
      port,
      path: "/",
      headers: { Origin: "http://localhost:5173" },
    });
    assert.equal(prodRejected.status, 403);

    process.env.CORS_ORIGIN = "https://foodflow.example.com";
    const prodAllowed = await sendRequest({
      port,
      path: "/",
      headers: { Origin: "https://foodflow.example.com" },
    });
    assert.equal(prodAllowed.status, 200);
    assert.equal(prodAllowed.headers["access-control-allow-origin"], "https://foodflow.example.com");

    // Production Vercel origin with quotes, whitespace, mixed case, and trailing slash/path normalizes cleanly.
    const vercelOrigin = "https://foodflowfrontend-six.vercel.app";
    process.env.CORS_ORIGIN = `  "https://FoodFlowFrontend-Six.vercel.app/" , https://other.example.com/app `;
    const vercelGet = await sendRequest({
      port,
      path: "/",
      headers: { Origin: vercelOrigin },
    });
    assert.equal(vercelGet.status, 200);
    assert.equal(vercelGet.headers["access-control-allow-origin"], vercelOrigin);

    const vercelPreflight = await sendRequest({
      port,
      method: "OPTIONS",
      path: "/api/auth/login",
      headers: {
        Origin: vercelOrigin,
        "Access-Control-Request-Method": "POST",
        "Access-Control-Request-Headers": "Content-Type,Authorization",
      },
    });
    assert.equal(vercelPreflight.status, 204);
    assert.equal(vercelPreflight.headers["access-control-allow-origin"], vercelOrigin);
    assert.equal(vercelPreflight.headers["access-control-allow-methods"], "GET,POST,PUT,DELETE,OPTIONS");
    assert.equal(vercelPreflight.headers["access-control-allow-headers"], "Content-Type,Authorization");

    const registerPreflight = await sendRequest({
      port,
      method: "OPTIONS",
      path: "/api/auth/register",
      headers: {
        Origin: vercelOrigin,
        "Access-Control-Request-Method": "POST",
        "Access-Control-Request-Headers": "Content-Type,Authorization",
      },
    });
    assert.equal(registerPreflight.status, 204);
    assert.equal(registerPreflight.headers["access-control-allow-origin"], vercelOrigin);

    const stillBlocked = await sendRequest({
      port,
      path: "/",
      headers: { Origin: "https://unapproved.vercel.app" },
    });
    assert.equal(stillBlocked.status, 403);
    assert.equal(stillBlocked.headers["access-control-allow-origin"], undefined);
  } finally {
    process.env.NODE_ENV = prevEnv;
    if (prevOrigins === undefined) {
      delete process.env.CORS_ORIGIN;
    } else {
      process.env.CORS_ORIGIN = prevOrigins;
    }
    await new Promise((resolve) => server.close(resolve));
  }
});

test("rate limiter returns HTTP 429 when limit is exceeded", async () => {
  const testApp = express();
  const limiter = createRateLimiter({
    windowMs: 60 * 1000,
    max: 2,
    message: "Rate limit exceeded for test.",
  });
  testApp.post("/limited", limiter, (_req, res) => res.status(200).json({ ok: true }));

  const server = await startServer(testApp);
  const { port } = server.address();

  try {
    assert.equal((await sendRequest({ port, method: "POST", path: "/limited" })).status, 200);
    assert.equal(
      (
        await sendRequest({
          port,
          method: "POST",
          path: "/limited",
          headers: { "X-Forwarded-For": "203.0.113.10" },
        })
      ).status,
      200
    );
    // Changing X-Forwarded-For must NOT bypass rate limiting because trust proxy is disabled.
    const blocked = await sendRequest({
      port,
      method: "POST",
      path: "/limited",
      headers: { "X-Forwarded-For": "203.0.113.99" },
    });
    assert.equal(blocked.status, 429);
    const parsed = JSON.parse(blocked.text);
    assert.equal(parsed.message, "Rate limit exceeded for test.");
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});

test("malformed JSON and oversized payloads return safe errors without stack traces", async () => {
  const server = await startServer(app);
  const { port } = server.address();

  try {
    const malformed = await sendRequest({
      port,
      method: "POST",
      path: "/api/auth/login",
      headers: { "Content-Type": "application/json" },
      body: "{bad json",
    });
    assert.equal(malformed.status, 400);
    assert.doesNotMatch(malformed.text, /stack|SyntaxError/i);
    assert.equal(JSON.parse(malformed.text).message, "Malformed JSON request body.");

    const largePayload = JSON.stringify({ data: "x".repeat(1.1 * 1024 * 1024) });
    const tooLarge = await sendRequest({
      port,
      method: "POST",
      path: "/api/auth/login",
      headers: { "Content-Type": "application/json" },
      body: largePayload,
    });
    assert.equal(tooLarge.status, 413);
    assert.equal(JSON.parse(tooLarge.text).message, "Request payload is too large.");
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});
