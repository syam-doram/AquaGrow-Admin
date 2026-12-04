# KAKATIYA AQUA NEEDS SHOP ERP — Phase 3 & 3B Owner UAT Checklist

**Updated (IST):** 2026-12-04 15:31 IST  
**Target Environment:** Staging (`aquagrow_staging`)  
**Current Gate Status:** **Awaiting Security Rotations + Manual Render/Vercel Staging Deploy Before External UAT**

---

## 1. Environment Metadata & Access Reference

| Item | Verified Value / Status |
|---|---|
| **Staging Backend API URL** | `https://aquagrow-core-api-staging.onrender.com/api` *(Currently serving pre-Phase-3B `main`; deploy `feat/shop-erp-phase3b` first)* |
| **Staging Admin Website URL** | **PENDING VERCEL STAGING DEPLOY** — Record isolated Vercel staging URL here once `AquaGrow-Admin` `feat/shop-erp-phase3b` deploys |
| **Backend Git Branch & SHA** | `feat/shop-erp-phase3b` — Commit `d12d010` (ready to push after security gate) |
| **Admin Git Branch & Base SHA** | `feat/shop-erp-phase3b` — Commit `e2dfe7a` (+ `4` updated reports ready for commit) |
| **Staging Database** | `aquagrow_staging` (`80` collections, `121` documents; `products: 15`, `shopfarmers: 3`, `shopexpensecategories: 8`, `shoproles: 13`) |
| **Production Isolation** | Production DB (`aquagrow`), `test`, `main` branches, and `aquagrow-staff` untouched |

### Secure Owner Login Procedure (Do Not Disclose or Store Passwords in Repo/Docs)
1. Confirm credential rotations in [`SHOP_ERP_SECURITY_CHECKLIST.md`](file:///c:/Users/syamk/Downloads/aquagrow-admin/SHOP_ERP_SECURITY_CHECKLIST.md) and deploy `feat/shop-erp-phase3b` to Render staging + Vercel staging.
2. Open `<staging-admin-url>/login` in a clean browser/incognito profile.
3. Sign in with the Owner/Super Admin credentials provisioned in staging `adminusers` (`POST /api/auth/login`) or `staffusers` (`POST /api/staff/login`) retrieved directly from your secure password manager — never reuse legacy pre-Phase-1 seed credentials.
4. Confirm JWT issuance (`40` permissions for `owner`/`super_admin`), verify Shop ERP navigation renders cleanly, and confirm `CPF-12` (`K -MAX`) discrepancy alert appears in Catalog Review without altering its values prematurely.

---

## 2. Security, Role Isolation & Preserved Legacy Views

- [ ] **Owner / Super Admin Login:** Verify `40` permissions active and full Shop ERP + Admin Dashboard access.
- [ ] **Financial Redaction (`inventory_admin` / `shop_manager`):** Confirm `0` spurious `403`s on `/erp/dashboard`, `/erp/products`, `/erp/inventory`; confirm wholesale purchase rates, landed costs, supplier payable/ledger tabs, margin/profit KPIs, Expenses, and Payroll routes are blocked/redacted.
- [ ] **HR Admin Isolation (`hr_admin`):** Confirm Attendance (`attendance:view`, `attendance:manage`) and Staff directory (`staff:manage`) load cleanly, while `/erp/payroll` and `/erp/expenses` are blocked.
- [ ] **Legacy Redirects & Preserved AquaGrow Portals:** Confirm `/shop-dashboard`, `/sales-calendar`, `/farmer-ledger`, `/wholesale-orders`, `/harvest-drafts` redirect to `/erp/*`; confirm existing mobile/IoT/subscription/provider platform routes (`/iot-devices`, `/providers`, `/subscriptions`, `/order-management`) remain intact.

---

## 3. Module-by-Module UI Acceptance Checklist (All Requested Modules)

| # | Route | Module | Owner Verification Check |
|---|---|---|---|
| 1 | `/erp/dashboard` | **Shop Dashboard** | Verify KPIs match staging DB (`15` products, `3` farmers, `CPF-12` pricing alert banner), EN/TE toggle, and mobile layout. |
| 2 | `/erp/companies` | **Companies & Brands** | Create/edit company & brand master; confirm credit limit/bank fields hidden for non-financial roles. |
| 3 | `/erp/suppliers` | **Suppliers & Payables** | View existing staging supplier; confirm payment/ledger tabs only shown to financial roles; verify supplier ledger & payment flow. |
| 4 | `/erp/products` | **Products Catalog** | Verify all `15` staging products load (`stockQuantity: 0`), search/filter works, wholesale cost columns hidden from staff. |
| 5 | `/erp/products/:id` | **Product Detail** | Open any product detail page; inspect batches, movements, pricing, and GST classification fields. |
| 6 | `/erp/products/review` | **Pricing & Tax Review** | Confirm `CPF-12` (`K -MAX`) stays flagged (`mrp: ₹900` vs `approvedSellingRate: ₹1,500`) and billing blocks invalid/unverified tax SKUs until Owner approves. |
| 7 | `/erp/purchases` | **Wholesale Purchases, Logistics & GRN** | Create PO -> advance `6`-stage vehicle logistics (`awaiting_loading` -> `unloaded`) confirming stock stays `0` -> accept GRN confirming batch/stock increases -> record PO transport/labour expense -> allocate landed cost. |
| 8 | `/erp/purchase-calendar` | **Wholesale Purchase Calendar** | Inspect IST monthly/date-wise PO breakdown with order counts/amounts (amounts redacted for non-financial roles). |
| 9 | `/erp/inventory` | **Inventory, Batches & FEFO** | Verify FEFO batch expiry order, own vs consignment split, movement audit log, and valuation tab gated to financial roles. |
| 10 | `/erp/farmers` | **Shop Farmers Registry** | Inspect `3` staging farmers; search by name/code/phone; verify walk-in vs registered billing flags. |
| 11 | `/erp/farmers/:id` | **Farmer Detail & Purchase History** | Filter purchase history by date range, `cultureId`, category (`Feed`/`Medicine`), or SKU; print Farmer Statement; verify credit approval/suspend controls gated to financial roles. |
| 12 | `/erp/cultures` | **Culture Cycles** | Create and edit **pond-optional** culture cycle (start date + end date without mandatory pond selection); close culture and confirm new bills on closed culture are blocked. |
| 13 | `/erp/sales` | **Sales & Billing** | Create walk-in cash bill & approved credit bill; test mixed payment; print GST invoice; verify `Prepare WhatsApp Share` copies/previews text without external send. |
| 14 | `/erp/sales-calendar` | **Daily Sales Calendar** | Inspect IST date-wise Cash Sales, Credit Sales, Total Revenue, Net Sales, COGS/Profit (financial only), **separate Credit Recovery**, and printable summary. |
| 15 | `/erp/ledger` | **Credit Ledger & Recoveries** | Inspect farmer aging buckets, record credit recovery payment (verify recovery reduces debt without inflating Sales Revenue), and prepare reminder preview. |
| 16 | `/erp/harvests` | **Harvest Settlements** | Convert harvest draft / create harvest settlement; test proceeds authorization lock, partial credit deduction retention, and printable statement. |
| 17 | `/erp/returns-consignment` | **Returns & Consignment** | Record farmer sale return (`CN-*`) restoring batch stock & reversing credit; test supplier return (`SRET-*`) & consignment settlement gating. |
| 18 | `/erp/dayclose` | **Day Close & Cash Reconciliation** | Inspect server preview (Cash Sales + Cash Recoveries - Cash Refunds - General Cash Expenses - Cash Salary Payouts), submit, approve, reject, and audited reopen. |
| 19 | `/erp/expenses` | **General Shop Expenses** | Verify `8` seeded default categories (`shop_rent..miscellaneous`), create custom category, record & approve Expense (`EXP-*`), test **Audited Reversal** and **Adjustment**, confirm DayClose cash sync. |
| 20 | `/erp/attendance` | **Staff Attendance & Leave Sync** | Mark daily attendance (Present/Half-Day/Absent/Leave/Holiday), verify same-day duplicate guard, test audited correction (`reason` required), approve leave request & verify attendance auto-sync + monthly IST matrix. |
| 21 | `/erp/payroll` | **Staff Payroll & Salary Slips** | Configure salary policy (Calendar/Fixed 30/26 days, Proration, Paid Leave cap), issue advance (`ADV-*`), generate monthly payroll (`PAY-*`) with atomic advance recovery lock, record partial/full payment (`PAYREC-*`), and print Bilingual Salary Slip. |
| 22 | `/erp/staff` | **Staff, Roles & Audit Logs** | Inspect `2` staging staff & `13` canonical roles + custom role creation (`40` permissions); confirm non-owners cannot edit Owner or escalate privileges; inspect `Audit Logs`. |
| 23 | `/erp/reports` | **Financial & Operating Profit Reports** | Verify Accrual vs Cash Flow Profit, **Markup % (`(Selling - Landed)/Landed × 100`)**, GST summary, Medicine vs Feed mix, CSV exports, and financial tab redaction. |

---

## 4. Controlled Master Pricing & Opening Stock Entry Procedure (Owner Only)

> **CRITICAL:** Do **not** alter `CPF-12` or invent prices/stock prior to Owner UAT sign-off.

1. Resolve `CPF-12` (`K -MAX`, `mrp: 900`, `approvedSellingRate: 1500`) and review all `15` staging products under `/erp/products/review` using physical shop invoices/pack MRPs.
2. Assign genuine **HSN Code**, **GST % (`0/5/12/18`)**, **GST Inclusive/Exclusive**, **MRP**, **Approved Selling Rate**, and **Purchase Rate** for each SKU (`taxClassificationStatus: 'taxable'` or `'exempt'`).
3. Record verified opening stock batches via `/erp/purchases` / GRN or controlled opening-stock intake (`batchNumber`, `expiryDate`, genuine `purchaseRate`/`unitCost`, `ownershipType`), then verify Stock Valuation & `inspect-shop-erp-staging.mjs` (`inventoryAudit`: zero negative stock or mismatches).

---

## 5. Remaining Defects / Deployment Blockers Observed

1. **Deployment Gate Blockers:** Pending manual credential rotations (`SHOP_ERP_SECURITY_CHECKLIST.md`) and inaccessible Render/Vercel Dashboards (`SHOP_ERP_STAGING_DEPLOYMENT_RESULT.md`). Render staging (`https://aquagrow-core-api-staging.onrender.com`) currently returns `404` on `/api/shop-erp/*` until `feat/shop-erp-phase3b` is pushed and deployed.
2. **`shop_admin` DB Role Count vs Code Default:** Staging DB `shoproles.shop_admin` holds `33` permissions (unchanged by the `8`-role Phase 3B migration list, and excluded from `FINANCIAL_AUTHORIZED_ROLES`), while `DEFAULT_ROLE_PERMISSIONS.shop_admin` in code lists `39` (excluding `roles:manage`). Owner should assign `owner`, `super_admin`, `finance_admin`, `operations_admin`, `inventory_admin`, `hr_admin`, `sales_admin`, or staff roles rather than legacy `shop_admin` until explicitly aligned.
3. **Render Cold-Start Latency:** Live probe on `2026-12-04` timed out once on initial idle cold start (`>20s`) before warming cleanly and returning `200 OK` on `/api/health` and `/api/v1/ready`. Allow `30s+` warmup on first staging request after idle sleep.
