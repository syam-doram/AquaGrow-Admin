# KAKATIYA AQUA NEEDS ERP — Database Relationships & Schema Architecture (Phase 3B Updated)

**Target Database:** `aquagrow_staging` (`aquagrow-cluster.k6ux81i.mongodb.net`)  
**Isolation Guarantee:** Mobile/IoT collections (`users`, `ponds`, `cultures`, `harvestrequests`, `shoporders`, `esp*`, `provider*`, `subscriptions`) remain strictly isolated from Shop ERP, Logistics, Expense, and HRMS collections.  
**Migration Governance:**  
- Phase 2B additive indexes (`17`) are **EXECUTED & VERIFIED** on `aquagrow_staging`.  
- Phase 2C `4` additive indexes (`shopfarmers.farmerCode_1`, `salereturns.creditNoteNumber_1`, `daycloses.status_1_dateKey_-1`, `invoices.customerType_1_createdAt_-1`) remain scripted in [`migrate-phase2c-indexes.mjs`](file:///C:/Users/syamk/Downloads/Github%20repos/aquagrow-core-api/server/scripts/migrate-phase2c-indexes.mjs) (`--dry-run` verified; pending owner approval if not yet executed).  
- Phase 3B `9` new collections, `28` background indexes, `8` expense category seeds, and `8` additive role permission updates are **DRY-RUN VERIFIED ONLY** in [`migrate-phase3b-foundation.mjs`](file:///C:/Users/syamk/Downloads/Github%20repos/aquagrow-core-api/server/scripts/migrate-phase3b-foundation.mjs) (all Phase 3B schemas declare `autoIndex: false` so persistent indexes are created ONLY upon explicit owner `--execute --confirm-phase3b YES` approval).

---

## 1. Entity Relationship Diagram (Phase 3B Complete)

```mermaid
erDiagram
    COMPANYMASTER["CompanyMaster (companymasters)"] ||--o{ PRODUCT["Product (products)"] : "companyId / brandId"
    COMPANYMASTER ||--o{ COMPANYDEAL["CompanyDeal (companydeals)"] : "companyId"
    COMPANYMASTER ||--o{ PURCHASEORDER["PurchaseOrder (purchaseorders)"] : "companyId"
    SUPPLIER["Supplier (suppliers)"] ||--o{ COMPANYDEAL : "supplierId"
    SUPPLIER ||--o{ PURCHASEORDER : "supplierId"
    SUPPLIER ||--o{ PURCHASESHIPMENT["PurchaseShipment (purchaseshipments)"] : "supplierId"
    SUPPLIER ||--o{ SUPPLIERPAYMENT["SupplierPayment (supplierpayments)"] : "supplierId"
    SUPPLIER ||--o{ SUPPLIERRETURN["SupplierReturn (supplierreturns)"] : "supplierId"
    SUPPLIER ||--o{ CONSIGNMENTSETTLEMENT["ConsignmentSettlement (consignmentsettlements)"] : "supplierId"
    SUPPLIER ||--o{ BATCH["Batch (batches)"] : "supplierId"

    COMPANYDEAL ||--o{ PURCHASEORDER : "optional companyDealId"
    COMPANYDEAL ||--o{ BATCH : "optional companyDealId"
    PURCHASEORDER ||--o{ PURCHASESHIPMENT : "purchaseOrderId"
    PURCHASEORDER ||--o{ GOODSRECEIPT["GoodsReceipt (goodsreceipts)"] : "purchaseOrderId"
    PURCHASEORDER ||--o{ PURCHASEEXPENSE["PurchaseExpense (purchaseexpenses)"] : "purchaseOrderId"
    PURCHASESHIPMENT ||--o{ PURCHASEEXPENSE : "optional shipmentId"
    GOODSRECEIPT }o--|| PURCHASESHIPMENT : "linkedGrnIds (stock added ONLY on GRN)"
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

    SHOPEXPENSECATEGORY["ShopExpenseCategory (shopexpensecategories)"] ||--o{ SHOPGENERALEXPENSE["ShopGeneralExpense (shopgeneralexpenses)"] : "categoryKey"
    SHOPGENERALEXPENSE ||--o| SHOPGENERALEXPENSE : "reversalOfExpenseId / adjustmentOfExpenseId"

    STAFFUSER["StaffUser (staffusers)"] ||--o{ SHOPATTENDANCE["ShopAttendance (shopattendance)"] : "staffId"
    STAFFUSER ||--o{ SHOPLEAVEREQUEST["ShopLeaveRequest (shopleaverequests)"] : "staffId"
    SHOPLEAVEREQUEST ||--o{ SHOPATTENDANCE : "leaveRequestId (atomic leave sync)"
    STAFFUSER ||--o{ SHOPSALARYPROFILE["ShopStaffSalaryProfile (shopsalaryprofiles)"] : "staffId"
    STAFFUSER ||--o{ SHOPSALARYADVANCE["ShopSalaryAdvance (shopsalaryadvances)"] : "staffId"
    STAFFUSER ||--o{ SHOPPAYROLLRECORD["ShopPayrollRecord (shoppayrollrecords)"] : "staffId"
    SHOPSALARYPROFILE ||--o{ SHOPPAYROLLRECORD : "salaryProfileId"
    SHOPSALARYADVANCE }o--o{ SHOPPAYROLLRECORD : "recoveredInPayrolls / deductedAdvances"
    SHOPPAYROLLRECORD ||--o{ SHOPPAYROLLPAYMENT["ShopPayrollPayment (shoppayrollpayments)"] : "payrollId"
    SHOPROLE["ShopRole (shoproles)"] ||--o{ STAFFUSER : "role (canonical or custom slug)"
    SHOPROLE ||--o{ ADMINUSER["AdminUser (adminusers)"] : "role (canonical or custom slug)"
```

---

## 2. Mobile / IoT Domain Separation Boundary

| Domain | Collections | Ownership / Rules |
|---|---|---|
| **Mobile App & Pond / IoT (Untouched)** | `users`, `ponds`, `cultures`, `harvestrequests`, `shoporders` (`ShopOrder`), `esp*`, `feedlogs`, `medicinelogs`, `waterlogs`, `aeratorlogs`, `soplogs`, `subscriptions`, `provider*` | Owned exclusively by AquaGrow mobile app & IoT firmware. Preserved at exact baseline counts (`users: 1`, `ponds: 2`, `shoporders: 0`). |
| **Shop ERP Core Domain (`tenantId: 'shop'`)** | `companymasters`, `companydeals`, `suppliers`, `supplierpayments`, `supplierreturns`, `consignmentsettlements`, `products`, `batches`, `purchaseorders`, `goodsreceipts`, `purchaseexpenses`, `receipts`, `stockmovements`, `shopfarmers`, `shopculturecycles`, `invoices`, `payments`, `ledgerentries`, `salereturns`, `shoperporders`, `harvestdrafts`, `harvestsettlements`, `daycloses`, `shoproles`, `staffusers`, `sequencecounters`, `auditlogs` | Protected by `requireErpAccess` + `ShopRole` + field serializers. All financial arithmetic uses integer paise (`*Paise`) inside `withTransaction()`. |
| **Phase 3B Logistics, Expenses & HRMS (`autoIndex: false`)** | `purchaseshipments`, `shopexpensecategories`, `shopgeneralexpenses`, `shopattendance`, `shopleaverequests`, `shopsalaryprofiles`, `shopsalaryadvances`, `shoppayrollrecords`, `shoppayrollpayments` | Strictly scoped to Shop ERP operations. Separated cleanly from procurement COGS (`PurchaseExpense`) and mobile employee HR models. |

---

## 3. Canonical Normalized Schemas & Phase 3B Additions

### 3.1 Procurement, Vehicle Logistics & Company Masters
| Model (`File`) | Collection | Key Relations & Phase 3B Constraints | Planned / Active Indexes |
|---|---|---|---|
| `PurchaseShipment` ([`models/purchaseShipment.ts`](file:///C:/Users/syamk/Downloads/Github%20repos/aquagrow-core-api/server/models/purchaseShipment.ts)) *(Phase 3B)* | `purchaseshipments` | `shipmentNumber` (`SHIP-YYYYMMDD-XXXX`), `purchaseOrderId -> PurchaseOrder`, `supplierId -> Supplier`, `logisticsStatus`: `awaiting_loading \| loaded_at_supplier \| dispatched \| arrived_at_shop \| unloaded \| grn_completed`, `ownership` (`own \| hired`), `vehicleType` (`auto \| mini_lorry \| lorry \| truck \| pickup \| other`), `vehicleNumber`, `driverName`, `driverPhone`, `supplierLoadingLocation`, `shopUnloadingLocation`, `linkedGrnIds[]`, `statusHistory[]` (**never alters stock prior to accepted GRN**) | Planned Phase 3B: `{ purchaseOrderId: 1, createdAt: -1 }`, `{ shipmentNumber: 1 }` unique, `{ logisticsStatus: 1, updatedAt: -1 }` |
| `PurchaseOrder` ([`models/purchaseOrder.ts`](file:///C:/Users/syamk/Downloads/Github%20repos/aquagrow-core-api/server/models/purchaseOrder.ts)) | `purchaseorders` | Lifecycle: `DRAFT \| APPROVED \| ORDERED \| DISPATCHED \| PARTIALLY_RECEIVED \| RECEIVED \| CLOSED \| CANCELLED` (+ Phase 3B operational `logisticsStatus` summary, `vehicleDetails` & timestamps without diluting PO commercial status) | `{ poNumber: 1 }` unique sparse, `{ idempotencyKey: 1 }` unique sparse, Phase 2B indexes; Planned Phase 3B: `{ logisticsStatus: 1, orderDate: -1 }` |
| `PurchaseExpense` ([`models/purchaseExpense.ts`](file:///C:/Users/syamk/Downloads/Github%20repos/aquagrow-core-api/server/models/purchaseExpense.ts)) | `purchaseexpenses` | `shipmentId -> PurchaseShipment`; `category` includes `freight \| transport \| truck_rent \| own_vehicle_fuel \| vehicle_rental \| loading \| unloading \| labour \| other`; allocated pro-rata into batch `landedCostPaise` (**never** double-counted in General Shop Expenses) | `{ idempotencyKey: 1 }` unique sparse, `{ purchaseOrderId: 1, createdAt: -1 }`; Planned Phase 3B: `{ shipmentId: 1 }` sparse |
| `CompanyMaster`, `CompanyDeal`, `Supplier`, `Product`, `Batch`, `GoodsReceipt`, `SupplierPayment`, `ConsignmentSettlement`, `SupplierReturn`, `StockMovement` | `companymasters`, `companydeals`, `suppliers`, `products`, `batches`, `goodsreceipts`, `supplierpayments`, `consignmentsettlements`, `supplierreturns`, `stockmovements` | Unchanged normalized Phase 2B contracts (`CompanyMaster`, `Product`, `Batch` FEFO paise ledger, `GoodsReceipt` stock inward on accepted GRN, `SupplierPayment`, `ConsignmentSettlement`, `SupplierReturn`, `StockMovement` audit ledger) | Phase 2B indexes executed & verified (`17`) |

### 3.2 General Shop Expenses & `DayClose` Accounting Integration *(Phase 3B)*
| Model (`File`) | Collection | Key Relations & Integrity Constraints | Planned / Active Indexes |
|---|---|---|---|
| `ShopExpenseCategory` ([`models/shopExpenseCategory.ts`](file:///C:/Users/syamk/Downloads/Github%20repos/aquagrow-core-api/server/models/shopExpenseCategory.ts)) | `shopexpensecategories` | Configurable non-PO overhead categories; `8` canonical defaults (`shop_rent`, `electricity`, `internet`, `water`, `maintenance`, `office_supplies`, `staff_related`, `miscellaneous`) plus custom admin categories | Planned Phase 3B: `{ tenantId: 1, key: 1 }` unique |
| `ShopGeneralExpense` ([`models/shopGeneralExpense.ts`](file:///C:/Users/syamk/Downloads/Github%20repos/aquagrow-core-api/server/models/shopGeneralExpense.ts)) | `shopgeneralexpenses` | `expenseNumber` (`EXP-YYYYMMDD-XXXX`), `dateKey` (IST `YYYY-MM-DD`), `categoryKey`, `amountPaise`, `paidAmountPaise`, `paymentMethod` (`Cash \| UPI \| Bank \| Cheque`), `approvalStatus` (`pending \| approved \| rejected \| reversed`), `reversalOfExpenseId`, `adjustmentOfExpenseId`, `auditHistory[]`; direct `DELETE` disabled (`405`) | Planned Phase 3B: `{ expenseNumber: 1 }` unique, `{ idempotencyKey: 1 }` unique sparse, `{ tenantId: 1, dateKey: -1, approvalStatus: 1 }`, `{ categoryKey: 1, dateKey: -1 }` |
| `DayClose` ([`db.ts`](file:///C:/Users/syamk/Downloads/Github%20repos/aquagrow-core-api/server/db.ts)) | `daycloses` | Phase 3B adds non-breaking summary fields `generalCashExpensesPaise` and `salaryCashPayoutsPaise`; excludes `'general_expense'` and `'payroll'` sources from `dailyExpenses[]` petty-cash sum to guarantee zero double-counting | `{ date: 1 }` unique, `{ dateKey: 1 }`, `{ idempotencyKey: 1 }` unique sparse; Pending Phase 2C: `{ status: 1, dateKey: -1 }` |

### 3.3 Shop Attendance, Leave & Configurable Payroll *(Phase 3B)*
| Model (`File`) | Collection | Key Relations & Integrity Constraints | Planned / Active Indexes |
|---|---|---|---|
| `ShopAttendance` ([`models/shopAttendance.ts`](file:///C:/Users/syamk/Downloads/Github%20repos/aquagrow-core-api/server/models/shopAttendance.ts)) | `shopattendance` | `staffId -> StaffUser`, IST `dateKey` (`YYYY-MM-DD`), `monthKey` (`YYYY-MM`), `status` (`present \| absent \| half_day \| paid_leave \| unpaid_leave \| weekly_holiday`), `workingHours`, `leaveRequestId`, `isCorrected`, `correctionHistory[]` (mandatory reason) | Planned Phase 3B: `{ staffId: 1, dateKey: 1 }` unique (`409` dup guard), `{ monthKey: 1, staffId: 1 }`, `{ dateKey: -1 }` |
| `ShopLeaveRequest` ([`models/shopAttendance.ts`](file:///C:/Users/syamk/Downloads/Github%20repos/aquagrow-core-api/server/models/shopAttendance.ts)) | `shopleaverequests` | `leaveNumber` (`LVE-YYYYMMDD-XXXX`), `fromDateKey`..`toDateKey`, `totalDays`, `leaveType` (`paid_leave \| unpaid_leave \| weekly_holiday`), `status` (`pending \| approved \| rejected \| cancelled`); approval atomically syncs `ShopAttendance` across date range | Planned Phase 3B: `{ leaveNumber: 1 }` unique, `{ staffId: 1, fromDateKey: 1 }`, `{ status: 1, createdAt: -1 }` |
| `ShopStaffSalaryProfile` ([`models/shopPayroll.ts`](file:///C:/Users/syamk/Downloads/Github%20repos/aquagrow-core-api/server/models/shopPayroll.ts)) | `shopsalaryprofiles` | `salaryPolicy`: `actual_month_days \| working_days_excluding_holidays \| fixed_30_days \| custom_days`, `customMonthDays` (`1..31`), `halfDayFactor`, `weeklyHolidayPaid`, `monthlySalaryPaise`, `effectiveFrom` (no hardcoded 30-day assumption) | Planned Phase 3B: `{ staffId: 1, isActive: 1, effectiveFrom: -1 }` |
| `ShopSalaryAdvance` ([`models/shopPayroll.ts`](file:///C:/Users/syamk/Downloads/Github%20repos/aquagrow-core-api/server/models/shopPayroll.ts)) | `shopsalaryadvances` | `advanceNumber` (`ADV-YYYYMMDD-XXXX`), `amountPaise`, `recoveredPaise`, `remainingPaise`, `status` (`pending_recovery \| partially_recovered \| recovered \| cancelled`), `recoveredInPayrolls[]` (`findOneAndUpdate` atomic recovery lock prevents double deduction `409`) | Planned Phase 3B: `{ advanceNumber: 1 }` unique, `{ idempotencyKey: 1 }` unique sparse, `{ staffId: 1, status: 1, dateKey: -1 }` |
| `ShopPayrollRecord` ([`models/shopPayroll.ts`](file:///C:/Users/syamk/Downloads/Github%20repos/aquagrow-core-api/server/models/shopPayroll.ts)) | `shoppayrollrecords` | `payrollNumber` (`PAY-YYYYMM-XXXX`), snapshot `salaryPolicy`/`denominatorDays`/`payableDays`, `grossCompensationPaise` (accrual P&L cost), `advanceDeductedPaise`, `netPayablePaise`, `paidAmountPaise`, `pendingBalancePaise`, `status` (`draft \| approved \| partially_paid \| paid \| cancelled`) | Planned Phase 3B: `{ payrollNumber: 1 }` unique, `{ idempotencyKey: 1 }` unique sparse, partial unique `{ staffId: 1, monthKey: 1 }` (`status !== 'cancelled'`, `409` dup guard), `{ monthKey: -1, status: 1 }` |
| `ShopPayrollPayment` ([`models/shopPayroll.ts`](file:///C:/Users/syamk/Downloads/Github%20repos/aquagrow-core-api/server/models/shopPayroll.ts)) | `shoppayrollpayments` | `paymentNumber` (`SPAYR-YYYYMMDD-XXXX`), supports partial disbursements (`<= pendingBalancePaise`, `422 PAYROLL_OVERPAYMENT`), Cash payouts reconcile in `DayClose` | Planned Phase 3B: `{ paymentNumber: 1 }` unique, `{ idempotencyKey: 1 }` unique sparse, `{ payrollId: 1, paidAt: -1 }`, `{ dateKey: -1, paymentMethod: 1 }` |

### 3.4 Farmers, Culture Cycles, Billing, Returns & RBAC Roles
- `ShopFarmer`, `ShopCulture`, `Invoice`, `SaleReturn`, `HarvestSettlement`, `LedgerEntry`, `WhatsAppMessage`: Normalized Phase 2C schemas intact (`pondId` remains optional on `ShopCulture`; `ShopRole` holds `40`-permission canonical + custom dynamic role slugs; `StaffUser` accepts custom dynamic `role` slugs cleanly without blocking enum validation).
