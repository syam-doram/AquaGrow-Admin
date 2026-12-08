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
