# SwiftRoute Logistics REST API

A production-style backend REST API for a logistics and parcel delivery startup built with **Node.js**, **Express.js**, and **MongoDB (Mongoose)** following a clean **MVC architecture**. Customers can register, estimate shipping quotes, book parcels (with optional Cash on Delivery), track shipments publicly without exposing personal data, and cancel pending bookings. Admins manage the entire delivery lifecycle, view real-time MongoDB aggregation analytics, dispatch riders, verify OTP Proof-of-Delivery, and settle COD payouts.

> **Live API URL:** [https://assignment-tan-three.vercel.app](https://assignment-tan-three.vercel.app)
> **Postman Collection:** [postman/SwiftRoute_Logistics_API.postman_collection.json](postman/SwiftRoute_Logistics_API.postman_collection.json)

---

## 1. Product Vision & Unique Backend Features

Courier platforms like **TCS**, **Leopards**, and **DHL** succeed or fail on three operational pillars: accurate pricing transparency, reliable last-mile accountability, and fast Cash on Delivery (COD) reconciliation for e-commerce merchants.

SwiftRoute solves those real-world logistics pain points with **three integrated backend features** beyond basic CRUD:

### A. Cash on Delivery (COD) Lifecycle & Settlement Ledger
E-commerce merchants often struggle to tell whether a courier has collected cash or remitted it.
- Every shipment tracks an explicit `cod` subdocument: `enabled`, `amount`, `fee`, `settlementStatus` (`N/A` → `Pending Collection` → `Collected` → `Settled`), `collectedAt`, `settledAt`, and `settlementReference`.
- COD handling fees (`max(50 PKR, 2% of codAmount)`) are computed strictly **server-side** and recorded in `pricingBreakdown`.
- Transitioning a shipment to `Delivered` (directly or via OTP verification) automatically moves COD from `Pending Collection` to `Collected`.
- Admins reconcile payouts via `GET /api/admin/cod/pending` and `PATCH /api/admin/shipments/:id/cod-settle` with an immutable audit reference logged to `history`.

### B. Rider Fleet Management & Assignment Dispatch
Real couriers assign parcels to city-based riders rather than updating statuses in a vacuum.
- Dedicated `Rider` collection (`name`, `phone`, `vehicleType`, `vehicleNumber`, `city`, `status`, `activeShipmentsCount`, `totalDelivered`).
- `PATCH /api/admin/shipments/:id/assign-rider` validates rider availability, automatically handles reassignments (decrementing the previous rider's active count), updates rider status to `On Delivery`, and writes an audit note to `history`.
- Marking a shipment `Delivered` or `Cancelled` automatically decrements `activeShipmentsCount`, increments `totalDelivered` (on delivery), and frees the rider back to `Available`.

### C. OTP Proof-of-Delivery (PoD) Verification
Fake "Delivered" scans are one of the biggest complaints in parcel delivery.
- Moving a shipment to `Out for Delivery` automatically generates a cryptographically random 6-digit OTP (`crypto.randomInt`).
- Only its **SHA-256 hash** (`deliveryOtp.codeHash` with `select: false`), expiry timestamp, and attempt counter are persisted — plaintext OTPs are never stored in MongoDB.
- Verification (`POST /api/admin/shipments/:id/verify-otp`) uses constant-time comparison (`crypto.timingSafeEqual`), enforces expiry and a max attempt limit (`OTP_MAX_ATTEMPTS`, default `5`), marks the shipment `Delivered`, settles COD to `Collected`, updates rider stats, and writes a tamper-evident PoD entry to `history`.

### Database Design Decisions
- **Embedded `history` array** on `Shipment`: Each status update, rider assignment, OTP dispatch, and COD settlement appends an entry atomically inside the shipment document — keeping tracking timeline reads to a single indexed query.
- **Embedded `pricingBreakdown` snapshot**: Stores the exact rate-card inputs and output at booking time so future tariff changes never corrupt historical invoices or revenue reports.
- **Referenced `user` and `assignedRider` ObjectIds**: Avoids duplicating mutable user/rider profiles across thousands of shipments while enabling clean `.populate()` joins.
- **Sensitive field protection**: `User.password` and `Shipment.deliveryOtp.codeHash` use `select: false`, and public tracking (`GET /api/shipments/track/:trackingId`) projects only city names, status, and timeline — never exposing phone numbers, street addresses, or emails.
- **Strategic Indexes**: Unique indexes on `User.email`, `Rider.phone`, `Shipment.trackingId`; compound indexes on `{ city, status }` (riders) and `{ 'cod.enabled', 'cod.settlementStatus' }` (COD ledger).

---

## 2. Tech Stack & Security

| Layer | Technology |
| :--- | :--- |
| Runtime & Framework | Node.js + Express.js (JavaScript) |
| Database & ODM | MongoDB + Mongoose |
| Authentication | JWT (`jsonwebtoken`) via `Authorization: Bearer <token>` header or HTTP-only cookie |
| Password Hashing | `bcryptjs` (10 salt rounds in Mongoose `pre('save')` hook) |
| Input Validation | `zod` (strict schemas stripping unexpected client fields like `price` or `role`) |
| Security & Ops | `helmet`, `cors`, `express-rate-limit`, `cookie-parser`, `morgan` |
| Testing | Postman Collection (`v2.1`) + automated integration test script (`npm test`) |

---

## 3. Folder Structure (MVC Pattern)

```text
├── api/
│   └── index.js                # Vercel serverless adapter
├── postman/
│   └── SwiftRoute_Logistics_API.postman_collection.json
├── src/
│   ├── config/
│   │   └── db.js               # Mongoose connection (cached for serverless)
│   ├── controllers/
│   │   ├── adminController.js  # Stats aggregation, status, OTP PoD, COD ledger
│   │   ├── authController.js   # Register, login, logout, profile
│   │   ├── riderController.js  # Fleet CRUD
│   │   └── shipmentController.js # Quote, track, create, my-shipments, cancel
│   ├── middleware/
│   │   ├── authMiddleware.js   # protect (JWT) & authorize (RBAC)
│   │   ├── errorMiddleware.js  # 404 + global JSON error handler
│   │   └── validate.js         # Zod request validation middleware
│   ├── models/
│   │   ├── Rider.js            # Delivery riders fleet schema
│   │   ├── Shipment.js         # Shipment, COD, OTP & audit history schema
│   │   └── User.js             # User schema with bcryptjs hashing
│   ├── routes/
│   │   ├── adminRoutes.js      # /api/admin/*
│   │   ├── authRoutes.js       # /api/auth/*
│   │   └── shipmentRoutes.js   # /api/shipments/*
│   ├── utils/
│   │   ├── ApiError.js
│   │   ├── asyncHandler.js
│   │   ├── generateToken.js
│   │   ├── generateTrackingId.js
│   │   ├── otp.js
│   │   ├── priceCalculator.js
│   │   └── seed.js             # Idempotent demo data seeder
│   ├── validators/
│   │   ├── adminValidator.js
│   │   ├── authValidator.js
│   │   ├── riderValidator.js
│   │   └── shipmentValidator.js
│   ├── app.js                  # Express app & middleware pipeline
│   └── server.js               # Entry point (connect DB & listen)
├── tests/
│   └── api.test.js             # Unit & validation smoke tests
├── .env.example
├── package.json
├── vercel.json
└── README.md
```

---

## 4. Setup & Running Locally

### Prerequisites
- Node.js `>= 18`
- MongoDB Atlas URI or local MongoDB server

### Steps

1. **Install dependencies**
   ```bash
   npm install
   ```

2. **Configure environment variables**
   Copy `.env.example` to `.env` and fill in your MongoDB URI and JWT secret:
   ```bash
   cp .env.example .env
   ```

   | Variable | Description | Example |
   | :--- | :--- | :--- |
   | `NODE_ENV` | `development` or `production` | `development` |
   | `PORT` | HTTP server port | `5000` |
   | `MONGO_URI` | MongoDB connection string | `mongodb+srv://...` |
   | `JWT_SECRET` | Secret used to sign JWT tokens | `change-me-32+chars` |
   | `JWT_EXPIRES_IN` | Token lifetime | `7d` |
   | `CORS_ORIGIN` | Allowed origins (comma-separated) | `*` |
   | `RATE_LIMIT_WINDOW_MS` | Rate-limit window in ms | `900000` |
   | `RATE_LIMIT_MAX` | Max `/api` requests per window | `100` |
   | `AUTH_RATE_LIMIT_MAX` | Max `/api/auth` requests per window | `20` |
   | `EXPOSE_DEMO_OTP` | Echo OTP once in dispatch response for demos (`false` in prod) | `true` |
   | `OTP_EXPIRY_MINUTES` | Delivery OTP lifetime | `1440` |
   | `OTP_MAX_ATTEMPTS` | Max invalid OTP attempts before lockout | `5` |

3. **Seed demo data (optional but recommended)**
   ```bash
   npm run seed
   ```
   Creates demo Admin & Customer users, 3 riders (Karachi, Lahore, Islamabad), and 6 shipments spanning every status (`Pending`, `In Transit`, `Out for Delivery`, `Delivered`, `Cancelled`) plus COD states.

4. **Start the server**
   ```bash
   npm run dev     # Development with nodemon
   npm start       # Production
   ```

5. **Run automated checks**
   ```bash
   npm test
   ```

---

## 5. Seeded / Demo Credentials

| Role | Email | Password |
| :--- | :--- | :--- |
| **Admin** | `admin@swiftroute.io` | `Admin@1234` |
| **Customer** | `customer@swiftroute.io` | `Customer@1234` |

**Seeded Public Tracking IDs:**
- `TRK-100101` — Delivered (Express, COD Settled)
- `TRK-100102` — Delivered (Standard, COD Collected)
- `TRK-100103` — Out for Delivery (Express, OTP pending)
- `TRK-100104` — In Transit (Standard, COD Pending Collection)
- `TRK-100105` — Pending (Standard, cancellable)
- `TRK-100106` — Cancelled

---

## 6. Server-Side Pricing Formula

All prices are computed exclusively on the server (`src/utils/priceCalculator.js`); any client-sent `price`, `trackingId`, or `status` is stripped by Zod validation.

```text
billedWeightKg   = ceil(weightKg)
baseFee          = 200 PKR
weightCharge     = billedWeightKg * 120 PKR
intercityFee     = 100 PKR (if senderCity != receiverCity) else 0 PKR
multiplier       = Standard: 1.0 | Express: 1.6
shippingSubtotal = round((baseFee + weightCharge + intercityFee) * multiplier)
codFee           = cod.enabled ? max(50, round(cod.amount * 0.02)) : 0
totalPrice       = shippingSubtotal + codFee
```

---

## 7. API Reference

All errors return a consistent JSON structure:
```json
{
  "success": false,
  "message": "Clear error description",
  "errors": [{ "field": "packageDetails.weightKg", "message": "Weight must be at least 0.1 kg" }]
}
```
(`stack` is included only when `NODE_ENV !== "production"`.)

### System Endpoints
- `GET /` — API metadata & endpoint map
- `GET /api/health` — Server uptime & MongoDB connection state

### Auth Endpoints (`/api/auth`)

| Method | Endpoint | Access | Description |
| :--- | :--- | :--- | :--- |
| `POST` | `/api/auth/register` | Public | Register a new customer (role forced to `customer`), return JWT |
| `POST` | `/api/auth/login` | Public | Authenticate email/password, return JWT + HTTP-only cookie |
| `POST` | `/api/auth/logout` | Private | Clear authentication cookie |
| `GET` | `/api/auth/me` | Private | Return logged-in user profile |

#### `POST /api/auth/register`
Request:
```json
{
  "name": "Ali Raza",
  "email": "ali.raza@example.com",
  "password": "StrongPass@123",
  "phone": "+92-300-9876543"
}
```
Response (`201 Created`):
```json
{
  "success": true,
  "message": "Account registered successfully",
  "token": "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...",
  "user": {
    "id": "676a1f2c9b4d3e0012ab3456",
    "name": "Ali Raza",
    "email": "ali.raza@example.com",
    "phone": "+92-300-9876543",
    "role": "customer",
    "createdAt": "2026-12-26T11:00:00.000Z"
  }
}
```

### Shipment Endpoints (`/api/shipments`)

| Method | Endpoint | Access | Description |
| :--- | :--- | :--- | :--- |
| `POST` | `/api/shipments/quote` | Public | Instant server-side rate-card quote |
| `GET` | `/api/shipments/track/:trackingId` | Public | Public status & timeline (hides phone, address, email) |
| `POST` | `/api/shipments` | Private | Book a parcel (auto price, tracking ID, history entry) |
| `GET` | `/api/shipments/my-shipments` | Private | Own shipments (`?status=`, `?page=`, `?limit=`) |
| `GET` | `/api/shipments/:id` | Private | Full shipment details (owner or admin only) |
| `PATCH` | `/api/shipments/:id/cancel` | Private | Cancel own shipment (**only if `Pending`**) |

#### `GET /api/shipments/track/TRK-100101`
Response (`200 OK`):
```json
{
  "success": true,
  "data": {
    "trackingId": "TRK-100101",
    "status": "Delivered",
    "estimatedDelivery": "1-2 business days",
    "originCity": "Karachi",
    "destinationCity": "Lahore",
    "packageDetails": {
      "category": "Electronics",
      "weightKg": 2.4,
      "deliveryType": "Express"
    },
    "isCod": true,
    "codStatus": "Settled",
    "history": [
      { "status": "Pending", "note": "Booking confirmed", "location": "Karachi", "timestamp": "2026-12-23T11:00:00.000Z" },
      { "status": "Delivered", "note": "Delivered — Proof of Delivery verified via recipient OTP", "location": "Lahore", "timestamp": "2026-12-25T15:00:00.000Z" }
    ]
  }
}
```

#### `POST /api/shipments`
Request (notice any client `price` is ignored):
```json
{
  "sender": {
    "name": "Ayesha Khan",
    "phone": "+92-321-4445566",
    "city": "Karachi",
    "address": "Plot 14-C, Clifton Block 5"
  },
  "receiver": {
    "name": "Sara Ahmed",
    "phone": "+92-300-5551122",
    "city": "Lahore",
    "address": "27-B Model Town Link Road"
  },
  "packageDetails": {
    "category": "Electronics",
    "weightKg": 2.5,
    "deliveryType": "Express"
  },
  "cod": {
    "enabled": true,
    "amount": 12000
  },
  "note": "Fragile — handle with care"
}
```
Response (`201 Created`):
```json
{
  "success": true,
  "message": "Shipment booked successfully",
  "data": {
    "trackingId": "TRK-482910",
    "status": "Pending",
    "price": 1296,
    "pricingBreakdown": {
      "currency": "PKR",
      "baseFee": 200,
      "billedWeightKg": 3,
      "weightCharge": 360,
      "isIntercity": true,
      "intercityFee": 100,
      "deliveryType": "Express",
      "deliveryMultiplier": 1.6,
      "shippingSubtotal": 1056,
      "codFee": 240,
      "totalPrice": 1296
    },
    "estimatedDelivery": "1-2 business days",
    "cod": {
      "enabled": true,
      "amount": 12000,
      "fee": 240,
      "settlementStatus": "Pending Collection"
    },
    "history": [
      { "status": "Pending", "note": "Booking confirmed. Note: Fragile — handle with care", "location": "Karachi" }
    ]
  }
}
```

### Admin Endpoints (`/api/admin`)

All endpoints require `Authorization: Bearer <admin_token>` (`403 Forbidden` for customers).

| Method | Endpoint | Description |
| :--- | :--- | :--- |
| `GET` | `/api/admin/stats` | MongoDB Aggregation analytics (status counts, revenue, COD summary, top cities) |
| `GET` | `/api/admin/shipments` | All shipments (`?status=`, `?codStatus=`, `?search=`, `?page=`, `?limit=`) |
| `PATCH` | `/api/admin/shipments/:id/status` | Update status (validated transitions) & append note to `history` |
| `DELETE` | `/api/admin/shipments/:id` | Delete a shipment record |
| `POST` | `/api/admin/riders` | Add a delivery rider |
| `GET` | `/api/admin/riders` | List riders (`?city=`, `?status=`) |
| `PATCH` | `/api/admin/riders/:id` | Update rider details or status |
| `PATCH` | `/api/admin/shipments/:id/assign-rider` | Assign/reassign rider to a shipment |
| `POST` | `/api/admin/shipments/:id/generate-otp` | Generate/refresh 6-digit Proof-of-Delivery OTP (`Out for Delivery` only) |
| `POST` | `/api/admin/shipments/:id/verify-otp` | Verify OTP PoD & mark shipment `Delivered` |
| `GET` | `/api/admin/cod/pending` | COD ledger (`?status=`, `?page=`, `?limit=`) with aggregated totals |
| `PATCH` | `/api/admin/shipments/:id/cod-settle` | Settle a `Collected` COD shipment with settlement reference |

#### `GET /api/admin/stats`
Response (`200 OK`):
```json
{
  "success": true,
  "data": {
    "currency": "PKR",
    "summary": {
      "totalShipments": 6,
      "pending": 1,
      "pickedUp": 0,
      "inTransit": 1,
      "outForDelivery": 1,
      "delivered": 2,
      "cancelled": 1,
      "totalRevenue": 4252,
      "deliveredRevenue": 2096,
      "averageOrderValue": 850,
      "activeRidersCount": 3
    },
    "codSummary": {
      "totalCodShipments": 3,
      "pendingCollectionCount": 1,
      "pendingCollectionAmount": 4200,
      "collectedCount": 1,
      "collectedAmount": 6500,
      "settledCount": 1,
      "settledAmount": 18500
    },
    "statusBreakdown": [
      { "status": "Delivered", "count": 2, "revenue": 2096 }
    ],
    "deliveryTypeBreakdown": [
      { "deliveryType": "Express", "count": 3, "revenue": 1938 },
      { "deliveryType": "Standard", "count": 3, "revenue": 2314 }
    ],
    "topDestinationCities": [
      { "city": "Lahore", "count": 2 }
    ]
  }
}
```

#### `PATCH /api/admin/shipments/:id/status`
Request:
```json
{
  "status": "Out for Delivery",
  "note": "Dispatched with Lahore hub rider",
  "location": "Lahore Hub"
}
```
Response (`200 OK`):
```json
{
  "success": true,
  "message": "Shipment status updated to 'Out for Delivery'",
  "data": { "status": "Out for Delivery", "trackingId": "TRK-482910" },
  "deliveryOtpMeta": {
    "otpDispatched": true,
    "expiresAt": "2026-12-27T11:00:00.000Z",
    "demoOtp": "582914"
  }
}
```

#### `POST /api/admin/shipments/:id/verify-otp`
Request:
```json
{
  "otp": "582914",
  "note": "Handed over directly to recipient",
  "location": "Lahore"
}
```

#### `PATCH /api/admin/shipments/:id/cod-settle`
Request:
```json
{
  "settlementReference": "STL-2026-0142",
  "note": "Bank transfer remitted to merchant account"
}
```

---

## 8. Deployment Guide

### Render / Railway
1. Push this repository to GitHub (verify `.env` is ignored via `.gitignore`).
2. Create a new **Web Service** pointing to your repo.
3. Build command: `npm install`
4. Start command: `npm start`
5. Add all variables from `.env.example` in the platform's Environment settings (set `NODE_ENV=production` and `EXPOSE_DEMO_OTP=false` unless demonstrating OTP flow).
6. Run `npm run seed` once against your Atlas database (from local shell or platform console) to populate demo accounts & sample tracking IDs.

### Vercel
This repository includes [vercel.json](vercel.json) and [api/index.js](api/index.js) configured for `@vercel/node`.
1. Import the repo in Vercel.
2. Add environment variables from `.env.example`.
3. Deploy — all routes are routed through the cached Express/Mongoose handler.
