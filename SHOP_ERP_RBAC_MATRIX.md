# KAKATIYA AQUA NEEDS ERP — RBAC Permission Matrix & Field-Level Access Control (Phase 2A)

**Role Definitions Source:** [`server/constants/roles.ts`](file:///C:/Users/syamk/Downloads/Github%20repos/aquagrow-core-api/server/constants/roles.ts), [`server/models/role.ts`](file:///C:/Users/syamk/Downloads/Github%20repos/aquagrow-core-api/server/models/role.ts), [`server/middleware/auth.ts`](file:///C:/Users/syamk/Downloads/Github%20repos/aquagrow-core-api/server/middleware/auth.ts), [`server/utils/serializer.ts`](file:///C:/Users/syamk/Downloads/Github%20repos/aquagrow-core-api/server/utils/serializer.ts)  
**Staging Role Seeder (`--dry-run` verified; 13 canonical roles, 0 currently in `aquagrow_staging.shoproles`):** [`server/scripts/seed-shop-roles-staging.mjs`](file:///C:/Users/syamk/Downloads/Github%20repos/aquagrow-core-api/server/scripts/seed-shop-roles-staging.mjs)

---

## 1. Role Tier & Boundary Summary

| Logical Tier | Role Keys | Login Portal / Collection | `requireAnyAdmin` | `requireFinancialAccess` | `requireErpAccess` | Confidential Financial Data Access? |
|---|---|---|---|---|---|---|
| **SHOP_ADMIN / OWNER** | `owner`, `super_admin`, `admin` | Admin (`adminusers`) or Staff (`staffusers`) | **Allow** | **Allow** | **Allow** | **Yes** (purchase rates, supplier discounts/ledgers, invoice COGS/profit, farmer credit agreements) |
| **Accountant / Finance** | `finance_admin` | Admin / Staff | **Allow** | **Allow** | **Allow** | **Yes** (financial reports, profit margins, PO rates, supplier payments, farmer credit approvals) |
| **Domain Admins** | `shop_admin`, `inventory_admin`, `sales_admin`, `operations_admin`, `support_admin`, `hr_admin`, `technical_admin` | Admin / Staff | **Allow** | **Deny (`403`)** | **Allow** | **No** — redacted by `serializer.ts` (`purchaseRate*`, `landedCost*`, `costOfGoodsPaise`, `grossProfitPaise`, supplier `gstin`/`bankDetails`) |
| **SHOP_STAFF** | `shop_manager`, `billing_staff`, `stock_staff` | Staff (`staffusers`) | **Deny (`403`)** | **Deny (`403`)** | **Allow** | **No** — strictly stripped from all responses; blocked on `/reports/*`, `/suppliers/:id/ledger`, `/suppliers/:id/payments`, `/harvests/settlements`, `/farmers/:id/credit-approval`, `/farmers/:id/agreements` |
| **Mobile App Users** | `farmer`, `provider` | Mobile (`users`) | **Deny (`403`)** | **Deny (`403`)** | **Deny (`403`)** | **Denied (`403`) across ALL private Shop ERP & Admin AI routes** (Mobile AquaShop `/api/shop/orders` & IoT routes remain intact) |

---

## 2. Granular Permission Matrix (All 34 System Permissions × 13 Canonical Roles)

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
| `sales:return` *(also requires Admin)* | ✓ | ✓ | ✓ | — | ✓ | ✓ | ✓* | — | — | — | — | — |
| `sales:cancel` *(also requires Admin)* | ✓ | ✓ | ✓ | — | ✓ | — | — | — | — | — | — | — |
| `purchases:view` | ✓ | ✓ | ✓ | ✓ | — | ✓ | ✓ | — | ✓ | — | — | — |
| `purchases:create` *(also requires Admin)* | ✓ | ✓ | — | ✓ | — | ✓ | — | — | — | — | — | — |
| `purchases:receive` | ✓ | ✓ | — | ✓ | — | ✓ | ✓ | — | ✓ | — | — | — |
| `purchases:expenses` *(also Financial)* | ✓ | ✓* | ✓ | — | — | — | — | — | — | — | — | — |
| `purchases:rates:view` *(also Financial)* | ✓ | ✓* | ✓ | — | — | — | — | — | — | — | — | — |
| `farmers:view` | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | — | ✓ | — | — |
| `farmers:create` | ✓ | ✓ | — | — | ✓ | ✓ | ✓ | ✓ | — | — | — | — |
| `farmers:edit` *(also requires Admin)* | ✓ | ✓ | — | — | ✓ | ✓ | ✓* | — | — | — | — | — |
| `farmers:credit:manage` *(approval also Financial+Admin)* | ✓ | ✓ | ✓ | — | ✓ | ✓ | ✓ | ✓ | — | — | — | — |
| `cultures:manage` | ✓ | ✓ | ✓ | — | ✓ | ✓ | ✓ | ✓ | — | — | — | — |
| `orders:view` | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | — | — |
| `orders:manage` | ✓ | ✓ | — | ✓ | ✓ | ✓ | ✓ | — | — | — | — | — |
| `dayclose:submit` | ✓ | ✓ | — | ✓ | — | ✓ | ✓ | ✓ | ✓ | — | — | — |
| `dayclose:approve` *(also requires Admin)* | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | — | — | — | — | — | — |
| `harvests:submit` | ✓ | ✓ | — | — | — | ✓ | ✓ | — | — | — | — | — |
| `harvests:review` *(also requires Admin)* | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | — | — | — | — | — | — |
| `finance:ledger:view` | ✓ | ✓ | ✓ | — | ✓ | ✓ | ✓ | ✓ | — | — | — | — |
| `finance:reports:view` *(also requires Admin)* | ✓ | ✓ | ✓ | — | ✓ | ✓ | — | — | — | — | — | — |
| `finance:profit:view` *(also Financial)* | ✓ | ✓* | ✓ | — | — | — | — | — | — | — | — | — |
| `staff:manage` *(also requires Admin)* | ✓ | ✓ | — | — | — | ✓ | — | — | — | — | ✓ | — |
| `roles:manage` *(SuperAdmin / Owner only)* | ✓ | — | — | — | — | — | — | — | — | — | — | — |
| `audit:view` *(also requires Admin)* | ✓ | ✓ | ✓ | — | — | — | — | — | — | — | — | ✓ |
| `whatsapp:manage` *(also requires Admin)* | ✓ | ✓ | — | — | ✓ | ✓ | — | — | — | — | — | — |

*\*Note: Even if a non-financial role holds a granular key like `shop_manager` holding `sales:return` or `shop_admin` holding `purchases:rates:view`, route-level `requireAnyAdmin` / `requireFinancialAccess` defense-in-depth middleware still blocks financial/owner-only actions (`403`) unless the caller is in `ADMIN_ROLES` / `FINANCIAL_AUTHORIZED_ROLES`.*

---

## 3. Server-Side Field Redaction Enforcement (`serializer.ts`)

| Entity / Response | Fields Stripped for Non-Financial Staff Roles | Allowed Roles |
|---|---|---|
| `Product` | `purchaseRate`, `purchaseRatePaise`, `rateTaxBasis`, `totalPurchaseCost`, `totalPurchaseCostPaise`, `landedCostPerUnit`, `landedCostPerUnitPaise`, `discountAmount`, `discountAmountPaise`, `discountPercentage`, `gstAmount`, `gstAmountPaise` | `FINANCIAL_AUTHORIZED_ROLES` (`owner`, `super_admin`, `finance_admin`, `admin`) |
| `Batch` | `unitCost`, `unitCostPaise`, `purchaseRate`, `purchaseRatePaise`, `landedCost`, `landedCostPaise`, `gst`, `gstPaise`, `supplierId` | `FINANCIAL_AUTHORIZED_ROLES` |
| `Receipt` | `purchaseCostDetails` (`purchaseCost*`, `taxAmount*`, `transportCharges*`, `totalEffectiveCost*`), `attachmentUrl` | `FINANCIAL_AUTHORIZED_ROLES` |
| `GoodsReceipt` | `totalExpectedCostPaise`, `items[].unitCostPaise`, `items[].landedCostPaise`, `items[].purchaseRatePaise` | `FINANCIAL_AUTHORIZED_ROLES` |
| `PurchaseOrder` | `totalExpectedAmount*`, `totalReceivedAmount*`, `paidAmount*`, `balancePaise`, `items[].rate*`, `items[].discount*`, `items[].gst*`, `items[].taxAmountPaise`, `items[].totalAmount*` | `FINANCIAL_AUTHORIZED_ROLES` |
| `Supplier` | `gstin`, `notes`, `email`, `bankDetails`, `creditLimitPaise`, `outstandingPayablePaise` | `FINANCIAL_AUTHORIZED_ROLES` |
| `Invoice` | `costOfGoodsPaise`, `grossProfitPaise`, `marginPercent`, `items[].costSnapshotPaise`, `items[].unitCostPaise`, `items[].purchaseRatePaise`, `items[].landedCostPaise`, `items[].grossProfitPaise`, `items[].batchAllocations[].unitCostPaise` | `FINANCIAL_AUTHORIZED_ROLES` |
| `CompanyMaster` | `bankDetails`, `gstin`, `licenses`, `enforceFarmerCreditApproval`, `defaultCreditLimitPaise` | `FINANCIAL_AUTHORIZED_ROLES` |
| `ShopFarmer` | `notes`, `email`, `agreementDocs[]` (`creditApproval` details beyond status/limit), plus `totalCredit*` / `creditLimit*` unless credit/ledger permission held | Financial + authorized Admin roles (`sales_admin` / `operations_admin`); ALL staff (`shop_manager`, `billing_staff`, `stock_staff`) strictly stripped of `agreementDocs[]` & private `notes` |
