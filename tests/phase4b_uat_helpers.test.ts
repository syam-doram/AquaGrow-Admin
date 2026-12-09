import assert from 'node:assert/strict';
import test from 'node:test';
import {
  ALLOWED_BASE_STOCK_UNITS,
  baseQtyToPackages,
  computeBaseUnitsPerPackage,
  formatPackageAndBaseDisplay,
  isValidStockUnit,
  validateProductUnitConfig,
} from '../src/erp/utils/packageConversion.ts';
import { computeReceiptDisplaySummary } from '../src/erp/utils/billingPreview.ts';

test('Admin packageConversion rejects numeric baseStockUnit codes and resolves Virkon 500g accurately', () => {
  for (const invalid of ['1', '2', '4', '5', '10', '', '   ']) {
    assert.equal(isValidStockUnit(invalid), false);
  }
  for (const allowed of ALLOWED_BASE_STOCK_UNITS) {
    assert.equal(isValidStockUnit(allowed), true);
  }

  const virkonBrokenBase = {
    packageType: 'Bottle',
    packSize: 500,
    unit: 'g',
    baseStockUnit: '2',
  };
  const vInfo = validateProductUnitConfig(virkonBrokenBase);
  assert.equal(vInfo.valid, false);
  assert.equal(vInfo.suggestedBaseStockUnit, 'g');
  assert.match(vInfo.reason || '', /Invalid Base Stock Unit "2"/i);

  // Even while unmigrated in staging, 1000g Virkon must resolve to 2 Bottles (NEVER 1,000 Bottles)
  assert.equal(computeBaseUnitsPerPackage(virkonBrokenBase), 500);
  assert.equal(baseQtyToPackages(1000, 500), 2);
  const disp = formatPackageAndBaseDisplay(1000, virkonBrokenBase);
  assert.equal(disp.packageLabel, '2 Bottles');
  assert.equal(disp.secondaryLabel, '1000 g');
});

test('Admin computeReceiptDisplaySummary hides product discount on overall-only bills and reconciles combined discounts', () => {
  const overallOnly = {
    productDiscountTotalPaise: 0,
    overallDiscountPaise: 25000,
    discountTotalPaise: 25000,
    subtotalPaise: 778510,
    gstTotalPaise: 90325,
    totalAmountPaise: 868835,
    items: [
      { productName: 'ALPHA', quantity: 1, gstPercent: 0, originalTotalPaise: 217465, discountAmountPaise: 6083, totalPaise: 211382 },
      { productName: 'PRO SOFT', quantity: 2, gstPercent: 18, originalTotalPaise: 171990, discountAmountPaise: 4810, totalPaise: 167180 },
      { productName: 'K-MAX', quantity: 2, gstPercent: 18, originalTotalPaise: 262200, discountAmountPaise: 7334, totalPaise: 254866 },
      { productName: 'BIOTIC', quantity: 1, gstPercent: 0, originalTotalPaise: 67200, discountAmountPaise: 1879, totalPaise: 65321 },
      { productName: 'Soda Mix', quantity: 2, gstPercent: 18, originalTotalPaise: 174980, discountAmountPaise: 4894, totalPaise: 170086 },
    ],
  };
  const s1 = computeReceiptDisplaySummary(overallOnly);
  assert.equal(s1.hasAnyProductDiscount, false);
  assert.equal(s1.itemsSubtotalPaise, 893835);
  assert.equal(s1.billDiscountPaise, 25000);
  assert.equal(s1.itemsSubtotalPaise - s1.billDiscountPaise, 868835);

  const combined = {
    productDiscountTotalPaise: 10000,
    overallDiscountPaise: 5000,
    discountTotalPaise: 15000,
    totalAmountPaise: 185000,
    items: [
      { productName: 'ExclProd', quantity: 1, gstPercent: 18, sellingTaxBasis: 'exclusive', originalTotalPaise: 100000, productDiscountPaise: 10000, allocatedBillDiscountPaise: 2368, discountAmountPaise: 12368, totalPaise: 87632 },
      { productName: 'InclProd', quantity: 1, gstPercent: 18, sellingTaxBasis: 'inclusive', originalTotalPaise: 100000, productDiscountPaise: 0, allocatedBillDiscountPaise: 2632, discountAmountPaise: 2632, totalPaise: 97368 },
    ],
  };
  const s2 = computeReceiptDisplaySummary(combined);
  assert.equal(s2.hasAnyProductDiscount, true);
  assert.equal(s2.lines[0].productDiscPaise, 10000);
  assert.equal(s2.lines[0].displayTotalPaise, 90000);
  assert.equal(s2.lines[1].productDiscPaise, 0);
  assert.equal(s2.lines[1].displayTotalPaise, 100000);
  assert.equal(s2.itemsSubtotalPaise, 190000);
  assert.equal(s2.billDiscountPaise, 5000);
  assert.equal(s2.itemsSubtotalPaise - s2.billDiscountPaise, s2.grandTotalPaise);
});
