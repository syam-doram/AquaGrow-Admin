import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import {
  filterBuyerOptions,
  filterReceivablesForBuyer,
  hasBuyerSelectionForTargets,
  mergePreservedBuyerOptions,
  normalizeBuyerOptionsResponse,
} from '../src/erp/utils/buyerSelectionHelpers.ts';

test('Phase A Admin buyer helpers normalize, search, preserve inactive buyers on edit, and restrict payment targets', () => {
  const normalized = normalizeBuyerOptionsResponse({
    items: [
      { _id: 'b1', buyerCode: 'BUY-2026-0001', buyerName: 'Murali', mobileNumber: '9876543210', location: 'Kakinada', isActive: true },
      { _id: 'b2', buyerCode: 'BUY-2026-0002', buyerName: 'Coastal Marine', mobileNumber: '9123456780', location: 'Nellore', isActive: false },
    ],
  });
  assert.equal(normalized.length, 2);
  assert.equal(filterBuyerOptions(normalized, 'Murali').length, 1);

  const preserved = mergePreservedBuyerOptions(
    normalized.filter((b) => b.isActive),
    { _id: 'b2', buyerCode: 'BUY-2026-0002', buyerName: 'Coastal Marine', isActive: false }
  );
  assert.equal(preserved.length, 2);
  assert.equal(preserved[0]._id, 'b2');

  const receivables = [
    { key: 'r1', buyerId: 'b1', buyerName: 'Murali' },
    { key: 'r2', buyerId: 'b2', buyerName: 'Coastal Marine' },
    { key: 'r3', externalBuyerName: 'Suresh', buyerName: 'Suresh', buyerMobile: '9988776655' },
  ];

  // Unselected buyer returns empty (never leaks unrelated buyer obligations)
  assert.equal(hasBuyerSelectionForTargets({ buyerMode: 'registered', buyerId: '' }), false);
  assert.deepEqual(filterReceivablesForBuyer({ receivables, buyerMode: 'registered', buyerId: '' }), []);
  assert.deepEqual(filterReceivablesForBuyer({ receivables, buyerMode: 'registered', buyerId: 'b1' }).map((x) => x.key), ['r1']);
  assert.deepEqual(filterReceivablesForBuyer({ receivables, buyerMode: 'external', externalBuyerMobile: '9988776655' }).map((x) => x.key), ['r3']);
});

test('Phase A Admin Harvest Settlement and Buyer Payments use SearchableBuyerSelect and strict payer target locks', async () => {
  const rootDir = path.resolve(import.meta.dirname, '..');
  const [harvestSrc, paymentsSrc] = await Promise.all([
    fs.readFile(path.join(rootDir, 'src', 'erp', 'pages', 'ErpHarvestSettlementPage.tsx'), 'utf8'),
    fs.readFile(path.join(rootDir, 'src', 'erp', 'pages', 'ErpBuyerPaymentsPage.tsx'), 'utf8'),
  ]);

  assert.ok(harvestSrc.includes('SearchableBuyerSelect'));
  assert.ok(paymentsSrc.includes('SearchableBuyerSelect'));
  assert.ok(paymentsSrc.includes('filterReceivablesForBuyer'));
});
