# KAKATIYA AQUA NEEDS ERP — Phase 2A Completion Report (Database Foundation)

**Date:** `2026-12-03`  
**Scope Completed:** **Phase 2A & Staging Database Finalization** (Normalized MongoDB schemas, integer-paise calculation engine, transactional FEFO inventory/billing/procurement/settlement services, strict farmer credit policy & invalid product pricing guards, field-level redaction, RBAC & anti-escalation hardening, executed staging migrations/role-seeding/index drop, opening-stock audit, and `51` unit/route tests + `9` live Atlas transaction/rollback/concurrency integration suites).  
**Excluded Per Owner Rules:** **Zero** frontend UI changes (`aquagrow-staff` preserved untouched; `aquagrow-admin` contains documentation deliverables only), **zero** production (`aquagrow`) or `test` DB access, **zero** fabricated inventory/rates, **zero** deployments.

See full migration execution logs, before/after collection counts, rollback definitions, and real MongoDB integration test results in [`SHOP_ERP_PHASE2A_MIGRATION_RESULT.md`](file:///c:/Users/syamk/Downloads/aquagrow-admin/SHOP_ERP_PHASE2A_MIGRATION_RESULT.md).

---

## 1. Environment, Branches & Staging Verification Summary

| Target | Branch / Status | Verified Details |
|---|---|---|
| `aquagrow-core-api` | `feat/shop-erp-phase2a` (branched cleanly from `feat/shop-erp-phase1`) | `npx tsc --noEmit` exits `0`; `npm test` (`51/51` passed); real Atlas integration suite (`9/9` passed). |
| `aquagrow-admin` | `feat/shop-erp-phase2a` (branched cleanly from `feat/shop-erp-phase1`) | Phase 2A deliverables & migration result docs only (`src/` untouched). |
| `aquagrow-staff` | `feat/shop-erp-phase1` (preserved completely untouched) | Uncommitted Phase 1 client hardening preserved; zero files modified. |
| Staging Database | `aquagrow_staging` (`aquagrow_staging_user`) | `readWrite` isolated exclusively to `aquagrow_staging`. Migrations executed cleanly (`59` -> `72` docs across `63` -> `68` cols, `+13` seeded roles). |
| Render Staging Health | `https://aquagrow-core-api-staging.onrender.com/api/health` | Responded HTTP `200`: `{"status":"ok","farmerDb":1,"providerDb":1}`. |

---

## 2. Architecture & Changed Files (`aquagrow-core-api/server`)

### 2.1 Core Utilities
- [`utils/money.ts`](file:///C:/Users/syamk/Downloads/Github%20repos/aquagrow-core-api/server/utils/money.ts): Decimal-string-safe `toPaise`, `toPaiseOptional`, `fromPaise`, `sumPaise`, `multiplyRatePaiseByQty` (`BigInt` rounding), `applyDiscountPercentPaise`, `computeLinePricingPaise` (inclusive/exclusive GST), `allocateProRataPaise` (zero-remainder loss expense distribution).
- [`utils/transaction.ts`](file:///C:/Users/syamk/Downloads/Github%20repos/aquagrow-core-api/server/utils/transaction.ts): `withTransaction()` wrapper using replica-set majority read/write concern and automatic rollback on exception.
- [`utils/unitConversion.ts`](file:///C:/Users/syamk/Downloads/Github%20repos/aquagrow-core-api/server/utils/unitConversion.ts): Case-safe base unit & metric conversion (`kg <-> g`, `L <-> ml`, pack/bag normalization).
- [`utils/auditLog.ts`](file:///C:/Users/syamk/Downloads/Github%20repos/aquagrow-core-api/server/utils/auditLog.ts): Immutable `AuditLog` with optional transactional `session` support & compound query indexes.
- [`utils/serializer.ts`](file:///C:/Users/syamk/Downloads/Github%20repos/aquagrow-core-api/server/utils/serializer.ts) & [`utils/productReadiness.ts`](file:///C:/Users/syamk/Downloads/Github%20repos/aquagrow-core-api/server/utils/productReadiness.ts): Extended role-based redaction covering `Product` (with `billingEligible` / `adminReviewFlags`), `Batch`, `Receipt`, `GoodsReceipt`, `PurchaseOrder`, `Supplier`, `Invoice` (`costOfGoodsPaise`, `grossProfitPaise`, item `costSnapshotPaise`, `batchAllocations[].unitCostPaise`), and `ShopFarmer` (restricting `agreementDocs` & private `notes` strictly to authorized Admins). Also hardened privilege-escalation checks in [`controllers/staffController.ts`](file:///C:/Users/syamk/Downloads/Github%20repos/aquagrow-core-api/server/controllers/staffController.ts).

### 2.2 New & Extended Mongoose Models
- **New Models:**
  - [`models/companyMaster.ts`](file:///C:/Users/syamk/Downloads/Github%20repos/aquagrow-core-api/server/models/companyMaster.ts) (`companymasters`)
  - [`models/sequenceCounter.ts`](file:///C:/Users/syamk/Downloads/Github%20repos/aquagrow-core-api/server/models/sequenceCounter.ts) (`sequencecounters`)
  - [`models/supplierPayment.ts`](file:///C:/Users/syamk/Downloads/Github%20repos/aquagrow-core-api/server/models/supplierPayment.ts) (`supplierpayments`)
  - [`models/harvestSettlement.ts`](file:///C:/Users/syamk/Downloads/Github%20repos/aquagrow-core-api/server/models/harvestSettlement.ts) (`harvestsettlements`, **`pondId` optional**)
- **Extended Models (Dual Integer Paise + Indexes + Constraints):**
  - [`models/supplier.ts`](file:///C:/Users/syamk/Downloads/Github%20repos/aquagrow-core-api/server/models/supplier.ts), [`models/shopFarmer.ts`](file:///C:/Users/syamk/Downloads/Github%20repos/aquagrow-core-api/server/models/shopFarmer.ts) (`creditApproval`, `agreementDocs[]`, `normalizedPhone`), [`models/culture.ts`](file:///C:/Users/syamk/Downloads/Github%20repos/aquagrow-core-api/server/models/culture.ts) (`pondId` optional, multiple active cycles), [`models/purchaseOrder.ts`](file:///C:/Users/syamk/Downloads/Github%20repos/aquagrow-core-api/server/models/purchaseOrder.ts), [`models/goodsReceipt.ts`](file:///C:/Users/syamk/Downloads/Github%20repos/aquagrow-core-api/server/models/goodsReceipt.ts), [`models/purchaseExpense.ts`](file:///C:/Users/syamk/Downloads/Github%20repos/aquagrow-core-api/server/models/purchaseExpense.ts), [`models/saleReturn.ts`](file:///C:/Users/syamk/Downloads/Github%20repos/aquagrow-core-api/server/models/saleReturn.ts), [`models/stockMovement.ts`](file:///C:/Users/syamk/Downloads/Github%20repos/aquagrow-core-api/server/models/stockMovement.ts), [`models/order.ts`](file:///C:/Users/syamk/Downloads/Github%20repos/aquagrow-core-api/server/models/order.ts) (`ShopErpOrder` on `shoperporders` strictly separate from Mobile `ShopOrder` on `shoporders`).
- **Extended ERP Section Only in [`db.ts`](file:///C:/Users/syamk/Downloads/Github%20repos/aquagrow-core-api/server/db.ts#L543-L885):**
  - Mobile `User`, `Pond`, `Subscription`, `Culture`, `Esp*`, and `ShopOrder` (`shoporders`) remain untouched.
  - Extended `Product`, `Batch` (FEFO compound index), `Receipt`, `Invoice` (`*Paise`, `batchAllocations[]`, COGS/profit snapshot), `Payment` (optional `invoiceId` + `allocations[]` mixed splits + `invoiceAllocations[]`), `DayClose`, `LedgerEntry` (`farmerId`, `direction`, `amountPaise`, optional `ShopCulture` ref), `DiscountNote`, and `HarvestDraft` (`pondId` optional).

### 2.3 Transactional Core Services & Wired Routes
- **Services:** [`services/erpErrors.ts`](file:///C:/Users/syamk/Downloads/Github%20repos/aquagrow-core-api/server/services/erpErrors.ts), [`services/sequenceService.ts`](file:///C:/Users/syamk/Downloads/Github%20repos/aquagrow-core-api/server/services/sequenceService.ts), [`services/inventoryService.ts`](file:///C:/Users/syamk/Downloads/Github%20repos/aquagrow-core-api/server/services/inventoryService.ts), [`services/farmerCreditService.ts`](file:///C:/Users/syamk/Downloads/Github%20repos/aquagrow-core-api/server/services/farmerCreditService.ts), [`services/billingService.ts`](file:///C:/Users/syamk/Downloads/Github%20repos/aquagrow-core-api/server/services/billingService.ts), [`services/procurementService.ts`](file:///C:/Users/syamk/Downloads/Github%20repos/aquagrow-core-api/server/services/procurementService.ts), [`services/harvestSettlementService.ts`](file:///C:/Users/syamk/Downloads/Github%20repos/aquagrow-core-api/server/services/harvestSettlementService.ts).
- **Routes Updated / Added:** [`routes/company.ts`](file:///C:/Users/syamk/Downloads/Github%20repos/aquagrow-core-api/server/routes/company.ts) (mounted in [`index.ts`](file:///C:/Users/syamk/Downloads/Github%20repos/aquagrow-core-api/server/index.ts#L39-L139)), [`routes/products.ts`](file:///C:/Users/syamk/Downloads/Github%20repos/aquagrow-core-api/server/routes/products.ts), [`routes/sales.ts`](file:///C:/Users/syamk/Downloads/Github%20repos/aquagrow-core-api/server/routes/sales.ts), [`routes/invoices.ts`](file:///C:/Users/syamk/Downloads/Github%20repos/aquagrow-core-api/server/routes/invoices.ts), [`routes/shopFarmers.ts`](file:///C:/Users/syamk/Downloads/Github%20repos/aquagrow-core-api/server/routes/shopFarmers.ts), [`routes/shopCultures.ts`](file:///C:/Users/syamk/Downloads/Github%20repos/aquagrow-core-api/server/routes/shopCultures.ts), [`routes/ledger.ts`](file:///C:/Users/syamk/Downloads/Github%20repos/aquagrow-core-api/server/routes/ledger.ts), [`routes/purchaseOrders.ts`](file:///C:/Users/syamk/Downloads/Github%20repos/aquagrow-core-api/server/routes/purchaseOrders.ts), [`routes/receipts.ts`](file:///C:/Users/syamk/Downloads/Github%20repos/aquagrow-core-api/server/routes/receipts.ts), [`routes/suppliers.ts`](file:///C:/Users/syamk/Downloads/Github%20repos/aquagrow-core-api/server/routes/suppliers.ts), [`routes/harvests.ts`](file:///C:/Users/syamk/Downloads/Github%20repos/aquagrow-core-api/server/routes/harvests.ts), [`routes/dayclose.ts`](file:///C:/Users/syamk/Downloads/Github%20repos/aquagrow-core-api/server/routes/dayclose.ts), [`routes/shopOrders.ts`](file:///C:/Users/syamk/Downloads/Github%20repos/aquagrow-core-api/server/routes/shopOrders.ts), [`routes/reports.ts`](file:///C:/Users/syamk/Downloads/Github%20repos/aquagrow-core-api/server/routes/reports.ts), [`routes/dashboard.ts`](file:///C:/Users/syamk/Downloads/Github%20repos/aquagrow-core-api/server/routes/dashboard.ts).

### 2.4 Scripts & Documentation Deliverables
- **Scripts (`aquagrow-core-api/server/scripts/`):**
  - [`capture-staging-snapshot.mjs`](file:///C:/Users/syamk/Downloads/Github%20repos/aquagrow-core-api/server/scripts/capture-staging-snapshot.mjs) (non-mutating SHA-256 snapshot & metadata/index exporter)
  - [`migrate-shoporders-orderid-index.mjs`](file:///C:/Users/syamk/Downloads/Github%20repos/aquagrow-core-api/server/scripts/migrate-shoporders-orderid-index.mjs) (executed: dropped legacy `orderId_1` + verified absent + rollback command documented)
  - [`seed-shop-roles-staging.mjs`](file:///C:/Users/syamk/Downloads/Github%20repos/aquagrow-core-api/server/scripts/seed-shop-roles-staging.mjs) (executed: seeded all `13` canonical roles idempotently)
  - [`opening-stock-reconciliation-report.mjs`](file:///C:/Users/syamk/Downloads/Github%20repos/aquagrow-core-api/server/scripts/opening-stock-reconciliation-report.mjs) (non-mutating product/batch completeness audit)
  - [`migrate-phase2a-foundation.mjs`](file:///C:/Users/syamk/Downloads/Github%20repos/aquagrow-core-api/server/scripts/migrate-phase2a-foundation.mjs) (executed: additive paise/phone/creditStatus/creditApproval backfill + `25` additive indexes + SHA-256 snapshot & `--rollback`)
  - [`integration-staging-tx-test.ts`](file:///C:/Users/syamk/Downloads/Github%20repos/aquagrow-core-api/server/scripts/integration-staging-tx-test.ts) (live Atlas `aquagrow_staging` transaction commit, ACID rollback, idempotency, concurrency & credit/pricing integration suite)
- **Documentation (`aquagrow-admin/`):**
  - [`SHOP_ERP_DB_RELATIONSHIPS.md`](file:///c:/Users/syamk/Downloads/aquagrow-admin/SHOP_ERP_DB_RELATIONSHIPS.md)
  - [`SHOP_ERP_OPENING_STOCK_REPORT.md`](file:///c:/Users/syamk/Downloads/aquagrow-admin/SHOP_ERP_OPENING_STOCK_REPORT.md)
  - [`SHOP_ERP_RBAC_MATRIX.md`](file:///c:/Users/syamk/Downloads/aquagrow-admin/SHOP_ERP_RBAC_MATRIX.md)
  - [`SHOP_ERP_API_CONTRACT.md`](file:///c:/Users/syamk/Downloads/aquagrow-admin/SHOP_ERP_API_CONTRACT.md)
  - [`SHOP_ERP_PHASE2A_MIGRATION_RESULT.md`](file:///c:/Users/syamk/Downloads/aquagrow-admin/SHOP_ERP_PHASE2A_MIGRATION_RESULT.md)
  - [`SHOP_ERP_PHASE2A_REPORT.md`](file:///c:/Users/syamk/Downloads/aquagrow-admin/SHOP_ERP_PHASE2A_REPORT.md) (this report)

---

## 3. Verification Results (Run After Final Edits)

### 3.1 Code & Unit / Integration Tests
| Check | Scope | Result |
|---|---|---|
| `npx tsc --noEmit` (`aquagrow-core-api/server`) | Full TypeScript static type-check | **Passed (`EXIT_CODE 0`, 0 errors)** |
| `npm test` (`node --import tsx --test test/*.test.ts`) | [`phase1_security_rbac.test.ts`](file:///C:/Users/syamk/Downloads/Github%20repos/aquagrow-core-api/server/test/phase1_security_rbac.test.ts), [`phase2a_database_foundation.test.ts`](file:///C:/Users/syamk/Downloads/Github%20repos/aquagrow-core-api/server/test/phase2a_database_foundation.test.ts), [`routes.test.ts`](file:///C:/Users/syamk/Downloads/Github%20repos/aquagrow-core-api/server/test/routes.test.ts), [`shop_erp.test.ts`](file:///C:/Users/syamk/Downloads/Github%20repos/aquagrow-core-api/server/test/shop_erp.test.ts) | **51 passed, 0 failed, 0 skipped (`EXIT_CODE 0`, `6098.89 ms`)**. |
| `node --import tsx scripts/integration-staging-tx-test.ts` | Live `aquagrow_staging` replica set ACID commit, rollback, idempotency & concurrency suite | **9 / 9 suites PASSED (`EXIT_CODE 0`)**; isolated tenant `itest_phase2a_1796290905225`; baseline === postCleanup counts across `19` collections. |

### 3.2 Executed Staging Migrations & Post-Migration Audits (`aquagrow_staging`)
| Script Run | Executed? | Live Findings Observed (`2026-12-03`) |
|---|---|---|
| `migrate-shoporders-orderid-index.mjs --execute` | **Yes (`DROPPED_ORDERID_1_OK`)** | Dropped legacy non-sparse `orderId_1`; post-audit confirmed `orderIdIndexPresent: false`, `0` docs lost, mobile indexes preserved. |
| `seed-shop-roles-staging.mjs --execute` | **Yes (`upsertedCount: 13`)** | Seeded all `13` canonical roles; post-audit confirmed `existingCount: 13`, `toInsertCount: 0`, `toSyncCount: 0`. |
| `opening-stock-reconciliation-report.mjs` | **No (`NON_MUTATING_AUDIT`)** | `15` `products` (`stockQuantity: 0`), `0` `batches`; `15/15` missing `purchaseRate` & `hsnCode`; `14/15` missing `approvedSellingRate`; `CPF-12` (`approvedSellingRate: 1500 > mrp: 900`) blocked from billing (`422`) & flagged; `POLYCLONE` vs `Polyclone` casing split. |
| `migrate-phase2a-foundation.mjs --execute` | **Yes (`15` products, `3` farmers, `1` supplier, `25` indexes)** | Applied additive `*Paise`, `normalizedPhone`, `creditStatus: 'none'`, `creditApproval` defaults + `25` additive indexes with SHA-256 snapshot; post-audit shows `0` pending patches or missing indexes. |

---

## 4. Remaining Blockers & Owner Decisions Before Phase 2B

1. **Completed Staging Execution (Phase 2A Finalized):**
   - `shoporders.orderId_1` dropped cleanly (`DROPPED_ORDERID_1_OK`).
   - All `13` canonical roles seeded in `aquagrow_staging.shoproles`.
   - `15` products, `3` farmers, `1` supplier & `25` additive indexes migrated with pre/post SHA-256 snapshots.
   - Strict default farmer credit approval (`enforceFarmerCreditApproval: true` + `farmerCreditService` strict default) and product invalid/incomplete pricing billing guards enabled.
2. **Owner Catalog & Opening Stock Sign-Off ([`SHOP_ERP_OPENING_STOCK_REPORT.md`](file:///c:/Users/syamk/Downloads/aquagrow-admin/SHOP_ERP_OPENING_STOCK_REPORT.md)):**
   - Approve selling prices on the **14** unpriced SKUs and clarify **`CPF-12` (`K -MAX`)** (`mrp: 900` vs `approvedSellingRate: 1500` — bag vs `/kg`) via the future Phase 2B Admin Product Management UI.
   - Supply real opening batch numbers, expiry dates, physical quantities, `hsnCode`, GST slabs, and purchase rates if physical stock exists.
3. **Identified Risks & Mitigations:**
   - **Windows Local Backend SRV DNS (`server/db.ts`):** Direct `npm start` on Windows hosts with `127.0.0.1` loopback DNS still needs external DNS forwarder or shard host fallback (staging scripts already apply this cleanly).
   - **Frontend Schema/Route Mismatches Deferred to Phase 2B:** Existing `aquagrow-admin` & `aquagrow-staff` pages still call Phase 1 paths/payloads noted in `SHOP_ERP_API_CONTRACT.md` Section 6 (e.g. `/farmers` in Staff Portal instead of `/shop/farmers`; PO modal missing supplier selection / expense & GRN UI; Product Management pricing/tax UI).
   - **Pending Credential Rotations:** Production `syamkdoram_db_user`, `GEMINI_API_KEY`, `JWT_SECRET`/`REFRESH_TOKEN_SECRET`, seeded account resets, and Render `aquagrow-core-api-staging` env confirmation from [`SHOP_ERP_SECURITY_CHECKLIST.md`](file:///c:/Users/syamk/Downloads/aquagrow-admin/SHOP_ERP_SECURITY_CHECKLIST.md) remain pending manual completion before production cutover.

**Phase 2A & Staging Migrations Complete. Awaiting owner approval before beginning Phase 2B.**
