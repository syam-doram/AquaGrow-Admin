import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import {
  ALL_ERP_PERMISSIONS,
  ERP_ROUTE_RULES,
  FINANCIAL_ONLY_PERMISSIONS,
  canAccessErpRule,
  hasErpPermission,
} from '../src/erp/rbac/erpPermissions';
import { translateErpLabel } from '../src/erp/i18n/erpLabels';
import { computeDayCloseCashPreview } from '../src/erp/utils/formatters';

test('Phase 5 Admin RBAC separates Cash/Bank permissions and restricts /erp/cash-bank to financial roles', () => {
  const phase5Perms = [
    'finance:accounts:view',
    'finance:accounts:manage',
    'finance:transfers:manage',
    'finance:entries:manage',
    'dayclose:reopen',
  ] as const;

  for (const p of phase5Perms) {
    assert.ok(ALL_ERP_PERMISSIONS.includes(p), `Missing ${p} in ALL_ERP_PERMISSIONS`);
  }

  for (const fp of ['finance:accounts:view', 'finance:accounts:manage', 'finance:transfers:manage', 'finance:entries:manage'] as const) {
    assert.equal(FINANCIAL_ONLY_PERMISSIONS.has(fp), true);
    assert.equal(hasErpPermission('owner', fp), true);
    assert.equal(hasErpPermission('finance_admin', fp), true);
    assert.equal(hasErpPermission('sales_admin', fp), false);
    assert.equal(hasErpPermission('operations_admin', fp), false);
    assert.equal(hasErpPermission('inventory_admin', fp), false);
  }
  assert.equal(hasErpPermission('accountant', 'finance:accounts:view'), true);

  const cashBankRule = ERP_ROUTE_RULES.find((r) => r.path === '/erp/cash-bank');
  assert.ok(cashBankRule);
  assert.equal(cashBankRule?.requireFinancial, true);
  assert.equal(canAccessErpRule('owner', cashBankRule!), true);
  assert.equal(canAccessErpRule('finance_admin', cashBankRule!), true);
  assert.equal(canAccessErpRule('accountant', cashBankRule!), true);
  assert.equal(canAccessErpRule('sales_admin', cashBankRule!), false);
  assert.equal(canAccessErpRule('operations_admin', cashBankRule!), false);
  assert.equal(canAccessErpRule('inventory_admin', cashBankRule!), false);
});

test('Phase 5 Admin Portal pages wire Cash/Bank Dashboard, Expenses Settle/Pay, Upgraded DayClose & All Reports', () => {
  const srcDir = path.resolve(process.cwd(), 'src');
  const cashBankSrc = fs.readFileSync(path.join(srcDir, 'erp/pages/ErpCashBankPage.tsx'), 'utf8');
  assert.ok(cashBankSrc.includes('reconcileFinanceAccountStatement'));
  assert.ok(cashBankSrc.includes('approveAccountOpeningBalance'));
  assert.ok(cashBankSrc.includes('createFinanceTransfer'));
  assert.ok(cashBankSrc.includes('createFinanceEntry'));
  assert.ok(cashBankSrc.includes('no live bank feed/sync is active'));

  const expensesSrc = fs.readFileSync(path.join(srcDir, 'erp/pages/ErpExpensesPage.tsx'), 'utf8');
  assert.ok(expensesSrc.includes('payGeneralExpense'));
  assert.ok(expensesSrc.includes('Unpaid Balance'));
  assert.ok(expensesSrc.includes('Settle / Pay'));

  const dayCloseSrc = fs.readFileSync(path.join(srcDir, 'erp/pages/ErpDayClosePage.tsx'), 'utf8');
  assert.ok(dayCloseSrc.includes('suggestedOpeningCashPaise'));
  assert.ok(dayCloseSrc.includes('Cash Counter Denominations Breakdown'));
  assert.ok(dayCloseSrc.includes('Mandatory Discrepancy / Variance Reason'));
  assert.ok(dayCloseSrc.includes('adjustDayClose'));

  const reportsSrc = fs.readFileSync(path.join(srcDir, 'erp/pages/ErpReportsPage.tsx'), 'utf8');
  for (const rTab of [
    'cash-book',
    'bank-book',
    'account-statement',
    'receipts-payments',
    'supplier-outstanding',
    'farmer-outstanding',
    'operating-expenses',
    'day-closings',
  ]) {
    assert.ok(reportsSrc.includes(rTab), `Missing report tab: ${rTab}`);
  }
  assert.ok(reportsSrc.includes('completenessWarning'));
  assert.ok(reportsSrc.includes('excludedNonPnlMovements'));

  assert.equal(translateErpLabel('en', 'nav.cashBank'), 'Cash & Bank Accounts');
  assert.ok(translateErpLabel('te', 'nav.cashBank').length > 3);

  const preview = computeDayCloseCashPreview({
    openingCash: '3000',
    cashSalesRupees: 1500,
    cashRecoveriesRupees: 500,
    cashRefundsRupees: 200,
    dailyExpenses: [{ amount: '300', paidFromCash: true }],
    actualCashBalance: '4500',
  });
  assert.equal(preview.expected, 4500);
  assert.equal(preview.variance, 0);
});
