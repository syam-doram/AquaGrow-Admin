import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';

const ERP_DIR = path.resolve(process.cwd(), 'src/erp');

test('Admin Product Master displays chronological procurement sync fields behind financial RBAC', () => {
  const src = fs.readFileSync(path.join(ERP_DIR, 'pages/ErpProductsPage.tsx'), 'utf8');
  assert.ok(src.includes('latestPurchaseRatePaise'));
  assert.ok(src.includes('previousPurchaseRatePaise'));
  assert.ok(src.includes('latestSupplierName'));
  assert.ok(src.includes('latestPurchaseDate'));
  assert.ok(src.includes('latestReceivedMrpPaise'));
  assert.ok(src.includes('latestBatchLandedCostPerPackagePaise'));
  assert.ok(src.includes('latestProcurementRef'));
  assert.ok(src.includes('sellableStockQuantity'));
  assert.ok(src.includes('isFinancial'));
});

test('Admin Product Detail displays Latest Synchronized Procurement Snapshot behind isFinancial', () => {
  const src = fs.readFileSync(path.join(ERP_DIR, 'pages/ErpProductDetailPage.tsx'), 'utf8');
  assert.ok(src.includes('Latest Synchronized Procurement Snapshot'));
  assert.ok(src.includes('latestBatchLandedCostPerPackagePaise'));
  assert.ok(src.includes('latestAllocatedExpensePerPackagePaise'));
  assert.ok(src.includes('manufacturerBatchNumber'));
});

test('Admin Pricing & Tax Review surfaces procurement cost, discount, expense, landed cost, GM vs Markup & unconfirmed tax', () => {
  const src = fs.readFileSync(path.join(ERP_DIR, 'pages/ErpProductReviewPage.tsx'), 'utf8');
  assert.ok(src.includes('Procurement Cost / Discount / Landed'));
  assert.ok(src.includes('Expected Profit &amp; Margin'));
  assert.ok(src.includes('cashGrossMarginPercent'));
  assert.ok(src.includes('cashMarkupPercent'));
  assert.ok(src.includes('missingGstOrHsnCount'));
  assert.ok(src.includes('Unconfirmed (Billing Blocked)'));
  assert.equal(/purchaseRatePaise|landedCostPerUnitPaise/.test(src), false);
});

test('Admin Inventory Alerts default to 30-day expiry window and provide non-sending Office WhatsApp preview', () => {
  const src = fs.readFileSync(path.join(ERP_DIR, 'pages/ErpInventoryPage.tsx'), 'utf8');
  const apiSrc = fs.readFileSync(path.join(ERP_DIR, 'services/shopErpApi.ts'), 'utf8');
  assert.ok(src.includes("useState('30')"));
  assert.ok(src.includes('getInventoryAlertsPreview'));
  assert.ok(src.includes('Prepare Office WhatsApp Expiry Alert (Dry-Run)'));
  assert.ok(src.includes('Office WhatsApp Expiry Alert Preview (Dry-Run Only)'));
  assert.ok(apiSrc.includes('/shop/inventory/alerts/whatsapp-preview'));
});
