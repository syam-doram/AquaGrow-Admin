# KAKATIYA AQUA NEEDS SHOP ERP — Coordinated Staging Deployment Plan

**Status:** **NOT DEPLOYED (Awaiting Explicit Owner Approval)**  
**Repositories Coordinated:**
1. `aquagrow-core-api` (`feat/shop-erp-phase2c`) -> Render staging API (`aquagrow-core-api-staging.onrender.com`)
2. `aquagrow-admin` (`feat/shop-erp-phase3-admin`) -> Admin staging static/web service (`VITE_API_BASE_URL=https://aquagrow-core-api-staging.onrender.com/api`, `VITE_APP_ENV=staging`)
3. `aquagrow-staff` (`feat/shop-erp-phase1`) -> **Deferred to Phase 4** (not modified or deployed here)

---

## 1. Pre-Deployment Gate & Manual Blockers

1. **Mandatory Secret & Credential Rotation (Per [`SHOP_ERP_SECURITY_CHECKLIST.md`](file:///c:/Users/syamk/Downloads/aquagrow-admin/SHOP_ERP_SECURITY_CHECKLIST.md) Section 2):**
   - Verify/complete manual rotations on staging & production before broader team UAT: `MONGODB_URI` / Atlas user passwords, server-only `GEMINI_API_KEY`, `JWT_SECRET`, `REFRESH_TOKEN_SECRET`, `FACTORY_KEY`, WhatsApp/SMS keys, and seeded admin/staff passwords.
2. **Staging Database Isolation Check:**
   - Confirm Render staging backend (`aquagrow-core-api-staging`) env `MONGODB_URI` points strictly to `aquagrow_staging` using `aquagrow_staging_user` (never `aquagrow` or `test`).
3. **Interactive Visual Chrome Sign-Off (Optional Pre- or Post-Deploy):**
   - Enable `chrome://inspect/#remote-debugging` on a workstation with Chrome if automated Chrome DevTools screenshots are required prior to staging merge, OR inspect manually on Render staging immediately after Step 3.

---

## 2. Database Migration Status (`aquagrow_staging`)
All required staging database migrations are **already completed and verified**:
- Phase 2A (`shoporders.orderId_1` partial index, `13` canonical roles seeded, foundation backfill): **Completed**
- Phase 2B (`17` additive procurement/inventory/consignment indexes): **Completed**
- Phase 2C (`4` additive ERP indexes: `shopfarmers.farmerCode_1`, `salereturns.creditNoteNumber_1`, `daycloses.status_1_dateKey_-1`, `invoices.customerType_1_createdAt_-1`): **Completed** (see [`SHOP_ERP_PHASE2C_MIGRATION_RESULT.md`](file:///c:/Users/syamk/Downloads/aquagrow-admin/SHOP_ERP_PHASE2C_MIGRATION_RESULT.md))
- **No additional database migrations should run during Phase 3 Admin deployment.**

---

## 3. Coordinated Staging Deployment Order (Do Backend First!)

Because Phase 3 Admin UI depends on Phase 2B/2C API routes (`/shop/company*`, `/purchase-orders*`, `/products/admin-review`, `/shop/ledger/overdue`, `/harvests/settlements*`, `/shop/dayclose/preview`, `/shop/reports/*`, `/shop/roles`, `/shop/audit-logs`), deploy in this strict sequence:

### Step A — Deploy `aquagrow-core-api` Staging (`feat/shop-erp-phase2c`)
1. Merge/push `feat/shop-erp-phase2c` to the branch tracked by `aquagrow-core-api-staging` (after owner approval).
2. Confirm Render Staging env vars:
   - `MONGODB_URI`: `aquagrow_staging` connection string (`aquagrow_staging_user`)
   - `JWT_SECRET`, `REFRESH_TOKEN_SECRET`: configured (server fails fast if missing)
   - `CORS` / allowed origins: includes staging Admin URL
   - `ENABLE_BACKGROUND_JOBS`: keep controlled per staging policy (real WhatsApp/SMS sending remains disabled cleanly via `PREPARED_NO_SEND`)
3. Verify Render Staging Health & Routes:
   - `GET https://aquagrow-core-api-staging.onrender.com/api/health` -> `{"status":"ok","farmerDb":1,"providerDb":1}`
   - Authenticated `GET /api/products/admin-review` -> HTTP `200`, `totalProducts: 15`, `CPF-12` flagged

### Step B — Deploy `aquagrow-admin` Staging (`feat/shop-erp-phase3-admin`)
1. Merge/push `feat/shop-erp-phase3-admin` to the Admin staging deployment branch (after Step A passes).
2. Confirm build/runtime environment variables:
   - `VITE_API_BASE_URL=https://aquagrow-core-api-staging.onrender.com/api`
   - `VITE_APP_ENV=staging`
   - Zero `GEMINI_API_KEY`, zero `MONGODB_URI`, zero `aquagrow.onrender.com`.
3. Build command: `npm ci && npm run build` (`dist/` verified cleanly).

### Step C — Post-Deployment Staging Verification & Business UAT
1. Log in as Owner / Super Admin -> verify AquaGrow Platform (`/`, `/farm-intelligence`, `/iot-devices`) AND switch to `/erp/dashboard`.
2. Open `/erp/products/review` -> verify all `15` staging SKUs, then have the Business Owner enter legitimate MRP/Selling Rate/Purchase Rate/HSN/GST for `CPF-12` and other SKUs and authorize opening stock counts cleanly through the UI.
3. Log in with a non-financial admin (`inventory_admin` or `sales_admin`) -> verify financial KPIs, wholesale rates, and confidential financial report tabs stay hidden and return HTTP `403` on direct API probes.
4. Keep **Phase 4 (`aquagrow-staff`)** queued until Admin staging UAT signs off cleanly.

---

## 4. Rollback Plan
- **Admin UI Rollback:** Instant Render static-site rollback to previous Admin commit; backend data is unaffected.
- **Backend Rollback:** Instant Render web-service rollback on `aquagrow-core-api-staging`; Phase 2A/2B/2C indexes are strictly additive and safe if an older backend revision boots temporarily.
