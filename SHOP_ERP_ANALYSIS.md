# KAKATIYA AQUA NEEDS — Shop ERP Technical & Architectural Analysis

> **Status:** Read-only discovery completed across `aquagrow-core-api`, `aquagrow-admin`, and `aquagrow-staff`. No application code, database records, or deployments were modified during this analysis.  
> **Scope Constraint:** All recommendations and planned changes preserve existing **AquaGrow Mobile App**, **Farmer/Pond logs**, **Provider**, **HRMS**, **IoT**, and **ESP-NOW** functionality untouched.

---

## 1. Existing Architecture

### 1.1 Workspace Projects Inventory

| Project | Path | Branch | Stack & Runtime | Purpose |
| :--- | :--- | :--- | :--- | :--- |
| **Backend API (`aquagrow-core-api`)** | `C:\Users\syamk\Downloads\Github repos\aquagrow-core-api\server` | `main` | Node `24.x`, Express `4.22.1`, Mongoose `8.23.0`, TypeScript (`tsx`) | Monolithic API server for mobile app, admin console, Shop ERP, HRMS, IoT/ESP-NOW, and FCM push |
| **Admin Portal (`aquagrow-admin`)** | `C:\Users\syamk\Downloads\aquagrow-admin` | `main` | React `19.0.0`, Vite `6.2.0`, React Router `7.13.1`, Tailwind `4.1.14`, Recharts `3.8.0`, Motion `12.23.24` | Unified Admin Console containing legacy AquaGrow platform/IoT pages + 17 Shop ERP owner/admin pages |
| **Shop Staff Portal (`aquagrow-staff`)** | `C:\Users\syamk\Downloads\aquagrow-staff` | `staging-admin` | React `18.2.0`, Vite `5.3.1`, React Router `6.23.0`, Axios `1.7.2`, Tailwind `4.3.5` | Shop-floor staff web app for billing, stock inward, farmers, cultures, day close, harvest drafts |
| **Sibling Projects (Not Part of Shop ERP)** | `Aquagrow`, `aquagrow-employee-portal`, `aquagrow-technologies`, `ESP_NOW_Receiver`, `ESP_NOW_Sender`, `PaddyNexus` | — | React / ESP-NOW firmware | Mobile app / employee portal / corporate site / IoT firmware — left out of Shop ERP edit scope |

### 1.2 Runtime & API Communication Flow

```
  [Admin Portal: aquagrow-admin]             [Staff Portal: aquagrow-staff]
   - Auth: POST /api/auth/login               - Auth: POST /api/staff/login
     (phoneNumber + password -> AdminUser)      (email + password -> StaffUser)
   - Token: sessionStorage                    - Token: localStorage
     (`aquagrow_admin_token`)                   (`aquagrow_staff_token`)
   - Client: fetch() via aquagrowApi.ts       - Client: axios via services/api.ts
   - Roles: super_admin, *_admin              - Roles: stock_staff, billing_staff, shop_manager, etc.
                  \                                        /
                   \---- HTTPS + Bearer JWT --------------/
                                      |
                                      v
                 [Express Server: aquagrow-core-api/server/index.ts]
                  - CORS whitelist + `*.vercel.app` aquagrow previews + localhost/Capacitor
                  - Rate limits: `apiLimiter` (120 req/min on `/api`), `authLimiter` (10/15m)
                  - Dual route mounts: legacy `/api/...` + `/api/shop/...` + `/api/v1/shop/...`
                  - Background daemons (disabled when `ENABLE_BACKGROUND_JOBS=false`)
                                      |
                                      v
                 [MongoDB Atlas: `aquagrow` single database]
                  - Core Farmer / Pond / Logs / IoT / ESP-NOW collections
                  - Provider collections (`providerprofiles`, etc.)
                  - Shop ERP collections (`shopfarmers`, `products`, `invoices`, etc.)
```

### 1.3 How Admin Portal & Shop Portal Communicate with the Backend

- **Admin Portal (`aquagrow-admin`):**
  - Resolves `BASE_URL` in `src/services/aquagrowApi.ts` from `import.meta.env.VITE_API_BASE_URL` (build-time `vite.config.ts` defaults to `https://aquagrow-core-api-staging.onrender.com/api`; Vite dev server proxies `/api` to `http://localhost:3005`).
  - Authenticates via `POST /api/auth/login` (`role: 'admin'`), matching `AdminUser` (`adminusers` collection, phone + password). Maps `adminUser.role` in `AuthContext.tsx` (converting literal `'admin'` to `'super_admin'`).
  - Uses centralized `aquagrowApi.ts` helpers for legacy admin/ERP farmer endpoints, **plus ad-hoc local `apiFetch` wrappers inside individual Shop ERP page components**. Several pages erroneously prepend `/api` to paths even though `BASE_URL` already ends in `/api` (producing `/api/api/...`).
  - Legacy platform pages (e.g., `OrderManagement.tsx`, `ProductsManagement.tsx`, `PriceControl.tsx`, `RBACManagement.tsx`) partially read/write local browser seed data via `src/services/storageService.ts` (`localStorage` keys `ag_*`) instead of Shop ERP MongoDB APIs.
- **Staff Portal (`aquagrow-staff`):**
  - Resolves `API_BASE_URL` in `src/services/api.ts` from `VITE_API_BASE_URL`, falling back to `https://aquagrow.onrender.com/api` if unset (`.env` and `.env.example` both set staging: `https://aquagrow-core-api-staging.onrender.com/api`).
  - Authenticates via `POST /api/staff/login` (email + password against `StaffUser` in `staffusers`), validates session on load via `GET /api/staff/me`, and redirects to `/login` cleanly only for non-auth `401`/`403` errors unless suppressed by page catch handlers.
  - Communicates directly via Axios (`api.get/post/put`). Most farmer-facing pages still call `/farmers` (mobile `User` collection) instead of `/shop/farmers` (`ShopFarmer` collection), and `SalesList.tsx` prepends `/api/sales/invoices` (double `/api`).

### 1.4 Authentication & Role-Based Permissions

| Portal / Client | Auth Endpoint | Collection Queried | JWT Payload Claims | Frontend Role / Guard Model |
| :--- | :--- | :--- | :--- | :--- |
| **Mobile App (`farmer` / `provider`)** | `POST /api/auth/login`, `/login-otp`, `/firebase-login`, `/otp-login` | `users` (`User`) | `{ id, role, subscriptionStatus }` (refresh adds `col: 'user'`) | Mobile role gates + `requireSelf` |
| **Admin Portal** | `POST /api/auth/login` (`role: 'admin'`) | `adminusers` (`AdminUser`) | `{ id, role, col: 'admin' }` | `ProtectedRoute`, `SuperAdminRoute`, `RoleRoute` (`ERP_ROLES`: `super_admin`, `finance_admin`, `operations_admin`, `sales_admin`, `inventory_admin`, `hr_admin`) |
| **Staff Portal** | `POST /api/staff/login` | `staffusers` (`StaffUser` exported as `AdminUser`) | `{ id, role, tenantId, col: 'admin' }` | Role checks in `Layout.tsx`: `stock_staff`, `billing_staff`, `shop_manager`, `owner`, `*_admin`, `super_admin` |
| **HRMS** | `POST /api/hrms/auth/login` | Separate HRMS auth (`hrmsAuth`) | HRMS-specific payload | `requireHR`, `requireManager`, `requireFinance` |
| **IoT / ESP-NOW** | `POST /api/masterbox/register`, `POST /api/device/provision` | `espdevices` (`EspDevice`) | Device key / `authenticateDevice` | `requireMaster` |

**Backend Middleware (`server/middleware/auth.ts` & `server/constants/roles.ts`):**
- `ADMIN_ROLES` set: `'admin'`, `'super_admin'`, `'finance_admin'`, `'operations_admin'`, `'sales_admin'`, `'support_admin'`, `'inventory_admin'`, `'technical_admin'`, `'hr_admin'`.
- `requireAnyAdmin`: checks `isAdminRole(req.user.role)`. **Crucial gap:** `'owner'` (defined in `ROLES.OWNER` and `staffusers` enum) is **missing** from `ADMIN_ROLES`, and `requireOwner` is defined but never mounted on any route.
- `requireSuperAdmin`: allows `'admin'` and `'super_admin'`.
- `ShopRole` (`shoproles` collection) defines 27 granular permission strings (`ALL_SYSTEM_PERMISSIONS`, e.g., `products:rates:view`, `sales:create`), **but no backend middleware reads `ShopRole` or enforces those permission keys on HTTP routes.**

### 1.5 Staging & Production Configurations

| Environment / Repo | Configuration Source | Target URL / Setting | Notes |
| :--- | :--- | :--- | :--- |
| **Backend Staging (`render.yaml`)** | `aquagrow-core-api/render.yaml` | Service `aquagrow-core-api-staging` (Render free Node `24.x`, `rootDir: server`, `healthCheckPath: /api/v1/ready`, `NODE_ENV=production`, `ENABLE_BACKGROUND_JOBS="false"`) | Expects secret sync env vars: `MONGODB_URI`, `JWT_SECRET`, `REFRESH_TOKEN_SECRET`, `FACTORY_KEY`, `FIREBASE_SERVICE_ACCOUNT_KEY` |
| **Backend Local Dev (`server/.env`)** | `aquagrow-core-api/server/.env` | `PORT=3005`, `ENABLE_BACKGROUND_JOBS=false`, Atlas cluster `ac-k6ux81i` (`aquagrow` DB) | Present env keys: `PORT`, `MONGODB_URI`, `JWT_SECRET`, `REFRESH_TOKEN_SECRET`, `FACTORY_KEY`, `GEMINI_API_KEY`, `ENABLE_BACKGROUND_JOBS` |
| **Admin Portal** | `aquagrow-admin/.env`, `vite.config.ts`, `vercel.json`, `server.js` | Points `VITE_API_BASE_URL` to `https://aquagrow-core-api-staging.onrender.com/api`; commented prod URL `https://aquagrow.onrender.com/api` | Deployable on Vercel (`vercel.json` rewrite) and Render (`node server.js` serving `dist/` on `process.env.PORT`) |
| **Staff Portal** | `aquagrow-staff/.env`, `.env.example`, `vercel.json`, `src/services/api.ts` | `.env` & `.env.example` point to `https://aquagrow-core-api-staging.onrender.com/api`; `api.ts` fallback is `https://aquagrow.onrender.com/api` | Deployed via Vercel (`aquagrow-staff.vercel.app`, `aqua-grow-staff.vercel.app` allowed in CORS) |
| **CORS Policy (`server/index.ts`)** | `ALLOWED_ORIGINS` + dynamic origin check | Hardcoded Render (`aquagrow.onrender.com`) and Vercel domains + `*.vercel.app` containing `aquagrow` or `aqua-grow` + `localhost` / `capacitor://` / `ionic://` + `CORS_ORIGINS` env var | Note: Kakatiya Aqua Needs custom domain (if not containing `aquagrow`) must be added via `CORS_ORIGINS` |

---

## 2. Existing Database Collections (Schemas, Indexes & Relationships)

All models currently share a **single MongoDB Atlas database (`aquagrow`)** over the default Mongoose connection.

### 2.1 Core AquaGrow Platform, Mobile, Provider & IoT Collections (DO NOT BREAK)

| Collection | Model (`File`) | Key Fields & Relationships | Indexes |
| :--- | :--- | :--- | :--- |
| `users` | `User` (`db.ts`) | `name`, `phoneNumber`, `email`, `password`, `role` (`farmer \| provider`), `location`, `farmSize`, `subscriptionStatus`, `fcmToken`, notification prefs | `{ phoneNumber: 1, role: 1 }` (`unique: true`) |
| `adminusers` | `AdminUser` (`db.ts`) | `name`, `phoneNumber`, `email`, `password`, `role` (`super_admin`..`hr_admin`), `isActive`, `permissions[]` | `phoneNumber` (`unique: true`) |
| `subscriptions` | `Subscription` (`db.ts`) | `userId` (string -> `User._id`), `planName`, `status`, `features[]` | Default `_id` |
| `ponds` | `Pond` (`db.ts`) | `userId`, `name`, `size`, `species`, `status`, `aerators` embedded doc & `aerators.log[]` | Default `_id` |
| `aeratorlogs`, `feedlogs`, `medicinelogs`, `waterlogs`, `soplogs`, `expenses` | `db.ts` default pluralized collections | `userId`, `pondId`, telemetry/log metrics | Default `_id` |
| `harvestrequests`, `roientries`, `notificationlogs`, `refreshtokens`, `whatsappjobs` | `db.ts` | Harvest chat/bids (`farmerId`/`userId`/`providerId`), ROI, push history, refresh JWT store, PDF jobs | Default `_id` |
| `espdevices`, `espsensorreadings`, `espcommands`, `espheartbeats`, `espdiscoverqueue` | `Esp*` (`db.ts`) | IoT boxes, sensors, master/slave ESP-NOW MACs, commands, discoveries | `boxId` (`unique`), compound `{ pondId, recordedAt }`, TTL indexes (90d readings, 2h heartbeats, 24h discover) |
| `providerprofiles`, `providerinventories`, `providerorders`, `providerratecards`, `providerchats`, `providerledgers`, `providerfarmerlinks` | `providerDb.ts` | Provider marketplace, order routing, farmer-provider chats & ledgers | Default `_id` (plus `providerId` / `userId` schema fields) |
| `auditlogs` | `AuditLog` (`utils/auditLog.ts`) | `tenantId`, `action`, `userId`, `collection`, `documentId` (`ObjectId`), `before`, `after` | `tenantId` index |

### 2.2 Shop ERP Collections (`db.ts` + `models/*.ts`)

| Collection | Model (`File`) | Key Fields | Relationships | Indexes |
| :--- | :--- | :--- | :--- | :--- |
| `staffusers` | `StaffUser` (exported as `AdminUser`, `models/adminUser.ts`) | `name`, `email`, `password`, `role` (`owner`, `stock_staff`, `billing_staff`, `shop_manager`, `*_admin`, `super_admin`), `tenantId`, `active` | Created/managed by admin; `tenantId` optional string | `email` (`unique: true`) |
| `shoproles` | `ShopRole` (`models/role.ts`) | `name`, `roleKey`, `description`, `permissions[]`, `isSystem`, `isActive` | Intended RBAC definitions (not enforced at runtime) | `name` (`unique`), `roleKey` (`unique`) |
| `shopfarmers` | `ShopFarmer` (`models/shopFarmer.ts`) | `name`, `phoneNumber`, `email`, `address`, `village`, `district`, `notes`, `totalCredit`, `isActive`, `createdBy` | Referenced by `ShopCulture.farmerId` (`ObjectId`) | `phoneNumber` (`unique: true`) |
| `products` | `Product` (`db.ts`) | `company`, `brand`, `name`, `code`, `category`, `hsnCode`, `packSize`, `unit`, `baseStockUnit`, `batchTracking`, `expiryTracking`, `mrp`, `purchaseRate`, `gstRate`, `gstInclusive`, `totalPurchaseCost`, `landedCostPerUnit`, `stockQuantity`, `approvedSellingRate`, `sellingDiscountPercent`, `isActive` | Referenced by `Batch`, `Receipt`, `Invoice`, `StockMovement`, `PurchaseOrder`, `GoodsReceipt`, `ShopOrder`, `SaleReturn` | `code` (`unique: true`) |
| `batches` | `Batch` (`db.ts`) | `productId`, `batchNumber`, `supplierId`, `purchaseDate`, `expiryDate`, `quantity`, `purchasedQuantity`, `receivedQuantity`, `availableQuantity`, `damagedQuantity`, `purchaseRate`, `gst`, `landedCost`, `unitCost`, `status` | `productId` -> `Product`, `supplierId` -> `Supplier` | `{ productId: 1, batchNumber: 1 }` (`unique: true`) |
| `receipts` | `Receipt` (`db.ts`, re-exported `models/receipt.ts`) | `supplier` (string), `invoiceNumber`, `receiptDate`, `items[]` (`productId`, `batchId`, `quantity`, `packSize`, `unit`), `purchaseCostPending`, `purchaseCostDetails`, `attachmentUrl`, `createdBy` | `items.productId` -> `Product`, `items.batchId` -> `Batch` | `invoiceNumber` (`unique: true`) |
| `suppliers` | `Supplier` (`models/supplier.ts`) | `name`, `phoneNumber`, `email`, `address`, `gstin`, `notes`, `isActive` | Referenced by `PurchaseOrder`, `Batch` | Default `_id` |
| `purchaseorders` | `PurchaseOrder` (`models/purchaseOrder.ts`) | `poNumber`, `supplierId`, `supplierName`, `supplierInvoiceNumber`, `orderDate`, `expectedDeliveryDate`, `receivedDate`, `status` (`draft..cancelled`), `paymentStatus`, `items[]`, `totalExpectedAmount`, `totalReceivedAmount`, `createdBy` | `supplierId` -> `Supplier`, `items.productId` -> `Product` | `poNumber` (`unique: true`) |
| `goodsreceipts` | `GoodsReceipt` (`models/goodsReceipt.ts`) | `purchaseOrderId`, `receiptNumber`, `receiptDate`, `receivedBy`, `items[]` (`purchaseItemId`, `productId`, `acceptedQty`, `damagedQty`, `missingQty`, `pendingQty`, `batchNumber`, `expiryDate`), `notes` | `purchaseOrderId` -> `PurchaseOrder`, `items.productId` -> `Product` | `receiptNumber` (`unique: true`) |
| `purchaseexpenses` | `PurchaseExpense` (`models/purchaseExpense.ts`) | `purchaseOrderId`, `category` (`transport`, `own_vehicle_fuel`, `vehicle_rental`, `loading`, `unloading`, `other`), `amount`, `expenseDate`, `vehicleDetails`, `attachmentUrl`, `createdBy` | `purchaseOrderId` -> `PurchaseOrder` | Default `_id` |
| `stockmovements` | `StockMovement` (`models/stockMovement.ts`) | `tenantId`, `productId`, `batchId`, `quantity`, `type` (`IN \| OUT`), `referenceId`, `createdBy` | `productId` -> `Product`, `batchId` -> `Batch` | `tenantId` index |
| `invoices` | `Invoice` (`db.ts`) vs **CONFLICT** `Invoice` (`models/invoice.ts`) | Active (`db.ts`): `farmerId` (String), `pondId`, `items[]` (`productId`, `batchId`, `quantity`, `unitPrice`, `discountPercent`, `total`), `totalAmount`, `status` (`draft \| finalized \| paid \| cancelled`), `idempotencyKey`, `createdBy`. *(Unused duplicate `models/invoice.ts` defines `tenantId`, `ratePaise`, `totalAmountPaise`, `UNPAID \| PARTIAL \| PAID`.)* | `items.productId` -> `Product`, `farmerId` inconsistently holds either `ShopFarmer._id` or `User._id` as String | `idempotencyKey` (`sparse: true, unique: true`) |
| `payments` | `Payment` (`db.ts`) | `invoiceId`, `amount`, `method` (`Cash \| UPI \| Bank \| Credit \| Mixed`), `details`, `idempotencyKey`, `createdBy` | `invoiceId` -> `Invoice` (but standalone credit payments store random `ObjectId` when no invoice is selected!) | `idempotencyKey` (`sparse: true, unique: true`) |
| `salereturns` | `SaleReturn` (`models/saleReturn.ts`) | `invoiceId`, `farmerId`, `returnNumber`, `items[]` (`productId`, `quantity`, `rate`, `refundAmount`, `batchId`, `condition`: `resalable \| damaged`), `totalRefund`, `refundMethod`, `reason`, `createdBy` | `invoiceId` -> `Invoice`, `items.productId` -> `Product` | `returnNumber` (`unique: true`), `farmerId` index |
| `daycloses` | `DayClose` (`db.ts`) | `date`, `openingSnapshot`, `receiptSnapshot`, `salesSnapshot`, `physicalCount`, `variances` (Maps of `Number`), `approvedBy`, `isApproved`, `isRejected`, `staffNotes`, `ownerNotes`, `submittedBy`, `idempotencyKey` | Snapshot per day across all products | `date` (`unique: true`), `idempotencyKey` (`sparse, unique`) |
| `shoporders` | **COLLISION:** `ShopOrder` (`models/order.ts`) vs inline `ShopOrder` (`index.ts`) | **ERP `models/order.ts`:** `orderId` (`ORD-...`), `farmerId`, `farmerName`, `items[]` (`orderedQuantity`, `deliveredQuantity`, `remainingQuantity`, `rate`, `total`), `status` (`Pending..Cancelled`), `advancePaid`, `paymentBalance`, `deliveries[]`, `payments[]`. **Mobile `index.ts`:** `providerId`, `deliveryFee`, `location`, `status` (`assigned..cancelled`), `source: 'aqua_shop'`. | ERP `items.productId` -> `Product`; both target **`shoporders` collection** & model name **`ShopOrder`** | `models/order.ts`: `orderId` (`unique`), `{ farmerId: 1, status: 1 }`, `{ orderDate: -1 }` |
| `cultures` | `Culture` (`db.ts`) | `farmerId` (String), `pondId`, `crop`, `startDate`, `endDate`, `status` (`active \| harvest_pending \| closed`) | Referenced by `LedgerEntry.cultureId` and `Harvest.cultureId`, `HarvestDraft.cultureId`, `DiscountNote.cultureId` | Default `_id` |
| `shopculturecycles` | `ShopCulture` (`models/culture.ts`) | `cultureId` (`CULT-YYYY-NNN`), `farmerId` (`ObjectId` -> `ShopFarmer`), `startDate`, `endDate`, `status` (`active \| closed`), `notes`, `totalPurchased`, `totalPaid`, `createdBy` | `farmerId` -> `ShopFarmer` | `cultureId` (`unique`), `{ farmerId: 1, status: 1 }` |
| `ledgerentries`, `harvests`, `discountnotes` | `LedgerEntry`, `Harvest`, `DiscountNote` (`db.ts`) | Financial ledger rows per `Culture`, harvest settlements, owner discount notes | `cultureId` -> `Culture` (`cultures`) | `Harvest`: `{ cultureId: 1, date: 1 }`; `DiscountNote`: `{ cultureId: 1, createdBy: 1 }` (`unique` partial `isFinal: true`) |
| `harvestdrafts` | `HarvestDraft` (`db.ts`) | `farmerId`, `farmerName`, `pondId`, `weightKg`, `date`, `notes`, `status` (`draft \| reviewed \| settled`), `submittedBy`, `reviewedBy`, `reviewNotes`, `cultureId` | `cultureId` -> `Culture` | Default `_id` |
| `whatsappmessages`, `whatsapptemplates`, `whatsappalertsettings` | `models/whatsapp.ts` | Outbound logs (`status`, `retryCount`, `providerMessageId`, `failureReason`), templates (`name`, `content`, `type`), alert config (`alertType`, `enabled`, `daysBeforeExpiry[]`) | `referenceId` (`ObjectId`) | `WhatsAppTemplate.name` (`unique`), `WhatsAppAlertSetting.alertType` (`unique`) |

---

## 3. Existing API Endpoints (Shop ERP & Auth)

All Shop ERP routers in `server/index.ts` are mounted at both `/api/...`, `/api/shop/...` (or `/api/sales`, etc.), and `/api/v1/shop/...`. Below is the consolidated inventory with exact middleware guards observed in `server/routes/*.ts` and `server/index.ts`:

### 3.1 Authentication & Staff Management
- `/api/auth`: `POST /check`, `/register`, `/login`, `/login-otp`, `/refresh`, `/reset-password`, `/firebase-login`, `/firebase-register`, `/send-otp`, `/otp-login`, `/otp-register` (all `authLimiter`), `POST /logout` (`authenticate`).
- `/api/staff` & `/api/shop/staff` (`routes/staff.ts`):
  - `POST /login` (**no `authLimiter`**, no JWT)
  - `GET /me` (`authenticate`)
  - `POST /`, `GET /`, `GET /:id`, `PUT /:id`, `DELETE /:id`, `POST /:id/reset-password` (`authenticate` + `requireAnyAdmin`)
- `/api/admin` (`index.ts` inline): `GET /me`, `GET /users`, `GET /staff`, `GET /farmers`, `GET /ponds`, `GET /intelligence`, `GET /water-alerts`, `GET /shop-orders`, `GET /all-orders`, `GET /providers`, `GET /roi`, `GET /subscriptions`, `GET /expenses`, `GET /feed-logs`, `GET /medicine-logs`, `GET /notifications`, `GET /iot` (`authenticate` + `requireAnyAdmin`); `POST/PATCH/DELETE /staff...` (`requireSuperAdmin`).

### 3.2 Shop ERP Core Endpoints (`routes/*.ts`)

| Router (Primary Mounts) | Endpoint & Method | Guard | Functional Summary / Notes |
| :--- | :--- | :--- | :--- |
| **`dashboard.ts`** (`/api/dashboard`, `/api/shop/dashboard`) | `GET /`, `GET /summary` | `authenticate`, `requireAnyAdmin` | Returns nested KPIs (`today`, `kpis`, `lowStock`, `expiringBatches`, `recentBills`, `recentPOs`) |
| **`products.ts`** (`/api/products`, `/api/shop/products`) | `GET /`, `GET /:id`, `GET /:id/batches`, `GET /inventory/stock`, `GET /inventory/expiry` | `authenticate` **only** | Lists/inspects products & batches (`serializer` strips `purchaseRate` for non-financial roles on selected routes) |
| | `POST /`, `PUT /:id`, `PUT /:id/selling-price`, `POST /:id/batches` | `authenticate`, `requireAnyAdmin` | Product CRUD, approved rate update, direct batch add (`POST /:id/batches` updates `Product.stockQuantity` without `StockMovement`) |
| **`receipts.ts`** (`/api/receipts`, `/api/shop/receipts`) | `POST /` | `authenticate` **only** | Creates `Receipt` (`purchaseCostPending: true`) & `StockMovement` (`IN`); **does not update `Product.stockQuantity` or create `Batch`** |
| | `GET /`, `GET /pending-costing`, `GET /:id`, `PUT /:id/costing` | `authenticate`, `requireAnyAdmin` | Owner purchase costing entry & optional `Product.approvedSellingRate` update |
| **`suppliers.ts`** (`/api/suppliers`, `/api/shop/suppliers`) | `GET /`, `GET /:id` | `authenticate` **only** | List/get suppliers |
| | `GET /:id/ledger`, `POST /`, `PUT /:id` | `authenticate`, `requireAnyAdmin` | Create/edit suppliers & supplier ledger *(Note: no `POST /suppliers/:id/payments` backend route exists even though Admin UI calls it!)* |
| | `DELETE /:id` | `authenticate`, `requireSuperAdmin` | Deactivate/delete supplier |
| **`purchaseOrders.ts`** (`/api/purchase-orders`, `/api/shop/purchases`) | `GET /`, `GET /pending-deliveries`, `GET /:id`, `POST /`, `PUT /:id`, `DELETE /:id`, `POST /:id/receive`, `POST /:id/expenses`, `GET /:id/expenses` | `authenticate`, `requireAnyAdmin` | Full PO lifecycle, Goods Receipt (`GoodsReceipt` + `StockMovement` `IN`), transport/loading expenses. *`POST /:id/receive` does NOT increment `Product.stockQuantity` or create `Batch`!* |
| **`farmers.ts`** (`/api/farmers`) | `GET /`, `GET /:id`, `POST /` | `authenticate` **only** | Queries/creates **mobile app `User` (`role: 'farmer'`)** accounts |
| | `PUT /:id` | `authenticate`, `requireAnyAdmin` | Updates mobile app `User` farmer |
| **`shopFarmers.ts`** (`/api/shop/farmers`) | `GET /`, `GET /:id`, `POST /`, `GET /:id/ledger`, `POST /:id/payments` | `authenticate` **only** | Separate `ShopFarmer` table + ledger + credit recovery payment |
| | `PUT /:id`, `DELETE /:id` | `authenticate`, `requireAnyAdmin` | Update & delete Shop ERP farmers |
| **`shopCultures.ts`** (`/api/cultures`, `/api/shop/cultures`) | `POST /`, `GET /`, `GET /:id`, `GET /:id/purchases` | `authenticate` **only** | `ShopCulture` cycles linked to `ShopFarmer` |
| | `PUT /:id/close` | `authenticate`, `requireAnyAdmin` | Close crop cycle |
| **`invoices.ts`** (`/api/invoices`, `/api/shop/invoices`) | `GET /`, `GET /summary`, `GET /:id`, `POST /`, `POST /:id/payment` | `authenticate` **only** | Legacy/staff billing endpoints. *`POST /` writes `StockMovement` (`OUT`) and dummy `LedgerEntry`, **never updates `Product.stockQuantity` or `ShopFarmer.totalCredit`*** |
| | `PUT /:id/cancel` | `authenticate`, `requireAnyAdmin` | Cancels invoice |
| **`sales.ts`** (`/api/sales`, `/api/shop/sales`) | `GET /calendar`, `GET /daily/:date`, `GET /`, `GET /:id`, `POST /` | `authenticate` **only** | Newer POS billing with `Product.stockQuantity` decrement, `StockMovement`, `ShopFarmer.totalCredit` `$inc`, `Payment`, and Mongo session transaction |
| | `POST /:id/returns`, `POST /:id/cancel` | `authenticate`, `requireAnyAdmin` | `SaleReturn` (restores stock if resalable) & cancellation reversal |
| **`shopOrders.ts`** (`/api/shop/orders`, `/api/shop-orders`) | `GET /calendar`, `GET /`, `GET /:id`, `POST /`, `POST /:id/deliveries`, `POST /:id/payments` | `authenticate` **only** | Farmer orders with partial deliveries & payments. **Mounted BEFORE mobile `shopOrders` inline router in `index.ts`, hijacking `/api/shop/orders`!** |
| | `PUT /:id/status` | `authenticate`, `requireAnyAdmin` | Order status updates |
| **`dayclose.ts`** (`/api/dayclose`, `/api/shop/dayclose`) | `POST /` | `authenticate` **only** | Staff submits physical counts |
| | `GET /pending`, `GET /`, `PUT /:id/approve`, `PUT /:id/reject` | `authenticate`, `requireAnyAdmin` | Owner approval/rejection (does NOT adjust `Product.stockQuantity` on approval) |
| **`ledger.ts`** (`/api/ledger`, `/api/shop/ledger`) | `GET /` | `authenticate` **only** | Combined invoice/payment ledger query by `farmerId`, `from`, `to` |
| **`harvests.ts`** (`/api/harvests`, `/api/shop/harvests`) | `POST /` | `authenticate` **only** | Staff submits `HarvestDraft` |
| | `GET /`, `GET /:id`, `PUT /:id/review` | `authenticate`, `requireAnyAdmin` | Admin reviews/settles harvest draft |
| **`reports.ts`** (`/api/reports`, `/api/shop/reports`) | `GET /sales`, `GET /stock`, `GET /credit` | `authenticate` **only** | Basic summary reports (missing `stock-valuation`, `batch-stock`, `expiry`, `farmer-credit`, `gst`, `purchase-expenses`) |
| | `GET /purchases`, `GET /expenses`, `GET /profit` | `authenticate`, `requireAnyAdmin` | Financial & PO reports |
| **`roles.ts`** (`/api/shop/roles`, `/api/shop/permissions`) | `GET /`, `GET /permissions` | `authenticate` **only** | List roles & `ALL_SYSTEM_PERMISSIONS` *(Notice mount `/api/shop/permissions` makes permissions endpoint `/api/shop/permissions/permissions`)* |
| | `POST /`, `PUT /:id`, `PUT /users/:id/roles` | `authenticate`, `requireSuperAdmin` | Manage dynamic roles & user role assignment |
| **`audit.ts`** (`/api/shop/audit-logs`) | `GET /` | `authenticate`, `requireAnyAdmin` | Reads `AuditLog` entries |
| **`whatsapp.ts`** (`/api/whatsapp`, `/api/shop/whatsapp`) | `POST /invoices/:id` | `authenticate` **only** | Sends invoice WhatsApp via `WhatsAppService` |
| | `GET /logs`, `GET/PUT /settings/expiry-alerts`, `GET /messages`, `POST /retry/:id`, `GET/POST/PUT/DELETE /templates`, `GET /config`, `GET /stats`, `GET/PUT /alert-settings` | `authenticate`, `requireAnyAdmin` | WhatsApp templates (`DELETE` is a `204` no-op), logs, retries, expiry settings |

---

## 4. Existing Frontend Pages

### 4.1 Admin Portal (`aquagrow-admin`)

**Shop ERP Routes (`ERP_ROLES` in `src/App.tsx`):**

| Route | Component | Intended Capability | Live API Integration Status |
| :--- | :--- | :--- | :--- |
| `/shop-dashboard` | `ShopDashboard.tsx` | KPI cards, recent bills, low stock, expiring batches, pending orders/POs, failed WhatsApp retry | **Broken mapping:** calls `/dashboard/summary` expecting flat `SalesSummary` while backend returns nested `{ today, kpis, lowStock, ... }`; calls `/shop-orders?status=pending` |
| `/shop-staff` | `ShopStaffManagement.tsx` | Manage shop staff (`staffusers`), create/edit/deactivate/reset password | **Mostly working** (`/staff`, `/staff/:id/reset-password`) |
| `/farmer-register` | `FarmerManagement.tsx` | Dual tabs: AquaGrow Mobile Farmers (`/farmers`) & Shop ERP Farmers (`/shop/farmers`, with delete) | **Working** — cleanly separates mobile `User` and `ShopFarmer` tables with delete on Shop ERP Farmers |
| `/cultures` | `CultureManagement.tsx` | Track `ShopCulture` cycles, close cycles, link unassigned sales | **Partially broken:** loads both `/farmers` & `/shop/farmers`; modal calls non-existent `/cultures/:id/sales`, `/cultures/:id/payments`, `/sales/invoices?culture=unassigned`, `/sales/invoices/:id/assign-culture` |
| `/sales` | `SalesManagement.tsx` | POS Billing, Bill History, Returns | **Broken:** calls `/sales/invoices` (404), `/sales/returns` (404 — backend is `/sales/:id/returns`), and `/api/sales/invoices/:id/...` (double `/api/api/...`), plus field mismatch (`discount`/`creditAmount` vs `discountPercent`) |
| `/sales-calendar` | `SalesCalendar.tsx` | Daily/monthly breakdown calendar + CSV export | **Broken:** passes `?year=&month=` expecting `{ days: {} }`, backend expects `?from=&to=` & returns an array; calls `/sales/calendar/:date` instead of `/sales/daily/:date`; CSV hits JSON `/reports/sales` |
| `/shop-orders` | `FarmerOrders.tsx` | Farmer pre-orders, partial deliveries, advance/balance payments | **Broken:** calls `/shop-orders/:id/deliver`, `/payment`, `PUT /shop-orders/:id` while backend routes are `/deliveries`, `/payments`, `PUT /:id/status` (plus `ShopOrder` model/router conflict with mobile!) |
| `/costing-pricing` | `StockCostingPricing.tsx` | Add products, enter owner purchase costing on inward receipts, set selling rates/discounts | **Mostly working** (`/products`, `/receipts/pending-costing`, `/receipts/:id/costing`, `/products/:id/selling-price`) |
| `/stock-inward-review` | `StockInwardReview.tsx` | Review staff inward receipts | **Working** (read/review `/receipts`) |
| `/wholesale-orders` | `WholesaleOrders.tsx` | Create/edit/cancel supplier Purchase Orders | **Working (with uncommitted local fix)** — **Missing UI** for Goods Receipt (`POST /:id/receive`) and Transport/Labour Expenses (`POST/GET /:id/expenses`) |
| `/suppliers` | `SupplierManagement.tsx` | Manage suppliers & supplier ledger/payments | **Partially broken:** supplier CRUD & `GET /suppliers/:id/ledger` exist; `POST /suppliers/:id/payments` does **not** exist in backend |
| `/daily-sales` | `DailySales.tsx` | View invoices generated by staff | **Working** (reads `/invoices`) |
| `/dayclose-approval` | `DayCloseApproval.tsx` | Approve/reject daily cash & stock reconciliation | **Partially working:** UI works against `/dayclose/...`, but approval performs no inventory adjustment |
| `/farmer-ledger` | `FarmerLedger.tsx` | View `ShopFarmer` credit ledger (`GET /shop/farmers` + `GET /ledger`) | **Working read view** (standalone `POST /shop/farmers/:id/payments` credit collections excluded from ledger query!) |
| `/harvest-drafts` | `HarvestDraftReview.tsx` | Review & settle staff harvest drafts (`GET /harvests`, `PUT /harvests/:id/review`) | **Working** |
| `/reports` | `ReportsPage.tsx` | 7 report tabs (Sales, Purchases, Stock/Batch/Expiry, Farmer Credit, Supplier Ledger, GST, Expenses) | **Mostly broken:** calls 6 missing endpoints (`/reports/stock-valuation`, `/batch-stock`, `/expiry`, `/farmer-credit`, `/gst`, `/purchase-expenses`) and expects different shapes on `/reports/sales` & `/reports/purchases`; relies on missing `format=csv` |
| `/whatsapp` | `WhatsAppManagement.tsx` | Templates, Delivery Messages, Retry, Alert Settings, Config | **Partially broken:** `MessagesTab` calls `/api/whatsapp/messages` & `/api/whatsapp/retry/:id` (double `/api/api/`); `DELETE /whatsapp/templates/:id` is a no-op; `/config` checks wrong env vars |

**Other Legacy / Platform Routes in `aquagrow-admin`:**  
`/`, `/farm-intelligence`, `/alerts`, `/settings`, `/harvests`, `/certifications`, `/providers`, `/employees`, `/iot-devices`, `/order-management`, `/products`, `/price-control`, `/buyers`, `/supply-chain`, `/finance`, `/subscriptions`, `/revenue`, `/marketing`, `/content`, `/support`, `/ai-control`, `/operations`, `/rbac`. *(Many commerce/RBAC pages such as `OrderManagement.tsx`, `ProductsManagement.tsx`, `PriceControl.tsx`, `RBACManagement.tsx` use `storageService.ts` mock `localStorage` data rather than real backend ERP collections. Unrouted files `DailyLogs.tsx`, `Orders.tsx`, `PondMonitoring.tsx` exist in `src/pages/`.)*

### 4.2 Staff Portal (`aquagrow-staff` — 12 Authenticated Routes + `/login`)

| Route | Component | Endpoint(s) Called | Status / Issues |
| :--- | :--- | :--- | :--- |
| `/login` | `Login.tsx` | `POST /staff/login` | Clean & working |
| `/` | `Dashboard.tsx` | `GET /invoices/summary`, `/dashboard/summary`, `/sales/invoices?limit=5` | **Broken:** `/dashboard/summary` returns `403` for non-admin staff (`stock_staff`/`billing_staff`/`shop_manager`); `/sales/invoices` returns `404` |
| `/stock-inward` | `StockInward.tsx` | `GET /products`, `POST /receipts` | **Partial:** creates `Receipt` & `StockMovement`, does not update `Product.stockQuantity` |
| `/products` | `ProductList.tsx` | `GET /products` | Working |
| `/invoice` | `InvoiceCreate.tsx` | `GET /products`, `GET /farmers`, `POST /invoices` | **Broken data link:** fetches mobile `User` farmers (`/farmers`) instead of `/shop/farmers`; `POST /invoices` never decrements `Product.stockQuantity` or increments `ShopFarmer.totalCredit` |
| `/sales-bills` | `SalesList.tsx` | `GET /api/sales/invoices`, `POST /api/sales/invoices/:id/payment` | **Broken:** double `/api/api/...` prefix (`404`) + wrong path (`/sales/invoices` vs `/sales`) |
| `/cultures` | `CultureCycle.tsx` | `GET /farmers`, `GET/POST /cultures`, `PUT /cultures/:id/close`, `GET /cultures/:id/sales` | **Broken:** queries `/farmers` (`User` IDs rejected by `ShopCulture` looking up `ShopFarmer`), calls non-existent `/cultures/:id/sales` (backend has `/purchases`) |
| `/credit` | `CreditCollection.tsx` | `GET /farmers`, `GET /farmers/:id`, `GET /sales/invoices`, `GET /farmers/:id/collections`, `POST /farmers/:id/collect-credit` | **Broken:** all endpoints missing/wrong (`/shop/farmers/:id/ledger` & `POST /shop/farmers/:id/payments` exist instead) |
| `/payments` | `Payments.tsx` | `GET /invoices?status=draft\|finalized`, `POST /invoices/:id/payment` | Functional against `invoices.ts` (though `SalesList` duplicates payment UX on `/sales`) |
| `/farmers` | `FarmerRegister.tsx` | `GET /farmers`, `POST /farmers` | **Mismatched table:** registers mobile `User` accounts (`role: 'farmer'`) instead of `ShopFarmer` (`/shop/farmers`) |
| `/day-close` | `DayClose.tsx` | `GET /products`, `POST /dayclose` | **Incomplete:** omits `openingSnapshot`/`receiptSnapshot`/`salesSnapshot`, causing variance calculation against `0` expected qty |
| `/harvest-draft` | `HarvestDraft.tsx` | `GET /farmers`, `POST /harvests` | Uses mobile `/farmers` search instead of `/shop/farmers` |
| `/statement` | `Statement.tsx` | `GET /farmers`, `GET /ledger` | Searches mobile `/farmers` instead of `/shop/farmers` |

---

## 5. Completed Features

1. **Staff Authentication & User Management:** Working `StaffUser` (`staffusers`) email/password login (`POST /api/staff/login`, `GET /api/staff/me`), Admin Portal staff CRUD + deactivation + password reset (`ShopStaffManagement.tsx` <-> `routes/staff.ts`).
2. **Product Catalog & Owner Costing/Pricing Foundations:** `Product` creation/editing (`StockCostingPricing.tsx`), blind staff inward receipt entry (`StockInward.tsx` -> `Receipt` hiding purchase rates), owner costing & approved selling price updates (`PUT /receipts/:id/costing`, `PUT /products/:id/selling-price`), sensitive cost field redaction utilities (`utils/serializer.ts`, `isFinancialAuthorized`).
3. **Shop Farmer Master Separation (Backend & Admin):** Dedicated `ShopFarmer` (`shopfarmers`) schema & `/api/shop/farmers` CRUD + delete endpoints, and Admin `FarmerManagement.tsx` tabbed separation between AquaGrow Mobile Farmers and Shop ERP Farmers.
4. **Supplier Directory & Purchase Order Core:** Supplier CRUD (`SupplierManagement.tsx` <-> `routes/suppliers.ts`), Purchase Order creation/edit/delete/status (`WholesaleOrders.tsx` <-> `routes/purchaseOrders.ts`), transactional `sales.ts` core logic (price snapshot, `Product.stockQuantity` decrement, `StockMovement` `OUT`, `SaleReturn`, `Cancel` reversal).
5. **Audit Log Backend Utility:** `logAudit()` writes before/after snapshots to `auditlogs` (`utils/auditLog.ts`), exposed via `GET /api/shop/audit-logs`.
6. **Harvest Draft Workflow:** End-to-end submission (`HarvestDraft.tsx`) and owner review/settlement (`HarvestDraftReview.tsx` <-> `routes/harvests.ts`).
7. **WhatsApp Infrastructure Skeleton:** `WhatsAppMessage`, `WhatsAppTemplate`, `WhatsAppAlertSetting` schemas, Cloud API dispatch helper (`services/whatsappService.ts`), retry/log routes.

---

## 6. Incomplete Features

1. **Double Stock/POS Engines (`invoices.ts` vs `sales.ts`):** Staff billing (`InvoiceCreate.tsx`) hits `POST /invoices`, which fails to decrement `Product.stockQuantity` or increment `ShopFarmer.totalCredit`. Owner POS (`SalesManagement.tsx`) hits non-existent `/sales/invoices` & double `/api/api/...`.
2. **Goods Inward Stock & Batch Creation:** Neither `POST /receipts` nor `POST /purchase-orders/:id/receive` increments `Product.stockQuantity` or creates/updates `Batch` documents (so FIFO/expiry batch tracking stays empty unless created manually via `POST /products/:id/batches`), and `WholesaleOrders.tsx` has **no UI** for Goods Receipt (`/:id/receive`) or Purchase Expenses (`/:id/expenses`).
3. **Supplier Payments:** `SupplierManagement.tsx` calls `POST /suppliers/:id/payments`, which has no backend route or model.
4. **Farmer Orders (`ShopOrder` Clash):** `FarmerOrders.tsx` hits wrong sub-paths (`/deliver`, `/payment`, `PUT /:id`) and collides with mobile AquaShop order routes.
5. **Culture-to-Sale Linking:** `CultureManagement.tsx` & `CultureCycle.tsx` cannot fetch/link unassigned invoices or view culture sales/payments (`404`s).
6. **Reports & Exports:** Missing 6 backend report endpoints (`stock-valuation`, `batch-stock`, `expiry`, `farmer-credit`, `gst`, `purchase-expenses`) and missing `?format=csv` export across reports/calendar.
7. **Day Close Reconciliation:** Staff submits physical counts without backend-computed opening/receipt/sales snapshots; approval does not adjust `Product.stockQuantity` or record variance `StockMovement`.
8. **Dynamic RBAC (`ShopRole`):** `RBACManagement.tsx` uses hardcoded `ROLES`/`SEED_LOGS`/`localStorage`; `shoproles` collection is not enforced by middleware or wired to Admin UI.
9. **Staff Portal ShopFarmer Cutover:** All staff pages (`FarmerRegister`, `InvoiceCreate`, `CultureCycle`, `CreditCollection`, `HarvestDraft`, `Statement`) still query `/farmers` (`User`) instead of `/shop/farmers` (`ShopFarmer`), plus broken `Dashboard.tsx`, `SalesList.tsx`, and `CreditCollection.tsx`.
10. **WhatsApp Template Deletion & Expiry Cron:** `DELETE /whatsapp/templates/:id` is a `204` stub; env var checks conflict between `routes/whatsapp.ts` (`WHATSAPP_API_KEY`/`TWILIO_SID`/`WA_TOKEN`) and `WhatsAppService` (`WHATSAPP_API_TOKEN`/`WHATSAPP_PHONE_NUMBER_ID`); automated expiry alerts don't run when `ENABLE_BACKGROUND_JOBS=false`.
11. **Multi-Tenant / Shop Branding (`KAKATIYA AQUA NEEDS`):** JWT extracts `tenantId`, but zero queries filter by `tenantId`, and UI branding/PDFs/messages still reference generic "AquaGrow".
12. **Integration Test Suite:** `server/test/shop_erp.test.ts` contains standalone logic/constant assertions with mock objects rather than HTTP/MongoDB integration tests against live routes.

---

## 7. Database Issues

| Severity | Issue | Details & Impact |
| :--- | :--- | :--- |
| **CRITICAL** | **`ShopOrder` Model & Collection Collision** | `server/index.ts` defines inline `ShopOrder` (mobile AquaShop orders: `providerId`, `location`, `status: assigned\|confirmed\|shipped\|delivered\|cancelled`) AND `server/models/order.ts` defines ERP `ShopOrder` (`orderId`, `deliveries`, `payments`, `status: Pending\|Confirmed\|...`) **both registered as Mongoose model `'ShopOrder'` on collection `'shoporders'`**. Whichever initializes first suppresses the other, corrupting queries and breaking either mobile ShopOrders or ERP FarmerOrders. Also `index.ts` mounts `routes/shopOrders.ts` on `/api/shop/orders` *before* mobile `shopOrders` inline router (`POST /api/shop/orders` mobile checkout is hijacked!). |
| **HIGH** | **Duplicate `Invoice` Schema (`db.ts` vs `models/invoice.ts`)** | `db.ts` defines active rupee-based `Invoice` (`totalAmount`, `draft\|finalized\|paid\|cancelled`), while `models/invoice.ts` defines an unused paise-based `InvoiceSchema` (`ratePaise`, `totalAmountPaise`, `UNPAID\|PARTIAL\|PAID`, required `tenantId` & `payloadHash`). |
| **HIGH** | **Duplicate Culture Models (`Culture` vs `ShopCulture`) & Broken References** | `db.ts` registers `Culture` (`cultures` collection) which `LedgerEntry`, `Harvest`, `HarvestDraft`, and `DiscountNote` reference, whereas `models/culture.ts` registers `ShopCulture` (`shopculturecycles`) referencing `ShopFarmer`. Meanwhile `routes/invoices.ts` inserts random `new mongoose.Types.ObjectId()` placeholders into `LedgerEntry.cultureId`. |
| **HIGH** | **Dual Farmer Identity Split (`User` vs `ShopFarmer`)** | `Invoice.farmerId`, `SaleReturn.farmerId`, `ShopOrder.farmerId`, and `HarvestDraft.farmerId` are untyped `String`s. Staff Portal writes mobile `User._id` (`users`), while Admin Portal writes `ShopFarmer._id` (`shopfarmers`), causing orphaned ledgers, failed `ShopCulture` lookups, and mismatched `totalCredit`. |
| **HIGH** | **Standalone `Payment` Records Invisible in Ledger** | `POST /api/shop/farmers/:id/payments` creates a `Payment` with a **random `ObjectId` as `invoiceId`** when no `referenceInvoiceId` is given, then decrements `ShopFarmer.totalCredit`. However, `GET /api/shop/farmers/:id/ledger` and `GET /api/ledger` only fetch `Payment.find({ invoiceId: { $in: farmerInvoiceIds } })`, so standalone credit collections **disappear from ledgers**. `Payment` lacks `farmerId` and `type` (`bill_payment \| credit_recovery`). |
| **MEDIUM** | **Inventory & DayClose Data Integrity Gaps** | `Product.stockQuantity` is not updated on `POST /receipts`, `POST /purchase-orders/:id/receive`, `POST /invoices`, or `PUT /dayclose/:id/approve`. `DayClose.date` unique index compares raw `Date` values sensitive to timezone offsets (IST vs UTC midnight). |
| **MEDIUM** | **Missing Performance Indexes & Missing `tenantId` Scoping** | ERP schemas (`Product.isActive`, `Invoice.farmerId`/`createdAt`, `Payment.invoiceId`/`createdAt`, `PurchaseOrder.supplierId`/`status`, `WhatsAppMessage.status`) lack secondary indexes, and ERP collections lack uniform `tenantId` indexes/filters. |
| **MEDIUM** | **`Invoice.idempotencyKey` Unique Sparse Index vs Nulls** | When `idempotencyKey` is omitted (`undefined`), sparse unique works, but any `null` or empty string triggers duplicate key errors. |

---

## 8. Security Issues

| Severity | Finding | Where Found | Remediation Priority |
| :--- | :--- | :--- | :--- |
| **CRITICAL** | **Committed Secrets & Live DB Credentials** | `aquagrow-admin/.env` contains live `MONGODB_URI` credentials and `GEMINI_API_KEY`; `server/seed-admin.mjs`, `server/seed-staff.mjs`, and `aquagrow-admin/seed-admin.mjs` contain hardcoded MongoDB credentials and default admin/staff passwords *(values omitted)* | Rotate MongoDB password & Gemini API key immediately; purge secrets from repo/git history; move `.env` out of version control |
| **CRITICAL** | **Hardcoded OTP Authentication Backdoors** | `server/controllers/authController.ts` accepts static OTP `'1234'` in `/login-otp` and static bypass code `'998974'` in `/reset-password`, `/firebase-login`, and `/firebase-register` | Remove static OTP/token bypasses immediately in production/staging |
| **CRITICAL** | **Client-Side Exposed `GEMINI_API_KEY`** | `aquagrow-admin/vite.config.ts` bundles `process.env.GEMINI_API_KEY` into frontend JS (`src/services/geminiService.ts`) | Proxy all Gemini AI calls exclusively through backend authenticated endpoints |
| **HIGH** | **Unprotected Shop ERP Routes (`authenticate` Only, No Role Guard)** | Mobile `'farmer'` and `'provider'` JWTs pass `authenticate` and can currently read/mutate Shop ERP data on: `invoices.ts` (`GET/POST /`, `/:id/payment`), `sales.ts` (`GET/POST /`, `/calendar`), `shopFarmers.ts` (`GET/POST /`, `/ledger`, `/payments`), `shopCultures.ts` (`GET/POST /`, `/purchases`), `shopOrders.ts` (`GET/POST /`, `/deliveries`, `/payments`), `dayclose.ts` (`POST /`), `harvests.ts` (`POST /`), `receipts.ts` (`POST /`), `reports.ts` (`/sales`, `/stock`, `/credit`), `ledger.ts` (`GET /`), `farmers.ts` (`GET/POST /`), `suppliers.ts` (`GET /`), `products.ts` (`GET /`), `whatsapp.ts` (`POST /invoices/:id`) | Add explicit `requireShopAccess` / permission middleware rejecting `farmer` & `provider` roles on all ERP routes |
| **HIGH** | **`'owner'` Role Lockout & Unused `ShopRole` Permissions** | `owner` is absent from `ADMIN_ROLES` in `middleware/auth.ts` (blocked by `requireAnyAdmin` with `403`); `ShopRole` permissions in `shoproles` are never verified server-side | Add `owner` to `ADMIN_ROLES` and implement middleware enforcing role/permission matrix per endpoint |
| **HIGH** | **Mass Assignment Vulnerabilities** | `routes/shopFarmers.ts` (`PUT /:id` spreads raw `req.body`, allowing tampering with `totalCredit`/`isActive`) and `controllers/staffController.ts` (`updateStaff` spreads raw `req.body`, allowing `role`/`password`/privilege mutation) | Whitelist allowed fields explicitly (`name`, `phoneNumber`, `address`, `village`, `district`, `notes`, etc.) |
| **MEDIUM** | **No Rate Limiter on Staff Login + Broken Admin/Staff Refresh** | `routes/staff.ts` `POST /login` omits `authLimiter`. `authController.ts` `refreshToken` only queries `UserMongo`, failing for `adminusers` and `staffusers` | Attach `authLimiter` to `POST /api/staff/login`; handle `col: 'admin'` & `'staff'` in `/auth/refresh` |
| **MEDIUM** | **Hardcoded Fallback JWT Secrets & No Tenant Isolation** | `utils/auth.ts` falls back to `'dev_secret'` / `'dev_refresh'`; `authenticate` attaches `req.user.tenantId` but no DB query filters by it | Fail fast on missing `JWT_SECRET`/`REFRESH_TOKEN_SECRET` outside test mode; enforce `tenantId` scoping |
| **LOW / MEDIUM** | **Overbroad Vercel CORS Wildcard & Token Storage Risks** | Any `https://*aquagrow*.vercel.app` origin is allowed by CORS; `aquagrow-staff` stores JWT in `localStorage`; `ReportsPage.tsx` `downloadCsv` passes JWT in query string (`?token=`) | Restrict Vercel preview origins via exact allowlist/regex; switch CSV downloads to `fetch()` + `Authorization` header |

---

## 9. Recommended Changes (Protecting Mobile App, Pond, IoT & ESP-NOW)

1. **Strict Namespace & Model Separation (Mobile vs KAKATIYA AQUA NEEDS Shop ERP):**
   - **Never modify** existing mobile/IoT/Pond/ESP-NOW models (`User`, `Pond`, `WaterLog`, `FeedLog`, `MedicineLog`, `SOPLog`, `AeratorLog`, `Esp*`, `HarvestRequest`, `ROIEntry`, `Provider*`) or `/api/farmer/*`, `/api/provider/*`, `/api/espnow/*`, `/api/masterbox/*`, `/api/device/*`, `/api/iot/*`, `/api/admin/intelligence|ponds|water-alerts|iot|feed-logs|medicine-logs`.
   - **Resolve `ShopOrder` collision cleanly:** Rename ERP `ShopOrder` model/collection in `server/models/order.ts` to **`ShopErpOrder`** (`collection: 'shoperporders'`) and mount ERP orders strictly at `/api/shop/erp-orders` and `/api/v1/shop/erp-orders` (keeping `/api/shop/orders` exclusively for the mobile AquaShop inline router in `index.ts` and `/api/admin/shop-orders`).
   - **Remove dead `server/models/invoice.ts`** (unused paise duplicate) so `db.ts` `Invoice` is the single source of truth.
   - **Consolidate Billing Engine:** Retire write paths in `routes/invoices.ts` (or redirect them to `sales.ts` service logic) so every bill goes through ONE transactional billing pipeline with atomic `Product.stockQuantity` deduction, `Batch` FIFO deduction, `ShopFarmer.totalCredit` update, `StockMovement` logging, and `AuditLog`.
   - **Retire legacy `Culture` ambiguity in Shop ERP:** Standardize all Shop ERP references (`ShopCulture`, `Invoice`, `Payment`, `HarvestDraft`, `Ledger`) around `ShopFarmer` (`shopfarmers`) and `ShopCulture` (`shopculturecycles`), adding optional `farmerId` + `cultureId` + `paymentType` (`bill_payment | credit_recovery`) fields to `Payment` and `Invoice` (avoiding bogus random `ObjectId` creation).

2. **Separate Shop Farmers (`ShopFarmer`) Everywhere in Staff & Admin Portals:**
   - Update all `aquagrow-staff` farmer-facing pages (`FarmerRegister`, `InvoiceCreate`, `CultureCycle`, `CreditCollection`, `HarvestDraft`, `Statement`) from `/farmers` to `/shop/farmers`.
   - Keep `/farmers` (`User`) exclusively for AquaGrow Mobile App users in Admin `FarmerManagement.tsx` (Tab 1) and mobile onboarding.

3. **Fix Inventory, Goods Receipt, Day Close & Supplier Payment Gaps:**
   - Update `POST /receipts` and `POST /purchase-orders/:id/receive` to transactionally increment `Product.stockQuantity` (only by `acceptedQty`), create/update `Batch` documents (respecting `batchTracking`/`expiryTracking`), allocate landed costs (`PurchaseExpense`), and record `StockMovement` (`IN`).
   - Implement `SupplierPayment` collection & `POST /api/shop/suppliers/:id/payments` so `SupplierManagement.tsx` & Supplier Ledger reconcile accurately.
   - Auto-compute `openingSnapshot`, `receiptSnapshot`, `salesSnapshot` in `POST /dayclose` using IST (`Asia/Kolkata`) day boundaries, and on owner `PUT /:id/approve`, record adjustment `StockMovement` entries if configured.

4. **Standardize Frontend-Backend Contracts & Double `/api` Fixes:**
   - Remove extra `/api` prefix in `aquagrow-staff/SalesList.tsx`, `aquagrow-admin/SalesManagement.tsx`, `aquagrow-admin/WhatsAppManagement.tsx`.
   - Align `ShopDashboard.tsx` to `routes/dashboard.ts` payload, `SalesCalendar.tsx` to array/map contract + `/sales/daily/:date`, `FarmerOrders.tsx` to `/api/shop/erp-orders`, and `CultureManagement.tsx` + `CultureCycle.tsx` to `shopCultures.ts` + invoice assignment endpoint.
   - Implement missing report endpoints in `routes/reports.ts` (`stock-valuation`, `batch-stock`, `expiry`, `farmer-credit`, `farmer-credit/:id/ledger`, `gst`, `purchase-expenses`, plus `?format=csv` streaming via `Authorization` header).
   - Remove `storageService.ts` mock dependencies from any Shop ERP / RBAC workflows and wire `RBACManagement` + `ShopStaffManagement` cleanly.

5. **Security & Brand Hardening for KAKATIYA AQUA NEEDS:**
   - Rotate compromised secrets, remove seed plaintext passwords & `.env` credentials from repos, remove `'1234'` / `'998974'` OTP bypasses, and move `GEMINI_API_KEY` server-side.
   - Fix `ADMIN_ROLES` (include `'owner'`), introduce `requireStaffOrAdmin` (`['owner', 'shop_manager', 'billing_staff', 'stock_staff', ...ADMIN_ROLES]`) + `requirePermission('...')` backed by `ShopRole`, lock down every Shop ERP endpoint against `farmer`/`provider` tokens, fix mass assignment, and add `authLimiter` to `POST /api/staff/login`.
   - Brand UI headers, login pages, WhatsApp templates, and printable/PDF invoices for **KAKATIYA AQUA NEEDS**.

---

## 10. Implementation Plan (Phased & Zero-Regression)

### Phase 0: Security Hygiene & Environment Cleanup (Immediate)
1. Rotate MongoDB Atlas password, JWT/Refresh secrets, and Gemini API key; remove `.env` credentials and plaintext seed credentials from `aquagrow-admin` & `aquagrow-core-api`.
2. Remove `'1234'` and `'998974'` OTP backdoors in `authController.ts`; require real `JWT_SECRET`/`REFRESH_TOKEN_SECRET` in `utils/auth.ts`.
3. Add `'owner'` to `ADMIN_ROLES`, add `authLimiter` to `POST /api/staff/login`, fix mass assignment in `staffController.ts` and `shopFarmers.ts`, and deploy `CORS_ORIGINS` config.

### Phase 1: Data Model Disambiguation & Route Guarding (Backend Core)
1. Separate ERP orders (`ShopErpOrder` / `shoperporders` at `/api/shop/erp-orders`) from mobile `ShopOrder` (`/api/shop/orders` stays untouched for mobile app/providers).
2. Remove dead `server/models/invoice.ts`; extend `Invoice`, `Payment`, and `PurchaseExpense` / new `SupplierPayment` for `ShopFarmer._id`, `cultureId`, `type`, and `tenantId`.
3. Create shared `requireErpAccess` + `requirePermission` middleware enforcing role & `ShopRole` rules so mobile `farmer`/`provider` tokens receive `403` on ERP endpoints without affecting mobile routes.
4. Add MongoDB indexes (`{ farmerId, createdAt }` on `Invoice`, `Payment`, `ShopCulture`, etc.) via non-destructive migration script (preserving existing documents).

### Phase 2: Atomic Inventory, Billing, PO Receipt & Day Close Services (Backend)
1. Extract shared transactional domain services (`billingService`, `inventoryService`, `ledgerService`) using unit conversions (`utils/unitConversion.ts`) and rupee/paise consistency (`utils/money.ts`).
2. Wire `POST /receipts` and `POST /purchase-orders/:id/receive` to update `Product.stockQuantity`, create `Batch` records, and log `StockMovement`.
3. Unify `POST /api/sales` and `POST /api/invoices` onto `billingService` (stock deduction, `ShopFarmer.totalCredit` update, `ShopCulture` totals update, optional payment & WhatsApp trigger).
4. Add missing endpoints: `POST /suppliers/:id/payments`, `GET /cultures/:id/sales`, `POST /sales/:id/assign-culture`, `GET /dayclose/preview` (server-side snapshot math), WhatsApp `DELETE /templates/:id` + unified env var config, and complete `/reports/*` + CSV exports.

### Phase 3: Admin Portal (`aquagrow-admin`) ERP Fixes & KAKATIYA AQUA NEEDS Branding
1. Fix API paths (remove `/api/api/...`, point Farmer Orders to `/shop/erp-orders`, fix `SalesManagement.tsx`, `SalesCalendar.tsx`, `ShopDashboard.tsx`, `CultureManagement.tsx`, `SupplierManagement.tsx`, `ReportsPage.tsx`, `WhatsAppManagement.tsx`).
2. Add Goods Inward Receipt modal & Transport/Labour Expenses UI inside `WholesaleOrders.tsx` (`POST /:id/receive`, `POST/GET /:id/expenses`).
3. Rebrand Shop ERP module headers, printable receipts/invoices, and login UI cleanly for **KAKATIYA AQUA NEEDS Shop ERP** while keeping AquaGrow platform/IoT admin tools separate.

### Phase 4: Staff Portal (`aquagrow-staff`) Full Alignment
1. Migrate all farmer searches & actions (`FarmerRegister`, `InvoiceCreate`, `CultureCycle`, `CreditCollection`, `HarvestDraft`, `Statement`) from `/farmers` to `/shop/farmers`.
2. Fix `Dashboard.tsx` (use staff-accessible endpoint instead of `requireAnyAdmin` 403), `SalesList.tsx` (remove double `/api` prefix), `CreditCollection.tsx` (wire `/shop/farmers/:id/ledger` & `POST /shop/farmers/:id/payments`), `DayClose.tsx` (preview server snapshots + submit counts), and `ProductList.tsx` / `StockInward.tsx` batch/expiry display.
3. Align fallback API URL in `src/services/api.ts` and add optional `401` refresh token retry handling.

### Phase 5: Verification, Automated Integration Tests & Safe Rollout
1. Add live Express + isolated test DB integration tests in `server/test/` covering: ERP role isolation (`farmer`/`provider` rejected `403`, `owner`/`staff` allowed), PO -> Goods Receipt -> Stock/Batch -> Sale -> Return -> Credit Recovery -> Ledger parity, and **regression checks** verifying Mobile Farmer/Pond/IoT/ESP-NOW & `/api/shop/orders` continue returning `200`/`401` parity.
2. Verify `tsc --noEmit` & production `vite build` across all three repos.
3. Run non-destructive MongoDB backup/snapshot + index/backfill script on staging before production deployment.
