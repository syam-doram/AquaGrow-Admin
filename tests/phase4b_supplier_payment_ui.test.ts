import assert from 'node:assert/strict';
import test from 'node:test';
import {
  DEFAULT_ERP_ROLE_PERMISSIONS,
  FINANCIAL_ONLY_PERMISSIONS,
  hasErpPermission,
  isFinancialRole,
} from '../src/erp/rbac/erpPermissions.ts';
import {
  computePoPaymentPreview,
  formatPoDueStatusText,
  resolvePaymentAllocatedToPoPaise,
  SUPPLIER_PAYMENT_PROOF_OPTIONS,
  supplierPaymentProofForRequest,
  supplierPaymentProofLabel,
  validateSupplierPaymentSubmission,
} from '../src/erp/utils/supplierPaymentHelpers.ts';

test('Admin PO payment preview handles partial, full, explicit advance, and blocks silent over-allocation', () => {
  // 1. Partial payment on Rs 49,500 due
  const partial = computePoPaymentPreview({
    remainingPayablePaise: 4950000,
    enteredRupees: '20000',
    allowAdvanceOnExcess: false,
    isFinancialUser: true,
  });
  assert.equal(partial.enteredPaise, 2000000);
  assert.equal(partial.allocatedToPoPreviewPaise, 2000000);
  assert.equal(partial.remainingAfterPaise, 2950000);
  assert.equal(partial.excessAdvancePreviewPaise, 0);
  assert.equal(partial.exceedsRemainingWithoutAdvance, false);
  assert.equal(partial.error, null);

  // 2. Full payment settles remaining cleanly
  const full = computePoPaymentPreview({
    remainingPayablePaise: 4950000,
    enteredRupees: 49500,
    allowAdvanceOnExcess: false,
    isFinancialUser: true,
  });
  assert.equal(full.remainingAfterPaise, 0);
  assert.equal(full.error, null);

  // 3. Over-allocation blocked unless explicit advance opted in
  const blocked = computePoPaymentPreview({
    remainingPayablePaise: 4950000,
    enteredRupees: '60000',
    allowAdvanceOnExcess: false,
    isFinancialUser: true,
  });
  assert.equal(blocked.exceedsRemainingWithoutAdvance, true);
  assert.match(blocked.error || '', /exceeds remaining/i);

  // 4. Explicit advance allowed separates PO settlement from excess advance
  const adv = computePoPaymentPreview({
    remainingPayablePaise: 4950000,
    enteredRupees: '60000',
    allowAdvanceOnExcess: true,
    isFinancialUser: true,
  });
  assert.equal(adv.exceedsRemainingWithoutAdvance, false);
  assert.equal(adv.allocatedToPoPreviewPaise, 4950000);
  assert.equal(adv.excessAdvancePreviewPaise, 1050000);
  assert.equal(adv.remainingAfterPaise, 0);
  assert.equal(adv.error, null);

  // 5. Non-financial explicit staff submitter sees zero financial leakages
  const staffPreview = computePoPaymentPreview({
    remainingPayablePaise: 4950000,
    enteredRupees: '25000',
    allowAdvanceOnExcess: false,
    isFinancialUser: false,
  });
  assert.equal(staffPreview.allocatedToPoPreviewPaise, 0);
  assert.equal(staffPreview.remainingAfterPaise, 0);
  assert.equal(staffPreview.error, null);
});

test('Multi-PO payment allocation slice resolves strictly to current PO share without double counting', () => {
  const spay = {
    _id: 'pay1',
    paymentNumber: 'SPAY-20261217-0001',
    amountPaise: 10256189,
    poAllocations: [
      { purchaseOrderId: 'po1', poNumber: 'PO-20261207-0002', allocatedAmountPaise: 5306189, status: 'ACTIVE' },
      { purchaseOrderId: 'po2', poNumber: 'PO-20261217-0002', allocatedAmountPaise: 4950000, status: 'ACTIVE' },
    ],
  };

  const s1 = resolvePaymentAllocatedToPoPaise(spay, 'po1');
  assert.equal(s1.allocatedPaise, 5306189);
  assert.equal(s1.isMultiPo, true);
  assert.equal(s1.totalAllocationsCount, 2);

  const s2 = resolvePaymentAllocatedToPoPaise(spay, 'po2');
  assert.equal(s2.allocatedPaise, 4950000);
  assert.equal(s2.isMultiPo, true);
});

test('Supplier payment form validation & overdue status badges enforce cheque number and independent status', () => {
  const chqMissing = validateSupplierPaymentSubmission({
    amount: '1000',
    paidAt: '2026-12-17',
    method: 'Cheque',
    chequeNumber: '',
  });
  assert.match(chqMissing || '', /Cheque number/i);

  const valid = validateSupplierPaymentSubmission({
    amount: '1000',
    paidAt: '2026-12-17',
    method: 'Cheque',
    chequeNumber: 'CHQ-123',
  });
  assert.equal(valid, null);

  const overdueBadge = formatPoDueStatusText({
    paymentStatus: 'partial',
    isOverdue: true,
    overdueDays: 5,
    remainingPayablePaise: 150000,
  });
  assert.equal(overdueBadge.tone, 'red');
  assert.equal(overdueBadge.label, 'Overdue 5d');
});

test('Admin RBAC keeps purchases:payments:submit off default staff roles & locks verify/reverse to financial admins', () => {
  assert.equal(FINANCIAL_ONLY_PERMISSIONS.has('purchases:payments:verify'), true);
  assert.equal(FINANCIAL_ONLY_PERMISSIONS.has('purchases:payments:reverse'), true);
  assert.equal(FINANCIAL_ONLY_PERMISSIONS.has('purchases:payments:submit'), false);

  for (const r of ['shop_manager', 'billing_staff', 'stock_staff', 'inventory_admin', 'operations_admin']) {
    assert.equal(
      (DEFAULT_ERP_ROLE_PERMISSIONS[r] || []).includes('purchases:payments:submit'),
      false,
      `${r} must NOT auto-grant purchases:payments:submit`
    );
    assert.equal(hasErpPermission(r, 'purchases:payments:verify', r, ['purchases:payments:verify']), false);
    assert.equal(hasErpPermission(r, 'purchases:payments:reverse', r, ['purchases:payments:reverse']), false);
  }

  // Explicit grant works ONLY for submit
  assert.equal(
    hasErpPermission('operations_admin', 'purchases:payments:submit', 'operations_admin', ['purchases:payments:submit']),
    true
  );
  assert.equal(isFinancialRole('finance_admin', 'finance_admin'), true);
  assert.equal(hasErpPermission('finance_admin', 'purchases:payments:verify'), true);
  assert.equal(hasErpPermission('finance_admin', 'purchases:payments:reverse'), true);
});


test('Every Supplier Payment proof dropdown value is canonical; None is omitted and old receipts have readable labels', () => {
  assert.deepEqual(SUPPLIER_PAYMENT_PROOF_OPTIONS.map(({ value }) => supplierPaymentProofForRequest(value)), [
    undefined, 'UTR', 'SCREENSHOT', 'UPI_RECEIPT', 'BANK_STATEMENT', 'CASH_RECEIPT', 'CHEQUE_COPY', 'CLEARED_CHEQUE', 'OTHER',
  ]);
  assert.equal(JSON.stringify({ proofType: supplierPaymentProofForRequest('NONE') }), '{}');
  assert.equal(supplierPaymentProofLabel('UPI_SCREENSHOT'), 'UPI / Payment Screenshot');
  assert.equal(supplierPaymentProofLabel('RECEIPT'), 'Cash Receipt');
  assert.equal(supplierPaymentProofLabel('CHEQUE_COPY'), 'Cheque Copy');
  assert.equal(supplierPaymentProofLabel('CLEARED_CHEQUE'), 'Cleared Cheque Evidence');
  assert.equal(supplierPaymentProofLabel('NONE'), undefined);
  assert.equal(supplierPaymentProofLabel(undefined), undefined);
});
