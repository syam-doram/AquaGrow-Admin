import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { BarChart3, Download, Lock, Printer, RefreshCw } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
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
import { hasErpPermission, isFinancialRole } from '../rbac/erpPermissions';
import { downloadCsvFromRows, shopErpApi } from '../services/shopErpApi';
import {
  formatDateDMY,
  formatErpError,
  formatIndianNumber,
  formatINR,
  formatINRFromPair,
  getIstDateKey,
  resolveAmountRupees,
} from '../utils/formatters';

type ReportTab =
  | 'sales-periods'
  | 'product-sales'
  | 'payment-mix'
  | 'farmer-credit'
  | 'culture-outstanding'
  | 'credit-recoveries'
  | 'stock'
  | 'returns'
  | 'harvests'
  | 'staff'
  | 'gst-summary'
  | 'discount-history'
  | 'financial'
  | 'operating-profit';

export const ErpReportsPage: React.FC = () => {
  const { user } = useAuth();
  const isFinancial = isFinancialRole(user?.role, user?.backendRole);
  const canViewReports = hasErpPermission(user?.role, 'finance:reports:view', user?.backendRole);
  const canProfit = isFinancial && hasErpPermission(user?.role, 'finance:profit:view', user?.backendRole);
  const canPurchasesReport = isFinancial && hasErpPermission(user?.role, 'purchases:rates:view', user?.backendRole);

  const [tab, setTab] = useState<ReportTab>(canViewReports ? 'sales-periods' : 'financial');
  const [from, setFrom] = useState(() => {
    const d = new Date();
    d.setDate(d.getDate() - 30);
    return getIstDateKey(d);
  });
  const [to, setTo] = useState(getIstDateKey());
  const [period, setPeriod] = useState<'daily' | 'weekly' | 'monthly'>('daily');
  const [groupBy, setGroupBy] = useState<'product' | 'brand' | 'company'>('product');
  const [page, setPage] = useState(1);
  const limit = 25;

  const [data, setData] = useState<any>(null);
  const [profitData, setProfitData] = useState<any>(null);
  const [profitProducts, setProfitProducts] = useState<any>(null);
  const [purchasesData, setPurchasesData] = useState<any>(null);
  const [opProfitData, setOpProfitData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadReport = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      if (tab === 'sales-periods') {
        setData(await shopErpApi.getReportSalesPeriods({ period, from, to, page, limit, paginate: true }));
      } else if (tab === 'product-sales') {
        setData(await shopErpApi.getReportProductSales({ groupBy, from, to, page, limit, paginate: true }));
      } else if (tab === 'payment-mix') {
        setData(await shopErpApi.getReportPaymentMix({ from, to }));
      } else if (tab === 'farmer-credit') {
        setData(await shopErpApi.getReportFarmerCredit({ page, limit, paginate: true }));
      } else if (tab === 'culture-outstanding') {
        setData(await shopErpApi.getReportCultureOutstanding({ page, limit, paginate: true }));
      } else if (tab === 'credit-recoveries') {
        setData(await shopErpApi.getReportCreditRecoveries({ from, to, page, limit, paginate: true }));
      } else if (tab === 'stock') {
        setData(await shopErpApi.getReportStock());
      } else if (tab === 'returns') {
        setData(await shopErpApi.getReportReturns({ from, to, page, limit, paginate: true }));
      } else if (tab === 'harvests') {
        setData(await shopErpApi.getReportHarvestSettlements({ from, to, page, limit, paginate: true }));
      } else if (tab === 'staff') {
        setData(await shopErpApi.getReportStaffPerformance({ from, to, page, limit, paginate: true }));
      } else if (tab === 'gst-summary') {
        setData(await shopErpApi.getReportGstSummary({ from, to }));
      } else if (tab === 'discount-history') {
        setData(await shopErpApi.getReportDiscountHistory({ from, to, page, limit, paginate: true }));
      } else if (tab === 'financial') {
        const [pSummary, pByProd, pPurch] = await Promise.all([
          canProfit ? shopErpApi.getReportProfit({ from, to }) : Promise.resolve(null),
          canProfit ? shopErpApi.getReportProfitByProduct({ from, to, page, limit, paginate: true }) : Promise.resolve(null),
          canPurchasesReport ? shopErpApi.getReportPurchases({ from, to }) : Promise.resolve(null),
        ]);
        setProfitData(pSummary);
        setProfitProducts(pByProd);
        setPurchasesData(pPurch);
      } else if (tab === 'operating-profit') {
        setOpProfitData(canProfit ? await shopErpApi.getReportOperatingProfit({ from, to }) : null);
      }
    } catch (e) {
      setError(formatErpError(e));
    } finally {
      setLoading(false);
    }
  }, [tab, period, groupBy, from, to, page, canProfit, canPurchasesReport]);

  useEffect(() => {
    void loadReport();
  }, [loadReport]);

  const handleExportCsv = () => {
    if (tab === 'sales-periods' && data?.items) {
      downloadCsvFromRows(
        `sales-periods-${period}-${from}-to-${to}.csv`,
        ['Period', 'Bills', 'Gross Sales (INR)', 'GST (INR)', 'Paid (INR)', 'Credit (INR)', 'Returns (INR)', 'Net Sales (INR)'],
        data.items.map((r: any) => [
          r.periodKey,
          r.billCount,
          resolveAmountRupees(r.grossSalesPaise).toFixed(2),
          resolveAmountRupees(r.gstTotalPaise).toFixed(2),
          resolveAmountRupees(r.cashPaidPaise).toFixed(2),
          resolveAmountRupees(r.creditExtendedPaise).toFixed(2),
          resolveAmountRupees(r.returnsPaise).toFixed(2),
          resolveAmountRupees(r.netSalesPaise).toFixed(2),
        ])
      );
    } else if (tab === 'product-sales' && data?.items) {
      downloadCsvFromRows(
        `product-sales-${groupBy}-${from}-to-${to}.csv`,
        ['Name', 'Company', 'Unit', 'Qty Sold', 'Taxable (INR)', 'GST (INR)', 'Gross Revenue (INR)'],
        data.items.map((r: any) => [
          r.name,
          r.company || '',
          r.unit || '',
          r.quantitySold,
          resolveAmountRupees(r.taxablePaise).toFixed(2),
          resolveAmountRupees(r.gstPaise).toFixed(2),
          resolveAmountRupees(r.grossRevenuePaise).toFixed(2),
        ])
      );
    } else if (tab === 'farmer-credit' && data?.items) {
      downloadCsvFromRows(
        `farmer-credit-${to}.csv`,
        ['Farmer', 'Phone', 'Village', 'Status', 'Total Purchased', 'Total Paid', 'Outstanding'],
        data.items.map((r: any) => [
          r.name,
          r.phoneNumber,
          r.village || '',
          r.creditStatus,
          resolveAmountRupees(r.totalPurchasedPaise).toFixed(2),
          resolveAmountRupees(r.totalPaidPaise).toFixed(2),
          resolveAmountRupees(r.outstandingPaise).toFixed(2),
        ])
      );
    } else if (tab === 'stock' && data?.inventory) {
      downloadCsvFromRows(
        `stock-report-${to}.csv`,
        ['Code', 'Product', 'Category', 'Unit', 'Stock', 'Owned', 'Consignment', 'Selling Valuation'],
        data.inventory.map((r: any) => [
          r.code || '',
          r.name,
          r.category || '',
          r.unit || '',
          r.stockQuantity,
          r.ownedQuantity,
          r.consignmentQuantity,
          resolveAmountRupees(r.sellingValuationPaise, r.sellingValuation).toFixed(2),
        ])
      );
    } else if (tab === 'gst-summary' && data?.hsnSlabs) {
      downloadCsvFromRows(
        `gst-summary-${from}-to-${to}.csv`,
        ['HSN Code', 'GST %', 'Items', 'Taxable Value (INR)', 'CGST (INR)', 'SGST (INR)', 'Total GST (INR)', 'Invoice Total (INR)'],
        data.hsnSlabs.map((r: any) => [
          r.hsnCode || 'UNSPECIFIED',
          r.gstPercent ?? 0,
          r.itemCount ?? 0,
          resolveAmountRupees(r.taxablePaise).toFixed(2),
          resolveAmountRupees(r.cgstPaise).toFixed(2),
          resolveAmountRupees(r.sgstPaise).toFixed(2),
          resolveAmountRupees(r.gstPaise).toFixed(2),
          resolveAmountRupees(r.totalPaise).toFixed(2),
        ])
      );
    } else if (tab === 'discount-history' && data?.items) {
      const headers = ['Invoice #', 'Date (IST)', 'Mode', 'Staff', 'Customer', 'Original Total (INR)', 'Product Disc (INR)', 'Bill Disc (INR)', 'Total Disc (INR)', 'Disc %', 'Final Total (INR)', 'Reason'];
      if (isFinancial) headers.push('Pre-Disc Profit (INR)', 'Post-Disc Profit (INR)', 'Post Margin %');
      downloadCsvFromRows(
        `discount-history-${from}-to-${to}.csv`,
        headers,
        data.items.map((r: any) => {
          const row: any[] = [
            r.invoiceNumber,
            formatDateDMY(r.createdAt),
            (r.billingMode || 'cash').toUpperCase(),
            r.staffName || r.createdBy || '',
            r.customerName || '',
            resolveAmountRupees(r.originalSubtotalPaise).toFixed(2),
            resolveAmountRupees(r.productDiscountTotalPaise).toFixed(2),
            resolveAmountRupees(r.overallDiscountPaise).toFixed(2),
            resolveAmountRupees(r.discountTotalPaise).toFixed(2),
            r.additionalDiscountPercent ?? 0,
            resolveAmountRupees(r.finalAmountPaise ?? r.totalAmountPaise).toFixed(2),
            r.discountReason || '',
          ];
          if (isFinancial) {
            row.push(
              resolveAmountRupees(r.profitBeforeDiscountPaise ?? r.preDiscountProfitPaise).toFixed(2),
              resolveAmountRupees(r.profitAfterDiscountPaise ?? r.grossProfitPaise).toFixed(2),
              r.postDiscountMarginPercent ?? 0
            );
          }
          return row;
        })
      );
    } else if (tab === 'financial' && canProfit && profitProducts?.items) {
      downloadCsvFromRows(
        `profit-by-product-${from}-to-${to}.csv`,
        ['Code', 'Product', 'Qty', 'Revenue (INR)', 'COGS (INR)', 'Gross Profit (INR)', 'Margin %', 'Markup %'],
        profitProducts.items.map((r: any) => [
          r.code || '',
          r.name,
          r.quantitySold,
          resolveAmountRupees(r.revenuePaise).toFixed(2),
          resolveAmountRupees(r.costOfGoodsPaise).toFixed(2),
          resolveAmountRupees(r.grossProfitPaise).toFixed(2),
          r.grossMarginPercent,
          r.markupPercent ?? 0,
        ])
      );
    }
  };

  const tabs: Array<{ id: ReportTab; label: string; restricted?: boolean }> = [
    { id: 'sales-periods', label: 'Sales Periods' },
    { id: 'product-sales', label: 'Product / Brand Sales' },
    { id: 'payment-mix', label: 'Payment Mix' },
    { id: 'farmer-credit', label: 'Farmer Credit' },
    { id: 'culture-outstanding', label: 'Culture Outstanding' },
    { id: 'credit-recoveries', label: 'Credit Recoveries' },
    { id: 'stock', label: 'Stock Valuation' },
    { id: 'returns', label: 'Returns Summary' },
    { id: 'harvests', label: 'Harvest Summary' },
    { id: 'staff', label: 'Staff Performance' },
    { id: 'gst-summary', label: 'GST Tax Summary' },
    { id: 'discount-history', label: 'Discount History' },
    { id: 'financial', label: 'Profit & Purchases (Confidential)', restricted: true },
    { id: 'operating-profit', label: 'Operating Profit & Overhead (Confidential)', restricted: true },
  ];

  return (
    <div className="space-y-5">
      <ErpPageHeader
        title="Shop ERP Analytics & Statutory Reports"
        subtitle="Real-time IST aggregation across billing, GST, collections, inventory pools, credit exposure, harvests, and role-gated profit analytics"
        badge="11 Reports"
        breadcrumbs={[{ label: 'KAKATIYA AQUA NEEDS' }, { label: 'Reports' }]}
        actions={
          <div className="flex items-center gap-2 flex-wrap">
            {canProfit && canPurchasesReport && (
              <Link to="/erp/wholesale-analysis" className="erp-btn-secondary">
                <Lock size={13} /> Wholesale Purchase Analysis
              </Link>
            )}
            <button type="button" onClick={handleExportCsv} className="erp-btn-secondary">
              <Download size={14} /> Export CSV
            </button>
            <button type="button" onClick={() => window.print()} className="erp-btn-secondary">
              <Printer size={14} /> Print
            </button>
            <button type="button" onClick={() => void loadReport()} className="erp-btn-primary">
              <RefreshCw size={14} /> Run Report
            </button>
          </div>
        }
      />

      {error && <ErpErrorBanner message={error} onRetry={() => void loadReport()} onDismiss={() => setError(null)} />}

      <div className="erp-card p-3 space-y-3 no-print">
        <div className="flex flex-wrap gap-1.5">
          {tabs.map((t) => {
            if (t.restricted && !isFinancial) return null;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => {
                  setData(null);
                  setLoading(true);
                  setTab(t.id);
                  setPage(1);
                }}
                className={tab === t.id ? 'erp-btn-primary py-1.5 px-3 text-xs' : 'erp-btn-secondary py-1.5 px-3 text-xs'}
              >
                {t.restricted && <Lock size={12} />} {t.label}
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center gap-3 pt-2 border-t border-slate-100 text-xs">
          <div className="flex items-center gap-1.5">
            <span className="font-semibold text-slate-600">From:</span>
            <input type="date" value={from} onChange={(e) => setFrom(e.target.value)} className="erp-input w-auto text-xs" />
          </div>
          <div className="flex items-center gap-1.5">
            <span className="font-semibold text-slate-600">To:</span>
            <input type="date" value={to} onChange={(e) => setTo(e.target.value)} className="erp-input w-auto text-xs" />
          </div>
          {tab === 'sales-periods' && (
            <select value={period} onChange={(e) => setPeriod(e.target.value as any)} className="erp-input w-auto text-xs">
              <option value="daily">Daily</option>
              <option value="weekly">Weekly</option>
              <option value="monthly">Monthly</option>
            </select>
          )}
          {tab === 'product-sales' && (
            <select value={groupBy} onChange={(e) => setGroupBy(e.target.value as any)} className="erp-input w-auto text-xs">
              <option value="product">Group by Product</option>
              <option value="brand">Group by Brand</option>
              <option value="company">Group by Company</option>
            </select>
          )}
        </div>
      </div>

      {loading ? (
        <ErpLoadingState />
      ) : tab === 'financial' ? (
        !canProfit && !canPurchasesReport ? (
          <ErpRestrictedPanel />
        ) : (
          <ErpPrintLetterhead documentTitle="CONFIDENTIAL FINANCIAL PROFIT & PROCUREMENT REPORT" generatedAt={new Date().toISOString()}>
            {profitData && (
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                <div className="p-3 rounded-lg bg-blue-50 border border-blue-200">
                  <p className="text-slate-600">Net Revenue (Excl. GST)</p>
                  <p className="text-base font-bold text-blue-950">{formatINRFromPair(profitData.totalRevenuePaise, profitData.totalRevenue)}</p>
                  {profitData.billedTotalPaise != null && (
                    <p className="text-[10px] text-slate-500">Billed: {formatINRFromPair(profitData.billedTotalPaise)} (GST {formatINRFromPair(profitData.totalOutputGstPaise)})</p>
                  )}
                </div>
                <div className="p-3 rounded-lg bg-slate-50 border border-slate-200">
                  <p className="text-slate-600">COGS</p>
                  <p className="text-base font-bold text-slate-900">{formatINRFromPair(profitData.totalCostOfGoodsPaise, profitData.totalCostOfGoods)}</p>
                </div>
                <div className="p-3 rounded-lg bg-emerald-50 border border-emerald-200">
                  <p className="text-slate-600">Gross Profit</p>
                  <p className="text-base font-bold text-emerald-800">{formatINRFromPair(profitData.grossProfitPaise, profitData.grossProfit)}</p>
                </div>
                <div className="p-3 rounded-lg bg-blue-950 text-white">
                  <p className="text-blue-200">Gross Margin %</p>
                  <p className="text-base font-bold">{profitData.grossMarginPercent}%</p>
                </div>
              </div>
            )}

            {purchasesData && (
              <div className="p-3 rounded-lg border border-slate-200 bg-slate-50 text-xs flex flex-wrap gap-6">
                <span>PO Count: <strong>{purchasesData.totalPOs}</strong></span>
                <span>Expected PO Total: <strong>{formatINRFromPair(purchasesData.totalOrderedAmountPaise, purchasesData.totalOrderedAmount)}</strong></span>
                <span>Received Value: <strong>{formatINRFromPair(purchasesData.totalReceivedAmountPaise, purchasesData.totalReceivedAmount)}</strong></span>
              </div>
            )}

            {profitProducts?.items?.length > 0 && (
              <div className="overflow-x-auto">
                <table className="erp-table">
                  <thead>
                    <tr>
                      <th>Product</th>
                      <th>Qty Sold</th>
                      <th>Revenue</th>
                      <th>COGS</th>
                      <th>Gross Profit</th>
                      <th>Margin %</th>
                      <th>Markup %</th>
                    </tr>
                  </thead>
                  <tbody>
                    {profitProducts.items.map((r: any) => (
                      <tr key={r.productId}>
                        <td className="font-semibold">{r.name} <span className="text-xs text-slate-500 font-mono">{r.code}</span></td>
                        <td>{formatIndianNumber(r.quantitySold)}</td>
                        <td>{formatINRFromPair(r.revenuePaise)}</td>
                        <td>{formatINRFromPair(r.costOfGoodsPaise)}</td>
                        <td className="font-bold text-emerald-700">{formatINRFromPair(r.grossProfitPaise)}</td>
                        <td className="font-semibold">{r.grossMarginPercent}%</td>
                        <td className="font-semibold text-blue-800">{r.markupPercent ?? 0}%</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                <ErpPaginationBar
                  page={profitProducts.page || 1}
                  totalPages={profitProducts.totalPages || 1}
                  total={profitProducts.total || 0}
                  limit={limit}
                  onPageChange={setPage}
                />
              </div>
            )}
          </ErpPrintLetterhead>
        )
      ) : tab === 'operating-profit' ? (
        !canProfit ? (
          <ErpRestrictedPanel />
        ) : !opProfitData ? (
          <ErpEmptyState title="No Operating Profit Data" description="Run report for a period with sales or expenses." />
        ) : (
          <ErpPrintLetterhead documentTitle="ACCRUAL OPERATING PROFIT VS CASH FLOW STATEMENT" generatedAt={new Date().toISOString()}>
            <div className="space-y-5 text-xs">
              <div className="p-3 rounded-lg bg-blue-50 border border-blue-200 text-blue-950">
                {opProfitData.accountingBasisNote}
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                <div className="erp-card p-4 space-y-2">
                  <h3 className="text-sm font-bold text-slate-900 border-b pb-2">1. Accrual P&amp;L Statement ({opProfitData.from} to {opProfitData.to})</h3>
                  <div className="flex justify-between"><span>Gross Sales:</span><strong>{formatINRFromPair(opProfitData.pnl?.grossSalesPaise)}</strong></div>
                  <div className="flex justify-between text-rose-700"><span>Less: Sales Returns:</span><strong>-{formatINRFromPair(opProfitData.pnl?.returnsPaise)}</strong></div>
                  <div className="flex justify-between border-t pt-1 font-semibold"><span>Net Revenue:</span><strong>{formatINRFromPair(opProfitData.pnl?.netRevenuePaise)}</strong></div>
                  <div className="flex justify-between"><span>Less: Batch COGS (incl. capitalized freight):</span><strong>-{formatINRFromPair(opProfitData.pnl?.cogsPaise)}</strong></div>
                  <div className="flex justify-between border-t pt-1 font-bold text-emerald-800 text-sm">
                    <span>Gross Profit ({opProfitData.pnl?.grossMarginPercent}% Margin / {opProfitData.pnl?.markupPercent}% Markup):</span>
                    <span>{formatINRFromPair(opProfitData.pnl?.grossProfitPaise)}</span>
                  </div>
                  <div className="flex justify-between pt-2"><span>Less: General Shop Operating Expenses:</span><strong>-{formatINRFromPair(opProfitData.pnl?.generalShopExpensesPaise)}</strong></div>
                  <div className="flex justify-between"><span>Less: DayClose Petty Expenses (Sep.):</span><strong>-{formatINRFromPair(opProfitData.pnl?.dayClosePettyExpensesPaise)}</strong></div>
                  <div className="flex justify-between"><span>Less: Accrued Staff Payroll:</span><strong>-{formatINRFromPair(opProfitData.pnl?.accruedStaffPayrollPaise)}</strong></div>
                  <div className="flex justify-between border-t-2 border-blue-900 pt-2 font-extrabold text-blue-950 text-base">
                    <span>Operating Profit Estimate ({opProfitData.pnl?.operatingMarginPercent}%):</span>
                    <span>{formatINRFromPair(opProfitData.pnl?.operatingProfitEstimatePaise)}</span>
                  </div>
                </div>

                <div className="space-y-4">
                  <div className="erp-card p-4 space-y-2">
                    <h3 className="text-sm font-bold text-slate-900 border-b pb-2">2. Cash Flow &amp; Balance Sheet (Separate from P&amp;L)</h3>
                    <div className="flex justify-between"><span>Collections Received (Period):</span><strong className="text-emerald-700">{formatINRFromPair(opProfitData.cashFlowAndBalances?.collectionsInPeriodPaise)}</strong></div>
                    <div className="flex justify-between"><span>Salary Cash/Bank Disbursed (Period):</span><strong>{formatINRFromPair(opProfitData.cashFlowAndBalances?.salaryPaidInPeriodPaise)}</strong></div>
                    <div className="flex justify-between border-t pt-1"><span>Outstanding Farmer Receivables:</span><strong className="text-amber-800">{formatINRFromPair(opProfitData.cashFlowAndBalances?.outstandingFarmerReceivablePaise)}</strong></div>
                    <div className="flex justify-between"><span>Outstanding Supplier Payables:</span><strong className="text-rose-700">{formatINRFromPair(opProfitData.cashFlowAndBalances?.outstandingSupplierPayablePaise)}</strong></div>
                    <div className="flex justify-between"><span>Outstanding Staff Salary Payable:</span><strong className="text-rose-700">{formatINRFromPair(opProfitData.cashFlowAndBalances?.outstandingSalaryPayablePaise)}</strong></div>
                  </div>

                  <div className="erp-card p-4 space-y-2">
                    <h3 className="text-sm font-bold text-slate-900 border-b pb-2">3. Period Attendance Snapshot</h3>
                    <div className="grid grid-cols-4 gap-2 text-center">
                      <div className="p-2 bg-emerald-50 rounded"><p className="text-[10px] text-slate-500">Present</p><strong>{opProfitData.attendanceSnapshot?.presentDays ?? 0}</strong></div>
                      <div className="p-2 bg-amber-50 rounded"><p className="text-[10px] text-slate-500">Half-Day</p><strong>{opProfitData.attendanceSnapshot?.halfDays ?? 0}</strong></div>
                      <div className="p-2 bg-rose-50 rounded"><p className="text-[10px] text-slate-500">Absent</p><strong>{opProfitData.attendanceSnapshot?.absentDays ?? 0}</strong></div>
                      <div className="p-2 bg-blue-50 rounded"><p className="text-[10px] text-slate-500">Leaves</p><strong>{opProfitData.attendanceSnapshot?.leaveDays ?? 0}</strong></div>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </ErpPrintLetterhead>
        )
      ) : tab === 'payment-mix' && data ? (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="erp-card p-5 space-y-2 text-xs">
            <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2"><BarChart3 size={16} /> Immediate Sales Collection</h2>
            <div className="flex justify-between"><span>Bills Issued:</span><strong>{data.billCount}</strong></div>
            <div className="flex justify-between"><span>Gross Billed Sales:</span><strong>{formatINRFromPair(data.totalSalesPaise)}</strong></div>
            <div className="flex justify-between"><span>Credit Extended:</span><strong className="text-amber-700">{formatINRFromPair(data.creditSalesPaise)}</strong></div>
            <div className="flex justify-between"><span>Cash at Billing:</span><strong>{formatINRFromPair(data.immediateSalesCollectedPaise?.cashPaise)}</strong></div>
            <div className="flex justify-between"><span>UPI at Billing:</span><strong>{formatINRFromPair(data.immediateSalesCollectedPaise?.upiPaise)}</strong></div>
            <div className="flex justify-between"><span>Bank at Billing:</span><strong>{formatINRFromPair(data.immediateSalesCollectedPaise?.bankPaise)}</strong></div>
          </div>
          <div className="erp-card p-5 space-y-2 text-xs">
            <h2 className="text-sm font-bold text-slate-900">Subsequent Credit Recoveries</h2>
            <div className="flex justify-between"><span>Cash Recoveries:</span><strong>{formatINRFromPair(data.creditRecoveriesPaise?.cashPaise)}</strong></div>
            <div className="flex justify-between"><span>UPI Recoveries:</span><strong>{formatINRFromPair(data.creditRecoveriesPaise?.upiPaise)}</strong></div>
            <div className="flex justify-between"><span>Bank Recoveries:</span><strong>{formatINRFromPair(data.creditRecoveriesPaise?.bankPaise)}</strong></div>
            <div className="flex justify-between border-t border-slate-200 pt-2 font-bold text-emerald-700 text-sm">
              <span>Total Recovered:</span>
              <span>{formatINRFromPair(data.creditRecoveriesPaise?.totalPaise)}</span>
            </div>
          </div>
        </div>
      ) : tab === 'gst-summary' ? (
        !data?.summary ? (
          <ErpEmptyState title="No GST summary rows in selected window" />
        ) : (
          <ErpPrintLetterhead documentTitle="GST TAX & HSN SLAB SUMMARY REPORT" generatedAt={new Date().toISOString()}>
            <div className="p-3 rounded-lg border border-slate-200 bg-slate-50 text-xs flex flex-wrap justify-between gap-2">
              <span>
                Entity: <strong>{data.shopTaxProfile?.name || 'KAKATIYA AQUA NEEDS'}</strong>
              </span>
              <span>
                GST Status:{' '}
                <strong className={data.shopTaxProfile?.isGstRegistered ? 'text-emerald-700' : 'text-amber-700'}>
                  {data.shopTaxProfile?.isGstRegistered ? `Registered (${data.shopTaxProfile.gstin})` : 'GSTIN Not Configured (Retail / Bill of Supply)'}
                </strong>
              </span>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 text-xs">
              <div className="p-3 rounded-lg bg-slate-50 border border-slate-200">
                <p className="text-slate-600">Taxable Sales ({data.summary.invoiceCount} Bills)</p>
                <p className="text-base font-bold">{formatINRFromPair(data.summary.taxableSalesPaise)}</p>
              </div>
              <div className="p-3 rounded-lg bg-blue-50 border border-blue-200">
                <p className="text-slate-600">Output GST (CGST + SGST)</p>
                <p className="text-base font-bold text-blue-950">{formatINRFromPair(data.summary.outputGstPaise)}</p>
                <p className="text-[10px] text-slate-500">CGST {formatINRFromPair(data.summary.outputCgstPaise)} · SGST {formatINRFromPair(data.summary.outputSgstPaise)}</p>
              </div>
              <div className="p-3 rounded-lg bg-amber-50 border border-amber-200">
                <p className="text-slate-600">Sales Returns GST Adj</p>
                <p className="text-base font-bold text-amber-900">-{formatINRFromPair(data.summary.returnGstPaise)}</p>
              </div>
              <div className="p-3 rounded-lg bg-emerald-50 border border-emerald-200">
                <p className="text-slate-600">Input Tax Credit (PO/GRN)</p>
                <p className="text-base font-bold text-emerald-900">{formatINRFromPair(data.summary.inputGstPaise)}</p>
              </div>
              <div className="p-3 rounded-lg bg-blue-950 text-white">
                <p className="text-blue-200">Net GST Payable</p>
                <p className="text-base font-bold">{formatINRFromPair(data.summary.netGstPayablePaise)}</p>
              </div>
            </div>
            <div className="overflow-x-auto">
              <table className="erp-table text-xs">
                <thead>
                  <tr>
                    <th>HSN Code</th>
                    <th className="text-right">GST Slab %</th>
                    <th className="text-right">Line Items</th>
                    <th className="text-right">Taxable Value</th>
                    <th className="text-right">CGST</th>
                    <th className="text-right">SGST</th>
                    <th className="text-right">Total GST</th>
                    <th className="text-right">Invoice Total</th>
                  </tr>
                </thead>
                <tbody>
                  {(data.hsnSlabs || []).map((row: any, idx: number) => (
                    <tr key={`${row.hsnCode}-${row.gstPercent}-${idx}`}>
                      <td className="font-mono font-bold">{row.hsnCode || 'UNSPECIFIED'}</td>
                      <td className="text-right">{row.gstPercent ?? 0}%</td>
                      <td className="text-right">{row.itemCount ?? 0}</td>
                      <td className="text-right">{formatINRFromPair(row.taxablePaise)}</td>
                      <td className="text-right">{formatINRFromPair(row.cgstPaise)}</td>
                      <td className="text-right">{formatINRFromPair(row.sgstPaise)}</td>
                      <td className="text-right font-semibold">{formatINRFromPair(row.gstPaise)}</td>
                      <td className="text-right font-bold">{formatINRFromPair(row.totalPaise)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </ErpPrintLetterhead>
        )
      ) : tab === 'discount-history' ? (
        !data ? (
          <ErpEmptyState title="No discount activity in selected window" />
        ) : (
          <ErpPrintLetterhead documentTitle="DISCOUNT HISTORY & APPROVAL GOVERNANCE REPORT" generatedAt={new Date().toISOString()}>
            {data.summary && (
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                <div className="p-3 rounded-lg bg-slate-50 border border-slate-200">
                  <p className="text-slate-600">Discounted Bills</p>
                  <p className="text-base font-bold">{data.summary.totalBills ?? 0}</p>
                </div>
                <div className="p-3 rounded-lg bg-amber-50 border border-amber-200">
                  <p className="text-slate-600">Total Additional Discount</p>
                  <p className="text-base font-bold text-amber-900">{formatINRFromPair(data.summary.totalDiscountPaise)}</p>
                  <p className="text-[10px] text-slate-500">Product {formatINRFromPair(data.summary.totalProductDiscountPaise)} · Bill {formatINRFromPair(data.summary.totalOverallDiscountPaise)}</p>
                </div>
                <div className="p-3 rounded-lg bg-blue-50 border border-blue-200">
                  <p className="text-slate-600">Original -&gt; Final Sales</p>
                  <p className="text-sm font-bold text-blue-950">{formatINRFromPair(data.summary.totalOriginalPaise)} -&gt; {formatINRFromPair(data.summary.totalFinalPaise)}</p>
                </div>
                <div className="p-3 rounded-lg bg-emerald-50 border border-emerald-200">
                  <p className="text-slate-600">Approved Requests</p>
                  <p className="text-base font-bold text-emerald-900">{data.summary.approvedCount ?? 0}</p>
                </div>
              </div>
            )}
            <div className="overflow-x-auto min-w-0">
              <table className="erp-table text-xs w-full">
                <thead>
                  <tr>
                    <th>Invoice # / Date</th>
                    <th>Mode</th>
                    <th>Customer</th>
                    <th>Staff / Approver</th>
                    <th className="text-right">Original</th>
                    <th className="text-right">Prod + Bill Disc</th>
                    <th className="text-right">Final Payable</th>
                    {isFinancial && <th className="text-right">Profit After Disc</th>}
                    <th>Reason</th>
                  </tr>
                </thead>
                <tbody>
                  {(data.items || []).map((row: any, idx: number) => (
                    <tr key={`${row._id || row.invoiceNumber || 'disc'}-${idx}`}>
                      <td className="whitespace-nowrap">
                        <p className="font-mono font-bold">{row.invoiceNumber}</p>
                        <p className="text-[10px] text-slate-500">{formatDateDMY(row.createdAt)}</p>
                      </td>
                      <td className="uppercase font-bold">{row.billingMode || 'cash'}</td>
                      <td>{row.customerName || row.customerType}</td>
                      <td>
                        <p>{row.staffName || row.createdBy}</p>
                        {row.approvedByName && row.approvedByName !== '—' && <p className="text-[10px] text-emerald-700">Approved: {row.approvedByName}</p>}
                      </td>
                      <td className="text-right whitespace-nowrap">{formatINRFromPair(row.originalSubtotalPaise)}</td>
                      <td className="text-right text-amber-800 font-semibold whitespace-nowrap">
                        -{formatINRFromPair(row.discountTotalPaise)} ({row.additionalDiscountPercent ?? 0}%)
                      </td>
                      <td className="text-right font-bold whitespace-nowrap">{formatINRFromPair(row.finalAmountPaise ?? row.totalAmountPaise)}</td>
                      {isFinancial && (
                        <td className={`text-right font-bold whitespace-nowrap ${(row.profitAfterDiscountPaise ?? row.grossProfitPaise ?? 0) < 0 ? 'text-rose-700' : 'text-emerald-700'}`}>
                          {(row.profitAfterDiscountPaise ?? row.grossProfitPaise) != null ? `${formatINRFromPair(row.profitAfterDiscountPaise ?? row.grossProfitPaise)}${row.postDiscountMarginPercent != null ? ` (${row.postDiscountMarginPercent}%)` : ''}` : '—'}
                        </td>
                      )}
                      <td className="max-w-[180px] truncate" title={row.discountReason}>{row.discountReason || '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <ErpPaginationBar page={data.page || 1} totalPages={data.totalPages || 1} total={data.total || 0} limit={limit} onPageChange={setPage} />
            </div>
          </ErpPrintLetterhead>
        )
      ) : tab === 'stock' && data ? (
        <div className="space-y-4">
          <div className="erp-card overflow-x-auto">
            <table className="erp-table">
              <thead>
                <tr>
                  <th>Product</th>
                  <th>Category</th>
                  <th>Stock</th>
                  <th>Owned / Consignment</th>
                  <th>Selling Valuation</th>
                  {isFinancial && <th>Cost Valuation (Owned)</th>}
                </tr>
              </thead>
              <tbody>
                {(data.inventory || []).map((r: any) => (
                  <tr key={r._id}>
                    <td className="font-semibold">{r.name} <span className="text-xs font-mono text-slate-500">{r.code}</span></td>
                    <td className="text-xs">{r.category}</td>
                    <td className="font-semibold">{formatIndianNumber(r.stockQuantity)} {r.unit}</td>
                    <td className="text-xs">{formatIndianNumber(r.ownedQuantity)} / {formatIndianNumber(r.consignmentQuantity)}</td>
                    <td className="font-semibold text-blue-900">{formatINRFromPair(r.sellingValuationPaise, r.sellingValuation)}</td>
                    {isFinancial && <td>{formatINRFromPair(r.purchaseValuationPaise, r.purchaseValuation)}</td>}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        <div className="erp-card overflow-x-auto">
          {!data?.items || data.items.length === 0 ? (
            <ErpEmptyState title="No report rows in selected window" description={`Date range: ${formatDateDMY(from)} to ${formatDateDMY(to)}`} />
          ) : (
            <>
              <table className="erp-table">
                <thead>
                  <tr>
                    {tab === 'sales-periods' && <><th>Period</th><th>Bills</th><th>Gross Sales</th><th>GST</th><th>Paid</th><th>Credit</th><th>Returns</th><th>Net Sales</th></>}
                    {tab === 'product-sales' && <><th>Name</th><th>Company</th><th>Qty Sold</th><th>Taxable</th><th>GST</th><th>Gross Revenue</th></>}
                    {tab === 'farmer-credit' && <><th>Farmer</th><th>Village</th><th>Status</th><th>Purchased</th><th>Paid</th><th>Outstanding</th><th>Utilization</th></>}
                    {tab === 'culture-outstanding' && <><th>Cycle ID</th><th>Farmer</th><th>Status</th><th>Start (IST)</th><th>Purchased</th><th>Outstanding</th></>}
                    {tab === 'credit-recoveries' && <><th>Date (IST)</th><th>Method</th><th>Receipt #</th><th>Amount Recovered</th></>}
                    {tab === 'returns' && <><th>Return #</th><th>Invoice #</th><th>Method</th><th>GST Adj</th><th>Total Refund</th></>}
                    {tab === 'harvests' && <><th>Settlement #</th><th>Farmer</th><th>Weight / Gross</th><th>Credit Recovered</th><th>Net to Farmer</th><th>Status</th></>}
                    {tab === 'staff' && <><th>Staff</th><th>Role</th><th>Bills</th><th>Total Sales</th><th>Collected</th><th>Credit</th></>}
                  </tr>
                </thead>
                <tbody>
                  {data.items.map((row: any, i: number) => (
                    <tr key={`${tab}-${row._id || row.periodKey || row.key || row.farmerId || row.userId || i}-${i}`}>
                      {tab === 'sales-periods' && (
                        <>
                          <td className="font-mono text-xs font-bold">{row.periodKey}</td>
                          <td>{row.billCount}</td>
                          <td>{formatINRFromPair(row.grossSalesPaise)}</td>
                          <td>{formatINRFromPair(row.gstTotalPaise)}</td>
                          <td>{formatINRFromPair(row.cashPaidPaise)}</td>
                          <td>{formatINRFromPair(row.creditExtendedPaise)}</td>
                          <td>{formatINRFromPair(row.returnsPaise)}</td>
                          <td className="font-bold text-blue-900">{formatINRFromPair(row.netSalesPaise)}</td>
                        </>
                      )}
                      {tab === 'product-sales' && (
                        <>
                          <td className="font-semibold">{row.name}</td>
                          <td className="text-xs">{row.company || '—'}</td>
                          <td>{formatIndianNumber(row.quantitySold)} {row.unit}</td>
                          <td>{formatINRFromPair(row.taxablePaise)}</td>
                          <td>{formatINRFromPair(row.gstPaise)}</td>
                          <td className="font-bold text-blue-900">{formatINRFromPair(row.grossRevenuePaise)}</td>
                        </>
                      )}
                      {tab === 'farmer-credit' && (
                        <>
                          <td className="font-semibold">{row.name} <div className="text-xs text-slate-500">{row.phoneNumber}</div></td>
                          <td className="text-xs">{row.village || '—'}</td>
                          <td><ErpStatusBadge status={row.creditStatus} /></td>
                          <td>{formatINRFromPair(row.totalPurchasedPaise)}</td>
                          <td>{formatINRFromPair(row.totalPaidPaise)}</td>
                          <td className="font-bold text-rose-700">{formatINRFromPair(row.outstandingPaise)}</td>
                          <td className="text-xs">{row.limitUtilizationPercent}%</td>
                        </>
                      )}
                      {tab === 'culture-outstanding' && (
                        <>
                          <td className="font-mono text-xs font-bold">{row.cultureId}</td>
                          <td>{row.farmer?.name || 'Farmer'}</td>
                          <td><ErpStatusBadge status={row.status} /></td>
                          <td className="text-xs">{formatDateDMY(row.startDate)}</td>
                          <td>{formatINRFromPair(row.totalPurchasedPaise)}</td>
                          <td className="font-bold text-rose-700">{formatINRFromPair(row.outstandingCreditPaise)}</td>
                        </>
                      )}
                      {tab === 'credit-recoveries' && (
                        <>
                          <td className="text-xs">{formatDateDMY(row.createdAt)}</td>
                          <td className="text-xs">{row.method}</td>
                          <td className="font-mono text-xs">{row.receiptNumber || '—'}</td>
                          <td className="font-bold text-emerald-700">{formatINRFromPair(row.amountPaise, row.amount)}</td>
                        </>
                      )}
                      {tab === 'returns' && (
                        <>
                          <td className="font-mono text-xs font-bold">{row.returnNumber}</td>
                          <td className="font-mono text-xs">{row.invoiceId?.invoiceNumber || '—'}</td>
                          <td className="text-xs">{row.refundMethod}</td>
                          <td>{formatINRFromPair(row.gstAdjustmentPaise)}</td>
                          <td className="font-bold text-blue-900">{formatINR(resolveAmountRupees(row.totalRefundPaise, row.totalRefund))}</td>
                        </>
                      )}
                      {tab === 'harvests' && (
                        <>
                          <td className="font-mono text-xs font-bold">{row.settlementNumber}</td>
                          <td>{row.farmerId?.name || 'Farmer'}</td>
                          <td>{formatIndianNumber(row.weightKg)} kg • {formatINRFromPair(row.grossValuePaise)}</td>
                          <td className="text-emerald-700 font-semibold">{formatINRFromPair(row.creditDeductedPaise)}</td>
                          <td className="text-blue-900 font-semibold">{formatINRFromPair(row.netPayableToFarmerPaise)}</td>
                          <td><ErpStatusBadge status={row.status} /></td>
                        </>
                      )}
                      {tab === 'staff' && (
                        <>
                          <td className="font-semibold">{row.staffName}</td>
                          <td className="text-xs">{row.role}</td>
                          <td>{row.billCount}</td>
                          <td>{formatINRFromPair(row.totalSalesPaise)}</td>
                          <td className="text-emerald-700 font-semibold">{formatINRFromPair(row.collectedPaise)}</td>
                          <td className="text-amber-700">{formatINRFromPair(row.creditExtendedPaise)}</td>
                        </>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
              <ErpPaginationBar page={data.page || 1} totalPages={data.totalPages || 1} total={data.total || 0} limit={limit} onPageChange={setPage} />
            </>
          )}
        </div>
      )}
    </div>
  );
};
