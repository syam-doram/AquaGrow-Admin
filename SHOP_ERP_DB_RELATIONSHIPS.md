# KAKATIYA AQUA NEEDS ERP — Database Relationships & Schema Architecture (Phase 2A)

**Target Database:** `aquagrow_staging` (`aquagrow-cluster.k6ux81i.mongodb.net`)  
**Isolation Guarantee:** Mobile/IoT collections (`users`, `ponds`, `cultures`, `shoporders`, `esp*`, `provider*`, `subscriptions`) are strictly isolated from Shop ERP collections (`shopfarmers`, `shopculturecycles`, `shoperporders`, etc.).

---

## 1. Entity Relationship Diagram

```mermaid
erDiagram
    COMPANYMASTER["CompanyMaster (companymasters)"] ||--o{ PRODUCT["Product (products)"] : "optional companyId"
    SUPPLIER["Supplier (suppliers)"] ||--o{ PURCHASEORDER["PurchaseOrder (purchaseorders)"] : "supplierId"
    SUPPLIER ||--o{ SUPPLIERPAYMENT["SupplierPayment (supplierpayments)"] : "supplierId"
    SUPPLIER ||--o{ BATCH["Batch (batches)"] : "optional supplierId"

    PURCHASEORDER ||--o{ GOODSRECEIPT["GoodsReceipt (goodsreceipts)"] : "purchaseOrderId"
    PURCHASEORDER ||--o{ PURCHASEEXPENSE["PurchaseExpense (purchaseexpenses)"] : "purchaseOrderId"
    PURCHASEORDER ||--o{ SUPPLIERPAYMENT["SupplierPayment (supplierpayments)"] : "optional purchaseOrderId"

    PRODUCT ||--o{ BATCH["Batch (batches)"] : "productId"
    PRODUCT ||--o{ STOCKMOVEMENT["StockMovement (stockmovements)"] : "productId"
    BATCH ||--o{ STOCKMOVEMENT["StockMovement (stockmovements)"] : "optional batchId"
    GOODSRECEIPT ||--o{ BATCH : "goodsReceiptId"
    RECEIPT["Receipt (receipts)"] ||--o{ BATCH : "receiptId"

    SHOPFARMER["ShopFarmer (shopfarmers)"] ||--o{ SHOPCULTURE["ShopCulture (shopculturecycles)"] : "farmerId"
    SHOPFARMER ||--o{ INVOICE["Invoice (invoices)"] : "farmerId"
    SHOPFARMER ||--o{ PAYMENT["Payment (payments)"] : "farmerId"
    SHOPFARMER ||--o{ LEDGERENTRY["LedgerEntry (ledgerentries)"] : "farmerId"
    SHOPFARMER ||--o{ SALERETURN["SaleReturn (salereturns)"] : "farmerId"
    SHOPFARMER ||--o{ SHOPERPORDER["ShopErpOrder (shoperporders)"] : "farmerId"
    SHOPFARMER ||--o{ HARVESTDRAFT["HarvestDraft (harvestdrafts)"] : "farmerId"
    SHOPFARMER ||--o{ HARVESTSETTLEMENT["HarvestSettlement (harvestsettlements)"] : "farmerId"

    SHOPCULTURE ||--o{ INVOICE : "optional cultureId"
    SHOPCULTURE ||--o{ LEDGERENTRY : "optional cultureId"
    SHOPCULTURE ||--o{ HARVESTSETTLEMENT : "optional cultureId"
    INVOICE ||--o{ PAYMENT : "optional invoiceId / invoiceAllocations"
    INVOICE ||--o{ SALERETURN : "invoiceId"
    HARVESTDRAFT ||--o| HARVESTSETTLEMENT : "settlementId"
```

---

## 2. Mobile / IoT Domain Separation Boundary

| Domain | Collections | Ownership / Rules |
|---|---|---|
| **Mobile App & Pond / IoT (Untouched)** | `users`, `ponds`, `cultures`, `harvestrequests`, `shoporders` (`ShopOrder`), `espdevices`, `espsensorreadings`, `espcommands`, `espheartbeats`, `espdiscoverqueue`, `feedlogs`, `medicinelogs`, `waterlogs`, `aeratorlogs`, `soplogs`, `subscriptions`, `provider*` | Owned exclusively by AquaGrow mobile app & IoT firmware. Never altered by Shop ERP services. Mobile AquaShop stays on `shoporders`. |
| **Shop ERP Domain (`tenantId: 'shop'`)** | `companymasters`, `suppliers`, `supplierpayments`, `products`, `batches`, `purchaseorders`, `goodsreceipts`, `purchaseexpenses`, `receipts`, `stockmovements`, `shopfarmers`, `shopculturecycles`, `invoices`, `payments`, `ledgerentries`, `salereturns`, `shoperporders` (`ShopErpOrder`), `harvestdrafts`, `harvestsettlements`, `daycloses`, `shoproles`, `staffusers`, `sequencecounters`, `auditlogs` | Protected by `requireErpAccess` + `ShopRole` RBAC + field serializers. All financial arithmetic runs in integer paise (`*Paise`) inside `withTransaction()`. |

---

## 3. Canonical Normalized Schemas, Indexes & Foreign Keys

### 3.1 Catalog, Procurement & Inventory
| Model (`File`) | Collection | Key Relations & Constraints | Important Indexes |
|---|---|---|---|
| `CompanyMaster` ([`models/companyMaster.ts`](file:///C:/Users/syamk/Downloads/Github%20repos/aquagrow-core-api/server/models/companyMaster.ts)) | `companymasters` | `recordType: 'shop_entity' \| 'manufacturer'`, `licenses[]`, `bankDetails`, `enforceFarmerCreditApproval` | `{ code: 1 }` unique sparse, `{ tenantId: 1, recordType: 1, isActive: 1 }` |
| `Supplier` ([`models/supplier.ts`](file:///C:/Users/syamk/Downloads/Github%20repos/aquagrow-core-api/server/models/supplier.ts)) | `suppliers` | Supplier master (`gstin`, `creditLimitPaise`, `outstandingPayablePaise`, `bankDetails`) | `{ code: 1 }` unique sparse, `{ phoneNumber: 1 }`, `{ gstin: 1 }` sparse, `{ isActive: 1, name: 1 }` |
| `SupplierPayment` ([`models/supplierPayment.ts`](file:///C:/Users/syamk/Downloads/Github%20repos/aquagrow-core-api/server/models/supplierPayment.ts)) | `supplierpayments` | `supplierId -> Supplier`, optional `purchaseOrderId -> PurchaseOrder`, `amountPaise` | `{ paymentNumber: 1 }` unique sparse, `{ idempotencyKey: 1 }` unique sparse, `{ supplierId: 1, paidAt: -1 }` |
| `Product` ([`db.ts`](file:///C:/Users/syamk/Downloads/Github%20repos/aquagrow-core-api/server/db.ts)) | `products` | Optional `companyId -> CompanyMaster`, `baseStockUnit`, `batchTracking`, `*Paise` pricing fields, `stockQuantity >= 0` | `{ code: 1 }` unique, `{ tenantId: 1, isActive: 1, category: 1, name: 1 }` |
| `Batch` ([`db.ts`](file:///C:/Users/syamk/Downloads/Github%20repos/aquagrow-core-api/server/db.ts)) | `batches` | `productId -> Product`, `supplierId -> Supplier`, `goodsReceiptId -> GoodsReceipt`, `receiptId -> Receipt`, `availableQuantity >= 0` | `{ productId: 1, batchNumber: 1 }` unique, FEFO `{ productId: 1, status: 1, availableQuantity: 1, expiryDate: 1, createdAt: 1 }`, `{ expiryDate: 1, status: 1 }` |
| `PurchaseOrder` ([`models/purchaseOrder.ts`](file:///C:/Users/syamk/Downloads/Github%20repos/aquagrow-core-api/server/models/purchaseOrder.ts)) | `purchaseorders` | `supplierId -> Supplier`, items `productId -> Product`, `*Paise` totals/paid/balance | `{ poNumber: 1 }` unique, `{ idempotencyKey: 1 }` unique sparse, `{ supplierId: 1, orderDate: -1 }`, `{ status: 1, createdAt: -1 }` |
| `GoodsReceipt` ([`models/goodsReceipt.ts`](file:///C:/Users/syamk/Downloads/Github%20repos/aquagrow-core-api/server/models/goodsReceipt.ts)) | `goodsreceipts` | `purchaseOrderId -> PurchaseOrder`, `supplierId -> Supplier`, `items[].batchId -> Batch` | `{ receiptNumber: 1 }` unique, `{ idempotencyKey: 1 }` unique sparse, `{ purchaseOrderId: 1, receiptDate: -1 }` |
| `PurchaseExpense` ([`models/purchaseExpense.ts`](file:///C:/Users/syamk/Downloads/Github%20repos/aquagrow-core-api/server/models/purchaseExpense.ts)) | `purchaseexpenses` | `purchaseOrderId -> PurchaseOrder`, `amountPaise` | `{ idempotencyKey: 1 }` unique sparse, `{ purchaseOrderId: 1, expenseDate: -1 }` |
| `Receipt` ([`db.ts`](file:///C:/Users/syamk/Downloads/Github%20repos/aquagrow-core-api/server/db.ts)) | `receipts` | Direct inward receipt; optional `supplierId -> Supplier`, `items[].batchId -> Batch`, blind staff entry vs owner `*Paise` costing | `{ invoiceNumber: 1 }` unique, `{ idempotencyKey: 1 }` unique sparse, `{ purchaseCostPending: 1, createdAt: -1 }` |
| `StockMovement` ([`models/stockMovement.ts`](file:///C:/Users/syamk/Downloads/Github%20repos/aquagrow-core-api/server/models/stockMovement.ts)) | `stockmovements` | Immutable `IN \| OUT` log with `reason`, `referenceType`, `referenceId`, `balanceBefore`, `balanceAfter`, `batchBalanceAfter`, `unitCostPaise` | `{ productId: 1, createdAt: -1 }`, `{ batchId: 1, createdAt: -1 }`, `{ referenceId: 1, referenceType: 1 }`, `{ idempotencyKey: 1 }` unique sparse |

### 3.2 Farmers, Cycles, Billing, Ledger, Returns & Harvest Settlements
| Model (`File`) | Collection | Key Relations & Constraints | Important Indexes |
|---|---|---|---|
| `ShopFarmer` ([`models/shopFarmer.ts`](file:///C:/Users/syamk/Downloads/Github%20repos/aquagrow-core-api/server/models/shopFarmer.ts)) | `shopfarmers` | Canonical customer (`totalCreditPaise`, `creditLimitPaise`, `creditStatus`, `creditApproval`, `agreementDocs[]`); optional `linkedMobileUserId` | `{ phoneNumber: 1 }` unique, `{ normalizedPhone: 1 }` sparse, `{ tenantId: 1, isActive: 1, name: 1 }`, `{ creditStatus: 1, totalCreditPaise: -1 }` |
| `ShopCulture` ([`models/culture.ts`](file:///C:/Users/syamk/Downloads/Github%20repos/aquagrow-core-api/server/models/culture.ts)) | `shopculturecycles` | `farmerId -> ShopFarmer`; multiple active cycles allowed; **`pondId` is OPTIONAL** | `{ cultureId: 1 }` unique, `{ farmerId: 1, status: 1 }`, `{ farmerId: 1, startDate: -1 }` |
| `Invoice` ([`db.ts`](file:///C:/Users/syamk/Downloads/Github%20repos/aquagrow-core-api/server/db.ts)) | `invoices` | `farmerId -> ShopFarmer`, optional `cultureId -> ShopCulture`, optional `pondId`, `items[].batchAllocations[]`, `*Paise` pricing & COGS/profit snapshots | `{ invoiceNumber: 1 }` unique sparse, `{ idempotencyKey: 1 }` unique sparse, `{ farmerId: 1, createdAt: -1 }`, `{ cultureId: 1, createdAt: -1 }`, `{ status: 1, createdAt: -1 }` |
| `Payment` ([`db.ts`](file:///C:/Users/syamk/Downloads/Github%20repos/aquagrow-core-api/server/db.ts)) | `payments` | Optional `invoiceId -> Invoice`, `farmerId -> ShopFarmer`, `allocations[]` (Mixed split Cash/UPI/Bank), `invoiceAllocations[]` (FIFO recovery) | `{ paymentNumber: 1 }` unique sparse, `{ idempotencyKey: 1 }` unique sparse, `{ farmerId: 1, createdAt: -1 }`, `{ invoiceId: 1, createdAt: -1 }` |
| `LedgerEntry` ([`db.ts`](file:///C:/Users/syamk/Downloads/Github%20repos/aquagrow-core-api/server/db.ts)) | `ledgerentries` | `farmerId -> ShopFarmer`, optional `cultureId -> ShopCulture`, `direction: 'DEBIT' \| 'CREDIT'`, `amountPaise`, `balanceAfterPaise` | `{ farmerId: 1, entryDate: 1, createdAt: 1 }`, `{ cultureId: 1, entryDate: 1 }`, `{ relatedId: 1 }`, `{ idempotencyKey: 1 }` unique sparse |
| `SaleReturn` ([`models/saleReturn.ts`](file:///C:/Users/syamk/Downloads/Github%20repos/aquagrow-core-api/server/models/saleReturn.ts)) | `salereturns` | `invoiceId -> Invoice`, `farmerId`, `items[].condition: 'resalable' \| 'damaged'`, `totalRefundPaise`, `ledgerEntryId` | `{ returnNumber: 1 }` unique, `{ idempotencyKey: 1 }` unique sparse, `{ invoiceId: 1, createdAt: -1 }`, `{ farmerId: 1, createdAt: -1 }` |
| `ShopErpOrder` ([`models/order.ts`](file:///C:/Users/syamk/Downloads/Github%20repos/aquagrow-core-api/server/models/order.ts)) | `shoperporders` | Isolated from Mobile `shoporders`; `farmerId -> ShopFarmer`, optional `cultureId`, deliveries + batch allocations, payments (`*Paise`) | `{ orderId: 1 }` unique, `{ idempotencyKey: 1 }` unique sparse, `{ farmerId: 1, status: 1 }`, `{ orderDate: -1 }` |
| `HarvestDraft` ([`db.ts`](file:///C:/Users/syamk/Downloads/Github%20repos/aquagrow-core-api/server/db.ts)) | `harvestdrafts` | `farmerId -> ShopFarmer`, **`pondId` OPTIONAL**, `cultureId -> ShopCulture`, `settlementId -> HarvestSettlement` | `{ farmerId: 1, date: -1 }` |
| `HarvestSettlement` ([`models/harvestSettlement.ts`](file:///C:/Users/syamk/Downloads/Github%20repos/aquagrow-core-api/server/models/harvestSettlement.ts)) | `harvestsettlements` | `farmerId -> ShopFarmer`, optional `cultureId -> ShopCulture`, **`pondId` OPTIONAL**, `grossValuePaise`, `creditDeductedPaise`, `netPayableToFarmerPaise` | `{ settlementNumber: 1 }` unique, `{ idempotencyKey: 1 }` unique sparse, `{ farmerId: 1, harvestDate: -1 }`, `{ status: 1, createdAt: -1 }` |
| `DayClose` ([`db.ts`](file:///C:/Users/syamk/Downloads/Github%20repos/aquagrow-core-api/server/db.ts)) | `daycloses` | Daily opening/receipt/sales/physical snapshots + variances + atomic owner adjustment | `{ date: 1 }` unique, `{ dateKey: 1 }`, `{ idempotencyKey: 1 }` unique sparse |
| `SequenceCounter` ([`models/sequenceCounter.ts`](file:///C:/Users/syamk/Downloads/Github%20repos/aquagrow-core-api/server/models/sequenceCounter.ts)) | `sequencecounters` | Atomic monotonic counters (`INV`, `PAY`, `RET`, `PO`, `GR`, `SPAY`, `CULT`, `HARV`, `ORD`, `DEL`) | `{ tenantId: 1, sequenceKey: 1 }` unique |
| `ShopRole`, `StaffUser`, `AuditLog` | `shoproles`, `staffusers`, `auditlogs` | RBAC definitions (`roleKey`), staff portal logins, immutable before/after audit log | `shoproles.roleKey` unique, `staffusers.email` unique, `auditlogs` `{ collection: 1, documentId: 1, createdAt: -1 }` |
