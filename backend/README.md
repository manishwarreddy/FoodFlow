# FoodFlow backend

## Image upload validation

Uploads are limited to 5 MiB and the JPG, JPEG, PNG, and WEBP formats.
`sharp` is installed at version 0.35.6 (dependency range `^0.35.6`) and is
used to decode and resize each uploaded image to 1-by-1 before it is accepted.
Decoding fails on warnings, reads sequentially, and is capped at 40 million
input pixels; multi-page images are rejected. This bounds decoder work while
checking image content beyond its filename, MIME type, or signature.

Uploaded file operations use asynchronous filesystem APIs. Existing-image
cleanup checks both restaurant and menu item references and retains the file
if those checks fail.

## Phase 7 live integration tests

The live suite is separate from the unit suite and targets only
`http://127.0.0.1:5000`. `npm test` runs only the existing unit suite. Run the
live suite with `npm run test:integration` after setting
both `FOODFLOW_PHASE7_INTEGRATION=1` and
`FOODFLOW_PHASE7_ALLOW_TEST_WRITES=1`. It fails closed unless MongoDB points
to the dedicated integration-test database, creates uniquely identified
fixtures, and removes only the IDs and upload paths created by that run.
Checks requiring a live database outage are explicitly marked NOT RUN.

## Phase 2 features

- **Currency**: Backend prices are stored as numbers and currently represent **INR**. The frontend formats all monetary values with `Intl.NumberFormat("en-IN", { style: "currency", currency: "INR" })`.
- **Roles**: `customer` (default on registration), `restaurant_owner` (scoped to assigned restaurants via `Restaurant.owner`), and `admin` (full access). Admins can assign/revoke `restaurant_owner` via `PUT /api/users/:id/role`.
- **Orders (`/api/orders`)**:
  - `POST /api/orders` — Places a Cash on Delivery order using a MongoDB transaction; recalculates all prices, subtotals, discounts, and totals strictly from database records.
  - `GET /api/orders/my-orders` — Authenticated customer's paginated order history.
  - `GET /api/orders/:id` — Authorized order details (customer owner, restaurant owner, or admin).
  - `GET /api/orders` — Admin (all orders) or `restaurant_owner` (own restaurants only) with pagination and `status` / `restaurantId` filters.
  - `PUT /api/orders/:id/status` — Admin or restaurant owner status updates enforcing valid transitions (`Pending` → `Confirmed` → `Preparing` → `Out for delivery` → `Delivered`, or `Cancelled`).
  - `POST /api/orders/:id/cancel` — Customer cancellation allowed only for `Pending` / `Confirmed` orders; admins and owners can cancel non-delivered orders.
- **Promotions (`/api/promotions`)**:
  - `GET /api/promotions` & `GET /api/promotions/:id` — Public active, non-expired promotions (admins can pass `?includeAll=true`).
  - `POST /api/promotions/validate` — Authenticated code validation preview.
  - `POST`, `PUT`, `DELETE /api/promotions` — Admin-only CRUD.
- **Sales Analytics (`/api/analytics`)**:
  - `GET /api/analytics/admin` — Admin-only MongoDB aggregations (revenue from `Delivered` orders only, status breakdown, daily revenue, top items, restaurant performance).
  - `GET /api/analytics/owner` — Owner-scoped aggregations (daily and monthly sales, status counts, top dishes).
- **Tests**: `npm test` runs both `test/phase7.test.js` and `test/phase2.test.js`.
