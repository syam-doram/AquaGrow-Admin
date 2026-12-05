import React, { useCallback, useEffect, useState } from 'react';
import { BarChart3, Download, Lock, Printer, RefreshCw, Search } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { hasErpPermission, isFinancialRole } from '../rbac/erpPermissions';
import { downloadCsvFromRows, shopErpApi } from '../services/shopErpApi';
import {
  formatDateDMY,
  formatErpError,
  formatIndianNumber,
  formatINRFromPair,
  getIstDateKey,
  resolveAmountRupees,
} from '../utils/formatters';
import {
  ErpEmptyState,
  ErpErrorBanner,
  ErpLoadingState,
  ErpPageHeader,
  ErpPaginationBar,
  ErpPrintLetterhead,
  ErpRestrictedPanel,
  ErpStatusBadge,
} from '../components/ErpUi';

const RECON_BADGE: Record<string, string> = {
  Pending: 'pending',
  'Partially Received': 'partial',
  Matched: 'approved',
  Discrepancy: 'rejected',
  Completed: 'received',
};

export const ErpWholesaleAnalysisPage: React.FC = () => {
  const { user } = useAuth();
  const isFinancial = isFinancialRole(user?.role, user?.backendRole);
  const canRates = hasErpPermission(user?.role, 'purchases:rates:view', user?.backendRole);
  const canProfit = hasErpPermission(user?.role, 'finance:profit:view', user?.backendRole);
  const allowed = isFinancial && canRates && canProfit;

  const [from, setFrom] = useState(() => {
    const d = new Date();
    d.setDate(d.getDate() - 90);
    return getIstDateKey(d);
  });
  const [to, setTo] = useState(getIstDateKey());
  const [supplierId, setSupplierId] = useState('');
  const [companyId, setCompanyId] = useState('');
  const [category, setCategory] = useState('');
  const [reconciliationStatus, setReconciliationStatus] = useState('');
  const [q, setQ] = useState('');
  const [page, setPage] = useState(1);
  const limit = 25;

  const [suppliers, setSuppliers] = useState<any[]>([]);
  const [companies, setCompanies] = useState<any[]>([]);
  const [report, setReport] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadFilters = useCallback(async () => {
    if (!allowed) return;
    try {
      const [supRes, compRes] = await Promise.all([
        shopErpApi.listSuppliers({ isActive: 'true' }),
        shopErpApi.listCompanies({ isActive: 'true' }),
      ]);
      setSuppliers(Array.isArray(supRes) ? supRes : supRes?.items || []);
      setCompanies(Array.isArray(compRes) ? compRes : compRes?.items || []);
    } catch {
      // ignore non-fatal filter preload error
    }
  }, [allowed]);

  const loadReport = useCallback(async () => {
    if (!allowed) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const data = await shopErpApi.getReportWholesaleAnalysis({
        from,
        to,
        supplierId: supplierId || undefined,
        companyId: companyId || undefined,
        category: category || undefined,
        reconciliationStatus: reconciliationStatus || undefined,
        q: q.trim() || undefined,
        page,
        limit,
        paginate: true,
      });
      setReport(data);
    } catch (err) {
      setError(formatErpError(err));
    } finally {
      setLoading(false);
    }
  }, [allowed, from, to, supplierId, companyId, category, reconciliationStatus, q, page]);

  useEffect(() => {
    void loadFilters();
  }, [loadFilters]);

  useEffect(() => {
    void loadReport();
  }, [loadReport]);

  if (!allowed) {
    return (
      <div className="space-y-5">
        <ErpPageHeader
          title="Wholesale Purchase Analysis"
          subtitle="Ordered vs received quantities, invoice reconciliation variances, landed cost & gross margin analytics"
          breadcrumbs={[{ label: 'Shop ERP' }, { label: 'Wholesale Purchase Analysis' }]}
        />
        <ErpRestrictedPanel
          title="Confidential Financial & Profitability Analysis Restricted"
          description="Historical wholesale supplier prices, landed batch costs, reconciliation variances, and gross profit margins are strictly restricted to Owner and Finance Admin roles."
        />
      </div>
    );
  }

  const handleExportCsv = () => {
    if (!report?.items?.length) return;
    downloadCsvFromRows(
      `wholesale-purchase-analysis-${from}-to-${to}.csv`,
      [
        'PO Number',
        'Order Date',
        'Received Date',
        'Invoice Number',
        'Supplier',
        'Brand / Company',
        'Category',
        'Code',
        'Product',
        'Package',
        'Ordered Pkgs',
        'Received Pkgs',
        'Pending Pkgs',
        'Sold Pkgs',
        'Agreed Rate/Pkg (INR)',
        'Actual Rate/Pkg (INR)',
        'Expected Line Total (INR)',
        'Actual Invoice Total (INR)',
        'Recon Diff (INR)',
        'Recon Status',
        'Batch Numbers',
        'Nearest Expiry',
        'Landed Cost/Pkg (INR)',
        'Landed Cost/Unit (INR)',
        'MRP/Pkg (INR)',
        'Selling Rate/Pkg (INR)',
        'Expected Profit (INR)',
        'Realized Profit (INR)',
        'Expected Margin %',
        'Realized Margin %',
      ],
      report.items.map((r: any) => [
        r.poNumber,
        formatDateDMY(r.poDate),
        r.receivedDate ? formatDateDMY(r.receivedDate) : '',
        r.invoiceNumber || '',
        r.supplierName,
        r.brandName || r.companyName || '',
        r.category,
        r.productCode || '',
        r.productName,
        `${r.packageType} ${r.packSize} ${r.measurementUnit}`,
        r.orderedPackages,
        r.actualReceivedPackages,
        r.pendingPackages,
        r.soldPackages ?? 0,
        resolveAmountRupees(r.agreedRatePerPackagePaise).toFixed(2),
        r.actualRatePerPackagePaise != null ? resolveAmountRupees(r.actualRatePerPackagePaise).toFixed(2) : '',
        resolveAmountRupees(r.expectedOrderLineTotalPaise).toFixed(2),
        resolveAmountRupees(r.actualInvoiceTotalPaise).toFixed(2),
        resolveAmountRupees(r.reconciliationDifferencePaise).toFixed(2),
        r.reconciliationStatus,
        (r.batchNumbers || []).join(' | '),
        r.nearestExpiryDate ? formatDateDMY(r.nearestExpiryDate) : '',
        resolveAmountRupees(r.landedCostPerPackagePaise).toFixed(2),
        resolveAmountRupees(r.landedCostPerUnitPaise).toFixed(2),
        resolveAmountRupees(r.mrpPerPackagePaise ?? r.mrpPaise).toFixed(2),
        resolveAmountRupees(r.sellingRatePerPackagePaise ?? r.approvedSellingRatePaise).toFixed(2),
        resolveAmountRupees(r.expectedProfitPaise ?? r.projectedGrossProfitPaise).toFixed(2),
        resolveAmountRupees(r.realizedProfitPaise ?? 0).toFixed(2),
        r.grossMarginPercent ?? 0,
        r.realizedMarginPercent ?? 0,
      ])
    );
  };

  const s = report?.summary || {};

  return (
    <div className="space-y-5">
      <ErpPageHeader
        title="Wholesale Purchase Analysis (Confidential)"
        subtitle="PO vs Supplier Invoice reconciliation variances, batch expiry, landed cost, MRP, selling rates, gross profit & margins"
        badge="Financial Only"
        breadcrumbs={[{ label: 'Shop ERP' }, { label: 'Wholesale Purchase Analysis' }]}
        actions={
          <div className="flex items-center gap-2 flex-wrap">
            <button type="button" onClick={handleExportCsv} className="erp-btn-secondary text-xs">
              <Download size={14} /> Export CSV
            </button>
            <button type="button" onClick={() => window.print()} className="erp-btn-secondary text-xs">
              <Printer size={14} /> Print
            </button>
            <button type="button" onClick={() => void loadReport()} className="erp-btn-primary text-xs">
              <RefreshCw size={14} /> Run Analysis
            </button>
          </div>
        }
      />

      {error && <ErpErrorBanner message={error} onRetry={() => void loadReport()} onDismiss={() => setError(null)} />}

      <div className="erp-card p-3 grid grid-cols-1 sm:grid-cols-6 gap-2.5 text-xs no-print">
        <input type="date" value={from} onChange={(e) => { setPage(1); setFrom(e.target.value); }} className="erp-input text-xs" />
        <input type="date" value={to} onChange={(e) => { setPage(1); setTo(e.target.value); }} className="erp-input text-xs" />
        <select value={supplierId} onChange={(e) => { setPage(1); setSupplierId(e.target.value); }} className="erp-input text-xs">
          <option value="">All Suppliers</option>
          {suppliers.map((sup) => <option key={sup._id} value={sup._id}>{sup.name}</option>)}
        </select>
        <select value={companyId} onChange={(e) => { setPage(1); setCompanyId(e.target.value); }} className="erp-input text-xs">
          <option value="">All Brands / Companies</option>
          {companies.map((c) => <option key={c._id} value={c._id}>{c.name}</option>)}
        </select>
        <select value={reconciliationStatus} onChange={(e) => { setPage(1); setReconciliationStatus(e.target.value); }} className="erp-input text-xs">
          <option value="">All Reconciliation States</option>
          <option value="Pending">Pending</option>
          <option value="Partially Received">Partially Received</option>
          <option value="Matched">Matched</option>
          <option value="Discrepancy">Discrepancy</option>
          <option value="Completed">Completed</option>
        </select>
        <div className="relative">
          <Search size={13} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" />
          <input
            value={q}
            onChange={(e) => { setPage(1); setQ(e.target.value); }}
            placeholder="PO, product, supplier..."
            className="erp-input pl-8 text-xs"
          />
        </div>
      </div>

      {loading ? (
        <ErpLoadingState />
      ) : !report || (report.items || []).length === 0 ? (
        <ErpEmptyState title="No Wholesale Purchase Records" description="Create a Purchase Order or adjust the date filters." />
      ) : (
        <ErpPrintLetterhead documentTitle="CONFIDENTIAL WHOLESALE PURCHASE & MARGIN ANALYSIS" generatedAt={new Date().toISOString()}>
          <div className="grid grid-cols-2 sm:grid-cols-6 gap-3 text-xs">
            <div className="p-3 rounded-lg bg-slate-50 border border-slate-200">
              <p className="text-slate-500 flex items-center gap-1"><Lock size={11} /> Ordered vs Recd Pkgs</p>
              <p className="font-bold text-sm text-slate-900">
                {formatIndianNumber(s.totalOrderedPackages)} / {formatIndianNumber(s.totalReceivedPackages)}{' '}
                <span className="text-[11px] font-normal text-amber-800">({formatIndianNumber(s.totalPendingPackages)} pending)</span>
              </p>
            </div>
            <div className="p-3 rounded-lg bg-blue-50 border border-blue-200">
              <p className="text-slate-600">Agreed PO Value</p>
              <p className="font-bold text-sm text-blue-950">{formatINRFromPair(s.totalAgreedPoValuePaise)}</p>
            </div>
            <div className="p-3 rounded-lg bg-slate-50 border border-slate-200">
              <p className="text-slate-600">Actual Invoice Value</p>
              <p className="font-bold text-sm text-slate-900">{formatINRFromPair(s.totalActualInvoiceValuePaise)}</p>
            </div>
            <div className="p-3 rounded-lg bg-amber-50 border border-amber-200">
              <p className="text-slate-600">Recon Diff / Freight</p>
              <p className="font-bold text-sm text-amber-900">
                {formatINRFromPair(s.totalReconciliationDiffPaise)} · Exp {formatINRFromPair(s.totalPoFreightExpensesPaise)}
              </p>
            </div>
            <div className="p-3 rounded-lg bg-emerald-50 border border-emerald-200">
              <p className="text-slate-600 flex items-center gap-1"><BarChart3 size={11} /> Expected Profit</p>
              <p className="font-bold text-sm text-emerald-800">
                {formatINRFromPair(s.totalExpectedProfitPaise ?? s.totalProjectedGrossProfitPaise)} ({s.weightedAvgMarginPercent ?? 0}%)
              </p>
            </div>
            <div className="p-3 rounded-lg bg-teal-50 border border-teal-200">
              <p className="text-slate-600 flex items-center gap-1"><BarChart3 size={11} /> Realized Profit</p>
              <p className="font-bold text-sm text-teal-900">
                {formatINRFromPair(s.totalRealizedProfitPaise ?? 0)} ({s.overallRealizedMarginPercent ?? 0}%)
              </p>
            </div>
          </div>

          <div className="erp-card overflow-x-auto">
            <table className="w-full text-left erp-table text-xs">
              <thead>
                <tr>
                  <th>PO # / Inv # / Dates</th>
                  <th>Supplier &amp; Brand</th>
                  <th>Product &amp; Pack</th>
                  <th className="text-right">Ord / Rec / Pend (Sold)</th>
                  <th className="text-right">Purchase Rate / Pkg</th>
                  <th className="text-right">PO vs Inv Total (Diff)</th>
                  <th>Recon</th>
                  <th>Batch / Expiry</th>
                  <th className="text-right">Landed Cost</th>
                  <th className="text-right">MRP / Sell / Pkg</th>
                  <th className="text-right">Expected vs Realized Profit</th>
                </tr>
              </thead>
              <tbody>
                {report.items.map((r: any, idx: number) => (
                  <tr key={`${r.poId}-${r.productId}-${idx}`}>
                    <td>
                      <p className="font-mono font-bold text-blue-900">{r.poNumber}</p>
                      <p className="text-[11px] font-mono text-slate-700">{r.invoiceNumber || 'No Inv'}</p>
                      <p className="text-[10px] text-slate-500">
                        Ord {formatDateDMY(r.poDate)} · Rec {r.receivedDate ? formatDateDMY(r.receivedDate) : 'Pending'}
                      </p>
                    </td>
                    <td>
                      <p className="font-semibold text-slate-800">{r.supplierName}</p>
                      <p className="text-[11px] text-slate-500">{r.brandName || r.companyName || '—'}</p>
                    </td>
                    <td>
                      <p className="font-bold text-slate-900">
                        {r.productName}{' '}
                        {r.isUnexpectedProduct && (
                          <span className="text-[10px] bg-rose-100 text-rose-800 px-1 rounded font-bold">UNEXPECTED</span>
                        )}
                      </p>
                      <p className="text-[11px] text-slate-500">
                        {r.packageType} ({r.packSize} {r.measurementUnit}) · {r.category}
                      </p>
                    </td>
                    <td className="text-right font-mono">
                      {r.orderedPackages} / <strong>{r.actualReceivedPackages}</strong> /{' '}
                      <span className={r.pendingPackages > 0 ? 'text-amber-700 font-bold' : 'text-slate-500'}>
                        {r.pendingPackages}
                      </span>
                      <div className="text-[10px] text-teal-700 font-semibold">Sold {r.soldPackages ?? 0} {r.packageType}</div>
                      {r.inReviewPackages > 0 && (
                        <div className="text-[10px] text-blue-700">{r.inReviewPackages} in review</div>
                      )}
                    </td>
                    <td className="text-right font-mono">
                      <div>PO {formatINRFromPair(r.agreedRatePerPackagePaise)}</div>
                      <div className="font-bold">
                        Inv {r.actualRatePerPackagePaise != null ? formatINRFromPair(r.actualRatePerPackagePaise) : '—'}
                      </div>
                      {r.rateVariancePerPackagePaise != null && r.rateVariancePerPackagePaise !== 0 && (
                        <div className="text-[10px] text-amber-800">
                          Δ {r.rateVariancePerPackagePaise > 0 ? '+' : ''}
                          {formatINRFromPair(r.rateVariancePerPackagePaise)}
                        </div>
                      )}
                    </td>
                    <td className="text-right font-mono">
                      <div>PO {formatINRFromPair(r.expectedOrderLineTotalPaise)}</div>
                      <div className="font-bold">Inv {formatINRFromPair(r.actualInvoiceTotalPaise)}</div>
                      {r.reconciliationDifferencePaise !== 0 && (
                        <div className="text-[10px] text-amber-800">
                          Δ {formatINRFromPair(r.reconciliationDifferencePaise)}
                        </div>
                      )}
                    </td>
                    <td>
                      <ErpStatusBadge
                        status={RECON_BADGE[r.reconciliationStatus] || 'pending'}
                        label={r.reconciliationStatus}
                      />
                    </td>
                    <td className="text-[11px]">
                      <div className="font-mono font-semibold">
                        {(r.batchNumbers || []).length > 0 ? r.batchNumbers.join(', ') : 'Pending GRN'}
                      </div>
                      <div className="text-slate-500">
                        {r.nearestExpiryDate ? `Exp ${formatDateDMY(r.nearestExpiryDate)}` : 'No expiry'}
                      </div>
                    </td>
                    <td className="text-right font-mono">
                      <div className="font-bold">{formatINRFromPair(r.landedCostPerPackagePaise)} / {r.packageType}</div>
                      <div className="text-[10px] text-slate-500">{formatINRFromPair(r.landedCostPerUnitPaise)} / {r.baseStockUnit}</div>
                    </td>
                    <td className="text-right font-mono">
                      <div>MRP {formatINRFromPair(r.mrpPerPackagePaise ?? r.mrpPaise)}</div>
                      <div className="font-bold text-blue-900">Sell {formatINRFromPair(r.sellingRatePerPackagePaise ?? r.approvedSellingRatePaise)}</div>
                    </td>
                    <td className="text-right font-mono">
                      <div className="font-bold text-emerald-700">Exp {formatINRFromPair(r.expectedProfitPaise ?? r.projectedGrossProfitPaise)}</div>
                      <div className="font-bold text-teal-800">Real {formatINRFromPair(r.realizedProfitPaise ?? 0)}</div>
                      <div className="text-[10px] font-semibold text-slate-600">
                        {r.grossMarginPercent ?? 0}% Exp · {r.realizedMarginPercent ?? 0}% Real
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <ErpPaginationBar
            page={report.page || 1}
            totalPages={report.totalPages || 1}
            total={report.total || 0}
            limit={limit}
            onPageChange={setPage}
          />
        </ErpPrintLetterhead>
      )}
    </div>
  );
};
