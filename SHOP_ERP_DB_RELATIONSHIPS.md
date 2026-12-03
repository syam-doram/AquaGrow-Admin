# KAKATIYA AQUA NEEDS ERP — Database Relationships & Schema Architecture (Phase 2B Updated)

**Target Database:** `aquagrow_staging` (`aquagrow-cluster.k6ux81i.mongodb.net`)  
**Isolation Guarantee:** Mobile/IoT collections (`users`, `ponds`, `cultures`, `harvestrequests`, `shoporders`, `esp*`, `provider*`, `subscriptions`) are strictly isolated from Shop ERP collections.  
**Migration Governance:** New Phase 2B collections (`companydeals`, `consignmentsettlements`, `supplierreturns`) and `17` additive indexes are scripted in [`migrate-phase2b-indexes.mjs`](file:///C:/Users/syamk/Downloads/Github%20repos/aquagrow-core-api/server/scripts/migrate-phase2b-indexes.mjs) (`--dry-run` verified) and **NOT yet executed persistently** awaiting explicit owner approval.

---

## 1. Entity Relationship Diagram (Phase 2B Extended)

```mermaid
erDiagram
    COMPANYMASTER["CompanyMaster (companymasters)"] ||--o{ PRODUCT["Product (products)"] : "companyId / brandId"
    COMPANYMASTER ||--o{ COMPANYDEAL["CompanyDeal (companydeals)"] : "companyId"
    COMPANYMASTER ||--o{ PURCHASEORDER["PurchaseOrder (purchaseorders)"] : "companyId"
    SUPPLIER["Supplier (suppliers)"] ||--o{ COMPANYDEAL : "supplierId"
    SUPPLIER ||--o{ PURCHASEORDER : "supplierId"
    SUPPLIER ||--o{ SUPPLIERPAYMENT["SupplierPayment (supplierpayments)"] : "supplierId"
    SUPPLIER ||--o{ SUPPLIERRETURN["SupplierReturn (supplierreturns)"] : "supplierId"
    SUPPLIER ||--o{ CONSIGNMENTSETTLEMENT["ConsignmentSettlement (consignmentsettlements)"] : "supplierId"
    SUPPLIER ||--o{ BATCH["Batch (batches)"] : "supplierId"

    COMPANYDEAL ||--o{ PURCHASEORDER : "optional companyDealId"
    COMPANYDEAL ||--o{ BATCH : "optional companyDealId"
    PURCHASEORDER ||--o{ GOODSRECEIPT["GoodsReceipt (goodsreceipts)"] : "purchaseOrderId"
    PURCHASEORDER ||--o{ PURCHASEEXPENSE["PurchaseExpense (purchaseexpenses)"] : "purchaseOrderId"
    PURCHASEORDER ||--o{ SUPPLIERRETURN : "optional purchaseOrderId"
    PURCHASEORDER ||--o{ SUPPLIERPAYMENT : "purchaseOrderId / poAllocations"

    PRODUCT ||--o{ BATCH : "productId"
    PRODUCT ||--o{ STOCKMOVEMENT["StockMovement (stockmovements)"] : "productId"
    BATCH ||--o{ STOCKMOVEMENT : "optional batchId"
    BATCH ||--o{ CONSIGNMENTSETTLEMENT : "items[].batchId"
    BATCH ||--o{ SUPPLIERRETURN : "items[].batchId"
    GOODSRECEIPT ||--o{ BATCH : "goodsReceiptId"
    RECEIPT["Receipt (receipts)"] ||--o{ BATCH : "receiptId"

    SHOPFARMER["ShopFarmer (shopfarmers)"] ||--o{ SHOPCULTURE["ShopCulture (shopculturecycles)"] : "farmerId"
    SHOPFARMER ||--o{ INVOICE["Invoice (invoices)"] : "farmerId"
    SHOPFARMER ||--o{ PAYMENT["Payment (payments)"] : "farmerId"
    SHOPFARMER ||--o{ LEDGERENTRY["LedgerEntry (ledgerentries)"] : "farmerId"
    SHOPFARMER ||--o{ SALERETURN["SaleReturn (salereturns)"] : "farmerId"
    SHOPFARMER ||--o{ SHOPERPORDER["ShopErpOrder (shoperporders)"] : "farmerId"
    SHOPFARMER ||--o{ HARVESTSETTLEMENT["HarvestSettlement (harvestsettlements)"] : "farmerId"
```

---

## 2. Mobile / IoT Domain Separation Boundary

| Domain | Collections | Ownership / Rules |
|---|---|---|
| **Mobile App & Pond / IoT (Untouched)** | `users`, `ponds`, `cultures`, `harvestrequests`, `shoporders` (`ShopOrder`), `esp*`, `feedlogs`, `medicinelogs`, `waterlogs`, `aeratorlogs`, `soplogs`, `subscriptions`, `provider*` | Owned exclusively by AquaGrow mobile app & IoT firmware. Preserved at exact Phase 2A baseline counts (`users: 1`, `ponds: 2`, `shoporders: 0`). |
| **Shop ERP Domain (`tenantId: 'shop'`)** | `companymasters`, `companydeals` *(Phase 2B)*, `suppliers`, `supplierpayments`, `supplierreturns` *(Phase 2B)*, `consignmentsettlements` *(Phase 2B)*, `products`, `batches`, `purchaseorders`, `goodsreceipts`, `purchaseexpenses`, `receipts`, `stockmovements`, `shopfarmers`, `shopculturecycles`, `invoices`, `payments`, `ledgerentries`, `salereturns`, `shoperporders`, `harvestdrafts`, `harvestsettlements`, `daycloses`, `shoproles`, `staffusers`, `sequencecounters`, `auditlogs` | Protected by `requireErpAccess` + `ShopRole` + field serializers. All financial arithmetic uses integer paise (`*Paise`) inside `withTransaction()`. |

---

## 3. Canonical Normalized Schemas & Phase 2B Additions

### 3.1 Company, Suppliers, Procurement & Returns
| Model (`File`) | Collection | Key Phase 2B Relations & Constraints | Planned / Active Indexes |
|---|---|---|---|
| `CompanyMaster` ([`models/companyMaster.ts`](file:///C:/Users/syamk/Downloads/Github%20repos/aquagrow-core-api/server/models/companyMaster.ts)) | `companymasters` | `recordType: 'shop_entity' \| 'manufacturer' \| 'brand' \| 'distributor'`, `parentCompanyId`, `contactPersons[]`, `supplierIds[]`, `paymentTermsDays`, `licenses[]`, `bankDetails` | `{ code: 1 }` unique sparse, `{ tenantId: 1, recordType: 1, isActive: 1 }` |
| `CompanyDeal` ([`models/companyDeal.ts`](file:///C:/Users/syamk/Downloads/Github%20repos/aquagrow-core-api/server/models/companyDeal.ts)) *(New)* | `companydeals` | `dealType: 'promotional_scheme' \| 'consignment' \| 'volume_rebate' \| 'price_support'`, `companyId -> CompanyMaster`, `supplierId -> Supplier`, `rules` (`buyQty`, `freeQty`, `minOrderQty`, `discountPercent`, `discountAmountPaise`, `consignmentCommissionPercent`, `settlementTerms`) | Planned in `migrate-phase2b-indexes.mjs`: `{ code: 1 }` unique sparse, `{ tenantId: 1, status: 1, dealType: 1 }`, `{ supplierId: 1, status: 1 }`, `{ companyId: 1 }` |
| `Supplier` ([`models/supplier.ts`](file:///C:/Users/syamk/Downloads/Github%20repos/aquagrow-core-api/server/models/supplier.ts)) | `suppliers` | `supplierType` (`manufacturer \| distributor \| wholesaler \| consignment_partner`), `companyIds[] -> CompanyMaster`, `contactPersons[]`, `city`, `state`, `pincode`, `outstandingPayablePaise` | `{ code: 1 }` unique sparse, `{ phoneNumber: 1 }`, `{ gstin: 1 }` sparse, `{ isActive: 1, name: 1 }` |
| `Product` ([`db.ts`](file:///C:/Users/syamk/Downloads/Github%20repos/aquagrow-core-api/server/db.ts)) | `products` | Categories include `Probiotic`, `Disinfectant`, `IoT`; `subcategory`, `brandId`, `preferredSupplierId`, `supplierIds[]`, `unitConversions[]`, **`taxClassificationStatus`** (`'unverified' \| 'taxable' \| 'exempt' \| 'nil_rated' \| 'zero_rated'`), **`taxVerified`**, `defaultScheme`, `isReturnable`, `returnPolicyNotes` | `{ code: 1 }` unique, `{ tenantId: 1, isActive: 1, category: 1, name: 1 }` |
| `Batch` ([`db.ts`](file:///C:/Users/syamk/Downloads/Github%20repos/aquagrow-core-api/server/db.ts)) | `batches` | `ownershipType: 'owned' \| 'consignment'`, `companyDealId`, `manufactureDate`, `expiryDate`, `mrp`/`mrpPaise`, `freeQuantity`, `rejectedQuantity`, `soldQuantity`, `settledQuantity`, `returnedQuantity`, `allocatedExpensePaise`, `allocationMethod` | `{ productId: 1, batchNumber: 1 }` unique, FEFO index, `{ expiryDate: 1, status: 1 }`; Planned Phase 2B: `{ productId: 1, ownershipType: 1, status: 1, availableQuantity: 1 }` |
| `PurchaseOrder` ([`models/purchaseOrder.ts`](file:///C:/Users/syamk/Downloads/Github%20repos/aquagrow-core-api/server/models/purchaseOrder.ts)) | `purchaseorders` | Lifecycle: `DRAFT \| APPROVED \| ORDERED \| DISPATCHED \| PARTIALLY_RECEIVED \| RECEIVED \| CLOSED \| CANCELLED` (+ legacy aliases), `companyId`, `companyDealId`, `purchaseType` (`owned \| consignment`), `paymentType` (`cash \| credit`), `freeQty`, `rejectedQty`, `schemeDescription`, `totalLandedCostPaise`, `creditNoteAdjustedPaise`, `balancePaise` | `{ poNumber: 1 }` unique sparse, `{ idempotencyKey: 1 }` unique sparse; Planned Phase 2B: `{ tenantId: 1, status: 1, createdAt: -1 }`, `{ supplierId: 1, status: 1 }` |
| `GoodsReceipt` ([`models/goodsReceipt.ts`](file:///C:/Users/syamk/Downloads/Github%20repos/aquagrow-core-api/server/models/goodsReceipt.ts)) | `goodsreceipts` | `ownershipType: 'owned' \| 'consignment'`, `companyId`, `supplierInvoiceDate`, `items[].freeAcceptedQty`, `items[].rejectedQty`, `items[].manufactureDate`, `items[].mrpPaise` | `{ receiptNumber: 1 }` unique sparse; Planned Phase 2B: `{ purchaseOrderId: 1, createdAt: -1 }`, `{ idempotencyKey: 1 }` unique sparse |
| `PurchaseExpense` ([`models/purchaseExpense.ts`](file:///C:/Users/syamk/Downloads/Github%20repos/aquagrow-core-api/server/models/purchaseExpense.ts)) | `purchaseexpenses` | `category`: `transport \| truck_rent \| own_vehicle_fuel \| vehicle_rental \| loading \| unloading \| labour \| other`; `paymentMethod`, `referenceNumber`, `paidBy`, `allocatedToBatches`, `allocationMethod`, `allocatedAt`, `allocatedBy`, `allocatedBatchIds[]` | `{ idempotencyKey: 1 }` unique sparse; Planned Phase 2B: `{ purchaseOrderId: 1, createdAt: -1 }` |
| `SupplierPayment` ([`models/supplierPayment.ts`](file:///C:/Users/syamk/Downloads/Github%20repos/aquagrow-core-api/server/models/supplierPayment.ts)) | `supplierpayments` | `paymentNumber` (`SPAY-*`), `supplierId`, `poAllocations[]` (`purchaseOrderId`, `allocatedAmountPaise`, `allocatedAmount`) | `{ paymentNumber: 1 }` unique sparse, `{ idempotencyKey: 1 }` unique sparse, `{ supplierId: 1, paidAt: -1 }` |
| `ConsignmentSettlement` ([`models/consignmentSettlement.ts`](file:///C:/Users/syamk/Downloads/Github%20repos/aquagrow-core-api/server/models/consignmentSettlement.ts)) *(New)* | `consignmentsettlements` | `settlementNumber` (`CSET-*`), `supplierId`, `companyId`, `companyDealId`, `items[].batchId`, `settledQty <= soldQuantity - settledQuantity`, `supplierPaymentId -> SupplierPayment` | Planned Phase 2B: `{ settlementNumber: 1 }` unique, `{ supplierId: 1, settlementDate: -1 }`, `{ idempotencyKey: 1 }` unique sparse |
| `SupplierReturn` ([`models/supplierReturn.ts`](file:///C:/Users/syamk/Downloads/Github%20repos/aquagrow-core-api/server/models/supplierReturn.ts)) *(New)* | `supplierreturns` | `returnNumber` (`SRET-*`), `reasonCategory` (`expired \| damaged \| unsold_returnable \| unsold_consignment \| defective \| other`), `stockPool: 'sellable' \| 'damaged'`, `creditNoteNumber`, `adjustedPayablePaise`, `refundAmountPaise` | Planned Phase 2B: `{ returnNumber: 1 }` unique, `{ supplierId: 1, createdAt: -1 }`, `{ idempotencyKey: 1 }` unique sparse, `{ status: 1 }` |
| `StockMovement` ([`models/stockMovement.ts`](file:///C:/Users/syamk/Downloads/Github%20repos/aquagrow-core-api/server/models/stockMovement.ts)) | `stockmovements` | Immutable ledger with Phase 2B reasons (`supplier_return`, `damage_writeoff`, `audit_correction`, `consignment_settlement`), `referenceType` (`SupplierReturn`, `ConsignmentSettlement`, `OpeningStock`, etc.), `balanceBefore`, `balanceAfter`, `unitCostPaise` | `{ productId: 1, createdAt: -1 }`, `{ batchId: 1, createdAt: -1 }`, `{ referenceId: 1, referenceType: 1 }`, `{ idempotencyKey: 1 }` unique sparse |

### 3.2 Farmers, Billing, Cycles, DayClose & Governance
Retained unchanged from Phase 2A across `ShopFarmer`, `ShopCulture`, `Invoice`, `Payment`, `LedgerEntry`, `SaleReturn`, `ShopErpOrder`, `HarvestDraft`, `HarvestSettlement`, `DayClose`, `SequenceCounter`, `ShopRole`, `StaffUser`, and `AuditLog`.
