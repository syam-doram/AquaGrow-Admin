# KAKATIYA AQUA NEEDS ERP — Phase 1.5 Staging Database Verification

**Execution Date:** 2026-12-03  
**Mode:** Strictly Non-Mutating & Pre-Phase-2 Verification (No database records modified; no migrations executed; no deployment performed; Phase 2 not started).

---

## 1. Database Isolation Status

| Configuration Target | Observed Host / Target | Database Name | Isolation Status |
|---|---|---|---|
| `aquagrow-core-api/server/.env` (`MONGODB_URI`) | `aquagrow-cluster.k6ux81i.mongodb.net` (`mongodb+srv:`, user `aquagrow_staging_user`, `authSource=admin`) | **`aquagrow_staging`** | **Verified Isolated & Authenticated** |
| `aquagrow-core-api/server/.env` (`STAGING_MONGODB_URI`) | `aquagrow-cluster.k6ux81i.mongodb.net` (`mongodb+srv:`, user `aquagrow_staging_user`, `authSource=admin`, matches `MONGODB_URI`) | **`aquagrow_staging`** | **Verified Isolated & Authenticated** |
| `aquagrow-admin/.env` (`VITE_API_BASE_URL`) | `https://aquagrow-core-api-staging.onrender.com/api` (`VITE_APP_ENV=staging`) | N/A | Isolated to staging API host; no DB URI stored. |
| `aquagrow-staff/.env` | Not present locally during env check (centralized API client enforces explicit base URL without production fallback) | N/A | No local production DB/API target configured. |
| `aquagrow-core-api/render.yaml` (`aquagrow-core-api-staging`) | `envVars`: `MONGODB_URI` (`sync: false`), `NODE_ENV=production` | Configured in Render dashboard | Pending owner verification in Render dashboard that `MONGODB_URI` uses `aquagrow_staging_user` on `aquagrow_staging`. |

- **Live Connection, Auth & Permission Check (`2026-12-03T08:28:32.985Z`):**
  - Executed [`server/scripts/inspect-shop-erp-staging.mjs`](file:///C:/Users/syamk/Downloads/Github%20repos/aquagrow-core-api/server/scripts/inspect-shop-erp-staging.mjs) (`exit code 0`), which auto-loaded `server/.env`, read **only** `STAGING_MONGODB_URI`, validated `username === 'aquagrow_staging_user'` and DB `/aquagrow_staging` **before** connecting (`validateStagingConnectionUri()`), applied the Windows loopback DNS SRV fallback (`8.8.8.8`/`1.1.1.1`) for `mongodb+srv://`, connected with `readPreference: 'secondaryPreferred'` + `retryWrites: false`, and ran the `connectionStatus: 1, showPrivileges: true` audit (`assertStagingUserIsolated()`).
  - **Atlas Privilege Audit Result (`permissionVerification`):**
    - `stagingDbScopedVerified`: **`true`**
    - `username`: **`aquagrow_staging_user`**
    - `roles`: **`[{ "role": "readWrite", "db": "aquagrow_staging" }]`**
    - `privilegeCount`: **`2`** (strictly scoped to `aquagrow_staging`; **zero** permissions on `aquagrow`, `test`, `admin`, or cluster-wide admin resources).
  - **Code-Enforced Non-Mutating Inspection:** Because `aquagrow_staging_user` holds `readWrite` permissions on `aquagrow_staging` for full Phase 2 staging development and testing, **non-mutating inspection behavior is enforced by `inspect-shop-erp-staging.mjs` application code (`find`, `countDocuments`, `listCollections`, `listIndexes`, and read-only session/status checks; zero inserts, updates, deletes, index creates, or drops), not by database-level read-only permissions** (`nonMutatingEnforcement: "APPLICATION_CODE_ONLY (DB user holds staging-scoped readWrite on aquagrow_staging)"`).
  - **Note on Backend Server Startup (`server/db.ts`):** When running `aquagrow-core-api` locally on Windows hosts where Node's `dns.getServers()` defaults to `127.0.0.1`, `mongodb+srv://` URIs still need local DNS forwarders or direct shard hosts unless DNS resolution resolves external SRV records cleanly.

---

## 2. Collection Inventory

Verified live from `aquagrow_staging` at `2026-12-03T08:28:32.985Z` (`63` total collections: `10` populated, `53` empty; non-`_id` indexes noted):

- **Mobile & IoT Collections (`24` inspected — Do Not Alter):**
  - Populated: `ponds` (`2`), `users` (`1`; index `phoneNumber_1_role_1` unique).
  - Empty (`0` docs): `aeratorlogs`, `cultures`, `espcommands` (`masterMac_1_status_1_issuedAt_1`, `pondId_1_createdAt_-1`, `targetBoxId_1`), `espdevices` (`mac_1` unique, `boxId_1` sparse, `apiKey_1` unique, `masterMac_1_role_1`, `masterId_1_role_1`, `userId_1_pondId_1`, `pondIds_1_role_1`), `espdiscoverqueue` (`boxId_1` unique, `userId_1_pondId_1`, TTL `discoveredAt_1` `86400s`), `espheartbeats` (TTL `at_1` `7200s`, `deviceId_1_at_-1`), `espsensorreadings` (TTL `recordedAt_1` `7776000s`, `pondId_1_recordedAt_-1`, `deviceId_1_recordedAt_-1`), `expenses`, `feedlogs`, `harvestrequests`, `medicinelogs`, `notificationlogs`, `providerchats` (`providerId_1`), `providerfarmerlinks` (`providerId_1`), `providerinventories` (`providerId_1`), `providerledgers` (`providerId_1`), `providerorders` (`providerId_1`), `providerprofiles` (`userId_1` unique), `providerratecards` (`providerId_1`), `roientries`, `soplogs`, `waterlogs`.
- **Shared Auth & Subscription Collections (`4` inspected):**
  - `adminusers` (`1`; index `phoneNumber_1` unique), `refreshtokens` (`14`; index `token_1` unique), `subscriptions` (`2`), `staffusers` (`2`; index `email_1` unique).
- **Shop ERP, HR & WhatsApp Collections (`35` inspected):**
  - Populated: `auditlogs` (`18`; index `tenantId_1`), `products` (`15`; index `code_1` unique), `shopfarmers` (`3`; index `phoneNumber_1` unique), `suppliers` (`1`).
  - Empty (`0` docs): `batches` (`productId_1_batchNumber_1` unique), `daycloses` (`idempotencyKey_1` unique sparse, `date_1` unique), `discountnotes` (`cultureId_1_createdBy_1` unique), `goodsreceipts` (`receiptNumber_1` unique), `harvestdrafts`, `harvests` (`cultureId_1_date_1`), `hrattendance`, `hrcandidates`, `hremployees` (`empId_1` unique, `email_1` unique), `hrfnf`, `hrjobs`, `hrleaves`, `hrnotifications`, `hrpayroll`, `hrperformance`, `hrtickets` (`ticketId_1` unique), `invoices` (`idempotencyKey_1` unique sparse), `ledgerentries`, `payments` (`idempotencyKey_1` unique sparse), `purchaseexpenses`, `purchaseorders` (`poNumber_1` unique), `receipts` (`invoiceNumber_1` unique), `salereturns` (`farmerId_1`, `returnNumber_1` unique), `shopculturecycles` (`cultureId_1` unique, `farmerId_1_status_1`), `shoporders` (`orderId_1` unique, `farmerId_1`, `farmerId_1_status_1`, `orderDate_-1`), `shoproles` (`name_1` unique, `roleKey_1` unique), `stockmovements` (`tenantId_1`), `whatsappalertsettings` (`alertType_1` unique), `whatsappjobs`, `whatsappmessages`, `whatsapptemplates` (`name_1` unique).
- **Not Yet Materialized in Staging (`0` collections named `shoperporders`):** `ShopErpOrder` (`shoperporders`) has no physical collection in `aquagrow_staging` yet and will be created automatically on first Phase 2 write or index synchronization.

---

## 3. Existing Document Counts

- **Live Staging Totals (`aquagrow_staging`):** **`59`** total documents across **`63`** collections (`53` collections at `0` docs):

| Collection | Document Count | Observed Non-`_id` Indexes | Notes from `schemaSummary` |
|---|---|---|---|
| `auditlogs` | **`18`** | `tenantId_1` | `action`, `collection`, `documentId`, `after` (object), `before` (null), `tenantId`, `userId` |
| `products` | **`15`** | `code_1` (unique) | `approvedSellingRate` on `1/15` docs; all `15` carry `baseStockUnit`, `batchTracking`, `category`, `code`, `company`, `mrp`, `packSize`, `gstRate`, `stockQuantity` |
| `refreshtokens` | **`14`** | `token_1` (unique) | `token`, `expiryDate`, `userId` |
| `shopfarmers` | **`3`** | `phoneNumber_1` (unique) | `name`, `phoneNumber`, `email`, `address`, `village`, `district`, `totalCredit`, `isActive`, `createdBy`, `notes` (`2/3`) |
| `staffusers` | **`2`** | `email_1` (unique) | `name`, `email`, `role`, `tenantId`, `active` (boolean) |
| `subscriptions` | **`2`** | — | `planName`, `status`, `features`, `startDate`, `endDate` (`1/2`), `userId` |
| `ponds` | **`2`** | — | `name`, `species`, `size`, `seedCount`, `status`, `waterType`, `userId`, `aerators` |
| `adminusers` | **`1`** | `phoneNumber_1` (unique) | `name`, `email`, `phoneNumber`, `role`, `isActive` (boolean), `lastLogin` |
| `suppliers` | **`1`** | — (no secondary index) | `name`, `email`, `address`, `isActive` |
| `users` | **`1`** | `phoneNumber_1_role_1` (unique) | `name`, `phoneNumber`, `email`, `role`, `farmSize`, `location`, `subscriptionStatus`, `language`, `theme` |
| All other `53` collections | **`0`** | (listed in Section 2) | Includes `invoices`, `payments`, `ledgerentries`, `batches`, `stockmovements`, `purchaseorders`, `receipts`, `goodsreceipts`, `salereturns`, `daycloses`, `shoporders`, `shoproles`, `shopculturecycles`, `harvestdrafts`, `harvests` |

---

## 4. Schema Conflicts

Code-level and live `aquagrow_staging` inspection verified these schema conditions before Phase 2 writes:

1. **`ShopOrder` vs. `ShopErpOrder` (Isolated in code Phase 1; residual `shoporders` index noted):**
   - Inline mobile [`ShopOrder`](file:///C:/Users/syamk/Downloads/Github%20repos/aquagrow-core-api/server/index.ts#L1356-L1380) (`shoporders`) uses `farmerId (String)`, `providerId`, `deliveryFee`, `items[].qty`, `subtotal`, and `status: assigned|confirmed|shipped|delivered|cancelled`.
   - ERP [`ShopErpOrder`](file:///C:/Users/syamk/Downloads/Github%20repos/aquagrow-core-api/server/models/order.ts) (`shoperporders`) uses `orderId`, `items[].orderedQuantity`, `deliveries[]`, `payments[]`, and `status: Pending|Confirmed|Partially Delivered|Delivered|Cancelled`.
   - **Live Staging Scan (`shopOrderClassificationSummary`):** `totalInShopOrders: 0`, `alreadyInShopErpOrders: 0`, `mobileAquaShopCount: 0`, `erpOrderToMoveCount: 0`, `ambiguousCount: 0` (`shoperporders` does not exist yet).
   - **Live Index Warning (`shoporders`):** `shoporders` currently holds legacy indexes from the pre-Phase-1 ERP model collision, including non-sparse unique `orderId_1` (`unique: true, sparse: false`), `farmerId_1`, `farmerId_1_status_1`, and `orderDate_-1`. Because mobile AquaShop `ShopOrder` docs do not populate `orderId`, inserting multiple mobile orders would hit a duplicate-null error unless `orderId_1` is dropped cleanly during controlled Phase 2 index cleanup.
2. **Duplicate `Invoice` Model (Resolved in code Phase 1; zero legacy invoice docs in staging):**
   - Conflicting `models/invoice.ts` definition removed; [`server/models/invoice.ts`](file:///C:/Users/syamk/Downloads/Github%20repos/aquagrow-core-api/server/models/invoice.ts) now re-exports `Invoice` from `server/db.ts` (`totalAmount`, `items[].unitPrice`, `status: draft|finalized|paid|cancelled`).
   - UI schema gap remains for Phase 2: `SalesManagement.tsx` and `SalesList.tsx` expect `invoiceNumber`, `grandTotal`, `paymentMethod`, and `paidAmount`, which `db.ts` `Invoice` does not currently store.
3. **`Culture` vs. `ShopCulture`:**
   - Mobile `Culture` (`cultures`: `0` docs) requires `pondId` + `crop`; ERP `ShopCulture` (`shopculturecycles`: `0` docs) references `ShopFarmer` + `cultureId`. Both collections remain physically separated.
4. **Role Enum Split (`adminusers` vs. `staffusers`), `shoproles`, and `products` Schema Observations:**
   - `server/db.ts` `ADMIN_ROLES_ENUM` omits `'owner'`, while `staffusers` (`2` docs, field `active`) stores `'owner'` and Shop staff accounts (`billing_staff`, `stock_staff`, `shop_manager`) whereas `adminusers` (`1` doc) uses `isActive`.
   - **`shoproles` (`0` docs):** No custom `ShopRole` documents exist yet in `aquagrow_staging`, so staff RBAC currently relies on the code-level baseline permission mapping until roles are seeded or created.
   - **`products` (`15` docs) vs `batches` (`0` docs):** All `15` `products` docs carry `stockQuantity`, `batchTracking`, `expiryTracking`, `baseStockUnit`, `packSize`, and `mrp`; only `1/15` carries `approvedSellingRate`, and no `batches` or `stockmovements` exist yet.
   - **`suppliers` (`1` doc):** Only `_id_` index exists today (no unique phone/GST/code index).

---

## 5. Monetary Unit Verification

- **Codebase Unit Verification:** Every active Shop ERP model and route (`db.ts`, `invoices.ts`, `sales.ts`, `purchaseOrders.ts`, `receipts.ts`, `suppliers.ts`, `shopFarmers.ts`, `ledger.ts`, `reports.ts`, `dashboard.ts`, `shopOrders.ts`) operates in **plain decimal rupees (`₹`)**. The removed duplicate `models/invoice.ts` draft was never wired at runtime.
- **Live Staging Record Unit Verification (`invoiceUnitAudit`):** **`totalInvoices: 0`**, `activeRupeeShapeCount: 0`, `mixedOrUnverifiedCount: 0`, `withDecimalFractionsCount: 0`, `allIntegerAmountsCount: 0`. Zero conflicting legacy invoices exist in `aquagrow_staging`, giving a clean baseline for Phase 2 additive `*Paise` integer columns (`Math.round(rupees * 100)`).

---

## 6. Farmer Reference Inconsistencies

- **Codebase Findings:**
  - `shopFarmers.ts` and `shopCultures.ts` manage `ShopFarmer` (`shopfarmers`), whereas `farmers.ts` (`/api/farmers`) reads and creates mobile `User` documents (`users`, `role: 'farmer'`).
  - Frontend ERP forms (including `aquagrow-staff` `FarmerRegister.tsx`, `InvoiceCreate.tsx`, `HarvestDraft.tsx`, `Statement.tsx`, `CreditCollection.tsx`, `CultureCycle.tsx`) call `/api/farmers` (`users`), whereas `ShopCulture` (`POST /api/shop/cultures`) validates against `ShopFarmer` (`404` if a mobile `User` ID is passed).
  - `Invoice.farmerId` (`db.ts`), `HarvestDraft.farmerId` (`db.ts`), and `ShopErpOrder.farmerId` (`models/order.ts`) are `String` fields without DB-level foreign-key enforcement.
- **Live Orphan / Duplicate Counts (`farmerAndReferenceAudit`):**
  - `shopFarmersCount: 3`, `mobileUsersCount: 1`.
  - `duplicateFarmerPhones: 0`, `shopAndMobilePhoneOverlapCount: 0`.
  - `invoiceFarmerRefs.total: 0` (`orphanedCount: 0`, `matchedMobileUser: 0`).
  - `cultureFarmerRefs.total: 0` (`orphanedCount: 0`).
  - `erpOrderFarmerRefs.total: 0` (`orphanedCount: 0`).
  - `harvestDraftFarmerRefs.total: 0` (`orphanedCount: 0`).
  - `saleReturnFarmerRefs.total: 0` (`orphanedCount: 0`).
  - `standalonePaymentsWithoutValidInvoiceCount: 0`.

---

## 7. Inventory Inconsistencies

- **Codebase Audit:**
  - [`routes/receipts.ts`](file:///C:/Users/syamk/Downloads/Github%20repos/aquagrow-core-api/server/routes/receipts.ts) (`POST /`) and [`routes/purchaseOrders.ts`](file:///C:/Users/syamk/Downloads/Github%20repos/aquagrow-core-api/server/routes/purchaseOrders.ts) (`POST /:id/receive`) insert `StockMovement` IN rows **without** incrementing `Product.stockQuantity` or updating `Batch` quantities.
  - [`routes/invoices.ts`](file:///C:/Users/syamk/Downloads/Github%20repos/aquagrow-core-api/server/routes/invoices.ts) (`POST /`) inserts `StockMovement` OUT **without** decrementing `Product.stockQuantity` or `Batch` quantities; `PUT /:id/cancel` performs zero stock restoration.
  - [`routes/sales.ts`](file:///C:/Users/syamk/Downloads/Github%20repos/aquagrow-core-api/server/routes/sales.ts) (`POST /`) decrements `Product.stockQuantity` inside a Mongoose transaction using `Math.max(0, stockQuantity - qty)` (masks negative stock, ignores `Batch` quantities).
  - [`routes/dayclose.ts`](file:///C:/Users/syamk/Downloads/Github%20repos/aquagrow-core-api/server/routes/dayclose.ts) (`PUT /:id/approve`) stores variance snapshots without applying stock adjustments or emitting `StockMovement` records.
- **Live Staging Inventory Delta (`inventoryAudit`):** `negativeProducts: 0`, `negativeBatches: 0`, `batchVsProductMismatches: 0`, `invoiceItemsMissingBatchId: 0`, `invoiceItemsWithOrphanBatchId: 0`. Note that `15` `products` docs exist in staging while `batches` (`0` docs) and `stockmovements` (`0` docs) are empty — Phase 2 Step 6 must establish an owner-approved opening batch / DayClose stock baseline for any tracked `products` before enabling strict transactional FEFO deduction.

---

## 8. Ledger Inconsistencies

- **Codebase Audit:**
  - `LedgerEntry` (`db.ts:679-685`) requires `cultureId` (`Culture`), and [`routes/invoices.ts`](file:///C:/Users/syamk/Downloads/Github%20repos/aquagrow-core-api/server/routes/invoices.ts#L186) inserts a random `new mongoose.Types.ObjectId()` for `cultureId`, leaving invoices disconnected from `ShopFarmer` and `ShopCulture`.
  - [`routes/sales.ts`](file:///C:/Users/syamk/Downloads/Github%20repos/aquagrow-core-api/server/routes/sales.ts) does not create `LedgerEntry` documents when billing or cancelling.
  - [`routes/shopFarmers.ts`](file:///C:/Users/syamk/Downloads/Github%20repos/aquagrow-core-api/server/routes/shopFarmers.ts#L267) `POST /:id/payments` creates standalone recovery `Payment` documents with a random `new mongoose.Types.ObjectId()` as `invoiceId` when no `referenceInvoiceId` is passed, causing those recovery payments to be omitted by `GET /api/shop/farmers/:id/ledger` and `GET /api/ledger` (which query payments only by `invoiceId: { $in: invoiceIds }`), while `ShopFarmer.totalCredit` decreases.
- **Live Missing Ledger & Balance Discrepancy Counts (`ledgerAudit`):** `ledgerEntriesCount: 0`, `nonCancelledInvoicesMissingLedgerCount: 0`, `ledgerEntriesWithOrphanCultureIdCount: 0`, `creditBalanceDiscrepancyCount: 0`.

---

## 9. Required Migrations

Ordered migration workflow documented in [`SHOP_ERP_DB_MIGRATION_PLAN.md`](file:///c:/Users/syamk/Downloads/aquagrow-admin/SHOP_ERP_DB_MIGRATION_PLAN.md#L156-L186) and generated as a live dry-run manifest via [`dry-run-shop-erp-reconciliation.mjs`](file:///C:/Users/syamk/Downloads/Github%20repos/aquagrow-core-api/server/scripts/dry-run-shop-erp-reconciliation.mjs) (`generatedAt: 2026-12-03T08:28:46.856Z`, `dryRunOnly: true`):

1. Pre-migration snapshot export & SHA-256 verification (`targetCount: 59` total staging docs; `BACKUP_ONLY`).
2. Unambiguous `SHOP_ERP_ORDER` separation from `shoporders` -> `shoperporders` (`plannedCount: 0`, `quarantinedAmbiguousIds: 0`), plus controlled cleanup of the legacy non-sparse `orderId_1` unique index on `shoporders` before mobile AquaShop writes.
3. `ShopFarmer` phone deduplication & mobile `User` vs `ShopFarmer` reference reconciliation (`duplicatePhoneClusters: 0`, `invoiceFarmerOrphans: 0`, `invoiceFarmerMobileUserLinks: 0`, `cultureFarmerMobileUserLinks: 0`).
4. Standalone credit recovery `Payment` & `LedgerEntry` backfill (`standalonePaymentsToReconcile: 0`, `missingInvoiceLedgerRows: 0`, `syntheticOrphanCultureLedgerRows: 0`, `creditDiscrepanciesForReview: 0`).
5. Additive `*Paise` integer field backfill (`totalInvoices: 0`, `activeRupeeShapeCount: 0`, `mixedShapeRequiringManualCheck: 0`).
6. Batch-to-Product opening stock baseline reconciliation via approved DayClose before enforcing strict transactional FEFO deduction (`negativeProducts: 0`, `negativeBatches: 0`, `productBatchMismatches: 0`, `invoiceItemsMissingBatchId: 0`).

- **Dry-Run Cutover Gate Metrics (`reconciliationChecks.mustEqualZeroBeforeCutover`):** `ambiguousOrdersRequiringManualTriage: 0`, `mixedShapeInvoicesRequiringUnitCheck: 0`, `negativeProducts: 0`.

---

## 10. Transaction Support

- **Application Code Readiness:** `server/routes/sales.ts` (`POST /`, `POST /:id/returns`, `POST /:id/cancel`) already uses `mongoose.startSession()` + `session.startTransaction()` across multiple collections. `invoices.ts`, `receipts.ts`, `purchaseOrders.ts`, `shopFarmers.ts`, and `dayclose.ts` do not currently use transactions.
- **Atlas Topology Indicators:** SRV DNS resolution for `aquagrow-cluster.k6ux81i.mongodb.net` returned three replica-set shard members (`ac-kpxhhi1-shard-00-{00,01,02}.k6ux81i.mongodb.net:27017`), which normally support multi-document transactions on MongoDB 4.0+.
- **Live Staging Transaction Smoke Check (`verifyTransactionSupport()`):** **VERIFIED (`SUPPORTED_READ_TX_ABORTED_OK`)** on replica set `atlas-136wk4-shard-0` (`isWritablePrimary: true`, `secondary: false`, `maxWireVersion: 25`, `logicalSessionTimeoutMinutes: 30`, `multiDocumentTransactionsSupported: true`, `transactionSmokeError: null`). Non-mutating `startTransaction()` + `findOne` (with explicit `readPreference: 'primary'`) + `abortTransaction()` completed cleanly on `aquagrow_staging`.

---

## 11. Pending Security Actions & Authentication Regression Verification

### Pending Manual Security Actions (Owner Action Required — No Secrets Exposed)
From [`SHOP_ERP_SECURITY_CHECKLIST.md`](file:///c:/Users/syamk/Downloads/aquagrow-admin/SHOP_ERP_SECURITY_CHECKLIST.md):
- [x] Local [`aquagrow-core-api/server/.env`](file:///C:/Users/syamk/Downloads/Github%20repos/aquagrow-core-api/server/.env) `MONGODB_URI` and `STAGING_MONGODB_URI` updated by owner to target `aquagrow_staging_user` on `aquagrow_staging`, and Atlas password reset verified via live inspection.
- [ ] Confirm in Render staging (`aquagrow-core-api-staging`) that `MONGODB_URI` points strictly to `aquagrow_staging` with `aquagrow_staging_user`.
- [ ] Rotate the production MongoDB Atlas DB user (`syamkdoram_db_user`) password previously stored in `server/.env` and earlier seed script revisions.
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

**STATUS: READY FOR PHASE 2 (PENDING OWNER APPROVAL)**

All Phase 1.5 staging database verification prerequisites are complete and verified clean on `aquagrow_staging`:
1. **Connectivity & Isolation Verified:** `MONGODB_URI` and `STAGING_MONGODB_URI` in `server/.env` authenticate cleanly as `aquagrow_staging_user` with `readWrite` restricted exclusively to `aquagrow_staging` (`privilegeCount: 2`, zero cross-DB or production access).
2. **Live Inspection & Dry-Run Reconciliation Completed:** [`inspect-shop-erp-staging.mjs`](file:///C:/Users/syamk/Downloads/Github%20repos/aquagrow-core-api/server/scripts/inspect-shop-erp-staging.mjs) and [`dry-run-shop-erp-reconciliation.mjs`](file:///C:/Users/syamk/Downloads/Github%20repos/aquagrow-core-api/server/scripts/dry-run-shop-erp-reconciliation.mjs) executed cleanly (`63` collections, `59` documents, zero legacy ERP order collisions, zero mixed-unit invoices, zero orphan farmer/ledger references, zero negative stock records, and `SUPPORTED_READ_TX_ABORTED_OK`).
3. **Notes to Carry Into Phase 2 (No Data Mutated Now):**
   - Drop/clean up the legacy non-sparse unique index `orderId_1` left on empty `shoporders` before mobile AquaShop writes documents without `orderId`.
   - Seed/configure `shoproles` entries for staging RBAC testing and initialize opening `Batch` baselines for the `15` existing `products` during Phase 2 inventory implementation.
   - Owner still needs to complete the pending Render env verification and manual credential rotations (`syamkdoram_db_user`, `GEMINI_API_KEY`, `JWT_SECRET`/`REFRESH_TOKEN_SECRET`, legacy seeded accounts, `FACTORY_KEY`/messaging tokens) tracked in [`SHOP_ERP_SECURITY_CHECKLIST.md`](file:///c:/Users/syamk/Downloads/aquagrow-admin/SHOP_ERP_SECURITY_CHECKLIST.md) before live production cutover.

**Phase 2 has NOT started — awaiting owner approval to begin Phase 2 implementation in staging.**
