# KAKATIYA AQUA NEEDS ERP — Standardized API & RBAC Contract (Phase 2A Updated)

## 1. Base URL & Request Standardization

| Portal | Env Variable | Canonical Staging Base URL | Health Check URL | Fallback Policy |
|---|---|---|---|---|
| **Admin Portal (`aquagrow-admin`)** | `VITE_API_BASE_URL` | `https://aquagrow-core-api-staging.onrender.com/api` | `buildHealthUrl(BASE_URL)` -> `/api/health` | **Fail fast** if missing; throws if `VITE_APP_ENV=staging` targets `aquagrow.onrender.com`. |
| **Staff Portal (`aquagrow-staff`)** | `VITE_API_BASE_URL` | `https://aquagrow-core-api-staging.onrender.com/api` | N/A | **Fail fast** if missing; throws if `VITE_APP_ENV=staging` targets `aquagrow.onrender.com`. |

- All frontend API callers append resource paths starting with `/` (e.g., `/sales`, `/invoices`, `/whatsapp/messages`), **never** `/api/...`.
- **Phase 2A Idempotency Convention:** Write endpoints (`POST /shop/sales`, `POST /invoices`, `POST /invoices/:id/payment`, `POST /shop/farmers/:id/payments`, `POST /purchase-orders`, `POST /purchase-orders/:id/receive`, `POST /receipts`, `POST /suppliers/:id/payments`, `POST /harvests/settlements`, `POST /shop/erp-orders`) accept either `req.body.idempotencyKey` or `Idempotency-Key` HTTP header. Duplicate keys return HTTP `200` with `_idempotent: true` (or HTTP `409` on payload mismatch).
- **Phase 2A Monetary Contract:** All financial records store integer paise fields (`*Paise`) alongside synchronized rupee decimal mirrors (`totalAmount`, `unitPrice`, `totalCredit`, etc.) computed strictly via integer arithmetic in [`utils/money.ts`](file:///C:/Users/syamk/Downloads/Github%20repos/aquagrow-core-api/server/utils/money.ts).

---

## 2. Authentication & Admin AI Endpoints

| Method & Path | Rate Limit | Auth / Role Guard | Notes |
|---|---|---|---|
| `POST /api/auth/login` | `authLimiter` | Public (`farmer \| provider \| admin`) | Admin tokens signed with `col: 'admin'`; mobile tokens signed with `col: 'user'`. |
| `POST /api/auth/refresh` | `authLimiter` | Public (`refresh_token`) | Verifies `HS256` refresh token (`iss`, `aud`), checks active status for `admin` and `staff`. |
| `POST /api/auth/logout` | `apiLimiter` | `authenticate` | Clears stored refresh token. |
| `POST /api/auth/login-otp`, `reset-password`, `firebase-login`, `firebase-register` | `authLimiter` | Public | Static `'1234'` / `'998974'` bypasses disabled. |
| `POST /api/staff/login` | `authLimiter` | Public (`staffusers`) | Returns `access_token` signed with `col: 'staff'`. |
| `GET /api/staff/me` | `apiLimiter` | `authenticate` | Returns active `staffusers` profile. |
| `POST /api/admin/ai/chat` | `apiLimiter` | `authenticate`, `requireAnyAdmin` | Server-side Gemini proxy (`{ message, history } -> { text }`). |
| `POST /api/admin/ai/market-insights` | `apiLimiter` | `authenticate`, `requireAnyAdmin` | Server-side Gemini grounded search proxy (`{ query } -> { text, sources }`). |

---

## 3. Mobile AquaShop vs. Shop ERP Orders Isolation

| Domain | Mount Paths | Mongoose Model | MongoDB Collection | Allowed Roles |
|---|---|---|---|---|
| **Mobile AquaShop** (`index.ts`) | `/api/shop/orders`, `/api/shop/orders/:id`, `/api/shop/orders/:id/claim`, `/api/shop/orders/:id/status`, `/api/shop/orders/:id/assign` (+ `/api/v1/shop/...`), plus `GET /api/admin/shop-orders` | `ShopOrder` | `shoporders` | `farmer` (own), `provider` (assigned/unassigned), Admin (`requireAnyAdmin`) |
| **Shop ERP Orders** (`routes/shopOrders.ts`) | `/api/shop/erp-orders`, `/api/shop-orders`, `/api/v1/shop/erp-orders` | `ShopErpOrder` | `shoperporders` | ERP roles only (`requirePermission('orders:view' \| 'orders:manage')`); mobile `farmer`/`provider` denied `403`. Supports atomic FEFO stock deduction on delivery (`deductStock: true`). |

---

## 4. Shop ERP Route & Permission Matrix (Phase 2A)

| Module / Resource | Primary Mount Paths | Endpoints & Middleware / Permissions | Confidential Redaction & Transactional Behavior |
|---|---|---|---|
| **Company / Brand Master** (`company.ts`) | `/api/shop/company`, `/api/v1/shop/company` | `GET /`: `products:view`; `POST /`, `PUT /:id`: `requireAnyAdmin` + (`requireFinancialAccess` on PUT) + `roles:manage` | Strips `bankDetails`, `gstin`, `licenses`, `enforceFarmerCreditApproval` for non-financial roles. |
| **Staff Accounts** (`staff.ts`) | `/api/staff`, `/api/shop/staff` | `POST/GET/PUT/DELETE/reset-password`: `requireAnyAdmin` + `staff:manage` | Password hashes excluded; explicit allowlist updates on `PUT`. |
| **Roles & Permissions** (`roles.ts`, `index.ts`) | `/api/shop/roles`, `/api/shop/permissions` | `GET /`: `requireAnyAdmin`; `GET /permissions`: `requireAnyAdmin`; `POST/PUT`: `requireSuperAdmin` | Invalidates permission cache on mutation; validated permission allowlist. |
| **Products & Batches** (`products.ts`) | `/api/products`, `/api/shop/products` | `GET`, `/:id`, `/:id/batches`, `/inventory/stock`, `/inventory/expiry`: `products:view`; `GET /admin-review`: `requireAnyAdmin` + `products:view`; `POST /` & `POST /:id/batches`: `requireAnyAdmin` + `products:create`; `PUT /:id`: `requireAnyAdmin` + `products:edit`; `PUT /:id/selling-price`: `requireAnyAdmin` + `products:pricing:manage` | `POST /:id/batches` runs atomically inside `withTransaction` (`receiveStockIntoBatch` + `StockMovement IN` + `AuditLog`). `serializeProduct`/`serializeBatch` compute non-mutating `billingEligible`/`adminReviewFlags` and hide all cost fields for staff. `PUT /:id/selling-price` blocks setting rate above MRP. |
| **Stock Receipts** (`receipts.ts`) | `/api/receipts`, `/api/shop/receipts` | `POST /`: `purchases:receive`; `GET /`, `/:id`, `/pending-costing`: `requireAnyAdmin` + `purchases:view`; `PUT /:id/costing`: `requireAnyAdmin` + `requireFinancialAccess` + `purchases:rates:view` | `POST /` atomically creates/updates `Batch`, increments `Product.stockQuantity`, logs `StockMovement IN`. `PUT /:id/costing` allocates landed cost pro-rata in integer paise across receipt batches. |
| **Suppliers & Payments** (`suppliers.ts`) | `/api/suppliers`, `/api/shop/suppliers` | `GET /`, `GET /:id`: `purchases:view`; `POST/PUT`: `requireAnyAdmin` + `purchases:create`; `GET /:id/ledger`, `POST /:id/payments`: `requireAnyAdmin` + `requireFinancialAccess` + `purchases:rates:view`; `DELETE`: `requireSuperAdmin` | `POST /:id/payments` atomically records `SupplierPayment` (`SPAY-*`), updates PO `paidAmountPaise` & `Supplier.outstandingPayablePaise`. Staff blocked (`403`) on ledger/payments and stripped of `gstin`/`bankDetails`/`notes`. |
| **Purchase Orders & GRN** (`purchaseOrders.ts`) | `/api/purchase-orders`, `/api/shop/purchases` | `GET`: `requireAnyAdmin` + `purchases:view`; `POST/PUT/DELETE`: `requireAnyAdmin` + `purchases:create`; `POST /:id/receive`: `requireAnyAdmin` + `purchases:receive`; `GET/POST /:id/expenses`: `requireAnyAdmin` + `requireFinancialAccess` + `purchases:expenses` | `POST /:id/receive` atomically accepts `acceptedQty` into `Batch` + `Product.stockQuantity` + `StockMovement IN` (`damagedQty`/`missingQty` excluded from sellable stock). `serializeGoodsReceipt`/`serializePurchaseOrder` redact costs. |
| **Shop Farmers & Credit** (`shopFarmers.ts`) | `/api/shop/farmers`, `/api/v1/shop/custom-farmers` | `GET`: `farmers:view`; `POST`: `farmers:create`; `PUT/DELETE`: `requireAnyAdmin` + `farmers:edit`; `GET /:id/ledger`: `finance:ledger:view`; `POST /:id/payments`: `farmers:credit:manage`; `POST /:id/credit-approval`: `requireAnyAdmin` + `requireFinancialAccess` + `farmers:credit:manage`; `GET /:id/agreements`: `requireAnyAdmin` + (`farmers:credit:manage \| farmers:edit \| finance:ledger:view`); `POST /:id/agreements`: `requireAnyAdmin` + `farmers:edit` | Strict farmer credit approval enabled by default (`enforceFarmerCreditApproval: true`): Cash/UPI allowed; Credit/Mixed requires Admin approval & limit. Mixed/FIFO recovery updates invoices & `LedgerEntry`. `serializeShopFarmer` strips confidential `agreementDocs[]` & `notes` for all staff roles. |
| **Legacy Farmers Bridge** (`farmers.ts`) | `/api/farmers` | `GET`: `farmers:view`; `POST`: `farmers:create`; `PUT`: `requireAnyAdmin` + `farmers:edit` | Mobile `farmer`/`provider` tokens denied `403`. |
| **Sales & Billing** (`sales.ts`, `invoices.ts`) | `/api/shop/sales`, `/api/sales`, `/api/invoices` | `GET`: `sales:view`; `POST /` & `POST /:id/payment(s)`: `sales:create`; `POST /:id/returns`: `requireAnyAdmin` + `sales:return`; `POST/PUT /:id/cancel`: `requireAnyAdmin` + `sales:cancel` | Consolidated on transactional `billingService`: FEFO batch deduction, mixed Cash/UPI/Bank/Credit splits, farmer credit policy checks, `LedgerEntry`, exact batch return/cancel reversal, `serializeInvoice` redacting COGS/profit margins from staff. |
| **Shop Cultures** (`shopCultures.ts`) | `/api/shop/cultures`, `/api/cultures` | `GET/POST/GET /:id/GET /:id/purchases`: `cultures:manage`; `PUT /:id/close`: `requireAnyAdmin` + `cultures:manage` | Strict `ShopFarmer` link; **supports multiple active cycles**; **`pondId` optional**. |
| **Farmer Ledger** (`ledger.ts`) | `/api/ledger`, `/api/shop/ledger` | `GET /`: `finance:ledger:view` | Reads canonical `LedgerEntry` (with historical invoice/payment fallback merge) using integer paise running balances. |
| **Day Close** (`dayclose.ts`) | `/api/dayclose`, `/api/shop/dayclose` | `POST /`: `dayclose:submit`; `GET`, `PUT /:id/approve`, `PUT /:id/reject`: `requireAnyAdmin` + `dayclose:approve` | `PUT /:id/approve` supports atomic stock variance adjustments (`applyStockAdjustment: true`) with `StockMovement` + `AuditLog`. |
| **Harvest Drafts & Settlements** (`harvests.ts`) | `/api/harvests`, `/api/shop/harvests` | `POST /`: `harvests:submit`; `GET /`, `GET /:id`, `PUT /:id/review`, `GET/POST /settlements`, `GET /settlements/:id`, `PUT /settlements/:id/approve`: `requireAnyAdmin` + `harvests:review` | **`pondId` optional** on drafts & settlements; `HarvestSettlement` computes `grossValuePaise - creditDeductedPaise = netPayableToFarmerPaise` and posts credit offset to `ShopFarmer` + `LedgerEntry` atomically. |
| **Dashboard & Reports** (`dashboard.ts`, `reports.ts`) | `/api/shop/dashboard`, `/api/reports`, `/api/shop/reports` | Dashboard: `requireAnyAdmin` (`/staff-summary`: `requireErpAccess`); Reports: `requireAnyAdmin` (+ `requireFinancialAccess` on `/purchases`, `/expenses`, `/profit`) | All aggregations computed in integer paise; `reports/profit` computes COGS from actual FEFO `costOfGoodsPaise`; staff denied `403` across `/reports/*`. |
| **WhatsApp & Audit** (`whatsapp.ts`, `audit.ts`) | `/api/whatsapp`, `/api/shop/audit-logs` | `POST /whatsapp/invoices/:id`: `sales:create`; remaining `/whatsapp/*`: `requireAnyAdmin` + `whatsapp:manage`; `GET /audit-logs`: `requireAnyAdmin` + `audit:view` | Structured audit trails across all Phase 2A transactional mutations. |

---

## 5. Role Capability Summary

See full 34-permission × 13-role matrix & field redaction table in [`SHOP_ERP_RBAC_MATRIX.md`](file:///c:/Users/syamk/Downloads/aquagrow-admin/SHOP_ERP_RBAC_MATRIX.md).

---

## 6. Frontend Contract Alignment (Deferred to Phase 2B Only)

Frontend applications (`aquagrow-admin`, `aquagrow-staff`) were **not modified in Phase 2A**. Pre-existing Phase 1 UI-to-backend route/payload alignment items remain scheduled for Phase 2B after owner approval (`SalesManagement`/`SalesList` billing/return alignment, `ReportsPage` extended views & CSV, `WholesaleOrders` GRN/expense UI, `SupplierManagement` supplier payment UI, Staff Portal `ShopFarmer` dropdown cutover, and new Company Master / Credit Approval / Harvest Settlement UIs).
