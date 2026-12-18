import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';

test('Phase 6 Admin Cash & Bank page supports unconfigured setup, cutoff modes, and Reconciliation Queue', () => {
  const srcDir = path.resolve(process.cwd(), 'src');
  const cashBankSrc = fs.readFileSync(path.join(srcDir, 'erp/pages/ErpCashBankPage.tsx'), 'utf8');
  const apiSrc = fs.readFileSync(path.join(srcDir, 'erp/services/shopErpApi.ts'), 'utf8');

  assert.ok(cashBankSrc.includes('dashboard?.kpis || dashboard?.summary'));
  assert.ok(cashBankSrc.includes('Owner Opening Balance &amp; Bank Setup Required'));
  assert.ok(cashBankSrc.includes('Owner Opening Setup Pending'));
  assert.ok(cashBankSrc.includes('CUTOFF_DATE'));
  assert.ok(cashBankSrc.includes('FULL_HISTORICAL_BACKFILL'));
  assert.ok(cashBankSrc.includes('openingCutoffDate'));
  assert.ok(cashBankSrc.includes('Reconciliation-Required Queue'));
  assert.ok(cashBankSrc.includes('listFinanceReconciliationQueue'));
  assert.ok(cashBankSrc.includes('resolveFinanceReconciliationItem'));

  assert.ok(apiSrc.includes('/shop/finance/reconciliation-queue'));
  assert.ok(apiSrc.includes('approveAccountOpeningBalance'));
  assert.ok(apiSrc.includes('openingBalanceMode'));
});
