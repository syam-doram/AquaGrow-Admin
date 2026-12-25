import assert from 'node:assert/strict';
import { test } from 'node:test';
import { resolveMasterPackageRateInfo, resolveDraftPoRate, estimateDraftPoLinePaise, buildDraftFormFromPoDetail } from '../src/erp/utils/poLifecycleHelpers';

const product = { _id: 'p1', purchaseRatePaise: 80000, mrpPaise: 140000, gstRate: 18, rateTaxBasis: 'exclusive' };
test('blank rate estimates current master and GST including discounts, excluding free packages', () => {
  const form = buildDraftFormFromPoDetail({ items: [{ productId: 'p1', ratePaise: 0, orderedPackages: 5, freeQty: 2, discountPercent: 10 }] }, [product], true);
  const line = form.items[0];
  assert.equal(line.rate, '');
  assert.deepEqual(resolveDraftPoRate(line), { rate: 800, manual: false, taxBasis: 'exclusive', gstPercent: 18 });
  assert.equal(estimateDraftPoLinePaise(line), 424800);
});
test('existing positive rate and GST stay saved when master changes', () => {
  const line = buildDraftFormFromPoDetail({ items: [{ productId: 'p1', ratePaise: 75000, orderedPackages: 1, gstPercent: 5, taxBasis: 'inclusive' }] }, [product], true).items[0];
  assert.equal(line.rate, '750');
  assert.deepEqual(resolveDraftPoRate(line), { rate: 750, manual: true, taxBasis: 'inclusive', gstPercent: 5 });
});
test('missing or zero rate is not replaced by MRP; per base unit uses package size', () => {
  assert.equal(resolveMasterPackageRateInfo({ ...product, purchaseRatePaise: 0 }).rate, null);
  assert.equal(resolveMasterPackageRateInfo({ ...product, purchaseRatePaise: 8000, pricingBasis: 'per_base_unit', baseUnitsPerPackage: 10 }).rate, 800);
});
