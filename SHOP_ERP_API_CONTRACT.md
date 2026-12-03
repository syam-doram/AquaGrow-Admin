# KAKATIYA AQUA NEEDS ERP — Standardized API & RBAC Contract (Phase 1)

## 1. Base URL & Request Standardization

| Portal | Env Variable | Canonical Staging Base URL | Health Check URL | Fallback Policy |
|---|---|---|---|---|
| **Admin Portal (`aquagrow-admin`)** | `VITE_API_BASE_URL` | `https://aquagrow-core-api-staging.onrender.com/api` | `buildHealthUrl(BASE_URL)` -> `/api/health` | **Fail fast** if missing; throws if `VITE_APP_ENV=staging` targets `aquagrow.onrender.com`. |
| **Staff Portal (`aquagrow-staff`)** | `VITE_API_BASE_URL` | `https://aquagrow-core-api-staging.onrender.com/api` | N/A | **Fail fast** if missing; throws if `VITE_APP_ENV=staging` targets `aquagrow.onrender.com`. |

- All frontend API callers append resource paths starting with `/` (e.g., `/sales/invoices`, `/whatsapp/messages`), **never** `/api/...`. Both centralized clients ([`aquagrow-admin/src/services/aquagrowApi.ts`](file:///c:/Users/syamk/Downloads/aquagrow-admin/src/services/aquagrowApi.ts), [`aquagrow-staff/src/services/api.ts`](file:///c:/Users/syamk/Downloads/aquagrow-staff/src/services/api.ts)) strip any accidental duplicate `/api/` prefix as defense-in-depth.

---

## 2. Authentication & Admin AI Endpoints

| Method & Path | Rate Limit | Auth / Role Guard | Notes |
|---|---|---|---|
| `POST /api/auth/login` | `authLimiter` | Public (`farmer \| provider \| admin`) | Admin tokens signed with `col: 'admin'`; mobile tokens signed with `col: 'user'`. |
| `POST /api/auth/refresh` | `authLimiter` | Public (`refresh_token`) | Verifies `HS256` refresh token (`iss`, `aud`), checks active status for `admin` and `staff`. |
| `POST /api/auth/logout` | `apiLimiter` | `authenticate` | Clears stored refresh token. |
| `POST /api/auth/login-otp`, `reset-password`, `firebase-login`, `firebase-register` | `authLimiter` | Public | Static `'1234'` / `'998974'` bypasses removed; test bypass only active in isolated `NODE_ENV=test` with `ENABLE_TEST_AUTH_BYPASS=true`. |
| `POST /api/staff/login` | `authLimiter` | Public (`staffusers`) | Returns `access_token` signed with `col: 'staff'`. |
| `GET /api/staff/me` | `apiLimiter` | `authenticate` | Returns active `staffusers` profile. |
| `POST /api/admin/ai/chat` | `apiLimiter` | `authenticate`, `requireAnyAdmin` | Server-side Gemini proxy (`{ message, history } -> { text }`). |
| `POST /api/admin/ai/market-insights` | `apiLimiter` | `authenticate`, `requireAnyAdmin` | Server-side Gemini grounded search proxy (`{ query } -> { text, sources }`). |

---

## 3. Mobile AquaShop vs. Shop ERP Orders Isolation

| Domain | Mount Paths | Mongoose Model | MongoDB Collection | Allowed Roles |
|---|---|---|---|---|
| **Mobile AquaShop** (`index.ts`) | `/api/shop/orders`, `/api/shop/orders/:id`, `/api/shop/orders/:id/claim`, `/api/shop/orders/:id/status`, `/api/shop/orders/:id/assign` (+ `/api/v1/shop/...`), plus `GET /api/admin/shop-orders` | `ShopOrder` | `shoporders` | `farmer` (own), `provider` (assigned/unassigned), Admin (`requireAnyAdmin`) |
| **Shop ERP Orders** (`routes/shopOrders.ts`) | `/api/shop/erp-orders`, `/api/shop-orders`, `/api/v1/shop/erp-orders` | `ShopErpOrder` | `shoperporders` | ERP roles only (`requirePermission('orders:view' \| 'orders:manage')`); mobile `farmer`/`provider` denied `403` |

---

## 4. Shop ERP Route & Permission Matrix

| Module / Resource | Primary Mount Paths | Endpoints & Middleware / Permissions | Confidential Field Redaction |
|---|---|---|---|
| **Staff Accounts** (`staff.ts`) | `/api/staff`, `/api/shop/staff` | `POST/GET/PUT/DELETE/reset-password`: `requireAnyAdmin` + `staff:manage` | Password hashes excluded; explicit allowlist updates on `PUT`. |
| **Roles & Permissions** (`roles.ts`, `index.ts`) | `/api/shop/roles`, `/api/shop/permissions` | `GET /`: `requireAnyAdmin`; `GET /permissions`: `requireAnyAdmin`; `POST/PUT`: `requireSuperAdmin` | Invalidates permission cache on mutation; validated permission allowlist. |
| **Products & Batches** (`products.ts`) | `/api/products`, `/api/shop/products` | `GET`: `products:view`; `POST /` & `POST /:id/batches`: `requireAnyAdmin` + `products:create`; `PUT /:id`: `requireAnyAdmin` + `products:edit`; `PUT /:id/selling-price`: `requireAnyAdmin` + `products:pricing:manage` | `serializeProduct`/`serializeBatch` hide `purchaseRate`, `landedCostPerUnit`, `totalPurchaseCost`, `unitCost`, `gst`, `supplierId` for non-financial staff. |
| **Stock Receipts** (`receipts.ts`) | `/api/receipts`, `/api/shop/receipts` | `POST /`: `purchases:receive`; `GET /`, `/:id`, `/pending-costing`: `requireAnyAdmin` + `purchases:view`; `PUT /:id/costing`: `requireAnyAdmin` + `requireFinancialAccess` + `purchases:rates:view` | `serializeReceipt` strips `purchaseCostDetails` & `attachmentUrl` for non-financial roles. |
| **Suppliers** (`suppliers.ts`) | `/api/suppliers`, `/api/shop/suppliers` | `GET /`, `GET /:id`: `purchases:view`; `POST/PUT`: `requireAnyAdmin` + `purchases:create`; `GET /:id/ledger`: `requireAnyAdmin` + `requireFinancialAccess` + `purchases:rates:view`; `DELETE`: `requireSuperAdmin` | `serializeSupplier` hides `gstin`, `email`, `notes` for non-financial roles. |
| **Purchase Orders** (`purchaseOrders.ts`) | `/api/purchase-orders`, `/api/shop/purchases` | `GET`: `requireAnyAdmin` + `purchases:view`; `POST/PUT/DELETE`: `requireAnyAdmin` + `purchases:create`; `POST /:id/receive`: `requireAnyAdmin` + `purchases:receive`; `GET/POST /:id/expenses`: `requireAnyAdmin` + `requireFinancialAccess` + `purchases:expenses` | `serializePurchaseOrder` hides rates, discounts, GST, and total amounts for non-financial roles. |
| **Shop Farmers** (`shopFarmers.ts`) | `/api/shop/farmers`, `/api/v1/shop/custom-farmers` | `GET`: `farmers:view`; `POST`: `farmers:create`; `PUT/DELETE`: `requireAnyAdmin` + `farmers:edit`; `GET /:id/ledger`: `finance:ledger:view`; `POST /:id/payments`: `farmers:credit:manage` | `serializeShopFarmer` hides `notes`, `email` (and `totalCredit` unless credit/ledger permission held) for non-financial staff. |
| **Legacy Farmers Bridge** (`farmers.ts`) | `/api/farmers` | `GET`: `farmers:view`; `POST`: `farmers:create`; `PUT`: `requireAnyAdmin` + `farmers:edit` | Mobile `farmer`/`provider` tokens denied `403`. |
| **Sales & Billing** (`sales.ts`, `invoices.ts`) | `/api/shop/sales`, `/api/sales`, `/api/invoices` | `GET`: `sales:view`; `POST`: `sales:create` (+ `sales:discount:override` check); `POST /:id/payment` (`invoices.ts`): `sales:create`; `POST /:id/returns`: `requireAnyAdmin` + `sales:return`; `POST/PUT cancel`: `requireAnyAdmin` + `sales:cancel` | Non-financial staff never receive cost/margin data. |
| **Shop Cultures** (`shopCultures.ts`) | `/api/shop/cultures`, `/api/cultures` | `GET/POST/GET /:id/GET /:id/purchases`: `cultures:manage`; `PUT /:id/close`: `requireAnyAdmin` + `cultures:manage` | Strict `ShopFarmer` reference on `POST`. |
| **Farmer Ledger** (`ledger.ts`) | `/api/ledger`, `/api/shop/ledger` | `GET /`: `finance:ledger:view` | Blocked for `stock_staff` and external mobile roles (`403`). |
| **Shop ERP Orders** (`shopOrders.ts`) | `/api/shop/erp-orders`, `/api/shop-orders` | `GET`: `orders:view`; `POST /`, `POST /:id/deliveries`, `POST /:id/payments`: `orders:manage`; `PUT /:id/status`: `requireAnyAdmin` + `orders:manage` | Isolated on `ShopErpOrder` / `shoperporders`. |
| **Day Close & Harvests** (`dayclose.ts`, `harvests.ts`) | `/api/dayclose`, `/api/harvests` | `POST`: `dayclose:submit` / `harvests:submit`; `GET`, approve/reject/review: `requireAnyAdmin` + `dayclose:approve` / `harvests:review` | Enforces owner/admin approval segregation. |
| **Dashboard** (`dashboard.ts`) | `/api/shop/dashboard`, `/api/dashboard` | `GET /`, `GET /summary`: `requireAnyAdmin` (hides `today.expenses` if non-financial); `GET /staff-summary`: `requireErpAccess` | `staff-summary` exposes safe floor KPIs (bill count, low stock, pending orders) without margins/expenses. |
| **Reports** (`reports.ts`) | `/api/shop/reports`, `/api/reports` | Router-level `requireAnyAdmin`; `/sales`, `/stock`, `/credit`: `finance:reports:view`; `/purchases`: `requireFinancialAccess` + `purchases:rates:view`; `/expenses`: `requireFinancialAccess` + `purchases:expenses`; `/profit`: `requireFinancialAccess` + `finance:profit:view` | Any non-admin token denied `403` across `/api/reports/*`. |
| **WhatsApp & Audit** (`whatsapp.ts`, `audit.ts`) | `/api/whatsapp`, `/api/shop/audit-logs` | `POST /whatsapp/invoices/:id`: `sales:create`; remaining `/whatsapp/*`: `requireAnyAdmin` + `whatsapp:manage`; `GET /audit-logs`: `requireAnyAdmin` + `audit:view` | Validated explicit fields on settings/templates CRUD. |

---

## 5. Role Capability Matrix (Baseline `DEFAULT_ROLE_PERMISSIONS`)

| Logical Group | Role Key | Financial Access? | Admin Endpoints? | Core Permissions |
|---|---|---|---|---|
| **SHOP_ADMIN / OWNER** | `owner`, `super_admin`, `admin` | Yes | Yes | All 34 permissions (`products:*`, `sales:*`, `purchases:*`, `farmers:*`, `cultures:manage`, `orders:*`, `dayclose:*`, `harvests:*`, `finance:*`, `staff:manage`, `roles:manage`, `audit:view`, `whatsapp:manage`) |
| **Shop Admin** | `shop_admin` | No | Yes | All permissions except `roles:manage` (`purchase` financial endpoints still require `FINANCIAL_AUTHORIZED_ROLES`) |
| **Finance Admin** | `finance_admin` | Yes | Yes | Reports, ledger, profit, supplier rates, purchase costing/expenses, sales returns/cancel, pricing/dayclose/harvest approvals |
| **Domain Admins** | `sales_admin`, `inventory_admin`, `operations_admin`, `support_admin`, `hr_admin`, `technical_admin` | No | Yes | Scoped to sales/cultures/whatsapp, inventory/POs, ops, support, staff (`hr_admin`), or audit (`technical_admin`) |
| **SHOP_STAFF** | `shop_manager` | **No** | **No (`403`)** | Products create/edit, sales/returns, purchases view/receive, farmers/credit/cultures, orders, dayclose submit, harvests submit, ledger view |
| **SHOP_STAFF** | `billing_staff` | **No** | **No (`403`)** | `products:view`, `sales:view`, `sales:create`, `farmers:view`, `farmers:create`, `farmers:credit:manage`, `cultures:manage`, `orders:view`, `dayclose:submit`, `finance:ledger:view` |
| **SHOP_STAFF** | `stock_staff` | **No** | **No (`403`)** | `products:view`, `purchases:view`, `purchases:receive`, `dayclose:submit`, `orders:view` |
| **Mobile External** | `farmer`, `provider` | **No (`403`)** | **No (`403`)** | **Zero** Shop ERP permissions; blocked on all ERP & Admin routes (`403`). Allowed only on mobile/IoT & `/api/shop/orders` routes. |

---

## 6. Documented Frontend-to-Backend Contract Gaps (Deferred to Phase 2)

Phase 1 removed `/api/api/` double-prefixes and separated `/api/shop/erp-orders` from `/api/shop/orders`. The following pre-existing path/payload mismatches between Admin/Staff UI pages and backend routers remain documented for Phase 2 business-module alignment:

1. **Billing Endpoints (`/sales/invoices` vs `/sales` & `/invoices`):** Admin (`SalesManagement.tsx`, `CultureManagement.tsx`) and Staff (`SalesList.tsx`, `Dashboard.tsx`, `CreditCollection.tsx`) call `/sales/invoices*`, whereas backend implements `/invoices*` (`invoices.ts`) and `/sales*` (`sales.ts`) with rupee `Invoice` schema (`totalAmount`, not `grandTotal`/`invoiceNumber`).
2. **Reports Subroutes (`ReportsPage.tsx`):** Frontend requests `/reports/stock-valuation`, `/reports/batch-stock`, `/reports/expiry`, `/reports/farmer-credit`, `/reports/gst`, `/reports/purchase-expenses` and CSV exports, whereas backend `reports.ts` currently serves JSON at `/reports/sales`, `/reports/purchases`, `/reports/stock`, `/reports/expenses`, `/reports/credit`, `/reports/profit`.
3. **Shop Cultures Detail Routes (`CultureManagement.tsx` & `CultureCycle.tsx`):** Call `/cultures/:id/sales`, `/cultures/:id/payments`, `/sales/invoices/:id/assign-culture`, whereas `shopCultures.ts` implements `/shop/cultures/:id/purchases`.
4. **Farmer Orders Subroutes (`FarmerOrders.tsx`):** Calls `PUT /shop/erp-orders/:id`, `POST /shop/erp-orders/:id/deliver`, `POST /shop/erp-orders/:id/payment`, whereas `shopOrders.ts` implements `PUT /:id/status`, `POST /:id/deliveries`, `POST /:id/payments`.
5. **Farmers Identity Dropdowns in Staff Portal:** `FarmerRegister.tsx`, `HarvestDraft.tsx`, `InvoiceCreate.tsx`, `Statement.tsx`, and `CreditCollection.tsx` still call `/farmers` (mobile `User` collection) instead of `/shop/farmers` (`ShopFarmer`) and `/farmers/:id/collect-credit` instead of `/shop/farmers/:id/payments` — targeted for Phase 2 farmer/ledger unification.
