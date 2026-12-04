# KAKATIYA AQUA NEEDS SHOP ERP — Staging Deployment Plan (Phase 3B Ready)

**Updated (IST):** 2026-12-04  
**Scope:** Staging Deployment Preparation ONLY (`aquagrow-core-api-staging` on Render + Vercel Admin Staging -> `aquagrow_staging`)  
**Branches:** `feat/shop-erp-phase3b` in both `aquagrow-core-api` and `aquagrow-admin` (`aquagrow-staff` preserved unchanged; `main` untouched)  
**Automatic Push/Deploy Status:** **NOT pushed / NOT deployed** — awaiting explicit Owner approval.

---

## 1. Git Hygiene Audit & Exact Manual Commands

### Audited Workspace Status
- **`aquagrow-core-api` (`feat/shop-erp-phase3b`, synced up to `220b819`):**
  - Uncommitted verified files ready to stage:
    - `server/models/purchaseExpense.ts` (`shipmentId` `sparse: true`, `autoIndex: false`)
    - `server/models/shopPayroll.ts` (`partialFilterExpression` `{ status: { $in: ['draft', 'approved', 'partially_paid', 'paid'] } }`)
    - `server/scripts/migrate-phase3b-foundation.mjs` (`partialFilterExpression` `$in` alignment)
    - `server/scripts/integration-staging-phase3b.ts` (tracks all 9 migrated collections & preserves seeded defaults)
    - `server/.env.example` (uses `CORS_ORIGINS` matching `server/index.ts` and `DISABLE_AUTO_INDEX=true`)
  - Ignored safely (not tracked): `server/.env`, `node_modules/`. Zero snapshot files or credentials tracked.
- **`aquagrow-admin` (`feat/shop-erp-phase3b`, synced up to `eed7df6`):**
  - Playwright (`^1.65.2` in `devDependencies`) and [`phase3-browser-verification/`](file:///c:/Users/syamk/Downloads/aquagrow-admin/phase3-browser-verification) scripts/screenshots preserved cleanly.
  - Updated screenshots (`7` PNGs under `phase3-browser-verification/screenshots/`) plus the `6` Phase 3B finalization reports (`SHOP_ERP_*.md`).
  - Ignored safely (not tracked): `.env`, `dist/`, `node_modules/`.
- **`aquagrow-staff`:** Unchanged (Phase 4 not started).

### Exact Manual Git Commit & Push Commands (Run Only After Owner Approval)

**1. Backend (`aquagrow-core-api` -> `feat/shop-erp-phase3b` ONLY):**
```powershell
cd "C:\Users\syamk\Downloads\Github repos\aquagrow-core-api"
git status --short
git add server/models/purchaseExpense.ts server/models/shopPayroll.ts server/scripts/migrate-phase3b-foundation.mjs server/scripts/integration-staging-phase3b.ts server/.env.example
git diff --cached --stat
git commit -m "fix(phase3b): finalize staging index constraints, autoIndex safety, and cleanup guards"
git push origin feat/shop-erp-phase3b
```

**2. Admin Frontend (`aquagrow-admin` -> `feat/shop-erp-phase3b` ONLY):**
```powershell
cd "c:\Users\syamk\Downloads\aquagrow-admin"
git status --short
git add phase3-browser-verification/screenshots SHOP_ERP_PHASE3B_MIGRATION_RESULT.md SHOP_ERP_PHASE3B_TEST_REPORT.md SHOP_ERP_STAGING_DEPLOYMENT_PLAN.md SHOP_ERP_PHASE3_OWNER_UAT_CHECKLIST.md SHOP_ERP_SECURITY_CHECKLIST.md SHOP_ERP_RBAC_MATRIX.md
git diff --cached --stat
git commit -m "docs(phase3b): record staging migration, verification results, and deployment readiness"
git push origin feat/shop-erp-phase3b
```

---

## 2. Render Staging Service (`aquagrow-core-api-staging`)

Checked against [`render.yaml`](file:///C:/Users/syamk/Downloads/Github%20repos/aquagrow-core-api/render.yaml) and [`server/index.ts`](file:///C:/Users/syamk/Downloads/Github%20repos/aquagrow-core-api/server/index.ts):

- **Service Name:** `aquagrow-core-api-staging` (deploy branch configured manually in Render Dashboard: `feat/shop-erp-phase3b`)
- **Root Directory:** `server`
- **Build Command:** `npm ci`
- **Start Command:** `npm start` (`tsx index.ts`)
- **Health Check Path:** `/api/v1/ready`
- **Committed in `render.yaml`:** `NODE_ENV=production`, `ENABLE_BACKGROUND_JOBS="false"`
- **Manual Render Dashboard Env Vars to Confirm:**
  - `MONGODB_URI`: Staging Atlas URI for `aquagrow_staging` using `aquagrow_staging_user` (never production `aquagrow`)
  - `DISABLE_AUTO_INDEX=true` (recommended so runtime never auto-creates non-sparse indexes outside controlled migration scripts)
  - `CORS_ORIGINS`: Comma-separated Vercel staging origins (note: `server/index.ts` reads `CORS_ORIGINS`, plus `*.vercel.app` origins containing `aquagrow`/`aqua-grow` are permitted)
  - `JWT_SECRET`, `REFRESH_TOKEN_SECRET`, `FACTORY_KEY`, `FIREBASE_SERVICE_ACCOUNT_KEY` (and optional `GEMINI_API_KEY` if AI features are tested)
  - `ENABLE_TEST_AUTH_BYPASS=false` (ensure omitted or `false`)
  - `WHATSAPP_API_TOKEN` & `WHATSAPP_PHONE_NUMBER_ID` unset/empty in staging
- **Live Render Health Observed (`2026-12-04`):**
  - `GET https://aquagrow-core-api-staging.onrender.com/api/health` -> `200 OK` (`{"status":"ok","farmerDb":1,"providerDb":1}`; note initial cold-start latency can exceed `20s` when woken from idle)
  - `GET https://aquagrow-core-api-staging.onrender.com/api/v1/ready` -> `200 OK` (`{"status":"ready"}`)

---

## 3. Vercel Admin Staging (`aquagrow-admin`)

Checked against [`vercel.json`](file:///c:/Users/syamk/Downloads/aquagrow-admin/vercel.json) and [`.env.example`](file:///c:/Users/syamk/Downloads/aquagrow-admin/.env.example) (`.vercel/` is not linked locally, so Vercel project settings must be confirmed in the Vercel Dashboard):

- **Git Branch:** `feat/shop-erp-phase3b` (keep production branch untouched)
- **Build Command:** `npm run build` (`vite build`)
- **Output Directory:** `dist`
- **SPA Routing:** Rewrite `(.*) -> /index.html` present in `vercel.json`
- **Vercel Staging Env Vars (No Secrets):**
  - `VITE_API_BASE_URL=https://aquagrow-core-api-staging.onrender.com/api`
  - `VITE_APP_ENV=staging`
  - Confirm `GEMINI_API_KEY`, `MONGODB_URI`, and `JWT_SECRET` are **NOT** set in Vercel frontend env vars.

---

## 4. Controlled Post-Deploy Order & Smoke Checks

1. Complete mandatory credential rotations listed in [`SHOP_ERP_SECURITY_CHECKLIST.md`](file:///c:/Users/syamk/Downloads/aquagrow-admin/SHOP_ERP_SECURITY_CHECKLIST.md).
2. With Owner approval, push `feat/shop-erp-phase3b` in both repos.
3. Deploy `aquagrow-core-api-staging` on Render from `feat/shop-erp-phase3b` and wait for `GET /api/v1/ready` -> `{"status":"ready"}`.
4. Deploy `aquagrow-admin` staging preview/staging branch on Vercel from `feat/shop-erp-phase3b`.
5. Run Owner smoke login on the deployed Vercel staging URL (`GET /api/health`, `/erp/dashboard`, `CPF-12` flag alert visibility, `shopexpensecategories` 8 defaults, and `/erp/staff` roles) before beginning full Owner UAT ([`SHOP_ERP_PHASE3_OWNER_UAT_CHECKLIST.md`](file:///c:/Users/syamk/Downloads/aquagrow-admin/SHOP_ERP_PHASE3_OWNER_UAT_CHECKLIST.md)).
