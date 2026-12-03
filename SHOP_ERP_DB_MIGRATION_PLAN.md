# KAKATIYA AQUA NEEDS ERP — Database & Model Migration Plan (Phase 1 Assessment)

## 1. Staging Database Isolation Status & Safety Boundaries

- **Isolation Check Result (`2026-12-03T08:28:32.985Z` Live Staging Inspection):**
  - Confirmed [`aquagrow-core-api/server/.env`](file:///C:/Users/syamk/Downloads/Github%20repos/aquagrow-core-api/server/.env) sets **both** `MONGODB_URI` and `STAGING_MONGODB_URI` to `mongodb+srv://aquagrow_staging_user:<hidden>@aquagrow-cluster.k6ux81i.mongodb.net/aquagrow_staging` (`authSource=admin`).
  - Executed `node scripts/inspect-shop-erp-staging.mjs` (`exit code 0`, with Windows loopback DNS SRV fallback `8.8.8.8`/`1.1.1.1`) against `aquagrow_staging`: authentication, privilege isolation, schema/index inspection, and replica-set transaction verification succeeded cleanly.
  - **Atlas Permission Verification (`permissionVerification`):** `stagingDbScopedVerified: true` for `aquagrow_staging_user` holding `[{ "role": "readWrite", "db": "aquagrow_staging" }]` (`privilegeCount: 2`), with zero permissions on `aquagrow`, `test`, or cluster-admin namespaces.
  - **Replica-Set Transaction Support (`transactionSupport`):** `atlas-136wk4-shard-0` primary (`maxWireVersion: 25`, `logicalSessionTimeoutMinutes: 30`, `multiDocumentTransactionsSupported: true`, `transactionSmokeResult: "SUPPORTED_READ_TX_ABORTED_OK"`).
- **Script & Security Model Properties:**
  - [`server/scripts/inspect-shop-erp-staging.mjs`](file:///C:/Users/syamk/Downloads/Github%20repos/aquagrow-core-api/server/scripts/inspect-shop-erp-staging.mjs) reads **only** `STAGING_MONGODB_URI` (auto-loading `.env` outside `NODE_ENV=test`), validates user `aquagrow_staging_user` and database `aquagrow_staging` **before** opening any connection (rejecting `aquagrow`, `test`, `*prod*`, and empty/unspecified DB names), connects with `readPreference: 'secondaryPreferred'` + `retryWrites: false`, and verifies `connectionStatus` privileges (`assertStagingUserIsolated()`).
  - **Code-Enforced Non-Mutating Inspection:** Because `aquagrow_staging_user` holds `readWrite` permissions on `aquagrow_staging` for full ERP staging development/testing, non-mutating behavior during inspection (`find`, `countDocuments`, `listCollections`, `listIndexes`, and read-only session/status checks) is **enforced by application code in `inspect-shop-erp-staging.mjs`**, not by database-level read-only permissions.
  - **Dry-Run Reconciliation Manifest:** [`dry-run-shop-erp-reconciliation.mjs`](file:///C:/Users/syamk/Downloads/Github%20repos/aquagrow-core-api/server/scripts/dry-run-shop-erp-reconciliation.mjs) executed at `2026-12-03T08:28:46.856Z` (`dryRunOnly: true`, `targetCount: 59` across `63` collections, `0` conflicts/blockers). All database records remain untouched.

---

## 2. Canonical Collection & Model Inventory

| Collection | Mongoose Model(s) | Classification | Phase 1 Status | Notes & Phase 2 Action |
|---|---|---|---|---|
| `shoporders` | `ShopOrder` ([`server/index.ts`](file:///C:/Users/syamk/Downloads/Github%20repos/aquagrow-core-api/server/index.ts)) | `MIGRATION_REQUIRED` | Explicit `collection: 'shoporders'` added; mobile routes kept on `/api/shop/orders` | Mobile AquaShop canonical collection. If any ERP `ShopErpOrder` docs landed here prior to Phase 1, run dry-run classifier and copy/reconcile ERP docs into `shoperporders` after owner approval. |
| `shoperporders` | `ShopErpOrder` ([`server/models/order.ts`](file:///C:/Users/syamk/Downloads/Github%20repos/aquagrow-core-api/server/models/order.ts)) | `NEW` (Isolated) | Renamed from `ShopOrder` (`shoporders`) to `ShopErpOrder` (`shoperporders`); mounted at `/api/shop/erp-orders`, `/api/shop-orders`, `/api/v1/shop/erp-orders` | Canonical Shop ERP order collection for Admin & Staff portals. |
| `invoices` | `Invoice` ([`server/db.ts`](file:///C:/Users/syamk/Downloads/Github%20repos/aquagrow-core-api/server/db.ts), re-exported by [`server/models/invoice.ts`](file:///C:/Users/syamk/Downloads/Github%20repos/aquagrow-core-api/server/models/invoice.ts)) | `EXTEND` | Conflicting duplicate paise schema in `models/invoice.ts` removed; canonical active schema is `db.ts` | Currently stores rupee floating values. Phase 2 should add additive integer paise columns (`*Paise` or canonical v2 fields) after verifying every existing record's units. |
| `cultures` | `Culture` ([`server/db.ts`](file:///C:/Users/syamk/Downloads/Github%20repos/aquagrow-core-api/server/db.ts)) | `LEGACY_READ_ONLY` (Mobile-bound) | Preserved untouched (`farmerId`, `pondId`, `crop`) | Used for AquaGrow Mobile Pond culture tracking; never merge with Shop ERP `shopculturecycles`. |
| `shopculturecycles` | `ShopCulture` ([`server/models/culture.ts`](file:///C:/Users/syamk/Downloads/Github%20repos/aquagrow-core-api/server/models/culture.ts)) | `REUSE` / `EXTEND` | Distinct collection `shopculturecycles`; `farmerId` refs `ShopFarmer` | Canonical Shop ERP crop/culture cycle collection. Reconcile any early docs whose `farmerId` referenced `users` instead of `shopfarmers`. |
| `shopfarmers` | `ShopFarmer` ([`server/models/shopFarmer.ts`](file:///C:/Users/syamk/Downloads/Github%20repos/aquagrow-core-api/server/models/shopFarmer.ts)) | `REUSE` / `EXTEND` | Canonical Shop ERP farmer identity (`phoneNumber` unique) | Add phone normalization index & optional `linkedAppUserId` in Phase 2 after manual deduplication. |
| `users` | `User` ([`server/db.ts`](file:///C:/Users/syamk/Downloads/Github%20repos/aquagrow-core-api/server/db.ts)) | `REUSE` (Mobile only) | Mobile farmer/provider accounts (`role: 'farmer' \| 'provider'`) | Keep strictly isolated from Shop ERP auth & customer ledger; Phase 2 will stop creating ERP walk-in customers inside `users` via `/api/farmers`. |
| `adminusers` | `AdminUser` ([`server/db.ts`](file:///C:/Users/syamk/Downloads/Github%20repos/aquagrow-core-api/server/db.ts)) | `REUSE` | Admin portal accounts (`super_admin`, `finance_admin`, etc.) | Active status enforced on every request & refresh token issue. |
| `staffusers` | `AdminUser` alias ([`server/models/adminUser.ts`](file:///C:/Users/syamk/Downloads/Github%20repos/aquagrow-core-api/server/models/adminUser.ts)) | `REUSE` | Shop ERP staff & `owner` accounts (`owner`, `shop_manager`, `billing_staff`, `stock_staff`) | `owner` now included in `ADMIN_ROLES`; active flag enforced live. |
| `shoproles` | `ShopRole` ([`server/models/role.ts`](file:///C:/Users/syamk/Downloads/Github%20repos/aquagrow-core-api/server/models/role.ts)) | `REUSE` / `EXTEND` | Expanded `ALL_SYSTEM_PERMISSIONS` (`orders:*`, `dayclose:*`, `harvests:*`) | Middleware now resolves live DB permissions with 30s TTL cache + baseline fallback. |
| `products` | `Product` ([`server/db.ts`](file:///C:/Users/syamk/Downloads/Github%20repos/aquagrow-core-api/server/db.ts)) | `EXTEND` | Holds aggregate `stockQuantity`, `purchaseRate`, `landedCostPerUnit`, `approvedSellingRate` | Sensitive cost fields stripped by `serializeProduct()` for non-financial roles. Needs batch-synchronized stock ledger in Phase 2. |
| `batches` | `Batch` ([`server/db.ts`](file:///C:/Users/syamk/Downloads/Github%20repos/aquagrow-core-api/server/db.ts)) | `EXTEND` / `MIGRATION_REQUIRED` | Batch records (`quantity`, `availableQuantity`, `purchaseRate`, `landedCost`, `unitCost`) | Currently not reliably decremented across all sales/receipts paths. Phase 2 canonical FIFO/FEFO batch ledger needed. |
| `receipts` | `Receipt` ([`server/db.ts`](file:///C:/Users/syamk/Downloads/Github%20repos/aquagrow-core-api/server/db.ts)) | `REUSE` | Direct inward receipts (`purchaseCostPending`, `purchaseCostDetails`) | Redacted by `serializeReceipt()` for non-financial staff. |
| `goodsreceipts` | `GoodsReceipt` (`server/models/goodsReceipt.ts`) | `EXTEND` | PO receiving records (`acceptedQty`, `damagedQty`, `missingQty`) | Phase 2 should unify PO receipt + batch creation + costing flow. |
| `stockmovements` | `StockMovement` (`server/models/stockMovement.ts`) | `EXTEND` | Append-only IN/OUT stock audit log (`quantity`, `type`, `batchId`, `referenceId`) | Backfill & reconciliation required once batch ledger becomes source of truth. |
| `payments` | `Payment` ([`server/db.ts`](file:///C:/Users/syamk/Downloads/Github%20repos/aquagrow-core-api/server/db.ts)) | `MIGRATION_REQUIRED` | Stores `invoiceId`, `amount`, `method`, `details` | Standalone recovery payments in `shopFarmers.ts` generated random `ObjectId` `invoiceId` values. Phase 2 needs explicit `farmerId`, `paymentType`, and allocation rows. |
| `ledgerentries` | `LedgerEntry` ([`server/db.ts`](file:///C:/Users/syamk/Downloads/Github%20repos/aquagrow-core-api/server/db.ts)) | `MIGRATION_REQUIRED` | Currently keyed on `cultureId` (`invoices.ts` inserted random `ObjectId()` `cultureId`) | Phase 2 should introduce canonical farmer ledger referencing `shopfarmers` directly. |
| `suppliers` | `Supplier` (`server/models/supplier.ts`) | `REUSE` | Wholesale suppliers | Sensitive `gstin`, `email`, `notes` stripped for non-financial roles. |
| `purchaseorders` | `PurchaseOrder` (`server/models/purchaseOrder.ts`) | `REUSE` | Wholesale POs & `PurchaseExpense` links | Totals, rates, GST, discounts stripped for non-financial roles. |
| `purchaseexpenses` | `PurchaseExpense` (`server/models/purchaseExpense.ts`) | `REUSE` | Transport/loading/unloading expenses per PO | Restricted to `FINANCIAL_AUTHORIZED_ROLES`. |
| `salereturns` | `SaleReturn` (`server/models/saleReturn.ts`) | `REUSE` | Sales return line items & refund method | Protected under `requireAnyAdmin` + `sales:return`. |
| `daycloses` | `DayClose` ([`server/db.ts`](file:///C:/Users/syamk/Downloads/Github%20repos/aquagrow-core-api/server/db.ts)) | `REUSE` | Daily snapshot vs physical stock count + owner approval | Approval does not yet emit adjustment `StockMovement` entries (Phase 2). |
| `harvestdrafts` | `HarvestDraft` ([`server/db.ts`](file:///C:/Users/syamk/Downloads/Github%20repos/aquagrow-core-api/server/db.ts)) | `REUSE` | Staff harvest weight draft submissions | Requires `harvests:submit` / `harvests:review`. |
| `auditlogs`, `whatsapplogs`, `whatsapptemplates`, `whatsappsettings`, `whatsappmessages` | `AuditLog`, WhatsApp models | `REUSE` | Audit trail and WhatsApp automation records | Protected under `audit:view` and `whatsapp:manage`. |

---

## 3. Section 5 — `ShopOrder` Collision Investigation & Dry-Run Migration Plan

### What Was Colliding
1. **Model & Collection Collision:**
   - [`server/index.ts`](file:///C:/Users/syamk/Downloads/Github%20repos/aquagrow-core-api/server/index.ts#L1356-L1380) registered inline Mongoose model `ShopOrder` (collection `shoporders`) for Mobile AquaShop (`farmerId`, `providerId`, `providerName`, `deliveryFee`, `subtotal`, `location`, `source: 'aqua_shop'`, statuses `assigned | confirmed | shipped | delivered | cancelled`).
   - `server/models/order.ts` previously also registered `mongoose.model('ShopOrder', ...)` on `shoporders` with an incompatible Shop ERP schema (`orderId: 'ORD-YYYYMMDD-XXX'`, `items[].orderedQuantity`, `deliveries[]`, `payments[]`, statuses `Pending | Confirmed | Partially Delivered | Delivered | Cancelled`).
   - Because `server/index.ts` imported `shopOrdersRoutes` -> `order.ts` at startup **before** line 1379 evaluated `(mongoose.models['ShopOrder'] ?? mongoose.model(...))`, `ShopErpOrder`'s schema silently won the `mongoose.models['ShopOrder']` slot at runtime, risking schema validation failures on Mobile AquaShop orders!
2. **Route Shadowing:**
   - `server/index.ts` previously mounted `shopOrdersRoutes` at `['/api/shop/orders', '/api/shop-orders', '/api/v1/shop/orders']`, shadowing Mobile AquaShop's `shopOrders` router at `/api/shop/orders` and `/api/v1/shop/orders`.

### Phase 1 Isolation Changes Applied
- Renamed Shop ERP order model to `ShopErpOrder` using explicit `collection: 'shoperporders'` ([`server/models/order.ts`](file:///C:/Users/syamk/Downloads/Github%20repos/aquagrow-core-api/server/models/order.ts)).
- Explicit `{ timestamps: true, collection: 'shoporders' }` added to Mobile `ShopOrderSchema` in [`server/index.ts`](file:///C:/Users/syamk/Downloads/Github%20repos/aquagrow-core-api/server/index.ts).
- Re-mounted `shopOrdersRoutes` to `['/api/shop/erp-orders', '/api/shop-orders', '/api/v1/shop/erp-orders']`; Mobile `shopOrders` retains `/api/shop/orders` and `/api/v1/shop/orders` with zero contract breakage.
- Updated Admin frontend ([`FarmerOrders.tsx`](file:///c:/Users/syamk/Downloads/aquagrow-admin/src/pages/FarmerOrders.tsx), [`ShopDashboard.tsx`](file:///c:/Users/syamk/Downloads/aquagrow-admin/src/pages/ShopDashboard.tsx)) to call `/shop/erp-orders`.

### Live `aquagrow_staging` Classification Result & Migration Procedure (Dry-Run Complete — No Writes Executed)
1. **Live Staging Inspection Result (`2026-12-03T08:28:32.985Z`):**
   - `shoporders`: **`0` docs** (`alreadyInShopErpOrders: 0`, `mobileAquaShopCount: 0`, `erpOrderToMoveCount: 0`, `ambiguousCount: 0`; `shoperporders` collection not yet created).
   - **Legacy Index Finding:** `shoporders` still contains legacy non-sparse unique `orderId_1` (`unique: true, sparse: false`), plus `farmerId_1`, `farmerId_1_status_1`, and `orderDate_-1` created before Phase 1 model separation. Drop `orderId_1` on `shoporders` cleanly after snapshot before mobile AquaShop writes documents without `orderId`.
2. **Classification Rules (`classifyShopOrderDoc`):**
   - `MOBILE_AQUASHOP`: `source === 'aqua_shop'`, `providerId`/`providerName`/`deliveryFee`/`subtotal`/`location.{lat,lng}` present, mobile `status` (`assigned|confirmed|shipped|delivered`), or `items[].qty`.
   - `SHOP_ERP_ORDER`: `orderNumber` (`ORD-*`), ERP `type` (`whatsapp|phone|walkin`), `approvedBy`/`approvedAt`/`invoiceId`, `items[].quantity`/`orderedQuantity`.
   - `AMBIGUOUS`: conflicting positive signals from both schemas or insufficient discriminating fields.
3. **Migration Execution Rules (Phase 2, After Owner Approval Only):**
   - Export `shoporders` pre-migration snapshot (`mongodump` / JSON backup) with SHA-256 verification.
   - Copy **only** unambiguously classified `SHOP_ERP_ORDER` documents into `shoperporders` while preserving original `_id` values and normalizing fields (`orderNumber` -> `orderId`, etc.).
   - Quarantine any `AMBIGUOUS` document IDs for manual owner review — do **not** delete or guess.
   - Verify reconciliation counts: `mobileCount + erpMovedCount + ambiguousCount === preMigrationShopOrdersCount`.
   - Only remove migrated ERP documents from `shoporders` after verifying Staging UI & mobile orders post-copy.
4. **Rollback Instructions:**
   - Stop writes, delete copied ERP `_id` set from `shoperporders` (or restore `shoporders` & `shoperporders` from pre-migration snapshot), re-verify document counts.

---

## 4. Section 6 — Duplicate `Invoice` & `Culture` Models

### `Invoice` Model & Monetary Unit Audit
- **Model Status:**
  - **Active (`invoices` collection):** `Invoice` in [`server/db.ts`](file:///C:/Users/syamk/Downloads/Github%20repos/aquagrow-core-api/server/db.ts#L631-L647) (`totalAmount`, `items[].unitPrice`, `items[].discountPercent`, `items[].total`, `status: 'draft' | 'finalized' | 'paid' | 'cancelled'`).
  - **Previously Unused / Conflicting:** `server/models/invoice.ts` had defined an unregistered/conflicting `mongoose.model('Invoice', ...)` with paise-commented fields (`grandTotal`, `paidAmount`, `items[].rate`, `items[].gstPercent`, `cultureId`, `orderId`). In Phase 1, that conflicting definition was removed and [`server/models/invoice.ts`](file:///C:/Users/syamk/Downloads/Github%20repos/aquagrow-core-api/server/models/invoice.ts) now re-exports `Invoice` from `../db.js`.
- **Route & Frontend Unit Audit:**
  - `server/routes/invoices.ts` (`POST /`, `GET /`, `/summary`, `/:id/payment`): **rupee decimal** (`totalAmount`, `unitPrice`, `Payment.amount` rounded to 2 decimals).
  - `server/routes/sales.ts` (`POST /`, `GET /`, `/calendar`, `/daily/:date`, `/:id/returns`): **rupee decimal** (`totalAmount`, `unitPrice`, `SaleReturn.totalRefund`).
  - `server/routes/shopOrders.ts`, `purchaseOrders.ts`, `purchaseExpenses.ts`, `receipts.ts`, `suppliers.ts`, `shopFarmers.ts`, `ledger.ts`, `reports.ts`, `dashboard.ts`: **all rupee decimal (`₹`)**.
  - UI note: Both [`SalesManagement.tsx`](file:///c:/Users/syamk/Downloads/aquagrow-admin/src/pages/SalesManagement.tsx) and `SalesList.tsx` (`aquagrow-staff`) expect extra fields (`invoiceNumber`, `grandTotal`, `paymentMethod`, `paidAmount`) from `/sales/invoices`, which are not returned by `db.ts` `Invoice` today (Phase 2 alignment).
- **Canonical Financial Recommendation (Phase 2):**
  - **Live Staging Invoice Audit (`2026-12-03T08:28:32.985Z`):** `totalInvoices: 0`, `activeRupeeShapeCount: 0`, `mixedOrUnverifiedCount: 0`, `withDecimalFractionsCount: 0`, `allIntegerAmountsCount: 0`.
  - Adopt **integer paise (`amountPaise = Math.round(rupees * 100)`)** on all newly created financial records and calculations (e.g., `totalAmountPaise`, `unitPricePaise`, `paidAmountPaise`, `totalCreditPaise`) to eliminate IEEE-754 floating-point drift.
  - **Phase 1 Guardrail:** Existing rupee values in `invoices`, `payments`, `purchaseorders`, `shopfarmers.totalCredit`, `products`, and `batches` are **not modified** in Phase 1. Phase 2 migration must verify existing amounts via `inspectInvoiceShape()` before dual-writing `*Paise` columns and backfilling idempotently.

### `Culture` Model Isolation
- **Mobile Pond Culture (`cultures` collection — [`server/db.ts`](file:///C:/Users/syamk/Downloads/Github%20repos/aquagrow-core-api/server/db.ts#L688-L695)):** Links AquaGrow app `User` (`farmerId`), `Pond` (`pondId`), `crop`, `status: 'active' | 'harvest_pending' | 'closed'`. Used by AquaGrow Mobile Pond & IoT workflows — **must remain separate and untouched**.
- **Shop ERP Culture (`shopculturecycles` collection — [`server/models/culture.ts`](file:///C:/Users/syamk/Downloads/Github%20repos/aquagrow-core-api/server/models/culture.ts)):** `ShopCulture` (`cultureId: 'CULT-YYYY-NNN'`, `farmerId -> ShopFarmer`, `startDate`, `endDate`, `status: 'active' | 'closed'`, `totalPurchased`, `totalPaid`).
- **Recommendation:** `ShopCulture` (`shopculturecycles`) is the canonical Shop ERP culture model. Never merge `cultures` and `shopculturecycles`. Reconcile any frontend callers still calling `/cultures/:id/sales` or `/cultures/:id/payments` (Admin `CultureManagement.tsx`, Staff `CultureCycle.tsx`) to `shopCultures` endpoints in Phase 2, and audit existing `shopculturecycles.farmerId` references against `shopfarmers` vs `users`.

---

## 5. Section 7 — Farmer Model & Ledger Analysis

- **Canonical Shop ERP Customer Recommendation:** `ShopFarmer` (`shopfarmers` collection) should be the sole canonical Shop ERP farmer/customer identity. Mobile `User` (`users`, `role: 'farmer'`) remains dedicated to the AquaGrow Mobile App, Ponds, and IoT.
- **Current Cross-Reference Fragmentation Found:**
  1. `shopfarmers.ts` queries/updates `ShopFarmer` (`shopfarmers`), while `farmers.ts` (`/api/farmers`) queries/creates mobile `User` docs (`users`, `role: 'farmer'`).
  2. Several Staff UI pages (`InvoiceCreate.tsx`, `FarmerRegister.tsx`, `HarvestDraft.tsx`, `Statement.tsx`, `CreditCollection.tsx`, `CultureCycle.tsx`) and Admin `FarmerManagement` Tab 1 / `CultureManagement` pull from `/api/farmers` (`User`) instead of `/api/shop/farmers` (`ShopFarmer`), whereas `shopCultures.ts` validates `ShopFarmer.findById(farmerId)` strictly (`404` if a mobile `User` ID was passed!).
  3. **Invoice & Ledger References:**
     - `Invoice.farmerId` is typed `String` (can hold either a `ShopFarmer._id` or a `User._id`).
     - `invoices.ts` creates `LedgerEntry` with a **random `new mongoose.Types.ObjectId()`** `cultureId` (line 186), disconnecting sales ledger rows from both `ShopCulture` and `ShopFarmer`.
     - `shopFarmers.ts` `POST /api/shop/farmers/:id/payments` creates standalone credit recovery `Payment` documents with **`invoiceId: invoice?._id || new mongoose.Types.ObjectId()`** when no `referenceInvoiceId` is provided (line 267). Because `GET /api/shop/farmers/:id/ledger` and `GET /api/ledger` only load `Payment` docs matching `invoiceId: { $in: invoiceIds }`, standalone recovery payments **disappear from ledger history** even though `ShopFarmer.totalCredit` is decremented!
- **Phase 2 Reconciliation Findings & Plan (Live `aquagrow_staging` Audited — Zero Data Modified):**
  1. **Live Staging Counts (`inspect-shop-erp-staging.mjs` at `2026-12-03T08:28:32.985Z`):**
     - `shopFarmersCount`: **`3`**, `mobileUsersCount`: **`1`**, `duplicateFarmerPhones`: **`0`**, `shopAndMobilePhoneOverlapCount`: **`0`**.
     - `invoiceFarmerRefs`: `0` total (`0` orphaned, `0` matchedMobileUser); `cultureFarmerRefs`: `0` total (`0` orphaned); `erpOrderFarmerRefs`: `0` total (`0` orphaned); `harvestDraftFarmerRefs`: `0` total (`0` orphaned); `saleReturnFarmerRefs`: `0` total (`0` orphaned).
     - `ledgerEntriesCount`: `0`; `nonCancelledInvoicesMissingLedgerCount`: `0`; `ledgerEntriesWithOrphanCultureIdCount`: `0`; `standalonePaymentsWithoutValidInvoiceCount`: `0`; `creditBalanceDiscrepancyCount`: `0`.
  2. Introduce canonical `ShopLedgerEntry` / extended `Payment` schema (`farmerId` indexed, `allocationType: 'invoice' | 'credit_recovery'`, FIFO/explicit invoice allocation) in Phase 2, keeping original balances untouched until audited and approved.

---

## 6. Section 8 — Inventory Integrity Assessment

### Current Endpoints Modifying Inventory / Stock Movements
| Endpoint | File | Updates `Product.stockQuantity`? | Updates `Batch`? | Creates `StockMovement`? | Mongoose Transaction? |
|---|---|---|---|---|---|
| `POST /api/receipts` | [`server/routes/receipts.ts`](file:///C:/Users/syamk/Downloads/Github%20repos/aquagrow-core-api/server/routes/receipts.ts) | **No** (missing!) | **No** (only stores `it.batchId` ref if passed) | Yes (`type: 'IN'`) | **No** |
| `POST /api/purchase-orders/:id/receive` | [`server/routes/purchaseOrders.ts`](file:///C:/Users/syamk/Downloads/Github%20repos/aquagrow-core-api/server/routes/purchaseOrders.ts) | **No** (missing!) | **No** | Yes (`type: 'IN'`) | **No** |
| `POST /api/invoices` | [`server/routes/invoices.ts`](file:///C:/Users/syamk/Downloads/Github%20repos/aquagrow-core-api/server/routes/invoices.ts) | **No** (missing!) | **No** | Yes (`type: 'OUT'`) | **No** |
| `PUT /api/invoices/:id/cancel` | [`server/routes/invoices.ts`](file:///C:/Users/syamk/Downloads/Github%20repos/aquagrow-core-api/server/routes/invoices.ts) | **No** | **No** | **No** | **No** |
| `POST /api/sales` | [`server/routes/sales.ts`](file:///C:/Users/syamk/Downloads/Github%20repos/aquagrow-core-api/server/routes/sales.ts) | Yes (`Math.max(0, stockQuantity - qty)`) | **No** | Yes (`type: 'OUT'`) | **Yes** (`session`) |
| `POST /api/sales/:id/returns` | [`server/routes/sales.ts`](file:///C:/Users/syamk/Downloads/Github%20repos/aquagrow-core-api/server/routes/sales.ts) | Yes (`$inc: { stockQuantity: refundQty }`) | **No** | Yes (`type: 'IN'`) | **Yes** (`session`) |
| `POST /api/sales/:id/cancel` | [`server/routes/sales.ts`](file:///C:/Users/syamk/Downloads/Github%20repos/aquagrow-core-api/server/routes/sales.ts) | Yes (`$inc: { stockQuantity: item.quantity }`) | **No** | Yes (`type: 'IN'`) | **Yes** (`session`) |
| `POST /api/shop/erp-orders/:id/deliveries` | `server/routes/shopOrders.ts` | Need verify / no direct delivery deduction | No | No | No |
| `PUT /api/dayclose/:id/approve` | [`server/routes/dayclose.ts`](file:///C:/Users/syamk/Downloads/Github%20repos/aquagrow-core-api/server/routes/dayclose.ts) | **No** (approval flag only; variances recorded, stock unchanged) | **No** | **No** | **No** |
| `POST /api/products/:id/batches` | `server/routes/products.ts` | No auto-sync observed | Creates `Batch` | No | No |

### Critical Inventory Integrity Risks Identified
1. **Split & Broken Stock Accounting (`Product.stockQuantity` vs `StockMovement`):**
   - `POST /api/receipts` and `POST /api/purchase-orders/:id/receive` write `StockMovement` IN records without incrementing `Product.stockQuantity` or creating/updating `Batch` quantities, while `POST /api/invoices` logs `StockMovement` OUT without decrementing `Product.stockQuantity`.
2. **Duplicate Deduction Risk:**
   - Using `ShopErpOrder` delivery plus `POST /api/sales` / `POST /api/invoices` on the same fulfillment lacks idempotent linkage preventing double deduction.
3. **Negative Stock Masking & Concurrency Risk:**
   - `POST /api/sales` clamps `product.stockQuantity = Math.max(0, (product.stockQuantity || 0) - clientItem.quantity)` without checking available stock beforehand or using atomic conditional `$gte` guards, silently allowing overselling under concurrent billing while reporting `0` stock.
4. **Missing Batch-Level Deduction & Return Restoration:**
   - `Batch` tracks `quantity`, `availableQuantity`, and `expiryDate`, but billing routes (`POST /api/sales`, `POST /api/invoices`) never decrement `Batch.quantity` / `availableQuantity` or assign FEFO batches.

### Live Staging Inventory Audit & Canonical Phase 2 Design (`2026-12-03T08:28:32.985Z`)
- **Live Staging Inventory Metrics (`inventoryAudit`):** `products`: **`15` docs** (`1/15` carries `approvedSellingRate`; `15/15` carry `stockQuantity`, `batchTracking`, `expiryTracking`, `baseStockUnit`, `packSize`, `mrp`); `batches`: **`0` docs**; `stockmovements`: **`0` docs**; `negativeProducts`: **`0`**; `negativeBatches`: **`0`**; `batchVsProductMismatches`: **`0`**; `invoiceItemsMissingBatchId`: **`0`**; `invoiceItemsWithOrphanBatchId`: **`0`**.
- **Phase 2 Inventory Architecture (To Implement After Approval):**
  1. **Single Atomic Inventory Ledger Service:** All stock additions (`GoodsReceipt` / `Receipt` / `SaleReturn` / `StockAdjustment`) and deductions (`Invoice` / `ShopErpOrder` fulfillment / expiry write-off) execute inside a MongoDB multi-document transaction (`session`).
  2. **Batch-First Quantity & Atomic Conditional Guards:**
     - Require `Batch` lookup/creation on every accepted inward event (converting pack units via `normaliseQuantity`).
     - Deduct specific `batchId` or FEFO-ordered active non-expired batches using atomic `findOneAndUpdate({ _id, availableQuantity: { $gte: need } }, { $inc: { availableQuantity: -need, quantity: -need } }, { session })`.
     - Recompute/synchronize `Product.stockQuantity` transactionally from batch totals inside the same transaction.
  3. **Opening Stock Baseline Prerequisite:** Even with `batchVsProductMismatches: 0` today, `15` `products` exist while `batches` is empty (`0` docs). Before enforcing strict transactional FEFO deduction in Phase 2, establish an owner-approved opening batch / DayClose physical count baseline for any stocked products.

---

## 7. Safe Migration Execution Order, Reconciliation Checks & Rollback Strategy

### Step-by-Step Execution Order (Phase 1.5 Verified -> Phase 2 Approved Only)
1. **Non-Mutating Staging Audit & Dry-Run Manifest (COMPLETED `2026-12-03` — Zero Mutations):**
   - Executed `node scripts/inspect-shop-erp-staging.mjs --out staging-report.json` (`exit code 0`, `63` collections, `59` total docs) and `node scripts/dry-run-shop-erp-reconciliation.mjs --input staging-report.json --out dry-run-manifest.json` (`exit code 0`, `dryRunOnly: true`).
2. **Step 1 — Pre-Migration Backup & Checksums:** Export full JSON/`mongodump` snapshots of `shoporders`, `shoperporders`, `invoices`, `payments`, `ledgerentries`, `shopfarmers`, `shopculturecycles`, `products`, `batches`, and `stockmovements` (`targetCount: 59` total DB docs) with SHA-256 verification before any write step.
3. **Step 2 — `ShopOrder` -> `ShopErpOrder` Separation & Index Hygiene:** Live dry-run found `plannedCount: 0` ERP orders to move and `quarantinedAmbiguousIds: 0` (`mobileAquaShopCount: 0`). Schedule controlled removal of the residual non-sparse unique `orderId_1` index on empty `shoporders` before mobile AquaShop inserts orders lacking `orderId`.
4. **Step 3 — `ShopFarmer` Identity Review & Deduplication:** Live dry-run found `duplicatePhoneClusters: 0`, `invoiceFarmerOrphans: 0`, `invoiceFarmerMobileUserLinks: 0`, `cultureFarmerMobileUserLinks: 0` across `3` `shopfarmers` and `1` `users` doc.
5. **Step 4 — Payment & Ledger Reconciliation Backfill:** Live dry-run found `standalonePaymentsToReconcile: 0`, `missingInvoiceLedgerRows: 0`, `syntheticOrphanCultureLedgerRows: 0`, `creditDiscrepanciesForReview: 0`.
6. **Step 5 — Additive Integer Paise Backfill:** Live dry-run found `totalInvoices: 0`, `activeRupeeShapeCount: 0`, `mixedShapeRequiringManualCheck: 0`, giving a clean slate for Phase 2 additive `*Paise` columns.
7. **Step 6 — Batch Inventory Baseline Reconciliation:** Live dry-run found `negativeProducts: 0`, `negativeBatches: 0`, `productBatchMismatches: 0`, `invoiceItemsMissingBatchId: 0`. Initialize owner-approved opening `Batch` baselines for any stocked items among the `15` existing `products` (`0` batches today) before enforcing FEFO deduction, and seed initial `shoproles` records (`0` docs today).

### Reconciliation Gates Before Cutover (`dry-run-manifest.json` Observed = All Zero)
- `reconciliationChecks.mustEqualZeroBeforeCutover.ambiguousOrdersRequiringManualTriage === 0` (`0`)
- `reconciliationChecks.mustEqualZeroBeforeCutover.mixedShapeInvoicesRequiringUnitCheck === 0` (`0`)
- `reconciliationChecks.mustEqualZeroBeforeCutover.negativeProducts === 0` (`0`)
- Sum of per-farmer invoice debits minus payments matches reconciled farmer outstanding balance within ₹0.00.

### Rollback Strategy
- Maintain application backward-compatible readers during additive Phase 2 rollout (rupee fields untouched until `*Paise` backfill completes).
- If any migration step fails verification: stop writers, execute targeted collection restore from Step 1 snapshot (`mongorestore --drop` against `aquagrow_staging` collection backup or `$unset` additive fields / remove copied `_id` set from `shoperporders`), and re-run `inspect-shop-erp-staging.mjs` to verify pre-migration parity.
