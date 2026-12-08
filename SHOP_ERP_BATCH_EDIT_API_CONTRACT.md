# Shop ERP — Batch Edit, Financial Cost Correction & Physical Verification API Contract

**Branch:** `feat/shop-erp-phase4b`  
**Database:** `aquagrow_staging` (Verified zero unapproved schema indexes; new model `PhysicalStockVerification` uses `autoIndex: false`)

---

## 1. Inventory Batches Endpoints

### `GET /api/shop/inventory/batches`
- **Permission:** `products:view`
- **Populated References:**
  - `productId`: `name, code, company, baseStockUnit, category, packageType, packSize, unit, pricingBasis, allowLooseSale, unitConversions, gstRate, rateTaxBasis, mrp, mrpPaise`
  - `supplierId`: `name` *(stripped for non-financial roles)*
  - `goodsReceiptId`: `receiptNumber, receiptDate, supplierInvoiceNumber, purchaseOrderId`
- **Computed Package & Redaction Fields (`serializeBatch`):**
  - `baseUnitsPerPackage`: Validated unit conversion factor (`500` for `Bottle 500 g` even if legacy `baseStockUnit="2"`).
  - `packagesAvailable`, `packagesReceived`, `packagesSold`: Package-normalized quantities.
  - `mrpPerPackagePaise`: Batch MRP in paise (falling back to product MRP).
  - **Financial-Only (`isFinancialAuthorized`):** `purchaseRatePerPackagePaise`, `landedCostPerPackagePaise`, `gstPercent`, `taxBasis`, `purchaseDiscountPercent`, `batchMissingCost` (`true` when cost `<= 0`, e.g., `BT-001`). Stripped completely for ordinary Staff / `inventory_admin`.

### `GET /api/shop/inventory/batches/:id`
- **Permission:** `products:view`
- **Response:** Batch record enriched with `purchaseOrder: { poId, poNumber, orderDate }` (resolved from `goodsReceiptId.purchaseOrderId`), immutable internal `_id`, manufacturer `batchNumber`, `manufactureDate`, `expiryDate`, `receivedQuantity`, `soldQuantity`, `availableQuantity`, `goodsReceiptId`, and RBAC-redacted financial details.

### `PUT /api/shop/inventory/batches/:id` *(Edit Batch Metadata)*
- **Permissions:** `requireAnyAdmin`, `requirePermission('products:edit')`
- **Editable Fields:**
  - `batchNumber` *(non-empty; duplicate `productId + batchNumber` returns `409 DUPLICATE_BATCH_NUMBER`)*
  - `manufactureDate` *(ISO date or `null`)*
  - `expiryDate` *(ISO date or `null`; validated `expiryDate > manufactureDate` -> `400 INVALID_BATCH_DATES`)*
  - `mrp` / `mrpPaise` *(must be `> 0` if set -> `400 INVALID_MRP`)*
  - `notes` *(string)*
  - `reason` *(mandatory -> `400 EDIT_REASON_REQUIRED`)*
- **Blocked Immutable / Restricted Fields (`400 RESTRICTED_BATCH_FIELD`):**
  - `_id`, `productId`, `availableQuantity`, `quantity`, `receivedQuantity`, `soldQuantity`, `purchasedQuantity` -> must use Stock Adjustment.
  - `purchaseRate`, `purchaseRatePaise`, `landedCost`, `landedCostPaise`, `unitCost`, `unitCostPaise` -> must use Financial Cost Correction.
- **Status / FEFO Recalculation:**
  - If `expiryDate <= now` and `availableQuantity > 0`, batch `status` becomes `'expired'` (cannot remain sellable).
  - Only when `expiryDate > now` (or cleared) and `availableQuantity > 0`, `'expired'` reverts to `'active'`.
- **Audit:** Logs `BATCH_EDIT` to `auditlogs` with `before`, `after`, `reason`, `metadata.changedFields`, `editedByName`, and `editedAt`.

### `POST /api/shop/inventory/batches/:id/financial-correction`
- **Permissions:** `requireAnyAdmin`, `requireFinancialAccess`, `requirePermission('products:pricing:manage')` *(Owner & Finance Admin only; returns `403` for non-financial Admin & Staff)*
- **Payload:**
  - `purchaseRatePerPackage` / `purchaseRatePerPackagePaise`
  - `gstPercent` (`0..28`)
  - `taxBasis` (`'inclusive' | 'exclusive'`)
  - `allocatedExpensePerPackage` *(optional per-package freight/expense addition)*
  - `landedCostPerPackage` / `landedCostPerPackagePaise` *(optional explicit override)*
  - `purchaseDiscountPercent` *(auto-recalculated against MRP when omitted)*
  - `reason` *(mandatory -> `400 CORRECTION_REASON_REQUIRED`)*
- **Behavior:** Converts per-package rates to integer paise per base unit via `computeBaseUnitsPerPackage`, updates ONLY the target `Batch` document, leaves posted historical `Invoice` cost snapshots and posted `GoodsReceipt` lines unchanged (`historicalInvoicesPreserved: true`), and records `BATCH_FINANCIAL_CORRECTION` audit diff.

### `GET /api/shop/inventory/batches/:id/history`
- **Permission:** `products:view`
- **Behavior:** Returns chronological timeline of `BATCH_EDIT`, `BATCH_FINANCIAL_CORRECTION`, `OPENING_STOCK_CREATE`, and batch-linked `STOCK_*` adjustments (`documentId == batchId` or `metadata.batchId == batchId`). Financial cost diffs inside `BATCH_FINANCIAL_CORRECTION` and cost fields are redacted (`restricted: true`) for non-financial roles.

---

## 2. Package-Based Stock Adjustment Endpoint

### `POST /api/shop/inventory/adjustments`
- **Permissions:** `requireAnyAdmin`, `requireAnyPermission('products:edit', 'dayclose:approve')`
- **Payload:**
  - `productId`, `batchId` *(required for batch-tracked SKUs)*
  - `action`: `'add' | 'remove'`, `quantityPackages`: positive number *(or legacy `deltaQuantity` + `unit`)*
  - `reason`: `'manual_adjustment' | 'expiry_writeoff' | 'damage_writeoff' | 'audit_correction'`
  - `notes`: mandatory explanation (`400 ADJUSTMENT_REASON_REQUIRED`)
- **Guards:**
  - Rejects fractional `quantityPackages` when `!product.allowLooseSale` (`400 FRACTIONAL_PACKAGE_NOT_ALLOWED`).
  - Converts packages to base units via shared `packagesToBaseQty(..., computeBaseUnitsPerPackage(product))`.
  - Rejects any negative stock result (`409 NEGATIVE_STOCK_PREVENTED` / `NEGATIVE_BATCH_STOCK_PREVENTED`).
  - Uses atomic transaction to update `Batch`, `Product.stockQuantity`, immutable `StockMovement` (storing validated unit label), and `AuditLog`.

---

## 3. Farmer Master Edit & Invoice Snapshot Preservation

### `PUT /api/shop/farmers/:id`
- **Permissions:** `requireAnyAdmin`, `requirePermission('farmers:edit')`
- **Editable Fields:** `name`, `phoneNumber`, `alternatePhone`, `whatsappNumber`, `email`, `address`, `village`, `district`, `notes`, `whatsappOptIn`, `isActive` *(plus optional `reason`)*.
- **Guards:**
  - Validates 10-digit Indian mobile numbers on primary/alternate/WhatsApp (`400 INVALID_MOBILE_NUMBER`).
  - Checks duplicate phone across all other farmers (`_id: { $ne: id }` on `phoneNumber` & `normalizedPhone` -> `409 DUPLICATE_MOBILE_NUMBER`).
  - Rejects attempts to edit `creditLimit`, `creditLimitPaise`, `creditStatus`, `creditDueDays` unless caller passes `isFinancialAuthorized && farmers:credit:manage` (`403 CREDIT_CONFIG_RESTRICTED`).
  - Preserves immutable `_id`, `farmerCode`, invoices, ledger, cycles, and settlements.
  - Captures `farmerSnapshot` at `Invoice` creation time so historical invoice reprints keep original contact details while new invoices and `WhatsAppService.sendInvoiceById` (`whatsappNumber || phoneNumber`) use updated details.

---

## 4. Daily Stock Report & Physical Verification Endpoints

- **`GET /api/shop/inventory/daily-report`**: Accepts `date` (IST `YYYY-MM-DD`), `company`, `category`, `productId`, `stockFilter` (`all | available | out_of_stock | moved_today`). Reconstructs historical IST opening & closing packages cleanly from `liveStockBase - netAfterEnd` & mutually exclusive movement buckets (`Purchase Inward`, `Cash Sales`, `Credit Sales`, `Customer Returns`, `Supplier Returns`, `Damaged/Expired Stock`, `Stock Adjustments (+/-)`).
- **`POST /api/shop/inventory/daily-report/physical-count`**: Records counted `physicalPackages` & `remarks` in `PhysicalStockVerification` (`autoIndex: false`) WITHOUT overwriting system inventory.
- **`POST /api/shop/inventory/daily-report/physical-count/:id/review`**: Authorized Admin approves explicit discrepancy adjustment (`approve_adjustment` -> calls `adjustBatchAndProductStock`) or rejects (`reject`) with mandatory `reviewNotes`.
