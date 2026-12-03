# KAKATIYA AQUA NEEDS ERP — Security & Hardening Checklist (Phase 1)

## 1. Secrets, Credentials & Environment Hygiene

| Item | Status in Phase 1 | Verification Notes |
|---|---|---|
| Remove hardcoded MongoDB Atlas URI & passwords from seed scripts | Done | [`server/seed-admin.mjs`](file:///C:/Users/syamk/Downloads/Github%20repos/aquagrow-core-api/server/seed-admin.mjs), [`server/seed-staff.mjs`](file:///C:/Users/syamk/Downloads/Github%20repos/aquagrow-core-api/server/seed-staff.mjs), [`aquagrow-admin/seed-admin.mjs`](file:///c:/Users/syamk/Downloads/aquagrow-admin/seed-admin.mjs) now fail fast unless `MONGODB_URI` and required seed env vars are supplied; zero credentials logged. |
| Sanitize `aquagrow-admin/.env` & `.env.example` | Done | Removed `GEMINI_API_KEY` and `MONGODB_URI` from local [`aquagrow-admin/.env`](file:///c:/Users/syamk/Downloads/aquagrow-admin/.env) and updated [`aquagrow-admin/.env.example`](file:///c:/Users/syamk/Downloads/aquagrow-admin/.env.example), [`server/.env.example`](file:///C:/Users/syamk/Downloads/Github%20repos/aquagrow-core-api/server/.env.example), and [`aquagrow-staff/.env.example`](file:///c:/Users/syamk/Downloads/aquagrow-staff/.env.example) to sanitized templates. |
| Exclude sensitive `.env*` files from Git | Done | Verified via `git ls-files` across all three repos: only `.env.example` files are tracked; updated [`aquagrow-staff/.gitignore`](file:///c:/Users/syamk/Downloads/aquagrow-staff/.gitignore) to ignore `.env*` (`!.env.example`). |
| Remove client-side `GEMINI_API_KEY` bundling | Done | Removed `define` injection of `process.env.GEMINI_API_KEY` and `vendor-genai` chunk from [`vite.config.ts`](file:///c:/Users/syamk/Downloads/aquagrow-admin/vite.config.ts); updated [`geminiService.ts`](file:///c:/Users/syamk/Downloads/aquagrow-admin/src/services/geminiService.ts) to call authenticated backend endpoints `/api/admin/ai/chat` & `/api/admin/ai/market-insights`. Built `dist/assets/*.js` scanned cleanly (`0` occurrences of `GEMINI_API_KEY` / `AIzaSy`). |
| Remove insecure fallback JWT/Refresh secrets | Done | [`server/utils/auth.ts`](file:///C:/Users/syamk/Downloads/Github%20repos/aquagrow-core-api/server/utils/auth.ts) removes `'dev_secret'` / `'dev_refresh'`; non-test startup in [`server/index.ts`](file:///C:/Users/syamk/Downloads/Github%20repos/aquagrow-core-api/server/index.ts) asserts `JWT_SECRET` and `REFRESH_TOKEN_SECRET` via `assertAuthConfig()`. |
| Remove CSV export token in URL query string | Done | [`ReportsPage.tsx`](file:///c:/Users/syamk/Downloads/aquagrow-admin/src/pages/ReportsPage.tsx) `downloadCsv()` now uses `apiFetchBlob()` with `Authorization: Bearer <token>` header instead of `window.open(...&token=...)`. |
| Remove silent production URL fallbacks & `/api/api/` double prefixes | Done | [`aquagrow-admin/src/services/apiConfig.ts`](file:///c:/Users/syamk/Downloads/aquagrow-admin/src/services/apiConfig.ts) and [`aquagrow-staff/src/services/apiConfig.ts`](file:///c:/Users/syamk/Downloads/aquagrow-staff/src/services/apiConfig.ts) require explicit `VITE_API_BASE_URL`, block staging builds targeting `aquagrow.onrender.com`, and strip accidental duplicate `/api/` segments; fixed callers in `SalesManagement.tsx`, `WhatsAppManagement.tsx`, `SalesList.tsx`. |

---

## 2. Manual Credential Rotation Checklist (Owner Action Required)

> [!CAUTION]
> Live credentials previously existed on disk or in earlier Git commits (`aquagrow-admin/.env`, `server/seed-admin.mjs`, `server/seed-staff.mjs`, `aquagrow-admin/seed-admin.mjs`, `server/.env`). Phase 1 intentionally did **not** auto-rotate credentials or rewrite Git history. Rotate each item manually in the corresponding platform:

- [ ] **MongoDB Atlas Database User Password:** Rotate the password for the database user embedded in earlier seed scripts / `.env` in MongoDB Atlas Security -> Database Access, and create an isolated least-privilege database user specifically for `aquagrow_staging`.
- [ ] **Google Gemini API Key (`GEMINI_API_KEY`):** Revoke/delete the key previously stored in `aquagrow-admin/.env` in Google AI Studio / GCP Console; generate a fresh server-only key and configure it exclusively in Render backend environment variables (`GEMINI_API_KEY`).
- [ ] **JWT & Refresh Token Secrets (`JWT_SECRET`, `REFRESH_TOKEN_SECRET`):** Generate fresh 64-byte random hex/base64 secrets for staging and production Render services (invalidates any previously issued tokens).
- [ ] **Seeded Super Admin & ERP Staff Account Passwords:**
  - [ ] Reset password for the seeded `super_admin` account (`adminusers` / legacy `users`) referenced in `seed-admin.mjs`.
  - [ ] Reset or deactivate seeded `owner`, `stock_staff`, and `billing_staff` accounts (`staffusers`) from `seed-staff.mjs`.
- [ ] **IoT Factory & Messaging Credentials (if ever shared outside Render):** Rotate `FACTORY_KEY`, `WHATSAPP_API_TOKEN`, Firebase service account JSON, and Fast2SMS key in staging vs production environments so staging cannot reuse production messaging/Firebase credentials.
- [ ] **Separate Staging Infrastructure Check:** Confirm Render staging (`aquagrow-core-api-staging.onrender.com`) points to an isolated Atlas staging database (`aquagrow_staging`) before any Phase 2 work or seeding.

---

## 3. Authentication & Session Controls

- [x] Static OTP/Firebase bypass codes (`'1234'` in `/login-otp`, `'998974'` in `/reset-password`, `/firebase-login`, `/firebase-register`) removed in [`authController.ts`](file:///C:/Users/syamk/Downloads/Github%20repos/aquagrow-core-api/server/controllers/authController.ts).
- [x] `isIsolatedTestOtpValid()` activates strictly when `NODE_ENV === 'test'`, `ENABLE_TEST_AUTH_BYPASS === 'true'`, and `TEST_OTP_CODE` matches non-empty env value.
- [x] JWT signing and verification enforce `HS256`, `issuer: 'aquagrow-core-api'`, `audience: 'aquagrow-clients'`, and expiry ([`server/utils/auth.ts`](file:///C:/Users/syamk/Downloads/Github%20repos/aquagrow-core-api/server/utils/auth.ts)).
- [x] `authenticate` middleware validates live account status (`StaffUser.active`, `AdminUser.isActive`, mobile `User` existence) when DB is connected ([`server/middleware/auth.ts`](file:///C:/Users/syamk/Downloads/Github%20repos/aquagrow-core-api/server/middleware/auth.ts)).
- [x] `refreshToken` verifies `col` (`'admin' | 'staff' | 'user'`) against the matching collection and blocks inactive admin/staff accounts (`403`).
- [x] `POST /api/staff/login` protected with `authLimiter` ([`server/routes/staff.ts`](file:///C:/Users/syamk/Downloads/Github%20repos/aquagrow-core-api/server/routes/staff.ts)).
- [x] Staff Portal Axios interceptor only clears token and redirects to `/login` on `401`, not on `403` permission denials ([`aquagrow-staff/src/services/api.ts`](file:///c:/Users/syamk/Downloads/aquagrow-staff/src/services/api.ts)).

---

## 4. Shop ERP Authorization & Input Hardening

- [x] `owner` included in `ADMIN_ROLES` and `FINANCIAL_AUTHORIZED_ROLES` ([`server/constants/roles.ts`](file:///C:/Users/syamk/Downloads/Github%20repos/aquagrow-core-api/server/constants/roles.ts)).
- [x] `requireErpAccess` and `requirePermission(...)` reject external mobile tokens (`farmer`, `provider`) with `403` on every private Shop ERP route and Admin AI endpoint.
- [x] `ShopRole` DB permission lookup enforced in `requirePermission` / `requireAnyPermission` with baseline fallback and automatic cache invalidation on role updates (`roles.ts`).
- [x] Financial confidentiality enforced via `requireFinancialAccess` and serializers (`serializeProduct`, `serializeBatch`, `serializeReceipt`, `serializePurchaseOrder`, `serializeSupplier`, `serializeShopFarmer`) — stripping purchase costs, landed cost, supplier GSTIN/notes/email, margins, and farmer confidential notes from non-financial staff.
- [x] Replaced raw `req.body` mass assignments in `shopFarmers.ts`, `staffController.ts`, `products.ts`, `suppliers.ts`, `roles.ts`, and `whatsapp.ts` with validated field allowlists.
- [x] Verified mobile AquaShop (`/api/shop/orders`), mobile Farmer, Provider, and IoT/ESP-NOW authentication flows remain intact.
