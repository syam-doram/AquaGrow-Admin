import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import {
  computeDayCloseCashPreview,
  computeHarvestSettlementPreview,
  formatDateDMY,
  formatDateTimeIST,
  formatErpError,
  formatIndianNumber,
  formatINR,
  formatINRFromPair,
  getIstDateKey,
  paiseToRupees,
  resolveAmountRupees,
  rupeesToPaise,
} from '../src/erp/utils/formatters';
import { computeProductPricingPreview } from '../src/erp/utils/productPricing';
import { computeAdminCartPreview } from '../src/erp/utils/billingPreview';
import {
  buildDraftFormFromCopyPrefill,
  buildDraftFormFromPoDetail,
  isPoCancellableStatus,
  isPoCloneableStatus,
  normalizePoStatusKey,
  PO_CANCELLATION_REASONS,
  resolvePoPrintSummary,
  validatePoCancelInput,
} from '../src/erp/utils/poLifecycleHelpers';
import { translateErpLabel } from '../src/erp/i18n/erpLabels';
import {
  ALL_ERP_PERMISSIONS,
  ERP_ROUTE_RULES,
  canAccessErpRule,
  hasErpPermission,
  isFinancialRole,
  isSuperAdminRole,
  normalizeRoleKey,
} from '../src/erp/rbac/erpPermissions';

const ADMIN_SRC_DIR = path.resolve(process.cwd(), 'src');

function collectTsFiles(dir: string): string[] {
  const out: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...collectTsFiles(full));
    else if (/\.(ts|tsx)$/.test(entry.name)) out.push(full);
  }
  return out;
}

test('INR paise/rupee arithmetic avoids floating-point drift and uses Indian grouping', () => {
  assert.equal(paiseToRupees(12345678), 123456.78);
  assert.equal(rupeesToPaise(199.99), 19999);
  assert.equal(rupeesToPaise('1050.5'), 105050);
  assert.equal(resolveAmountRupees(55000, 999), 550);
  assert.equal(resolveAmountRupees(null, 425), 425);
  assert.equal(formatINR(123456.78), '₹1,23,456.78');
  assert.equal(formatINR(55000, { isPaise: true }), '₹550.00');
  assert.equal(formatINRFromPair(null, null), '—');
  assert.equal(formatIndianNumber(100000), '1,00,000');
});

test('Date formatting uses DD-MM-YYYY anchored to Asia/Kolkata (IST)', () => {
  // 2026-12-03 20:00:00 UTC is 2026-12-04 01:30:00 IST
  const utcLateNight = '2026-12-03T20:00:00.000Z';
  assert.equal(formatDateDMY(utcLateNight), '04-12-2026');
  assert.equal(getIstDateKey(new Date(utcLateNight)), '2026-12-04');
  assert.match(formatDateTimeIST(utcLateNight), /^04-12-2026 .+ IST$/);
  assert.equal(formatDateDMY('invalid-date'), '—');
});

test('HTTP 401, 403, 409, and 422 error mapping returns clear operational messages', () => {
  assert.match(formatErpError({ status: 401, message: 'jwt expired' }), /401.*sign in/i);
  assert.match(formatErpError({ status: 403, message: 'Forbidden' }), /403.*(financial|permission)/i);
  assert.match(formatErpError({ status: 409, message: 'Duplicate PO' }), /Conflict.*409/i);
  assert.match(formatErpError({ status: 422, message: 'Product selling rate unapproved' }), /Policy.*422/i);
});

test('Canonical RBAC permission matrix separates financial and non-financial roles', () => {
  // Canonical permission count includes Buyer Master + Harvest + Buyer Payments + Supplier Payments + Cash/Bank + Cash Advances + Returns
  assert.equal(ALL_ERP_PERMISSIONS.length, 70);
  assert.equal(normalizeRoleKey('admin'), 'super_admin');
  assert.equal(hasErpPermission('shop_manager', 'farmers:advances:request'), true);
  assert.equal(hasErpPermission('shop_manager', 'farmers:advances:approve'), false);
  assert.equal(hasErpPermission('finance_admin', 'farmers:advances:approve'), true);
  assert.equal(hasErpPermission('shop_manager', 'sales:return:request'), true);
  assert.equal(hasErpPermission('shop_manager', 'sales:return:approve'), false);
  assert.equal(hasErpPermission('finance_admin', 'sales:return:approve'), true);
  assert.equal(hasErpPermission('finance_admin', 'inventory:quarantine:writeoff'), true);

  // Financial roles
  for (const r of ['owner', 'super_admin', 'admin', 'finance_admin', 'accountant']) {
    assert.equal(isFinancialRole(r), true, `Expected ${r} to have financial access`);
    assert.equal(hasErpPermission(r, 'finance:profit:view'), true);
    assert.equal(hasErpPermission(r, 'purchases:rates:view'), true);
    assert.equal(hasErpPermission(r, 'payroll:view'), true);
  }

  // Non-financial operational/shop roles
  for (const r of ['shop_admin', 'inventory_admin', 'sales_admin', 'operations_admin', 'support_admin', 'hr_admin', 'technical_admin']) {
    assert.equal(isFinancialRole(r), false, `Expected ${r} NOT to have financial access`);
    assert.equal(hasErpPermission(r, 'finance:profit:view'), false);
    assert.equal(hasErpPermission(r, 'purchases:rates:view'), false);
    assert.equal(hasErpPermission(r, 'payroll:view'), false);
  }

  // Super-admin roles only can edit roles
  assert.equal(isSuperAdminRole('owner'), true);
  assert.equal(isSuperAdminRole('super_admin'), true);
  assert.equal(isSuperAdminRole('shop_admin'), false);
  assert.equal(hasErpPermission('shop_admin', 'roles:manage'), false);
  assert.equal(hasErpPermission('owner', 'roles:manage'), true);
});

test('Navigation & route guards expose role-appropriate Shop ERP items and block unauthorized routes', () => {
  const supportNav = ERP_ROUTE_RULES.filter((r) => canAccessErpRule('support_admin', r)).map((r) => r.path);
  assert.ok(supportNav.includes('/erp/dashboard'));
  assert.ok(supportNav.includes('/erp/farmers'));
  assert.ok(!supportNav.includes('/erp/purchases'));
  assert.ok(!supportNav.includes('/erp/reports'));
  assert.ok(!supportNav.includes('/erp/ledger'));

  const inventoryNav = ERP_ROUTE_RULES.filter((r) => canAccessErpRule('inventory_admin', r)).map((r) => r.path);
  assert.ok(inventoryNav.includes('/erp/products'));
  assert.ok(inventoryNav.includes('/erp/products/review'));
  assert.ok(inventoryNav.includes('/erp/purchases'));
  assert.ok(inventoryNav.includes('/erp/purchase-calendar'));
  assert.ok(inventoryNav.includes('/erp/inventory'));
  assert.ok(!inventoryNav.includes('/erp/ledger'));
  assert.ok(!inventoryNav.includes('/erp/payroll'));
  assert.ok(!inventoryNav.includes('/erp/expenses'));

  const hrNav = ERP_ROUTE_RULES.filter((r) => canAccessErpRule('hr_admin', r)).map((r) => r.path);
  assert.ok(hrNav.includes('/erp/attendance'));
  assert.ok(hrNav.includes('/erp/staff'));
  assert.ok(!hrNav.includes('/erp/payroll'));
  assert.ok(!hrNav.includes('/erp/expenses'));

  const financeNav = ERP_ROUTE_RULES.filter((r) => canAccessErpRule('finance_admin', r)).map((r) => r.path);
  assert.ok(financeNav.includes('/erp/reports'));
  assert.ok(financeNav.includes('/erp/ledger'));
  assert.ok(financeNav.includes('/erp/dayclose'));
  // finance_admin has audit:view so it can view the governance audit tab, while sales_admin cannot access /erp/staff
  const salesNav = ERP_ROUTE_RULES.filter((r) => canAccessErpRule('sales_admin', r)).map((r) => r.path);
  assert.ok(!salesNav.includes('/erp/staff'));
  assert.ok(!salesNav.includes('/erp/purchases'));

  const opsRules = ERP_ROUTE_RULES.filter((r) => r.section === 'operations').map((r) => r.path);
  const buyersIdx = opsRules.indexOf('/erp/buyers');
  const harvestsIdx = opsRules.indexOf('/erp/harvests');
  assert.ok(buyersIdx >= 0 && harvestsIdx === buyersIdx + 1, 'Buyers menu item must appear directly above Harvest Settlements');
});

test('Existing AquaGrow mobile, IoT, provider, and platform routes remain preserved separately from /erp/*', () => {
  const appTsx = fs.readFileSync(path.join(ADMIN_SRC_DIR, 'App.tsx'), 'utf8');
  for (const mobileRoute of [
    'path="/farm-intelligence"',
    'path="/alerts"',
    'path="/iot-devices"',
    'path="/harvests"',
    'path="/products"',
    'path="/providers"',
    'path="/subscriptions"',
    'path="/rbac"',
    'path="/shop-orders"',
  ]) {
    assert.ok(appTsx.includes(mobileRoute), `Missing preserved platform route: ${mobileRoute}`);
  }
  for (const erpRoute of [
    'path="/erp/dashboard"',
    'path="/erp/companies"',
    'path="/erp/suppliers"',
    'path="/erp/products"',
    'path="/erp/products/review"',
    'path="/erp/purchases"',
    'path="/erp/purchase-calendar"',
    'path="/erp/inventory"',
    'path="/erp/farmers"',
    'path="/erp/cultures"',
    'path="/erp/sales"',
    'path="/erp/sales-calendar"',
    'path="/erp/ledger"',
    'path="/erp/buyers"',
    'path="/erp/harvests"',
    'path="/erp/returns-consignment"',
    'path="/erp/dayclose"',
    'path="/erp/expenses"',
    'path="/erp/attendance"',
    'path="/erp/payroll"',
    'path="/erp/staff"',
    'path="/erp/reports"',
  ]) {
    assert.ok(appTsx.includes(erpRoute), `Missing Phase 3 ERP route: ${erpRoute}`);
  }
});

test('Frontend security & contract scan: no prod fallback URLs, no /api/ double prefix, no fabricated endpoints or real WhatsApp dispatch', () => {
  const files = collectTsFiles(ADMIN_SRC_DIR);
  for (const file of files) {
    const content = fs.readFileSync(file, 'utf8');
    const rel = path.relative(process.cwd(), file).replace(/\\/g, '/');

    assert.equal(
      /https?:\/\/aquagrow\.onrender\.com/i.test(content),
      false,
      `Found hardcoded production URL in ${rel}`
    );
    assert.equal(
      /GEMINI_API_KEY/.test(content),
      false,
      `Found GEMINI_API_KEY reference in ${rel}`
    );

    if (rel.startsWith('src/erp/')) {
      assert.equal(
        /apiFetch\s*\(\s*['"`]\/api\//.test(content) || /erpMutate\s*\(\s*['"`]\/api\//.test(content),
        false,
        `Found forbidden /api/ prefix in apiFetch/erpMutate inside ${rel}`
      );
      assert.equal(
        /\/whatsapp\/send|sendWhatsApp/i.test(content),
        false,
        `Found forbidden live WhatsApp send call in ${rel}`
      );
    }
  }
});

test('Confidential financial redaction and workflow guards are wired across ERP pages', () => {
  const erpDir = path.join(ADMIN_SRC_DIR, 'erp');
  const productReview = fs.readFileSync(path.join(erpDir, 'pages/ErpProductReviewPage.tsx'), 'utf8');
  assert.ok(productReview.includes('getProductAdminReview'), 'CPF-12 review page must load /products/admin-review');
  assert.ok(productReview.includes('SELLING_RATE_EXCEEDS_MRP'), 'Product review page must highlight CPF-12 MRP discrepancy');
  assert.equal(/purchaseRatePaise|landedCostPerUnitPaise/.test(productReview), false, 'Admin pricing review page must not render wholesale purchase rates');

  const productDetail = fs.readFileSync(path.join(erpDir, 'pages/ErpProductDetailPage.tsx'), 'utf8');
  assert.ok(productDetail.includes('isFinancial'), 'Product detail page must gate wholesale cost fields behind isFinancialRole');

  const harvestPage = fs.readFileSync(path.join(erpDir, 'pages/ErpHarvestSettlementPage.tsx'), 'utf8');
  assert.ok(harvestPage.includes('shopAuthorizedToHandleProceeds'));
  assert.ok(harvestPage.includes('getHarvestSettlementStatement'));
  assert.ok(harvestPage.includes('without double-counting'));
  assert.ok(harvestPage.includes('Parcel Harvest'), 'Harvest settlements must display Parcel Harvest');
  assert.ok(harvestPage.includes('Final Harvest'), 'Harvest settlements must display Final Harvest');
  assert.equal(/Partial Harvest/.test(harvestPage), false, 'Partial Harvest label must be replaced with Parcel Harvest');
  assert.ok(harvestPage.includes('isFinancialRole'), 'Harvest page must gate commission controls behind financial RBAC');
  assert.ok(harvestPage.includes('useState(false)'), 'Proceeds auth & settleImmediately must default to false');

  const buyerDetail = fs.readFileSync(path.join(erpDir, 'pages/ErpBuyerDetailPage.tsx'), 'utf8');
  assert.ok(buyerDetail.includes('getBuyerHarvests'), 'Buyer detail page must load linked harvest history');

  const dayClosePage = fs.readFileSync(path.join(erpDir, 'pages/ErpDayClosePage.tsx'), 'utf8');
  assert.ok(dayClosePage.includes('applyStockAdjustment'));
  assert.ok(dayClosePage.includes('getDayClosePreview'));

  const staffPage = fs.readFileSync(path.join(erpDir, 'pages/ErpStaffPage.tsx'), 'utf8');
  assert.ok(staffPage.includes('createShopRole'));
  assert.ok(staffPage.includes('assignUserRole'));
  assert.ok(staffPage.includes('/erp/expenses'));
  assert.ok(staffPage.includes('/erp/attendance'));
  assert.ok(staffPage.includes('/erp/payroll'));

  const salesCalPage = fs.readFileSync(path.join(erpDir, 'pages/ErpSalesCalendarPage.tsx'), 'utf8');
  assert.ok(salesCalPage.includes('getSalesCalendar'));
  assert.ok(salesCalPage.includes('getSalesDaily'));

  const purchCalPage = fs.readFileSync(path.join(erpDir, 'pages/ErpPurchaseCalendarPage.tsx'), 'utf8');
  assert.ok(purchCalPage.includes('redactedFinancials'));

  const expensesPage = fs.readFileSync(path.join(erpDir, 'pages/ErpExpensesPage.tsx'), 'utf8');
  assert.ok(expensesPage.includes('reverseGeneralExpense'));
  assert.ok(expensesPage.includes('isFinancial'));

  const payrollPage = fs.readFileSync(path.join(erpDir, 'pages/ErpPayrollPage.tsx'), 'utf8');
  assert.ok(payrollPage.includes('getPayrollSlip'));
  assert.ok(payrollPage.includes('salaryPolicy'));
  assert.ok(payrollPage.includes('ErpRestrictedPanel'));

  const returnsPage = fs.readFileSync(path.join(erpDir, 'pages/ErpReturnsConsignmentPage.tsx'), 'utf8');
  assert.ok(returnsPage.includes('getSaleReturnCreditNote'));
  assert.ok(returnsPage.includes('Quarantine'));
  assert.ok(returnsPage.includes('unsettledSoldQuantity'));

  const farmerDetail = fs.readFileSync(path.join(erpDir, 'pages/ErpFarmerDetailPage.tsx'), 'utf8');
  assert.ok(farmerDetail.includes('isFinancial'), 'Farmer detail must gate cheques/opening-balance/adjustments');

  const purchasesPage =
    fs.readFileSync(path.join(erpDir, 'pages/ErpPurchasesPage.tsx'), 'utf8') +
    '\n' +
    fs.readFileSync(path.join(erpDir, 'components/PurchaseOrderDetailWorkspace.tsx'), 'utf8');
  assert.ok(purchasesPage.includes('isFinancial'), 'Purchases page must gate wholesale supplier prices');
  assert.ok(purchasesPage.includes('Reason not recorded'), 'Legacy cancelled POs must display Reason not recorded');
  assert.ok(purchasesPage.includes('Not Applicable'), 'Cancelled POs must display Not Applicable reconciliation');
  assert.ok(purchasesPage.includes('Edit Draft PO'), 'Purchases page must expose Edit Draft PO button');
  assert.ok(purchasesPage.includes('Clone Order'), 'Purchases page must expose Clone Order button');
  assert.ok(purchasesPage.includes('Reorder'), 'Purchases page must expose Reorder button');

  const reportsPage = fs.readFileSync(path.join(erpDir, 'pages/ErpReportsPage.tsx'), 'utf8');
  assert.ok(reportsPage.includes('ErpRestrictedPanel'), 'Reports page must restrict financial profit/purchases tabs');

  const buyersPage = fs.readFileSync(path.join(erpDir, 'pages/ErpBuyersPage.tsx'), 'utf8');
  assert.ok(buyersPage.includes('isFinancial'), 'Buyers page must gate commission & bank fields behind isFinancialRole');
  const buyerDetailPage = fs.readFileSync(path.join(erpDir, 'pages/ErpBuyerDetailPage.tsx'), 'utf8');
  assert.ok(buyerDetailPage.includes('isFinancial'), 'Buyer detail page must gate commission, terms & bank fields behind isFinancialRole');

  const farmersPage = fs.readFileSync(path.join(erpDir, 'pages/ErpFarmersPage.tsx'), 'utf8');
  assert.ok(farmersPage.includes('activeCultureCount') && farmersPage.includes('completedCultureCount'), 'Farmer list must render active/completed culture counts');
  const farmerDetailPage = fs.readFileSync(path.join(erpDir, 'pages/ErpFarmerDetailPage.tsx'), 'utf8');
  assert.ok(farmerDetailPage.includes('/erp/cultures/') && farmerDetailPage.includes('getFarmerHarvests'), 'Farmer detail must link clickable cultures and load real harvests');
  const cultureDetailPage = fs.readFileSync(path.join(erpDir, 'pages/ErpCultureDetailPage.tsx'), 'utf8');
  assert.ok(cultureDetailPage.includes('getCultureDetails') && cultureDetailPage.includes('End Culture'), 'Culture detail must wire 6 tabs and End Culture action');
});

test('Harvest settlement preview separates buyer-paid commission, caps recovery, and supports all 3 payment arrangements', () => {
  // Buyer-paid commission is NEVER deducted from farmer proceeds; total buyer obligation = gross + commission
  const fullViaKakatiya = computeHarvestSettlementPreview({
    weightKg: 1000,
    ratePerKg: 280, // ₹2,80,000
    shopAuthorized: true,
    harvestArrangementType: 'KAKATIYA_ARRANGED',
    commissionApplicable: true,
    commissionPercent: 2, // ₹5,600 paid additionally by buyer
    paymentArrangement: 'FULL_VIA_KAKATIYA',
    expenses: [{ amount: 4400 }],
    currentCreditRupees: 350000,
    creditDeducted: 270000,
  });
  assert.equal(fullViaKakatiya.grossValue, 280000);
  assert.equal(fullViaKakatiya.buyerCommission, 5600);
  assert.equal(fullViaKakatiya.totalBuyerObligation, 285600);
  assert.equal(fullViaKakatiya.expTotal, 4400);
  assert.equal(fullViaKakatiya.netAfterCharges, 275600);
  assert.equal(fullViaKakatiya.maxDeductible, 275600);
  assert.equal(fullViaKakatiya.overMax, false);
  assert.equal(fullViaKakatiya.netPayable, 5600);
  assert.equal(fullViaKakatiya.expectedBuyerPaymentToKakatiya, 285600);
  assert.equal(fullViaKakatiya.expectedBuyerPaymentToFarmer, 0);
  assert.equal(fullViaKakatiya.expectedKakatiyaPayoutToFarmer, 5600);
  assert.equal(fullViaKakatiya.remainingDebt, 80000);

  // Prompt §6 exact example: ₹3,84,000 farmer-arranged external buyer, 0% commission, ₹1,00,000 credit recovery
  const farmerArrangedExample = computeHarvestSettlementPreview({
    weightKg: 1000,
    ratePerKg: 384,
    shopAuthorized: true,
    harvestArrangementType: 'FARMER_ARRANGED',
    commissionApplicable: false,
    commissionPercent: 0,
    paymentArrangement: 'CREDIT_RECOVERY_ONLY',
    expenses: [],
    currentCreditRupees: 100000,
    creditDeducted: 100000,
  });
  assert.equal(farmerArrangedExample.grossValue, 384000);
  assert.equal(farmerArrangedExample.buyerCommission, 0);
  assert.equal(farmerArrangedExample.totalBuyerObligation, 384000);
  assert.equal(farmerArrangedExample.proposedCreditRecovery, 100000);
  assert.equal(farmerArrangedExample.expectedBuyerPaymentToKakatiya, 100000);
  assert.equal(farmerArrangedExample.expectedBuyerPaymentToFarmer, 284000);
  assert.equal(farmerArrangedExample.expectedKakatiyaPayoutToFarmer, 0);

  // DIRECT_TO_FARMER forces credit recovery to 0 and keeps applicable commission separate to Kakatiya
  const direct = computeHarvestSettlementPreview({
    weightKg: 500,
    ratePerKg: 200,
    shopAuthorized: false,
    harvestArrangementType: 'FARMER_ARRANGED',
    commissionApplicable: true,
    commissionPercent: 2,
    paymentArrangement: 'DIRECT_TO_FARMER',
    expenses: [],
    currentCreditRupees: 40000,
    creditDeducted: 15000,
  });
  assert.equal(direct.directPaymentConflict, true);
  assert.equal(direct.proposedCreditRecovery, 0);
  assert.equal(direct.buyerCommission, 2000);
  assert.equal(direct.totalBuyerObligation, 102000);
  assert.equal(direct.expectedBuyerPaymentToKakatiya, 2000);
  assert.equal(direct.expectedBuyerPaymentToFarmer, 100000);
  assert.equal(direct.remainingDebt, 40000);

  // Over-deduction beyond min(netAfterCharges, currentCredit) flagged immediately
  const over = computeHarvestSettlementPreview({
    weightKg: 500,
    ratePerKg: 200,
    shopAuthorized: true,
    commissionApplicable: false,
    commissionPercent: 0,
    expenses: [],
    currentCreditRupees: 40000,
    creditDeducted: 50000,
  });
  assert.equal(over.maxDeductible, 40000);
  assert.equal(over.overMax, true);

  // Legacy unauthorized proceeds check zeros expenses and credit deduction cleanly
  const unauth = computeHarvestSettlementPreview({
    weightKg: 500,
    ratePerKg: 200,
    shopAuthorized: false,
    commissionApplicable: false,
    commissionPercent: 0,
    expenses: [{ amount: 2500 }],
    currentCreditRupees: 40000,
    creditDeducted: 20000,
  });
  assert.equal(unauth.commAmt, 0);
  assert.equal(unauth.expTotal, 0);
  assert.equal(unauth.reqDeduction, 0);
  assert.equal(unauth.netPayable, 100000);
  assert.equal(unauth.remainingDebt, 40000);
});

test('Day close cash reconciliation preview computes expected cash and variance accurately', () => {
  const dc = computeDayCloseCashPreview({
    openingCash: 5000,
    cashSalesRupees: 24500,
    cashRecoveriesRupees: 8000,
    cashRefundsRupees: 1500,
    dailyExpenses: [
      { amount: 600, paidFromCash: true },
      { amount: 1200, paidFromCash: false }, // paid via UPI/bank should not reduce drawer cash
    ],
    actualCashBalance: 35200,
  });
  // Expected = 5000 + 24500 + 8000 - 1500 - 600 = 35400
  assert.equal(dc.cashExpenses, 600);
  assert.equal(dc.expected, 35400);
  assert.equal(dc.actual, 35200);
  assert.equal(dc.variance, -200);
});

test('Bilingual EN / Telugu UI translation dictionary resolves both languages cleanly', () => {
  assert.equal(translateErpLabel('en', 'brand.name'), 'KAKATIYA AQUA NEEDS');
  assert.equal(translateErpLabel('te', 'brand.name'), 'కాకతీయ ఆక్వా నీడ్స్');
  assert.equal(translateErpLabel('te', 'nav.dashboard'), 'షాప్ డాష్‌బోర్డ్');
  assert.equal(translateErpLabel('te', 'nav.salesCalendar'), 'రోజువారీ అమ్మకాల క్యాలెండర్');
  assert.equal(translateErpLabel('te', 'nav.purchaseCalendar'), 'కొనుగోలు క్యాలెండర్');
  assert.equal(translateErpLabel('te', 'nav.expenses'), 'షాప్ సాధారణ ఖర్చులు');
  assert.equal(translateErpLabel('te', 'nav.attendance'), 'సిబ్బంది హాజరు & సెలవులు');
  assert.equal(translateErpLabel('te', 'nav.payroll'), 'జీతాల పట్టిక & అడ్వాన్సులు');
  assert.notEqual(translateErpLabel('te', 'pay.policyActual'), translateErpLabel('en', 'pay.policyActual'));
});

test('Product pricing preview uses integer paise MRP discounts (not cost markup) and GST-aware accounting profit', () => {
  const preview = computeProductPricingPreview({
    mrp: '1500',
    purchaseRate: '1000',
    rateTaxBasis: 'exclusive',
    gstRate: '5',
    cashSellingDiscountPercent: '10',
    creditSellingDiscountPercent: '5',
    allocatedFreightPerPkgPaise: 4000, // ₹40 allocated freight per package
  });

  // Purchase Rate Incl. GST = 1000 + 5% = 1050 (105000 paise)
  assert.equal(preview.purchaseRateInclGstPaise, 105000);
  // Purchase Disc % = ((1500 - 1050) / 1500) * 100 = 30%
  assert.equal(preview.purchaseDiscountPercent, 30);
  // Landed Net Cost = 1000 excl. GST + 40 allocated freight = 1040 (104000 paise)
  assert.equal(preview.landedCostNetPaise, 104000);

  // Cash Selling Rate = 1500 * (1 - 10/100) = 1350 GST-inclusive (135000 paise)
  assert.equal(preview.cash.sellingRatePaise, 135000);
  // Credit Selling Rate = 1500 * (1 - 5/100) = 1425 GST-inclusive (142500 paise)
  assert.equal(preview.credit.sellingRatePaise, 142500);

  // Net Revenue excl 5% GST: 1350 / 1.05 = 1285.71 (128571p); Profit = 128571 - 104000 = 24571p
  assert.equal(preview.cash.netRevenuePaise, 128571);
  assert.equal(preview.cash.grossProfitPaise, 24571);
  assert.equal(preview.cash.belowCost, false);

  // Credit Net Revenue = 1425 / 1.05 = 1357.14 (135714p); Profit = 135714 - 104000 = 31714p
  assert.equal(preview.credit.netRevenuePaise, 135714);
  assert.equal(preview.credit.grossProfitPaise, 31714);

  // Invalid discount > 100 or < 0 flagged; below-cost flagged
  const badDisc = computeProductPricingPreview({
    mrp: '1000',
    purchaseRate: '950',
    rateTaxBasis: 'inclusive',
    gstRate: '18',
    cashSellingDiscountPercent: '120',
    creditSellingDiscountPercent: '25',
  });
  assert.equal(badDisc.invalidCashDiscount, true);
  assert.equal(badDisc.credit.sellingRatePaise, 75000);
  // Credit Net Revenue = 750 / 1.18 = 635.59 (63559p) < Net Landed Cost = 950 / 1.18 = 805.08 (80508p) -> belowCost!
  assert.equal(badDisc.credit.belowCost, true);
  assert.equal(badDisc.belowCostAny, true);
});

test('Phase 4B UAT PO lifecycle helpers validate cancellation reasons, copy prefills, and rate comparison security', () => {
  assert.equal(PO_CANCELLATION_REASONS.length, 7);
  assert.equal(normalizePoStatusKey('sent'), 'ORDERED');
  assert.equal(isPoCloneableStatus('DRAFT'), false);
  assert.equal(isPoCloneableStatus('CANCELLED'), false);
  assert.equal(isPoCloneableStatus('APPROVED'), true);
  assert.equal(isPoCloneableStatus('PARTIALLY_RECEIVED'), true);
  assert.equal(isPoCloneableStatus('RECEIVED'), true);
  assert.equal(isPoCloneableStatus('CLOSED'), true);
  assert.equal(isPoCancellableStatus('DRAFT'), true);
  assert.equal(isPoCancellableStatus('ORDERED'), true);
  assert.equal(isPoCancellableStatus('PARTIALLY_RECEIVED'), false);
  assert.equal(isPoCancellableStatus('CANCELLED'), false);

  assert.ok(validatePoCancelInput('', ''));
  assert.ok(validatePoCancelInput('Other', '   '));
  assert.equal(validatePoCancelInput('Other', 'Supplier discontinued item'), null);
  assert.equal(validatePoCancelInput('Duplicate Order', ''), null);

  const products = [
    { _id: 'p1', name: 'CPF Feed', category: 'Feed', companyId: 'c1', purchaseRate: 980, rateTaxBasis: 'inclusive', gstRate: 0 },
  ];
  const finPrefill = buildDraftFormFromCopyPrefill(
    {
      supplierId: 'sup1',
      companyId: 'c1',
      orderDate: '2026-12-07',
      items: [
        {
          productId: 'p1',
          orderedPackages: 20,
          previousRatePerPackage: 920,
          currentMasterPurchaseRate: 980,
          gstPercent: 0,
          taxBasis: 'inclusive',
        },
      ],
    },
    products,
    true
  );
  assert.equal(finPrefill.items[0].orderedPackages, '20');
  assert.equal(finPrefill.items[0].previousRate, 920);
  assert.equal(finPrefill.items[0].masterPurchaseRate, 980);

  const staffPrefill = buildDraftFormFromCopyPrefill(
    {
      supplierId: 'sup1',
      items: [{ productId: 'p1', orderedPackages: 20 }],
    },
    products,
    false
  );
  assert.equal(staffPrefill.items[0].rate, '');
  assert.equal(staffPrefill.items[0].masterPurchaseRate, null);

  const draftEdit = buildDraftFormFromPoDetail(
    {
      supplierId: { _id: 'sup1', name: 'Sup' },
      orderDate: '2026-12-07T00:00:00.000Z',
      items: [{ productId: 'p1', orderedPackages: 5, ratePerPackage: 900, gstPercent: 5, taxBasis: 'exclusive' }],
    },
    products,
    true
  );
  assert.equal(draftEdit.supplierId, 'sup1');
  assert.equal(draftEdit.items[0].rate, '900');

  // Print PO summary resolves order date, received date, vehicle details, GRNs, expenses & total amounts
  const finPrint = resolvePoPrintSummary(
    {
      purchaseOrder: {
        _id: 'po-print-1',
        poNumber: 'PO-20261207-0002',
        status: 'CLOSED',
        orderDate: '2026-11-14T00:00:00.000Z',
        expectedDeliveryDate: '2026-11-14T00:00:00.000Z',
        subtotalPaise: 5108922,
        gstTotalPaise: 197267,
        totalExpectedAmountPaise: 5306189,
        totalReceivedAmountPaise: 5306189,
        allocatedExpenseTotalPaise: 500000,
        totalLandedCostPaise: 5806189,
        paidAmountPaise: 0,
        balancePaise: 5306189,
        items: [{ productName: 'ALPHA PRO ADVANCE', orderedQty: 2, receivedQty: 2, totalAmountPaise: 374000 }],
      },
      goodsReceipts: [
        { _id: 'gr-1', receiptNumber: 'GR-20261207-0001', receiptDate: '2026-12-07T14:02:52.030Z', supplierInvoiceNumber: 'SRAC/F2079' },
      ],
      logistics: {
        shipmentNumber: 'SHIP-20261207-0001',
        logisticsStatus: 'grn_completed',
        supplierLoadingLocation: 'Nellore',
        shopUnloadingLocation: 'Kakatiya Aqua Needs Main Godown',
        vehicleDetails: {
          ownership: 'hired',
          vehicleType: 'lorry',
          vehicleNumber: 'AP26TL3183',
          driverName: 'Sardhar',
          driverPhone: '9014093103',
        },
      },
      expenses: [{ _id: 'exp-1', category: 'transport', amountPaise: 500000 }],
    },
    true
  );
  assert.equal(finPrint.orderDate, '2026-11-14T00:00:00.000Z');
  assert.equal(finPrint.receivedDate, '2026-12-07T14:02:52.030Z');
  assert.equal(finPrint.supplierInvoiceNumber, 'SRAC/F2079');
  assert.equal(finPrint.logistics.vehicleDetails?.vehicleNumber, 'AP26TL3183');
  assert.equal(finPrint.logistics.vehicleDetails?.driverName, 'Sardhar');
  assert.equal(finPrint.totals?.totalExpectedAmountPaise, 5306189);
  assert.equal(finPrint.totals?.totalExpensesPaise, 500000);
  assert.equal(finPrint.totals?.totalLandedCostPaise, 5806189);

  // Non-financial view preserves dates and vehicle details while hiding financial totals & expenses
  const staffPrint = resolvePoPrintSummary(
    {
      purchaseOrder: {
        _id: 'po-print-1',
        status: 'CLOSED',
        orderDate: '2026-11-14T00:00:00.000Z',
        receivedDate: '2026-12-07T14:02:52.272Z',
        items: [{ productName: 'ALPHA PRO ADVANCE', orderedQty: 2, receivedQty: 2 }],
      },
      logistics: {
        logisticsStatus: 'grn_completed',
        vehicleDetails: { vehicleNumber: 'AP26TL3183', driverName: 'Sardhar' },
      },
    },
    false
  );
  assert.equal(staffPrint.orderDate, '2026-11-14T00:00:00.000Z');
  assert.equal(staffPrint.receivedDate, '2026-12-07T14:02:52.272Z');
  assert.equal(staffPrint.logistics.vehicleDetails?.vehicleNumber, 'AP26TL3183');
  assert.equal(staffPrint.totals, null);
  assert.equal(staffPrint.expenses.length, 0);
});

test('Admin computeAdminCartPreview reconciles exclusive/inclusive rates, pro-rata overall discount & governance route rule', () => {
  const preview = computeAdminCartPreview({
    billingMode: 'cash',
    items: [
      {
        productId: 'p1',
        quantity: 1,
        baseQuantity: 1,
        unit: 'Bag',
        discountMode: 'percent',
        discountPercent: 10,
        product: {
          packageType: 'Bag',
          packSize: 1,
          gstRate: 18,
          gstInclusive: true,
          cashSellingRate: 1400,
          cashSellingRatePaise: 140000,
          cashSellingRatePerPackagePaise: 140000,
        },
      },
      {
        productId: 'p2',
        quantity: 1,
        baseQuantity: 1,
        unit: 'Box',
        discountMode: 'amount',
        discountAmount: 80,
        product: {
          packageType: 'Box',
          packSize: 1,
          gstRate: 5,
          gstInclusive: false,
          cashSellingRatePaise: null,
          approvedSellingRatePaise: 100000,
          sellingRatePerPackagePaise: 100000,
        },
      },
    ],
    overallDiscount: { mode: 'amount', value: 100 },
  });

  // 1400*0.9 = 1260; (1000+50) - 80 = 970 -> postProd 2230 - 100 = 2130
  assert.equal(preview.originalSubtotalPaise, 245000);
  assert.equal(preview.productDiscountTotalPaise, 22000);
  assert.equal(preview.overallDiscountPaise, 10000);
  assert.equal(preview.discountTotalPaise, 32000);
  assert.equal(preview.totalAmountPaise, 213000);
  assert.equal(preview.subtotalPaise + preview.gstTotalPaise, preview.totalAmountPaise);

  const discRule = ERP_ROUTE_RULES.find((r) => r.path === '/erp/discount-settings');
  assert.ok(discRule, 'Discount Settings route rule must exist');
  assert.equal(canAccessErpRule('owner', discRule!), true);
  assert.equal(canAccessErpRule('billing_staff', discRule!), false);
});

test('Phase 4B WhatsApp Management route, sidebar navigation & bilingual labels enforce RBAC cleanly', () => {
  const waRule = ERP_ROUTE_RULES.find((r) => r.path === '/erp/whatsapp');
  assert.ok(waRule, '/erp/whatsapp ERP route rule must exist');
  assert.equal(canAccessErpRule('super_admin', waRule!), true);
  assert.equal(canAccessErpRule('Super Admin', waRule!), true);
  assert.equal(canAccessErpRule('superadmin', waRule!), true);
  assert.equal(canAccessErpRule('admin', waRule!), true);
  assert.equal(canAccessErpRule('owner', waRule!), true);
  assert.equal(canAccessErpRule('shop_admin', waRule!), true);
  assert.equal(canAccessErpRule('sales_admin', waRule!), true);
  assert.equal(canAccessErpRule('operations_admin', waRule!), true);
  assert.equal(canAccessErpRule('billing_staff', waRule!), false);
  assert.equal(canAccessErpRule('inventory_clerk', waRule!), false);
  assert.equal(canAccessErpRule('finance_admin', waRule!), false);

  assert.equal(translateErpLabel('en', 'nav.whatsapp'), 'WhatsApp Management');
  assert.equal(translateErpLabel('te', 'nav.whatsapp'), 'వాట్సాప్ మేనేజ్‌మెంట్');

  const layoutSrc = fs.readFileSync(path.join(ADMIN_SRC_DIR, 'components', 'Layout.tsx'), 'utf8');
  assert.match(layoutSrc, /label:\s*['"]WhatsApp Management['"]\s*,\s*path:\s*['"]\/erp\/whatsapp['"]/);

  const waMgmtSrc = fs.readFileSync(path.join(ADMIN_SRC_DIR, 'pages', 'WhatsAppManagement.tsx'), 'utf8');
  assert.match(waMgmtSrc, /Meta API Diagnostics/);
  assert.match(waMgmtSrc, /Check Meta Connection/);
  assert.match(waMgmtSrc, /Refresh Template Status/);
  assert.match(waMgmtSrc, /Sandbox Test Message/);
  assert.match(waMgmtSrc, /Configured \(Not Checked\)/);
  assert.match(waMgmtSrc, /Authentication Failed/);
  assert.doesNotMatch(waMgmtSrc, /markApproved/);
});

test('Stage C, D & E operational harvest RBAC, manager delegation & Admin integration are properly enforced', () => {
  const harvestRule = ERP_ROUTE_RULES.find((r) => r.path === '/erp/harvests')!;
  assert.ok(harvestRule, '/erp/harvests rule must exist');

  assert.equal(hasErpPermission('operations_admin', 'harvests:approve'), true);
  assert.equal(hasErpPermission('shop_manager', 'harvests:submit'), true);
  assert.equal(hasErpPermission('shop_manager', 'harvests:approve'), false);

  // Owner delegation grants operational approval to shop_manager while blocking financial-only permissions
  const delegated = ['harvests:approve', 'harvests:review', 'purchases:rates:view', 'buyers:finance:manage'];
  assert.equal(hasErpPermission('shop_manager', 'harvests:approve', 'shop_manager', delegated), true);
  assert.equal(hasErpPermission('shop_manager', 'harvests:review', 'shop_manager', delegated), true);
  assert.equal(hasErpPermission('shop_manager', 'purchases:rates:view', 'shop_manager', delegated), false);
  assert.equal(hasErpPermission('shop_manager', 'buyers:finance:manage', 'shop_manager', delegated), false);
  assert.equal(canAccessErpRule('shop_manager', harvestRule, 'shop_manager', delegated), true);

  const staffPageSrc = fs.readFileSync(path.join(ADMIN_SRC_DIR, 'erp', 'pages', 'ErpStaffPage.tsx'), 'utf8');
  assert.ok(staffPageSrc.includes('updateUserPermissions'));
  assert.ok(staffPageSrc.includes('FINANCIAL_ONLY_PERMISSIONS'));

  const harvestPageSrc = fs.readFileSync(path.join(ADMIN_SRC_DIR, 'erp', 'pages', 'ErpHarvestSettlementPage.tsx'), 'utf8');
  assert.ok(harvestPageSrc.includes('Pending Harvest Reviews'));
  assert.ok(harvestPageSrc.includes('requestOperationalHarvestCorrection'));
  assert.ok(harvestPageSrc.includes('approveOperationalHarvest'));
  assert.ok(harvestPageSrc.includes('postApprovalHarvestCorrection'));

  const cultureDetailSrc = fs.readFileSync(path.join(ADMIN_SRC_DIR, 'erp', 'pages', 'ErpCultureDetailPage.tsx'), 'utf8');
  assert.ok(cultureDetailSrc.includes('approvedHarvestValuePaise'));
  assert.ok(cultureDetailSrc.includes('submittedHarvestValuePaise'));
  assert.ok(cultureDetailSrc.includes('estimatedHarvestValuePaise'));
  assert.ok(cultureDetailSrc.includes('totalConfirmedWeightKg'));

  const farmerDetailSrc = fs.readFileSync(path.join(ADMIN_SRC_DIR, 'erp', 'pages', 'ErpFarmerDetailPage.tsx'), 'utf8');
  assert.ok(farmerDetailSrc.includes('harvestData?.records'));
  assert.ok(farmerDetailSrc.includes('HarvestAllocationBreakdown'));
});

test('Phase 3B multi-buyer, vehicle allocation, reconciliation and buyer slice integrations exist in Admin portal', () => {
  const breakdownSrc = fs.readFileSync(
    path.join(ADMIN_SRC_DIR, 'erp', 'components', 'HarvestAllocationBreakdown.tsx'),
    'utf8'
  );
  assert.ok(breakdownSrc.includes('admin-weight-reconciliation'));
  assert.ok(breakdownSrc.includes('admin-multi-buyer-financial-summary'));
  assert.ok(breakdownSrc.includes('Combined Buyer Obligation'));
  assert.ok(breakdownSrc.includes('Vehicle-Wise Dispatch Allocations'));
  assert.ok(breakdownSrc.includes('isFinancial && !harvest.commissionRestricted'));

  const harvestPageSrc = fs.readFileSync(path.join(ADMIN_SRC_DIR, 'erp', 'pages', 'ErpHarvestSettlementPage.tsx'), 'utf8');
  assert.ok(harvestPageSrc.includes('HarvestAllocationBreakdown'));
  assert.ok(harvestPageSrc.includes('opsBuyerEdits'));

  const cultureDetailSrc = fs.readFileSync(path.join(ADMIN_SRC_DIR, 'erp', 'pages', 'ErpCultureDetailPage.tsx'), 'utf8');
  assert.ok(cultureDetailSrc.includes('HarvestAllocationBreakdown'));

  const buyerDetailSrc = fs.readFileSync(path.join(ADMIN_SRC_DIR, 'erp', 'pages', 'ErpBuyerDetailPage.tsx'), 'utf8');
  assert.ok(buyerDetailSrc.includes('buyer-slice-share-badge'));
});

test('Phase 4 Buyer Payment Management RBAC, financial boundaries, and Buyer/Farmer/Culture integrations exist', () => {
  assert.equal(ALL_ERP_PERMISSIONS.includes('buyer_payments:verify'), true);
  assert.equal(ALL_ERP_PERMISSIONS.includes('buyer_payments:reverse'), true);
  assert.equal(hasErpPermission('finance_admin', 'buyer_payments:verify'), true);
  assert.equal(hasErpPermission('operations_admin', 'buyer_payments:verify'), false);
  assert.equal(hasErpPermission('billing_staff', 'buyer_payments:create'), true);
  assert.equal(hasErpPermission('billing_staff', 'buyer_payments:verify'), false);
  assert.equal(hasErpPermission('billing_staff', 'buyer_payments:reverse'), false);

  const buyerPayRule = ERP_ROUTE_RULES.find((r) => r.path === '/erp/buyer-payments');
  assert.ok(buyerPayRule, 'Must register /erp/buyer-payments nav rule');
  assert.equal(canAccessErpRule('finance_admin', buyerPayRule!), true);
  assert.equal(canAccessErpRule('billing_staff', buyerPayRule!), true);

  const appTsx = fs.readFileSync(path.join(ADMIN_SRC_DIR, 'App.tsx'), 'utf8');
  assert.ok(appTsx.includes('/erp/buyer-payments'), 'Must mount /erp/buyer-payments route');

  const bpPage = fs.readFileSync(path.join(ADMIN_SRC_DIR, 'erp', 'pages', 'ErpBuyerPaymentsPage.tsx'), 'utf8');
  assert.ok(bpPage.includes('getBuyerPaymentsDashboard'));
  assert.ok(bpPage.includes('verifyBuyerPayment'));
  assert.ok(bpPage.includes('reverseBuyerPayment'));
  assert.ok(bpPage.includes('updateBuyerPaymentChequeStatus'));
  assert.ok(bpPage.includes('Phase 4 Financial Boundary'));

  const breakdownSrc = fs.readFileSync(
    path.join(ADMIN_SRC_DIR, 'erp', 'components', 'HarvestAllocationBreakdown.tsx'),
    'utf8'
  );
  assert.ok(breakdownSrc.includes('Verified Recovery (Unposted)'));

  const buyerDetailSrc = fs.readFileSync(path.join(ADMIN_SRC_DIR, 'erp', 'pages', 'ErpBuyerDetailPage.tsx'), 'utf8');
  assert.ok(buyerDetailSrc.includes('getBuyerPaymentSummary'));
  assert.ok(buyerDetailSrc.includes('buyer-payments-tab'));

  const cultureDetailSrc = fs.readFileSync(path.join(ADMIN_SRC_DIR, 'erp', 'pages', 'ErpCultureDetailPage.tsx'), 'utf8');
  assert.ok(cultureDetailSrc.includes('Verified Earmarked Recovery (Unposted)'));

  const farmerDetailSrc = fs.readFileSync(path.join(ADMIN_SRC_DIR, 'erp', 'pages', 'ErpFarmerDetailPage.tsx'), 'utf8');
  assert.ok(farmerDetailSrc.includes('Verified Earmarked Recovery (Unposted)'));
});
