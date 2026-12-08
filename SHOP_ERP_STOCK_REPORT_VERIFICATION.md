# Shop ERP — Daily Stock Report, Movements Ledger & A4 Print Verification

**Branch:** `feat/shop-erp-phase4b`  
**Database Verified Against:** `aquagrow_staging` (`aquagrow_staging_user`)  
**Playwright Print PDF Verified:** [`daily-stock-report-landscape.pdf`](file:///C:/Users/syamk/.gemini/antigravity/brain/4d904b85-bfc1-4cf6-bb20-388ccc99a9bd/phase4b-uat-screenshots/daily-stock-report-landscape.pdf) (`217,947` bytes)  
**Playwright Print Screenshot:** [`11-daily-stock-print-landscape.png`](file:///C:/Users/syamk/.gemini/antigravity/brain/4d904b85-bfc1-4cf6-bb20-388ccc99a9bd/phase4b-uat-screenshots/11-daily-stock-print-landscape.png)

---

## 1. Stock Movements Ledger Redesign

**Backend:** [`buildEnhancedStockMovementsLedger`](file:///C:/Users/syamk/Downloads/Github%20repos/aquagrow-core-api/server/services/stockLedgerService.ts) via `GET /api/shop/inventory/movements`  
**Frontend:** [`ErpInventoryPage.tsx`](file:///c:/Users/syamk/Downloads/aquagrow-admin/src/erp/pages/ErpInventoryPage.tsx) (`Movements` tab)

### Root Causes Resolved
1. **Misleading `Movements (0)` tab counter:** `ErpInventoryPage` previously initialized `movements = []` only when clicking the `Movements` tab. Initial load now queries `limit: 1` (`total: 26` on live staging, `Movements (29)` after test GRN + adjustment + sale) so the counter is accurate immediately.
2. **Opaque movement labels & raw numeric units:** Ledger now resolves canonical labels (`Cash Sale`, `Credit Sale`, `Purchase GRN`, `Opening Stock`, `Customer Return`, `Supplier Return`, `Damaged / Write-off`, `Expiry Write-off`, `Stock Adjustment (+)` / `(-)`, `Consignment Receipt`, `Sale Void Reversal`), transaction references (`PO / GRN / Invoice #`), chronological **Opening**, **Inward**, **Outward**, and **Closing** package quantities with secondary base unit details, performer identity, and batch numbers.
3. **RBAC confidentiality:** Cost/unit-cost and supplier names in movements are stripped (`restricted` / `undefined`) for non-financial roles (`stock_staff`, `billing_staff`, `inventory_admin`).
4. **Full filtering, pagination, CSV export & Print:** Supports IST date range (`from`/`to`), Brand/Company, Category, Product, Movement Type, Batch #, Supplier *(financial roles)*, Invoice/GRN Ref #, free-text search, pagination (`50` per page), formula-safe CSV export (`downloadCsv`), and dedicated print formatting.

---

## 2. Daily Stock Report & IST Boundary Reconciliation

**Backend:** [`buildDailyStockReport`](file:///C:/Users/syamk/Downloads/Github%20repos/aquagrow-core-api/server/services/stockLedgerService.ts) via `GET /api/shop/inventory/daily-report`  
**Schema:** [`PhysicalStockVerification`](file:///C:/Users/syamk/Downloads/Github%20repos/aquagrow-core-api/server/models/physicalStockVerification.ts) (`autoIndex: false`)

### Mathematical & Business-Day Integrity
- **IST Boundaries (`+05:30`):** Uses `getIstDayBounds(date)` (`00:00:00 IST` inclusive to next day `00:00:00 IST` exclusive) for any selected report date.
- **Historical Reconstruction Identity:**
  - `closingEndBase = liveProductStockBase - netMovementsAfterEndOfDay`
  - `openingBase = closingEndBase - netMovementsDuringDay`
  - Converted to package basis via `baseQtyToPackages(qtyBase, computeBaseUnitsPerPackage(product))`.
- **Mutually Exclusive Movement Buckets (No Double Counting):**
  1. `Purchase Inward` (`goods_receipt`, `opening_stock`)
  2. `Cash Sales` (`sale` / `sale_deduction` where linked `Invoice.billingMode === 'cash'` or `paid >= total`)
  3. `Credit Sales` (`sale` / `sale_deduction` where linked `Invoice.billingMode === 'credit'` or `creditAmountPaise > 0`)
  4. `Customer Returns` (`return_credit`)
  5. `Supplier Returns` (`supplier_return` / negative return)
  6. `Damaged / Expired` (`expiry_writeoff`, `damage_writeoff`)
  7. `Adjustments (+/-)` (`adjustment` / `manual_adjustment` / `audit_correction`, `sale_void_restore`)
  - Verified reconciliation identity:
    `Opening + Inward - Cash Sales - Credit Sales + Customer Returns - Supplier Returns - Damaged/Expired + Adjustments = Closing`
  - Verified on live staging Playwright E2E (`ITEST Bayer Sanitizer Bottle`): `Opening 0 + Inward 3 - Cash Sales 1 - Credit Sales 0 + Cust Ret 0 - Supp Ret 0 - Damaged/Exp 1 + Adj 0 = Closing 1` (`0` discrepancy against physical count `1`, `0 discrepancies across 17 SKUs` footer across Product vs Batch vs Movement reconciliation).

### Non-Mutating Physical Stock Verification Workflow
1. Staff / Inventory Admin enters **Physical Count (Packages)** and **Remarks** and clicks **Submit Physical Counts** -> `POST /api/shop/inventory/daily-report/physical-count`.
2. Creates a `PENDING_REVIEW` record in `physicalstockverifications` **without mutating `Product.stockQuantity` or `Batch.availableQuantity`**.
3. If physical count differs from system closing packages (`variancePackages !== 0`), an authorized Admin explicitly reviews via **Approve Adjust** or **Reject** (`POST /api/shop/inventory/daily-report/physical-count/:id/review`), which either delegates to `adjustBatchAndProductStock` or rejects with mandatory `reviewNotes`.

---

## 3. All 16 Required Columns & Dedicated A4 Landscape Print CSS

### Columns Verified Rendered (`GET /api/shop/inventory/daily-report` & Printable Sheet)
`S.No.` · `Product Name` · `Company / Brand` · `Package Type & Size` · `Opening` · `Purchase Inward` · `Cash Sales` · `Credit Sales` · `Cust. Ret` · `Supp. Ret` · `Dmg / Exp` · `Adj (+/-)` · `Closing Stock` · `Physical Count` · `Difference` · `Remarks`

### A4 Landscape CSS Verification ([`index.css`](file:///c:/Users/syamk/Downloads/aquagrow-admin/src/index.css))
- `@page erp-landscape { size: A4 landscape; margin: 9mm 10mm; }` paired with `@page` rule and `.erp-print-landscape` page container.
- Sidebar `<aside>`, top header `<header>`, tab bars, KPI cards, filter panels, and action buttons (`.no-print`) evaluate to `display: none !important` under `@media print` (verified in Playwright via `window.getComputedStyle(aside).display === 'none'`).
- Multi-page pagination protections: `thead { display: table-header-group; }`, `tfoot { display: table-footer-group; }`, `tr { break-inside: avoid; page-break-inside: avoid; }`, `overflow: visible` across scroll shells.
- Includes Company Header, IST Print Date/Time & User, Totals Row, Reconciliation Summary (`0 discrepancies`), Signature Blocks (`Prepared By`, `Verified By`, `Admin Approval`), and strict suppression of confidential inventory valuation cost totals for non-financial roles (`Non-Financial Confidential View`).
