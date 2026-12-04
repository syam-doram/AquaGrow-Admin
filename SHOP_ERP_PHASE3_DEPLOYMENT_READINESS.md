# KAKATIYA AQUA NEEDS SHOP ERP — Phase 3 Staging Deployment Readiness & Exact Procedure

**Date:** `2026-12-04`  
**Status:** **HOLD — AWAITING OWNER SECURITY SIGNOFF & EXPLICIT DEPLOYMENT APPROVAL**  
**Scope:** Staging ONLY (`aquagrow-core-api-staging` + Vercel staging Admin project + Atlas `aquagrow_staging`). **Zero auto-deployments executed; production Render/Vercel and `aquagrow-staff` remain untouched.**

---

## 1. Security & Configuration Audit Results

Verified directly against [`server/.env`](file:///C:/Users/syamk/Downloads/Github%20repos/aquagrow-core-api/server/.env), [`server/index.ts`](file:///C:/Users/syamk/Downloads/Github%20repos/aquagrow-core-api/server/index.ts), [`render.yaml`](file:///C:/Users/syamk/Downloads/Github%20repos/aquagrow-core-api/render.yaml), [`vercel.json`](file:///c:/Users/syamk/Downloads/aquagrow-admin/vercel.json), [`.gitignore`](file:///c:/Users/syamk/Downloads/aquagrow-admin/.gitignore), [`SHOP_ERP_SECURITY_CHECKLIST.md`](file:///c:/Users/syamk/Downloads/aquagrow-admin/SHOP_ERP_SECURITY_CHECKLIST.md), and built `dist/assets/*.js`:

| Security / Readiness Check | Observed Status | Evidence & Owner Action Notes |
|---|---|---|
| **Staging MongoDB Isolation** | **Verified (Local Staging)** | Both `MONGODB_URI` and `STAGING_MONGODB_URI` in `server/.env` target `aquagrow_staging` using `aquagrow_staging_user` (`readWrite` scoped strictly to `aquagrow_staging`). Confirm Render Staging `MONGODB_URI` matches before redeploying. |
| **JWT & Refresh Secrets** | **Configured Locally; Rotation Tracked** | `JWT_SECRET` (len `38`) & `REFRESH_TOKEN_SECRET` (len `42`) configured in `server/.env`. `assertAuthConfig()` blocks insecure fallback defaults outside test mode. Ensure Render Staging uses unique secrets distinct from production. |
| **Legacy / Exposed Credential Rotations** | **OPEN BLOCKER (Owner Action)** | Per [`SHOP_ERP_SECURITY_CHECKLIST.md`](file:///c:/Users/syamk/Downloads/aquagrow-admin/SHOP_ERP_SECURITY_CHECKLIST.md) Section 2: owner must verify manual rotation of legacy Atlas credentials, `GEMINI_API_KEY`, `JWT_SECRET`/`REFRESH_TOKEN_SECRET`, `FACTORY_KEY`, messaging keys, and seeded admin/staff passwords (`super_admin` + `staffusers`) before external UAT. |
| **Gemini API Key Security** | **Verified Clean on Frontend** | Key exists only in backend `server/.env` (len `41`), absent from `aquagrow-admin/.env`, `.env.example`, and built `dist/assets/*.js` (`0` hits). **Note:** `render.yaml` does not declare `GEMINI_API_KEY`; add it manually in Render Dashboard if staging Admin AI routes are used. |
| **Factory Key & Messaging Tokens** | **Safe on Staging** | `FACTORY_KEY` (len `22`) & `ENABLE_BACKGROUND_JOBS=false` in `server/.env` (`"false"` in `render.yaml`); WhatsApp token unset cleanly and UI uses safe `PREPARED_NO_SEND` drafts only. Do NOT reuse production Firebase/Fast2SMS/WhatsApp keys in staging. |
| **Backend CORS Configuration** | **Verified (Watch Env Var Name!)** | [`server/index.ts`](file:///C:/Users/syamk/Downloads/Github%20repos/aquagrow-core-api/server/index.ts#L50-L85) reads **`process.env.CORS_ORIGINS`** (note: `server/.env.example` mistakenly documents `ALLOWED_ORIGINS`), whitelists localhost/Capacitor/Ionic + hardcoded domains + **`*.vercel.app` origins containing `aquagrow` or `aqua-grow`**. Any custom non-`aquagrow` domain MUST be added to **`CORS_ORIGINS`** in Render Staging. |
| **Frontend API & No Prod Fallback** | **Verified Clean** | `aquagrow-admin/.env` & `.env.example` set `VITE_API_BASE_URL=https://aquagrow-core-api-staging.onrender.com/api` & `VITE_APP_ENV=staging`; `.gitignore` excludes `.env*` (`!.env.example`); [`apiConfig.test.ts`](file:///c:/Users/syamk/Downloads/aquagrow-admin/tests/apiConfig.test.ts) & `dist/assets/*.js` scan confirm `0` hardcoded `https://aquagrow.onrender.com` URLs or client secrets. |
| **Render Staging Live State** | **Healthy on Older `main`** | Live probes on `2026-12-04` returned `200`: `https://aquagrow-core-api-staging.onrender.com/api/health` -> `{"status":"ok","farmerDb":1,"providerDb":1}` and `/api/v1/ready` -> `{"status":"ready"}`. Render must be switched/merged to `feat/shop-erp-phase2c` **before** Admin staging deploys. |
| **Git & Vercel Staging Sync State** | **Pre-Deploy Action Required** | `aquagrow-core-api` (`feat/shop-erp-phase2c`) is clean & pushed at `46613dd` (`origin/feat/shop-erp-phase2c`). **`aquagrow-admin` (`feat/shop-erp-phase3-admin`) has uncommitted local Phase 3 files and has NOT been pushed to `origin` yet; `.vercel/` is not linked locally.** |

---

## 2. Exact Verified Service & Project Configuration

### A. Backend — Render (`aquagrow-core-api`)
Verified from [`render.yaml`](file:///C:/Users/syamk/Downloads/Github%20repos/aquagrow-core-api/render.yaml):
- **Service Name:** `aquagrow-core-api-staging`
- **Repository:** `https://github.com/syam-doram/aquagrow-core-api`
- **Target Branch for Staging:** `feat/shop-erp-phase2c`
- **Root Directory:** `server`
- **Build Command:** `npm ci`
- **Start Command:** `npm start` (`tsx index.ts`)
- **Health Check Path:** `/api/v1/ready`
- **Required Render Staging Environment Variables:**
  - `NODE_ENV=production`
  - `ENABLE_BACKGROUND_JOBS=false`
  - `MONGODB_URI` -> `aquagrow_staging` URI (`aquagrow_staging_user`)
  - `JWT_SECRET` & `REFRESH_TOKEN_SECRET` -> Staging-only strong random values (`JWT_ISSUER=aquagrow-core-api`, `JWT_AUDIENCE=aquagrow-clients`)
  - `FACTORY_KEY` -> Staging-only device key
  - `GEMINI_API_KEY` -> Optional server-only staging Gemini key (if testing AI endpoints)
  - `CORS_ORIGINS` -> Include the exact Vercel Admin staging URL (especially if URL does not contain `aquagrow` or `aqua-grow`)
  - `FIREBASE_SERVICE_ACCOUNT_KEY` -> Staging-only or empty if push disabled

### B. Admin Frontend — Vercel (`aquagrow-admin`)
Verified from [`vercel.json`](file:///c:/Users/syamk/Downloads/aquagrow-admin/vercel.json) & [`package.json`](file:///c:/Users/syamk/Downloads/aquagrow-admin/package.json):
- **Repository:** `https://github.com/syam-doram/AquaGrow-Admin`
- **Target Branch for Staging:** `feat/shop-erp-phase3-admin`
- **Build Command:** `npm run build`
- **Output Directory:** `dist`
- **SPA Routing (`vercel.json`):** Rewrites non-file paths (`/.*`) to `/index.html` (supports `/erp/*` direct refresh).
- **Required Vercel Staging Project Environment Variables (Preview & Staging Branch ONLY — DO NOT touch Production project!):**
  - `VITE_API_BASE_URL=https://aquagrow-core-api-staging.onrender.com/api`
  - `VITE_APP_ENV=staging`

---

## 3. Exact Step-by-Step Deployment Procedure (Execute ONLY After Owner Approval)

> [!IMPORTANT]
> **Do not run these commands until the Owner resolves Section 1 security blockers and approves staging push/deployment.**

### Step 1 — Owner Resolves Manual Security Pre-Checks
1. Verify all credential rotations in `SHOP_ERP_SECURITY_CHECKLIST.md` Section 2 (Atlas passwords, JWT/Refresh secrets, seeded `adminusers`/`staffusers` passwords).
2. Confirm in Render Dashboard that `aquagrow-core-api-staging` uses `aquagrow_staging` (`aquagrow_staging_user`), NOT production `aquagrow`.

### Step 2 — Commit & Push Phase 3 Admin Branch (`aquagrow-admin`)
Verify working tree contains only intended Phase 3 files (`index.html`, `src/`, `tests/`, `SHOP_ERP_*.md`), verify `.env` is ignored (`git status` must NOT list `.env`), and run:
```powershell
Set-Location "c:\Users\syamk\Downloads\aquagrow-admin"
npm run lint
npm run build
npx tsx --test tests/*.test.ts
git status --short
# After reviewing diff cleanly:
git add .
git commit -m "feat(erp): implement Phase 3 Kakatiya Aqua Needs Admin workspace and readiness deliverables"
git push -u origin feat/shop-erp-phase3-admin
```

### Step 3 — Deploy Backend on Render Staging FIRST (`aquagrow-core-api-staging`)
1. `origin/feat/shop-erp-phase2c` (`46613dd`) is already pushed on GitHub.
2. In **Render Dashboard -> `aquagrow-core-api-staging` -> Settings**:
   - Ensure Auto-Deploy branch is set to **`feat/shop-erp-phase2c`** (do NOT touch production service).
   - Verify `CORS_ORIGINS` includes the staging Vercel URL if outside `aquagrow*.vercel.app`.
3. Trigger **Manual Deploy -> Deploy latest commit**.
4. Verify live staging API:
   - `GET https://aquagrow-core-api-staging.onrender.com/api/health` -> `200` `{"status":"ok","farmerDb":1,"providerDb":1}`
   - `GET https://aquagrow-core-api-staging.onrender.com/api/v1/ready` -> `200` `{"status":"ready"}`
   - Authenticated Owner probe -> `GET /api/products/admin-review` (`200`, `totalProducts: 15`, `CPF-12` flagged).

### Step 4 — Configure & Deploy Vercel Staging Admin (`AquaGrow-Admin`)
1. In the **Vercel Staging Project** (NOT production Vercel project):
   - Set **Production/Preview Branch** (for staging project) or **Preview Environment** to track **`feat/shop-erp-phase3-admin`**.
   - Set **Environment Variables** (`VITE_API_BASE_URL=https://aquagrow-core-api-staging.onrender.com/api`, `VITE_APP_ENV=staging`) and confirm zero `GEMINI_API_KEY` or `MONGODB_URI` vars exist in Vercel.
2. Trigger Vercel build/deploy from `feat/shop-erp-phase3-admin` (or run `vercel` CLI on the linked staging project ONLY).
3. Verify login on the Vercel staging URL + Owner UAT Checklist ([SHOP_ERP_PHASE3_OWNER_UAT_CHECKLIST.md](file:///c:/Users/syamk/Downloads/aquagrow-admin/SHOP_ERP_PHASE3_OWNER_UAT_CHECKLIST.md)).

### Step 5 — Rollback Plan
- **Vercel Staging UI:** Re-promote previous Vercel staging deployment alias (instant, zero DB impact).
- **Render Staging API:** Redeploy prior staging commit in Render Dashboard; all Phase 2A/2B/2C indexes on `aquagrow_staging` are additive and non-breaking.
