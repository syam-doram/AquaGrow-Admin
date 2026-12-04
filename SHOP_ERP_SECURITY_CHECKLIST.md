# KAKATIYA AQUA NEEDS SHOP ERP — Security Checklist (Phase 3B Staging)

**Updated (IST):** 2026-12-04  
**Scope:** Staging readiness prior to Vercel/Render staging deploy and Owner UAT (`aquagrow_staging`)

---

## 1. Verified Codebase & Infrastructure Security Controls

- [x] **Strict Database Isolation (`aquagrow_staging`):** Staging scripts & tests assert `aquagrow_staging` / `aquagrow_staging_user` (`readWrite` scoped only to `aquagrow_staging`). Production (`aquagrow`) and `test` are isolated.
- [x] **JWT & Auth Hardening:** Tokens enforce strict `issuer`, `audience`, and `HS256` signature verification; server fails fast outside `NODE_ENV=test` if `JWT_SECRET` or `REFRESH_TOKEN_SECRET` are missing.
- [x] **Static OTP Bypass Eliminated:** Legacy hardcoded OTP bypass codes (`1234` / `998974`) are disabled across environments (`ENABLE_TEST_AUTH_BYPASS` stays `false` / unset in staging).
- [x] **Cross-Portal Isolation:** External `farmer` and `provider` tokens receive `403 Forbidden` on all `/api/shop-erp/*`, `/api/admin/*`, `/api/erp/*`, and `/api/hrms/*` endpoints while preserving mobile AquaShop/pond/IoT APIs.
- [x] **Confidential Financial Redaction (Server + Admin):** Both backend serializers (`sanitizeProductForRole`, `sanitizePurchaseForRole`, `sanitizeBatchForRole`, `sanitizeFarmerForRole`, `sanitizeInvoiceForRole`) and Admin UI strip wholesale purchase rates, landed costs, profit/margins, supplier financials, salary profiles, and payroll data for non-financial roles (`inventory_admin`, `operations_admin`, `hr_admin`, `shop_manager`, `billing_staff`, `stock_staff`).
- [x] **Privilege Escalation & Self-Role Guards:** Staff and non-owner admins cannot assign elevated/financial permissions or modify their own role or `owner` role (`403` enforced & tested).
- [x] **Auto-Index Safety (`DISABLE_AUTO_INDEX=true` + Model Guards):** Phase 3B models (`ShopExpenseCategory`, `ShopGeneralExpense`, `PurchaseShipment`, `ShopAttendance`, `ShopLeaveRequest`, `ShopStaffSalaryProfile`, `ShopSalaryAdvance`, `ShopPayrollRecord`, `ShopPayrollPayment`, plus `PurchaseExpense`) enforce `autoIndex: false` so runtime never creates unapproved indexes outside migration scripts.
- [x] **Zero Frontend Secret Exposure:** Verified via both `tests/frontend_security_contract.test.ts` and `dist/` bundle scan — `VITE_API_BASE_URL` and `VITE_APP_ENV` only; `GEMINI_API_KEY`, `MONGODB_URI`, and signing secrets never bundled client-side (only `"AIza"` occurrence in `dist/` is the UI input mask placeholder string).
- [x] **Git Ignore Hygiene:** `.env`, `server/.env`, `dist/`, `node_modules/`, and scratch DB snapshots remain excluded from Git tracking.
- [x] **Safe Message Dispatch:** WhatsApp reminders/bills generate preview/copy drafts only (`WHATSAPP_API_TOKEN` remains unset in staging; zero external WhatsApp/SMS dispatches).

---

## 2. Pending Manual Security Actions Before External UAT / Production

> **Action Required by Owner (Never Automate or Share Secrets in Chat/Git):**

1. **Rotate Staging Secrets & DB Credentials Before External Handoff:**
   - Rotate `JWT_SECRET`, `REFRESH_TOKEN_SECRET`, `FACTORY_KEY`, and `GEMINI_API_KEY` in Render Dashboard (`aquagrow-core-api-staging`) and local developer `.env` if those values were ever visible during local debugging or terminal logs.
   - Rotate `aquagrow_staging_user` MongoDB Atlas password via MongoDB Atlas UI -> Database Access, and update `MONGODB_URI` in Render (`aquagrow-core-api-staging`) and `STAGING_MONGODB_URI` locally.
2. **Confirm Render (`aquagrow-core-api-staging`) Env Policy:**
   - Confirm `NODE_ENV=production`, `ENABLE_BACKGROUND_JOBS=false`, `DISABLE_AUTO_INDEX=true`, `ENABLE_TEST_AUTH_BYPASS=false`.
   - Set explicit `CORS_ORIGINS` containing the exact Vercel staging Admin origin(s) (`https://<your-staging-admin>.vercel.app`), matching `server/index.ts` and `server/.env.example`.
3. **Confirm Vercel (`aquagrow-admin`) Env Policy:**
   - Confirm `VITE_API_BASE_URL=https://aquagrow-core-api-staging.onrender.com/api` and `VITE_APP_ENV=staging` ONLY.
   - Verify no backend secrets (`MONGODB_URI`, `JWT_SECRET`, `GEMINI_API_KEY`, `FIREBASE_SERVICE_ACCOUNT_KEY`) exist anywhere in Vercel environment variables.
4. **Remove Temporary Test Artifacts Before Final PR:**
   - Workspace `phase3-browser-verification/` uses isolated Chromium & local fixtures only; keep Playwright devDependency + test suite, and ensure no `.env` or DB snapshot files are ever copied inside the repo.
