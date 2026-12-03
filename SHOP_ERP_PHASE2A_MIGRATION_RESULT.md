# KAKATIYA AQUA NEEDS ERP — Phase 2A Staging Database Migration Result

**Date:** `2026-12-03`  
**Target Database:** `aquagrow_staging` (`aquagrow-cluster.k6ux81i.mongodb.net`)  
**Authenticated DB User:** `aquagrow_staging_user` (`readWrite` scoped strictly to `aquagrow_staging`; zero permissions on `aquagrow`, production, or `test`)  
**Status:** **COMPLETED IN STAGING** (awaiting owner approval before Phase 2B frontend integration)

---

## 1. Pre-Execution Safety, Connectivity & Snapshot Verification

| Check | Result | Verified Details |
|---|---|---|
| **Local Env URI Isolation** | **Passed** | Both `MONGODB_URI` and `STAGING_MONGODB_URI` in `aquagrow-core-api/server/.env` verified via `validateStagingConnectionUri()` targeting `aquagrow_staging` as `aquagrow_staging_user`. |
| **Live DB Privilege Check** | **Passed** | `connectionStatus` verified single user `aquagrow_staging_user` holding only `readWrite` on `aquagrow_staging` (no cluster/other-DB access). |
| **Render Staging Health** | **Passed (HTTP 200)** | `GET https://aquagrow-core-api-staging.onrender.com/api/health` -> `{"status":"ok","farmerDb":1,"providerDb":1}`. |
| **Replica Set Transactions** | **Passed** | `atlas-136wk4-shard-0`, `isWritablePrimary: true`, `maxWireVersion: 25`, `multiDocumentTransactionsSupported: true`. |
| **Pre-Migration Dry-Runs** | **Passed (No Drift)** | Confirmed `59` total docs across `63` collections, `0` docs in `shoporders`, `0` docs in `shoproles`, `15` `products`, `3` `shopfarmers`, `1` `supplier`. |
| **Pre-Migration Full Snapshot** | **Captured (SHA-256)** | Full metadata + index definitions + redacted ERP docs captured outside Git (`sha256: 8961d6eb1837d7c2eba63f70337041916d22a024b2c51e8974bfa36787784040`). |
| **Migration Patch Snapshot** | **Captured (SHA-256)** | Exact pre-patch snapshot captured via `--snapshot-out` (`exec-phase2a-foundation-snapshot.json`) compatible with `migrate-phase2a-foundation.mjs --rollback --snapshot <path> --confirm-rollback YES`. |
| **Post-Migration Full Snapshot** | **Captured (SHA-256)** | Final DB state captured (`sha256: b9e750439de730d91558b9c7ef7722c97ee1bd0eda8b6a4cbbd175a27dd3b30d`). |

---

## 2. Executed Migration Actions & Before / After Counts

### 2.1 Execution Summary
1. **`node scripts/migrate-shoporders-orderid-index.mjs --execute --confirm-drop-orderid-index YES`**
   - Confirmed `0` documents and `0` `orderId`-bearing ERP documents in `shoporders` (`safeToDrop: true`).
   - Dropped legacy non-sparse unique index `shoporders.orderId_1` (`dropResult: "DROPPED_ORDERID_1_OK"`).
   - **Documented Rollback Command:** `db.collection('shoporders').createIndex({ orderId: 1 }, { name: 'orderId_1', unique: true, background: true })`
2. **`node scripts/seed-shop-roles-staging.mjs --execute --confirm-staging-seed YES`**
   - Upserted all **13 canonical roles** (`owner`, `super_admin`, `shop_admin`, `finance_admin`, `inventory_admin`, `sales_admin`, `operations_admin`, `support_admin`, `hr_admin`, `technical_admin`, `shop_manager`, `billing_staff`, `stock_staff`) spanning **34 system permissions** (`upsertedCount: 13`, `modifiedCount: 0`).
3. **`node scripts/migrate-phase2a-foundation.mjs --execute --confirm-phase2a-migrate YES --snapshot-out <snapshot.json>`**
   - Patched **`15` `products`**: added `tenantId: 'shop'` and integer `*Paise` mirrors (`mrpPaise`, `approvedSellingRatePaise`) without altering stock quantities (`0`), missing purchase rates, missing approved selling rates, HSN codes, or GST rates.
   - Patched **`3` `shopfarmers`**: added `tenantId: 'shop'`, `normalizedPhone`, `totalCreditPaise`, `creditLimitPaise`, `creditStatus: 'none'`, and `creditApproval: { status: 'not_requested', requestedLimitPaise: 0, approvedLimitPaise: 0 }`.
   - Patched **`1` `suppliers`**: added `tenantId: 'shop'`, `creditLimitPaise: 0`, `outstandingPayablePaise: 0`.
   - Created **`25` additive Phase 2A indexes** (plus Mongoose schema indexes across touched ERP collections), bringing `aquagrow_staging` from `63` -> `68` collections without dropping any unrelated index.

### 2.2 Before / After Collection Counts & Index Changes

| Collection | Pre Count | Post Count | Pre Indexes | Post Indexes | Summary of Changes |
|---|---:|---:|---:|---:|---|
| `shoporders` | 0 | 0 | 5 | **4** | Dropped `orderId_1`; mobile indexes preserved (`_id_`, `farmerId_1`, `farmerId_1_status_1`, `orderDate_-1`) |
| `shoproles` | 0 | **13** | 3 | 3 | Inserted all 13 canonical system roles |
| `products` | 15 | **15** | 2 | **4** | Added `tenantId` & `*Paise` mirrors; added `tenantId_1`, `tenantId_1_isActive_1_category_1_name_1`; 0 fabricated fields |
| `shopfarmers` | 3 | **3** | 2 | **7** | Added `normalizedPhone`, `*Paise`, `creditStatus`, `creditApproval`; added normalized phone & credit indexes |
| `suppliers` | 1 | **1** | 1 | **3** | Added `tenantId` & zero-paise balance defaults; added `code_1` & `gstin_1` sparse indexes |
| `companymasters` | — | **0** | 0 | **5** | New Shop/Manufacturer master collection with `code_1` unique sparse index |
| `shoperporders` | — | **0** | 0 | **3** | Isolated Shop ERP order collection (`orderId_1`, `idempotencyKey_1`) |
| `supplierpayments` | — | **0** | 0 | **3** | Supplier settlement collection (`paymentNumber_1`, `idempotencyKey_1`) |
| `harvestsettlements` | — | **0** | 0 | **8** | Optional-pond harvest payout collection (`settlementNumber_1`, `idempotencyKey_1`) |
| `sequencecounters` | — | **0** | 0 | **2** | Monotonic document number counter (`tenantId_1_sequenceKey_1`) |
| `batches`, `invoices`, `payments`, `ledgerentries`, `salereturns`, `stockmovements`, `receipts`, `shopculturecycles`, `daycloses`, `harvestdrafts`, `discountnotes`, `auditlogs` | Unchanged (18 `auditlogs`, 0 others) | Unchanged | Existing | Expanded additive indexes | FEFO `fefo_lookup_idx`, unique sparse `idempotencyKey_1`, sequence & lookup compound indexes |
| `users`, `ponds`, `cultures`, `adminusers`, `staffusers`, `subscriptions`, `refreshtokens` | Preserved (`users: 1`, `ponds: 2`, `adminusers: 1`, `staffusers: 2`, `subscriptions: 2`, `refreshtokens: 14`) | **Identical** | Intact | **Intact** | Zero mobile, pond, subscription, auth, or IoT collections altered |
| **Total Database** | **59 docs / 63 cols** | **72 docs / 68 cols** | — | — | **+13 canonical roles only; +5 new empty ERP collections** |

---

## 3. Enforced Policy, RBAC & Catalog Hardening Applied

1. **Strict Farmer Credit Approval Default Policy:**
   - Enabled `enforceFarmerCreditApproval: true` by default in [`models/companyMaster.ts`](file:///C:/Users/syamk/Downloads/Github%20repos/aquagrow-core-api/server/models/companyMaster.ts), [`routes/company.ts`](file:///C:/Users/syamk/Downloads/Github%20repos/aquagrow-core-api/server/routes/company.ts), and [`services/farmerCreditService.ts`](file:///C:/Users/syamk/Downloads/Github%20repos/aquagrow-core-api/server/services/farmerCreditService.ts) (active even when no `CompanyMaster` document has been created yet).
   - Unapproved farmers (`creditStatus: 'none'`) **can** purchase via Cash/UPI/Bank (`creditAmountPaise === 0`), while Credit and Mixed payments with credit require explicit Admin approval (`422 CREDIT_APPROVAL_REQUIRED`) and positive credit limit enforcement (`422 CREDIT_LIMIT_REQUIRED` / `CREDIT_LIMIT_EXCEEDED`).
   - All approvals/agreement refs record immutable `AuditLog` entries (`FARMER_CREDIT_APPROVAL`, `FARMER_AGREEMENT_ADD`).
2. **Role Permissions & Escalation Prevention:**
   - Reviewed all **13 canonical roles** and **34 system permissions**: `shop_manager`, `billing_staff`, and `stock_staff` hold zero confidential cost/profit/rate permissions (`products:rates:view`, `purchases:rates:view`, `purchases:expenses`, `finance:profit:view`, `finance:reports:view`, `roles:manage`, `staff:manage`).
   - Hardened [`controllers/staffController.ts`](file:///C:/Users/syamk/Downloads/Github%20repos/aquagrow-core-api/server/controllers/staffController.ts) so callers outside `['owner', 'super_admin', 'admin']` (such as `hr_admin` or `operations_admin`) cannot create, modify, reset passwords for, or escalate accounts to `owner`, `super_admin`, `admin`, or `finance_admin`, and cannot alter their own role.
   - Restricted `agreementDocs` and private `notes` in [`utils/serializer.ts`](file:///C:/Users/syamk/Downloads/Github%20repos/aquagrow-core-api/server/utils/serializer.ts) and [`routes/shopFarmers.ts`](file:///C:/Users/syamk/Downloads/Github%20repos/aquagrow-core-api/server/routes/shopFarmers.ts) to authorized Admin roles only (removed `shop_manager` visibility of `agreementDocs`).
3. **Product Rules & Invalid/Incomplete Pricing Block ([`utils/productReadiness.ts`](file:///C:/Users/syamk/Downloads/Github%20repos/aquagrow-core-api/server/utils/productReadiness.ts)):**
   - Preserved all `15` existing `aquagrow_staging.products` without fabricating rates, HSN, GST, or opening stock.
   - Added `evaluateProductBillingReadiness` in [`services/billingService.ts`](file:///C:/Users/syamk/Downloads/Github%20repos/aquagrow-core-api/server/services/billingService.ts) & [`routes/shopOrders.ts`](file:///C:/Users/syamk/Downloads/Github%20repos/aquagrow-core-api/server/routes/shopOrders.ts), blocking billing (`422`) whenever `approvedSellingRate` is missing/non-positive (`14` SKUs), `mrp` is missing, `gstRate` is invalid, or `approvedSellingRate > mrp` (`SELLING_RATE_EXCEEDS_MRP` — blocks **`CPF-12 K-MAX`** `1500 > 900`).
   - Exposed computed `billingEligible`, `adminReviewRequired`, and `adminReviewFlags` on `serializeProduct()` (stripping `MISSING_PURCHASE_RATE` for non-financial staff) plus `GET /api/products/admin-review` in [`routes/products.ts`](file:///C:/Users/syamk/Downloads/Github%20repos/aquagrow-core-api/server/routes/products.ts), and prevented setting `approvedSellingRate > mrp` via `PUT /api/products/:id/selling-price`.

---

## 4. Post-Migration & Integration Verification Results

| Verification Check | Outcome | Details |
|---|---|---|
| `npx tsc --noEmit` | **Passed (`EXIT_CODE 0`)** | Zero TypeScript errors across `server/**/*.ts` including integration harness. |
| `npm test` (`node --import tsx --test test/*.test.ts`) | **51 passed, 0 failed, 0 skipped (`6098.89 ms`)** | Covers `phase1_security_rbac.test.ts`, `phase2a_database_foundation.test.ts`, `routes.test.ts`, `shop_erp.test.ts` (Express HTTP RBAC + in-memory transactional store harness). |
| **Live Atlas Staging Integration Suite** ([`scripts/integration-staging-tx-test.ts`](file:///C:/Users/syamk/Downloads/Github%20repos/aquagrow-core-api/server/scripts/integration-staging-tx-test.ts)) | **9 / 9 suites PASSED (`EXIT_CODE 0`)** | Isolated tenant `itest_phase2a_1796290905225` on live `aquagrow_staging` shard-0 replica set:<br>1. Verified `13` live `shoproles` + `15` preserved `products` flags & staff escalation block<br>2. Verified strict credit policy (unapproved Cash OK; Credit & Mixed blocked)<br>3. Verified `CPF-12` (`approvedSellingRate > mrp`) & unpriced SKU `422` block (`0` stock deducted)<br>4. Verified real multi-batch FEFO commit + `LedgerEntry` + COGS (`150000`) / profit (`90000`) + staff field redaction<br>5. Verified idempotency replay (`_idempotent: true`) & `409 IDEMPOTENCY_CONFLICT`<br>6. Verified **real MongoDB ACID rollback** when limit fails after FEFO write (`Product`, `Batch`, credit & invoice counts unchanged)<br>7. Verified **concurrent 2 x 6 kg contention** on `10 kg` stock -> exact `["fulfilled", "rejected"]`, `4 kg` left, `0` oversell<br>8. Verified partial recovery, resalable batch return & optional-`pondId` harvest settlement<br>9. Verified full cleanup (`baselineCounts === postCleanupCounts` across all `19` collections). |
| **Post-Migration Re-Audits (Dry-Runs)** | **Passed (`0` pending drift)** | `seed-shop-roles-staging.mjs` (`unchangedCount: 13`, `toInsertCount: 0`); `migrate-shoporders-orderid-index.mjs` (`orderIdIndexPresent: false`); `migrate-phase2a-foundation.mjs` (`0` patches remaining, `0` missing additive indexes); `opening-stock-reconciliation-report.mjs` (`15` preserved products, `0` batches). |

---

## 5. Remaining Blockers & Owner Actions Before Live Shop Billing / Production

1. **Product Catalog Completion (via future Admin Product Management UI in Phase 2B):**
   - Fix **`CPF-12` (`K -MAX`)** `mrp` (`₹900`) vs `approvedSellingRate` (`₹1,500`) mismatch (`SELLING_RATE_EXCEEDS_MRP`).
   - Set owner `approvedSellingRate` on the **14** unpriced SKUs (all currently blocked from billing).
   - Provide `purchaseRate`, `hsnCode`, confirm `gstRate` (`0%` vs tax slab), normalize `POLYCLONE`/`Polyclone` manufacturer casing, and record real opening `Batch` inventory if physical stock exists.
2. **Farmer Credit Onboarding:** All `3` existing `shopfarmers` default to `creditStatus: 'none'` (Cash/UPI/Bank enabled; Admin approval via `/api/shop/farmers/:id/credit-approval` required before Credit sales).
3. **Manual Credential & Env Checklist:** Pending manual rotations (prod DB user, `GEMINI_API_KEY`, `JWT_SECRET`/`REFRESH_TOKEN_SECRET`, Render staging env confirmation) documented in [`SHOP_ERP_SECURITY_CHECKLIST.md`](file:///c:/Users/syamk/Downloads/aquagrow-admin/SHOP_ERP_SECURITY_CHECKLIST.md) remain required before production cutover.
4. **Phase 2B Permission:** Frontend apps (`aquagrow-admin`, `aquagrow-staff`) remain untouched. **Awaiting owner approval to begin Phase 2B.**
