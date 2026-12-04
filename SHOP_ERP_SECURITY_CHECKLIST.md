# KAKATIYA AQUA NEEDS SHOP ERP — Security Checklist (Phase 3B Pre-Push Gate)

**Updated (IST):** 2026-12-04 15:31 IST  
**Scope:** Pre-push & pre-staging deployment audit (`aquagrow-core-api` & `aquagrow-admin` -> `aquagrow_staging`)

---

## 1. Verified Codebase, Git & Infrastructure Controls

- [x] **Strict Database Isolation (`aquagrow_staging`):** `aquagrow_staging_user` holds `readWrite` strictly on `aquagrow_staging`; staging scripts & `phase1_security_rbac.test.ts` assert isolation and reject production (`aquagrow`) or `test`.
- [x] **Working Trees & `main..HEAD` Clean:** Audited all `7` commits in `main..HEAD` across `aquagrow-core-api` and `aquagrow-admin` plus working trees: zero `.env` files, zero DB snapshots, zero customer docs, and zero added secrets (`a574242` `server/test/phase1_security_rbac.test.ts` match confirmed as a negative-validation test fixture only).
- [x] **Current `seed-*.mjs` Sanitized:** Verified `aquagrow-core-api/server/seed-admin.mjs`, `server/seed-staff.mjs`, and `aquagrow-admin/seed-admin.mjs` on `HEAD` contain zero hardcoded passwords, zero `mongodb+srv` credential literals, and zero `syamkdoram_db_user` references.
- [x] **JWT, Auth & OTP Hardening:** Tokens enforce `issuer`, `audience`, and `HS256`; fail-fast secret checks outside `NODE_ENV=test`; legacy static OTP bypass codes (`1234` / `998974`) disabled (`ENABLE_TEST_AUTH_BYPASS=false`).
- [x] **RBAC, Cross-Portal & Financial Redaction:** `farmer`/`provider` tokens blocked (`403`) on Shop ERP/Admin/HRMS routes; non-financial roles stripped of wholesale cost, landed cost, supplier payable/ledger, margin/profit, Expenses, and Payroll; privilege-escalation and self-role edits blocked (`403`).
- [x] **Auto-Index Safety:** Phase 3B models & `PurchaseExpense` set `autoIndex: false`; `server/.env.example` documents `DISABLE_AUTO_INDEX=true` and `CORS_ORIGINS` (matching `server/index.ts`).
- [x] **Zero Frontend Secret Exposure:** `dist/` bundle build (`2,956` modules) and `tests/frontend_security_contract.test.ts` verify only public `VITE_API_BASE_URL` / `VITE_APP_ENV` (`AIza` string in `dist/` is the UI mask placeholder only).
- [x] **Safe Message Dispatch:** `WHATSAPP_API_TOKEN` remains unset; billing/ledger reminders only preview/copy drafts with zero real external WhatsApp/SMS sends.

---

## 2. SECURITY BLOCKERS & PENDING MANUAL OWNER ROTATIONS (STOP DEPLOYMENT UNTIL RESOLVED)

> **CRITICAL:** Deployment & push are halted cleanly until the Owner completes all items below directly in MongoDB Atlas, Render Dashboard, Vercel Dashboard, and local `.env` (never share or commit actual secrets):

1. **Pre-`main` Historical Git Seed Credentials (`3b41495` in `aquagrow-core-api`, `840442a` in `aquagrow-admin`):**
   - Historical initial commits on `main` (ancestors of `feat/shop-erp-phase3b`) previously contained hardcoded legacy seed passwords and pre-Phase-1 Atlas references (`syamkdoram_db_user`). Although `HEAD` seed files are clean, historical commits stay in Git history.
   - **Owner Action:**
     1. Confirm rotation of the production MongoDB Atlas password for `syamkdoram_db_user` in MongoDB Atlas UI -> Database Access.
     2. Reset passwords or deactivate any legacy `adminusers`/`staffusers` accounts originally seeded from pre-Phase-1 `seed-admin.mjs` or `seed-staff.mjs`.
2. **Staging Credentials & Secrets Rotation (`aquagrow-core-api-staging` & Local `server/.env`):**
   - **Owner Action:** Rotate `aquagrow_staging_user` MongoDB Atlas password (for `aquagrow_staging` only), plus generate fresh staging-only values distinct from production for:
     - `JWT_SECRET`
     - `REFRESH_TOKEN_SECRET`
     - `FACTORY_KEY`
     - `GEMINI_API_KEY` (server-side only; ensure pre-Phase-1 `aquagrow-admin/.env` key is revoked)
     - `FIREBASE_SERVICE_ACCOUNT_KEY` / Fast2SMS / WhatsApp keys (keep separated from production; keep `WHATSAPP_API_TOKEN` unset in staging)
3. **Render Dashboard Isolation & Env Verification (`aquagrow-core-api-staging` vs Production):**
   - Render Dashboard / `render` CLI access is unavailable from this environment (`https://aquagrow-core-api-staging.onrender.com` currently serves pre-Phase-3B `main`, `404` on `/api/shop-erp/*`).
   - **Owner Action in Render Dashboard:**
     1. Verify Production backend service deploys strictly from `main` and does **not** auto-deploy `feat/shop-erp-phase3b`.
     2. Verify `aquagrow-core-api-staging` settings: Branch = `feat/shop-erp-phase3b`, Root Directory = `server`, `MONGODB_URI` = `aquagrow_staging` (`aquagrow_staging_user`), `NODE_ENV=production`, `ENABLE_BACKGROUND_JOBS=false`, `DISABLE_AUTO_INDEX=true`, `ENABLE_TEST_AUTH_BYPASS=false`, `CORS_ORIGINS` set to authorized staging Admin origin(s), and updated rotated secrets above.
4. **Vercel Dashboard Branch & Domain Isolation (`syam-doram/AquaGrow-Admin`):**
   - Vercel CLI / `.vercel/` / Vercel Dashboard access is unavailable from this environment, so production isolation cannot be verified automatically.
   - **Owner Action in Vercel Dashboard:**
     1. Verify the Production Admin Vercel project deploys strictly from `main` (not `feat/shop-erp-phase3b`) and does **not** bind staging previews to production domains.
     2. Confirm isolated Admin staging project (or Preview-only setting) builds `feat/shop-erp-phase3b` with `VITE_API_BASE_URL=https://aquagrow-core-api-staging.onrender.com/api` and `VITE_APP_ENV=staging` ONLY (zero `GEMINI_API_KEY`, `MONGODB_URI`, or `JWT_SECRET`).
