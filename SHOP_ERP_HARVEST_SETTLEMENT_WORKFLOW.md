# KAKATIYA AQUA NEEDS SHOP ERP — Harvest Settlement Workflow

**Models:** [`ShopCulture`](file:///C:/Users/syamk/Downloads/Github%20repos/aquagrow-core-api/server/models/culture.ts), [`HarvestSettlement`](file:///C:/Users/syamk/Downloads/Github%20repos/aquagrow-core-api/server/models/harvestSettlement.ts), `HarvestDraft` ([`db.ts`](file:///C:/Users/syamk/Downloads/Github%20repos/aquagrow-core-api/server/db.ts))  
**Service & Route:** [`harvestSettlementService.ts`](file:///C:/Users/syamk/Downloads/Github%20repos/aquagrow-core-api/server/services/harvestSettlementService.ts), [`harvests.ts`](file:///C:/Users/syamk/Downloads/Github%20repos/aquagrow-core-api/server/routes/harvests.ts)

---

## 1. End-to-End Settlement Architecture

```mermaid
flowchart TD
    StaffDraft["Staff Submits Weight Draft (POST /api/harvests)"] --> AdminReview["Admin Reviews / Settles (POST /api/harvests/settlements)"]
    AdminReview --> ContextLoad["Load Culture Invoices (Feed vs Medicine), Payments & Returns (Info Context Only)"]
    ContextLoad --> Charges["Compute Gross Value - Commission - Authorized Expenses = Net Proceeds"]
    Charges --> AuthCheck{"shopAuthorizedToHandleProceeds?"}
    AuthCheck -->|false & creditDeducted > 0| Block422["422 PROCEEDS_NOT_AUTHORIZED_FOR_SHOP"]
    AuthCheck -->|false & creditDeducted == 0| SettleInfo["Informational Record Only (totalCreditPaise Untouched)"]
    AuthCheck -->|true| SettleMode{"settleImmediately or PUT /:id/approve?"}
    SettleMode -->|Draft| SaveDraft["Status: draft (No Credit Offset Yet; Draft Locked)"]
    SettleMode -->|Approve / Settle Immediately| AtomicOffset["ShopFarmer.findOneAndUpdate (totalCreditPaise >= creditDeductedPaise)"]
    AtomicOffset -->|Conflict| Abort409["409 CREDIT_CHANGED_CONCURRENTLY (Full TX Rollback)"]
    AtomicOffset -->|Locked| ApplyLedger["LedgerEntry (Harvest CREDIT) + AuditLog"]
    ApplyLedger --> CycleCheck{"settlementType == 'final' AND closeCulture?"}
    CycleCheck -->|partial| KeepActive["Culture Remains 'active'; remainingRecoverableCreditPaise Preserved"]
    CycleCheck -->|final + closeCulture| CloseCycle["Culture -> 'completed' (Unpaid Balance NEVER Wiped!)"]
```

---

## 2. Core Financial & Accounting Rules

1. **No Double-Counting Guarantee:**
   - Invoices already debit `ShopFarmer.totalCreditPaise` at sale time, while repayments and credit-adjusted returns already credit `totalCreditPaise` immediately when recorded.
   - During settlement creation, [`createHarvestSettlement`](file:///C:/Users/syamk/Downloads/Github%20repos/aquagrow-core-api/server/services/harvestSettlementService.ts) snapshots contextual totals (`medicineTotalPaise`, `feedTotalPaise`, `otherCategoryTotalPaise`, `totalPurchasedPaise`, `previousRepaymentsPaise`, `approvedReturnsPaise`) for the farmer statement **without** subtracting `previousRepaymentsPaise` or `approvedReturnsPaise` a second time.
   - Planned recovery (`creditDeductedPaise`) is capped against live `ShopFarmer.totalCreditPaise` and `netProceedsAfterChargesPaise`.
2. **Authorized Proceeds Enforcement:**
   - When `shopAuthorizedToHandleProceeds: false` (e.g., direct farm-gate sale to an external buyer where the shop did not receive sale proceeds), setting `creditDeductedPaise > 0` fails with `422 PROCEEDS_NOT_AUTHORIZED_FOR_SHOP`. The owner may still log weight/value with `creditDeductedPaise: 0`, keeping farmer debt unchanged.
3. **Commission & Authorized Expenses:**
   - `grossValuePaise = multiplyRatePaiseByQty(ratePerKgPaise, weightKg)`.
   - `commissionAmountPaise` (from `commissionPercent` or explicit paise override) and `totalExpensesPaise` (`authorizedExpenses[]`) reduce `grossValuePaise` -> `netProceedsAfterChargesPaise` before computing `creditDeductedPaise` and `netPayableToFarmerPaise`.
4. **Multiple Partial Harvests & Final Culture Completion:**
   - Each culture (`pondId` optional) supports unlimited `settlementType: 'partial'` harvests before an optional `'final'` settlement.
   - `settlementType: 'partial'` **never** closes a culture, even if `closeCulture: true` is sent.
   - When `settlementType: 'final'` closes a culture (`status: 'completed'`, `actualCompletionDate`), or when a culture is closed/cancelled via `/api/shop/cultures/:id/complete` or `/cancel`, **any remaining unpaid farmer credit (`remainingRecoverableCreditPaise`) remains intact** on `ShopFarmer.totalCreditPaise` for future collection or carryover.
5. **Draft Protection & Printable Statement:**
   - Linking a `HarvestDraft` (`harvestDraftId`) prevents duplicate settlement drafts from using the same draft (`409 HARVEST_DRAFT_ALREADY_SETTLED` when already linked or settled).
   - `GET /api/harvests/settlements/:id/statement` returns the structured `HARVEST_SETTLEMENT_STATEMENT` JSON contract for frontend PDF generation (buyer details, count/kg, weight, rate, Medicine/Feed context, deductions, credit offset, net farmer payable, and remaining balance).
