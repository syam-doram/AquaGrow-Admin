# KAKATIYA AQUA NEEDS ERP — Inventory, Expiry, Tax Readiness & Reconciliation Workflow (Phase 2B)

**Code References:** [`services/inventoryService.ts`](file:///C:/Users/syamk/Downloads/Github%20repos/aquagrow-core-api/server/services/inventoryService.ts), [`utils/productReadiness.ts`](file:///C:/Users/syamk/Downloads/Github%20repos/aquagrow-core-api/server/utils/productReadiness.ts), [`utils/unitConversion.ts`](file:///C:/Users/syamk/Downloads/Github%20repos/aquagrow-core-api/server/utils/unitConversion.ts), [`routes/inventory.ts`](file:///C:/Users/syamk/Downloads/Github%20repos/aquagrow-core-api/server/routes/inventory.ts), [`routes/products.ts`](file:///C:/Users/syamk/Downloads/Github%20repos/aquagrow-core-api/server/routes/products.ts)

---

## 1. Unit Normalization & Custom Pack Conversions

`normaliseQuantity(quantity, requestedUnit, packSize, baseStockUnit, customConversions?)` converts incoming/outgoing quantities cleanly:
1. Exact custom unit lookup on `Product.unitConversions[]` (`{ unit, factorToBase }`) — e.g. `1 crate -> 25 kg`.
2. Standard pack/container conversions (`bag`, `pack`, `pkt`, `tin`, `can`, `bottle`, `drum`, `box`) using `packSize`.
3. Metric prefixes (`kg <-> g`, `L <-> ml`) preserving exact case-insensitive `'l' | 'L'` matching.
4. Rejects unsupported or zero/negative conversions before mutating inventory.

---

## 2. Batch Tracking, Ownership Separation & FEFO Allocation

- Every physical inward batch tracks:
  - `ownershipType`: `'owned'` (store-purchased liability) vs. `'consignment'` (company-owned stock held on commission/consignment).
  - `manufactureDate`, `expiryDate`, `mrpPaise`, `freeQuantity`, `availableQuantity`, `soldQuantity`, `settledQuantity`, `damagedQuantity`, `rejectedQuantity`, `returnedQuantity`, and `allocatedExpensePaise`.
- **Inward Validation (`receiveStockIntoBatch`):**
  - Blocks `expiryDate <= manufactureDate` (`400`).
  - Blocks inward of already-expired stock unless `allowExpiredQuarantine: true` (`409`).
- **FEFO Deduction (`deductStockFEFO`):**
  - Filters `status: 'active'`, `availableQuantity > 0`, and non-expired batches (`expiryDate > now` or `null`).
  - Sorts earliest `expiryDate` first (with `null` expiry last), then earliest `purchaseDate` / `createdAt`.
  - Uses atomic conditional guard `{ _id, status: 'active', availableQuantity: { $gte: slice }, $or: [{ expiryDate: null }, { expiryDate: { $gt: now } }] }` to reject concurrent stock races cleanly (`409 CONCURRENT_STOCK_CONFLICT`) inside MongoDB transactions.
  - Increments `Batch.soldQuantity` on outward sales (vital for accurate consignment settlement!).
  - Restores `availableQuantity`, decrements `soldQuantity`, and reactivates depleted batches on sales return/cancel (`restoreStockToBatches`).

---

## 3. Strict Product Tax & Pricing Readiness Gate (`evaluateProductBillingReadiness`)

No SKU may pass POS billing unless ALL checks succeed:
1. `approvedSellingRatePaise > 0` (`SELLING_RATE_NOT_APPROVED`).
2. `mrpPaise > 0` (`MISSING_MRP`) and `approvedSellingRatePaise <= mrpPaise` (`SELLING_RATE_EXCEEDS_MRP`).
3. Valid `hsnCode` (`MISSING_HSN_CODE`) and `0 <= gstRate <= 100` (`INVALID_GST_RATE`).
4. **Zero-GST Safety Policy (`TAX_CLASSIFICATION_UNVERIFIED`):** Default `gstRate === 0` is **never treated as approved exempt GST**. Products with `gstRate === 0` remain blocked until Admin explicitly sets `taxClassificationStatus` to `'exempt' | 'nil_rated' | 'zero_rated'` AND `taxVerified: true`.
5. `checkStock: true` flags zero-stock items as `sellableNow: false` (`OUT_OF_STOCK`).

### Non-Mutating Staging Audit Results (`2026-12-03T10:56:36Z`, `aquagrow_staging`)
- `totalProducts: 15`, `totalBatches: 0`, `withStockPositiveCount: 0`, `withZeroStockCount: 15`.
- `missingPurchaseRateCount: 15`, `missingSellingRateCount: 14`, `missingHsnCount: 15`, **`unverifiedZeroGstCount: 15`**.
- Company naming normalization needed for `["POLYCLONE", "Polyclone"]`.
- `CPF-12` (`K -MAX`) flagged for `approvedSellingRate (1500) > mrp (900)` + unverified tax/HSN.
- All `15` staging products remain **unmodified** (`0` fake stock/prices/HSN written).

---

## 4. Transactional Opening Stock, Adjustments & Reconciliation

- **Opening Stock (`POST /api/shop/inventory/opening-stock` or `POST /api/shop/products/:id/opening-stock`):** Admin-only transactional workflow converting `unit -> baseStockUnit` and creating `Batch` + `StockMovement IN (opening_stock)` + `AuditLog`.
- **Non-Negative Stock Adjustments (`POST /api/shop/inventory/adjustments`):**
  - Requires mandatory `notes` and `reason` (`manual_adjustment | expiry_writeoff | damage_writeoff | audit_correction`).
  - Requires `batchId` whenever `Product.batchTracking === true`.
  - Rejects negative resulting `Product.stockQuantity` (`409 NEGATIVE_STOCK_PREVENTED`) or `Batch.availableQuantity` (`409 NEGATIVE_BATCH_STOCK_PREVENTED`).
- **Alerts, Daily Report & Reconciliation (`/alerts`, `/daily-report`, `/by-company`, `/valuation`, `/reconcile`):**
  - `/valuation` (Financial Admin only, staff denied `403`) separates `ownedCostPaise`/`ownedRetailPaise` from `consignmentCostPaise`/`consignmentRetailPaise`.
  - `/reconcile` (`buildInventoryReconciliationSummary`) compares `Product.stockQuantity` vs owned+consignment `Batch` sums vs net `StockMovement` sums without mutating records.
