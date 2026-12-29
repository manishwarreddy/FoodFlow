# FoodFlow frontend

FoodFlow is a responsive React, TypeScript, and Vite application for restaurant discovery and admin operations.

## Run locally

1. Install dependencies with `npm install`.
2. Copy `.env.example` to `.env.local` if you want to customize the API connection.
3. Start the backend on port 5000, then run `npm run dev`.
4. Open the local URL printed by Vite (normally `http://localhost:5173`).

The default `VITE_API_BASE_URL=/api` uses the Vite development proxy. The proxy forwards `/api` and `/uploads` to `VITE_API_PROXY_TARGET`, defaulting to `http://127.0.0.1:5000`. This avoids browser CORS restrictions without changing the backend. For production, configure a same-origin reverse proxy or an API origin that permits the frontend origin; the existing backend does not configure CORS.

Do not put credentials or server secrets in `VITE_*` variables. Vite embeds these values into browser-visible assets.

## Existing backend integration

| Capability | Existing endpoint | Access |
| --- | --- | --- |
| Register and sign in | `POST /api/auth/register`, `POST /api/auth/login` | Public |
| Restaurant discovery/details | `GET /api/restaurants`, `GET /api/restaurants/:id` | Public; active records |
| Menu browsing | `GET /api/menu?restaurantId=...` | Public; available items |
| Customer profile | `GET /api/users/profile`, `GET /api/users/:id`, `PUT /api/users/:id` | Bearer JWT; own profile or admin |
| Restaurant management/image | `POST`, `PUT`, `DELETE /api/restaurants/:id`; `POST /api/restaurants/:id/image` | Admin |
| Menu management/image | `POST`, `PUT`, `DELETE /api/menu/:id`; `POST /api/menu/:id/image` | Admin |
| Customer accounts | `GET /api/users`, `DELETE /api/users/:id` | Admin; list contains customers |
| CSV exports | `GET /api/reports/restaurants`, `GET /api/reports/menu` | Admin |

The JWT is kept in `sessionStorage` for the current tab and sent as a Bearer token. The local cart is client-side only; FoodFlow currently has no order, checkout, delivery, or payment API, so the frontend does not claim to place orders.

## Current backend limitations reflected in the UI

- The supported roles are `customer` and `admin`; there is no restaurant-owner role. Restaurant and menu management is therefore presented as an admin workspace, not a separate restaurant account dashboard.
- Restaurant discovery returns active restaurants. Menu browsing returns available items. The corresponding list APIs do not provide admin filters for inactive/hidden records, so those records cannot be reliably reloaded into the management lists.
- Customer administration can list and delete customers, but the backend has no role-management endpoint and does not list administrator accounts.
- Menu prices have no currency field; the UI displays amounts without assuming a currency.
- No sales analytics, password reset, order history, or server-side cart is available.
