const Restaurant = require("../models/Restaurant");
const MenuItem = require("../models/MenuItem");
const { createCsvStream } = require("../utils/csv");

const RESTAURANT_HEADERS = [
  "Restaurant ID",
  "Name",
  "Description",
  "Cuisine",
  "Address",
  "Active",
  "Created At",
  "Updated At",
];
const MENU_HEADERS = [
  "Menu Item ID",
  "Restaurant ID",
  "Restaurant Name",
  "Restaurant Cuisine",
  "Name",
  "Description",
  "Price",
  "Category",
  "Available",
  "Created At",
  "Updated At",
];

const toIsoString = (value) =>
  value instanceof Date ? value.toISOString() : value || "";

const handleReportStreamError = (_error, req, res, stream, closeCursor, label) => {
  void closeCursor();
  console.error(`${label} CSV report stream failed.`);

  if (req.aborted || res.destroyed) {
    return;
  }

  if (!res.headersSent) {
    stream.unpipe(res);
    res.removeHeader("Content-Type");
    res.removeHeader("Content-Disposition");
    res.removeHeader("Cache-Control");
    return res
      .status(500)
      .json({ message: "Unable to generate this report right now." });
  }

  stream.destroy();
  return res.destroy();
};

const streamReport = async (req, res, cursor, headers, mapRow, filename, label) => {
  let cursorClosed = false;
  let disconnected = false;
  let csvStream;
  const closeCursor = async () => {
    if (cursorClosed) {
      return;
    }
    cursorClosed = true;
    try {
      await cursor.close();
    } catch (error) {
      console.error(`${label} CSV cursor cleanup failed.`);
    }
  };
  const abortReport = () => {
    disconnected = true;
    if (csvStream) {
      csvStream.destroy();
    }
    void closeCursor();
  };
  req.once("aborted", abortReport);
  res.once("close", () => {
    if (!res.writableEnded) {
      abortReport();
    }
  });
  res.once("error", abortReport);

  let firstDocument;
  try {
    firstDocument = await cursor.next();
  } catch (error) {
    await closeCursor();
    if (disconnected || res.destroyed) {
      return;
    }
    console.error(`${label} CSV report query failed.`);
    return res
      .status(500)
      .json({ message: "Unable to generate this report right now." });
  }

  if (disconnected || res.destroyed) {
    await closeCursor();
    return;
  }

  const documents = (async function* () {
    if (firstDocument) {
      yield firstDocument;
    }
    for await (const document of cursor) {
      yield document;
    }
  })();
  csvStream = createCsvStream(headers, documents, mapRow);

  res.status(200);
  res.setHeader("Content-Type", "text/csv; charset=utf-8");
  res.setHeader("Content-Disposition", `attachment; filename="${filename}"`);
  res.setHeader("Cache-Control", "no-store");

  csvStream.once("end", () => {
    void closeCursor();
  });
  csvStream.once("error", (error) => {
    handleReportStreamError(error, req, res, csvStream, closeCursor, label);
  });
  csvStream.pipe(res);
};

const exportRestaurants = async (req, res) => {
  let cursor;
  try {
    cursor = Restaurant.find({})
      .select("_id name description cuisine address isActive createdAt updatedAt")
      .lean()
      .cursor({ batchSize: 100 });

    return await streamReport(
      req,
      res,
      cursor,
      RESTAURANT_HEADERS,
      (restaurant) => [
        restaurant._id.toString(),
        restaurant.name,
        restaurant.description,
        restaurant.cuisine,
        restaurant.address,
        restaurant.isActive,
        toIsoString(restaurant.createdAt),
        toIsoString(restaurant.updatedAt),
      ],
      "restaurants.csv",
      "Restaurant"
    );
  } catch (error) {
    if (cursor) {
      try {
        await cursor.close();
      } catch (closeError) {
        console.error("Restaurant CSV cursor cleanup failed.");
      }
    }
    console.error("Restaurant CSV report setup failed.");
    if (!res.headersSent && !res.destroyed) {
      return res
        .status(500)
        .json({ message: "Unable to generate this report right now." });
    }
    return res.destroy();
  }
};

const exportMenu = async (req, res) => {
  let cursor;
  try {
    cursor = MenuItem.find({})
      .select(
        "_id restaurant name description price category isAvailable createdAt updatedAt"
      )
      .populate({ path: "restaurant", select: "name cuisine" })
      .lean()
      .cursor({ batchSize: 100 });

    return await streamReport(
      req,
      res,
      cursor,
      MENU_HEADERS,
      (menuItem) => [
        menuItem._id.toString(),
        menuItem.restaurant ? menuItem.restaurant._id.toString() : "",
        menuItem.restaurant ? menuItem.restaurant.name : "",
        menuItem.restaurant ? menuItem.restaurant.cuisine : "",
        menuItem.name,
        menuItem.description,
        menuItem.price,
        menuItem.category,
        menuItem.isAvailable,
        toIsoString(menuItem.createdAt),
        toIsoString(menuItem.updatedAt),
      ],
      "menu.csv",
      "Menu"
    );
  } catch (error) {
    if (cursor) {
      try {
        await cursor.close();
      } catch (closeError) {
        console.error("Menu CSV cursor cleanup failed.");
      }
    }
    console.error("Menu CSV report setup failed.");
    if (!res.headersSent && !res.destroyed) {
      return res
        .status(500)
        .json({ message: "Unable to generate this report right now." });
    }
    return res.destroy();
  }
};

module.exports = { exportMenu, exportRestaurants, streamReport };
