# KAKATIYA AQUA NEEDS SHOP ERP — Phase 3 & 3B Owner UAT Checklist

**Target Environment:** Staging (`aquagrow_staging`)  
**Scope:** Complete verification of all `21` primary `/erp/*` modules (`+ 2` detail views) and controlled master-data entry workflow after staging deployment.

---

## 1. Security, Role Isolation & Preserved Legacy Views

- [ ] **Owner / Super Admin Login:** Sign in via staging Admin login (`POST /api/auth/login`), verify `Shop ERP` switcher & sidebar, confirm `40` permissions active.
- [ ] **Financial Redaction (`inventory_admin` / `shop_manager`):** Sign in with non-financial role; confirm `0` spurious `403` errors on `/erp/dashboard`, `/erp/products`, `/erp/inventory`; confirm wholesale purchase rate, landed cost, supplier payable/ledger tabs, margin/profit KPIs, Expenses, and Payroll routes are hidden/blocked (`403` / Restricted Panel).
- [ ] **HR Admin Isolation (`hr_admin`):** Confirm Attendance (`attendance:view`, `attendance:manage`) and Staff directory (`staff:manage`) load cleanly, while `/erp/payroll` and `/erp/expenses` are blocked.
- [ ] **Legacy Redirects & Preserved AquaGrow Portals:** Confirm `/shop-dashboard`, `/sales-calendar`, `/farmer-ledger`, `/wholesale-orders`, `/harvest-drafts` redirect to `/erp/*`; confirm farmer/IoT/subscription/provider platform routes (`/iot-devices`, `/providers`, `/subscriptions`, `/order-management`) remain intact.

---

## 2. Module-by-Module UI Acceptance Checklist (All 21 Views + 2 Detail Views)

| # | Route | Module | Owner Verification Check |
|---|---|---|---|
| 1 | `/erp/dashboard` | **Shop Dashboard** | Verify KPIs match staging DB (`15` products, `3` farmers, `CPF-12` pricing alert banner), EN/TE toggle, and mobile layout. |
| 2 | `/erp/companies` | **Companies & Brands** | Create/edit company & brand master; confirm credit limit/bank fields hidden for non-financial roles. |
| 3 | `/erp/suppliers` | **Suppliers & Payables** | View existing staging supplier; confirm payment/ledger tabs only shown to financial roles; verify supplier ledger & payment flow. |
| 4 | `/erp/products` | **Products Catalog** | Verify all `15` staging products load (`stockQuantity: 0`), search/filter works, wholesale cost columns hidden from staff. |
| 5 | `/erp/products/:id` | **Product Detail** | Open any product detail page (`/erp/products/:id`); inspect batches, movements, pricing, and GST classification fields. |
| 6 | `/erp/products/review` | **Pricing & Tax Review** | Confirm `CPF-12` (`K -MAX`) is clearly flagged (`mrp: ₹900` vs `approvedSellingRate: ₹1,500`) and billing blocks invalid/unverified tax SKUs until Owner approves. |
| 7 | `/erp/purchases` | **Wholesale Purchases, Shipments & GRN** | Create PO -> advance `6`-stage vehicle logistics (`awaiting_loading` -> `unloaded`) checking stock remains `0` -> accept GRN checking batch/stock increases -> record PO transport/labour expense -> allocate landed cost. |
| 8 | `/erp/purchase-calendar` | **Purchase Order Calendar** | Inspect IST monthly/date-wise PO breakdown with order counts/amounts (amounts redacted for non-financial roles). |
| 9 | `/erp/inventory` | **Inventory, Batches & FEFO** | Verify FEFO batch expiry order, own vs consignment split, movement audit log, and valuation tab gated to financial roles. |
| 10 | `/erp/farmers` | **Shop Farmers Registry** | Inspect `3` staging farmers; search by name/code/phone; verify walk-in vs registered billing flags. |
| 11 | `/erp/farmers/:id` | **Farmer Detail & Purchase History** | Open `/erp/farmers/:id`; filter purchase history by date range, `cultureId`, category (`Feed`/`Medicine`), or SKU; print Farmer Statement; verify credit approval/suspend controls gated to financial roles. |
| 12 | `/erp/cultures` | **Culture Cycles** | Create and edit **pond-optional** culture cycle (start date + end date without mandatory pond selection); close culture and confirm new bills on closed culture are blocked. |
| 13 | `/erp/sales` | **Sales & Billing** | Create walk-in cash bill & approved credit bill; test mixed payment; print GST thermal/A4 invoice; verify `Prepare WhatsApp Share` copies/previews text without external auto-send. |
| 14 | `/erp/sales-calendar` | **Daily Sales Calendar** | Inspect IST date-wise Cash Sales, Credit Sales, Total Revenue, Net Sales, COGS/Profit (financial only), **separate Credit Recovery**, and printable calendar summary. |
| 15 | `/erp/ledger` | **Credit Ledger & Recoveries** | Inspect farmer aging buckets, record credit recovery payment (verify recovery reduces debt without inflating Sales Revenue), and prepare reminder preview. |
| 16 | `/erp/harvests` | **Harvest Settlements** | Convert harvest draft / create harvest proceeds settlement; test proceeds authorization lock, partial credit deduction retention, and printable settlement statement. |
| 17 | `/erp/returns-consignment` | **Returns & Consignment** | Record farmer sale return (`CN-*`) restoring batch stock & reversing credit; test supplier return (`SRET-*`) & consignment settlement gating. |
| 18 | `/erp/dayclose` | **Day Close & Cash Reconciliation** | Inspect server preview (Cash Sales + Cash Recoveries - Cash Refunds - General Cash Expenses - Cash Salary Payouts), submit, approve, reject, and audited reopen. |
| 19 | `/erp/expenses` | **General Shop Expenses** | Verify `8` seeded default categories (`shop_rent..miscellaneous`), create custom category, record & approve Shop Expense (`EXP-*`), test **Audited Reversal** and **Adjustment** (zero silent deletion), confirm DayClose cash sync. |
| 20 | `/erp/attendance` | **Staff Attendance & Leave Sync** | Mark daily attendance (Present/Half-Day/Absent/Leave/Holiday), verify same-day duplicate guard, test audited attendance correction (`reason` required), approve leave request & verify attendance auto-sync + monthly IST matrix. |
| 21 | `/erp/payroll` | **Staff Payroll & Salary Slips** | Configure salary policy (Calendar/Fixed 30/26 days, Proration, Paid Leave cap), issue salary advance (`ADV-*`), generate monthly payroll (`PAY-*`) with atomic advance recovery lock, record partial/full salary payment (`PAYREC-*`), and print Bilingual Salary Slip. |
| 22 | `/erp/staff` | **Staff, Roles & Audit Logs** | Inspect `2` staging staff & `13` canonical roles + custom role creation (`40` permissions); confirm non-owners cannot edit Owner or escalate privileges; inspect `Audit Logs`. |
| 23 | `/erp/reports` | **ERP Reports & Operating Profit** | Verify Accrual vs Cash Flow Profit, **Markup % (`(Selling - Landed)/Landed × 100`)**, GST summary, Medicine vs Feed mix, CSV exports, and financial tab redaction. |

---

## 3. Controlled Post-Deploy Workflow: Real Product Pricing, HSN, GST & Opening Stock Entry

> **CRITICAL:** Do NOT run ad-hoc database scripts or guess prices. Staging intentionally still holds the `15` baseline products at `stockQuantity: 0` with flagged `CPF-12` (`mrp: 900`, `approvedSellingRate: 1500`) until Owner verification completes.

Once staging UI verification passes:

1. **Resolve Product Pricing & Tax Classification (`/erp/products/review` & `/erp/products`):**
   - Review `CPF-12` (`K -MAX`): verify physical pack MRP vs approved selling rate (`₹900` vs `₹1,500`) and save corrected values via `/erp/products/review` (audited in `auditlogs`).
   - For each of the `15` staging products, verify and enter genuine **HSN Code**, **GST % (`0/5/12/18`)**, **GST Inclusive/Exclusive flag**, **MRP**, **Approved Selling Rate**, and **Purchase Rate** (mark `taxClassificationStatus: 'taxable'` / `'exempt'`).
2. **Enter Audited Genuine Opening Stock (`/erp/purchases` or Opening Batch Workflow):**
   - For opening physical stock on hand at Kakatiya Aqua Needs: record verified opening batches (`batchNumber`, `expiryDate`, `quantity`, genuine `purchaseRate`/`unitCost`, `ownershipType: owned | consignment`) via the ERP Purchases / GRN inward or Opening Stock UI workflow with real opening dates.
   - Re-verify `GET /api/shop-erp/reports` (Stock Valuation) and `inspect-shop-erp-staging.mjs` (`inventoryAudit`: zero mismatches between `products.stockQuantity` and `sum(batches.availableQuantity)`).
3. **Final Staging Clean-State Sign-Off:**
   - Re-run `capture-staging-snapshot.mjs` after genuine master & opening stock entry to establish the clean Owner UAT baseline snapshot before starting **Phase 4 (`aquagrow-staff` Staff Portal)**.
