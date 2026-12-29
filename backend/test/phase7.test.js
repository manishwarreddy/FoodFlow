const assert = require("node:assert/strict");
const { EventEmitter } = require("node:events");
const crypto = require("node:crypto");
const fs = require("fs/promises");
const http = require("node:http");
const os = require("node:os");
const path = require("node:path");
const { Writable } = require("node:stream");
const test = require("node:test");
const sharp = require("sharp");

const {
  ALLOWED_IMAGE_TYPES,
  UPLOADS_DIRECTORY,
  cleanUploadedImage,
  cleanupNewUploadedImage,
  deleteUploadedImage,
  resolveUploadedImagePath,
  validateUploadedImage,
} = require("../utils/uploadedImages");
const { createCsvStream, escapeCsvField, serializeCsvRow } = require("../utils/csv");
const createImageUploadMiddleware = require("../middleware/imageUpload");
const express = require("express");
const { streamReport } = require("../controllers/reportController");

const createImage = (format) =>
  sharp({
    create: {
      width: 3,
      height: 2,
      channels: 3,
      background: { r: 20, g: 80, b: 140 },
    },
  })
    .toFormat(format)
    .toBuffer();

const createUploadPath = (extension) => {
  const filename = `${crypto.randomBytes(16).toString("hex")}${extension}`;
  return {
    filename,
    filePath: path.join(UPLOADS_DIRECTORY, filename),
    imagePath: `/uploads/${filename}`,
  };
};

test("image validation fully decodes supported formats and rejects corrupt data", async () => {
  await fs.mkdir(UPLOADS_DIRECTORY, { recursive: true });
  const fixtures = [
    [".jpg", await createImage("jpeg")],
    [".jpeg", await createImage("jpeg")],
    [".png", await createImage("png")],
    [".webp", await createImage("webp")],
  ];
  const writtenPaths = [];

  try {
    for (const [extension, content] of fixtures) {
      const fixture = createUploadPath(extension);
      await fs.writeFile(fixture.filePath, content);
      writtenPaths.push(fixture.filePath);
      assert.equal(await validateUploadedImage(fixture.filePath), true);
      // Confirm Buffer-based decoding releases no lingering OS handle blocking deletion on Windows.
      assert.equal((await deleteUploadedImage(fixture.imagePath)).status, "deleted");
      await assert.rejects(fs.access(fixture.filePath), { code: "ENOENT" });
    }

    const malformed = Buffer.from(await createImage("png"));
    const idatOffset = malformed.indexOf(Buffer.from("IDAT"));
    assert.notEqual(idatOffset, -1);
    malformed[idatOffset + 8] ^= 0xff;
    const corruptFixture = createUploadPath(".png");
    await fs.writeFile(corruptFixture.filePath, malformed);
    writtenPaths.push(corruptFixture.filePath);
    assert.equal(await validateUploadedImage(corruptFixture.filePath), false);
    assert.equal(
      (await cleanupNewUploadedImage(corruptFixture.imagePath)).status,
      "deleted"
    );
    await assert.rejects(fs.access(corruptFixture.filePath), { code: "ENOENT" });

    const mismatchedFixture = createUploadPath(".webp");
    await fs.writeFile(mismatchedFixture.filePath, await createImage("png"));
    writtenPaths.push(mismatchedFixture.filePath);
    assert.equal(await validateUploadedImage(mismatchedFixture.filePath), false);
  } finally {
    await Promise.all(writtenPaths.map((filePath) => fs.unlink(filePath).catch(() => {})));
  }
});

test("image cleanup only removes generated files inside uploads", async () => {
  await fs.mkdir(UPLOADS_DIRECTORY, { recursive: true });
  const fixture = createUploadPath(".jpg");
  const externalPath = path.join(os.tmpdir(), fixture.filename);
  await fs.writeFile(fixture.filePath, Buffer.from("test"));
  await fs.writeFile(externalPath, Buffer.from("keep"));

  try {
    assert.equal(resolveUploadedImagePath(fixture.imagePath), fixture.filePath);
    assert.equal(resolveUploadedImagePath("/uploads/../../outside.jpg"), null);
    assert.equal(
      (await deleteUploadedImage("https://cdn.example.test/image.jpg")).status,
      "skipped"
    );
    assert.equal((await deleteUploadedImage(externalPath)).status, "skipped");
    assert.equal(await fs.readFile(externalPath, "utf8"), "keep");
    assert.equal((await deleteUploadedImage(fixture.imagePath)).status, "deleted");
    assert.equal((await deleteUploadedImage(fixture.imagePath)).status, "missing");
  } finally {
    await fs.unlink(fixture.filePath).catch(() => {});
    await fs.unlink(externalPath).catch(() => {});
  }
});

test("deleteUploadedImage retries transient EBUSY and EPERM errors up to 4 attempts", async () => {
  const fixture = createUploadPath(".webp");
  const sleeps = [];
  const sleep = async (ms) => {
    sleeps.push(ms);
  };

  // EBUSY on first attempt, succeeds on retry
  let busyAttempts = 0;
  const busyResult = await deleteUploadedImage(fixture.imagePath, {
    unlink: async () => {
      busyAttempts += 1;
      if (busyAttempts === 1) {
        throw Object.assign(new Error("busy"), { code: "EBUSY" });
      }
    },
    sleep,
  });
  assert.deepEqual(busyResult, { status: "deleted" });
  assert.equal(busyAttempts, 2);
  assert.deepEqual(sleeps, [50]);

  // EPERM on first two attempts, succeeds on third
  sleeps.length = 0;
  let permAttempts = 0;
  const permResult = await deleteUploadedImage(fixture.imagePath, {
    unlink: async () => {
      permAttempts += 1;
      if (permAttempts <= 2) {
        throw Object.assign(new Error("perm"), { code: "EPERM" });
      }
    },
    sleep,
  });
  assert.deepEqual(permResult, { status: "deleted" });
  assert.equal(permAttempts, 3);
  assert.deepEqual(sleeps, [50, 100]);

  // Exhausts all 4 attempts on persistent EBUSY and preserves error code
  sleeps.length = 0;
  let failAttempts = 0;
  const failResult = await deleteUploadedImage(fixture.imagePath, {
    unlink: async () => {
      failAttempts += 1;
      throw Object.assign(new Error("still busy"), { code: "EBUSY" });
    },
    sleep,
  });
  assert.deepEqual(failResult, { status: "failed", code: "EBUSY" });
  assert.equal(failAttempts, 4);
  assert.deepEqual(sleeps, [50, 100, 200]);

  // Unrelated error is not retried
  sleeps.length = 0;
  let accessAttempts = 0;
  const accessResult = await deleteUploadedImage(fixture.imagePath, {
    unlink: async () => {
      accessAttempts += 1;
      throw Object.assign(new Error("denied"), { code: "EACCES" });
    },
    sleep,
  });
  assert.deepEqual(accessResult, { status: "failed", code: "EACCES" });
  assert.equal(accessAttempts, 1);
  assert.deepEqual(sleeps, []);

  // Successful first attempt returns deleted with no delay
  sleeps.length = 0;
  let okAttempts = 0;
  const okResult = await deleteUploadedImage(fixture.imagePath, {
    unlink: async () => {
      okAttempts += 1;
    },
    sleep,
  });
  assert.deepEqual(okResult, { status: "deleted" });
  assert.equal(okAttempts, 1);
  assert.deepEqual(sleeps, []);
});

test("shared-image cleanup retains images referenced by either model", async () => {
  const fixture = createUploadPath(".png");
  const excludedRestaurantId = "restaurant-being-replaced";
  const excludedMenuItemId = "menu-being-replaced";
  let deleteCalls = 0;

  for (const [restaurantReference, menuReference] of [
    [{ _id: "other-restaurant" }, null],
    [null, { _id: "other-menu-item" }],
  ]) {
    const result = await cleanUploadedImage(fixture.imagePath, {
      restaurantModel: {
        exists: async (filter) => {
          assert.equal(filter.image, fixture.imagePath);
          assert.deepEqual(filter._id.$nin, [excludedRestaurantId]);
          return restaurantReference;
        },
      },
      menuItemModel: {
        exists: async (filter) => {
          assert.equal(filter.image, fixture.imagePath);
          assert.deepEqual(filter._id.$nin, [excludedMenuItemId]);
          return menuReference;
        },
      },
      excludeRestaurantIds: [excludedRestaurantId],
      excludeMenuItemIds: [excludedMenuItemId],
      deleteFile: async () => {
        deleteCalls += 1;
        return { status: "deleted" };
      },
    });
    assert.equal(result.status, "referenced");
  }

  assert.equal(deleteCalls, 0);
});

test("unreferenced image cleanup deletes once and reports cleanup failures", async () => {
  const fixture = createUploadPath(".webp");
  const unreferencedModels = {
    restaurantModel: { exists: async () => null },
    menuItemModel: { exists: async () => null },
  };

  await fs.mkdir(UPLOADS_DIRECTORY, { recursive: true });
  await fs.writeFile(fixture.filePath, Buffer.from("test image"));
  const deleted = await cleanUploadedImage(fixture.imagePath, unreferencedModels);
  assert.equal(deleted.status, "deleted");
  await assert.rejects(fs.access(fixture.filePath), { code: "ENOENT" });

  const failed = await cleanUploadedImage(fixture.imagePath, {
    ...unreferencedModels,
    deleteFile: async () => ({ status: "failed", code: "EACCES" }),
  });
  assert.equal(failed.status, "failed");

  let unsafeDeleteCalls = 0;
  const referenceCheckFailed = await cleanUploadedImage(fixture.imagePath, {
    restaurantModel: { exists: async () => null },
    menuItemModel: { exists: async () => {
      throw Object.assign(new Error("database unavailable"), { code: "ECONNRESET" });
    } },
    deleteFile: async () => {
      unsafeDeleteCalls += 1;
      return { status: "deleted" };
    },
  });
  assert.equal(referenceCheckFailed.status, "failed");
  assert.equal(referenceCheckFailed.reason, "reference-check");
  assert.equal(unsafeDeleteCalls, 0);
  await fs.unlink(fixture.filePath).catch(() => {});
});

test("Multer accepts configured image metadata and enforces the size limit", async (t) => {
  const app = express();
  app.post(
    "/upload",
    createImageUploadMiddleware("test"),
    (req, res) => res.status(200).json({ filename: req.file.filename })
  );

  const server = app.listen(0, "127.0.0.1");
  await new Promise((resolve, reject) => {
    server.once("listening", resolve);
    server.once("error", reject);
  });
  t.after(() => new Promise((resolve) => server.close(resolve)));

  const sendFile = (field, filename, mimeType, content) =>
    new Promise((resolve, reject) => {
      const boundary = `foodflow-${crypto.randomBytes(8).toString("hex")}`;
      const body = Buffer.concat([
        Buffer.from(
          `--${boundary}\r\nContent-Disposition: form-data; name="${field}"; filename="${filename}"\r\nContent-Type: ${mimeType}\r\n\r\n`
        ),
        content,
        Buffer.from(`\r\n--${boundary}--\r\n`),
      ]);
      const request = http.request(
        {
          hostname: "127.0.0.1",
          port: server.address().port,
          path: "/upload",
          method: "POST",
          headers: {
            "Content-Type": `multipart/form-data; boundary=${boundary}`,
            "Content-Length": body.length,
          },
        },
        (response) => {
          let responseBody = "";
          response.setEncoding("utf8");
          response.on("data", (chunk) => {
            responseBody += chunk;
          });
          response.on("end", () => {
            resolve({ status: response.statusCode, body: JSON.parse(responseBody) });
          });
        }
      );
      request.on("error", reject);
      request.end(body);
    });

  const accepted = await sendFile("image", "image.png", "image/png", await createImage("png"));
  assert.equal(accepted.status, 200);
  assert.match(accepted.body.filename, /^[a-f\d]{32}\.png$/);
  assert.equal(
    (await cleanupNewUploadedImage(`/uploads/${accepted.body.filename}`)).status,
    "deleted"
  );

  const unsupported = await sendFile("image", "image.gif", "image/gif", Buffer.from("x"));
  assert.equal(unsupported.status, 400);
  assert.match(unsupported.body.message, /Only JPG, JPEG, PNG, and WEBP/);

  const wrongField = await sendFile("file", "image.png", "image/png", await createImage("png"));
  assert.equal(wrongField.status, 400);
  assert.match(wrongField.body.message, /image field/);

  const oversized = await sendFile(
    "image",
    "large.png",
    "image/png",
    Buffer.alloc(5 * 1024 * 1024 + 1)
  );
  assert.equal(oversized.status, 413);
});

test("upload error middleware maps errors without exposing internals", () => {
  for (const [error, expectedStatus, expectedMessage] of [
    [
      Object.assign(new Error("too large"), { code: "LIMIT_FILE_SIZE" }),
      413,
      "Image files must not exceed 5 MB.",
    ],
    [
      Object.assign(new Error("Unexpected field"), { code: "LIMIT_UNEXPECTED_FILE" }),
      400,
      "Provide exactly one image in the image field.",
    ],
    [Object.assign(new Error("C:\\private\\upload.tmp"), { code: "EACCES" }), 500, "Unable to upload the restaurant image right now."],
  ]) {
    let fieldName;
    const middleware = createImageUploadMiddleware("restaurant", {
      single(field) {
        fieldName = field;
        return (_req, _res, callback) => callback(error);
      },
    });
    const response = {
      status(statusCode) {
        this.statusCode = statusCode;
        return this;
      },
      json(body) {
        this.body = body;
        return this;
      },
    };

    middleware({}, response, () => assert.fail("upload error must not continue"));
    assert.equal(fieldName, "image");
    assert.equal(response.statusCode, expectedStatus);
    assert.equal(response.body.message, expectedMessage);
    assert.doesNotMatch(JSON.stringify(response.body), /private|EACCES/);
  }
});

test("CSV escaping and formula protection include Unicode whitespace and controls", () => {
  assert.equal(escapeCsvField("a,b"), '"a,b"');
  assert.equal(escapeCsvField('say "hi"'), '"say ""hi"""');
  assert.equal(escapeCsvField("line one\nline two"), '"line one\nline two"');

  for (const value of [
    "=SUM(A1:A2)",
    "+1+1",
    "-1",
    "@command",
    "  =1+1",
    "\u00a0=1+1",
    "\u2003+1+1",
    "\ufeff-1",
    "\u0000@command",
    "\u200e=1+1",
  ]) {
    assert.equal(escapeCsvField(value), '"' + "'" + value + '"');
  }

  assert.equal(escapeCsvField("  ordinary"), '"  ordinary"');
  assert.equal(serializeCsvRow(["a", "b"]), '"a","b"\r\n');
});

test("CSV stream serializes rows lazily from an async cursor", async () => {
  let rowsRead = 0;
  const cursor = (async function* () {
    rowsRead += 1;
    yield { name: "First" };
    rowsRead += 1;
    yield { name: "Second" };
  })();
  const stream = createCsvStream(["Name"], cursor, (row) => [row.name]);

  assert.equal(rowsRead, 0);
  const chunks = [];
  for await (const chunk of stream) {
    chunks.push(chunk.toString());
  }
  assert.equal(rowsRead, 2);
  assert.equal(chunks.join(""), '"Name"\r\n"First"\r\n"Second"\r\n');
});

test("CSV stream surfaces cursor failures", async () => {
  const cursor = (async function* () {
    throw new Error("cursor failed");
  })();
  const stream = createCsvStream(["Name"], cursor, (row) => [row.name]);

  await assert.rejects(
    async () => {
      for await (const chunk of stream) {
        void chunk;
      }
    },
    /cursor failed/
  );
});

class TestResponse extends Writable {
  constructor() {
    super();
    this.headers = {};
    this.headersSent = false;
    this.statusCode = 200;
    this.body = "";
  }

  _write(chunk, encoding, callback) {
    this.headersSent = true;
    this.body += chunk.toString();
    callback();
  }

  status(statusCode) {
    this.statusCode = statusCode;
    return this;
  }

  setHeader(name, value) {
    this.headers[name] = value;
  }

  removeHeader(name) {
    delete this.headers[name];
  }

  json(body) {
    this.jsonBody = body;
    this.headersSent = true;
    this.end();
    return this;
  }
}

test("report cursor query errors return safe errors and close the cursor", async () => {
  let closeCalls = 0;
  const cursor = {
    next: async () => {
      throw new Error("database details must not escape");
    },
    close: async () => {
      closeCalls += 1;
    },
    async *[Symbol.asyncIterator]() {},
  };
  const response = new TestResponse();
  await streamReport(
    new EventEmitter(),
    response,
    cursor,
    ["Name"],
    (row) => [row.name],
    "test.csv",
    "Test"
  );

  assert.equal(response.statusCode, 500);
  assert.deepEqual(response.jsonBody, {
    message: "Unable to generate this report right now.",
  });
  assert.equal(closeCalls, 1);
});

test("client disconnect closes the report cursor before it can stream", async () => {
  const request = new EventEmitter();
  request.aborted = false;
  const response = new TestResponse();
  let resolveNext;
  let closeCalls = 0;
  const cursor = {
    next: () => new Promise((resolve) => {
      resolveNext = resolve;
    }),
    close: async () => {
      closeCalls += 1;
    },
    async *[Symbol.asyncIterator]() {},
  };

  const pending = streamReport(
    request,
    response,
    cursor,
    ["Name"],
    (row) => [row.name],
    "test.csv",
    "Test"
  );
  await new Promise((resolve) => setImmediate(resolve));
  request.aborted = true;
  request.emit("aborted");
  resolveNext({ name: "must not stream" });
  await pending;

  assert.equal(closeCalls, 1);
  assert.equal(response.headersSent, false);
  assert.equal(response.body, "");
});

test("report stream errors destroy the response and close the cursor", async () => {
  let closeCalls = 0;
  const cursor = {
    next: async () => ({ name: "first row" }),
    close: async () => {
      closeCalls += 1;
    },
    async *[Symbol.asyncIterator]() {
      throw new Error("cursor failed during streaming");
    },
  };
  const response = new TestResponse();
  const closed = new Promise((resolve) => response.once("close", resolve));

  await streamReport(
    new EventEmitter(),
    response,
    cursor,
    ["Name"],
    (row) => [row.name],
    "test.csv",
    "Test"
  );
  await closed;
  await new Promise((resolve) => setImmediate(resolve));

  assert.equal(response.destroyed, true);
  assert.equal(closeCalls, 1);
});

test("report and image upload routes require authentication and admin authorization", async () => {
  const { protect } = require("../middleware/authMiddleware");
  const reportRoutes = require("../routes/reportRoutes");
  const restaurantRoutes = require("../routes/restaurantRoutes");
  const menuRoutes = require("../routes/menuRoutes");
  const routeSources = await Promise.all(
    ["restaurantRoutes.js", "menuRoutes.js"].map((filename) =>
      fs.readFile(path.join(__dirname, "..", "routes", filename), "utf8")
    )
  );
  const uploadMiddlewareSource = await fs.readFile(
    path.join(__dirname, "..", "middleware", "imageUpload.js"),
    "utf8"
  );
  const serverSource = await fs.readFile(path.join(__dirname, "..", "server.js"), "utf8");

  for (const routeSource of routeSources) {
    assert.match(routeSource, /authorize\("admin"(?:, "restaurant_owner")?\)/);
    assert.match(routeSource, /validate\w+ImageId/);
    assert.match(routeSource, /upload\w+ImageFile/);
  }
  assert.match(uploadMiddlewareSource, /uploadMiddleware\.single\("image"\)/);
  assert.match(
    serverSource,
    /app\.use\("\/uploads", express\.static\(path\.join\(__dirname, "uploads"\)\)\)/
  );
  assert.match(serverSource, /app\.use\("\/api\/reports", reportRoutes\)/);

  const routeSets = [
    [reportRoutes, ["/restaurants", "/menu"]],
    [restaurantRoutes, ["/:id/image"]],
    [menuRoutes, ["/:id/image"]],
  ];

  for (const [router, paths] of routeSets) {
    for (const routePath of paths) {
      const layer = router.stack.find((entry) => entry.route && entry.route.path === routePath);
      assert.ok(layer, `route ${routePath} should be registered`);
      assert.equal(layer.route.stack[0].handle, protect);
      assert.equal(typeof layer.route.stack[1].handle, "function");
      const authorizeAdmin = layer.route.stack[1].handle;
      let nonAdminContinued = false;
      const denialResponse = {
        status(statusCode) {
          this.statusCode = statusCode;
          return this;
        },
        json(body) {
          this.body = body;
          return this;
        },
      };
      authorizeAdmin({ user: { role: "customer" } }, denialResponse, () => {
        nonAdminContinued = true;
      });
      assert.equal(nonAdminContinued, false);
      assert.equal(denialResponse.statusCode, 403);
      let adminContinued = false;
      authorizeAdmin({ user: { role: "admin" } }, {}, () => {
        adminContinued = true;
      });
      assert.equal(adminContinued, true);

      if (routePath === "/:id/image") {
        assert.match(layer.route.stack[2].handle.name, /validate.*ImageId/);
        assert.match(layer.route.stack[3].handle.name, /authorize.*ImageManage/);
        assert.match(layer.route.stack[4].handle.name, /uploadImageFile/);
      }
    }
  }

  assert.deepEqual(Object.keys(ALLOWED_IMAGE_TYPES).sort(), [
    ".jpeg",
    ".jpg",
    ".png",
    ".webp",
  ]);
});
