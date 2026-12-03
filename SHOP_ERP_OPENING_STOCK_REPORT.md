# KAKATIYA AQUA NEEDS ERP — Opening-Stock Reconciliation & Catalog Completeness Report

**Audit Date:** `2026-12-03T09:18:33.297Z`  
**Database Audited:** `aquagrow_staging` (`NON_MUTATING_AUDIT` via [`opening-stock-reconciliation-report.mjs`](file:///C:/Users/syamk/Downloads/Github%20repos/aquagrow-core-api/server/scripts/opening-stock-reconciliation-report.mjs))  
**Strict Policy Compliance:** **Zero** stock quantities, purchase prices, selling prices, expiry dates, or batch numbers were invented or written to staging.

---

## 1. Executive Summary (`aquagrow_staging`)

| Metric | Observed Count | Notes |
|---|---|---|
| Total `products` in Staging | **15** | All active (`isActive: true`), `batchTracking: true`, `expiryTracking: true` |
| Total `batches` in Staging | **0** | No batch numbers, expiry dates, or landed costs entered yet |
| Total `stockmovements` in Staging | **0** | Clean inventory ledger awaiting owner-approved opening stock |
| Products with `stockQuantity > 0` | **0** | Every existing SKU currently reports `stockQuantity: 0` |
| Products Missing `purchaseRate` | **15 / 15** | Purchase cost cannot be inferred; confidential owner input needed before profit/margin tracking |
| Products Missing `approvedSellingRate` | **14 / 15** | Only `CPF-12` (`K -MAX`) has `approvedSellingRate: 1500`; billing requires owner approval on remaining 14 SKUs |
| Products Missing `hsnCode` / `unit` / `brand` | **15 / 15** | `gstRate` is `0%` across all `15` SKUs (confirm GST exemption vs tax slab per product) |
| Manufacturer Name Casing Mismatch | **1 cluster** | `POLYCLONE` (`POLY`) vs `Polyclone` (`POLY-001`) — normalize under `CompanyMaster` / brand cleanup |
| Pricing Anomaly Requiring Owner Clarification | **1 SKU (`CPF-12`)** | `K -MAX` has `mrp: 900` (`packSize: 10`, `baseStockUnit: 'kg'`) while `approvedSellingRate: 1500` exceeds MRP |

---

## 2. Live Staging Inventory Table (15 Existing Products)

| Code (SKU) | Name | Company | Category | Pack / Base Unit | Stock Qty | Batches | MRP (₹) | Approved Selling Rate (₹) | Purchase Rate (₹) | GST % | Observed Gaps & Owner Sign-Off Notes |
|---|---|---|---|---|---|---|---|---|---|---|---|
| `CPF-001` | ODOBOND-A30 | Synergy | Medicine | 1 / `kg` | 0 | 0 | 2,699 | *Missing* | *Missing* | 0% | Needs purchaseRate, approvedSellingRate, HSN, GST%, opening batch/qty (if stocked) |
| `CPF-002` | ALPHA PRO ADVANCE | CPF | Medicine | 1 / `bottle` | 0 | 0 | 3,565 | *Missing* | *Missing* | 0% | Needs purchaseRate, approvedSellingRate, HSN, GST%, opening batch/qty (if stocked) |
| `CPF-003` | Mutagen | CPF | Minerals | 500 / `g` | 0 | 0 | 759 | *Missing* | *Missing* | 0% | Needs purchaseRate, approvedSellingRate, HSN, GST%, opening batch/qty (if stocked) |
| `CPF-004` | pH FIXER PLUS | CPF | Medicine | 1 / `kg` | 0 | 0 | 600 | *Missing* | *Missing* | 0% | Needs purchaseRate, approvedSellingRate, HSN, GST%, opening batch/qty (if stocked) |
| `CPF-005` | PRO SOFT | CPF | Medicine | 2 / `kg` | 0 | 0 | 1,323 | *Missing* | *Missing* | 0% | Needs purchaseRate, approvedSellingRate, HSN, GST%, opening batch/qty (if stocked) |
| `CPF-006` | ZYMETIN | CPF | Medicine | 500 / `g` | 0 | 0 | 800 | *Missing* | *Missing* | 0% | Needs purchaseRate, approvedSellingRate, HSN, GST%, opening batch/qty (if stocked) |
| `CPF-007` | VARNA | CPF | Medicine | 500 / `g` | 0 | 0 | 2,530 | *Missing* | *Missing* | 0% | Needs purchaseRate, approvedSellingRate, HSN, GST%, opening batch/qty (if stocked) |
| `CPF-008` | SUPER BIOTIC | CPF | Medicine | 1 / `kg` | 0 | 0 | 960 | *Missing* | *Missing* | 0% | Needs purchaseRate, approvedSellingRate, HSN, GST%, opening batch/qty (if stocked) |
| `CPF-009` | BIO-TRIM | CPF | Medicine | 1 / `kg` | 0 | 0 | 2,070 | *Missing* | *Missing* | 0% | Needs purchaseRate, approvedSellingRate, HSN, GST%, opening batch/qty (if stocked) |
| `CPF-010` | Virkon | CPF | Medicine | 500 / `g` | 0 | 0 | 1,500 | *Missing* | *Missing* | 0% | Needs purchaseRate, approvedSellingRate, HSN, GST%, opening batch/qty (if stocked) |
| `CPF-12` | K -MAX | CPF | Minerals | 10 / `kg` | 0 | 0 | 900 | 1,500 | *Missing* | 0% | **ANOMALY:** `approvedSellingRate` (₹1,500) > `mrp` (₹900). Confirm bag vs `/kg` rate (`mrp` vs ₹90/kg seen in PO screenshot). |
| `GROWEL-001` | Gasonex Y | Growel | Medicine | 1 / `kg` | 0 | 0 | 2,799 | *Missing* | *Missing* | 0% | Needs purchaseRate, approvedSellingRate, HSN, GST%, opening batch/qty (if stocked) |
| `HI_TECH-001` | AMINO PLUS | Hi TECH PHARMA | Medicine | 20 / `L` | 0 | 0 | 6,570 | *Missing* | *Missing* | 0% | Needs purchaseRate, approvedSellingRate, HSN, GST%, opening batch/qty (if stocked) |
| `POLY` | NutriVit Pro | POLYCLONE | Medicine | 500 / `g` | 0 | 0 | 2,297 | *Missing* | *Missing* | 0% | Normalize company casing (`POLYCLONE` vs `Polyclone`); set rates, HSN, opening batch |
| `POLY-001` | Pro green | Polyclone | Medicine | 500 / `g` | 0 | 0 | 1,595 | *Missing* | *Missing* | 0% | Normalize company casing; set rates, HSN, opening batch |

---

## 3. Owner Action Required Before Enabling Live Billing in Staging

1. **Physical Opening Stock Sheet (if any physical inventory exists on shop floor):**
   Provide an owner-signed sheet specifying for each stocked SKU: exact `batchNumber`, `expiryDate`, physical opening quantity in `baseStockUnit` (`kg`, `g`, `L`, `bottle`), `purchaseRate` (per base unit or per pack with basis specified), and optional `supplierId`.
2. **Owner Pricing & Tax Confirmation:**
   - Set `approvedSellingRate` on all **14** unpriced SKUs (any `POST /api/shop/sales` attempt returns `422 SELLING_RATE_NOT_APPROVED` until approved!).
   - Clarify `CPF-12` (`K -MAX`): confirm `mrp` vs `approvedSellingRate` (`10 kg` bag vs `1 kg` rate).
   - Provide `hsnCode` and confirm `gstRate` (`0%`, `5%`, `12%`, `18%`) & `gstInclusive` per SKU.
3. **No Fake Data:** Phase 2A leaves all `15` SKUs at `stockQuantity: 0` with `0` synthetic batches until owner values are entered via approved `POST /api/products/:id/batches`, inward `POST /api/receipts`, or `POST /api/purchase-orders/:id/receive`.
