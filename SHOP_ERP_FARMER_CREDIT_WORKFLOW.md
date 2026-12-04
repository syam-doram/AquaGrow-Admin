# KAKATIYA AQUA NEEDS SHOP ERP — Farmer Credit & Billing Workflow

**Canonical Farmer Identity:** [`ShopFarmer`](file:///C:/Users/syamk/Downloads/Github%20repos/aquagrow-core-api/server/models/shopFarmer.ts) (`shopfarmers`, strictly separated from AquaGrow mobile `User`)  
**Core Services:** [`farmerCreditService.ts`](file:///C:/Users/syamk/Downloads/Github%20repos/aquagrow-core-api/server/services/farmerCreditService.ts), [`billingService.ts`](file:///C:/Users/syamk/Downloads/Github%20repos/aquagrow-core-api/server/services/billingService.ts)

---

## 1. Customer Modes: Walk-In Cash vs Registered Shop Farmer

```mermaid
flowchart TD
    SaleStart["POST /api/shop/sales or /api/invoices"] --> ModeCheck{"customerType?"}
    ModeCheck -->|walk_in / WALK_IN| WalkInPayment{"paidAmountPaise == totalAmountPaise?"}
    WalkInPayment -->|No / Credit| BlockWalkIn["422 WALKIN_CREDIT_NOT_ALLOWED"]
    WalkInPayment -->|Yes - Cash / UPI / Bank / Mixed| DeductFEFO["FEFO Batch Stock Deduction (No Credit Ledger)"]

    ModeCheck -->|shop_farmer| CultureCheck{"cultureId provided?"}
    CultureCheck -->|Yes| ActiveCycle{"status === 'active'?"}
    ActiveCycle -->|No - completed / closed / cancelled| BlockCulture["409 / 422 Culture Closed Error"]
    ActiveCycle -->|Yes| CreditCheck{"creditAmountPaise > 0?"}
    CultureCheck -->|No| CreditCheck

    CreditCheck -->|No - Full Immediate Payment| DeductFEFO
    CreditCheck -->|Yes| CreditStatus{"creditStatus == 'approved'?"}
    CreditStatus -->|none / pending / rejected / suspended / blocked| BlockCredit["403 Credit Policy Denied"]
    CreditStatus -->|approved| AtomicLock["ShopFarmer.findOneAndUpdate (totalCreditPaise + add <= approvedLimitPaise)"]
    AtomicLock -->|Race conflict| Rollback409["409 CONCURRENT_CREDIT_LIMIT_EXCEEDED (Full TX Rollback)"]
    AtomicLock -->|Locked & Valid| RecordAll["Create Invoice + Payment + LedgerEntry (DEBIT/CREDIT) + AuditLog"]
```

---

## 2. Credit Lifecycle & Admin Governance Controls

1. **Farmer Master Registration (`POST /api/shop/farmers`):**
   - Auto-assigns sequential `farmerCode` (`FRM-YYYY-XXXX`), `normalizedPhone`, `alternatePhone`, `creditDueDays` (default `30`), and `creditStatus: 'none'`.
   - New farmers can immediately purchase via full immediate `Cash` / `UPI` / `Bank` without needing credit approval.
2. **Confidential Credit Approval & Security Documents (`Owner / SuperAdmin / Finance Admin`):**
   - `POST /api/shop/farmers/:id/credit-approval`: Sets `creditApproval.status`, `approvedLimitPaise`, agreement validity metadata, and syncs `creditStatus`.
   - `GET/POST /api/shop/farmers/:id/agreements`: Stored under `agreementDocs[]`; guarded by `requireAnyAdmin` and redacted from staff serializers.
   - `GET/POST /api/shop/farmers/:id/cheques`: Stored under `chequeReferences[]` (`chequeNumber`, `bankName`, `branchName`, `accountLast4`, `amountPaise`, `status`); strictly restricted to `FINANCIAL_AUTHORIZED_ROLES` on both dedicated routes and [`serializeShopFarmer`](file:///C:/Users/syamk/Downloads/Github%20repos/aquagrow-core-api/server/utils/serializer.ts#L261) (`403` / field stripped for staff and non-financial domain admins).
3. **Suspension & Reactivation:**
   - `POST /api/shop/farmers/:id/credit-suspend`: Sets `creditStatus: 'suspended'`, logs `creditSuspendedReason`, `creditSuspendedAt`, `creditSuspendedBy` + `AuditLog`. Blocks all new credit bills while allowing cash purchases and debt collections.
   - `POST /api/shop/farmers/:id/credit-reactivate`: Restores `creditStatus: 'approved'` (requires an approved limit `> 0`) and records `creditReactivatedAt`, `creditReactivatedBy`.
4. **Opening Balance & Manual Ledger Adjustments (`Admin + Financial only`):**
   - `POST /api/shop/farmers/:id/opening-balance`: Writes idempotent `OpeningBalance` entry in `ledgerentries`, adjusts `ShopFarmer.totalCreditPaise` transactionally, and writes `AuditLog`.
   - `POST /api/shop/farmers/:id/adjustments`: Writes `Adjustment` (`DEBIT` or `CREDIT`) with mandatory `reason` and updates `totalCreditPaise` atomically.
5. **Credit Collection vs Sales Revenue Separation:**
   - Standalone repayments (`POST /api/shop/farmers/:id/payments` -> `paymentType: 'credit_recovery'`) create `Payment` + `LedgerEntry` (`CREDIT`) and reduce `ShopFarmer.totalCreditPaise`, updating optional FIFO invoice allocations. They are **never** double-counted as new sales revenue in DayClose or Sales Period reports.
6. **Sales Returns & Credit Notes:**
   - `isReturnable: false` products raise `422 PRODUCT_NOT_RETURNABLE`.
   - Valid returns generate `RET-*` and `CN-*` (`creditNoteNumber`) with line-level `taxableAdjustmentPaise` & `gstAdjustmentPaise`.
   - Only `condition: 'resalable'` restores sellable `Batch.availableQuantity` / `Product.stockQuantity`; `damaged` and `expired` increment `damagedQuantity` / quarantine without entering sellable inventory.
   - `refundMethod: 'Credit Adjustment'` reduces `ShopFarmer.totalCreditPaise`, updates `Invoice.creditAmountPaise` / `paymentStatus`, and posts `Return` (`CREDIT`) to `LedgerEntry`.
7. **Ledger Statements & Overdue Tracking:**
   - `GET /api/shop/farmers/:id/statement` and `GET /api/shop/ledger/statement` compute exact opening balance before `?from`, period debits/credits, closing balance, **Medicine vs Feed** spend breakdown, `limitUtilizationPercent`, and overdue bucket analysis using `creditDueDays`.
   - `GET /api/shop/ledger/overdue` ranks farmers with unpaid invoice balances aging beyond `creditDueDays` (or `?asOfDays=`).
