# Shop ERP — Inventory Unit Conversion, Virkon Normalization & Valuation Audit

**Branch:** `feat/shop-erp-phase4b`  
**Staging Database Audited:** `aquagrow_staging` (`aquagrow_staging_user`)  
**Dry-Run Script:** [`aquagrow-core-api/server/scripts/repair-phase4b-legacy-units-dryrun.mjs`](file:///C:/Users/syamk/Downloads/Github%20repos/aquagrow-core-api/server/scripts/repair-phase4b-legacy-units-dryrun.mjs) *(Zero documents mutated on staging)*

---

## 1. Root Cause Findings

### A. Malformed Legacy Numeric `baseStockUnit` & Unvalidated Movement Units
A read-only audit of `aquagrow_staging` (`16` products, `19` batches, `26` stockmovements) confirmed:
- Stock quantities (`Product.stockQuantity`, `Batch.availableQuantity`, net `StockMovement.quantity`) are internally consistent in the true measurement unit (`g`, `kg`, `L`) with **zero quantity drift** across all `16` SKUs.
- `9` products still hold numeric index strings in `baseStockUnit` (`"2"`, `"5"`, `"1"`), and `18` historical `StockMovement` documents store numeric strings (`"5"`, `"2"`, `"10"`, `"4"`, `"1"`, `"3"`) in `StockMovement.unit` because Product Master previously allowed free-text input for Base Stock Unit. *(Note: `CPF-010` Virkon was updated live in staging by Admin to `packageType: "Packet"`, `packSize: 500`, `baseStockUnit: "g"`, while its two historical `goods_receipt` movements still carry `"2"` pending approval of the repair script.)*
- Downstream effect in Staff Portal (`billingHelpers.ts`): `isValidStockUnit(baseStockUnit)` rightly rejects numeric strings like `"2"`, flagging `Invalid Product Configuration` generically without telling Staff or Admin *why*.
- Downstream effect in Admin Inventory (`ErpInventoryPage.tsx`): previously checked `['kg','g','l','ml'].includes(p.baseStockUnit.toLowerCase())`. Whenever a product like `Virkon` held numeric `baseStockUnit = "2"` (with `packSize = 500`, `unit = "g"`), the factor fell back to `1`, rendering `1,000` packages instead of **`2` packages** (`1000 g`) on batch `0002-7296`, `₹2.04` instead of **`₹1,020.00` per package**, and `1,500` total packages instead of **`3` packages** (`1500 g`). Live staging E2E now displays `2 Packets / 1000 g` and `₹1,020.00 / Packet` cleanly.

### B. Inflated Retail Valuation (`₹1,77,71,526.00`)
In `server/routes/inventory.ts` (`GET /valuation`, `GET /by-company`) and `server/routes/reports.ts` (`GET /stock`), `multiplyRatePaiseByQty(sellRate, avail)` multiplied **per-package** selling rates (e.g., `₹1,170.00 / Bottle`) by **raw base gram/kg quantities** (`1500 g`, `2500 g`, `3500 g`), producing `₹1,77,71,526.00` instead of `Σ(Sellable Packages × Selling Rate per Package)`:
- **Buggy Staging Total:** `₹1,77,71,526.00` retail vs `₹64,355.06` owned cost
- **Normalized Staging Totals:**
  - Owned Cost Valuation: **`₹64,355.06`**
  - Consignment Cost Valuation: **`₹0.00`**
  - Expected Cash Selling Value: **`₹77,517.62`**
  - Expected Credit Selling Value: **`₹84,373.25`**
- Additionally, depleted opening-stock batch `BT-001` (`CPF-002 ALPHA PRO ADVANCE`, `receivedQuantity: 4`, `availableQuantity: 0`, `unitCostPaise: 0`) had zero recorded cost and is now explicitly flagged in `missingCostBatches` (`BT-001`) instead of silently treating missing cost as 100% margin or fabricating costs.

---

## 2. Architecture & Code Remediation Summary

1. **Shared Validated Package Conversion:**
   - Backend [`packageConversion.ts`](file:///C:/Users/syamk/Downloads/Github%20repos/aquagrow-core-api/server/utils/packageConversion.ts) & Admin [`packageConversion.ts`](file:///c:/Users/syamk/Downloads/aquagrow-admin/src/erp/utils/packageConversion.ts) implement `canonicalizeStockUnit`, `isValidStockUnit`, `validateProductUnitConfig`, `computeBaseUnitsPerPackage`, `baseQtyToPackages`, `packagesToBaseQty`, and `formatPackageAndBaseDisplay`.
   - Validation rejects numeric unit codes (`POST /api/shop/products`, `PUT /api/shop/products/:id` -> `400 INVALID_UNIT_CONFIGURATION`), and `ErpProductsPage.tsx` replaces the free-text Base Stock Unit `<input>` with a validated `<select>` + one-click suggested fix button for legacy SKUs.
   - Normalized valuation (`computeInventoryValuationSummary`) in [`inventoryService.ts`](file:///C:/Users/syamk/Downloads/Github%20repos/aquagrow-core-api/server/services/inventoryService.ts) powers `/inventory/valuation`, `/inventory/by-company`, and `/reports/stock` uniformly.
2. **Actionable Staff Configuration Diagnostics:**
   - [`billingHelpers.ts`](file:///C:/Users/syamk/Downloads/aquagrow-staff/src/utils/billingHelpers.ts) preserves blocking invalid configurations (`Invalid Product Configuration`) while computing true package counts for display (e.g., `2 Bottles`, never `1,000 Bottles`) and exposing `configInvalidReason` (e.g., `Base Stock Unit "2" is invalid — expected "g" (Admin fix needed)`) in [`ProductList.tsx`](file:///C:/Users/syamk/Downloads/aquagrow-staff/src/pages/ProductList.tsx) and [`ProductSelectorCard.tsx`](file:///C:/Users/syamk/Downloads/aquagrow-staff/src/components/ProductSelectorCard.tsx).

---

## 3. Staging Dry-Run Repair Output (`--dry-run` Executed, Unapplied)

Command executed: `node --import .../dns_preload.mjs scripts/repair-phase4b-legacy-units-dryrun.mjs` (`Database: aquagrow_staging`, `Mode: DRY-RUN (read-only)` — **0 documents modified**).

### Products Requiring `baseStockUnit` Repair (`9` of `16`)

| Code | Product Name | Pack Descriptor | Current `stockQuantity` | Current `baseStockUnit` | Proposed `baseStockUnit` |
| :--- | :--- | :--- | ---: | :--- | :--- |
| `CPF-001` | ODOBOND-A30 | Packet 1 kg | 2 | `'2'` | `'kg'` |
| `CPF-003` | Mutagen | Packet 500 g | 2500 | `'5'` | `'g'` |
| `CPF-004` | pH FIXER PLUS | Packet 1 kg | 5 | `'5'` | `'kg'` |
| `CPF-006` | ZYMETIN | Packet 500 g | 2500 | `'5'` | `'g'` |
| `CPF-009` | BIO-TRIM | Packet 1 kg | 2 | `'2'` | `'kg'` |
| `GROWEL-001` | Gasonex Y | Box 1 kg | 1 | `'2'` | `'kg'` |
| `HI_TECH-001` | AMINO PLUS | Can 20 L | 20 | `'1'` | `'L'` |
| `POLY` | NutriVit Pro | Packet 500 g | 2500 | `'5'` | `'g'` |
| `POLY-001` | Pro green | Packet 500 g | 2500 | `'5'` | `'g'` |

### Historical `stockmovements` Requiring `unit` Label Repair (`18` of `26`)

| Code | Reason | Qty | Current `unit` | Proposed `unit` | Code | Reason | Qty | Current `unit` | Proposed `unit` |
| :--- | :--- | ---: | :--- | :--- | :--- | :--- | ---: | :--- | :--- |
| `CPF-002` | opening_stock | 4 | `'5'` | `'kg'` | `GROWEL-001` | goods_receipt | 1 | `'2'` | `'kg'` |
| `CPF-002` | goods_receipt | 4 | `'5'` | `'kg'` | `HI_TECH-001` | goods_receipt | 20 | `'1'` | `'L'` |
| `CPF-009` | goods_receipt | 2 | `'2'` | `'kg'` | `POLY` | goods_receipt | 2500 | `'3'` | `'g'` |
| `CPF-008` | goods_receipt | 10 | `'10'` | `'kg'` | `POLY-001` | goods_receipt | 2500 | `'5'` | `'g'` |
| `CPF-005` | goods_receipt | 10 | `'5'` | `'kg'` | `CPF-006` | goods_receipt | 2500 | `'5'` | `'g'` |
| `CPF-12` | goods_receipt | 50 | `'4'` | `'kg'` | `CPF-003` | goods_receipt | 2500 | `'5'` | `'g'` |
| `CPF-007` | goods_receipt | 1000 | `'2'` | `'g'` | `CPF-004` | goods_receipt | 5 | `'5'` | `'kg'` |
| `CPF-010` | goods_receipt | 1000 | `'2'` | `'g'` | `CPF-007` | goods_receipt | 2500 | `'2'` | `'g'` |
| `CPF-001` | goods_receipt | 2 | `'2'` | `'kg'` | `CPF-010` | goods_receipt | 500 | `'2'` | `'g'` |

### Missing Cost Batch Flagged (`1` batch — not modified)
- `_id`: `6b16a72b3313934b296c5ef6` | `batchNumber`: `BT-001` | `CPF-002` ALPHA PRO ADVANCE | `status`: `depleted` | `receivedQuantity`: `4` | `availableQuantity`: `0` | `unitCostPaise`: `0`.

> **Pending Owner Approval:** Execute `node --import .../dns_preload.mjs scripts/repair-phase4b-legacy-units-dryrun.mjs --apply --confirm-aquagrow-staging` in `aquagrow-core-api/server` after reviewing the diff above.
