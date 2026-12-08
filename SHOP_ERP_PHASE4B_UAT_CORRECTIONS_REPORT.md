# Kakatiya Aqua Needs ERP — Consolidated Phase 4B UAT Corrections Report

**Repositories (Branch `feat/shop-erp-phase4b` ONLY):**
- Backend API: [`aquagrow-core-api`](file:///C:/Users/syamk/Downloads/Github%20repos/aquagrow-core-api)
- Admin Portal: [`aquagrow-admin`](file:///c:/Users/syamk/Downloads/aquagrow-admin)
- Staff Portal: [`aquagrow-staff`](file:///c:/Users/syamk/Downloads/aquagrow-staff)

**Database Verified Against:** `aquagrow_staging` (`aquagrow_staging_user`) — **zero unapproved index changes, zero test residue (`diffs: {}`)**.  
**Companion Deliverables:**
- [`SHOP_ERP_INVENTORY_UNIT_CONVERSION_AUDIT.md`](file:///c:/Users/syamk/Downloads/aquagrow-admin/SHOP_ERP_INVENTORY_UNIT_CONVERSION_AUDIT.md)
- [`SHOP_ERP_BATCH_EDIT_API_CONTRACT.md`](file:///c:/Users/syamk/Downloads/aquagrow-admin/SHOP_ERP_BATCH_EDIT_API_CONTRACT.md)
- [`SHOP_ERP_STOCK_REPORT_VERIFICATION.md`](file:///c:/Users/syamk/Downloads/aquagrow-admin/SHOP_ERP_STOCK_REPORT_VERIFICATION.md)
- [`SHOP_ERP_UAT_REGRESSION_CHECKLIST.md`](file:///c:/Users/syamk/Downloads/aquagrow-admin/SHOP_ERP_UAT_REGRESSION_CHECKLIST.md)

---

## 1. Root Causes Identified & Resolved

| UAT Issue | Root Cause Found in Code / Staging | Fix Implemented |
| :--- | :--- | :--- |
| **No Edit Customer / Farmer option & stale invoice snapshot risk** | `ShopFarmer` lacked `whatsappNumber`, `PUT /api/shop/farmers/:id` had no duplicate/format/credit RBAC enforcement or diff audit metadata, `Invoice` lacked `farmerSnapshot`, and Admin UI had no Edit modal. | Added `whatsappNumber`, `farmerSnapshot` capture at sale creation ([`billingService.ts`](file:///C:/Users/syamk/Downloads/Github%20repos/aquagrow-core-api/server/services/billingService.ts)), duplicate & Indian mobile validation + `CREDIT_CONFIG_RESTRICTED` gate ([`shopFarmers.ts`](file:///C:/Users/syamk/Downloads/Github%20repos/aquagrow-core-api/server/routes/shopFarmers.ts)), WhatsApp routing to updated number ([`whatsappService.ts`](file:///C:/Users/syamk/Downloads/Github%20repos/aquagrow-core-api/server/services/whatsappService.ts)), and Edit Farmer modal + Audit History view ([`ErpFarmersPage.tsx`](file:///c:/Users/syamk/Downloads/aquagrow-admin/src/erp/pages/ErpFarmersPage.tsx), [`ErpFarmerDetailPage.tsx`](file:///c:/Users/syamk/Downloads/aquagrow-admin/src/erp/pages/ErpFarmerDetailPage.tsx)). |
| **Inventory & Batches missing Actions (`Edit`, `View`, `Adjust`, `History`) & Cost Correction** | Batches lacked dedicated non-financial metadata edit vs authorized financial cost correction, history endpoint, and FEFO expiry status safeguards. | Added `GET /batches/:id`, `PUT /batches/:id` (blocking qty & cost fields), `POST /batches/:id/financial-correction` (preserving historical invoices/GRNs), and `GET /batches/:id/history` ([`inventory.ts`](file:///C:/Users/syamk/Downloads/Github%20repos/aquagrow-core-api/server/routes/inventory.ts), [`inventoryService.ts`](file:///C:/Users/syamk/Downloads/Github%20repos/aquagrow-core-api/server/services/inventoryService.ts)) + 4 Actions in [`ErpInventoryPage.tsx`](file:///c:/Users/syamk/Downloads/aquagrow-admin/src/erp/pages/ErpInventoryPage.tsx); fixed async detail hydration race in `openEditBatchModal`. |
| **Virkon `500 g` `1,000` pkg / `₹2.04` bug & legacy numeric `baseStockUnit` (`"1"`, `"2"`, `"5"`)** | Product Master allowed free-text `baseStockUnit`; Inventory UI fell back to factor `1` when `baseStockUnit` was non-standard (`"2"`), dividing/multiplying raw grams as full packages. | Created validated package conversion ([`packageConversion.ts`](file:///C:/Users/syamk/Downloads/Github%20repos/aquagrow-core-api/server/utils/packageConversion.ts), [`packageConversion.ts`](file:///c:/Users/syamk/Downloads/aquagrow-admin/src/erp/utils/packageConversion.ts)), dropdown `<select>` in [`ErpProductsPage.tsx`](file:///c:/Users/syamk/Downloads/aquagrow-admin/src/erp/pages/ErpProductsPage.tsx), backend `INVALID_UNIT_CONFIGURATION` rejection ([`products.ts`](file:///C:/Users/syamk/Downloads/Github%20repos/aquagrow-core-api/server/routes/products.ts)), and dry-run audit script ([`repair-phase4b-legacy-units-dryrun.mjs`](file:///C:/Users/syamk/Downloads/Github%20repos/aquagrow-core-api/server/scripts/repair-phase4b-legacy-units-dryrun.mjs)). |
| **Inflated Inventory Retail Valuation (`₹1,77,71,526.00`) & silent `BT-001` missing cost** | `GET /inventory/valuation`, `/inventory/by-company`, and `/reports/stock` multiplied per-package selling prices by raw base quantities (`g`/`kg`). | Normalized valuation (`computeInventoryValuationSummary`) using integer package counts, Owned vs Consignment split, net ex-GST Cash/Credit GP, and explicit missing-cost `BT-001` warning banner. |
| **Generic `Invalid Product Configuration` in Staff Portal** | [`billingHelpers.ts`](file:///c:/Users/syamk/Downloads/aquagrow-staff/src/utils/billingHelpers.ts) rejected invalid SKUs without telling Staff *why* or computing true package stock. | Preserved billing block while exposing `configInvalidReason` (e.g., `Invalid Base Stock Unit "2" — expected "kg" (update in Admin Product Master)`) in [`ProductList.tsx`](file:///c:/Users/syamk/Downloads/aquagrow-staff/src/pages/ProductList.tsx) and [`ProductSelectorCard.tsx`](file:///c:/Users/syamk/Downloads/aquagrow-staff/src/components/ProductSelectorCard.tsx). |
| **Cross-tenant `sequencecounters` collision on `FRM`, `INV`, `PAY`** | Global unique indexes on `farmerCode`, `invoiceNumber`, `paymentNumber` collided when `'Juvvaladinne'` vs `'shop'` maintained separate `SequenceCounter` documents (`E11000 DUPLICATE_KEY`). | Canonicalized `nextSequenceNumber` (`__global__` seeded from max legacy counter per `sequenceKey`) in [`sequenceService.ts`](file:///C:/Users/syamk/Downloads/Github%20repos/aquagrow-core-api/server/services/sequenceService.ts) + `allocateUniqueFarmerCode` in [`shopFarmers.ts`](file:///C:/Users/syamk/Downloads/Github%20repos/aquagrow-core-api/server/routes/shopFarmers.ts). |
| **Stock Movements `Movements (0)`, Daily Stock Report, Adjustments & Print/PDF layout** | Movements tab only loaded on click; no package-based Daily Stock Report or physical verification workflow; print cut off sidebar/tables. | Built [`stockLedgerService.ts`](file:///C:/Users/syamk/Downloads/Github%20repos/aquagrow-core-api/server/services/stockLedgerService.ts), [`physicalStockVerification.ts`](file:///C:/Users/syamk/Downloads/Github%20repos/aquagrow-core-api/server/models/physicalStockVerification.ts) (`autoIndex: false`), package-based Stock Adjustment, Printable Staff PO Checklist ([`StockInward.tsx`](file:///c:/Users/syamk/Downloads/aquagrow-staff/src/pages/StockInward.tsx)), and A4 Landscape print CSS ([`index.css`](file:///c:/Users/syamk/Downloads/aquagrow-admin/src/index.css)). |

---

## 2. Final Verification Summary *(Executed After Final Code Edit)*

1. **Backend (`aquagrow-core-api/server`):**
   - `.\node_modules\.bin\tsc.cmd --noEmit`: **0 errors**
   - `npm test`: **82/82 passed** (`0` failures, `0` skipped)
2. **Admin Portal (`aquagrow-admin`):**
   - `npm run lint` (`tsc --noEmit`): **0 errors**
   - `node --import tsx --test tests/*.test.ts`: **17/17 passed** (`0` failures, `0` skipped)
   - `npm run build` (`vite build`): **Passed** (`2961` modules)
3. **Staff Portal (`aquagrow-staff`):**
   - `.\node_modules\.bin\tsc.cmd --noEmit`: **0 errors**
   - `tests/*.test.ts`: **12/12 passed** (`0` failures, `0` skipped)
   - `npm run build` (`vite build`): **Passed** (`2186` modules)
4. **Live 3-Repo Chromium Playwright E2E (`aquagrow_staging`):**
   - **8/8 E2E scenarios passed** (`0` console errors, `0` page errors, `0` HTTP 500s)
   - Clean teardown verified: `diffs: {}`, `cpf12Intact: true`, `virkonIntact: true`
5. **Legacy Unit Repair Dry-Run (`aquagrow_staging`, Read-Only):**
   - `9` of `16` products need `baseStockUnit` repair (`CPF-010` Virkon already updated live by Admin to `'g'`).
   - `18` of `26` historical `stockmovements` need `unit` label repair.
   - `1` missing-cost batch flagged (`BT-001`, `CPF-002`, depleted).
   - **0 staging documents modified.**

---

## 3. Pending Owner Approvals

1. **Git / Branch Operations:** No commits, pushes, merges to `main`, or deployments have been executed on `aquagrow-core-api`, `aquagrow-admin`, or `aquagrow-staff` (all edits remain on `feat/shop-erp-phase4b`).
2. **Staging Database Unit Label Repair (`--apply`):** Awaits owner authorization to execute `node --import .../dns_preload.mjs scripts/repair-phase4b-legacy-units-dryrun.mjs --apply --confirm-aquagrow-staging`.
