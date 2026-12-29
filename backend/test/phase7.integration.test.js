const assert = require("node:assert/strict");
const dns = require("node:dns");
const bcrypt = require("bcryptjs");

// Match config/db.js DNS resolver so Atlas SRV lookups work when OS default DNS refuses SRV queries.
dns.setServers(["8.8.8.8", "8.8.4.4"]);
const crypto = require("node:crypto");
const fs = require("node:fs/promises");
const http = require("node:http");
const { StringDecoder } = require("node:string_decoder");
const test = require("node:test");
const mongoose = require("mongoose");
const sharp = require("sharp");

const Restaurant = require("../models/Restaurant");
const MenuItem = require("../models/MenuItem");
const User = require("../models/User");
const {
  UPLOADS_DIRECTORY,
  cleanUploadedImage,
} = require("../utils/uploadedImages");

const API_BASE_URL = "http://127.0.0.1:5000";
const EXPECTED_TEST_DATABASE = "foodflow_test";
const INTEGRATION_ENABLED = process.env.FOODFLOW_PHASE7_INTEGRATION === "1";
const WRITES_AUTHORIZED = process.env.FOODFLOW_PHASE7_ALLOW_TEST_WRITES === "1";
const SKIP_REASON = !INTEGRATION_ENABLED
  ? "NOT RUN: set FOODFLOW_PHASE7_INTEGRATION=1 to opt in."
  : !WRITES_AUTHORIZED
    ? "NOT RUN: set FOODFLOW_PHASE7_ALLOW_TEST_WRITES=1 to authorize isolated test writes."
    : false;

const IMAGE_TYPES = [
  { extension: "jpg", format: "jpeg", mimeType: "image/jpeg" },
  { extension: "jpeg", format: "jpeg", mimeType: "image/jpeg" },
  { extension: "png", format: "png", mimeType: "image/png" },
  { extension: "webp", format: "webp", mimeType: "image/webp" },
];

class IntegrationBlocked extends Error {}

const safeErrorCode = (error) =>
  error && (error.code || error.name) ? error.code || error.name : "UNKNOWN";

const getDatabaseName = (uri) => {
  try {
    const parsedUri = new URL(uri);
    const rawName = parsedUri.pathname.replace(/^\/+/, "").split("/")[0];
    return rawName ? decodeURIComponent(rawName) : "";
  } catch {
    return "";
  }
};

const verifyApiTarget = () => {
  const target = new URL(API_BASE_URL);
  if (
    target.protocol !== "http:" ||
    !["localhost", "127.0.0.1"].includes(target.hostname) ||
    target.port !== "5000" ||
    target.pathname !== "/" ||
    target.username ||
    target.password
  ) {
    throw new IntegrationBlocked("API target failed the local-only safety check.");
  }
};

const apiRequest = (pathname, { method = "GET", token, json, multipart } = {}) => {
  const headers = {};
  let body;

  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }
  if (json !== undefined) {
    body = Buffer.from(JSON.stringify(json));
    headers["Content-Type"] = "application/json";
    headers["Content-Length"] = body.length;
  }
  if (multipart) {
    body = multipart.body;
    headers["Content-Type"] = `multipart/form-data; boundary=${multipart.boundary}`;
    headers["Content-Length"] = body.length;
  }

  return new Promise((resolve, reject) => {
    const request = http.request(
      {
        hostname: "127.0.0.1",
        port: 5000,
        path: pathname,
        method,
        headers,
      },
      resolve
    );
    request.setTimeout(20_000, () => {
      request.destroy(Object.assign(new Error("Local API timeout"), { code: "ETIMEDOUT" }));
    });
    request.once("error", (error) => {
      reject(new Error(`Local API request failed (code=${safeErrorCode(error)}).`));
    });
    request.end(body);
  });
};

const readJson = async (response) => {
  const chunks = [];
  for await (const chunk of response) {
    chunks.push(chunk);
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString("utf8"));
  } catch {
    throw new Error("Local API returned a non-JSON response.");
  }
};

const jsonRequest = async (pathname, options) => {
  const response = await apiRequest(pathname, options);
  return { response, body: await readJson(response) };
};

const makeMultipart = (fieldName, filename, mimeType, content) => {
  const boundary = `foodflow-phase7-${crypto.randomBytes(12).toString("hex")}`;
  const body = Buffer.concat([
    Buffer.from(
      `--${boundary}\r\nContent-Disposition: form-data; name="${fieldName}"; filename="${filename}"\r\nContent-Type: ${mimeType}\r\n\r\n`
    ),
    content,
    Buffer.from(`\r\n--${boundary}--\r\n`),
  ]);
  return { boundary, body };
};

const makeImage = (format) =>
  sharp({
    create: {
      width: 4,
      height: 3,
      channels: 3,
      background: { r: 42, g: 96, b: 180 },
    },
  })
    .toFormat(format)
    .toBuffer();

const listUploadNames = async () => {
  try {
    return new Set(await fs.readdir(UPLOADS_DIRECTORY));
  } catch (error) {
    if (error.code === "ENOENT") {
      return new Set();
    }
    throw new Error(`Unable to inspect the upload directory (code=${safeErrorCode(error)}).`);
  }
};

const assertUploadNamesUnchanged = async (before) => {
  const after = await listUploadNames();
  assert.equal(after.size, before.size, "unexpected upload file count change");
  for (const name of before) {
    assert.equal(after.has(name), true, "an existing upload file disappeared");
  }
};

const readStatus = async (response) => {
  for await (const chunk of response) {
    void chunk;
  }
  return response.statusCode;
};

const assertStatus = (response, expected, label) => {
  assert.equal(response.statusCode, expected, `${label}: unexpected HTTP status`);
};

const getRecordImage = async (route, token, key) => {
  const { response, body } = await jsonRequest(route, { token });
  assertStatus(response, 200, "record lookup");
  assert.equal(typeof body[key].image, "string");
  return body[key].image;
};

const assertImageServed = async (imagePath, expectedStatus) => {
  const response = await apiRequest(imagePath);
  assertStatus(response, expectedStatus, "static image request");
  if (expectedStatus === 200) {
    const chunks = [];
    for await (const chunk of response) {
      chunks.push(chunk);
    }
    assert.ok(Buffer.concat(chunks).length > 0, "uploaded image response was empty");
    return;
  }
  await readStatus(response);
};

const scanCsvResponse = async (response, needles) => {
  const decoder = new StringDecoder("utf8");
  let prefix = "";
  let tail = "";
  const found = new Set();
  const maxNeedleLength = Math.max(...needles.map((needle) => needle.length));
  const scan = (text) => {
    if (prefix.length < 2048) {
      prefix += text.slice(0, 2048 - prefix.length);
    }
    const searchable = tail + text;
    for (const needle of needles) {
      if (searchable.includes(needle)) {
        found.add(needle);
      }
    }
    tail = searchable.slice(-maxNeedleLength);
  };

  for await (const chunk of response) {
    scan(decoder.write(chunk));
  }
  scan(decoder.end());
  return { prefix, found };
};

const loginFixture = async (email, password) => {
  const { response, body } = await jsonRequest("/api/auth/login", {
    method: "POST",
    json: { email, password },
  });
  if (
    response.statusCode !== 200 ||
    typeof body.token !== "string" ||
    body.token.length === 0
  ) {
    throw new IntegrationBlocked(
      "API could not authenticate the temporary fixture; API/database alignment was not verified."
    );
  }
  return body.token;
};

const makeRestaurantFields = (runId, createdBy) => ({
  name: `\u200e=FoodFlowPhase7-${runId}`,
  description: `CSV, "quoted"\nrestaurant-${runId}`,
  address: `Integration address ${runId}`,
  phone: `555-${runId.slice(0, 8)}`,
  cuisine: `Integration-${runId}`,
  createdBy,
  isActive: true,
});

const makeMenuItemFields = (runId, restaurantId, name) => ({
  restaurant: restaurantId,
  name: `${name}-${runId}`,
  description: `Menu report marker ${runId}`,
  price: 7.25,
  category: "Integration",
  isAvailable: true,
});

const verifyUploadedRecord = async (
  route,
  token,
  responseBody,
  responseKey,
  imagePaths
) => {
  const imagePath = responseBody[responseKey].image;
  if (typeof imagePath === "string") {
    imagePaths.add(imagePath);
  }
  assert.match(imagePath, /^\/uploads\/[a-f\d]{32}\.(?:jpe?g|png|webp)$/i);
  const storedPath = await getRecordImage(route, token, responseKey);
  assert.equal(storedPath, imagePath, "database image field did not match uploaded file");
  await assertImageServed(imagePath, 200);
  return imagePath;
};

const runOwnedCleanup = async ({
  restaurantIds,
  menuItemIds,
  userIds,
  imagePaths,
  databaseConnected,
}) => {
  const failures = [];

  if (databaseConnected) {
    for (const id of menuItemIds) {
      try {
        const menuItem = await MenuItem.findById(id).select("_id image").lean();
        if (menuItem && typeof menuItem.image === "string") {
          imagePaths.add(menuItem.image);
        }
      } catch {
        failures.push("menu reference tracking");
      }
    }
    for (const id of restaurantIds) {
      try {
        const restaurant = await Restaurant.findById(id).select("_id image").lean();
        if (restaurant && typeof restaurant.image === "string") {
          imagePaths.add(restaurant.image);
        }
      } catch {
        failures.push("restaurant reference tracking");
      }
    }

    for (const id of menuItemIds) {
      try {
        await MenuItem.deleteOne({ _id: id });
      } catch {
        failures.push("menu database cleanup");
      }
    }
    for (const id of restaurantIds) {
      try {
        await Restaurant.deleteOne({ _id: id });
      } catch {
        failures.push("restaurant database cleanup");
      }
    }

    for (const imagePath of imagePaths) {
      try {
        const result = await cleanUploadedImage(imagePath, {
          restaurantModel: Restaurant,
          menuItemModel: MenuItem,
        });
        if (result.status === "failed") {
          failures.push("uploaded-file cleanup");
        }
      } catch {
        failures.push("uploaded-file cleanup");
      }
    }

    for (const id of userIds) {
      try {
        await User.deleteOne({ _id: id });
      } catch {
        failures.push("user database cleanup");
      }
    }
  }

  if (mongoose.connection.readyState !== 0) {
    try {
      await mongoose.disconnect();
    } catch {
      failures.push("database disconnect");
    }
  }

  if (failures.length > 0) {
    throw new Error("Integration cleanup was incomplete; only run-owned IDs and image paths were targeted.");
  }
};

test(
  "FoodFlow Phase 7 live integration suite",
  { skip: SKIP_REASON },
  async (t) => {
    const restaurantIds = new Set();
    const menuItemIds = new Set();
    const userIds = new Set();
    const imagePaths = new Set();
    let adminToken;
    let customerToken;
    let databaseConnected = false;
    let blockedReason;
    let testFailure;
    let cleanupFailure;

    try {
      verifyApiTarget();

      const connectionUri = process.env.MONGODB_URI;
      if (typeof connectionUri !== "string" || connectionUri.length === 0) {
        throw new IntegrationBlocked("MongoDB connection configuration is unavailable.");
      }
      if (getDatabaseName(connectionUri) !== EXPECTED_TEST_DATABASE) {
        throw new IntegrationBlocked(
          "MongoDB target did not match the dedicated FoodFlow integration-test database."
        );
      }

      let rootResponse;
      try {
        rootResponse = await apiRequest("/");
      } catch {
        throw new IntegrationBlocked("The local FoodFlow API is not reachable on port 5000.");
      }
      const rootBody = await readJson(rootResponse);
      if (
        rootResponse.statusCode !== 200 ||
        rootBody.message !== "Welcome to FoodFlow API"
      ) {
        throw new IntegrationBlocked("The local API preflight did not identify FoodFlow.");
      }

      try {
        await mongoose.connect(connectionUri, { serverSelectionTimeoutMS: 12_000 });
        databaseConnected = true;
      } catch (error) {
        throw new IntegrationBlocked(
          `MongoDB test-database connection failed (code=${safeErrorCode(error)}).`
        );
      }
      if (mongoose.connection.name !== EXPECTED_TEST_DATABASE) {
        throw new IntegrationBlocked(
          "Connected MongoDB database did not match the dedicated FoodFlow integration-test database."
        );
      }

      const runId = crypto.randomUUID().replace(/-/g, "");
      const adminId = new mongoose.Types.ObjectId();
      const customerId = new mongoose.Types.ObjectId();

      const adminEmail = `phase7-${runId}-admin@example.invalid`;
      const customerEmail = `phase7-${runId}-customer@example.invalid`;
      if (
        await User.exists({
          $or: [
            { _id: { $in: [adminId, customerId] } },
            { email: { $in: [adminEmail, customerEmail] } },
          ],
        })
      ) {
        throw new IntegrationBlocked("Generated fixture identity collision; no test started.");
      }
      userIds.add(adminId.toString());
      userIds.add(customerId.toString());

      const adminPassword = crypto.randomBytes(32).toString("base64url");
      const customerPassword = crypto.randomBytes(32).toString("base64url");
      const [adminHash, customerHash] = await Promise.all([
        bcrypt.hash(adminPassword, 12),
        bcrypt.hash(customerPassword, 12),
      ]);

      try {
        await User.create([
          {
            _id: adminId,
            name: `Phase 7 integration admin ${runId}`,
            email: adminEmail,
            password: adminHash,
            role: "admin",
          },
          {
            _id: customerId,
            name: `Phase 7 integration customer ${runId}`,
            email: customerEmail,
            password: customerHash,
            role: "customer",
          },
        ]);
      } catch (error) {
        throw new Error(`Temporary test users could not be prepared (code=${safeErrorCode(error)}).`);
      }

      adminToken = await loginFixture(adminEmail, adminPassword);
      customerToken = await loginFixture(customerEmail, customerPassword);

      const restaurantId = new mongoose.Types.ObjectId();
      const mainMenuId = new mongoose.Types.ObjectId();
      const disposableMenuId = new mongoose.Types.ObjectId();
      const externalMenuId = new mongoose.Types.ObjectId();
      if (
        (await Restaurant.exists({ _id: restaurantId })) ||
        (await MenuItem.exists({
          _id: { $in: [mainMenuId, disposableMenuId, externalMenuId] },
        }))
      ) {
        throw new IntegrationBlocked("Generated fixture ID collision; no test records created.");
      }
      restaurantIds.add(restaurantId.toString());
      menuItemIds.add(mainMenuId.toString());
      menuItemIds.add(disposableMenuId.toString());
      menuItemIds.add(externalMenuId.toString());

      try {
        await Restaurant.create({
          _id: restaurantId,
          ...makeRestaurantFields(runId, adminId),
        });
        await MenuItem.create([
          {
            _id: mainMenuId,
            ...makeMenuItemFields(runId, restaurantId, "MainMenu"),
          },
          {
            _id: disposableMenuId,
            ...makeMenuItemFields(runId, restaurantId, "DisposableMenu"),
          },
          {
            _id: externalMenuId,
            ...makeMenuItemFields(runId, restaurantId, "ExternalMenu"),
            image: `https://cdn.invalid/phase7-${runId}.webp`,
          },
        ]);
      } catch (error) {
        throw new Error(`Temporary test records could not be prepared (code=${safeErrorCode(error)}).`);
      }

      await t.test("upload authorization and invalid IDs", async () => {
        const image = await makeImage("png");
        for (const route of [
          `/api/restaurants/${restaurantId}/image`,
          `/api/menu/${mainMenuId}/image`,
        ]) {
          const before = await listUploadNames();
          const noToken = await apiRequest(route, {
            method: "POST",
            multipart: makeMultipart("image", "auth.png", "image/png", image),
          });
          assertStatus(noToken, 401, "unauthenticated image upload");
          await readStatus(noToken);
          await assertUploadNamesUnchanged(before);

          const customerUpload = await apiRequest(route, {
            method: "POST",
            token: customerToken,
            multipart: makeMultipart("image", "auth.png", "image/png", image),
          });
          assertStatus(customerUpload, 403, "customer image upload");
          await readStatus(customerUpload);
          await assertUploadNamesUnchanged(before);
        }

        const beforeInvalidId = await listUploadNames();
        for (const route of [
          "/api/restaurants/not-an-object-id/image",
          "/api/menu/not-an-object-id/image",
        ]) {
          const invalidId = await apiRequest(route, {
            method: "POST",
            token: adminToken,
            multipart: makeMultipart("image", "invalid-id.png", "image/png", image),
          });
          assertStatus(invalidId, 400, "invalid image record ID");
          await readStatus(invalidId);
        }
        await assertUploadNamesUnchanged(beforeInvalidId);
      });

      await t.test("restaurant upload formats and shared-reference replacement", async () => {
        let previousPath;
        let sharedPath;

        for (const [index, imageType] of IMAGE_TYPES.entries()) {
          if (index === 1) {
            sharedPath = previousPath;
            const { response: updateResponse } = await jsonRequest(
              `/api/menu/${mainMenuId}`,
              { method: "PUT", token: adminToken, json: { image: sharedPath } }
            );
            assertStatus(updateResponse, 200, "share restaurant image with menu item");
          }

          const image = await makeImage(imageType.format);
          const { response, body } = await jsonRequest(
            `/api/restaurants/${restaurantId}/image`,
            {
              method: "POST",
              token: adminToken,
              multipart: makeMultipart(
                "image",
                `restaurant.${imageType.extension}`,
                imageType.mimeType,
                image
              ),
            }
          );
          assertStatus(response, 200, `restaurant ${imageType.extension} upload`);
          const imagePath = await verifyUploadedRecord(
            `/api/restaurants/${restaurantId}`,
            adminToken,
            body,
            "restaurant",
            imagePaths
          );
          imagePaths.add(imagePath);

          if (previousPath) {
            await assertImageServed(previousPath, previousPath === sharedPath ? 200 : 404);
          }
          if (index === 1 && sharedPath) {
            const { response: clearResponse } = await jsonRequest(
              `/api/menu/${mainMenuId}`,
              {
                method: "PUT",
                token: adminToken,
                json: { image: `https://cdn.invalid/phase7-${crypto.randomUUID()}.webp` },
              }
            );
            assertStatus(clearResponse, 200, "remove shared menu image reference");
            await assertImageServed(sharedPath, 404);
          }
          previousPath = imagePath;
        }
      });

      await t.test("menu upload formats and menu-item deletion cleanup", async () => {
        let previousPath;
        for (const imageType of IMAGE_TYPES) {
          const image = await makeImage(imageType.format);
          const { response, body } = await jsonRequest(
            `/api/menu/${mainMenuId}/image`,
            {
              method: "POST",
              token: adminToken,
              multipart: makeMultipart(
                "image",
                `menu.${imageType.extension}`,
                imageType.mimeType,
                image
              ),
            }
          );
          assertStatus(response, 200, `menu ${imageType.extension} upload`);
          const imagePath = await verifyUploadedRecord(
            `/api/menu/${mainMenuId}`,
            adminToken,
            body,
            "menuItem",
            imagePaths
          );
          imagePaths.add(imagePath);
          if (previousPath) {
            await assertImageServed(previousPath, 404);
          }
          previousPath = imagePath;
        }

        const disposableImage = await makeImage("webp");
        const disposableUpload = await jsonRequest(
          `/api/menu/${disposableMenuId}/image`,
          {
            method: "POST",
            token: adminToken,
            multipart: makeMultipart("image", "disposable.webp", "image/webp", disposableImage),
          }
        );
        assertStatus(disposableUpload.response, 200, "disposable menu image upload");
        const disposablePath = await verifyUploadedRecord(
          `/api/menu/${disposableMenuId}`,
          adminToken,
          disposableUpload.body,
          "menuItem",
          imagePaths
        );
        imagePaths.add(disposablePath);

        const deletion = await apiRequest(`/api/menu/${disposableMenuId}`, {
          method: "DELETE",
          token: adminToken,
        });
        assertStatus(deletion, 200, "menu item deletion");
        await readStatus(deletion);
        await assertImageServed(disposablePath, 404);
        assert.equal(await MenuItem.exists({ _id: disposableMenuId }), null);
      });

      await t.test("validation and missing-record upload errors", async () => {
        const existingRestaurantRoute = `/api/restaurants/${restaurantId}/image`;
        const existingMenuRoute = `/api/menu/${mainMenuId}/image`;
        for (const route of [existingRestaurantRoute, existingMenuRoute]) {
          const missingFile = await jsonRequest(route, {
            method: "POST",
            token: adminToken,
          });
          assertStatus(missingFile.response, 400, "missing image file");
        }

        const beforeInvalidFiles = await listUploadNames();
        const invalidType = await apiRequest(existingRestaurantRoute, {
          method: "POST",
          token: adminToken,
          multipart: makeMultipart("image", "invalid.gif", "image/gif", Buffer.from("gif")),
        });
        assertStatus(invalidType, 400, "unsupported image type");
        await readStatus(invalidType);

        const oversized = await apiRequest(existingMenuRoute, {
          method: "POST",
          token: adminToken,
          multipart: makeMultipart(
            "image",
            "oversized.png",
            "image/png",
            Buffer.alloc(5 * 1024 * 1024 + 1)
          ),
        });
        assertStatus(oversized, 413, "image over 5 MiB");
        await readStatus(oversized);

        const invalidContents = await apiRequest(existingRestaurantRoute, {
          method: "POST",
          token: adminToken,
          multipart: makeMultipart(
            "image",
            "not-an-image.png",
            "image/png",
            Buffer.from("not a decoded image")
          ),
        });
        assertStatus(invalidContents, 400, "invalid image contents");
        await readStatus(invalidContents);
        await assertUploadNamesUnchanged(beforeInvalidFiles);

        const missingRestaurantId = new mongoose.Types.ObjectId();
        const missingMenuId = new mongoose.Types.ObjectId();
        assert.equal(await Restaurant.exists({ _id: missingRestaurantId }), null);
        assert.equal(await MenuItem.exists({ _id: missingMenuId }), null);
        const beforeMissingRecords = await listUploadNames();

        for (const [route, filename, image] of [
          [
            `/api/restaurants/${missingRestaurantId}/image`,
            "missing-restaurant.png",
            await makeImage("png"),
          ],
          [
            `/api/menu/${missingMenuId}/image`,
            "missing-menu.png",
            await makeImage("png"),
          ],
        ]) {
          const missingRecord = await apiRequest(route, {
            method: "POST",
            token: adminToken,
            multipart: makeMultipart("image", filename, "image/png", image),
          });
          assertStatus(missingRecord, 404, "missing image record");
          await readStatus(missingRecord);
        }
        await assertUploadNamesUnchanged(beforeMissingRecords);
      });

      await t.test("admin-only CSV exports contain test records safely", async () => {
        for (const route of ["/api/reports/restaurants", "/api/reports/menu"]) {
          const anonymous = await apiRequest(route);
          assertStatus(anonymous, 401, "anonymous CSV export");
          await readStatus(anonymous);

          const customer = await apiRequest(route, { token: customerToken });
          assertStatus(customer, 403, "customer CSV export");
          await readStatus(customer);
        }

        const restaurantResponse = await apiRequest("/api/reports/restaurants", {
          token: adminToken,
        });
        assertStatus(restaurantResponse, 200, "restaurant CSV export");
        assert.match(
          restaurantResponse.headers["content-type"] || "",
          /^text\/csv\b/i
        );
        assert.match(
          restaurantResponse.headers["content-disposition"] || "",
          /attachment;\s*filename="restaurants\.csv"/i
        );
        const formulaName = `\u200e=FoodFlowPhase7-${runId}`;
        const formulaCell = `'${formulaName}`;
        const restaurantCsv = await scanCsvResponse(restaurantResponse, [
          formulaCell,
          `""quoted""`,
          `restaurant-${runId}`,
        ]);
        assert.ok(
          restaurantCsv.prefix.startsWith(
            '"Restaurant ID","Name","Description","Cuisine","Address","Active","Created At","Updated At"\r\n'
          ),
          "restaurant CSV headers did not match"
        );
        for (const needle of [
          formulaCell,
          `""quoted""`,
          `restaurant-${runId}`,
        ]) {
          assert.ok(restaurantCsv.found.has(needle), "restaurant CSV test data was missing");
        }

        const menuResponse = await apiRequest("/api/reports/menu", {
          token: adminToken,
        });
        assertStatus(menuResponse, 200, "menu CSV export");
        assert.match(menuResponse.headers["content-type"] || "", /^text\/csv\b/i);
        assert.match(
          menuResponse.headers["content-disposition"] || "",
          /attachment;\s*filename="menu\.csv"/i
        );
        const menuCsv = await scanCsvResponse(menuResponse, [
          `Menu report marker ${runId}`,
          `MainMenu-${runId}`,
          `FoodFlowPhase7-${runId}`,
        ]);
        assert.ok(
          menuCsv.prefix.startsWith(
            '"Menu Item ID","Restaurant ID","Restaurant Name","Restaurant Cuisine","Name","Description","Price","Category","Available","Created At","Updated At"\r\n'
          ),
          "menu CSV headers did not match"
        );
        assert.ok(menuCsv.found.has(`Menu report marker ${runId}`), "menu CSV data was missing");
        assert.ok(menuCsv.found.has(`MainMenu-${runId}`), "menu item was missing from CSV");
      });

      await t.test("external image URLs and restaurant cascade cleanup", async () => {
        const uploadsBeforeExternalDelete = await listUploadNames();
        const externalDeletion = await apiRequest(`/api/menu/${externalMenuId}`, {
          method: "DELETE",
          token: adminToken,
        });
        assertStatus(externalDeletion, 200, "external-image menu deletion");
        await readStatus(externalDeletion);
        await assertUploadNamesUnchanged(uploadsBeforeExternalDelete);
        assert.equal(await MenuItem.exists({ _id: externalMenuId }), null);

        const restaurantImage = await getRecordImage(
          `/api/restaurants/${restaurantId}`,
          adminToken,
          "restaurant"
        );
        const menuImage = await getRecordImage(
          `/api/menu/${mainMenuId}`,
          adminToken,
          "menuItem"
        );
        const deletion = await apiRequest(`/api/restaurants/${restaurantId}`, {
          method: "DELETE",
          token: adminToken,
        });
        assertStatus(deletion, 200, "restaurant cascade deletion");
        await readStatus(deletion);
        assert.equal(await Restaurant.exists({ _id: restaurantId }), null);
        assert.equal(await MenuItem.exists({ restaurant: restaurantId }), null);
        await assertImageServed(restaurantImage, 404);
        await assertImageServed(menuImage, 404);
      });
    } catch (error) {
      if (error instanceof IntegrationBlocked) {
        blockedReason = error.message;
      } else {
        testFailure = error;
      }
    } finally {
      try {
        await runOwnedCleanup({
          restaurantIds,
          menuItemIds,
          userIds,
          imagePaths,
          databaseConnected,
        });
      } catch (error) {
        cleanupFailure = error;
      }
    }

    if (testFailure) {
      throw testFailure;
    }
    if (cleanupFailure) {
      throw cleanupFailure;
    }
    if (blockedReason) {
      t.diagnostic(`BLOCKED: ${blockedReason}`);
      t.skip(`BLOCKED: ${blockedReason}`);
    }
  }
);

test(
  "unsafe MongoDB failure injection [NOT RUN]",
  {
    skip: "NOT RUN: testing a forced write failure requires disrupting the shared live database.",
  },
  () => {}
);
