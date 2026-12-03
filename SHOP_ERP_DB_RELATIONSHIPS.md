# KAKATIYA AQUA NEEDS ERP — Database Relationships & Schema Architecture (Phase 2C Updated)

**Target Database:** `aquagrow_staging` (`aquagrow-cluster.k6ux81i.mongodb.net`)  
**Isolation Guarantee:** Mobile/IoT collections (`users`, `ponds`, `cultures`, `harvestrequests`, `shoporders`, `esp*`, `provider*`, `subscriptions`) are strictly isolated from Shop ERP collections.  
**Migration Governance:** Phase 2B additive indexes (`17`) are **EXECUTED & VERIFIED** on `aquagrow_staging`. Phase 2C's `4` additive indexes (`shopfarmers.farmerCode_1`, `salereturns.creditNoteNumber_1`, `daycloses.status_1_dateKey_-1`, `invoices.customerType_1_createdAt_-1`) are scripted in [`migrate-phase2c-indexes.mjs`](file:///C:/Users/syamk/Downloads/Github%20repos/aquagrow-core-api/server/scripts/migrate-phase2c-indexes.mjs) (`--dry-run` verified) and **NOT yet executed persistently** awaiting explicit owner approval.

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

### 3.2 Farmers, Billing, Cycles, DayClose & Governance (Phase 2C Extended)

| Model (`File`) | Collection | Phase 2C Fields & Integrity Constraints | Active / Planned Indexes |
|---|---|---|---|
| `ShopFarmer` ([`models/shopFarmer.ts`](file:///C:/Users/syamk/Downloads/Github%20repos/aquagrow-core-api/server/models/shopFarmer.ts)) | `shopfarmers` | `farmerCode` (`FRM-YYYY-XXXX`), `normalizedPhone`, `alternatePhone`, `creditDueDays` (default `30`), `totalCreditPaise`, `creditStatus` (`none \| pending \| approved \| suspended \| blocked \| rejected`), `creditApproval`, `agreementDocs[]`, **`chequeReferences[]`** (financial-only), `creditSuspendedReason/At/By`, `creditReactivatedAt/By` | `{ phoneNumber: 1 }` unique, `{ tenantId: 1, isActive: 1, name: 1 }`, `{ creditStatus: 1, totalCreditPaise: -1 }`; Planned Phase 2C (`--dry-run` only): `{ farmerCode: 1 }` unique sparse |
| `ShopCulture` ([`models/culture.ts`](file:///C:/Users/syamk/Downloads/Github%20repos/aquagrow-core-api/server/models/culture.ts)) | `shopculturecycles` | Optional `pondId`/`pondLabel`, `expectedHarvestDate`, `actualCompletionDate`, `status: 'active' \| 'completed' \| 'cancelled' \| 'closed'`, `cancellationReason`, `cancelledAt`, `cancelledBy`, `totalPurchasedPaise`, `totalPaidPaise`, **`totalReturnsPaise`**, `totalHarvestSettledPaise` | `{ cultureId: 1 }` unique, `{ farmerId: 1, status: 1 }`, `{ farmerId: 1, startDate: -1 }` |
| `Invoice` ([`db.ts`](file:///C:/Users/syamk/Downloads/Github%20repos/aquagrow-core-api/server/db.ts)) | `invoices` | **`customerType`** (`'shop_farmer' \| 'walk_in'`), `farmerId` (`ShopFarmer._id \| 'WALK_IN'`), **`walkInCustomer`**, `cultureId`, optional `pondId`, items with `hsnCode` & `usageInstructions`, **`customerAcknowledgement`**, paise totals/COGS/profit | `{ invoiceNumber: 1 }` unique sparse, `{ farmerId: 1, createdAt: -1 }`, `{ cultureId: 1, createdAt: -1 }`, `{ idempotencyKey: 1 }` unique sparse; Planned Phase 2C: `{ customerType: 1, createdAt: -1 }` |
| `SaleReturn` ([`models/saleReturn.ts`](file:///C:/Users/syamk/Downloads/Github%20repos/aquagrow-core-api/server/models/saleReturn.ts)) | `salereturns` | `returnNumber` (`RET-*`), **`creditNoteNumber`** (`CN-*`), **`subtotalRefundPaise`**, **`gstAdjustmentPaise`**, `refundMethod` (`Cash \| Credit Adjustment \| UPI \| Bank`), `refundStatus`, items with `hsnCode`, `taxableAdjustmentPaise`, `gstPercent`, `gstAdjustmentPaise`, `condition: 'resalable' \| 'damaged' \| 'expired'` | `{ returnNumber: 1 }` unique, `{ invoiceId: 1, createdAt: -1 }`, `{ farmerId: 1, createdAt: -1 }`, `{ idempotencyKey: 1 }` unique sparse; Planned Phase 2C: `{ creditNoteNumber: 1 }` unique sparse |
| `HarvestSettlement` ([`models/harvestSettlement.ts`](file:///C:/Users/syamk/Downloads/Github%20repos/aquagrow-core-api/server/models/harvestSettlement.ts)) | `harvestsettlements` | `settlementType: 'partial' \| 'final'`, `shopAuthorizedToHandleProceeds`, optional `pondId`, context snapshots (`medicineTotalPaise`, `feedTotalPaise`, `otherCategoryTotalPaise`, `totalPurchasedPaise`, `previousRepaymentsPaise`, `approvedReturnsPaise`), `commissionPercent`, `commissionAmountPaise`, `authorizedExpenses[]`, `totalExpensesPaise`, `netProceedsAfterChargesPaise`, `creditDeductedPaise`, `netPayableToFarmerPaise`, `remainingRecoverableCreditPaise`, `settlementPaymentStatus`, `buyerPhone`, `buyerReference` | `{ settlementNumber: 1 }` unique, `{ farmerId: 1, harvestDate: -1 }`, `{ status: 1, createdAt: -1 }`, `{ idempotencyKey: 1 }` unique sparse |
| `DayClose` ([`db.ts`](file:///C:/Users/syamk/Downloads/Github%20repos/aquagrow-core-api/server/db.ts)) | `daycloses` | `dateKey` (`YYYY-MM-DD`), stock snapshots/variances, `salesTotalPaise`, `cashTotalPaise`, `upiTotalPaise`, **`bankTotalPaise`**, `creditTotalPaise`, **`openingCashPaise`**, **`creditRecoveriesPaise`**, **`cashCreditRecoveriesPaise`**, **`cashRefundsPaise`**, **`authorizedExpensesPaise`**, **`dailyExpenses[]`**, **`expectedCashBalancePaise`**, **`actualCashBalancePaise`**, **`cashVariancePaise`**, **`status`** (`'pending' \| 'approved' \| 'rejected' \| 'reopened'`), **`reopenHistory[]`** | `{ date: 1 }` unique, `{ dateKey: 1 }`, `{ idempotencyKey: 1 }` unique sparse; Planned Phase 2C: `{ status: 1, dateKey: -1 }` |
| `LedgerEntry` ([`db.ts`](file:///C:/Users/syamk/Downloads/Github%20repos/aquagrow-core-api/server/db.ts)) | `ledgerentries` | Canonical running paise entries; Phase 2C adds `type: 'OpeningBalance'`, `direction: 'DEBIT' \| 'CREDIT'`, mandatory `reason` on manual adjustments | `{ farmerId: 1, entryDate: 1, createdAt: 1 }`, `{ cultureId: 1, entryDate: 1 }`, `{ idempotencyKey: 1 }` unique sparse |
| `WhatsAppMessage` ([`models/whatsapp.ts`](file:///C:/Users/syamk/Downloads/Github%20repos/aquagrow-core-api/server/models/whatsapp.ts)) | `whatsappmessages` | `messageType` enum extended with `'thank_you'` & `'dosage_instructions'`; Phase 2C preparation endpoints do not enqueue live outbound sends | Existing template/message indexes |
