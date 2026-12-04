# KAKATIYA AQUA NEEDS ERP — Phase 1 Completion Report

**Scope Executed:** Phase 1 only (Security, API Configuration, Authorization, and Model Isolation).  
**Deferred to Phase 2:** Monetary paise migration, historical stock recalculation, farmer/ledger backfill, and new business modules.

---

## 1. Development Environment & Git Branch Isolation

| Repository | Feature Branch | Base Branch | Uncommitted User Work Preserved? | Deployed / Committed to `main`? |
|---|---|---|---|---|
| `aquagrow-core-api` | `feat/shop-erp-phase1` | `main` (`staging-admin` already merged via PR #3) | Clean working tree at start | **No** |
| `aquagrow-admin` | `feat/shop-erp-phase1` | `main` | Yes — preserved `src/pages/SupplierManagement.tsx`, `src/pages/WholesaleOrders.tsx`, `SHOP_ERP_ANALYSIS.md` | **No** |
| `aquagrow-staff` | `feat/shop-erp-phase1` | `staging-admin` | Clean working tree at start | **No** |

- **Staging Database Verification:** Inspected local `.env` files across all repos without exposing credentials; both `aquagrow-core-api/server/.env` and legacy `aquagrow-admin/.env` targeted the shared `aquagrow` database (`ac-k6ux81i-shard-00-{00,01,02}.mongodb.net:27017`). **No isolated staging `MONGODB_URI` exists locally.** Consequently, **zero live DB writes or queries were executed**, and live document inspection was replaced by an offline-tested, strictly read-only inspection script ([`server/scripts/inspect-shop-erp-staging.mjs`](file:///C:/Users/syamk/Downloads/Github%20repos/aquagrow-core-api/server/scripts/inspect-shop-erp-staging.mjs)).

---

## 2. Security Fixes & Credential Hygiene

- **Seed Scripts & `.env` Sanitized:**
  - Removed hardcoded Atlas URI, phone numbers, and plaintext passwords from [`server/seed-admin.mjs`](file:///C:/Users/syamk/Downloads/Github%20repos/aquagrow-core-api/server/seed-admin.mjs), [`server/seed-staff.mjs`](file:///C:/Users/syamk/Downloads/Github%20repos/aquagrow-core-api/server/seed-staff.mjs), and [`aquagrow-admin/seed-admin.mjs`](file:///c:/Users/syamk/Downloads/aquagrow-admin/seed-admin.mjs); required explicit `MONGODB_URI` and env vars via `mongoose.mongo.MongoClient`.
  - Stripped `GEMINI_API_KEY` and `MONGODB_URI` from local [`aquagrow-admin/.env`](file:///c:/Users/syamk/Downloads/aquagrow-admin/.env) and sanitized [`.env.example`](file:///c:/Users/syamk/Downloads/aquagrow-admin/.env.example), [`server/.env.example`](file:///C:/Users/syamk/Downloads/Github%20repos/aquagrow-core-api/server/.env.example), and [`aquagrow-staff/.env.example`](file:///c:/Users/syamk/Downloads/aquagrow-staff/.env.example).
  - Updated [`aquagrow-staff/.gitignore`](file:///c:/Users/syamk/Downloads/aquagrow-staff/.gitignore) to ignore `.env*` while keeping `!.env.example`; confirmed via `git ls-files` that no `.env` files are tracked in Git.
- **Removed Client-Side `GEMINI_API_KEY` Bundling:**
  - Removed `process.env.GEMINI_API_KEY` `define` injection and `vendor-genai` chunk in [`aquagrow-admin/vite.config.ts`](file:///c:/Users/syamk/Downloads/aquagrow-admin/vite.config.ts).
  - Migrated [`src/services/geminiService.ts`](file:///c:/Users/syamk/Downloads/aquagrow-admin/src/services/geminiService.ts) to call authenticated backend endpoints `POST /api/admin/ai/chat` and `POST /api/admin/ai/market-insights` added on `adminApi` in [`server/index.ts`](file:///C:/Users/syamk/Downloads/Github%20repos/aquagrow-core-api/server/index.ts) under `authenticate, requireAnyAdmin`.
- **Authentication Hardening:**
  - Removed static OTP/Firebase bypass codes (`'1234'` and `'998974'`) from [`server/controllers/authController.ts`](file:///C:/Users/syamk/Downloads/Github%20repos/aquagrow-core-api/server/controllers/authController.ts); restricted `isIsolatedTestOtpValid()` strictly to `NODE_ENV === 'test' && ENABLE_TEST_AUTH_BYPASS === 'true'` with `TEST_OTP_CODE`.
  - Removed `'dev_secret'` / `'dev_refresh'` fallback secrets in [`server/utils/auth.ts`](file:///C:/Users/syamk/Downloads/Github%20repos/aquagrow-core-api/server/utils/auth.ts), enforced `HS256`, `issuer: 'aquagrow-core-api'`, `audience: 'aquagrow-clients'`, and asserted `assertAuthConfig()` at non-test server startup ([`server/index.ts`](file:///C:/Users/syamk/Downloads/Github%20repos/aquagrow-core-api/server/index.ts)).
  - Enforced live DB account active status checks (`StaffUser.active`, `AdminUser.isActive`, mobile `User`) in `authenticate` ([`server/middleware/auth.ts`](file:///C:/Users/syamk/Downloads/Github%20repos/aquagrow-core-api/server/middleware/auth.ts)) and `refreshToken`.
  - Preserved all legitimate Mobile Farmer, Service Provider, Admin, Staff, and IoT/ESP-NOW auth flows; added `authLimiter` to `POST /api/staff/login`.
- **Manual Credential Rotation Checklist:** Documented in [`SHOP_ERP_SECURITY_CHECKLIST.md`](file:///c:/Users/syamk/Downloads/aquagrow-admin/SHOP_ERP_SECURITY_CHECKLIST.md) (no automated rotation or Git history rewrite performed).

---

## 3. Centralized Shop ERP RBAC & Field Redaction

- Included `'owner'` in `ADMIN_ROLES` and `FINANCIAL_AUTHORIZED_ROLES` ([`server/constants/roles.ts`](file:///C:/Users/syamk/Downloads/Github%20repos/aquagrow-core-api/server/constants/roles.ts)).
- Added `requireErpAccess`, `requireFinancialAccess`, and DB-backed `ShopRole` permission enforcement (`resolveRolePermissions`, `requirePermission`, `requireAnyPermission`) with cache invalidation on role edits ([`server/middleware/auth.ts`](file:///C:/Users/syamk/Downloads/Github%20repos/aquagrow-core-api/server/middleware/auth.ts), [`server/models/role.ts`](file:///C:/Users/syamk/Downloads/Github%20repos/aquagrow-core-api/server/models/role.ts), [`server/routes/roles.ts`](file:///C:/Users/syamk/Downloads/Github%20repos/aquagrow-core-api/server/routes/roles.ts)).
- Blocked mobile `farmer` and `provider` tokens (`403`) across all private Shop ERP routes & Admin AI endpoints, while keeping mobile AquaShop (`/api/shop/orders`), mobile farmer/provider, and IoT routes functional.
- Protected sensitive purchase prices, landed costs, wholesale discounts, GST/profit margins, and confidential farmer fields via `requireFinancialAccess` and serializers ([`server/utils/serializer.ts`](file:///C:/Users/syamk/Downloads/Github%20repos/aquagrow-core-api/server/utils/serializer.ts)).
- Replaced raw `...req.body` mass assignments in `shopFarmers.ts`, `staffController.ts`, `products.ts`, `suppliers.ts`, `whatsapp.ts`, `purchaseOrders.ts`, and `roles.ts` with validated allowlists.
- Updated [`server/routes/sales.ts`](file:///C:/Users/syamk/Downloads/Github%20repos/aquagrow-core-api/server/routes/sales.ts), [`dayclose.ts`](file:///C:/Users/syamk/Downloads/Github%20repos/aquagrow-core-api/server/routes/dayclose.ts), [`harvests.ts`](file:///C:/Users/syamk/Downloads/Github%20repos/aquagrow-core-api/server/routes/harvests.ts), [`shopCultures.ts`](file:///C:/Users/syamk/Downloads/Github%20repos/aquagrow-core-api/server/routes/shopCultures.ts), [`reports.ts`](file:///C:/Users/syamk/Downloads/Github%20repos/aquagrow-core-api/server/routes/reports.ts), [`products.ts`](file:///C:/Users/syamk/Downloads/Github%20repos/aquagrow-core-api/server/routes/products.ts), [`receipts.ts`](file:///C:/Users/syamk/Downloads/Github%20repos/aquagrow-core-api/server/routes/receipts.ts), [`purchaseOrders.ts`](file:///C:/Users/syamk/Downloads/Github%20repos/aquagrow-core-api/server/routes/purchaseOrders.ts), [`suppliers.ts`](file:///C:/Users/syamk/Downloads/Github%20repos/aquagrow-core-api/server/routes/suppliers.ts), [`shopFarmers.ts`](file:///C:/Users/syamk/Downloads/Github%20repos/aquagrow-core-api/server/routes/shopFarmers.ts), [`farmers.ts`](file:///C:/Users/syamk/Downloads/Github%20repos/aquagrow-core-api/server/routes/farmers.ts), [`invoices.ts`](file:///C:/Users/syamk/Downloads/Github%20repos/aquagrow-core-api/server/routes/invoices.ts), [`ledger.ts`](file:///C:/Users/syamk/Downloads/Github%20repos/aquagrow-core-api/server/routes/ledger.ts), [`dashboard.ts`](file:///C:/Users/syamk/Downloads/Github%20repos/aquagrow-core-api/server/routes/dashboard.ts), [`whatsapp.ts`](file:///C:/Users/syamk/Downloads/Github%20repos/aquagrow-core-api/server/routes/whatsapp.ts), [`audit.ts`](file:///C:/Users/syamk/Downloads/Github%20repos/aquagrow-core-api/server/routes/audit.ts), [`staff.ts`](file:///C:/Users/syamk/Downloads/Github%20repos/aquagrow-core-api/server/routes/staff.ts), and [`shopOrders.ts`](file:///C:/Users/syamk/Downloads/Github%20repos/aquagrow-core-api/server/routes/shopOrders.ts).

---

## 4. API Base URL Standardization & Client Unification

- **Admin Portal (`aquagrow-admin`):**
  - Added [`src/services/apiConfig.ts`](file:///c:/Users/syamk/Downloads/aquagrow-admin/src/services/apiConfig.ts) and updated [`src/services/aquagrowApi.ts`](file:///c:/Users/syamk/Downloads/aquagrow-admin/src/services/aquagrowApi.ts) to require `VITE_API_BASE_URL` (removing the silent URL fallback and blocking staging -> `aquagrow.onrender.com`), expose centralized `apiFetch`, `apiFetchBlob`, `buildApiUrl`, and `getHealthUrl`, and prevent `/api/api/` double-prefix construction.
  - Replaced local duplicated `apiFetch` helpers across all 17 Admin Shop ERP pages (`CultureManagement.tsx`, `DailySales.tsx`, `DayCloseApproval.tsx`, `FarmerLedger.tsx`, `FarmerManagement.tsx`, `FarmerOrders.tsx`, `HarvestDraftReview.tsx`, `ReportsPage.tsx`, `SalesCalendar.tsx`, `SalesManagement.tsx`, `ShopDashboard.tsx`, `ShopStaffManagement.tsx`, `StockCostingPricing.tsx`, `StockInwardReview.tsx`, `SupplierManagement.tsx`, `WhatsAppManagement.tsx`, `WholesaleOrders.tsx`) + `Login.tsx`.
  - Fixed duplicate `/api/api/` calls in [`SalesManagement.tsx`](file:///c:/Users/syamk/Downloads/aquagrow-admin/src/pages/SalesManagement.tsx) and [`WhatsAppManagement.tsx`](file:///c:/Users/syamk/Downloads/aquagrow-admin/src/pages/WhatsAppManagement.tsx), and replaced URL query `?token=` CSV export in [`ReportsPage.tsx`](file:///c:/Users/syamk/Downloads/aquagrow-admin/src/pages/ReportsPage.tsx) with header-authenticated `apiFetchBlob()`.
- **Staff Portal (`aquagrow-staff`):**
  - Added [`src/services/apiConfig.ts`](file:///c:/Users/syamk/Downloads/aquagrow-staff/src/services/apiConfig.ts) and updated [`src/services/api.ts`](file:///c:/Users/syamk/Downloads/aquagrow-staff/src/services/api.ts) to remove the silent `https://aquagrow.onrender.com/api` production fallback, enforce staging isolation, normalize relative request paths against `/api/api/`, and stop logging staff out on `403` permission errors (clears session on `401` only).
  - Fixed duplicate `/api/api/` calls in `src/pages/SalesList.tsx` and routed non-admin staff KPI fetch on `src/pages/Dashboard.tsx` to `/dashboard/staff-summary`.

---

## 5. Model Isolation & Phase 2 Migration Readiness

- **Mobile `ShopOrder` vs. `ShopErpOrder`:** Isolated [`ShopErpOrder`](file:///C:/Users/syamk/Downloads/Github%20repos/aquagrow-core-api/server/models/order.ts) (`shoperporders`, mounted at `/api/shop/erp-orders`, `/api/shop-orders`, `/api/v1/shop/erp-orders`) from Mobile [`ShopOrder`](file:///C:/Users/syamk/Downloads/Github%20repos/aquagrow-core-api/server/index.ts) (`shoporders`, mounted at `/api/shop/orders`, `/api/v1/shop/orders`); updated `FarmerOrders.tsx` and `ShopDashboard.tsx` to use `/shop/erp-orders`.
- **`Invoice` & `Culture` Isolation:** Removed duplicate unregistered `Invoice` model in [`server/models/invoice.ts`](file:///C:/Users/syamk/Downloads/Github%20repos/aquagrow-core-api/server/models/invoice.ts) (re-exports canonical `db.ts` `Invoice`), audited rupee-vs-paise usage without mutating existing monetary values, and verified `ShopCulture` (`shopculturecycles`) isolation from Mobile `Culture` (`cultures`).
- Full collection inventory, farmer/ledger findings, inventory integrity assessment, dry-run script documentation, and Phase 2 contract gaps are recorded in [`SHOP_ERP_DB_MIGRATION_PLAN.md`](file:///c:/Users/syamk/Downloads/aquagrow-admin/SHOP_ERP_DB_MIGRATION_PLAN.md) and [`SHOP_ERP_API_CONTRACT.md`](file:///c:/Users/syamk/Downloads/aquagrow-admin/SHOP_ERP_API_CONTRACT.md).

---

## 6. Verification Results (Executed After Final Edits)

| Repository | Check Command | Result | Scope / Conditions |
|---|---|---|---|
| `aquagrow-core-api/server` | `npm test` (`node --import tsx --test test/*.test.ts`) | **38 passed, 0 failed, 0 skipped** (`EXIT_CODE 0`) | Covers `phase1_security_rbac.test.ts`, `routes.test.ts`, and `shop_erp.test.ts` with `NODE_ENV=test` (MongoDB disconnected; live DB persistence paths tested offline/unit-level). |
| `aquagrow-core-api/server` | `npx tsc --noEmit` | **Passed (`EXIT_CODE 0`)** | Full TypeScript type-check of backend `server/`. |
| `aquagrow-admin` | `node --test .\tests\apiConfig.test.ts` | **3 passed, 0 failed** (`EXIT_CODE 0`) | Validates `resolveApiBaseUrl`, `buildApiUrl`, `buildHealthUrl`, zero `GEMINI_API_KEY`, zero prod fallback, zero `/api/` apiFetch prefixes. |
| `aquagrow-admin` | `npx tsc --noEmit` & `npm run build` | **Passed (`EXIT_CODE 0`)** | Vite production bundle built cleanly (`dist/assets/*.js` scanned: 0 occurrences of `GEMINI_API_KEY`, `AIzaSy`, or `/api/api/`). |
| `aquagrow-staff` | `node --test .\tests\apiConfig.test.ts` | **3 passed, 0 failed** (`EXIT_CODE 0`) | Validates `resolveApiBaseUrl`, `normalizeRelativeApiPath`, zero prod fallback, zero `/api/` Axios prefixes. |
| `aquagrow-staff` | `npx tsc --noEmit` & `npm run build` | **Passed (`EXIT_CODE 0`)** | Vite production bundle built cleanly (`dist/assets/*.js` scanned: 0 occurrences of `/api/api/` or `https://aquagrow.onrender.com`). |
| **Staging DB Live Inspection** | `inspect-shop-erp-staging.mjs` against Atlas staging DB | **Not Executed** | No isolated staging DB (`aquagrow_staging`) URI available locally; production/default `aquagrow` database intentionally untouched. |

---

## 7. Next Action Required (Owner Gate Before Phase 2)

1. Complete the **Manual Credential Rotation Checklist** in [`SHOP_ERP_SECURITY_CHECKLIST.md`](file:///c:/Users/syamk/Downloads/aquagrow-admin/SHOP_ERP_SECURITY_CHECKLIST.md).
2. Provision/verify an isolated staging MongoDB database (`aquagrow_staging`) and run read-only `inspect-shop-erp-staging.mjs`.
3. Review the dry-run findings and approve proceeding to **Phase 2** (canonical paise ledger, batch-level transactional stock, `ShopFarmer` identity unification, and remaining endpoint parity).
