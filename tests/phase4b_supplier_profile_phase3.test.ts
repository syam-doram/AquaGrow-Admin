import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ADMIN_SRC_DIR = path.resolve(__dirname, '../src');

test('Phase 3 Supplier Directory, 7-Tab Profile, Cross-Page Deep Links & RBAC Guards', () => {
  const appTsx = fs.readFileSync(path.join(ADMIN_SRC_DIR, 'App.tsx'), 'utf8');
  assert.ok(appTsx.includes('/erp/suppliers/:id'), 'Must mount /erp/suppliers/:id route');
  assert.ok(appTsx.includes('ErpSupplierProfilePage'), 'App must import ErpSupplierProfilePage');

  const erpApi = fs.readFileSync(path.join(ADMIN_SRC_DIR, 'erp/services/shopErpApi.ts'), 'utf8');
  assert.ok(erpApi.includes('getSupplierProductHistory'), 'shopErpApi must expose getSupplierProductHistory');
  assert.ok(erpApi.includes('getSupplierDocuments'), 'shopErpApi must expose getSupplierDocuments');
  assert.ok(erpApi.includes('getSupplierStatementPdfBlob'), 'shopErpApi must expose authenticated PDF blob fetcher');
  assert.equal(/statement\.pdf.*token=/i.test(erpApi), false, 'Must NEVER embed auth token in statement PDF URL');

  const dirPage = fs.readFileSync(path.join(ADMIN_SRC_DIR, 'erp/pages/ErpSuppliersPage.tsx'), 'utf8');
  for (const field of [
    'totalBookedPurchasesPaise',
    'totalVerifiedPaymentsPaise',
    'outstandingPayablePaise',
    'overduePayablePaise',
    'unallocatedAdvancePaise',
    'openPoCommitmentPaise',
  ]) {
    assert.ok(dirPage.includes(field), `Supplier Directory must bind backend canonical KPI/column ${field}`);
  }
  assert.ok(dirPage.includes('ErpPaginationBar'), 'Supplier Directory must paginate cleanly');
  assert.ok(dirPage.includes('SUPPLIER_PAYMENT_UPDATED_EVENT'), 'Supplier Directory must stay synchronized on payments');
  assert.ok(dirPage.includes('isFinancial'), 'Supplier Directory must gate confidential financial fields');

  const profilePage = fs.readFileSync(path.join(ADMIN_SRC_DIR, 'erp/pages/ErpSupplierProfilePage.tsx'), 'utf8');
  for (const tabKey of ['overview', 'purchases', 'products', 'payments', 'ledger', 'returns', 'documents']) {
    assert.ok(profilePage.includes(`'${tabKey}'`), `Supplier Profile must register tab "${tabKey}"`);
  }
  assert.ok(profilePage.includes('SupplierPaymentModal'), 'Profile must reuse Phase 2 SupplierPaymentModal');
  assert.ok(profilePage.includes('SupplierPaymentDetailModal'), 'Profile must reuse Phase 2 SupplierPaymentDetailModal');
  assert.ok(profilePage.includes('SupplierAdvanceAllocateModal'), 'Profile must support advance allocation');
  assert.ok(profilePage.includes('orphanGrns'), 'Purchases tab must expose unresolved orphan GRNs separately');
  assert.ok(profilePage.includes('RECONCILIATION REQUIRED'), 'Orphan GRNs must show reconciliation-required badge');
  assert.ok(profilePage.includes('getSupplierProductHistory'), 'Products tab must open date-wise rate history');
  assert.ok(profilePage.includes('getSupplierStatementPdfBlob'), 'Ledger tab & header must support printable A4 PDF');
  assert.ok(profilePage.includes('openingBalancePaise') && profilePage.includes('closingBalancePaise'), 'Ledger tab must display true opening & closing balance');
  assert.ok(profilePage.includes('ErpRestrictedPanel'), 'Profile must enforce financial RBAC panels');
  assert.ok(profilePage.includes('/erp/purchases?poId='), 'Purchases tab must deep-link to Phase 2 PO details');
  assert.ok(profilePage.includes('/erp/purchases?action=create&supplierId='), 'Header must deep-link to Create PO preselected for supplier');

  const purchasesPage = fs.readFileSync(path.join(ADMIN_SRC_DIR, 'erp/pages/ErpPurchasesPage.tsx'), 'utf8');
  assert.ok(purchasesPage.includes('useSearchParams'), 'ErpPurchasesPage must support deep-link query params poId & supplierId');
});
