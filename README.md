# FoodFlow — Food Ordering & Restaurant Management System

A full-stack food ordering and restaurant management platform built with **Node.js, Express.js, MongoDB Atlas, Mongoose, React, TypeScript, Vite, and Tailwind CSS**.

---

## 1. Technology Stack

**Backend (`backend/`)**
- Node.js & Express.js (REST API)
- MongoDB Atlas & Mongoose (ODM, indexes, transactions, aggregations)
- JWT (`jsonwebtoken`, HS256) & `bcryptjs` (cost factor 12)
- Role-based authorization (`customer`, `restaurant_owner`, `admin`)
- `multer` & `sharp` (multipart image uploads, in-memory Buffer decoding, format/size/pixel validation)
- Node.js Streams (lazy cursor-based CSV report exports with formula-injection protection)
- `helmet`, `express-rate-limit`, and explicit CORS allowlisting

**Frontend (`frontend/`)**
- React 19, TypeScript, Vite
- Tailwind CSS v4
- React Router DOM
- Lucide React, Framer Motion, Recharts
- `Intl.NumberFormat("en-IN", { style: "currency", currency: "INR" })`

---

## 2. Project Structure

```text
foodflow/
├── backend/
│   ├── config/
│   │   ├── db.js              # MongoDB Atlas connection (with DNS SRV override)
│   │   ├── loadEnv.js         # Loads .env only when --env-file is not passed
│   │   └── upload.js          # Multer disk storage, MIME/extension filter, 5 MB limit
│   ├── controllers/           # Route handlers & business logic
│   │   ├── analyticsController.js
│   │   ├── authController.js
│   │   ├── menuController.js
│   │   ├── orderController.js
│   │   ├── promotionController.js
│   │   ├── reportController.js
│   │   ├── restaurantController.js
│   │   └── userController.js
│   ├── middleware/
│   │   ├── authMiddleware.js  # protect, optionalProtect, authorize
│   │   ├── corsConfig.js      # Strict CORS allowlist
│   │   ├── imageUpload.js     # Multer wrapper with safe HTTP error mapping
│   │   └── rateLimiters.js    # Rate limiting for login, register, promo validation
│   ├── models/                # Mongoose schemas & indexes
│   │   ├── MenuItem.js
│   │   ├── Order.js
│   │   ├── Promotion.js
│   │   ├── Restaurant.js
│   │   └── User.js
│   ├── routes/                # Express routers mounted under /api/*
│   ├── test/
│   │   ├── phase2.test.js
│   │   ├── phase7.test.js
│   │   ├── phase7.integration.test.js
│   │   └── security.test.js
│   ├── utils/
│   │   ├── csv.js             # Escaping, formula protection, streaming serializer
│   │   ├── orderRules.js      # Pricing, promotion eval, status transitions
│   │   ├── ownership.js       # Restaurant ownership authorization helpers
│   │   └── uploadedImages.js  # Buffer-based Sharp validation & retry cleanup
│   ├── uploads/               # Generated uploaded image files
│   ├── server.js              # Express app, security middleware, index init, startup
│   └── package.json
└── frontend/
    ├── src/
    │   ├── components/        # Reusable UI, layouts, ImageUploader, ProtectedRoute
    │   ├── lib/               # API client, Auth/Cart/Toast contexts, INR formatter
    │   ├── pages/             # Customer, Auth, Checkout, Orders, Admin, Owner pages
    │   ├── App.tsx
    │   ├── types.ts
    │   └── index.css
    ├── vite.config.ts
    └── package.json
```

---

## 3. Environment Variables (Names Only)

Never commit `.env` or `.env.integration` files.

**Backend (`backend/.env` or `backend/.env.integration`)**
- `PORT` — HTTP server port (defaults to `5000`)
- `MONGODB_URI` — MongoDB Atlas connection string (`foodflow_test` for integration tests)
- `JWT_SECRET` — Random secret string (minimum 32 characters)
- `CORS_ORIGIN` — Comma-separated allowed frontend origins (required in production)
- `NODE_ENV` — `development` or `production`

**Frontend (`frontend/.env`, optional)**
- `VITE_API_BASE_URL` — API base URL (defaults to `/api` via Vite proxy)
- `VITE_API_PROXY_TARGET` — Backend proxy target in dev (defaults to `http://127.0.0.1:5000`)

---

## 4. Setup & Startup

### Install dependencies
```powershell
cd backend
npm install

cd ..\frontend
npm install
```

### Start backend
```powershell
cd backend
npm run dev
```
The backend connects to MongoDB Atlas, initializes indexes (`User`, `Promotion`, `Order`), and listens on `http://localhost:5000`.

### Start frontend
```powershell
cd frontend
npm run dev
```
Open `http://localhost:5173`. Vite proxies `/api` and `/uploads` to `http://127.0.0.1:5000`.

---

## 5. API Endpoints

| Group | Method & Path | Access | Description |
| --- | --- | --- | --- |
| Health | `GET /` | Public | API status check |
| Auth | `POST /api/auth/register` | Public (rate-limited) | Register customer account |
| Auth | `POST /api/auth/login` | Public (rate-limited) | Authenticate & issue JWT |
| Users | `GET /api/users/profile` | Authenticated | Current user profile |
| Users | `GET /api/users` | Admin | Paginated users (`?role=`) |
| Users | `GET /api/users/:id` | Self / Admin | View user profile |
| Users | `PUT /api/users/:id` | Self / Admin | Update name/email |
| Users | `PUT /api/users/:id/role` | Admin | Toggle `customer` / `restaurant_owner` |
| Users | `DELETE /api/users/:id` | Admin | Delete non-self user |
| Restaurants | `GET /api/restaurants` | Public / Optional Auth | Active kitchens (`?includeInactive=true` admin, `?mine=true` owner) |
| Restaurants | `GET /api/restaurants/:id` | Public / Optional Auth | Kitchen details |
| Restaurants | `POST /api/restaurants` | Admin | Create restaurant |
| Restaurants | `PUT /api/restaurants/:id` | Admin / Owner | Update restaurant profile |
| Restaurants | `POST /api/restaurants/:id/image` | Admin / Owner | Upload restaurant image (`image` field) |
| Restaurants | `DELETE /api/restaurants/:id` | Admin | Cascade delete restaurant + menu + images |
| Menu | `GET /api/menu?restaurantId=` | Public / Optional Auth | List dishes (`?includeUnavailable=true` admin/owner) |
| Menu | `GET /api/menu/:id` | Public / Optional Auth | Single dish details |
| Menu | `POST /api/menu` | Admin / Owner | Create menu item |
| Menu | `PUT /api/menu/:id` | Admin / Owner | Update menu item |
| Menu | `POST /api/menu/:id/image` | Admin / Owner | Upload dish image (`image` field) |
| Menu | `DELETE /api/menu/:id` | Admin / Owner | Delete dish + unreferenced image |
| Promotions | `GET /api/promotions` | Public / Optional Auth | Active promotions (`?includeAll=true` admin) |
| Promotions | `GET /api/promotions/:id` | Public / Optional Auth | Single promotion |
| Promotions | `POST /api/promotions/validate` | Authenticated (rate-limited) | Preview promo code |
| Promotions | `POST/PUT/DELETE /api/promotions` | Admin | Manage promotions |
| Orders | `POST /api/orders` | Authenticated | Place COD order (transactional, DB prices) |
| Orders | `GET /api/orders/my-orders` | Authenticated | Customer order history |
| Orders | `GET /api/orders` | Admin / Owner | Filtered & paginated orders |
| Orders | `GET /api/orders/:id` | Customer / Owner / Admin | Order details |
| Orders | `PUT /api/orders/:id/status` | Admin / Owner | Valid status transitions |
| Orders | `POST /api/orders/:id/cancel` | Customer / Owner / Admin | Cancel order per rules |
| Analytics | `GET /api/analytics/admin` | Admin | Revenue, status counts, top items, restaurant performance |
| Analytics | `GET /api/analytics/owner` | Owner | Owner-scoped daily/monthly sales & top dishes |
| Reports | `GET /api/reports/restaurants` | Admin | Streamed `restaurants.csv` |
| Reports | `GET /api/reports/menu` | Admin | Streamed `menu.csv` |

---

## 6. Security Measures

- **Authentication**: `bcryptjs` (cost 12), HS256 JWT with secret ≥ 32 chars, strict `-password` projection.
- **Authorization**: Middleware guards (`protect`, `authorize`) + ownership checks (`canManageRestaurant`) including pre-upload checks before Multer writes to disk.
- **Order & Promo Integrity**: All prices, subtotals, discounts, and totals are calculated strictly from MongoDB records inside a transaction. Cash on Delivery is the only payment method; no card data is stored.
- **Image Uploads**: Extension + MIME allowlist (JPG/JPEG/PNG/WEBP), 5 MiB limit, in-memory `Buffer` decoding via `sharp` (`sharp.cache(false)`, 40M pixel limit, `failOn: "warning"`, multi-page rejection), reference-aware cleanup with bounded retry on `EBUSY`/`EPERM`.
- **CSV Reports**: Streaming via MongoDB cursor with RFC quoting and formula-injection neutralization (including leading Unicode whitespace/control characters).
- **HTTP Hardening**: `helmet` (with `crossOriginResourcePolicy: "cross-origin"` for `/uploads`), strict CORS allowlist, `express-rate-limit` on auth/promo validation routes (`trust proxy` disabled by default), `1mb` JSON body limit, safe global error handler hiding stack traces.
- **Environment Isolation**: `config/loadEnv.js` skips `dotenv.config()` whenever Node is launched with `--env-file`.

---

## 7. Testing Commands

```powershell
# Backend unit & security tests
cd backend
npm test

# Backend production dependency audit
npm audit --omit=dev

# Isolated live Phase 7 integration suite (requires dedicated foodflow_test DB)
# Terminal 1: node --env-file=.env.integration server.js
# Terminal 2:
$env:FOODFLOW_PHASE7_INTEGRATION="1"
$env:FOODFLOW_PHASE7_ALLOW_TEST_WRITES="1"
npm run test:integration

# Frontend lint & production build
cd ..\frontend
npm run lint
npm run build
```

---

## 8. Viva Quick Guide — Key Backend Modules

- **`server.js`**: Configures Helmet, CORS, JSON limits, static `/uploads`, route mounting, global error handler, startup env validation, and initializes `User`, `Promotion`, and `Order` indexes before listening.
- **`config/loadEnv.js` & `config/db.js`**: Ensures `.env.integration` stays isolated when `--env-file` is used and connects cleanly to MongoDB Atlas (with Google DNS SRV fallback).
- **`middleware/authMiddleware.js`**: Implements `protect` (mandatory JWT verification), `optionalProtect` (elevated context for public GETs when valid token is present), and `authorize(...)` (RBAC).
- **`utils/ownership.js`**: Prevents IDOR/cross-owner access for `restaurant_owner` accounts.
- **`utils/orderRules.js`**: Pure functions for DB-price order calculation, duplicate-item aggregation, promotion discount caps/dates/scope, status transition matrix, and cancellation rules.
- **`utils/uploadedImages.js`**: In-memory `Buffer` decoding with `sharp`, strict generated-filename path resolution, dual-model reference checking, and bounded retry cleanup for Windows `EBUSY`/`EPERM`.
- **`utils/csv.js` & `controllers/reportController.js`**: Lazy async-generator CSV streaming from MongoDB cursors with proper disconnect cleanup and formula-injection protection.
- **`models/Promotion.js`**: MongoDB-compatible unique partial index (`{ code: { $type: "string" } }`) with code normalization converting blank/whitespace-only codes to `null`.
- **`controllers/analyticsController.js`**: MongoDB aggregation pipelines counting revenue exclusively from `Delivered` orders and scoping owner analytics strictly to owned restaurants.
