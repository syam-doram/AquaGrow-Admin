# KAKATIYA AQUA NEEDS SHOP ERP — Phase 3B Enhancements & Missing Backend API Plan

**Status:** **PLANNED ONLY — DO NOT IMPLEMENT UNTIL OWNER APPROVAL**  
**Scope:** Covers the `3` backend modules intentionally not fabricated in Phase 3 plus closure of every `PARTIALLY IMPLEMENTED` / `NOT IMPLEMENTED` gap identified in [`SHOP_ERP_ORIGINAL_REQUIREMENTS_GAP_AUDIT.md`](file:///c:/Users/syamk/Downloads/aquagrow-admin/SHOP_ERP_ORIGINAL_REQUIREMENTS_GAP_AUDIT.md).

---

## 1. Missing Backend Modules (Track A — `aquagrow-core-api` + `aquagrow-admin`)

### A1. General Shop Expenses (`GET / POST / PUT / DELETE /api/shop/expenses`)
- **Model (`ShopGeneralExpense` -> collection `shopgeneralexpenses`):**
  - Fields: `tenantId`, `expenseDate` (IST indexed), `category` (`rent | electricity | diesel_generator | salary_advance | petty_cash | stationery | repair | transport_misc | other`), `description`, `amountPaise` (canonical int) + `amount` mirror, `paymentMethod` (`Cash | UPI | Bank | Cheque`), `referenceNumber`, `paidTo`, `paidBy`, `linkedDayCloseId` (optional), `attachmentUrl`, `idempotencyKey`, `createdBy`, `approvedBy`, `status` (`active | voided`).
- **RBAC:** Protected by `requireAnyAdmin`, `requireFinancialAccess`, `requirePermission('purchases:expenses')` (or dedicated `'finance:expenses:manage'` additive permission).
- **UI (`ErpExpensesPage.tsx` or integrated into Financials):** Daily/monthly general overhead expenses, DayClose cash-paid cross-check, CSV export, and P&L net profit rollup alongside `PurchaseExpense` freight costs.

### A2. Shop Staff Payroll & Salary Advances (`GET / POST / PUT /api/shop/payroll`)
- **Model (`ShopPayrollRecord` -> collection `shoppayroll`):**
  - References `StaffUser` (`staffId`), `monthKey` (`YYYY-MM`), `baseSalaryPaise`, `attendanceDays`, `payableDays`, `bonusPaise`, `salaryAdvanceDeductedPaise`, `otherDeductionsPaise`, `netPayablePaise`, `paymentStatus` (`draft | approved | paid`), `paymentMethod`, `paidAt`, `payoutReference`, `notes`, `createdBy`, `approvedBy`.
  - Supports recording mid-month salary advance payments (`ShopSalaryAdvance` or advance entries) atomically deducted in month-end settlement.
- **RBAC:** Strictly `requireAnyAdmin` + `FINANCIAL_AUTHORIZED_ROLES` / `staff:manage` + `finance:profit:view` so non-financial staff never view peer salaries.

### A3. Shop Staff Attendance & Leave (`GET / POST / PUT /api/shop/attendance`)
- **Model (`ShopAttendance` -> collection `shopattendance`):**
  - Unique compound index `{ staffId: 1, dateKey: 1 }` (`YYYY-MM-DD` IST).
  - Fields: `staffId`, `dateKey`, `status` (`present | half_day | absent | leave | holiday`), `checkInAt`, `checkOutAt`, `leaveType`, `notes`, `markedBy`, `updatedBy`.
  - Monthly attendance summary feeds `A2` Payroll working-days calculation.

---

## 2. Original Requirements Audit Gap Closures (Track B)

| Audit Item | Phase 3B Backend Extension | Phase 3B Admin UI Extension |
|---|---|---|
| **#1 Daily Sales Calendar** | Reuse verified `GET /api/shop/sales/calendar` (fix IST date bucketing inside `sales.ts` calendar aggregation to match `dayclose.ts` IST offset) | Wire `getSalesCalendar` in `shopErpApi.ts` and add a **Visual Monthly Calendar Grid** showing Cash / UPI / Credit / Returns per day cleanly in `/erp/sales` or `/erp/reports` |
| **#2 Wholesale PO Calendar** | Add `GET /api/purchase-orders/calendar?from=&to=` aggregating PO count, ordered/received/landed amounts (redacted for non-financial roles) by IST date | Add **PO Calendar Grid + `from`/`to` Date Filter Bar** inside `ErpPurchasesPage.tsx` |
| **#3 Farmer Date- & Culture-Wise Purchases** | `GET /shop/farmers/:id/purchases` add optional `?from=&to=` filters alongside `?cultureId=` | Add inline `From`, `To`, and `Culture Cycle` filter dropdowns directly on `ErpFarmerDetailPage.tsx` Purchase History & on `ErpCreditLedgerPage.tsx` |
| **#5 & #6 Own vs Hired Vehicle + Freight Metadata** | Add `'freight'` alias (or keep clean mapping) + optional PO-level `transportDetails` (`VehicleDetailsSchema`) in `PurchaseOrder` & allow dispatch payload to store `vehicleDetails` | Add **`Vehicle Ownership` (`own` / `hired`)**, `vehicleType`, `driverPhone`, `from`, `to` fields in `ErpPurchasesPage.tsx` Dispatch & Expense modals |
| **#7 `LOADED` & `UNLOADED` PO Statuses** | Extend `PurchaseOrder.status` enum and `procurementService.transitionPurchaseOrderStatus` transitions cleanly (`ORDERED -> LOADED -> DISPATCHED -> UNLOADED -> PARTIALLY_RECEIVED / RECEIVED`), preserving backwards compatibility | Add **`Mark Loaded`** & **`Mark Unloaded`** action buttons & filter options in `ErpPurchasesPage.tsx` |
| **#9 & #10 & #4 Small UI Enhancements** | Compute & return `markupPercent` in `GET /shop/reports/profit-by-product` | Add Markup % column in `ErpReportsPage.tsx`; add **Edit Cycle Dates** modal (`PUT /shop/cultures/:id`) in `ErpCulturesPage.tsx`; add `signedAt` & `fileUrl` fields to `ErpFarmerDetailPage.tsx` Agreement modal; add `isReturnable` filter pill in `ErpProductsPage.tsx` |
| **#17 Full Role Assignment UI** | Existing `/api/shop/roles` (`POST`) & `/api/shop/roles/users/:id/roles` (`PUT`) already live on backend | Add **Create Custom Role** modal + **AdminUser Role Assignment** table inside `ErpStaffPage.tsx` (`roles:manage` gated) |

---

## 3. Recommended Delivery Sequence (Post-Phase 3 Staging UAT)
1. **Owner UAT & Staging Deployment of Phase 2C + Phase 3 Admin** (current priority).
2. **Phase 4 (`aquagrow-staff`):** Upgrade Staff Portal (`billing_staff`, `stock_staff`, `shop_manager`) to Phase 2C Shop ERP contracts (`ShopFarmer`, `ShopCulture`, strict financial redaction, `applyStockAdjustment`).
3. **Phase 3B:** Implement Track A + Track B enhancements above under a single additive DB migration + new backend/UI test suites.
