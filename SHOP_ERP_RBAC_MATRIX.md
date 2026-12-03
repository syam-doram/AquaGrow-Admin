# KAKATIYA AQUA NEEDS ERP — RBAC Permission Matrix & Field-Level Access Control (Phase 2C Updated)

**Role Definitions Source:** [`server/constants/roles.ts`](file:///C:/Users/syamk/Downloads/Github%20repos/aquagrow-core-api/server/constants/roles.ts), [`server/models/role.ts`](file:///C:/Users/syamk/Downloads/Github%20repos/aquagrow-core-api/server/models/role.ts), [`server/middleware/auth.ts`](file:///C:/Users/syamk/Downloads/Github%20repos/aquagrow-core-api/server/middleware/auth.ts), [`server/utils/serializer.ts`](file:///C:/Users/syamk/Downloads/Github%20repos/aquagrow-core-api/server/utils/serializer.ts)  
**Staging Seeded Roles (`aquagrow_staging.shoproles`):** `13` canonical roles seeded & verified (`0` pending sync).

---

## 1. Role Tier & Boundary Summary

| Logical Tier | Role Keys | Portal / Collection | `requireAnyAdmin` | `requireFinancialAccess` | `requireErpAccess` | Confidential Financial Data Access? |
|---|---|---|---|---|---|---|
| **SHOP_ADMIN / OWNER** | `owner`, `super_admin`, `admin` | Admin (`adminusers`) or Staff (`staffusers`) | **Allow** | **Allow** | **Allow** | **Yes** (purchase/landed costs, margin % vs markup %, supplier ledgers/payments, consignment payouts, purchase expenses, inventory valuations, credit agreements) |
| **Accountant / Finance** | `finance_admin` | Admin / Staff | **Allow** | **Allow** | **Allow** | **Yes** |
| **Domain Admins** | `shop_admin`, `inventory_admin`, `sales_admin`, `operations_admin`, `support_admin`, `hr_admin`, `technical_admin` | Admin / Staff | **Allow** | **Deny (`403`)** | **Allow** | **No** — redacted by `serializer.ts`; blocked (`403`) on `/valuation`, `/expenses`, `/ledger`, `/payments`, `/consignments/settlements`, `/returns/:id/approve`, `/company/:id/purchases` |
| **SHOP_STAFF** | `shop_manager`, `billing_staff`, `stock_staff` | Staff (`staffusers`) | **Deny (`403`)** | **Deny (`403`)** | **Allow** | **No** — stripped across all serializers; blocked (`403`) on all financial/admin routes |
| **Mobile App Users** | `farmer`, `provider` | Mobile (`users`) | **Deny (`403`)** | **Deny (`403`)** | **Deny (`403`)** | **Denied (`403`) across ALL private Shop ERP & Admin AI routes** (Mobile AquaShop & IoT preserved) |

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
| `sales:return` *(also Admin)* | ✓ | ✓ | ✓ | — | ✓ | ✓ | ✓* | — | — | — | — | — |
| `sales:cancel` *(also Admin)* | ✓ | ✓ | ✓ | — | ✓ | — | — | — | — | — | — | — |
| `purchases:view` | ✓ | ✓ | ✓ | ✓ | — | ✓ | ✓ | — | ✓ | — | — | — |
| `purchases:create` *(also Admin)* | ✓ | ✓ | — | ✓ | — | ✓ | — | — | — | — | — | — |
| `purchases:receive` | ✓ | ✓ | — | ✓ | — | ✓ | ✓ | — | ✓ | — | — | — |
| `purchases:expenses` *(also Financial)* | ✓ | ✓* | ✓ | — | — | — | — | — | — | — | — | — |
| `purchases:rates:view` *(also Financial)* | ✓ | ✓* | ✓ | — | — | — | — | — | — | — | — | — |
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
| `staff:manage` *(also Admin)* | ✓ | ✓ | — | — | — | ✓ | — | — | — | — | ✓ | — |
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
| `PurchaseOrder` (`serializePurchaseOrder`) | `subtotalPaise`, `itemDiscountTotalPaise`, `orderDiscountPercent`, `orderDiscountPaise`, `gstTotalPaise`, `allocatedExpenseTotalPaise`, `totalExpectedAmount*`, `totalReceivedAmount*`, `totalLandedCostPaise`, `creditNoteAdjustedPaise`, `paidAmount*`, `balancePaise`, `paymentStatus`, `paymentTermsDays`, `companyDealId`, nested supplier financial fields (`gstin`, `bankDetails`, etc.), and `items[]` (`rate*`, `taxBasis`, `discount*`, `taxableAmountPaise`, `gst*`, `totalAmount*`) | `FINANCIAL_AUTHORIZED_ROLES` |
| `GoodsReceipt` (`serializeGoodsReceipt`) | `totalExpectedCostPaise`, `items[].unitCostPaise`, `items[].landedCostPaise`, `items[].purchaseRatePaise` | `FINANCIAL_AUTHORIZED_ROLES` |
| `PurchaseExpense` (`serializePurchaseExpense`) | `amount`, `amountPaise`, `paymentMethod`, `referenceNumber`, `attachmentUrl` | `FINANCIAL_AUTHORIZED_ROLES` |
| `Receipt` (`serializeReceipt`) | `purchaseCostDetails`, `attachmentUrl` | `FINANCIAL_AUTHORIZED_ROLES` |
| `Supplier` (`serializeSupplier`) | `gstin`, `notes`, `email`, `bankDetails`, `creditLimitPaise`, `outstandingPayablePaise`, `paymentTermsDays` | `FINANCIAL_AUTHORIZED_ROLES` |
| `SupplierReturn` (`serializeSupplierReturn`) | `creditNoteNumber`, `creditNoteDate`, `totalCreditAmountPaise`, `totalCreditAmount`, `refundAmountPaise`, `adjustedPayablePaise`, `items[].unitCostPaise`, `items[].lineCreditPaise` | `FINANCIAL_AUTHORIZED_ROLES` |
| `CompanyMaster` (`serializeCompanyMaster`) | `bankDetails`, `gstin`, `licenses`, `enforceFarmerCreditApproval`, `defaultCreditLimitPaise`, `paymentTermsDays`, `notes`, `supplierIds` | `FINANCIAL_AUTHORIZED_ROLES` |
| `CompanyDeal` (`serializeCompanyDeal`) | Strips `rules.discountPercent`, `rules.discountAmountPaise`, `rules.consignmentCommissionPercent`, `rules.settlementTerms` (keeps operational `productIds`, `buyQty`, `freeQty`, `minOrderQty`) | `FINANCIAL_AUTHORIZED_ROLES` |
| `Invoice` (`serializeInvoice`) | `grossProfitPaise`, `costOfGoodsPaise`, `marginPercent`, `items[].costSnapshotPaise`, `items[].unitCostPaise`, `items[].batchAllocations[].unitCostPaise` | `FINANCIAL_AUTHORIZED_ROLES` |
| `ShopFarmer` (`serializeShopFarmer`) | `chequeReferences[]` stripped for **all** non-financial roles (`sales_admin`, `operations_admin`, `shop_manager`, `billing_staff`, `stock_staff`); `notes`, `email`, `agreementDocs[]`, `creditSuspendedReason`, `linkedMobileUserId` stripped for non-admin staff (and credit balances hidden without `farmers:credit:manage` / `finance:ledger:view`) | `chequeReferences[]`: `FINANCIAL_AUTHORIZED_ROLES` only; extended profile: `FINANCIAL_AUTHORIZED_ROLES` + `sales_admin` / `operations_admin` |

---

## 4. Verified Restricted Routes (`403` Verified Against Unauthorized Admin, Staff & Mobile)

- **Shop Staff (`billing_staff`, `stock_staff`, `shop_manager`) denied HTTP `403` on:**
  - Phase 2B financial/procurement routes: `/api/shop/inventory/valuation`, `/api/purchase-orders/:id/expenses*`, `/api/suppliers/:id/ledger`, `/api/suppliers/:id/payments`, `/api/suppliers/consignments/settlements`, `/api/suppliers/returns/:returnId/approve`, `/api/shop/company/:id/purchases`, `POST /api/shop/company`, `PUT /api/shop/company/:id`.
  - Phase 2C admin/financial routes: `GET /api/shop/reports/sales-periods`, `/farmer-credit`, `/staff-performance`, `/profit-by-product`, `GET /api/shop/farmers/:id/agreements`, `GET/POST /api/shop/farmers/:id/cheques`, `POST /api/shop/farmers/:id/credit-suspend`, `POST /api/shop/farmers/:id/opening-balance`, `POST /api/shop/farmers/:id/adjustments`, `GET /api/harvests/settlements/:id/statement`, `POST /api/shop/dayclose/:id/reopen`.
- **Non-financial Domain Admins (e.g., `sales_admin`) denied HTTP `403` on:**
  - `GET /api/shop/reports/profit-by-product`, `POST /api/shop/farmers/:id/credit-approval`, `GET/POST /api/shop/farmers/:id/cheques`, `POST /api/shop/farmers/:id/opening-balance`, `POST /api/shop/farmers/:id/adjustments`, `POST /api/shop/farmers/:id/credit-suspend`.
- **Mobile `farmer` / `provider` denied HTTP `403` on:** All private Shop ERP & Admin AI routes (`/api/shop/inventory/*`, `/api/shop/company/*`, `/api/purchase-orders/*`, `/api/suppliers/*`, `/api/shop/farmers/*`, `/api/shop/cultures/*`, `/api/shop/ledger/*`, `/api/shop/reports/*`, `/api/shop/whatsapp/prepare/*`).
