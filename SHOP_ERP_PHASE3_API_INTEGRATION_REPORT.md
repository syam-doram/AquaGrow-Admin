# KAKATIYA AQUA NEEDS SHOP ERP — Phase 3 API Integration Report

**Client Implementation:** [`src/erp/services/shopErpApi.ts`](file:///c:/Users/syamk/Downloads/aquagrow-admin/src/erp/services/shopErpApi.ts), [`src/services/aquagrowApi.ts`](file:///c:/Users/syamk/Downloads/aquagrow-admin/src/services/aquagrowApi.ts), [`src/services/apiConfig.ts`](file:///c:/Users/syamk/Downloads/aquagrow-admin/src/services/apiConfig.ts)  
**Target Local Verification Backend:** `aquagrow-core-api` (`feat/shop-erp-phase2c`) running on `http://localhost:3005/api` -> `aquagrow_staging` DB.

---

## 1. API Layer Compliance Rules Enforced
- **Zero Duplicate `/api/api/` Prefixes:** Every `apiFetch()` / `erpMutate()` call uses root-relative resource paths (e.g. `/shop/company`, `/products/admin-review`), relying solely on `buildApiUrl()` in `apiConfig.ts` (asserted in both `tests/apiConfig.test.ts` and `tests/phase3_erp_ui.test.ts`).
- **Zero Production Fallback URLs & Client Secrets:** `resolveApiBaseUrl()` requires `VITE_API_BASE_URL` and blocks staging builds pointing to `aquagrow.onrender.com`.
- **Idempotency Keys:** `erpMutate()` injects `Idempotency-Key` headers and body `idempotencyKey` on mutations (`createCompany`, `createSupplier`, `createPurchaseOrder`, `receivePurchaseOrder`, `createSale`, `createHarvestSettlement`, `createSaleReturn`, `submitDayClose`, etc.).
- **Dual Paise + Rupee Display:** Client formatting prefers authoritative integer-paise fields (`*Paise`) with safe rupee fallback (`resolveAmountRupees`).
- **Error Mapping:** `formatErpError()` explicitly translates HTTP `401` (re-auth), `403` (RBAC/financial denial), `409` (duplicate/concurrency lock), and `422` (business policy blockers like `SELLING_RATE_EXCEEDS_MRP` or `PROCEEDS_HANDLING_NOT_AUTHORIZED`).

---

## 2. Live Staging Endpoint Mapping & Verification Matrix

Tested live on `2026-12-03` against local Phase 2C server connected to `aquagrow_staging`:

| Module / Page | Primary API Endpoints Consumed | Verified Live Status |
|---|---|---|
| **Auth** | `POST /auth/login`, `GET /admin/me` | HTTP `200` (real `owner` & `inventory_admin` login verified, temp fixtures removed) |
| **Dashboard** | `GET /shop/dashboard/summary`, `/products/admin-review`, `/shop/inventory/alerts`, `/shop/inventory/valuation`, `/shop/reports/profit` | HTTP `200` (Owner); `/valuation` & `/profit` return `403` and `today.expenses` stripped for `inventory_admin` |
| **Companies & Deals** | `GET/POST/PUT/DELETE /shop/company`, `/shop/company/:id/products`, `/purchases`, `/suppliers`, `GET/POST/PUT /shop/company/deals` | HTTP `200` (`paginate=true` supported) |
| **Suppliers** | `GET/POST/PUT /suppliers`, `/suppliers/:id/products`, `/purchases`, `/ledger`, `POST /suppliers/:id/payments` | HTTP `200` (`ledger` & `payments` gated behind `isFinancialRole`) |
| **Products & `CPF-12`** | `GET/POST/PUT /products`, `GET /products/admin-review`, `/products/:id/batches`, `/movements`, `/dosage-sheet`, `PUT /products/:id/selling-price` | HTTP `200` (`totalProducts: 15`, `CPF-12` flagged: `SELLING_RATE_EXCEEDS_MRP`, `UNVERIFIED_TAX_CLASSIFICATION`, `MISSING_HSN_CODE`, `MISSING_PURCHASE_RATE`, `NO_OPENING_STOCK_BATCHES`) |
| **Purchases & Costing** | `GET/POST/PUT/DELETE /purchase-orders`, `/:id/approve|order|dispatch|receive|close`, `/:id/print`, `/:id/expenses*`, `/receipts/pending-costing`, `/receipts/:id/costing` | HTTP `200` |
| **Inventory** | `GET /shop/inventory/batches`, `/movements`, `/alerts`, `/daily-report`, `/by-company`, `/valuation`, `/reconcile`, `POST /opening-stock`, `/adjustments` | HTTP `200` (`/valuation` HTTP `403` for `inventory_admin`) |
| **Farmers & Cultures** | `GET/POST/PUT /shop/farmers`, `/credit-approval`, `/credit-suspend`, `/credit-reactivate`, `/cheques`, `/agreements`, `/ledger`, `/statement`, `/opening-balance`, `/adjustments`, `/payments`, `GET/POST/PUT /shop/cultures`, `/:id/complete`, `/:id/cancel`, `/:id/summary` | HTTP `200` |
| **Sales & Ledger** | `GET/POST /shop/sales`, `/:id`, `/:id/print`, `/:id/acknowledge`, `/:id/payments`, `/:id/cancel`, `GET /shop/ledger/overdue` | HTTP `200` |
| **Returns & Consignment** | `GET /shop/sales/returns`, `/:id/credit-note`, `POST /shop/sales/:id/returns`, `GET/POST /suppliers/returns`, `/:id/approve`, `GET /suppliers/consignments/summary`, `POST /suppliers/consignments/settlements` | HTTP `200` |
| **Harvests** | `GET/POST /harvests`, `PUT /:id/review`, `GET/POST /harvests/settlements`, `/:id/statement`, `PUT /harvests/settlements/:id/approve` | HTTP `200` |
| **Day Close** | `GET /shop/dayclose/preview`, `GET/POST /shop/dayclose`, `PUT /:id/approve`, `PUT /:id/reject`, `POST /:id/reopen` | HTTP `200` (Verified `applyStockAdjustment` parameter aligned to `dayclose.ts`) |
| **Staff, Roles & Audit** | `GET/POST/PUT/DELETE /staff`, `POST /staff/:id/reset-password`, `GET/PUT /shop/roles`, `GET /shop/audit-logs`, `GET /shop/reports/expenses` | HTTP `200` (`13` seeded roles confirmed) |
| **Analytics Reports** | `GET /shop/reports/{sales-periods, product-sales, payment-mix, farmer-credit, culture-outstanding, credit-recoveries, stock, returns, harvest-settlements, staff-performance, purchases, profit, profit-by-product, expenses}` | HTTP `200` for Owner (`profit*`, `purchases`, `expenses` return `403` for `inventory_admin`) |
| **Safe WhatsApp Prep** | `POST /shop/whatsapp/prepare/{invoice/:id, thank-you, credit-reminder}` | Wired as `PREPARED_NO_SEND` preview-only (zero live sends) |

---

## 3. Unimplemented Backend Contracts (Explicitly Excluded From Calls)
- `GET / POST /api/shop/expenses` (general non-PO shop expenses ledger)
- `GET / POST /api/shop/payroll` (shop staff salary slips & advances)
- `GET / POST /api/shop/attendance` (shop staff check-in/out shifts)

Automated contract tests verify `src/erp/` contains **zero** HTTP calls to those paths until implemented in `aquagrow-core-api`.
