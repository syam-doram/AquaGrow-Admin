# KAKATIYA AQUA NEEDS SHOP ERP — Phase 3 & 3B Owner UAT Checklist

**Environment:** Staging Only (`aquagrow_staging`)  
**Pre-UAT Automated Browser Status:** **PASSED (`17 / 17` Phase 3 scenarios + `12 / 12` Phase 3B scenarios across all `23` ERP routes, `0` console errors, `0` confidential JSON leaks)** — see [`SHOP_ERP_PHASE3_BROWSER_VERIFICATION.md`](file:///c:/Users/syamk/Downloads/aquagrow-admin/SHOP_ERP_PHASE3_BROWSER_VERIFICATION.md) & [`SHOP_ERP_PHASE3B_TEST_REPORT.md`](file:///c:/Users/syamk/Downloads/aquagrow-admin/SHOP_ERP_PHASE3B_TEST_REPORT.md).  
**Pre-Deploy Database Gates (Awaiting Explicit Owner Approval):**
- Run Phase 2C additive index migration (if not yet executed on staging): `node scripts/migrate-phase2c-indexes.mjs --execute --confirm-phase2c-indexes YES`
- Run Phase 3B additive foundation migration: `node scripts/migrate-phase3b-foundation.mjs --execute --confirm-phase3b YES` (`9` collections, `28` background indexes, `8` default expense categories, `8` role permission updates).
**Remaining Owner UAT Purpose:** Enter **genuine Kakatiya Aqua Needs business data (`CPF-12` real prices, opening stock batches, staff salaries)** and perform final manual sign-off on deployed staging URLs prior to Phase 4 Staff Portal work.

---

## A. AquaGrow Platform Non-Regression
- [ ] Log in as **Owner / Super Admin** on the deployed staging Admin URL and confirm `/`, `/farm-intelligence`, `/alerts`, `/iot-devices`, `/products`, `/harvests`, `/providers`, `/subscriptions`, and `/shop-orders` render normally.
- [ ] Confirm sidebar shows `Kakatiya Aqua Needs ERP` -> `/erp/dashboard`.

## B. ERP Shell, IST Dates, INR Currency & Bilingual (`EN` / `తెలుగు`) UI
- [ ] Switch into `/erp/dashboard`; verify Royal Blue & Crisp White ERP shell, IST `DD-MM-YYYY` header pill, and rapid navigation across all 23 routes without `429` rate-limit errors.
- [ ] Toggle **`EN` <-> `తెలుగు`** and inspect `/erp/sales-calendar`, `/erp/purchase-calendar`, `/erp/expenses`, `/erp/attendance`, and `/erp/payroll` in desktop (`1440px`) and mobile (`390px`) layouts (`0px` overflow verified in `37-erp-sales-calendar-telugu.png`).

## C. Catalog Readiness (`CPF-12`) & Genuine Opening Stock *(REQUIRES MANUAL OWNER BUSINESS INPUT)*
- [ ] Open `/erp/products` -> confirm `15` baseline SKUs remain untouched (`stockQuantity: 0`) prior to UAT entry.
- [ ] Open `/erp/products/review` -> review `CPF-12` (`SELLING_RATE_EXCEEDS_MRP`: `₹1,500 > ₹900`).
- [ ] **[OWNER ACTION REQUIRED]** Update genuine MRP, Selling Rate, Discount %, HSN, and GST classification on `CPF-12` and active SKUs.
- [ ] **[OWNER ACTION REQUIRED]** Post genuine Opening Stock batches in `/erp/inventory` and print **`Daily Stock Print & Reconcile`**.

## D. Companies, Suppliers, Purchases, PO Calendar & Vehicle Logistics
- [ ] In `/erp/companies` and `/erp/suppliers`, verify manufacturer/distributor relationships and supplier ledgers.
- [ ] In `/erp/purchases`:
  - Create Draft PO -> `Approve` -> `Mark Ordered` -> open **Vehicle / Logistics** modal.
  - Record `Own Vehicle` or `Hired Vehicle`, vehicle type, vehicle number, driver name/phone, supplier loading & shop unloading locations, and advance logistics stages (`awaiting_loading -> loaded_at_supplier -> dispatched -> arrived_at_shop -> unloaded`). Confirm batch stock stays unchanged until **`Receive GRN`**.
  - Add transport/freight expenses (financial role only) -> allocate across batches -> verify landed cost.
- [ ] Open **`/erp/purchase-calendar`** -> verify IST monthly PO counts, wholesale PO value (`₹9,000.00` scale), pending payables, vehicle badge, and CSV export (`29-erp-purchase-calendar.png`).

## E. Sales Calendar, Farmers, Cultures & Credit Recovery
- [ ] Open **`/erp/sales`** -> raise Mixed Cash + Credit bill (`₹500 Cash + ₹700 Credit`) and collect a separate Credit Recovery (`₹200 Cash`).
- [ ] Open **`/erp/sales-calendar`** (`28-erp-sales-calendar.png`) -> verify `Credit Recoveries` stays cleanly separated from `Cash Sales` and print **`DAILY SALES REPORT`**.
- [ ] Open **`/erp/cultures`** -> start pond-optional culture cycle, use **`Edit Dates`**, and jump to farmer history.
- [ ] Open **`/erp/farmers/:id`** (`31-erp-farmer-purchase-history.png`) -> filter purchase history by date range, `All cultures` / specific cycle, category, and search query; verify **`Date-wise Product Breakdown`** table and print **`FARMER PURCHASE HISTORY STATEMENT`**.

## F. Harvest Settlements, Day Close & Analytics Reports (`Operating Profit`, `Markup %`)
- [ ] In `/erp/harvests`, test `shopAuthorizedToHandleProceeds` lock and partial/final settlement print.
- [ ] In `/erp/dayclose`, confirm IST preview includes **General Cash Expenses** and **Cash Salary Outflows (Advances + Payouts)** without double-counting petty cash or PO freight, and verify Reopen with mandatory reason.
- [ ] In `/erp/reports` (`36-erp-operating-profit-report.png`):
  - Verify **`Markup %`** column on **Profit by Product**.
  - Inspect **`Operating Profit & Overhead (Confidential)`** separating **Accrual P&L** from **Cash Flow & Balance Sheet** and **Period Attendance Snapshot**.

## G. General Shop Expenses (`/erp/expenses`)
- [ ] Create custom expense category (e.g., `Generator Diesel`) or use default `Shop Rent`..`Miscellaneous Expenses`.
- [ ] Record an expense (`Cash`/`UPI`/`Bank`/`Cheque`), test Pending -> Approve/Reject, confirm direct delete is disabled (`405`), and test **`Reverse/Adjust`** with mandatory reason + replacement entry (`32-erp-expenses.png`).
- [ ] Print **Shop Operating Expense Statement** via `ErpPrintLetterhead`.

## H. Staff Attendance, Leave & Configurable Payroll (`/erp/attendance`, `/erp/payroll`)
- [ ] In `/erp/attendance` (`33-erp-attendance.png`), mark attendance (`present`, `half_day`, `absent`, etc.), test same-day duplicate prevention (`409`), test mandatory-reason correction, and approve a multi-day leave request verifying automatic IST attendance calendar sync.
- [ ] In `/erp/payroll` (`34-erp-payroll-slip.png`):
  - Configure Salary Policy testing `actual_month_days` vs `custom_days` / `working_days_excluding_holidays` / `fixed_30_days` (no hardcoded 30-day denominator).
  - Issue a Salary Advance (`ADV-*`), generate monthly payroll (`PAY-*`), verify atomic advance recovery deduction and `409` duplicate payroll prevention.
  - Approve payroll -> post partial payout (`SPAYR-*`) -> confirm `422` overpayment block -> print **`STAFF SALARY SLIP`**.

## I. Complete RBAC Governance & Multi-Role Confidentiality (`/erp/staff`)
- [ ] As Owner/Super Admin on `/erp/staff` **RBAC Roles** (`35-erp-rbac-roles.png`):
  - Open **Create Custom Role** across `40` system permissions, save a custom role, and assign it via **Assign Role to User** (`StaffUser` or `AdminUser`); verify **Role Audit** details and confirm self-role change (`403`) & owner escalation (`403`) guards.
- [ ] Log in as **`inventory_admin`**: confirm Dashboard shows **`Restricted`** for Period Revenue instead of `₹0.00` (`38-restricted-inventory-dashboard-fixed.png`), Farmer Detail triggers `0` `403` console errors, Purchase Calendar redacts all monetary totals, and Logistics rejects transport cost entry (`403`).
- [ ] Log in as **`hr_admin`**: confirm `/erp/attendance` works smoothly without salary data while `/erp/payroll` & `/erp/expenses` are blocked cleanly (`403` + Permission Required notice, `39-restricted-hr-payroll-blocked.png`).
