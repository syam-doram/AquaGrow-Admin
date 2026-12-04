# KAKATIYA AQUA NEEDS ERP — RBAC Permission Matrix & Field-Level Access Control (Phase 3B Updated)

**Role Definitions Source:** [`server/constants/roles.ts`](file:///C:/Users/syamk/Downloads/Github%20repos/aquagrow-core-api/server/constants/roles.ts), [`server/models/role.ts`](file:///C:/Users/syamk/Downloads/Github%20repos/aquagrow-core-api/server/models/role.ts), [`server/middleware/auth.ts`](file:///C:/Users/syamk/Downloads/Github%20repos/aquagrow-core-api/server/middleware/auth.ts), [`server/utils/serializer.ts`](file:///C:/Users/syamk/Downloads/Github%20repos/aquagrow-core-api/server/utils/serializer.ts), [`server/routes/roles.ts`](file:///C:/Users/syamk/Downloads/Github%20repos/aquagrow-core-api/server/routes/roles.ts)  
**Staging Roles (`aquagrow_staging.shoproles`):** `13` canonical roles baseline (`--dry-run` verified in `migrate-phase3b-foundation.mjs`; persistent Phase 3B permission expansion to `40` keys awaits Owner approval; runtime `resolveRolePermissions()` in `middleware/auth.ts` safely resolves canonical defaults + custom `ShopRole` documents).

---

## 1. Role Tier & Boundary Summary

| Logical Tier | Role Keys | Portal / Collection | `requireAnyAdmin` | `requireFinancialAccess` | `requireErpAccess` | Confidential Financial Data Access? |
|---|---|---|---|---|---|---|
| **SHOP_ADMIN / OWNER** | `owner`, `super_admin`, `admin` | Admin (`adminusers`) or Staff (`staffusers`) | **Allow** | **Allow** | **Allow** | **Yes** (purchase/landed costs, margin % & markup %, supplier ledgers/payments, consignment payouts, PO expenses, general expenses, payroll/advances, inventory valuations, credit agreements, cheque security) |
| **Accountant / Finance** | `finance_admin` | Admin / Staff | **Allow** | **Allow** | **Allow** | **Yes** (full financial, general expenses, and payroll processing; no `roles:manage`) |
| **Domain Admins** | `shop_admin`, `inventory_admin`, `sales_admin`, `operations_admin`, `support_admin`, `hr_admin`, `technical_admin` | Admin / Staff | **Allow** | **Deny (`403`)** | **Allow** | **No** — redacted by `serializer.ts`; blocked (`403`) on `/valuation`, `/expenses`, `/ledger`, `/payments`, `/consignments/settlements`, `/returns/:id/approve`, `/company/:id/purchases`, `/shop/payroll*`, `/shop/expenses*`, `/shop/reports/profit*`, `/shop/reports/operating-profit` |
| **SHOP_STAFF** | `shop_manager`, `billing_staff`, `stock_staff` | Staff (`staffusers`) | **Deny (`403`)** | **Deny (`403`)** | **Allow** | **No** — stripped across all serializers; blocked (`403`) on financial/admin routes |
| **Custom Dynamic Roles** | Admin-created slugs in `ShopRole` | Admin / Staff | Based on `ShopRole` (`!=='farmer' && !=='provider'`) | **Deny (`403`)** unless in `FINANCIAL_AUTHORIZED_ROLES` | **Allow** (via `checkCustomErpRole`) | Resolved live from `ShopRole.permissions` with non-financial redaction intact unless explicitly financial |
| **Mobile App Users** | `farmer`, `provider` | Mobile (`users`) | **Deny (`403`)** | **Deny (`403`)** | **Deny (`403`)** | **Denied (`403`) across ALL private Shop ERP & Admin AI routes** (Mobile AquaShop & IoT preserved) |

---

## 2. Granular Permission Matrix (All 40 System Permissions × 13 Canonical Roles)

*Phase 3B expands `ALL_SYSTEM_PERMISSIONS` from `34` to `40` by adding `purchases:logistics:manage`, `finance:expenses:manage`, `attendance:view`, `attendance:manage`, `payroll:view`, and `payroll:manage`.*

| Permission Key | `owner` / `super_admin` / `admin` | `shop_admin` | `finance_admin` | `inventory_admin` | `sales_admin` | `operations_admin` | `shop_manager` | `billing_staff` | `stock_staff` | `support_admin` | `hr_admin` | `technical_admin` |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| `products:view` | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | — | — | — |
| `products:create` | ✓ | ✓ | — | ✓ | — | ✓ | ✓ | — | — | — | — | — |
| `products:edit` | ✓ | ✓ | — | ✓ | — | ✓ | ✓ | — | — | — | — | — |
| `products:delete` | ✓ | ✓ | — | — | — | — | — | — | — | — | — | — |
| `products:rates:view` *(confidential)* | ✓ | ✓* | ✓ | — | — | — | — | — | — | — | — | — |
| `products:pricing:manage` | ✓ | ✓ | ✓ | ✓ | — | — | — | — | — | — | — | — |
| `sales:view` | ✓ | ✓ | ✓ | — | ✓ | ✓ | ✓ | ✓ | — | — | — | — |
| `sales:create` | ✓ | ✓ | — | — | ✓ | ✓ | ✓ | ✓ | — | — | — | — |
| `sales:discount:override` | ✓ | ✓ | — | — | ✓ | — | — | — | — | — | — | — |
| `sales:return` *(also Admin)* | ✓ | ✓ | ✓ | — | ✓ | ✓ | ✓* | — | — | — | — | — |
| `sales:cancel` *(also Admin)* | ✓ | ✓ | ✓ | — | ✓ | — | — | — | — | — | — | — |
| `purchases:view` | ✓ | ✓ | ✓ | ✓ | — | ✓ | ✓ | — | ✓ | — | — | — |
| `purchases:create` *(also Admin)* | ✓ | ✓ | — | ✓ | — | ✓ | — | — | — | — | — | — |
| `purchases:receive` | ✓ | ✓ | — | ✓ | — | ✓ | ✓ | — | ✓ | — | — | — |
| `purchases:expenses` *(also Financial)* | ✓ | ✓* | ✓ | — | — | — | — | — | — | — | — | — |
| `purchases:rates:view` *(also Financial)* | ✓ | ✓* | ✓ | — | — | — | — | — | — | — | — | — |
| `purchases:logistics:manage` *(Phase 3B)* | ✓ | ✓ | — | ✓ | — | ✓ | ✓ | — | ✓ | — | — | — |
| `farmers:view` | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | — | ✓ | — | — |
| `farmers:create` | ✓ | ✓ | — | — | ✓ | ✓ | ✓ | ✓ | — | — | — | — |
| `farmers:edit` *(also Admin)* | ✓ | ✓ | — | — | ✓ | ✓ | ✓* | — | — | — | — | — |
| `farmers:credit:manage` *(approval also Financial+Admin)* | ✓ | ✓ | ✓ | — | ✓ | ✓ | ✓ | ✓ | — | — | — | — |
| `cultures:manage` | ✓ | ✓ | ✓ | — | ✓ | ✓ | ✓ | ✓ | — | — | — | — |
| `orders:view` | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | — | — |
| `orders:manage` | ✓ | ✓ | — | ✓ | ✓ | ✓ | ✓ | — | — | — | — | — |
| `dayclose:submit` | ✓ | ✓ | — | ✓ | — | ✓ | ✓ | ✓ | ✓ | — | — | — |
| `dayclose:approve` *(also Admin)* | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | — | — | — | — | — | — |
| `harvests:submit` | ✓ | ✓ | — | — | — | ✓ | ✓ | — | — | — | — | — |
| `harvests:review` *(also Admin)* | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | — | — | — | — | — | — |
| `finance:ledger:view` | ✓ | ✓ | ✓ | — | ✓ | ✓ | ✓ | ✓ | — | — | — | — |
| `finance:reports:view` *(also Admin)* | ✓ | ✓ | ✓ | — | ✓ | ✓ | — | — | — | — | — | — |
| `finance:profit:view` *(also Financial)* | ✓ | ✓* | ✓ | — | — | — | — | — | — | — | — | — |
| `finance:expenses:manage` *(Phase 3B)* | ✓ | ✓* | ✓ | — | — | — | — | — | — | — | — | — |
| `staff:manage` *(also Admin)* | ✓ | ✓ | — | — | — | ✓ | — | — | — | — | ✓ | — |
| `attendance:view` *(Phase 3B)* | ✓ | ✓ | ✓ | — | — | ✓ | ✓ | — | — | — | ✓ | — |
| `attendance:manage` *(Phase 3B)* | ✓ | ✓ | — | — | — | ✓ | — | — | — | — | ✓ | — |
| `payroll:view` *(also Financial, Phase 3B)* | ✓ | ✓* | ✓ | — | — | — | — | — | — | — | — | — |
| `payroll:manage` *(also Financial, Phase 3B)* | ✓ | ✓* | ✓ | — | — | — | — | — | — | — | — | — |
| `roles:manage` *(SuperAdmin / Owner only)* | ✓ | — | — | — | — | — | — | — | — | — | — | — |
| `audit:view` *(also Admin)* | ✓ | ✓ | ✓ | — | — | — | — | — | — | — | — | ✓ |
| `whatsapp:manage` *(also Admin)* | ✓ | ✓ | — | — | ✓ | ✓ | — | — | — | — | — | — |

*\*Defense-in-depth middleware (`requireAnyAdmin` / `requireFinancialAccess`) rejects confidential or admin-only endpoints with HTTP `403` even if a non-financial role carries a granular key.*

---

## 3. Complete Server-Side Field Redaction Matrix (`serializer.ts`)

| Entity / Response | Fields Stripped / Redacted for Non-Financial Roles | Financial-Authorized Roles |
|---|---|---|
| `Product` (`serializeProduct`) | `purchaseRate`, `purchaseRatePaise`, `rateTaxBasis`, `totalPurchaseCost`, `totalPurchaseCostPaise`, `landedCostPerUnit`, `landedCostPerUnitPaise`, `discountAmount`, `discountAmountPaise`, `discountPercentage`, `gstAmount`, `gstAmountPaise`, `preferredSupplierId`, `supplierIds`, `grossProfitPaise`, `profitMarginPercent`, `markupPercent`, `adminReviewFlags` filter removes `'MISSING_PURCHASE_RATE'` | `owner`, `super_admin`, `finance_admin`, `admin` |
| `Batch` (`serializeBatch`) | `unitCost`, `unitCostPaise`, `purchaseRate`, `purchaseRatePaise`, `landedCost`, `landedCostPaise`, `gst`, `gstPaise`, `supplierId`, `allocatedExpensePaise`, `allocationMethod` | `FINANCIAL_AUTHORIZED_ROLES` |
| `StockMovement` (`serializeStockMovement`) | `unitCostPaise` | `FINANCIAL_AUTHORIZED_ROLES` |
| `PurchaseOrder` & `/calendar`, `/daily/:date` | `subtotalPaise`, `itemDiscountTotalPaise`, `orderDiscountPercent`, `orderDiscountPaise`, `gstTotalPaise`, `allocatedExpenseTotalPaise`, `totalExpectedAmount*`, `totalReceivedAmount*`, `totalLandedCostPaise`, `creditNoteAdjustedPaise`, `paidAmount*`, `balancePaise`, `paymentStatus`, `paymentTermsDays`, `companyDealId`, `transportExpensesPaise`, nested supplier financial fields (`gstin`, `bankDetails`), and `items[]` rates | `FINANCIAL_AUTHORIZED_ROLES` |
| `PurchaseShipment` (`serializePurchaseShipment`) | Operational logistics only (`ownership`, `vehicleType`, `vehicleNumber`, `driverName`, `driverPhone`, loading/unloading locations, stages). Freight/fuel/loading/unloading **cost** entry on `POST/PUT /:id/logistics` blocked `403` for non-financial roles | Logistics: `purchases:logistics:manage`; Cost entry: `FINANCIAL_AUTHORIZED_ROLES` |
| `GoodsReceipt` (`serializeGoodsReceipt`) | `totalExpectedCostPaise`, `items[].unitCostPaise`, `items[].landedCostPaise`, `items[].purchaseRatePaise` | `FINANCIAL_AUTHORIZED_ROLES` |
| `PurchaseExpense` (`serializePurchaseExpense`) | `amount`, `amountPaise`, `paymentMethod`, `referenceNumber`, `attachmentUrl` | `FINANCIAL_AUTHORIZED_ROLES` |
| `Receipt` (`serializeReceipt`) | `purchaseCostDetails`, `attachmentUrl` | `FINANCIAL_AUTHORIZED_ROLES` |
| `Supplier` (`serializeSupplier`) | `gstin`, `notes`, `email`, `bankDetails`, `creditLimitPaise`, `outstandingPayablePaise`, `paymentTermsDays` | `FINANCIAL_AUTHORIZED_ROLES` |
| `SupplierReturn` (`serializeSupplierReturn`) | `creditNoteNumber`, `creditNoteDate`, `totalCreditAmountPaise`, `totalCreditAmount`, `refundAmountPaise`, `adjustedPayablePaise`, `items[].unitCostPaise`, `items[].lineCreditPaise` | `FINANCIAL_AUTHORIZED_ROLES` |
| `CompanyMaster` (`serializeCompanyMaster`) | `bankDetails`, `gstin`, `licenses`, `enforceFarmerCreditApproval`, `defaultCreditLimitPaise`, `paymentTermsDays`, `notes`, `supplierIds` | `FINANCIAL_AUTHORIZED_ROLES` |
| `CompanyDeal` (`serializeCompanyDeal`) | Strips `rules.discountPercent`, `rules.discountAmountPaise`, `rules.consignmentCommissionPercent`, `rules.settlementTerms` (keeps operational `productIds`, `buyQty`, `freeQty`, `minOrderQty`) | `FINANCIAL_AUTHORIZED_ROLES` |
| `Invoice` (`serializeInvoice`) | `grossProfitPaise`, `costOfGoodsPaise`, `marginPercent`, `items[].costSnapshotPaise`, `items[].unitCostPaise`, `items[].batchAllocations[].unitCostPaise` | `FINANCIAL_AUTHORIZED_ROLES` |
| `ShopFarmer` (`serializeShopFarmer`) | `chequeReferences[]` stripped for **all** non-financial roles (`sales_admin`, `operations_admin`, `shop_manager`, `billing_staff`, `stock_staff`); `notes`, `email`, `agreementDocs[]`, `creditSuspendedReason`, `linkedMobileUserId` stripped for non-admin staff (and credit balances hidden without `farmers:credit:manage` / `finance:ledger:view`) | `chequeReferences[]`: `FINANCIAL_AUTHORIZED_ROLES` only; extended profile: `FINANCIAL_AUTHORIZED_ROLES` + `sales_admin` / `operations_admin` |
| `DashboardSummary` (`routes/dashboard.ts`) | `todaySales*`, `monthSales*`, `paymentMix` omitted unless `sales:view` / `finance:reports:view`; `monthCollectionsPaise`, `monthReturnsPaise` omitted unless `sales:view` / `finance:ledger:view` / `finance:reports:view`; `totalReceivablesPaise` omitted unless `finance:ledger:view`; `todayProfitPaise`, `inventoryValuationPaise`, `supplierPayablesPaise`, `monthGeneralExpensesPaise`, `monthSalaryAccruedPaise`, `outstandingSalaryPayablePaise` gated to financial permissions (`403`-safe `null`) | Financial & sales KPIs mapped directly to server-verified `permissions` |

---

## 4. Verified Restricted Routes & Role Governance Safety (`403` Verified)

- **Shop Staff (`billing_staff`, `stock_staff`, `shop_manager`) denied HTTP `403` on:**
  - All Phase 2B/2C financial & admin routes (`/api/shop/inventory/valuation`, `/api/purchase-orders/:id/expenses*`, `/api/suppliers/:id/ledger`, `/api/suppliers/:id/payments`, `/api/suppliers/consignments/settlements`, `/api/suppliers/returns/:returnId/approve`, `/api/shop/company/:id/purchases`, `POST /api/shop/company`, `GET /api/shop/reports/*`, `/api/shop/farmers/:id/cheques`, `/credit-suspend`, `/opening-balance`, `/adjustments`, `GET /api/harvests/settlements/:id/statement`, `POST /api/shop/dayclose/:id/reopen`).
  - Phase 3B routes: all `/api/shop/payroll*`, `/api/shop/expenses*` (`POST /` only allowed as `pending` if holding `dayclose:create`), `/api/shop/reports/operating-profit`, cost fields in `POST/PUT /api/purchase-orders/:id/logistics`, and all `/api/shop/roles` mutations.
- **Non-Financial Domain Admins (`inventory_admin`, `sales_admin`, `hr_admin`, etc.) denied HTTP `403` on:**
  - `GET /api/shop/reports/profit-by-product`, `GET /api/shop/reports/operating-profit`, `GET/POST /api/shop/payroll*`, `GET/POST /api/shop/expenses*`, `GET/POST /api/shop/farmers/:id/cheques`, `POST /api/purchase-orders/:id/logistics` transport cost payloads.
  - Note: `hr_admin` holds `staff:manage`, `attendance:view`, `attendance:manage` and is strictly denied (`403`) on `/api/shop/payroll*`, `/api/shop/expenses*`, `/api/shop/sales*`, and `/api/shop/reports/*`.
- **RBAC Role Mutation & Escalation Guards (`routes/roles.ts`):**
  - `POST /api/shop/roles`, `PUT /api/shop/roles/:id`, `PUT /api/shop/roles/users/:id/roles` require `requireAnyAdmin` + `requirePermission('roles:manage')`.
  - Unknown permission strings rejected `400 INVALID_PERMISSIONS`; canonical system role key deletion/renaming blocked.
  - Assigning roles to oneself rejected **`403 SELF_ROLE_CHANGE_FORBIDDEN`**.
  - Assigning `owner` / `super_admin` by non-owner caller rejected **`403 OWNER_ESCALATION_FORBIDDEN`**.
  - Unknown target role key rejected **`400 INVALID_ROLE_KEY`**.
- **Mobile `farmer` / `provider` denied HTTP `403` on:** All private Shop ERP, HRMS, Expense, Role & Admin AI routes.

---

## 5. Phase 3B Admin UI Routes, Navigation & Financial Gating (`aquagrow-admin`)

Frontend RBAC mirror & UI route gating live in [`src/erp/rbac/erpPermissions.ts`](file:///c:/Users/syamk/Downloads/aquagrow-admin/src/erp/rbac/erpPermissions.ts), [`src/erp/layouts/ErpLayout.tsx`](file:///c:/Users/syamk/Downloads/aquagrow-admin/src/erp/layouts/ErpLayout.tsx), and [`src/App.tsx`](file:///c:/Users/syamk/Downloads/aquagrow-admin/src/App.tsx). **Backend middleware & serializers remain authoritative.**

| Enforcement Layer | Phase 3B Behavior Verified |
|---|---|
| **Financial-Only Permission Gate (`FINANCIAL_ONLY_PERMISSIONS`)** | `hasErpPermission(role, perm)` returns `false` on `'products:rates:view'`, `'purchases:rates:view'`, `'purchases:expenses'`, `'finance:profit:view'`, `'finance:expenses:manage'`, `'payroll:view'`, and `'payroll:manage'` whenever `!isFinancialRole(role)` — matching backend `requireFinancialAccess` even for `shop_admin`. |
| **Phase 3B Route Guards (`ERP_ROUTE_RULES`)** | Covers all `23` ERP routes including `/erp/sales-calendar` (`sales:view`), `/erp/purchase-calendar` (`purchases:view`), `/erp/expenses` (`requireFinancial` + `finance:expenses:manage`), `/erp/attendance` (`attendance:view`), and `/erp/payroll` (`requireFinancial` + `payroll:view`). |
| **Dashboard & Farmer Detail Leak-Free Gating** | `ErpDashboardPage` hides monthly revenue & daily sales trend chart for roles lacking `sales:view`/`finance:reports:view` (replacing `₹0.00` ambiguity with a restricted card). `ErpFarmerDetailPage` gates secondary `agreements`, `cheques`, and `audit` calls on user permissions so `inventory_admin` triggers `0` spurious `403` console errors. |
| **Role Editor & User Role Matrix (`roles:manage`)** | `ErpStaffPage` (`RBAC Roles` tab) exposes `Create Custom Role` (40 permissions), `Assign Role to User` across both `staffusers` and `adminusers`, and `Role Audit` inspector strictly to `isSuperAdminRole` (`owner` / `super_admin` / `admin`) + `roles:manage`. |
