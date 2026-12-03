# KAKATIYA AQUA NEEDS ERP — Phase 1.5 Staging Database Verification

**Execution Date:** 2026-12-02  
**Mode:** Strictly Read-Only & Offline Safety Verification (No database records modified; no migrations executed; no deployment performed; Phase 2 not started).

---

## 1. Database Isolation Status

| Configuration Target | Observed Host / Target | Database Name | Isolation Status |
|---|---|---|---|
| `process.env.STAGING_MONGODB_URI` | Not set | `null` | **BLOCKED / MISSING** — Must be explicitly set to `.../aquagrow_staging`. |
| Windows User / Machine `STAGING_MONGODB_URI` | Not set (`False`) | `null` | **BLOCKED / MISSING** |
| `aquagrow-core-api/server/.env` (`MONGODB_URI`) | `ac-k6ux81i-shard-00-{00,01,02}.mongodb.net:27017` (`mongodb:`, credentials present) | **`aquagrow`** | **Production / Shared Default DB** — Explicitly rejected for Phase 1.5 inspection. |
| `aquagrow-admin/.env` (`VITE_API_BASE_URL`) | `https://aquagrow-core-api-staging.onrender.com/api` (`VITE_APP_ENV=staging`) | N/A | Isolated to staging API host; no DB URI stored. |
| `aquagrow-staff/.env` (`VITE_API_BASE_URL`) | `https://aquagrow-core-api-staging.onrender.com/api` | N/A | Isolated to staging API host; no DB URI stored. |
| `aquagrow-core-api/render.yaml` (`aquagrow-core-api-staging`) | `envVars`: `MONGODB_URI` (`sync: false`), `NODE_ENV=production` | Configured in Render dashboard | Verify in Render dashboard that synced `MONGODB_URI` targets `aquagrow_staging`. |

- **Script Safeguards Verified:**
  - Updated [`server/scripts/inspect-shop-erp-staging.mjs`](file:///C:/Users/syamk/Downloads/Github%20repos/aquagrow-core-api/server/scripts/inspect-shop-erp-staging.mjs) so it reads **only** `STAGING_MONGODB_URI`, removes all `MONGODB_URI` fallbacks and override flags, rejects `aquagrow`, `*prod*`, unspecified, or any non-`aquagrow_staging` database before connecting (`validateStagingConnectionUri()`), connects with `readPreference: 'secondaryPreferred'` + `retryWrites: false`, and verifies read-only `aquagrow_staging`-only privileges via `connectionStatus` (`assertStagingUserReadOnlyAndIsolated()`).
  - Running `node scripts/inspect-shop-erp-staging.mjs` against the current workspace safely exited `1` with `[inspect-shop-erp-staging] Missing STAGING_MONGODB_URI. Refusing to connect or fall back to MONGODB_URI.` — **zero queries hit `aquagrow`**.

---

## 2. Collection Inventory

> [!IMPORTANT]
> **Live `aquagrow_staging` Scan Not Executed:** Because `STAGING_MONGODB_URI` is not configured locally and accessing `aquagrow` is prohibited, live collection names, indexes, and BSON field histograms in Atlas could not be queried. Below is the static codebase collection inventory that [`inspect-shop-erp-staging.mjs`](file:///C:/Users/syamk/Downloads/Github%20repos/aquagrow-core-api/server/scripts/inspect-shop-erp-staging.mjs) will inspect once `STAGING_MONGODB_URI` is provided:

- **Mobile & IoT Collections (Do Not Alter):** `users`, `subscriptions`, `ponds`, `feedlogs`, `medicinelogs`, `waterlogs`, `soplogs`, `expenses`, `refreshtokens`, `harvestrequests`, `roientries`, `notificationlogs`, `aeratorlogs`, `adminusers`, `espdevices`, `espsensorreadings`, `espcommands`, `espheartbeats`, `espdiscoverqueue`, `cultures` (mobile pond culture), `shoporders` (`ShopOrder`, mobile AquaShop).
- **Shop ERP Collections:** `staffusers` (`AdminUser` staff alias), `shoproles` (`ShopRole`), `shopfarmers` (`ShopFarmer`), `shopculturecycles` (`ShopCulture`), `shoperporders` (`ShopErpOrder`, new isolated collection), `products`, `batches`, `receipts`, `goodsreceipts`, `stockmovements`, `invoices`, `payments`, `daycloses`, `ledgerentries`, `harvests`, `discountnotes`, `whatsappjobs`, `harvestdrafts`, `suppliers`, `purchaseorders`, `purchaseexpenses`, `salereturns`, `auditlogs`, `whatsapplogs`, `whatsapptemplates`, `whatsappsettings`, `whatsappmessages`.

---

## 3. Existing Document Counts

- **Live Staging Document Counts:** **Not Measured** (requires isolated `STAGING_MONGODB_URI` targeting `aquagrow_staging`; zero estimates or synthetic counts reported).

---

## 4. Schema Conflicts

Code-level inspection verified four active or historical schema/contract conflicts requiring staging count inspection before Phase 2 writes:

1. **`ShopOrder` vs. `ShopErpOrder` (Resolved in code Phase 1; historical data check pending):**
   - Inline mobile [`ShopOrder`](file:///C:/Users/syamk/Downloads/Github%20repos/aquagrow-core-api/server/index.ts#L1356-L1380) (`shoporders`) uses `farmerId (String)`, `providerId`, `deliveryFee`, `items[].qty`, `subtotal`, and `status: assigned|confirmed|shipped|delivered|cancelled`.
   - ERP [`ShopErpOrder`](file:///C:/Users/syamk/Downloads/Github%20repos/aquagrow-core-api/server/models/order.ts) (`shoperporders`) uses `orderId`, `items[].orderedQuantity`, `deliveries[]`, `payments[]`, and `status: Pending|Confirmed|Partially Delivered|Delivered|Cancelled`. Historical documents inside `shoporders` must be scanned via `classifyShopOrderDoc()` in `aquagrow_staging`.
2. **Duplicate `Invoice` Model (Resolved in code Phase 1):**
   - Conflicting `models/invoice.ts` definition removed; [`server/models/invoice.ts`](file:///C:/Users/syamk/Downloads/Github%20repos/aquagrow-core-api/server/models/invoice.ts) now re-exports `Invoice` from `server/db.ts` (`totalAmount`, `items[].unitPrice`, `status: draft|finalized|paid|cancelled`).
   - UI schema gap remains for Phase 2: `SalesManagement.tsx` and `SalesList.tsx` expect `invoiceNumber`, `grandTotal`, `paymentMethod`, and `paidAmount`, which `db.ts` `Invoice` does not currently store.
3. **`Culture` vs. `ShopCulture`:**
   - Mobile `Culture` (`cultures`) requires `pondId` + `crop`; ERP `ShopCulture` (`shopculturecycles`) references `ShopFarmer` + `cultureId`. Both collections remain physically separated.
4. **Role Enum Split (`adminusers` vs. `staffusers`):**
   - `server/db.ts` `ADMIN_ROLES_ENUM` omits `'owner'`, while `staffusers` (`models/adminUser.ts`) stores `'owner'` and Shop staff accounts (`billing_staff`, `stock_staff`, `shop_manager`).

---

## 5. Monetary Unit Verification

- **Codebase Unit Verification:** Every active Shop ERP model and route (`db.ts`, `invoices.ts`, `sales.ts`, `purchaseOrders.ts`, `receipts.ts`, `suppliers.ts`, `shopFarmers.ts`, `ledger.ts`, `reports.ts`, `dashboard.ts`, `shopOrders.ts`) operates in **plain decimal rupees (`₹`)**. The removed duplicate `models/invoice.ts` draft was never wired at runtime.
- **Live Staging Record Unit Verification:** **Not Executed** (`inspectInvoiceShape()` is ready in `inspect-shop-erp-staging.mjs` to report integer vs decimal-fraction patterns across all staging invoices once `STAGING_MONGODB_URI` is provided).

---

## 6. Farmer Reference Inconsistencies

- **Codebase Findings:**
  - `shopFarmers.ts` and `shopCultures.ts` manage `ShopFarmer` (`shopfarmers`), whereas `farmers.ts` (`/api/farmers`) reads and creates mobile `User` documents (`users`, `role: 'farmer'`).
  - Frontend ERP forms (including `aquagrow-staff` `FarmerRegister.tsx`, `InvoiceCreate.tsx`, `HarvestDraft.tsx`, `Statement.tsx`, `CreditCollection.tsx`, `CultureCycle.tsx`) call `/api/farmers` (`users`), whereas `ShopCulture` (`POST /api/shop/cultures`) validates against `ShopFarmer` (`404` if a mobile `User` ID is passed).
  - `Invoice.farmerId` (`db.ts`), `HarvestDraft.farmerId` (`db.ts`), and `ShopErpOrder.farmerId` (`models/order.ts`) are `String` fields without DB-level foreign-key enforcement.
- **Live Orphan / Duplicate Counts (`auditFarmerRefs`, `duplicateFarmerPhones`):** **Not Executed** (awaits `STAGING_MONGODB_URI`).

---

## 7. Inventory Inconsistencies

- **Codebase Audit:**
  - [`routes/receipts.ts`](file:///C:/Users/syamk/Downloads/Github%20repos/aquagrow-core-api/server/routes/receipts.ts) (`POST /`) and [`routes/purchaseOrders.ts`](file:///C:/Users/syamk/Downloads/Github%20repos/aquagrow-core-api/server/routes/purchaseOrders.ts) (`POST /:id/receive`) insert `StockMovement` IN rows **without** incrementing `Product.stockQuantity` or updating `Batch` quantities.
  - [`routes/invoices.ts`](file:///C:/Users/syamk/Downloads/Github%20repos/aquagrow-core-api/server/routes/invoices.ts) (`POST /`) inserts `StockMovement` OUT **without** decrementing `Product.stockQuantity` or `Batch` quantities; `PUT /:id/cancel` performs zero stock restoration.
  - [`routes/sales.ts`](file:///C:/Users/syamk/Downloads/Github%20repos/aquagrow-core-api/server/routes/sales.ts) (`POST /`) decrements `Product.stockQuantity` inside a Mongoose transaction using `Math.max(0, stockQuantity - qty)` (masks negative stock, ignores `Batch` quantities).
  - [`routes/dayclose.ts`](file:///C:/Users/syamk/Downloads/Github%20repos/aquagrow-core-api/server/routes/dayclose.ts) (`PUT /:id/approve`) stores variance snapshots without applying stock adjustments or emitting `StockMovement` records.
- **Live Staging Inventory Delta (`inventoryAudit`):** **Not Executed** (awaits `STAGING_MONGODB_URI`).

---

## 8. Ledger Inconsistencies

- **Codebase Audit:**
  - `LedgerEntry` (`db.ts:679-685`) requires `cultureId` (`Culture`), and [`routes/invoices.ts`](file:///C:/Users/syamk/Downloads/Github%20repos/aquagrow-core-api/server/routes/invoices.ts#L186) inserts a random `new mongoose.Types.ObjectId()` for `cultureId`, leaving invoices disconnected from `ShopFarmer` and `ShopCulture`.
  - [`routes/sales.ts`](file:///C:/Users/syamk/Downloads/Github%20repos/aquagrow-core-api/server/routes/sales.ts) does not create `LedgerEntry` documents when billing or cancelling.
  - [`routes/shopFarmers.ts`](file:///C:/Users/syamk/Downloads/Github%20repos/aquagrow-core-api/server/routes/shopFarmers.ts#L267) `POST /:id/payments` creates standalone recovery `Payment` documents with a random `new mongoose.Types.ObjectId()` as `invoiceId` when no `referenceInvoiceId` is passed, causing those recovery payments to be omitted by `GET /api/shop/farmers/:id/ledger` and `GET /api/ledger` (which query payments only by `invoiceId: { $in: invoiceIds }`), while `ShopFarmer.totalCredit` decreases.
- **Live Missing Ledger & Balance Discrepancy Counts (`ledgerAudit`):** **Not Executed** (awaits `STAGING_MONGODB_URI`).

---

## 9. Required Migrations

Ordered migration workflow documented in [`SHOP_ERP_DB_MIGRATION_PLAN.md`](file:///c:/Users/syamk/Downloads/aquagrow-admin/SHOP_ERP_DB_MIGRATION_PLAN.md#L156-L185) and automated as a dry-run manifest via [`dry-run-shop-erp-reconciliation.mjs`](file:///C:/Users/syamk/Downloads/Github%20repos/aquagrow-core-api/server/scripts/dry-run-shop-erp-reconciliation.mjs):

1. Pre-migration snapshot export & SHA-256 verification.
2. Unambiguous `SHOP_ERP_ORDER` separation from `shoporders` -> `shoperporders` (`_id` preserved).
3. `ShopFarmer` phone deduplication & mobile `User` vs `ShopFarmer` reference reconciliation.
4. Standalone credit recovery `Payment` & `LedgerEntry` backfill.
5. Additive `*Paise` integer field backfill after unit verification.
6. Batch-to-Product opening stock baseline reconciliation via approved DayClose before enforcing strict transactional FEFO deduction.

---

## 10. Transaction Support

- **Application Code Readiness:** `server/routes/sales.ts` (`POST /`, `POST /:id/returns`, `POST /:id/cancel`) already uses `mongoose.startSession()` + `session.startTransaction()` across multiple collections. `invoices.ts`, `receipts.ts`, `purchaseOrders.ts`, `shopFarmers.ts`, and `dayclose.ts` do not currently use transactions.
- **Atlas Topology Indicators:** Masked `MONGODB_URI` parameters show replica-set flags (`replicaSet`, `retryWrites`), which normally support multi-document transactions on MongoDB 4.0+.
- **Live Staging Transaction Smoke Check (`verifyTransactionSupport()`):** **Not Executed** (awaits `STAGING_MONGODB_URI` targeting `aquagrow_staging`; designed to execute a non-mutating `startTransaction()` + `findOne` + `abortTransaction()` check).

---

## 11. Pending Security Actions & Authentication Regression Verification

### Pending Manual Security Actions (Owner Action Required — No Secrets Exposed)
From [`SHOP_ERP_SECURITY_CHECKLIST.md`](file:///c:/Users/syamk/Downloads/aquagrow-admin/SHOP_ERP_SECURITY_CHECKLIST.md):
- [ ] Create an isolated `aquagrow_staging` database and a least-privilege **read-only** MongoDB user for Phase 1.5 inspection (and separate staging vs production DB users).
- [ ] Rotate the MongoDB Atlas DB user password previously stored in `server/.env` and earlier seed script revisions.
- [ ] Revoke/rotate `GEMINI_API_KEY` previously present in `aquagrow-admin/.env`, keeping the replacement strictly in Render backend env vars.
- [ ] Rotate `JWT_SECRET` and `REFRESH_TOKEN_SECRET` in Render staging and production (`NODE_ENV=production` in `render.yaml` staging service).
- [ ] Reset/deactivate seeded accounts referenced in legacy `seed-admin.mjs` and `seed-staff.mjs`.
- [ ] Rotate and separate `FACTORY_KEY`, `WHATSAPP_API_TOKEN`, Firebase service account, and Fast2SMS keys between staging and production.

### Authentication Flow Compatibility Verification (Step 18)
Verified via code inspection and `server/test/phase1_security_rbac.test.ts` (**38/38** backend tests pass, `tsc --noEmit` exits `0`):
- **Mobile Farmer & Provider:** Password login (`/api/auth/login`), Fast2SMS OTP (`/api/auth/otp-login`, `/api/auth/otp-register`, `/api/auth/send-otp`), Firebase OTP (`/api/auth/firebase-login`, `/api/auth/firebase-register`), refresh tokens (`/api/auth/refresh`), pond/IoT routes (`/api/user/:id/...`), and Mobile AquaShop (`/api/shop/orders`) remain operational (`col: 'user'`). Static bypasses `'1234'` / `'998974'` were removed.
- **Admin Portal:** `/api/auth/login` (`role: 'admin'`, `adminusers`, `col: 'admin'`), `/api/admin/me`, and `/api/admin/ai/*` work cleanly for `AdminUser` accounts.
- **Staff Portal:** `/api/staff/login` (`staffusers`, `col: 'staff'`), `/api/staff/me`, and `/api/dashboard/staff-summary` work cleanly; `owner` is included in `ADMIN_ROLES`; `api.ts` only clears tokens on `401` (not `403`).
- **IoT / ESP-NOW:** `/api/device/provision`, `/api/masterbox/register` (`FACTORY_KEY`), and `/api/espnow/*` (`X-Device-ApiKey` / `X-API-Key`) are unaffected by JWT changes.
- **Expected Deployment Behavior to Note:**
  1. Enforcing `iss: 'aquagrow-core-api'` and `aud: 'aquagrow-clients'` in `verifyAccessToken()` / `verifyRefreshToken()` (plus rotating JWT secrets) will return `401` for any stale pre-Phase-1 JWT sessions until those users sign in once after deploy.
  2. Accounts with role `'owner'` currently authenticate against `staffusers` (`POST /api/staff/login`), not `adminusers` (`POST /api/auth/login`).

---

## 12. Phase 2 Readiness Status

**STATUS: BLOCKED — DO NOT START PHASE 2 YET**

Phase 2 financial/ledger/inventory code changes and migrations cannot safely begin until:
1. `STAGING_MONGODB_URI` pointing strictly to an isolated `aquagrow_staging` database with read-only inspection credentials is configured.
2. [`server/scripts/inspect-shop-erp-staging.mjs`](file:///C:/Users/syamk/Downloads/Github%20repos/aquagrow-core-api/server/scripts/inspect-shop-erp-staging.mjs) and [`server/scripts/dry-run-shop-erp-reconciliation.mjs`](file:///C:/Users/syamk/Downloads/Github%20repos/aquagrow-core-api/server/scripts/dry-run-shop-erp-reconciliation.mjs) are executed against `aquagrow_staging` and the actual document counts, index diffs, orphan lists, and inventory variances are reviewed in `SHOP_ERP_DB_MIGRATION_PLAN.md` and `SHOP_ERP_STAGING_VERIFICATION.md`.
3. Pending security rotations and staging isolation are confirmed by the owner.
