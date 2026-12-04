# KAKATIYA AQUA NEEDS SHOP ERP — HRMS, Attendance, Leave & Configurable Payroll Workflow

**Status:** Implemented in Phase 3B Staging Backend & Admin UI (`aquagrow-core-api` & `aquagrow-admin`, branch `feat/shop-erp-phase3b`)  
**Scope:** Kakatiya Aqua Needs shop `StaffUser` attendance calendar (`Asia/Kolkata`), leave request & approval sync, configurable salary policy calculation, salary advance recovery locking, partial salary payouts, printable salary slips, and strict HR vs Payroll RBAC isolation.

---

## 1. Privacy & Confidentiality Separation (HR vs Financial Payroll)

- **Attendance & Leave (`/api/shop/attendance` & `/erp/attendance`):** Accessible to `hr_admin`, `operations_admin`, `shop_manager`, `finance_admin`, `owner`, and `super_admin` (`attendance:view` / `attendance:manage`). Contains zero salary rupee figures.
- **Salary Policies, Advances & Payroll (`/api/shop/payroll` & `/erp/payroll`):** Protected at BOTH route middleware (`requireFinancialAccess` + `requirePermission('payroll:view' | 'payroll:manage')`) AND frontend `<ErpRoute requireFinancial>` + `<ErpRestrictedPanel>`. Non-financial roles (`hr_admin`, `inventory_admin`, `shop_manager`, `operations_admin`) receive `HTTP 403`.

---

## 2. IST Attendance & Leave Sync Workflow ([`shopAttendance.ts`](file:///C:/Users/syamk/Downloads/Github%20repos/aquagrow-core-api/server/models/shopAttendance.ts), [`hrmsShopService.ts`](file:///C:/Users/syamk/Downloads/Github%20repos/aquagrow-core-api/server/services/hrmsShopService.ts))

1. **Duplicate Same-Day Prevention:** `ShopAttendance` enforces a unique index on `{ staffId: 1, dateKey: 1 }` and transactional duplicate guard returning **`409 ATTENDANCE_ALREADY_EXISTS`**.
2. **Mandatory Correction Audit Trail:** `PUT /api/shop/attendance/:id/correct` requires non-empty `reason` (`400 CORRECTION_REASON_REQUIRED`) and appends `{ previousStatus, newStatus, previousHours, newHours, reason, correctedBy, correctedAt }` to `correctionHistory[]` plus `AuditLog` (`ATTENDANCE_CORRECT`).
3. **Atomic Leave Approval Sync:** Approving a `ShopLeaveRequest` (`LVE-*`) via `PUT /api/shop/attendance/leaves/:id/review` updates the request and iterates all IST dates (`enumerateIstDates`) inside one ACID transaction, creating or updating `ShopAttendance` records to `paid_leave`, `unpaid_leave`, or `weekly_holiday`.

---

## 3. Configurable Payroll Engine (No Hardcoded 30-Day Assumption)

`calculatePayrollBreakdown` inside [`hrmsShopService.ts`](file:///C:/Users/syamk/Downloads/Github%20repos/aquagrow-core-api/server/services/hrmsShopService.ts#L405-L464) evaluates each staff member's active [`ShopStaffSalaryProfile`](file:///C:/Users/syamk/Downloads/Github%20repos/aquagrow-core-api/server/models/shopPayroll.ts#L40):

| Policy Key (`salaryPolicy`) | Denominator Days Calculation | Use Case |
|---|---|---|
| `actual_month_days` | Calendar days in IST month (`28`/`29`/`30`/`31`) | Exact calendar proration (e.g., Feb vs Dec) |
| `working_days_excluding_holidays` | `daysInMonth - weeklyHolidayDays` | Stores paying per scheduled working day |
| `fixed_30_days` | `30` | Shops opting into standard 30-day convention |
| `custom_days` | Configured `customMonthDays` (`1`–`31`, e.g., `26`) | Custom fixed working-day convention |

- **Payable Days:** `presentDays + halfDays * halfDayFactor + paidLeaveDays + (weeklyHolidayPaid ? weeklyHolidayDays : 0)`
- **Gross Compensation (Accrual Expense):** `Math.round((monthlySalaryPaise * payableDays) / denominatorDays) + bonusPaise + incentivesPaise - otherDeductionsPaise`
- **Net Payable Salary:** `Math.max(0, grossCompensationPaise - advanceDeductedPaise)`

---

## 4. Duplicate Payroll Prevention, Atomic Advance Recovery Lock & Partial Payouts

1. **Unique Active Payroll Guard:** Partial unique index `{ staffId: 1, monthKey: 1 }` (`status !== 'cancelled'`) plus transactional lookup rejects duplicate generation for a staff+month with **`409 PAYROLL_ALREADY_EXISTS`**.
2. **Atomic Advance Recovery Lock:** When `generateMonthlyPayroll` recovers pending `ShopSalaryAdvance` (`ADV-*`) balances, it executes conditional `ShopSalaryAdvance.findOneAndUpdate({ _id, remainingPaise: { $gte: deductP }, 'recoveredInPayrolls.payrollId': { $ne: payrollId } }, ...)` inside the MongoDB replica-set transaction, throwing **`409 ADVANCE_ALREADY_RECOVERED`** if a concurrent call attempts double recovery.
3. **Partial Payouts & Overpayment Protection:** Approved payrolls (`status: 'approved' | 'partially_paid'`) accept one or more disbursements via `POST /api/shop/payroll/:id/payments` (`SPAYR-*`). Any payment exceeding `pendingBalancePaise` aborts cleanly with **`422 PAYROLL_OVERPAYMENT`**.
4. **Printable Salary Slip (`GET /api/shop/payroll/:id/slip`):** Returns `STAFF_SALARY_SLIP` JSON with shop letterhead details, policy denominator, attendance summary, advance recoveries, and full disbursement history.
