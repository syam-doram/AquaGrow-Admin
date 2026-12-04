# KAKATIYA AQUA NEEDS ERP — Standardized API & RBAC Contract (Phase 3B Updated)

## 1. Base URL, Request Conventions, Caching & Idempotency

| Portal | Env Variable | Canonical Staging Base URL | Health Check URL | Fallback Policy |
|---|---|---|---|---|
| **Admin Portal (`aquagrow-admin`)** | `VITE_API_BASE_URL` | `https://aquagrow-core-api-staging.onrender.com/api` *(overridden to `http://localhost:3005/api` during local staging verification)* | `buildHealthUrl(BASE_URL)` -> `/api/health` | **Fail fast** if missing; throws if `VITE_APP_ENV=staging` targets `aquagrow.onrender.com`. |
| **Staff Portal (`aquagrow-staff`)** | `VITE_API_BASE_URL` | `https://aquagrow-core-api-staging.onrender.com/api` | N/A | **Deferred to Phase 4** (not modified in Phase 3B). |

- All frontend API callers append resource paths starting with `/` (e.g., `/shop/sales/calendar`, `/shop/expenses`, `/shop/attendance`, `/shop/payroll`).
- **In-Flight Request Dedupe & Short TTL GET Cache (`shopErpApi.ts`):** `erpGet()` deduplicates identical concurrent GET requests and caches reads briefly (`DEFAULT_GET_CACHE_TTL_MS = 4000` / 4s; `REFERENCE_GET_CACHE_TTL_MS = 10000` / 10s), scoped by token suffix. Mutations (`erpMutate()`) execute `clearErpApiCache()` in `finally`; sign-out also calls `clearErpApiCache()`, preventing cross-user cache leakage while avoiding `429` bursts without weakening server rate limiters.
- **Idempotency:** Write endpoints accept `req.body.idempotencyKey` or `Idempotency-Key` header (`POST /purchase-orders`, `/receive`, `/expenses`, `/shop/expenses`, `/shop/payroll/advances`, `/shop/payroll/generate`, `/shop/payroll/:id/payments`, `/shop/sales`, etc.). Duplicate keys return `200` with `_idempotent: true` (or `409` on conflict).
- **Integer Paise & IST (`Asia/Kolkata`):** Financial fields synchronize integer `*Paise` values alongside rupee mirrors via [`utils/money.ts`](file:///C:/Users/syamk/Downloads/Github%20repos/aquagrow-core-api/server/utils/money.ts). All calendar/day/month aggregations (`sales/calendar`, `purchase-orders/calendar`, `dashboard`, `expenses`, `attendance`, `dayclose`) anchor strictly to `Asia/Kolkata`.

---

## 2. Authentication, Mobile AquaShop Isolation & Admin AI

| Domain / Group | Mount Paths | Auth / Role Guard | Isolation / Notes |
|---|---|---|---|
| **Auth & Staff Auth** | `/api/auth/*`, `/api/staff/login`, `/api/staff/me` | Public / `authenticate` | Admin (`col: 'admin'`), Staff (`col: 'staff'`), Mobile (`col: 'user'`). Supports dynamic custom `ShopRole` slugs via `checkCustomErpRole`. |
| **Admin AI Proxy** | `POST /api/admin/ai/chat`, `/api/admin/ai/market-insights` | `authenticate`, `requireAnyAdmin` | Server-side Gemini proxy (`apiLimiter`). |
| **Mobile AquaShop** (`index.ts`) | `/api/shop/orders`, `/api/shop/orders/:id`, `claim`, `status`, `assign`, `/api/admin/shop-orders` | `farmer` (own), `provider`, Admin (`requireAnyAdmin`) | Strictly bound to `ShopOrder` (`shoporders`). |
| **Shop ERP Orders** (`routes/shopOrders.ts`) | `/api/shop/erp-orders`, `/api/shop-orders`, `/api/v1/shop/erp-orders` | `requirePermission('orders:view' \| 'orders:manage')` | Strictly bound to `ShopErpOrder` (`shoperporders`); mobile `farmer`/`provider` denied `403`. |

---

## 3. Company, Product, Procurement Calendar & Vehicle Logistics

### 3.1 Company, Brands, Products & Inventory
Unchanged normalized Phase 2B API contracts across [`routes/company.ts`](file:///C:/Users/syamk/Downloads/Github%20repos/aquagrow-core-api/server/routes/company.ts), [`routes/products.ts`](file:///C:/Users/syamk/Downloads/Github%20repos/aquagrow-core-api/server/routes/products.ts), [`routes/suppliers.ts`](file:///C:/Users/syamk/Downloads/Github%20repos/aquagrow-core-api/server/routes/suppliers.ts), and [`routes/inventory.ts`](file:///C:/Users/syamk/Downloads/Github%20repos/aquagrow-core-api/server/routes/inventory.ts) (strict `FINANCIAL_AUTHORIZED_ROLES` redaction and `products: 15` / `CPF-12` integrity intact).

### 3.2 Wholesale Purchase Order Calendar & Vehicle Logistics ([`routes/purchaseOrders.ts`](file:///C:/Users/syamk/Downloads/Github%20repos/aquagrow-core-api/server/routes/purchaseOrders.ts))
Mounted at `/api/purchase-orders`, `/api/shop/purchases`, `/api/v1/shop/purchases`.

| Method & Path | Middleware / Permissions | Phase 3B Behavior & Confidentiality |
|---|---|---|
| `GET /calendar` *(Phase 3B)* | `requireAnyAdmin`, `requirePermission('purchases:view')` | IST monthly grid (`?month=YYYY-MM`) of daily PO counts, status tallies (`orderedCount`, `dispatchedCount`, `receivedCount`, `cancelledCount`), `logisticsStatus`, `vehicleOwnership`, `vehicleNumber`. For `FINANCIAL_AUTHORIZED_ROLES` includes `totalAmountPaise`, `paidAmountPaise`, `pendingAmountPaise`, `transportExpensesPaise`; non-financial admins receive `redactedFinancials: true` with **zero** rupee amounts. |
| `GET /daily/:date` *(Phase 3B)* | `requireAnyAdmin`, `requirePermission('purchases:view')` | IST daily PO + `PurchaseShipment` drill-down (`shipments[]`, `items[]`); unit prices, PO totals & `PurchaseExpense[]` omitted unless `FINANCIAL_AUTHORIZED_ROLES`. |
| `GET /:id/logistics` *(Phase 3B)* | `requireAnyAdmin`, `requireAnyPermission('purchases:view', 'purchases:logistics:manage')` | Returns PO `logisticsStatus`, timestamps (`loadingAt`, `arrivedAt`, `unloadedAt`, `grnCompletedAt`), `vehicleDetails`, and serialized `shipments[]`. |
| `POST /:id/logistics`, `PUT /:id/logistics` *(Phase 3B)* | `requireAnyAdmin`, `requirePermission('purchases:logistics:manage')` | Updates `PurchaseShipment` (`SHIP-*`: `ownership: 'own' \| 'hired'`, `vehicleType`, `vehicleNumber`, `driverName`, `driverPhone`, `supplierLoadingLocation`, `shopUnloadingLocation`, stage `awaiting_loading -> loaded_at_supplier -> dispatched -> arrived_at_shop -> unloaded`). **Never increases batch stock** until GRN `POST /:id/receive`. Passing `grn_completed` directly is rejected (`422`); passing any cost (`freightCost`, `fuelCost`, `loadingCost`, `unloadingCost`, `otherTransportCost`) without `FINANCIAL_AUTHORIZED_ROLES` returns **`403 FINANCIAL_ACCESS_REQUIRED`**. Financial callers automatically generate linked `PurchaseExpense` records (`freight`, `own_vehicle_fuel`, `loading`, `unloading`, `other`). |
| Existing PO lifecycle (`GET /`, `GET /:id`, `POST /`, `approve`, `order`, `dispatch`, `receive`, `close`, `expenses*`) | `purchases:view` / `purchases:create` / `purchases:receive` / `requireFinancialAccess + purchases:expenses` | `POST /:id/receive` automatically advances linked shipment to `grn_completed` when GRN accepts stock. |

---

## 4. Daily Sales Calendar, Farmers, Cultures, DayClose, Reports, Expenses, HRMS & RBAC

### 4.1 Daily Sales Calendar & Printable Report ([`routes/sales.ts`](file:///C:/Users/syamk/Downloads/Github%20repos/aquagrow-core-api/server/routes/sales.ts))
| Method & Path | Middleware / Permissions | Phase 3B Behavior |
|---|---|---|
| `GET /calendar` *(Enhanced)* | `requirePermission('sales:view')` | IST `Asia/Kolkata` calendar (`?month=YYYY-MM`, `?year=&month=`, or `?from=&to=`). Separates **invoice-time sales collections** (`cashSalesPaise`, `upiSalesPaise`, `bankSalesPaise`, `creditSalesPaise`, `mixedSalesPaise`, `totalSalesPaise`) from **`creditRecoveredPaise`** (legacy due recovery collections, excluded from `cashSalesPaise` & `totalSalesPaise` to prevent double-counting) and `returnsPaise` -> `netSalesPaise`. Supports `format=calendar` (summary + days) or array format. |
| `GET /daily/:date` *(Enhanced)* | `requirePermission('sales:view')` | Returns IST daily breakdown, `topProducts[]`, `invoices[]`, `salePayments[]`, separate `recoveries[]`, `returns[]`, and printable `DAILY_SALES_REPORT` shop letterhead contract. |

### 4.2 Farmers & Culture Cycles ([`routes/shopFarmers.ts`](file:///C:/Users/syamk/Downloads/Github%20repos/aquagrow-core-api/server/routes/shopFarmers.ts), [`routes/shopCultures.ts`](file:///C:/Users/syamk/Downloads/Github%20repos/aquagrow-core-api/server/routes/shopCultures.ts))
| Method & Path | Middleware / Permissions | Behavior |
|---|---|---|
| `GET /shop/farmers/:id/purchases` *(Enhanced)* | `requirePermission('farmers:view')` | Filters by IST `from`/`to`, `cultureId` (`'all'` supported), `category`, and product/invoice search `q`. Returns `invoices[]`, flattened `productRows[]` (Date-wise Product Breakdown), `cultures[]` dropdown options, `billCount`, `totalPurchasedPaise`, `totalPaidPaise`, `totalOutstandingPaise`, and `totalReturnedPaise` (COGS stripped for non-financial roles). |
| `GET /shop/farmers/:id/purchases/statement` *(Phase 3B)* | `requirePermission('farmers:view')` | Returns printable `FARMER_PURCHASE_HISTORY_STATEMENT` JSON matching active date/culture/category/search filters with shop letterhead metadata. |
| `PUT /shop/cultures/:id` | `requireAnyAdmin`, `requirePermission('cultures:manage')` | Supports editing `startDate`, `expectedHarvestDate`, `actualCompletionDate`, `cropType`, `pondLabel`, `notes` while keeping `pondId` optional. |

### 4.3 General Shop Expenses ([`routes/shopExpenses.ts`](file:///C:/Users/syamk/Downloads/Github%20repos/aquagrow-core-api/server/routes/shopExpenses.ts)) *(Phase 3B)*
Mounted at `/api/shop/expenses` and `/api/v1/shop/expenses`. Strictly excludes `PurchaseExpense` PO freight/loading costs and staff salaries (zero double-counting).

| Method & Path | Middleware / Permissions | Behavior |
|---|---|---|
| `GET /categories`, `POST /categories` | GET: `finance:expenses:manage \| finance:reports:view \| dayclose:view`; POST: `finance:expenses:manage` | Lists active categories (merges 8 canonical defaults `shop_rent..miscellaneous` cleanly) and creates custom categories. |
| `GET /`, `GET /reports/summary`, `GET /reports/statement` | GET/summary: `finance:expenses:manage \| finance:reports:view \| dayclose:view`; statement: `finance:expenses:manage \| finance:reports:view` | Filterable by `month` / `from` / `to`, `categoryKey`, `approvalStatus`, `paymentMethod`, `search`; returns integer-paise totals & printable `SHOP_EXPENSE_STATEMENT`. *(Non-financial admins & HR admin receive `403`).* |
| `POST /` | `requireAnyPermission('finance:expenses:manage', 'dayclose:create')` | Creates `EXP-YYYYMMDD-XXXX` with idempotency lock (`_idempotent`). Only callers holding `finance:expenses:manage` can set `approveImmediately: true`. |
| `PUT /:id/approve`, `PUT /:id/reject` | `requirePermission('finance:expenses:manage')` | Approves (integrating Cash expenses into `DayClose`) or rejects with mandatory audit reason. |
| `POST /:id/reverse` | `requirePermission('finance:expenses:manage')` | Mandatory-reason audited reversal flipping status to `reversed`, optionally creating a linked adjusted replacement entry atomically. |
| `DELETE /:id` | `requirePermission('finance:expenses:manage')` | **Blocked permanently (`HTTP 405 EXPENSE_DELETE_DISABLED`)** to preserve financial audit trail. |

### 4.4 Staff Attendance & Leave Management ([`routes/shopAttendance.ts`](file:///C:/Users/syamk/Downloads/Github%20repos/aquagrow-core-api/server/routes/shopAttendance.ts)) *(Phase 3B)*
Mounted at `/api/shop/attendance` and `/api/v1/shop/attendance`. Accessible cleanly to `hr_admin` with **zero salary data exposure**.

| Method & Path | Middleware / Permissions | Behavior |
|---|---|---|
| `GET /summary`, `GET /` | `requirePermission('attendance:view')` | IST monthly summary (`staffSummaries[]` across non-mobile accounts including custom roles, `totals`, `leaves`, `records`) and paginated daily logs (`?month=`, `?dateKey=`, `?from=`, `?to=`, `?staffId=`, `?status=`). |
| `POST /` | `requirePermission('attendance:manage')` | Marks IST daily attendance (`present \| absent \| half_day \| paid_leave \| unpaid_leave \| weekly_holiday`); rejects same staff+date duplicates **`409 ATTENDANCE_ALREADY_EXISTS`**. |
| `PUT /:id/correct` | `requirePermission('attendance:manage')` | Requires non-empty `reason` (`400`); appends immutable audit trail in `correctionHistory[]` and `AuditLog`. |
| `GET /leaves`, `POST /leaves`, `PUT /leaves/:id/review` | `attendance:view` / `attendance:manage` | Submits `LVE-*` leave requests; approving atomically enumerates all IST dates and upserts `ShopAttendance` inside `withTransaction()`. |

### 4.5 Staff Salary Policies, Advances & Payroll ([`routes/shopPayroll.ts`](file:///C:/Users/syamk/Downloads/Github%20repos/aquagrow-core-api/server/routes/shopPayroll.ts)) *(Phase 3B)*
Mounted at `/api/shop/payroll` and `/api/v1/shop/payroll`. **Protected globally by `authenticate, requireErpAccess, requireFinancialAccess`** (non-financial roles including `hr_admin` and `inventory_admin` denied `403`).

| Method & Path | Middleware / Permissions | Behavior |
|---|---|---|
| `GET /profiles`, `POST /profiles` | `payroll:view` / `payroll:manage` | Lists salary policies & eligible staff; creates/updates `ShopStaffSalaryProfile` (`actual_month_days \| working_days_excluding_holidays \| fixed_30_days \| custom_days`, `customMonthDays`, `halfDayFactor`, `weeklyHolidayPaid`). |
| `GET /advances`, `POST /advances` | `payroll:view` / `payroll:manage` | Lists/issues `ADV-YYYYMMDD-XXXX` salary advances atomically (`_idempotent`). |
| `GET /` | `requirePermission('payroll:view')` | Lists monthly payrolls (`PAY-*`), summary totals (`totalAccruedPaise`, `totalPaidPaise`, `totalPendingPaise`, `totalAdvanceRecoveredPaise`), and recent disbursements. |
| `POST /generate` | `requirePermission('payroll:manage')` | Generates `PAY-YYYYMM-XXXX` from attendance + salary profile policy inside `withTransaction()`. Enforces **`409 PAYROLL_ALREADY_EXISTS`** per staff/month and atomic `ShopSalaryAdvance.findOneAndUpdate` lock (`409 ADVANCE_ALREADY_RECOVERED` on race). |
| `PUT /:id/approve`, `POST /:id/payments`, `GET /:id/slip` | `payroll:manage` / `payroll:view` | Approves draft payroll, records partial/full `SPAYR-*` payouts (rejects excess **`422 PAYROLL_OVERPAYMENT`**), and generates printable `STAFF_SALARY_SLIP`. Cash advances/payouts deduct automatically in `DayClose`. |

### 4.6 Complete RBAC Role Management ([`routes/roles.ts`](file:///C:/Users/syamk/Downloads/Github%20repos/aquagrow-core-api/server/routes/roles.ts))
Mounted at `/api/shop/roles` and `/api/v1/shop/roles`. Mutating routes require `requireAnyAdmin` + `requirePermission('roles:manage')`.

| Method & Path | Behavior & Security Protections |
|---|---|
| `GET /`, `GET /assignable-users`, `GET /:id` | Lists canonical + custom roles + `40` `allPermissions` (`roles:view \| staff:manage`); lists both `staffusers` and `adminusers` for assignment (`roles:manage`); inspects single role permissions & assigned users. |
| `POST /`, `PUT /:id`, `DELETE /:id` | Creates custom dynamic role (`^[a-z][a-z0-9_]{2,31}$`) selecting from verified permissions (`400 INVALID_PERMISSIONS` on unknown keys); updates custom/canonical permissions while blocking deletion/renaming of canonical `isSystem: true` roles. |
| `PUT /users/:id/roles` | Assigns canonical or custom role across `StaffUser` / `CoreAdminUser` with mandatory audit reason (`403 SELF_ROLE_CHANGE_FORBIDDEN` on self, `403 OWNER_ESCALATION_FORBIDDEN` for non-owner escalating to `owner`/`super_admin`, `400 INVALID_ROLE_KEY`). |

### 4.7 `DayClose`, Dashboard & Extended Reports (`Operating Profit`, `Markup %`)
| Route | Behavior & Phase 3B Enhancements |
|---|---|
| `GET /api/shop/dayclose/preview`, `POST /api/shop/dayclose` ([`routes/dayclose.ts`](file:///C:/Users/syamk/Downloads/Github%20repos/aquagrow-core-api/server/routes/dayclose.ts)) | Uses IST day bounds (`Asia/Kolkata`); adds `generalCashExpensesPaise` and `salaryCashPayoutsPaise` (`ADV-*` + `SPAYR-*` Cash payouts), deducting both from `expectedCashBalancePaise` while filtering out `'general_expense'` / `'payroll'` from `dailyExpenses[]` petty cash. |
| `GET /api/shop/dashboard/summary` ([`routes/dashboard.ts`](file:///C:/Users/syamk/Downloads/Github%20repos/aquagrow-core-api/server/routes/dashboard.ts)) | Uses IST day/month bounds; gates `todaySales`, `monthSales`, `paymentMix` (`sales:view \| finance:reports:view`), `totalReceivablesPaise` (`finance:ledger:view`), and financial profit/expense/payroll metrics (`requireFinancialAccess` perms) so restricted roles never see misleading `₹0.00`; adds `monthGeneralExpensesPaise`, `monthSalaryAccruedPaise`, `outstandingSalaryPayablePaise`, `todayAttendance`. |
| `GET /api/shop/reports/profit-by-product` & `GET /api/shop/reports/operating-profit` ([`routes/reports.ts`](file:///C:/Users/syamk/Downloads/Github%20repos/aquagrow-core-api/server/routes/reports.ts)) | Strictly guarded by `requireAnyAdmin`, `requireFinancialAccess`, `requirePermission('finance:profit:view')` (`403` for non-financial roles). `profit-by-product` adds exact `markupPercent` (`grossProfitPaise / costPaise * 100`). `operating-profit` separates **Accrual P&L** (`grossProfit - generalExpenses - pettyOverhead - accruedGrossSalaryPaise`) from **Cash Flow & Balances** (`collectionsReceived`, `salariesPaid`, `receivables`, `payables`) and **Attendance Snapshot**. |
