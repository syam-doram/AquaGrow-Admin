import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  ChevronRight,
  Banknote,
  Boxes,
  Building2,
  CalendarClock,
  CalendarDays,
  CalendarRange,
  Clock,
  CreditCard,
  FileWarning,
  IndianRupee,
  PackageX,
  Receipt,
  RefreshCw,
  ShoppingBag,
  TrendingUp,
  Users,
} from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { useAuth } from '../../context/AuthContext';
import { shopErpApi } from '../services/shopErpApi';
import { hasErpPermission, isFinancialRole } from '../rbac/erpPermissions';
import {
  formatDateDMY,
  formatErpError,
  formatINR,
  formatINRFromPair,
  formatIndianNumber,
  getIstDateKey,
  paiseToRupees,
} from '../utils/formatters';
import { SUPPLIER_PAYMENT_UPDATED_EVENT } from '../utils/supplierPaymentHelpers';
import {
  ErpEmptyState,
  ErpErrorBanner,
  ErpKpiCard,
  ErpLoadingState,
  ErpPageHeader,
  ErpRestrictedPanel,
  ErpStatusBadge,
} from '../components/ErpUi';

function shiftIstDays(days: number): string {
  const dt = new Date(Date.now() - days * 86400 * 1000);
  return getIstDateKey(dt);
}

export const ErpDashboardPage: React.FC = () => {
  const { user } = useAuth();
  const navigate = useNavigate();
  const isFinancial = isFinancialRole(user?.role, user?.backendRole);
  const canViewSales = hasErpPermission(user?.role, 'sales:view', user?.backendRole);
  const canViewReports = hasErpPermission(user?.role, 'finance:reports:view', user?.backendRole);
  const canViewProducts = hasErpPermission(user?.role, 'products:view', user?.backendRole);
  const canViewPurchases = hasErpPermission(user?.role, 'purchases:view', user?.backendRole);
  const canViewFarmers = hasErpPermission(user?.role, 'farmers:view', user?.backendRole);
  const canViewLedger = hasErpPermission(user?.role, 'finance:ledger:view', user?.backendRole);
  const canApproveDayClose = hasErpPermission(user?.role, 'dayclose:approve', user?.backendRole);

  const [fromDate, setFromDate] = useState<string>(() => shiftIstDays(30));
  const [toDate, setToDate] = useState<string>(() => getIstDateKey());
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [summary, setSummary] = useState<any>(null);
  const [paymentMix, setPaymentMix] = useState<any>(null);
  const [salesPeriods, setSalesPeriods] = useState<any[]>([]);
  const [profitSummary, setProfitSummary] = useState<any>(null);
  const [valuation, setValuation] = useState<any>(null);
  const [alerts, setAlerts] = useState<any>(null);
  const [reviewSummary, setReviewSummary] = useState<any>(null);
  const [pendingDayCloseCount, setPendingDayCloseCount] = useState<number>(0);
  const [pendingCreditFarmers, setPendingCreditFarmers] = useState<number>(0);
  const [supplierPayablePaise, setSupplierPayablePaise] = useState<number | null>(null);
  const [pendingPOsCount, setPendingPOsCount] = useState<number>(0);

  const loadDashboard = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const results = await Promise.allSettled([
        shopErpApi.getDashboardSummary(),
        canViewReports ? shopErpApi.getReportPaymentMix({ from: fromDate, to: toDate }) : Promise.resolve(null),
        canViewReports ? shopErpApi.getReportSalesPeriods({ period: 'daily', from: fromDate, to: toDate, paginate: true, limit: 31 }) : Promise.resolve(null),
        isFinancial ? shopErpApi.getReportProfit({ from: fromDate, to: toDate }) : Promise.resolve(null),
        isFinancial ? shopErpApi.getInventoryValuation() : Promise.resolve(null),
        canViewProducts ? shopErpApi.getInventoryAlerts(30) : Promise.resolve(null),
        canViewProducts ? shopErpApi.getProductAdminReview() : Promise.resolve(null),
        canApproveDayClose ? shopErpApi.listDayCloses({ isApproved: false }) : Promise.resolve([]),
        canViewFarmers ? shopErpApi.listShopFarmers({ isActive: 'true', limit: 500 }) : Promise.resolve([]),
        canViewPurchases ? shopErpApi.listSuppliers({ isActive: 'true', limit: 200 }) : Promise.resolve([]),
        canViewPurchases ? shopErpApi.listPurchaseOrders({}) : Promise.resolve([]),
      ]);

      const pick = <T,>(idx: number, fallback: T): T =>
        results[idx].status === 'fulfilled' ? (results[idx] as PromiseFulfilledResult<T>).value : fallback;

      setSummary(pick(0, null));
      setPaymentMix(pick(1, null));
      const sp = pick<any>(2, null);
      setSalesPeriods(Array.isArray(sp?.items) ? sp.items : []);
      setProfitSummary(pick(3, null));
      setValuation(pick(4, null));
      setAlerts(pick(5, null));
      setReviewSummary(pick(6, null));

      const dcList = pick<any[]>(7, []);
      setPendingDayCloseCount(Array.isArray(dcList) ? dcList.filter((d) => !d.isApproved && d.status !== 'rejected').length : 0);

      const farmersRaw = pick<any>(8, []);
      const farmerRows = Array.isArray(farmersRaw) ? farmersRaw : farmersRaw?.items || [];
      setPendingCreditFarmers(farmerRows.filter((f: any) => f.creditStatus === 'pending' || f.creditApproval?.status === 'pending').length);

      const supRaw = pick<any>(9, []);
      const supRows = Array.isArray(supRaw) ? supRaw : supRaw?.items || [];
      if (isFinancial) {
        const totPayable = supRows.reduce((s: number, sup: any) => s + Number(sup.outstandingPayablePaise || 0), 0);
        setSupplierPayablePaise(totPayable);
      } else {
        setSupplierPayablePaise(null);
      }

      const poRows = pick<any[]>(10, []);
      const activePoStatuses = new Set(['DRAFT', 'APPROVED', 'ORDERED', 'DISPATCHED', 'PARTIALLY_RECEIVED', 'draft', 'sent', 'partially_received']);
      setPendingPOsCount(Array.isArray(poRows) ? poRows.filter((p) => activePoStatuses.has(p.status)).length : 0);

      if (results[0].status === 'rejected' && canViewReports === false) {
        setError(formatErpError(results[0].reason));
      }
    } catch (err) {
      setError(formatErpError(err));
    } finally {
      setLoading(false);
    }
  }, [fromDate, toDate, isFinancial, canViewReports, canViewProducts, canViewPurchases, canViewFarmers, canApproveDayClose]);

  useEffect(() => {
    loadDashboard();
  }, [loadDashboard]);

  useEffect(() => {
    const onUpdated = () => { void loadDashboard(); };
    window.addEventListener(SUPPLIER_PAYMENT_UPDATED_EVENT, onUpdated);
    return () => window.removeEventListener(SUPPLIER_PAYMENT_UPDATED_EVENT, onUpdated);
  }, [loadDashboard]);

  const periodTotalSalesPaise = salesPeriods.reduce((s, r) => s + Number(r.grossSalesPaise || 0), 0);
  const trendData = salesPeriods.map((r) => ({
    date: formatDateDMY(r.periodKey).slice(0, 5),
    grossSales: paiseToRupees(r.grossSalesPaise),
    netSales: paiseToRupees(r.netSalesPaise),
  }));

  return (
    <div className="erp-dashboard">
      <ErpPageHeader
        title="Shop ERP Operations Dashboard"
        subtitle="Kakatiya Aqua Needs · Sales, inventory and daily business operations"
        actions={
          <div className="erp-dashboard-date">
            <input
              type="date"
              aria-label="From date"
              value={fromDate}
              onChange={(e) => setFromDate(e.target.value)}
              className="erp-input w-auto text-xs"
            />
            <span className="text-xs text-slate-500">to</span>
            <input
              type="date"
              aria-label="To date"
              value={toDate}
              onChange={(e) => setToDate(e.target.value)}
              className="erp-input w-auto text-xs"
            />
            <button type="button" onClick={loadDashboard} className="erp-btn-secondary text-xs">
              <RefreshCw size={14} /> Refresh
            </button>
          </div>
        }
      />

      {error && <ErpErrorBanner message={error} onRetry={loadDashboard} onDismiss={() => setError(null)} />}

      {loading ? (
        <ErpLoadingState />
      ) : (
        <>
          {/* Primary Sales & Cashflow KPI Row */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {canViewSales || canViewReports || isFinancial ? (
              <ErpKpiCard
                label="Today's Sales"
                value={summary?.today?.sales != null ? formatINR(summary.today.sales) : 'Restricted'}
                sublabel={
                  summary?.today
                    ? `${formatIndianNumber(summary.today.billCount ?? 0, 0)} bills today • Credit ${formatINR(summary.today.credit ?? 0)}`
                    : 'Sales visibility restricted'
                }
                icon={<IndianRupee size={18} />}
                tone="royal"
                onClick={() => navigate('/erp/sales')}
              />
            ) : (
              <ErpKpiCard
                label="Today's Sales"
                value="Restricted"
                sublabel="Requires Sales or Finance permission"
                icon={<IndianRupee size={18} />}
                tone="slate"
              />
            )}
            {canViewReports || canViewSales || isFinancial ? (
              <ErpKpiCard
                label="Cash / UPI / Bank Mix (Period)"
                value={
                  paymentMix
                    ? formatINRFromPair(paymentMix.immediateSalesCollectedPaise?.totalPaise)
                    : summary?.today
                      ? formatINR((summary.today.cash ?? 0) + (summary.today.upi ?? 0) + (summary.today.bank ?? 0))
                      : 'Restricted'
                }
                sublabel={
                  paymentMix
                    ? `Cash ${formatINRFromPair(paymentMix.immediateSalesCollectedPaise?.cashPaise, null, 0)} · UPI ${formatINRFromPair(paymentMix.immediateSalesCollectedPaise?.upiPaise, null, 0)} · Bank ${formatINRFromPair(paymentMix.immediateSalesCollectedPaise?.bankPaise, null, 0)}`
                    : summary?.today
                      ? `Today Cash ${formatINR(summary.today.cash ?? 0, { decimals: 0 })} · UPI ${formatINR(summary.today.upi ?? 0, { decimals: 0 })}`
                      : 'Payment mix restricted'
                }
                icon={<Banknote size={18} />}
                tone="emerald"
              />
            ) : (
              <ErpKpiCard
                label="Payment Mix Summary"
                value="Restricted"
                sublabel="Requires Reports permission"
                icon={<Banknote size={18} />}
                tone="slate"
              />
            )}
            {canViewReports ? (
              <ErpKpiCard
                label="Period / Monthly Revenue"
                value={formatINRFromPair(periodTotalSalesPaise)}
                sublabel={`${formatDateDMY(fromDate)} – ${formatDateDMY(toDate)} (${salesPeriods.length} active days)`}
                icon={<TrendingUp size={18} />}
                tone="royal"
                onClick={() => navigate('/erp/reports')}
              />
            ) : (
              <ErpKpiCard
                label="Period / Monthly Revenue"
                value="Restricted"
                sublabel="Requires finance:reports:view permission"
                icon={<TrendingUp size={18} />}
                tone="slate"
              />
            )}
            {canViewSales || canViewReports || isFinancial ? (
              <ErpKpiCard
                label="Today's Collections"
                value={summary?.today?.collected != null ? formatINR(summary.today.collected) : 'Restricted'}
                sublabel={
                  paymentMix
                    ? `Period recoveries ${formatINRFromPair(paymentMix.creditRecoveriesPaise?.totalPaise)}`
                    : 'Payments & recoveries received today'
                }
                icon={<CreditCard size={18} />}
                tone="emerald"
                onClick={() => navigate('/erp/ledger')}
              />
            ) : (
              <ErpKpiCard
                label="Today's Collections"
                value="Restricted"
                sublabel="Collection totals hidden for role"
                icon={<CreditCard size={18} />}
                tone="slate"
              />
            )}
          </div>

          <div className="erp-dashboard-split">
            <div className="erp-card erp-dashboard-panel">
              <div className="flex items-start justify-between gap-3 flex-wrap mb-5">
                <div>
                  <h2>Daily sales trend</h2>
                  <p className="text-xs text-slate-500">{formatDateDMY(fromDate)} – {formatDateDMY(toDate)} · INR</p>
                </div>
                {canViewReports && <div className="erp-chart-legend"><span><i style={{background:'#315bd5'}} />Gross sales</span><span><i style={{background:'#12a28c'}} />Net sales</span></div>}
              </div>
              {!canViewReports ? (
                <ErpRestrictedPanel
                  title="Sales Analytics Restricted"
                  description="Period sales trend and breakdowns require finance:reports:view permission."
                />
              ) : trendData.length === 0 ? (
                <ErpEmptyState title="No sales activity in selected date range" description="Invoices posted through billing will appear here in real time." />
              ) : (
                <div className="h-[280px] w-full min-w-0">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={trendData} margin={{top: 12, right: 8, left: 0, bottom: 8}} barGap={3}>
                      <CartesianGrid vertical={false} strokeDasharray="4 4" stroke="#e5ebf3" />
                      <XAxis dataKey="date" axisLine={false} tickLine={false} tick={{ fontSize: 11, fill: '#64748b' }} />
                      <YAxis axisLine={false} tickLine={false} width={62} tick={{ fontSize: 11, fill: '#64748b' }} />
                      <Tooltip formatter={(val: any) => formatINR(Number(val))} contentStyle={{borderRadius: 10, borderColor: '#dce4ee', fontSize: 12}} />
                      <Bar dataKey="grossSales" name="Gross Sales" fill="#315bd5" radius={[4, 4, 0, 0]} />
                      <Bar dataKey="netSales" name="Net Sales" fill="#12a28c" radius={[4, 4, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              )}
            </div>

            <section className="erp-card erp-dashboard-panel">
              <h2>Action queue</h2>
              <p className="text-xs text-slate-500 mt-1 mb-3">Items requiring attention</p>
              <div>
            {[
              {
                label: 'Low Stock Products',
                count: alerts?.lowStockCount ?? summary?.lowStock?.length ?? 0,
                icon: <PackageX size={16} />,
                tone: 'border-amber-200 bg-amber-50/70 text-amber-900',
                to: '/erp/inventory',
              },
              {
                label: 'Near-Expiry / Expired',
                count: (alerts?.nearExpiryCount ?? 0) + (alerts?.expiredWithStockCount ?? 0),
                icon: <AlertTriangle size={16} />,
                tone: 'border-rose-200 bg-rose-50/70 text-rose-900',
                to: '/erp/inventory',
              },
              {
                label: 'Pending Purchase Orders',
                count: pendingPOsCount,
                icon: <ShoppingBag size={16} />,
                tone: 'border-blue-200 bg-blue-50/70 text-blue-900',
                to: '/erp/purchases',
              },
              {
                label: 'Pricing / Tax Review Queue',
                count: reviewSummary?.reviewRequiredCount ?? 0,
                icon: <FileWarning size={16} />,
                tone: 'border-amber-200 bg-amber-50/70 text-amber-900',
                to: '/erp/products/review',
              },
              {
                label: 'Pending DayClose Approvals',
                count: pendingDayCloseCount,
                icon: <CalendarClock size={16} />,
                tone: 'border-slate-200 bg-slate-100/80 text-slate-900',
                to: '/erp/dayclose',
              },
            ].map((item) => (
              <button
                key={item.label}
                type="button"
                onClick={() => navigate(item.to)}
                className="erp-queue-row"
              >
                <span className={`erp-queue-icon ${item.tone}`}>{item.icon}</span>
                <span className="erp-queue-label">{item.label}</span>
                <span className="erp-queue-count">{formatIndianNumber(item.count, 0)}</span>
                <ChevronRight size={14} className="shrink-0 text-slate-400" />
              </button>
            ))}
          </div>
            </section>
          </div>

          <section className="erp-dashboard-section">
            <h2 className="erp-dashboard-heading">Financial & inventory overview</h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {canViewLedger || isFinancial ? (
              <ErpKpiCard
                label="Outstanding Farmer Credit"
                value={
                  summary?.kpis?.outstandingFarmerBalancePaise != null
                    ? formatINRFromPair(summary.kpis.outstandingFarmerBalancePaise, summary.kpis.outstandingFarmerBalance)
                    : 'Restricted'
                }
                sublabel={`${pendingCreditFarmers} farmer credit requests pending`}
                icon={<Users size={18} />}
                tone="amber"
                onClick={() => navigate(canViewLedger ? '/erp/ledger' : '/erp/farmers')}
              />
            ) : (
              <ErpKpiCard
                label="Active Farm Accounts"
                value={formatIndianNumber(pendingCreditFarmers, 0)}
                sublabel="Pending farmer credit requests · Amounts restricted"
                icon={<Users size={18} />}
                tone="slate"
                onClick={() => navigate('/erp/farmers')}
              />
            )}

            {isFinancial ? (
              <ErpKpiCard
                label="Outstanding Supplier Payables"
                value={formatINRFromPair(supplierPayablePaise ?? 0)}
                sublabel="Owned wholesale & settled consignment dues"
                icon={<Building2 size={18} />}
                tone="rose"
                onClick={() => navigate('/erp/suppliers')}
              />
            ) : (
              <ErpKpiCard
                label="Pending Purchase Orders"
                value={formatIndianNumber(pendingPOsCount, 0)}
                sublabel="Open POs awaiting dispatch/receipt"
                icon={<ShoppingBag size={18} />}
                tone="slate"
                onClick={() => navigate('/erp/purchases')}
              />
            )}

            {isFinancial ? (
              <ErpKpiCard
                label="Gross Profit & Margin (Period)"
                value={formatINRFromPair(profitSummary?.grossProfitPaise, profitSummary?.grossProfit)}
                sublabel={`Margin ${profitSummary?.grossMarginPercent ?? 0}% on ${formatINRFromPair(profitSummary?.totalRevenuePaise, null, 0)} revenue`}
                icon={<TrendingUp size={18} />}
                tone="emerald"
                onClick={() => navigate('/erp/reports')}
              />
            ) : (
              <ErpKpiCard
                label="Products Needing Pricing / Tax"
                value={formatIndianNumber(reviewSummary?.reviewRequiredCount ?? 0, 0)}
                sublabel={`${reviewSummary?.billingBlockedCount ?? 0} blocked from billing`}
                icon={<FileWarning size={18} />}
                tone="amber"
                onClick={() => navigate('/erp/products/review')}
              />
            )}

            {isFinancial ? (
              <ErpKpiCard
                label="Inventory Valuation (Cost)"
                value={formatINRFromPair(valuation?.totalCostPaise ?? 0)}
                sublabel={`Owned ${formatINRFromPair(valuation?.ownedCostPaise ?? 0, null, 0)} · Consign ${formatINRFromPair(valuation?.consignmentCostPaise ?? 0, null, 0)}`}
                icon={<Boxes size={18} />}
                tone="royal"
                onClick={() => navigate('/erp/inventory')}
              />
            ) : (
              <ErpKpiCard
                label="Pending Day Close Approvals"
                value={formatIndianNumber(pendingDayCloseCount, 0)}
                sublabel="Daily cash/stock reconciliations"
                icon={<CalendarClock size={18} />}
                tone="slate"
                onClick={() => navigate('/erp/dayclose')}
              />
            )}
          </div>

          </section>

          {!isFinancial && (
            <ErpRestrictedPanel description="Gross profit margins, supplier payable totals, and inventory cost valuations are hidden for non-financial roles per backend RBAC policy." />
          )}

          <section className="erp-dashboard-section">
            <h2 className="erp-dashboard-heading">Shop operations</h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {(canViewSales || canViewReports || isFinancial) && (
              <ErpKpiCard
                label="Daily Sales Calendar"
                value="IST Breakdown"
                sublabel="Cash / UPI / Bank / Mixed & Recoveries"
                icon={<CalendarDays size={18} />}
                tone="royal"
                onClick={() => navigate('/erp/sales-calendar')}
              />
            )}
            {summary?.kpis?.monthGeneralExpensesPaise != null && (
              <ErpKpiCard
                label="General Shop Expenses"
                value={formatINRFromPair(summary.kpis.monthGeneralExpensesPaise, summary.kpis.monthGeneralExpenses)}
                sublabel="Month approved operating overhead"
                icon={<Receipt size={18} />}
                tone="amber"
                onClick={() => navigate('/erp/expenses')}
              />
            )}
            {summary?.kpis?.monthSalaryAccruedPaise != null && (
              <ErpKpiCard
                label="Payroll & Salary Due"
                value={formatINRFromPair(summary.kpis.monthSalaryAccruedPaise, summary.kpis.monthSalaryAccrued)}
                sublabel={`Pending payout: ${formatINRFromPair(summary.kpis.outstandingSalaryPayablePaise, summary.kpis.outstandingSalaryPayable)}`}
                icon={<Banknote size={18} />}
                tone="rose"
                onClick={() => navigate('/erp/payroll')}
              />
            )}
            {summary?.kpis?.todayAttendance ? (
              <ErpKpiCard
                label="Today's Staff Attendance"
                value={`${summary.kpis.todayAttendance.present} Present`}
                sublabel={`Half: ${summary.kpis.todayAttendance.halfDay} • Absent: ${summary.kpis.todayAttendance.absent} • Leave: ${summary.kpis.todayAttendance.leave}`}
                icon={<Clock size={18} />}
                tone="emerald"
                onClick={() => navigate('/erp/attendance')}
              />
            ) : (
              <ErpKpiCard
                label="PO Schedule Calendar"
                value="Wholesale POs"
                sublabel="Inspect IST purchase dates & vehicles"
                icon={<CalendarRange size={18} />}
                tone="slate"
                onClick={() => navigate('/erp/purchase-calendar')}
              />
            )}
          </div>

          </section>

            <div className="erp-card erp-dashboard-panel flex flex-col">
              <h2 className="mb-3">Recent Transactions</h2>
              <div className="flex-1 overflow-y-auto max-h-96">
                {(summary?.recentBills || []).length === 0 && (summary?.recentPOs || []).length === 0 ? (
                  <p className="text-xs text-slate-500 py-8 text-center">No recent bills or purchase orders yet.</p>
                ) : (
                  <>
                    {(summary?.recentBills || []).map((b: any) => (
                      <div key={b._id} className="erp-activity-row text-xs">
                        <span className="erp-activity-icon"><Receipt size={17} /></span>
                        <div className="min-w-0 flex-1">
                          <p className="font-bold text-slate-900 truncate">{b.invoiceNumber || b._id}</p>
                          <p className="text-slate-500 truncate">
                            {b.customerType === 'walk_in' ? b.walkInCustomer?.name || 'Walk-in' : b.farmerId} · {formatDateDMY(b.createdAt)}
                          </p>
                        </div>
                        <div className="text-right shrink-0">
                          <p className="font-bold text-blue-800">{formatINRFromPair(b.totalAmountPaise, b.totalAmount)}</p>
                          <ErpStatusBadge status={b.status} />
                        </div>
                      </div>
                    ))}
                    {(summary?.recentPOs || []).map((po: any) => (
                      <div key={po._id} className="erp-activity-row text-xs">
                        <span className="erp-activity-icon"><ShoppingBag size={17} /></span>
                        <div className="min-w-0 flex-1">
                          <p className="font-bold text-blue-950 truncate">{po.poNumber}</p>
                          <p className="text-slate-500 truncate">{po.supplierId?.name || 'Supplier'} · {formatDateDMY(po.createdAt)}</p>
                        </div>
                        <div className="text-right shrink-0">
                          {isFinancial && (
                            <p className="font-bold text-slate-800">{formatINRFromPair(po.totalExpectedAmountPaise, po.totalExpectedAmount)}</p>
                          )}
                          <ErpStatusBadge status={po.status} />
                        </div>
                      </div>
                    ))}
                  </>
                )}
              </div>
            </div>
        </>
      )}
    </div>
  );
};
