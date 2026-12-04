# KAKATIYA AQUA NEEDS SHOP ERP — Phase 3B Staging Migration Result

**Date (IST):** 2026-12-04  
**Database Target:** `aquagrow_staging` (User: `aquagrow_staging_user`, Atlas shard `atlas-136wk4-shard-0`)  
**Branches:** `aquagrow-core-api` (`feat/shop-erp-phase3b`), `aquagrow-admin` (`feat/shop-erp-phase3b`), `aquagrow-staff` (untouched)  
**Migration Script:** [`migrate-phase3b-foundation.mjs`](file:///C:/Users/syamk/Downloads/Github%20repos/aquagrow-core-api/server/scripts/migrate-phase3b-foundation.mjs)  

---

## 1. Executive Summary

The controlled Phase 3B additive database migration was executed and verified on **`aquagrow_staging` ONLY**. Production (`aquagrow`) and `test` databases were never accessed.

- **New Collections Created:** **9** (`purchaseshipments`, `shopexpensecategories`, `shopgeneralexpenses`, `shopattendance`, `shopleaverequests`, `shopsalaryprofiles`, `shopsalaryadvances`, `shoppayrollrecords`, `shoppayrollpayments`) — staging total collections increased cleanly from `71` to `80`.
- **Additive Indexes Created:** **28** across **11** collections (the 9 new collections plus `purchaseorders.logisticsStatus_1_orderDate_-1` and sparse `purchaseexpenses.shipmentId_1`).
- **Default Expense Categories Seeded:** **8** (`shop_rent`, `electricity`, `internet`, `water`, `maintenance`, `office_supplies`, `staff_related`, `miscellaneous`), increasing total staging documents from `113` to `121` (`+8` documents only).
- **Canonical Roles Updated (`$addToSet`):** **8** (`owner`, `super_admin`, `finance_admin`, `hr_admin`, `inventory_admin`, `operations_admin`, `shop_manager`, `stock_staff`).
- **Idempotency Confirmed:** Subsequent `--dry-run` checks (both immediately post-execution and after full integration + Playwright browser verification and cleanup) returned `0` pending collections, `0` missing indexes, `0` missing expense categories, and `0` role updates.

---

## 2. Pre-Migration Verification & Pre-Execution Fix

1. **Isolation & Prior Migrations Confirmed:**
   - `aquagrow_staging` user isolation confirmed (`roles: [{ role: "readWrite", db: "aquagrow_staging" }]`, `transactionSmokeResult: "SUPPORTED_READ_TX_ABORTED_OK"`).
   - Phase 2A (`0` patches, `0` missing indexes), Phase 2B (`0` missing collections/indexes), and Phase 2C (`0` missing indexes — `shopfarmers.farmerCode_1`, `salereturns.creditNoteNumber_1`, `daycloses.status_1_dateKey_-1`, `invoices.customerType_1_createdAt_-1` active) confirmed complete.
2. **Pre-Migration Anomaly Resolved Safely (Zero Data Affected):**
   - Inspection revealed `9` pre-existing `0`-document stub collections (`_id_` index only) and an unapproved non-sparse `purchaseexpenses.shipmentId_1` index (`sparse: false`, `0` documents in `purchaseexpenses`) created when Mongoose previously initialized without `DISABLE_AUTO_INDEX=true`.
   - Verified `countDocuments({}) === 0` across all `9` stub collections and `purchaseexpenses`, removed those `0`-doc stubs and the non-sparse `shipmentId_1` index, and updated [`purchaseExpense.ts`](file:///C:/Users/syamk/Downloads/Github%20repos/aquagrow-core-api/server/models/purchaseExpense.ts) to set `sparse: true, index: true` on `shipmentId` plus `autoIndex: false` on `PurchaseExpenseSchema`.
3. **Clean Pre-Migration Snapshot & Dry-Run:**
   - Pre-migration snapshot SHA-256 (`pre-phase3b-snapshot.json`, external scratch storage): `e4e5bd8039993ffb325897ce716d867af5791bc65e5cda1b136a874eecafc077` (`71` collections, `113` documents).
   - Pre-migration `--dry-run` matched exact plan: `9` new collections, `28` additive indexes, `8` expense categories, and `8` role updates.

---

## 3. Execution & Schema Compatibility Fix Caught on Live Atlas

During controlled execution of `node scripts/migrate-phase3b-foundation.mjs --execute --confirm-phase3b YES`:

- Collections `1–8` and additive indexes `1–22` created cleanly.
- Atlas rejected index `23` (`shoppayrollrecords.staffId_1_monthKey_1_active`) because its `partialFilterExpression` used `{ status: { $ne: 'cancelled' } }` (`Expression not supported in partial index: $not`).
- **Fix Applied:** Replaced `{ status: { $ne: 'cancelled' } }` with the explicit positive `$in` set covering all active enum values:
  ```js
  { status: { $in: ['draft', 'approved', 'partially_paid', 'paid'] } }
  ```
  Updated in both [`shopPayroll.ts`](file:///C:/Users/syamk/Downloads/Github%20repos/aquagrow-core-api/server/models/shopPayroll.ts) and [`migrate-phase3b-foundation.mjs`](file:///C:/Users/syamk/Downloads/Github%20repos/aquagrow-core-api/server/scripts/migrate-phase3b-foundation.mjs).
- **Completion:** Re-verified remaining diff via `--dry-run` (`1` remaining collection `shoppayrollpayments`, `6` remaining indexes, `8` categories, `8` roles) and completed execution (`createdIndexesCount: 6`, `categoriesInserted: 8`, `rolesUpdated: 8`).

---

## 4. Additive Schema, Index & Seed Verification

| Collection | New Collection | Additive Indexes Created | Options / Notes |
|---|---|---|---|
| `purchaseshipments` | Yes | `purchaseOrderId_1_createdAt_-1`, `shipmentNumber_1`, `logisticsStatus_1_updatedAt_-1` | `shipmentNumber_1` unique |
| `purchaseorders` | No | `logisticsStatus_1_orderDate_-1` | Logistics stage query support |
| `purchaseexpenses` | No | `shipmentId_1` | `sparse: true` verified |
| `shopexpensecategories` | Yes | `tenantId_1_key_1` | Unique; `8` default categories seeded (`isSystem: true`) |
| `shopgeneralexpenses` | Yes | `expenseNumber_1`, `idempotencyKey_1`, `tenantId_1_dateKey_-1_approvalStatus_1`, `categoryKey_1_dateKey_-1` | `expenseNumber_1` unique; `idempotencyKey_1` unique + sparse |
| `shopattendance` | Yes | `staffId_1_dateKey_1`, `monthKey_1_staffId_1`, `dateKey_-1` | `staffId_1_dateKey_1` unique per IST day |
| `shopleaverequests` | Yes | `leaveNumber_1`, `staffId_1_fromDateKey_1`, `status_1_createdAt_-1` | `leaveNumber_1` unique |
| `shopsalaryprofiles` | Yes | `staffId_1_isActive_1_effectiveFrom_-1` | Configurable salary policy profiles |
| `shopsalaryadvances` | Yes | `advanceNumber_1`, `idempotencyKey_1`, `staffId_1_status_1_dateKey_-1` | `advanceNumber_1` unique; `idempotencyKey_1` unique + sparse |
| `shoppayrollrecords` | Yes | `payrollNumber_1`, `idempotencyKey_1`, `staffId_1_monthKey_1_active`, `monthKey_-1_status_1` | Active unique partial index (`status.$in`) |
| `shoppayrollpayments` | Yes | `paymentNumber_1`, `idempotencyKey_1`, `payrollId_1_paidAt_-1`, `dateKey_-1_paymentMethod_1` | `paymentNumber_1` unique; `idempotencyKey_1` unique + sparse |

---

## 5. Baseline Data & Post-Migration Integrity

- **Post-Migration Snapshot (`post-phase3b-snapshot.json`):** `aquagrow_staging`, `80` collections, `121` total documents, SHA-256 `fb2faa3afe53885545f191fc036f2deffb2808f9a9ad76d367217f9baadfe62f`.
- **Untouched Baseline Collections:**
  - `products`: `15` (including flagged `CPF-12`: `mrp: 900`, `approvedSellingRate: 1500`, `stockQuantity: 0`)
  - `suppliers`: `1`
  - `shopfarmers`: `3`
  - `staffusers`: `2`, `adminusers`: `1`, `shoproles`: `13`
  - Mobile / IoT / Subscriptions: `users: 1`, `ponds: 2`, `subscriptions: 2`, `shoporders: 0`, `auditlogs: 18`
- **Inventory Audit (`inspect-shop-erp-staging.mjs`):** `negativeProducts: []`, `negativeBatches: []`, `batchVsProductMismatches: []`, `invoiceItemsMissingBatchId: 0`, `invoiceItemsWithOrphanBatchId: 0`.
- **Post-Migration & Post-Test Dry-Run:** `newCollectionsToCreate: []`, `missingIndexesCount: 0`, `missingExpenseCategories: []`, `roleUpdates: []`.

---

## 6. Controlled Rollback Procedure

If Phase 3B schema/seed changes ever need to be reverted before staging transactions exist:

1. Verify `0` operational business documents exist in all 9 collections (`purchaseshipments`, `shopgeneralexpenses`, `shopattendance`, `shopleaverequests`, `shopsalaryprofiles`, `shopsalaryadvances`, `shoppayrollrecords`, `shoppayrollpayments`, plus any custom rows in `shopexpensecategories`). Refuse rollback if business documents exist without owner archival export.
2. Drop only the 9 Phase 3B collections (`purchaseshipments`..`shoppayrollpayments`) and drop only the 2 Phase 3B additive indexes on existing collections (`purchaseorders.logisticsStatus_1_orderDate_-1`, `purchaseexpenses.shipmentId_1`).
3. Restore the exact `13` `shoproles` documents (`permissions` arrays) from `pre-phase3b-snapshot.json` (`erpDocuments.shoproles`).
4. Verify SHA-256 baseline counts (`71` collections) and re-run Phase 2C dry-run (`0` missing Phase 2C indexes).
