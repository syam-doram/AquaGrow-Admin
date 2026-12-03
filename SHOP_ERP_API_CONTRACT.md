# KAKATIYA AQUA NEEDS ERP — Standardized API & RBAC Contract (Phase 2C Updated)

## 1. Base URL, Request Conventions & Idempotency

| Portal | Env Variable | Canonical Staging Base URL | Health Check URL | Fallback Policy |
|---|---|---|---|---|
| **Admin Portal (`aquagrow-admin`)** | `VITE_API_BASE_URL` | `https://aquagrow-core-api-staging.onrender.com/api` | `buildHealthUrl(BASE_URL)` -> `/api/health` | **Fail fast** if missing; throws if `VITE_APP_ENV=staging` targets `aquagrow.onrender.com`. |
| **Staff Portal (`aquagrow-staff`)** | `VITE_API_BASE_URL` | `https://aquagrow-core-api-staging.onrender.com/api` | N/A | **Fail fast** if missing; throws if `VITE_APP_ENV=staging` targets `aquagrow.onrender.com`. |

- All frontend API callers append resource paths starting with `/` (e.g., `/shop/company`, `/purchase-orders`, `/shop/inventory/batches`).
- **Idempotency:** Write endpoints accept `req.body.idempotencyKey` or `Idempotency-Key` header (`POST /purchase-orders`, `/purchase-orders/:id/receive`, `/purchase-orders/:id/expenses`, `/purchase-orders/:id/expenses/allocate`, `/suppliers/:id/payments`, `/suppliers/consignments/settlements`, `/suppliers/returns`, `/shop/inventory/adjustments`, `/shop/sales`, `/invoices`, etc.). Duplicate keys return HTTP `200` with `_idempotent: true` (or `409` on conflict).
- **Integer Paise Standard:** Financial models synchronize `*Paise` integer values alongside rupee decimal mirrors via [`utils/money.ts`](file:///C:/Users/syamk/Downloads/Github%20repos/aquagrow-core-api/server/utils/money.ts).

---

## 2. Authentication, Mobile AquaShop Isolation & Admin AI

| Domain / Group | Mount Paths | Auth / Role Guard | Isolation / Notes |
|---|---|---|---|
| **Auth & Staff Auth** | `/api/auth/*`, `/api/staff/login`, `/api/staff/me` | Public / `authenticate` | Admin (`col: 'admin'`), Staff (`col: 'staff'`), Mobile (`col: 'user'`). Static OTP bypasses disabled. |
| **Admin AI Proxy** | `POST /api/admin/ai/chat`, `/api/admin/ai/market-insights` | `authenticate`, `requireAnyAdmin` | Server-side Gemini proxy (`apiLimiter`). |
| **Mobile AquaShop** (`index.ts`) | `/api/shop/orders`, `/api/shop/orders/:id`, `claim`, `status`, `assign`, `/api/admin/shop-orders` | `farmer` (own), `provider` (assigned/unassigned), Admin (`requireAnyAdmin`) | Strictly bound to `ShopOrder` (`shoporders`). |
| **Shop ERP Orders** (`routes/shopOrders.ts`) | `/api/shop/erp-orders`, `/api/shop-orders`, `/api/v1/shop/erp-orders` | `requirePermission('orders:view' \| 'orders:manage')` | Strictly bound to `ShopErpOrder` (`shoperporders`); mobile `farmer`/`provider` denied `403`. |

---

## 3. Phase 2B Company, Product, Procurement & Inventory Endpoints

### 3.1 Company, Brands & Deals ([`routes/company.ts`](file:///C:/Users/syamk/Downloads/Github%20repos/aquagrow-core-api/server/routes/company.ts))
Mounted at `/api/shop/company` and `/api/v1/shop/company`.

| Method & Path | Middleware / Permissions | Behavior & Field Redaction |
|---|---|---|
| `GET /deals` | `requirePermission('products:view')` | Lists promotional schemes & consignment deals (`serializeCompanyDeal`: strips `discountPercent`, `discountAmountPaise`, `consignmentCommissionPercent`, `settlementTerms` from non-financial roles). |
| `POST /deals`, `PUT /deals/:dealId` | `requireAnyAdmin`, `requirePermission('purchases:create')` | Creates/updates `CompanyDeal` (`promotional_scheme \| consignment \| volume_rebate \| price_support`) with `AuditLog`. |
| `GET /`, `GET /:id` | `requirePermission('products:view')` | Search (`?q=`), filter (`?recordType=`, `?isActive=`), pagination (`?page=&limit=`, `X-Total-Count`). `serializeCompanyMaster` strips `bankDetails`, `gstin`, `licenses`, `paymentTermsDays`, `supplierIds`, `notes` for staff. |
| `GET /:id/products` | `requirePermission('products:view')` | Lists linked company/brand products (`serializeProducts` cost-stripped for staff). |
| `GET /:id/purchases` | `requireAnyAdmin`, `requireFinancialAccess`, `requirePermission('purchases:rates:view')` | Lists company `PurchaseOrder` history & totals (staff denied `403`). |
| `PUT /:id/suppliers` | `requireAnyAdmin`, `requirePermission('purchases:create')` | Links distributor/wholesaler `supplierIds` cleanly (`AuditLog`). |
| `POST /` | `requireAnyAdmin`, `requirePermission('roles:manage')` | Creates manufacturer / brand / distributor / `shop_entity`. |
| `PUT /:id` | `requireAnyAdmin`, `requireFinancialAccess`, `requirePermission('roles:manage')` | Updates CompanyMaster commercial/tax/license configuration. |
| `DELETE /:id` | `requireAnyAdmin`, `requirePermission('roles:manage')` | Soft-deactivates (`isActive: false`) cleanly. |

### 3.2 Products, Opening Stock & Movements ([`routes/products.ts`](file:///C:/Users/syamk/Downloads/Github%20repos/aquagrow-core-api/server/routes/products.ts))
Mounted at `/api/products`, `/api/shop/products`, `/api/v1/products`, `/api/v1/shop/products`.

| Method & Path | Middleware / Permissions | Behavior & Strict Validation |
|---|---|---|
| `GET /admin-review` | `requireAnyAdmin`, `requirePermission('products:view')` | Non-mutating readiness & billing-block summary (`billingEligibleCount`, `billingBlockedCount`, `reviewRequiredCount`). |
| `GET /inventory/stock`, `GET /inventory/expiry` | `requirePermission('products:view')` | Serialized stock & near-expiry active batches (`serializeProducts` / `serializeBatches`). |
| `GET /` | `requirePermission('products:view')` | Supports `q`, `category`, `subcategory`, `companyId`, `brandId`, `supplierId` (ignored unless financial), `isActive`, `billingEligible`, optional pagination (`paginate=true`, `X-Total-Count`). |
| `GET /:id`, `GET /:id/batches`, `GET /:id/movements`, `GET /:id/dosage-sheet` | `requirePermission('products:view')` | Single product, batch list, `StockMovement` history (`unitCostPaise` stripped for staff), and PDF-ready `PRODUCT_DOSAGE_SHEET` JSON (`usageInstructions`). |
| `POST /`, `PUT /:id` | `requireAnyAdmin`, `products:create` \| `products:edit` | Zero initial `stockQuantity`. Financial users only can set `purchaseRate`, `preferredSupplierId`, `supplierIds`, discounts/landed cost. Zero GST stays `taxClassificationStatus: 'unverified'` (`taxVerified: false`) unless explicitly classified (`exempt \| nil_rated \| zero_rated`) + verified. |
| `POST /:id/batches`, `POST /:id/opening-stock` | `requireAnyAdmin`, `requirePermission('products:create')` | Transactional inward batch entry (`withTransaction` + `receiveStockIntoBatch` + unit normalization + `StockMovement IN` + `AuditLog`). |
| `PUT /:id/selling-price` | `requireAnyAdmin`, `requirePermission('products:pricing:manage')` | Validates positive `mrp`, blocks `approvedSellingRate > mrp` (`SELLING_RATE_EXCEEDS_MRP`), optionally sets verified `hsnCode` / `gstRate` / `taxClassificationStatus` / `taxVerified`. |

### 3.3 Procurement & Expenses ([`routes/purchaseOrders.ts`](file:///C:/Users/syamk/Downloads/Github%20repos/aquagrow-core-api/server/routes/purchaseOrders.ts) & [`routes/receipts.ts`](file:///C:/Users/syamk/Downloads/Github%20repos/aquagrow-core-api/server/routes/receipts.ts))
Mounted at `/api/purchase-orders`, `/api/shop/purchases`, `/api/receipts`, `/api/shop/receipts`.

| Method & Path | Middleware / Permissions | Behavior |
|---|---|---|
| `GET /pending-deliveries`, `GET /`, `GET /:id`, `GET /:id/print` | `requireAnyAdmin`, `requirePermission('purchases:view')` | Lists/prints POs (`serializePurchaseOrder` hides rates/totals/tax/paymentTerms/dealId for non-financial admin tiers; `/print` redacts supplier financials cleanly). |
| `POST /` | `requireAnyAdmin`, `requirePermission('purchases:create')` | Creates PO in **`DRAFT`** (0 stock mutation); computes exact integer-paise discounts, GST, free schemes, `owned \| consignment`. |
| `POST /:id/approve`, `/order`, `/dispatch`, `/close` | `requireAnyAdmin`, `requirePermission('purchases:create')` | Enforces `PO_ALLOWED_TRANSITIONS` state machine (`409 INVALID_PO_TRANSITION`). |
| `PUT /:id`, `DELETE /:id` | `requireAnyAdmin`, `requirePermission('purchases:create')` | Edits allowed pre-receipt; soft-cancels via state transition (post-receipt cancel blocked). |
| `POST /:id/receive` | `requireAnyAdmin`, `requirePermission('purchases:receive')` | Records partial/full GRN (`GR-*`): requires approved state, blocks over-receipt & expired/bad-date inward, accepts only `acceptedQty + freeAcceptedQty` into sellable `Batch` + `Product.stockQuantity`, isolates `damagedQty`/`rejectedQty`, accrues payable only for `owned`. |
| `POST /:id/expenses`, `GET /:id/expenses`, `POST /:id/expenses/allocate` | `requireAnyAdmin`, `requireFinancialAccess`, `requirePermission('purchases:expenses')` | Records transport/truck_rent/fuel/loading/labour expenses & allocates pro-rata (`by_value` or `by_quantity`) into batch `allocatedExpensePaise` & `landedCostPaise`; blocks duplicate allocation (`409 EXPENSES_ALREADY_ALLOCATED`). |
| Direct Receipts (`receipts.ts`) | `GET` (`Admin` + `purchases:view`), `POST /` (`purchases:receive`), `PUT /:id/costing` (`Admin` + `Financial` + `purchases:rates:view`) | Blind staff inward receipt creation + financial pro-rata costing completion. |

### 3.4 Suppliers, Payments, Consignment & Returns ([`routes/suppliers.ts`](file:///C:/Users/syamk/Downloads/Github%20repos/aquagrow-core-api/server/routes/suppliers.ts))
Mounted at `/api/suppliers`, `/api/shop/suppliers`, `/api/v1/suppliers`, `/api/v1/shop/suppliers`.

| Method & Path | Middleware / Permissions | Behavior |
|---|---|---|
| `GET /`, `GET /:id`, `GET /:id/products`, `GET /:id/purchases` | `purchases:view` (`/:id/purchases` also `requireAnyAdmin`) | Search/pagination (`serializeSupplier`, `serializeProducts`, `serializePurchaseOrders`). |
| `GET /:id/ledger` | `requireAnyAdmin`, `requireFinancialAccess`, `requirePermission('purchases:rates:view')` | Chronological date-wise supplier ledger combining owned GRNs/POs, credit notes, consignment settlements, and payments with running balance & `?from`/`?to` filter. Staff denied `403`. |
| `POST /:id/payments` | `requireAnyAdmin`, `requireFinancialAccess`, `requirePermission('purchases:rates:view')` | Records `SPAY-*` via explicit `poAllocations[]`, single `purchaseOrderId`, or `autoAllocateFifo: true`; reduces supplier payable & updates PO payment status. |
| `GET /consignments/summary` | `requireAnyAdmin`, `requirePermission('purchases:view')` | Summarizes consignment batches (`received`, `sold`, `available`, `returned`, `settled`, `unsettledSold`); financial cost columns gated. |
| `POST /consignments/settlements` | `requireAnyAdmin`, `requireFinancialAccess`, `requirePermission('purchases:rates:view')` | Settles `settleQty <= (soldQuantity - settledQuantity)` (`CSET-*`), optionally creates immediate `SPAY-*` or adds supplier payable. |
| `GET /returns`, `POST /returns` | `requireAnyAdmin`, `purchases:view` \| `purchases:create` | Creates draft `SRET-*` (`expired \| damaged \| unsold_returnable \| unsold_consignment`); checks `isReturnable` & eligible pool (`sellable \| damaged`). |
| `POST /returns/:returnId/approve` | `requireAnyAdmin`, `requireFinancialAccess`, `requirePermission('purchases:rates:view')` | Atomically deducts batch (`availableQuantity` or `damagedQuantity`), logs `StockMovement OUT`, applies credit note to supplier/PO payable. |

### 3.5 Inventory Subsystems ([`routes/inventory.ts`](file:///C:/Users/syamk/Downloads/Github%20repos/aquagrow-core-api/server/routes/inventory.ts))
Mounted at `/api/inventory`, `/api/shop/inventory`, `/api/v1/shop/inventory`.

| Method & Path | Middleware / Permissions | Behavior |
|---|---|---|
| `GET /batches` | `requirePermission('products:view')` | Filters by `productId`, `ownershipType`, `status`, `expiringWithinDays`, `supplierId` (financial only). `serializeBatches`. |
| `POST /opening-stock` | `requireAnyAdmin`, `requirePermission('products:create')` | Admin opening-stock entry with pack-to-base `normaliseQuantity` conversion & `AuditLog`. |
| `POST /adjustments` | `requireAnyAdmin`, `requireAnyPermission('products:edit', 'dayclose:approve')` | Audited, non-negative transactional batch & product stock adjustment (`manual_adjustment \| expiry_writeoff \| damage_writeoff \| audit_correction`). |
| `GET /movements` | `requirePermission('products:view')` | Paginated `StockMovement` ledger (`X-Total-Count`); strips `unitCostPaise` for non-financial staff. |
| `GET /alerts`, `GET /daily-report`, `GET /by-company` | `requirePermission('products:view')` | Low-stock / near-expiry / expired-with-stock alerts, daily movement snapshot, and owned/consignment company breakdown (valuation fields stripped for staff). |
| `GET /valuation` | `requireAnyAdmin`, `requireFinancialAccess`, `requirePermission('finance:profit:view')` | Financial-only owned vs consignment batch valuation at cost and retail. Staff denied `403`. |
| `GET /reconcile` | `requireAnyAdmin`, `requirePermission('dayclose:approve')` | Non-mutating comparison of `Product.stockQuantity` vs `Batch` sums vs `StockMovement` net totals. |

---

## 4. Phase 2C Farmers, Culture Cycles, Billing, Harvest, DayClose, Reports & Messaging APIs

### 4.1 Shop Farmers & Confidential Credit Control ([`routes/shopFarmers.ts`](file:///C:/Users/syamk/Downloads/Github%20repos/aquagrow-core-api/server/routes/shopFarmers.ts))
Mounted at `/api/shop/farmers` and `/api/v1/shop/farmers`.

| Method & Path | Middleware / Permissions | Behavior & Field Redaction |
|---|---|---|
| `GET /`, `GET /:id` | `requirePermission('farmers:view')` | Search (`q` across `name`, `phoneNumber`, `normalizedPhone`, `alternatePhone`, `farmerCode`, `village`), filters (`creditStatus`, `village`, `hasOutstanding`), pagination (`X-Total-Count`). `serializeShopFarmer` strips `chequeReferences` unless `FINANCIAL_AUTHORIZED_ROLES`, and strips `agreementDocs`/`notes` for non-admin staff. |
| `POST /`, `PUT /:id`, `DELETE /:id` | `farmers:create` / `farmers:edit` (`DELETE` also `requireAnyAdmin`) | Auto-generates `FRM-YYYY-XXXX`; tracks `alternatePhone` & `creditDueDays` (default `30`); soft-deactivates via `isActive: false`. |
| `POST /:id/credit-approval` | `requireAnyAdmin`, `requireFinancialAccess`, `requirePermission('farmers:credit:manage')` | Sets `approvedLimitPaise` & `creditStatus` (`pending \| approved \| rejected \| suspended \| blocked`) with `AuditLog`. |
| `GET / POST /:id/cheques` | `requireAnyAdmin`, `requireFinancialAccess`, `requirePermission('farmers:credit:manage')` | Records/lists optional cheque security refs (`CHQ-*`, `bankName`, `accountLast4`, `amountPaise`, `status`). Staff & non-financial admins denied `403`. |
| `POST /:id/credit-suspend`, `POST /:id/credit-reactivate` | `requireAnyAdmin`, `requireFinancialAccess`, `requirePermission('farmers:credit:manage')` | Suspends or reactivates credit facility with mandatory `AuditLog`; suspended farmers can still pay cash bills. |
| `POST /:id/opening-balance`, `POST /:id/adjustments` | `requireAnyAdmin`, `requireFinancialAccess`, `requirePermission('farmers:credit:manage')` | Idempotent `OpeningBalance` (`DEBIT`/`CREDIT`) and manual `Adjustment` with mandatory `reason`. |
| `GET / POST /:id/agreements` | `requireAnyAdmin`, `farmers:credit:manage \| farmers:edit` | Manages verified KYC/credit agreements (staff denied `403`). |
| `GET /:id/purchases`, `/:id/ledger`, `/:id/outstanding`, `/:id/statement` | `farmers:view` / `finance:ledger:view` | Purchase history (COGS stripped), running paise ledger, **Medicine vs Feed** spend breakdown, utilization %, overdue summary, and `FARMER_CREDIT_STATEMENT` JSON. |
| `GET /:id/audit-history` | `requireAnyAdmin`, `farmers:credit:manage \| audit:view` | Returns chronological `AuditLog` entries for the farmer. |

### 4.2 Culture Cycles ([`routes/shopCultures.ts`](file:///C:/Users/syamk/Downloads/Github%20repos/aquagrow-core-api/server/routes/shopCultures.ts))
Mounted at `/api/shop/cultures`, `/api/cultures`, `/api/v1/shop/cultures`. Supports multiple active cycles per `ShopFarmer`; `pondId` optional.

| Method & Path | Middleware / Permissions | Behavior |
|---|---|---|
| `GET /`, `GET /:id`, `POST /` | `requirePermission('cultures:manage')` | Lists (paginated), inspects, or starts cycle (`CULT-YYYY-XXXX`, optional `expectedHarvestDate`). |
| `PUT /:id`, `PUT /:id/complete`, `PUT /:id/close`, `PUT /:id/cancel` | `requireAnyAdmin`, `requirePermission('cultures:manage')` | Updates metadata, marks cycle `completed` (preserving `close` alias), or `cancelled` (mandatory `reason`). **Unpaid debt stays intact.** |
| `GET /:id/summary`, `GET /:id/purchases` | `requirePermission('cultures:manage')` | Combines culture invoices, repayments, returns credit, harvest settlements, and remaining cycle credit (`serializeInvoices` strips COGS). |

### 4.3 Sales, Walk-In Cash Billing, Returns & Print ([`routes/sales.ts`](file:///C:/Users/syamk/Downloads/Github%20repos/aquagrow-core-api/server/routes/sales.ts), [`routes/invoices.ts`](file:///C:/Users/syamk/Downloads/Github%20repos/aquagrow-core-api/server/routes/invoices.ts))
Mounted at `/api/shop/sales`, `/api/sales`, `/api/invoices`, `/api/shop/invoices` (+ `/api/v1/shop/*`).

| Method & Path | Middleware / Permissions | Behavior |
|---|---|---|
| `POST /` | `requirePermission('sales:create')` | Supports `customerType: 'shop_farmer' \| 'walk_in'`. Walk-in rejects credit (`422 WALKIN_CREDIT_NOT_ALLOWED`). Uses atomic `ShopFarmer.findOneAndUpdate` lock against concurrent limit breach (`409 CONCURRENT_CREDIT_LIMIT_EXCEEDED`), rejects closed/cancelled cycles, snapshots HSN & `usageInstructions`. |
| `GET /`, `GET /:id`, `GET /:id/print` | `requirePermission('sales:view')` | Filtered/paginated bills (`customerType`, `paymentMode`, `from`, `to`) and PDF-ready `TAX_INVOICE` JSON (`hsnTaxSummary` CGST/SGST split & `dosageSummary`; COGS stripped for staff). |
| `POST /:id/acknowledge`, `POST /:id/payments` | `requirePermission('sales:create')` | Captures `customerAcknowledgement` and invoice payments / mixed splits (`Cash`, `UPI`, `Bank`). |
| `GET /returns`, `GET /returns/:returnId/credit-note`, `POST /:id/returns`, `POST /:id/cancel` | `sales:view` / `requireAnyAdmin` + `sales:return \| sales:cancel` | Enforces `isReturnable`, generates `CN-*` + GST adjustments, restores only `resalable` to sellable stock (`damaged`/`expired` isolated), and credits farmer balance. |

### 4.4 Ledger, Harvest Settlements, DayClose, Reports & Messaging Preparation

| Domain & Route | Key Endpoints & Guards | Behavior |
|---|---|---|
| **Ledger** ([`routes/ledger.ts`](file:///C:/Users/syamk/Downloads/Github%20repos/aquagrow-core-api/server/routes/ledger.ts)) | `GET /` (`finance:ledger:view`), `GET /statement`, `GET /overdue` | Unified chronological ledger statement (`Medicine` vs `Feed`, opening balance), printable `FARMER_CREDIT_STATEMENT`, and overdue aging report (`creditDueDays`). |
| **Harvests** ([`routes/harvests.ts`](file:///C:/Users/syamk/Downloads/Github%20repos/aquagrow-core-api/server/routes/harvests.ts)) | `POST /` (`harvests:submit`), `GET /settlements*`, `POST /settlements`, `PUT /settlements/:id/approve` (`requireAnyAdmin`, `harvests:review`) | Enforces `shopAuthorizedToHandleProceeds`, deducts commission/expenses, prevents double-counting, atomic credit deduction lock, partial never closes cycle, printable `HARVEST_SETTLEMENT_STATEMENT` (`GET /settlements/:id/statement`). |
| **DayClose** ([`routes/dayclose.ts`](file:///C:/Users/syamk/Downloads/Github%20repos/aquagrow-core-api/server/routes/dayclose.ts)) | `GET /preview`, `POST /` (`dayclose:submit`); `GET /pending`, `PUT /:id/approve`, `PUT /:id/reject`, `POST /:id/reopen` (`requireAnyAdmin`, `dayclose:approve`) | Reconciles opening cash + cash sales + cash recoveries - cash refunds - cash expenses -> `expectedCashBalancePaise` vs `actualCashBalancePaise` & variance; Admin reopen requires `reason` + `AuditLog`. |
| **Reports** ([`routes/reports.ts`](file:///C:/Users/syamk/Downloads/Github%20repos/aquagrow-core-api/server/routes/reports.ts)) | `finance:reports:view`: `/sales-periods`, `/farmer-credit`, `/culture-outstanding`, `/product-sales`, `/payment-mix`, `/credit-recoveries`, `/returns`, `/harvest-settlements`, `/staff-performance`; `requireAnyAdmin + requireFinancialAccess + finance:profit:view`: `/profit`, `/profit-by-product` | Filterable, paginated (`X-Total-Count`, `exportReady: true`), integer-paise analytical reports; profit & cost-of-goods routes strictly gated (`403` for non-financial roles). |
| **Messaging** ([`routes/whatsapp.ts`](file:///C:/Users/syamk/Downloads/Github%20repos/aquagrow-core-api/server/routes/whatsapp.ts)) | `POST /prepare/invoice/:id`, `/prepare/thank-you` (`sales:create`); `/prepare/credit-reminder` (`requireAnyAdmin`, `whatsapp:manage`) | Returns deterministic `PREPARED_NO_SEND` WhatsApp/SMS message contracts (`smsText`, `whatsappText`) without calling external messaging providers or mutating staging alerts. |
- **Next Phase UI Alignment (Frontend Not Touched in Phase 2C):** `aquagrow-admin` & `aquagrow-staff` UI work (Company/Procurement UI, Walk-In & Farmer Billing UI, Credit Ledger/Statement/Overdue UI, Harvest Settlement & Printable PDF UI, DayClose Cash Reconciliation UI, Analytics Reports UI, and Staff Portal alignment) begins only after explicit owner approval of Phase 2C & [`migrate-phase2c-indexes.mjs`](file:///C:/Users/syamk/Downloads/Github%20repos/aquagrow-core-api/server/scripts/migrate-phase2c-indexes.mjs).
