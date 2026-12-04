# KAKATIYA AQUA NEEDS ERP — Phase 2B Automated & Live Staging Test Report

**Date:** `2026-12-03`  
**Branch Tested:** `aquagrow-core-api` -> `feat/shop-erp-phase2b`  
**Target Database (`aquagrow_staging`):** Strictly isolated synthetic tenant (`itest_phase2b_1796295331667`), `autoIndex: false`, **zero** persistent modifications left behind.

---

## 1. TypeScript Static Verification

- **Command:** `npx tsc --noEmit` (inside `C:\Users\syamk\Downloads\Github repos\aquagrow-core-api\server`)
- **Result:** **Exit code `0`** (`0` compiler errors across all models, utilities, services, routes, test suites, and migration/integration scripts).

---

## 2. Unit & HTTP Route Test Suite (`npm test`)

- **Command:** `node --import tsx --test test/*.test.ts` (ran outside sandbox for loopback HTTP server `127.0.0.1:0` tests)
- **Result:** **`57` tests run | `57` passed | `0` failed | `0` cancelled | `0` skipped** (`6465.902 ms`).

| Test File | Test Cases | Passed | Coverage Highlights |
|---|---|---|---|
| [`test/phase1_security_rbac.test.ts`](file:///C:/Users/syamk/Downloads/Github%20repos/aquagrow-core-api/server/test/phase1_security_rbac.test.ts) | `14` | `14` | JWT issuer/audience/secret checks, OTP bypass disabled, RBAC middleware & collection isolation |
| [`test/phase2a_database_foundation.test.ts`](file:///C:/Users/syamk/Downloads/Github%20repos/aquagrow-core-api/server/test/phase2a_database_foundation.test.ts) | `13` | `13` | Integer paise billing, FEFO, mixed/credit payments, harvest settlements, strict unverified 0% GST blocking (`TAX_CLASSIFICATION_UNVERIFIED`), CPF-12 `SELLING_RATE_EXCEEDS_MRP` blocking |
| [`test/phase2b_procurement_inventory.test.ts`](file:///C:/Users/syamk/Downloads/Github%20repos/aquagrow-core-api/server/test/phase2b_procurement_inventory.test.ts) | `6` | `6` | Wholesale cost/scheme dilution, margin vs markup %, custom `unitConversions`, full field-level staff redaction across 10 serializers, PO state transitions, partial GRNs (`freeAcceptedQty`, `damagedQty`, `rejectedQty`, `missingQty`, over-receipt block, expiry > MFG block, expired inward block), `by_value` & `by_quantity` expense pro-rata allocation + duplicate `409` block, multi-PO & FIFO supplier payments, consignment receipt/sold settlement/unsold return, owned damaged/expired/non-returnable supplier returns, negative stock block, audit rollback, reconciliation summary, and HTTP `403` enforcement on 17 RBAC cases |
| [`test/routes.test.ts`](file:///C:/Users/syamk/Downloads/Github%20repos/aquagrow-core-api/server/test/routes.test.ts) | `10` | `10` | `/api/v1/*` compatibility & readiness `503` check |
| [`test/shop_erp.test.ts`](file:///C:/Users/syamk/Downloads/Github%20repos/aquagrow-core-api/server/test/shop_erp.test.ts) | `14` | `14` | Core Shop ERP serializer, stock, calendar, culture, delivery, supplier ledger & idempotency invariants |

---

## 3. Live MongoDB Atlas `aquagrow_staging` Integration Tests

- **Script:** [`scripts/integration-staging-phase2b.ts`](file:///C:/Users/syamk/Downloads/Github%20repos/aquagrow-core-api/server/scripts/integration-staging-phase2b.ts) (`autoIndex: false`)
- **Timestamp:** `2026-12-03T10:56:02.210Z` (`database: aquagrow_staging`)
- **Result:** **`4 / 4` suites PASSED (`allPassed: true`, exit code `0`)**

1. **Owned PO Lifecycle, Partial GRNs, Free Scheme, Expense Pro-Rata Allocation & Supplier Payment (`PASSED`)**
   - Verified `DRAFT -> APPROVED -> ORDERED`, two partial GRNs (`PO-20261203-0001` -> `PARTIALLY_RECEIVED` -> `RECEIVED`, `stockAfterGr: 12`), pro-rata expense allocation (`allocatedPaise: 60000`), duplicate allocation `409` guard (both automatic and explicit `expenseIds`), and `SPAY` payable reduction.
2. **Consignment Inward, FEFO Sale Tracking, Sold Settlement & Unsold Return (`PASSED`)**
   - Verified ₹0 supplier payable accrued at consignment GRN, FEFO sale incrementing `soldQuantity: 3`, `CSET` consignment settlement for `₹300`, and unsold consignment return clearing stock cleanly.
3. **Owned Supplier Return, Non-Negative Guard, Stock Adjustment, Staff Redaction & Reconciliation (`PASSED`)**
   - Verified damaged-pool return decrementing `damagedQuantity` without double-deducting sellable stock, non-negative guard blocking `-999`, live Atlas transaction rollback (`withTransaction` abort restoring pre-rollback stock), `Promise.allSettled` concurrent contention race (1 winner / 1 conflict abort, zero negative stock), staff field redaction on persisted docs, and `discrepancyCount: 0` reconciliation.
4. **Isolated Fixture Cleanup & Baseline Preservation Verification (`PASSED`)**
   - Cleaned up synthetic tenant & dropped temporary test-created empty collections.
   - Exact count parity verified (`baselineCounts === postCleanupCounts` across all `18` collections):
     - `products`: `15 -> 15` | `batches`: `0 -> 0` | `stockmovements`: `0 -> 0` | `companymasters`: `0 -> 0` | `suppliers`: `1 -> 1` | `purchaseorders`: `0 -> 0` | `goodsreceipts`: `0 -> 0` | `purchaseexpenses`: `0 -> 0` | `supplierpayments`: `0 -> 0` | `shopfarmers`: `3 -> 3` | `users`: `1 -> 1` | `ponds`: `2 -> 2` | `shoporders`: `0 -> 0` | `shoperporders`: `0 -> 0` | `auditlogs`: `18 -> 18` | `companydeals`: `0 -> 0` | `consignmentsettlements`: `0 -> 0` | `supplierreturns`: `0 -> 0`.

---

## 4. Non-Mutating Staging Audit & Pending Migration Dry-Runs

- **Phase 2B Index Plan (`scripts/migrate-phase2b-indexes.mjs --dry-run`):**
  - Executed: `false` (`mode: DRY_RUN`, `createdIndexesCount: 0`).
  - Reported **`3` missing collections** (`companydeals`, `consignmentsettlements`, `supplierreturns`) and **`17` missing additive indexes** ready for owner execution approval.
- **Opening-Stock Reconciliation Audit (`scripts/opening-stock-reconciliation-report.mjs`):**
  - `mode: NON_MUTATING_AUDIT` at `2026-12-03T10:56:36.124Z` on `aquagrow_staging`.
  - Observed: `totalProducts: 15`, `totalBatches: 0`, `withStockPositiveCount: 0`, `withZeroStockCount: 15`, `missingPurchaseRateCount: 15`, `missingSellingRateCount: 14`, `missingHsnCount: 15`, **`unverifiedZeroGstCount: 15`**, `inconsistentCompanyNames: [["POLYCLONE", "Polyclone"]]`, plus `CPF-12` (`approvedSellingRate: 1500 > mrp: 900`) flagged for owner review.
