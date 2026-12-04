# KAKATIYA AQUA NEEDS SHOP ERP — Expense & Accounting Separation Workflow

**Status:** Implemented in Phase 3B Staging Backend & Admin UI (`aquagrow-core-api` & `aquagrow-admin`, branch `feat/shop-erp-phase3b`)  
**Scope:** Non-PO shop operating expenses, dynamic categories, approval & audited reversal lifecycle, `DayClose` cash reconciliation, and accrual vs cash-flow P&L separation without double-counting.

---

## 1. Non-Overlapping Four-Layer Accounting Architecture

To guarantee zero double-counting across procurement, retail COGS, general overhead, counter petty cash, and staff compensation, the ERP enforces four strictly separated accounting streams:

| Layer | Canonical Collections | Accrual P&L Impact | `DayClose` Cash Impact |
|---|---|---|---|
| **1. Procurement Logistics Costs** | [`PurchaseExpense`](file:///C:/Users/syamk/Downloads/Github%20repos/aquagrow-core-api/server/models/purchaseExpense.ts), [`PurchaseShipment`](file:///C:/Users/syamk/Downloads/Github%20repos/aquagrow-core-api/server/models/purchaseShipment.ts) | Capitalized pro-rata into [`Batch.landedCostPaise`](file:///C:/Users/syamk/Downloads/Github%20repos/aquagrow-core-api/server/services/procurementService.ts#L1060-L1142) and recognized via COGS when inventory sells (**never** re-deducted as operating expense). | Tracked independently from counter drawer cash unless recorded separately. |
| **2. General Shop Operating Expenses** | [`ShopExpenseCategory`](file:///C:/Users/syamk/Downloads/Github%20repos/aquagrow-core-api/server/models/shopExpenseCategory.ts), [`ShopGeneralExpense`](file:///C:/Users/syamk/Downloads/Github%20repos/aquagrow-core-api/server/models/shopGeneralExpense.ts) | Deducted below **Gross Profit** (`approved` entries only) in `GET /api/shop/reports/operating-profit`. | Approved entries with `paymentMethod === 'Cash'` deduct `paidAmountPaise` inside [`computeDailyCashSummary`](file:///C:/Users/syamk/Downloads/Github%20repos/aquagrow-core-api/server/routes/dayclose.ts#L33-L107). |
| **3. Legacy Daily Counter Petty Cash** | `DayClose.dailyExpenses[]` ([`dayclose.ts`](file:///C:/Users/syamk/Downloads/Github%20repos/aquagrow-core-api/server/routes/dayclose.ts#L250-L260)) | Included in operating overhead **only** when `source !== 'general_expense' && source !== 'payroll'`. | Deducted once per approved petty cash item where `paidFromCash === true`. |
| **4. Staff Salary & Advances** | `ShopSalaryAdvance`, `ShopPayrollRecord`, `ShopPayrollPayment` ([`models/shopPayroll.ts`](file:///C:/Users/syamk/Downloads/Github%20repos/aquagrow-core-api/server/models/shopPayroll.ts)) | Accrued `grossCompensationPaise` deducted below Gross Profit in `operating-profit` (**not** double-counted at cash advance issuance). | Cash salary advances (`ADV-*`) and cash salary payouts (`SPAYR-*`) deduct cleanly from `DayClose.expectedCashBalancePaise`. |

---

## 2. Default & Configurable Expense Categories

[`shopExpenseCategory.ts`](file:///C:/Users/syamk/Downloads/Github%20repos/aquagrow-core-api/server/models/shopExpenseCategory.ts) provides 8 default shop overhead categories (`listExpenseCategories` merges defaults safely even prior to persistent migration seeding) and allows `finance:expenses:manage` admins to add custom categories via `POST /api/shop/expenses/categories`:

- `shop_rent` — Shop Rent (monthly premises & godown rent)
- `electricity` — Electricity & generator power bills
- `internet` — Internet, broadband & billing connectivity
- `water` — Water supply & drinking utilities
- `maintenance` — Maintenance, repairs & cleaning upkeep
- `office_supplies` — Office Supplies (thermal paper & stationery)
- `staff_related` — Staff-Related Expenses (tea, meals & welfare; excludes Payroll)
- `miscellaneous` — Miscellaneous Expenses (authorized incidental overhead)

---

## 3. Approval, Idempotency & Audited Reversal Lifecycle

1. **Creation (`POST /api/shop/expenses`):**
   - Uses atomic `nextSequenceNumber('EXP', { dateScope: 'day' })` (`EXP-YYYYMMDD-NNNN`), integer paise (`amountPaise`, `paidAmountPaise`), IST `dateKey`, and `idempotencyKey` replay protection inside [`withTransaction`](file:///C:/Users/syamk/Downloads/Github%20repos/aquagrow-core-api/server/services/expenseService.ts#L97-L215).
   - Callers holding `finance:expenses:manage` may pass `approveImmediately: true`; non-financial `dayclose:create` callers are forced into `approvalStatus: 'pending'` until approved by an authorized financial admin.
2. **Approval / Rejection (`PUT /api/shop/expenses/:id/approve` & `reject`):**
   - Appends immutable entries to both `expense.auditHistory[]` and `AuditLog` (`SHOP_EXPENSE_APPROVE` / `SHOP_EXPENSE_REJECT`). Rejection requires a mandatory reason.
3. **No Silent Deletion (`DELETE /:id -> 405`):**
   - [`routes/shopExpenses.ts`](file:///C:/Users/syamk/Downloads/Github%20repos/aquagrow-core-api/server/routes/shopExpenses.ts) explicitly blocks `DELETE /:id` with `HTTP 405 EXPENSE_DELETE_DISABLED`.
4. **Audited Reversal / Replacement Adjustment (`POST /api/shop/expenses/:id/reverse`):**
   - [`reverseOrAdjustGeneralExpense`](file:///C:/Users/syamk/Downloads/Github%20repos/aquagrow-core-api/server/services/expenseService.ts#L307-L435) requires a mandatory `reason` (`400 REASON_REQUIRED`), flips the original entry atomically to `approvalStatus: 'reversed'`, and optionally creates a linked replacement entry (`adjustmentOfExpenseId` / `reversalEntryId`) in a single ACID transaction.

---

## 4. `DayClose` Reconciliation Formula (IST `Asia/Kolkata`)

Inside [`computeDailyCashSummary`](file:///C:/Users/syamk/Downloads/Github%20repos/aquagrow-core-api/server/routes/dayclose.ts#L33-L107) and `POST /api/shop/dayclose`:

$$\text{ExpectedCash}_{\text{IST}} = \text{OpeningCash} + \text{CashSales}_{\text{invoice-time}} + \text{CashCreditRecoveries} - \text{CashRefunds} - \text{PettyCash}_{\text{daily}} - \text{ApprovedGeneralCashExpenses} - \text{CashSalaryOutflows}$$

---

## 5. Accrual P&L vs Cash Flow Separation (`/api/shop/reports/operating-profit`)

1. **Accrual P&L:** `Net Revenue = Gross Sales - Sales Returns` → `Gross Profit = Net Revenue - Batch COGS` → `Operating Profit Estimate = Gross Profit - Approved General Expenses - Legacy Petty Overhead - Accrued Staff Payroll`.
2. **Cash Flow & Balance Sheet (Reported Separately):** Collections received, salary disbursements paid, outstanding farmer receivables, outstanding supplier payables, and pending salary payable balances are returned in a distinct `cashFlowAndBalances` section so unpaid liabilities or debt collections never distort accrual profitability.
