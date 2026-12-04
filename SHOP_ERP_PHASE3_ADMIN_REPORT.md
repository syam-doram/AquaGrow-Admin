# KAKATIYA AQUA NEEDS SHOP ERP — Phase 3 Admin Dashboard Report

**Repository & Branch:** `aquagrow-admin` (`feat/shop-erp-phase3-admin`)  
**Target Staging Database:** `aquagrow_staging` (`aquagrow_staging_user`)  
**Backend Target Prerequisite:** Phase 2C `aquagrow-core-api` (`feat/shop-erp-phase2c`)  
**Scope:** Separated **KAKATIYA AQUA NEEDS** Shop ERP Admin workspace (`/erp/*`), preserving all existing AquaGrow mobile, IoT, pond, provider, and subscription modules, with **zero modifications** to `aquagrow-staff`, **zero auto-deployment**, and **zero fabricated product pricing, HSN, GST, or opening stock**.

---

## 1. Phase 2C Finalization Prerequisite Verified
Before Admin development began, the Phase 2C staging additive index migration was executed on `aquagrow_staging`:
- Created `4` additive indexes (`shopfarmers.farmerCode_1`, `salereturns.creditNoteNumber_1`, `daycloses.status_1_dateKey_-1`, `invoices.customerType_1_createdAt_-1`).
- Backend post-migration checks passed: `tsc --noEmit` (`0`), `npm test` (`62 / 62`), and `integration-staging-phase2c.ts` (`4 / 4`).
- See [`SHOP_ERP_PHASE2C_MIGRATION_RESULT.md`](file:///c:/Users/syamk/Downloads/aquagrow-admin/SHOP_ERP_PHASE2C_MIGRATION_RESULT.md).

---

## 2. Design System, Separation & Global Business Standards

| Concern | Implementation | Source File |
|---|---|---|
| **Workspace Separation** | AquaGrow dark/emerald sidebar preserves mobile platform tools (`/`, `/farm-intelligence`, `/alerts`, `/iot-devices`, `/products`, `/harvests`, `/providers`, `/subscriptions`, `/shop-orders`) and links cleanly via a single **`Kakatiya Aqua Needs ERP`** entry (`/erp/dashboard`) | [`Layout.tsx`](file:///c:/Users/syamk/Downloads/aquagrow-admin/src/components/Layout.tsx), [`App.tsx`](file:///c:/Users/syamk/Downloads/aquagrow-admin/src/App.tsx) |
| **ERP Brand Theme** | Crisp White surfaces (`#ffffff` / `#f8fafc`) & Royal Blue accents (`erp-shell`, `erp-card`, `erp-btn-primary`, `erp-btn-secondary`, `erp-input`, `erp-table`, `@media print`) | [`index.css`](file:///c:/Users/syamk/Downloads/aquagrow-admin/src/index.css), [`ErpLayout.tsx`](file:///c:/Users/syamk/Downloads/aquagrow-admin/src/erp/layouts/ErpLayout.tsx) |
| **INR Currency & Paise Math** | `paiseToRupees()`, `rupeesToPaise()`, `resolveAmountRupees()`, `formatINR()`, `formatINRFromPair()` using `en-IN` grouping | [`formatters.ts`](file:///c:/Users/syamk/Downloads/aquagrow-admin/src/erp/utils/formatters.ts) |
| **IST Date Standards** | `formatDateDMY()` (`DD-MM-YYYY`), `formatDateTimeIST()` (`DD-MM-YYYY hh:mm AM/PM IST`), `getIstDateKey()` anchored to `Asia/Kolkata` | [`formatters.ts`](file:///c:/Users/syamk/Downloads/aquagrow-admin/src/erp/utils/formatters.ts) |
| **Bilingual EN / Telugu UI** | Persistent `en` / `te` locale switcher (`ErpI18nProvider`, `translateErpLabel`) across sidebar sections & actions | [`erpLabels.ts`](file:///c:/Users/syamk/Downloads/aquagrow-admin/src/erp/i18n/erpLabels.ts) |
| **Print / Letterhead Contract** | Reusable `ErpPrintLetterhead` for GST Invoices, Dosage Sheets, POs, Farmer Credit Statements, Credit Notes (`CN-*`), Harvest Statements, and Financial Profit Reports | [`ErpUi.tsx`](file:///c:/Users/syamk/Downloads/aquagrow-admin/src/erp/components/ErpUi.tsx) |

---

## 3. Implemented Phase 3 Shop ERP Admin Modules (`src/erp/`)

1. **Executive & Operational Dashboard (`/erp/dashboard`)** — [`ErpDashboardPage.tsx`](file:///c:/Users/syamk/Downloads/aquagrow-admin/src/erp/pages/ErpDashboardPage.tsx): Today cash/UPI/credit/bill metrics, IST date range filtering, Recharts sales-period trend & payment mix, low-stock/expiring-batch alerts, pending costing/PO/DayClose/credit action queues, `CPF-12` pricing discrepancy surfacing, and role-gated Profit / Inventory Valuation / Supplier Payable cards.
2. **Company, Brand & Deals Master (`/erp/companies`)** — [`ErpCompaniesPage.tsx`](file:///c:/Users/syamk/Downloads/aquagrow-admin/src/erp/pages/ErpCompaniesPage.tsx): Company & Brand creation/update, linked supplier management, product & company purchase rollups, and manufacturer deal tracking (`CompanyDeal` schemes).
3. **Suppliers & Financial Ledger (`/erp/suppliers`)** — [`ErpSuppliersPage.tsx`](file:///c:/Users/syamk/Downloads/aquagrow-admin/src/erp/pages/ErpSuppliersPage.tsx): Supplier directory with confidential ledger, payable balance, GSTIN, bank details, and supplier payments restricted to `isFinancialRole`.
4. **Product Catalog, Detail & `CPF-12` Admin Review (`/erp/products`, `/erp/products/:id`, `/erp/products/review`)** — [`ErpProductsPage.tsx`](file:///c:/Users/syamk/Downloads/aquagrow-admin/src/erp/pages/ErpProductsPage.tsx), [`ErpProductDetailPage.tsx`](file:///c:/Users/syamk/Downloads/aquagrow-admin/src/erp/pages/ErpProductDetailPage.tsx), [`ErpProductReviewPage.tsx`](file:///c:/Users/syamk/Downloads/aquagrow-admin/src/erp/pages/ErpProductReviewPage.tsx): Staging catalog (`15` SKUs intact, `0` fabricated rates), printable bilingual-ready dosage sheets (`/dosage-sheet`), FEFO batch & stock movement audit, and `CPF-12` discrepancy (`SELLING_RATE_EXCEEDS_MRP` / `422`) + HSN/GST tax readiness review.
5. **Purchase Orders, GRN Inward & Landed Costing (`/erp/purchases`)** — [`ErpPurchasesPage.tsx`](file:///c:/Users/syamk/Downloads/aquagrow-admin/src/erp/pages/ErpPurchasesPage.tsx): Full PO workflow (`draft -> approve -> order -> dispatch -> receive -> close`), partial GRN receipt, PO expenses (`freight` / `loading`) + allocation, pending receipt costing approval, and printable PO document (`ErpPrintLetterhead`).
6. **Inventory & Batch Management (`/erp/inventory`)** — [`ErpInventoryPage.tsx`](file:///c:/Users/syamk/Downloads/aquagrow-admin/src/erp/pages/ErpInventoryPage.tsx): Owned vs Consignment vs Damaged/Expired pools, FEFO expiry alerts (`30/60/90` days), controlled opening stock & adjustment entries, movement audit log, company-wise stock breakdown, reconciliation check, and role-gated valuation.
7. **Farmer Master, Detail & Culture Cycles (`/erp/farmers`, `/erp/farmers/:id`, `/erp/cultures`)** — [`ErpFarmersPage.tsx`](file:///c:/Users/syamk/Downloads/aquagrow-admin/src/erp/pages/ErpFarmersPage.tsx), [`ErpFarmerDetailPage.tsx`](file:///c:/Users/syamk/Downloads/aquagrow-admin/src/erp/pages/ErpFarmerDetailPage.tsx), [`ErpCulturesPage.tsx`](file:///c:/Users/syamk/Downloads/aquagrow-admin/src/erp/pages/ErpCulturesPage.tsx): Farmer CRM (`FRM-YYYY-XXXX`), financial-gated credit limit approval, cheque references, credit suspend/reactivate, opening balances & adjustments, pond-optional multi-cycle management (`complete` / `cancel` retaining unpaid debt), and printable statement (`Medicine` vs `Feed`, overdue buckets, utilization %).
8. **Sales Billing & Overdue Credit Ledger (`/erp/sales`, `/erp/ledger`)** — [`ErpSalesBillingPage.tsx`](file:///c:/Users/syamk/Downloads/aquagrow-admin/src/erp/pages/ErpSalesBillingPage.tsx), [`ErpCreditLedgerPage.tsx`](file:///c:/Users/syamk/Downloads/aquagrow-admin/src/erp/pages/ErpCreditLedgerPage.tsx): Walk-in (`Cash`/`UPI`/`Bank` only) & registered farmer billing (`Mixed`/`Credit`), `isReturnable` & `billingEligible` warnings, GST invoice + usage instructions print, payment collection, customer acknowledgement, safe `PREPARED_NO_SEND` WhatsApp draft previews, and aging overdue buckets (`0-30`, `31-60`, `61-90`, `90+` days).
9. **Harvest Settlements (`/erp/harvests`)** — [`ErpHarvestSettlementPage.tsx`](file:///c:/Users/syamk/Downloads/aquagrow-admin/src/erp/pages/ErpHarvestSettlementPage.tsx): Partial & final settlements (`HARV-*`), staff field drafts conversion, Medicine vs Feed + repayments + approved returns context shown cleanly without double-counting, `shopAuthorizedToHandleProceeds` lock, commission & expenses, atomic credit recovery retaining unpaid debt, and `HARVEST_SETTLEMENT_STATEMENT` print.
10. **Returns & Consignment (`/erp/returns-consignment`)** — [`ErpReturnsConsignmentPage.tsx`](file:///c:/Users/syamk/Downloads/aquagrow-admin/src/erp/pages/ErpReturnsConsignmentPage.tsx): Farmer sales returns (`RET-*` / `CN-*` credit note, `resalable` FEFO restoration vs `damaged`/`expired` quarantine), Supplier returns (`SRET-*` draft -> Owner/Finance approve), and Consignment stock settlement (`CSET-*`, settling only `unsettledSoldQuantity`).
11. **Daily Shop Closing (`/erp/dayclose`)** — [`ErpDayClosePage.tsx`](file:///c:/Users/syamk/Downloads/aquagrow-admin/src/erp/pages/ErpDayClosePage.tsx): Authoritative server-computed IST daily cash preview (`GET /shop/dayclose/preview`), opening cash + petty expenses + cash count reconciliation, Admin approve (with optional `applyStockAdjustment`), reject, and audited reopen requiring mandatory reason.
12. **Staff, RBAC Roles, Audit & Pending API Contracts (`/erp/staff`)** — [`ErpStaffPage.tsx`](file:///c:/Users/syamk/Downloads/aquagrow-admin/src/erp/pages/ErpStaffPage.tsx): Shop staff login CRUD/password reset, 13 seeded roles viewer & Super Admin/Owner permission editor, 30-day staff billing metrics, immutable audit logs, PO expense report, and explicit read-only **Missing Backend APIs** disclosure.
13. **Analytics Reports (`/erp/reports`)** — [`ErpReportsPage.tsx`](file:///c:/Users/syamk/Downloads/aquagrow-admin/src/erp/pages/ErpReportsPage.tsx): All `11` report views (`sales-periods`, `product-sales`, `payment-mix`, `farmer-credit`, `culture-outstanding`, `credit-recoveries`, `stock`, `returns`, `harvests`, `staff`, and financial-gated `profit` + `profit-by-product` + `purchases`), pagination, CSV download, and print mode.

---

## 4. Missing Backend APIs Discovered (Documented Honest Gap — Not Mocked)

Phase 3 requested Shop General Expenses, Staff Salary/Payroll, and Staff Attendance screens. Inspection of [`aquagrow-core-api/server/routes/`](file:///C:/Users/syamk/Downloads/Github%20repos/aquagrow-core-api/server/routes) confirmed that `/api/hrms` targets standalone HRMS employee logins (`empId`) rather than Shop ERP (`StaffUser` / `AdminUser`), and **no backend endpoints exist yet for those 3 shop modules**:

| Module | Missing Endpoint Contract | Current Real Backend Substitute Used | UI Behavior in `ErpStaffPage.tsx` |
|---|---|---|---|
| **General Shop Expenses** | `GET / POST /api/shop/expenses` | PO freight/misc expenses (`/shop/reports/expenses`) & DayClose `dailyExpenses[]` | Displays real PO expenses + DayClose expenses + read-only Missing API Contract notice |
| **Shop Staff Payroll / Salary** | `GET / POST /api/shop/payroll` | None | Read-only Missing API Contract notice (no fake forms or localStorage writes) |
| **Shop Staff Attendance** | `GET / POST /api/shop/attendance` | None | Read-only Missing API Contract notice (no fake forms or localStorage writes) |
