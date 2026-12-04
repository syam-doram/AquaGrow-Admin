# KAKATIYA AQUA NEEDS SHOP ERP — Phase 3B Additive Migration Plan

**Date:** `2026-12-04`  
**Target Database:** `aquagrow_staging` ONLY (`aquagrow_staging_user`; zero production or `test` DB access)  
**Migration Script:** [`server/scripts/migrate-phase3b-foundation.mjs`](file:///C:/Users/syamk/Downloads/Github%20repos/aquagrow-core-api/server/scripts/migrate-phase3b-foundation.mjs)  
**Execution Status:** **DRY-RUN VERIFIED ONLY** (`--dry-run` executed; persistent `--execute --confirm-phase3b YES` awaits Owner approval)

---

## 1. Staging Safeguards & Schema `autoIndex` Discipline

- All Phase 3B Mongoose schemas explicitly configure `autoIndex: false`: [`purchaseShipment.ts`](file:///C:/Users/syamk/Downloads/Github%20repos/aquagrow-core-api/server/models/purchaseShipment.ts), [`shopExpenseCategory.ts`](file:///C:/Users/syamk/Downloads/Github%20repos/aquagrow-core-api/server/models/shopExpenseCategory.ts), [`shopGeneralExpense.ts`](file:///C:/Users/syamk/Downloads/Github%20repos/aquagrow-core-api/server/models/shopGeneralExpense.ts), [`shopAttendance.ts`](file:///C:/Users/syamk/Downloads/Github%20repos/aquagrow-core-api/server/models/shopAttendance.ts), [`shopPayroll.ts`](file:///C:/Users/syamk/Downloads/Github%20repos/aquagrow-core-api/server/models/shopPayroll.ts).
- [`server/db.ts`](file:///C:/Users/syamk/Downloads/Github%20repos/aquagrow-core-api/server/db.ts) honors `DISABLE_AUTO_INDEX=true` during local verification so no persistent index changes occur automatically.
- Existing runtime `resolveRolePermissions()` in [`middleware/auth.ts`](file:///C:/Users/syamk/Downloads/Github%20repos/aquagrow-core-api/server/middleware/auth.ts#L76-L80) merges `DEFAULT_ROLE_PERMISSIONS[role]` for canonical `isSystem: true` roles, and [`expenseService.ts`](file:///C:/Users/syamk/Downloads/Github%20repos/aquagrow-core-api/server/services/expenseService.ts#L25-L37) merges the 8 default categories dynamically prior to seeding.

---

## 2. Observed Dry-Run Plan (`node scripts/migrate-phase3b-foundation.mjs --dry-run`)

Verified live against `aquagrow_staging` without modifying any documents, collections, or indexes:

1. **9 Additive Collections to Create:**
   - `purchaseshipments`
   - `shopexpensecategories`
   - `shopgeneralexpenses`
   - `shopattendance`
   - `shopleaverequests`
   - `shopsalaryprofiles`
   - `shopsalaryadvances`
   - `shoppayrollrecords`
   - `shoppayrollpayments`
2. **28 Additive Indexes (`background: true`):**
   - `purchaseshipments`: `purchaseOrderId_1_createdAt_-1`, `shipmentNumber_1` (unique), `logisticsStatus_1_updatedAt_-1`
   - `purchaseorders`: `logisticsStatus_1_orderDate_-1`
   - `purchaseexpenses`: `shipmentId_1` (sparse)
   - `shopexpensecategories`: `tenantId_1_key_1` (unique)
   - `shopgeneralexpenses`: `expenseNumber_1` (unique), `idempotencyKey_1` (unique, sparse), `tenantId_1_dateKey_-1_approvalStatus_1`, `categoryKey_1_dateKey_-1`
   - `shopattendance`: `staffId_1_dateKey_1` (unique), `monthKey_1_staffId_1`, `dateKey_-1`
   - `shopleaverequests`: `leaveNumber_1` (unique), `staffId_1_fromDateKey_1`, `status_1_createdAt_-1`
   - `shopsalaryprofiles`: `staffId_1_isActive_1_effectiveFrom_-1`
   - `shopsalaryadvances`: `advanceNumber_1` (unique), `idempotencyKey_1` (unique, sparse), `staffId_1_status_1_dateKey_-1`
   - `shoppayrollrecords`: `payrollNumber_1` (unique), `idempotencyKey_1` (unique, sparse), `staffId_1_monthKey_1_active` (unique with `partialFilterExpression: { status: { $ne: 'cancelled' } }`), `monthKey_-1_status_1`
   - `shoppayrollpayments`: `paymentNumber_1` (unique), `idempotencyKey_1` (unique, sparse), `payrollId_1_paidAt_-1`, `dateKey_-1_paymentMethod_1`
3. **8 Default `shopexpensecategories` Seeds:** `shop_rent`, `electricity`, `internet`, `water`, `maintenance`, `office_supplies`, `staff_related`, `miscellaneous`.
4. **8 Canonical `shoproles` Permission Updates (Additive `$addToSet`):**
   - `owner`, `super_admin`, `finance_admin`, `hr_admin`, `inventory_admin`, `operations_admin`, `shop_manager`, `stock_staff` gain only their respective Phase 3B permissions. Zero existing permissions or roles are overwritten or removed.

---

## 3. Approval-Gated Execution Command & Rollback Procedure

- **Required Owner-Approved Command (DO NOT run without explicit authorization):**
  ```powershell
  node scripts/migrate-phase3b-foundation.mjs --execute --confirm-phase3b YES
  ```
- **Rollback Steps (if needed after controlled execution):**
  1. Drop only the 9 newly created collections (zero impact to Phase 1/2/mobile/IoT collections).
  2. Drop the 2 additive background indexes on existing collections (`purchaseorders.logisticsStatus_1_orderDate_-1`, `purchaseexpenses.shipmentId_1`).
  3. Pull the 6 Phase 3B permission keys (`$pullAll`) from `shoproles` if reverting backend to Phase 2C.
