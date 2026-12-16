import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  Calendar,
  CheckCircle2,
  ExternalLink,
  FileText,
  Lock,
  Printer,
  RefreshCw,
  Search,
  ShieldAlert,
  Sprout,
  Wallet,
  Wheat,
} from 'lucide-react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { shopErpApi } from '../services/shopErpApi';
import { hasErpPermission, isFinancialRole } from '../rbac/erpPermissions';
import { HarvestAllocationBreakdown } from '../components/HarvestAllocationBreakdown';
import { formatDateDMY, formatDateTimeIST, formatErpError, formatIndianNumber, formatINR, formatINRFromPair, getIstDateKey } from '../utils/formatters';
import {
  ErpEmptyState,
  ErpErrorBanner,
  ErpKpiCard,
  ErpLoadingState,
  ErpModal,
  ErpPageHeader,
  ErpPrintLetterhead,
  ErpStatusBadge,
  ErpSuccessBanner,
} from '../components/ErpUi';

type CultureDetailTab = 'overview' | 'purchases' | 'harvests' | 'payments' | 'ledger' | 'reports';

export const ErpCultureDetailPage: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { user } = useAuth();
  const isFinancial = isFinancialRole(user?.role, user?.backendRole);
  const canManage = hasErpPermission(user?.role, 'cultures:manage', user?.backendRole);
  const canComplete =
    Boolean(user?.role && ['owner', 'super_admin', 'shop_admin', 'finance_admin', 'operations_admin', 'sales_admin'].includes(user.role)) ||
    isFinancialRole(user?.role, user?.backendRole);

  const [tab, setTab] = useState<CultureDetailTab>('overview');
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const [invFilter, setInvFilter] = useState<'all' | 'credit' | 'cash'>('all');
  const [itemSearch, setItemSearch] = useState('');

  // End Culture Modal
  const [endOpen, setEndOpen] = useState(false);
  const [endDate, setEndDate] = useState(getIstDateKey());
  const [completionNotes, setCompletionNotes] = useState('');

  // Edit Dates Modal
  const [editOpen, setEditOpen] = useState(false);
  const [editForm, setEditForm] = useState({ startDate: '', expectedHarvestDate: '', pondLabel: '', areaAcres: '', notes: '' });

  // Printable Statement
  const [printOpen, setPrintOpen] = useState(false);
  const [expandedHarvestId, setExpandedHarvestId] = useState<string | null>(null);

  const loadDetails = useCallback(async () => {
    if (!id) return;
    setLoading(true);
    setError(null);
    try {
      const res = await shopErpApi.getCultureDetails(id);
      setData(res);
    } catch (err) {
      setError(formatErpError(err));
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    void loadDetails();
  }, [loadDetails]);

  const handleEndCulture = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!id || saving) return;
    setSaving(true);
    setError(null);
    try {
      await shopErpApi.completeCulture(id, {
        actualCompletionDate: endDate || getIstDateKey(),
        completionNotes: completionNotes.trim() || undefined,
      });
      setEndOpen(false);
      setCompletionNotes('');
      setSuccess('Culture marked Completed cleanly. Unpaid farmer credit balances remain preserved.');
      await loadDetails();
    } catch (err) {
      setError(formatErpError(err));
    } finally {
      setSaving(false);
    }
  };

  const handleSaveDates = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!id || saving) return;
    setSaving(true);
    setError(null);
    try {
      await shopErpApi.updateCulture(id, {
        expectedHarvestDate: editForm.expectedHarvestDate || null,
        pondLabel: editForm.pondLabel.trim() || undefined,
        areaAcres: editForm.areaAcres ? Number(editForm.areaAcres) : undefined,
        notes: editForm.notes.trim() || undefined,
      });
      setEditOpen(false);
      setSuccess('Culture cycle details updated.');
      await loadDetails();
    } catch (err) {
      setError(formatErpError(err));
    } finally {
      setSaving(false);
    }
  };

  const culture = data?.culture;
  const fs = data?.financialSummary || {};
  const invoices = data?.purchases?.invoices || [];
  const productRows = data?.purchases?.productRows || [];
  const settlements = data?.harvests?.settlements || [];
  const drafts = data?.harvests?.drafts || [];
  const harvestRecords: any[] = data?.harvests?.records || [];
  const buyerPayments: any[] = Array.isArray(data?.buyerPayments) ? data.buyerPayments : [];
  const culturePayTotals = harvestRecords.reduce(
    (acc, r) => {
      acc.verifiedToKakatiyaPaise += Number(r.verifiedPaidToKakatiyaPaise || 0);
      acc.verifiedDirectFarmerPaise += Number(r.verifiedPaidDirectToFarmerPaise || 0);
      acc.pendingKakatiyaPaise += Number(r.pendingKakatiyaReceivablePaise || 0);
      acc.pendingDirectFarmerPaise += Number(r.pendingDirectFarmerPaise || 0);
      acc.verifiedRecoveryEarmarkedPaise += Number(r.verifiedRecoveryEarmarkedPaise || 0);
      return acc;
    },
    {
      verifiedToKakatiyaPaise: 0,
      verifiedDirectFarmerPaise: 0,
      pendingKakatiyaPaise: 0,
      pendingDirectFarmerPaise: 0,
      verifiedRecoveryEarmarkedPaise: 0,
    }
  );
  const payments = data?.payments || [];
  const returns = data?.returns || [];
  const ledger = data?.ledger || { entries: [], totalDebitPaise: 0, totalCreditPaise: 0, closingBalancePaise: 0 };
  const audits = data?.audits || [];

  const filteredInvoices = useMemo(() => {
    const q = itemSearch.trim().toLowerCase();
    return invoices.filter((inv: any) => {
      if (invFilter === 'credit' && !inv.isCreditPurchase) return false;
      if (invFilter === 'cash' && inv.isCreditPurchase) return false;
      if (!q) return true;
      const hay = `${inv.invoiceNumber || ''} ${(inv.items || []).map((it: any) => it.productName).join(' ')}`.toLowerCase();
      return hay.includes(q);
    });
  }, [invoices, invFilter, itemSearch]);

  const filteredProductRows = useMemo(() => {
    const q = itemSearch.trim().toLowerCase();
    return productRows.filter((r: any) => {
      if (invFilter === 'credit' && !r.isCreditPurchase) return false;
      if (invFilter === 'cash' && r.isCreditPurchase) return false;
      if (!q) return true;
      return `${r.productName} ${r.productCode} ${r.invoiceNumber} ${r.category}`.toLowerCase().includes(q);
    });
  }, [productRows, invFilter, itemSearch]);

  if (loading) return <ErpLoadingState />;
  if (error && !culture) return <ErpErrorBanner message={error} onRetry={loadDetails} />;
  if (!culture) return <ErpErrorBanner message="Culture cycle not found" onRetry={loadDetails} />;

  const farmer = culture.farmerId && typeof culture.farmerId === 'object' ? culture.farmerId : null;

  const TABS: Array<{ key: CultureDetailTab; label: string; badge?: number }> = [
    { key: 'overview', label: '1. Overview' },
    { key: 'purchases', label: '2. Purchases & Invoices', badge: invoices.length },
    { key: 'harvests', label: '3. Harvest History', badge: fs.harvestCount ?? 0 },
    { key: 'payments', label: '4. Payments & Returns', badge: payments.length + returns.length },
    { key: 'ledger', label: '5. Culture Credit Ledger', badge: ledger.entries?.length ?? 0 },
    { key: 'reports', label: '6. Reports & Documents' },
  ];

  return (
    <div className="space-y-5">
      <ErpPageHeader
        title={`${culture.cultureId} — ${culture.cropType || 'Aquaculture'}`}
        subtitle={`Farmer: ${farmer?.name || 'Farmer'} (${farmer?.farmerCode || '—'})${culture.pondLabel || culture.pondId ? ` · Location: ${culture.pondLabel || culture.pondId}` : ' · Farmer-level (Pond Optional)'} · Started ${formatDateDMY(culture.startDate)} (${culture.elapsedDays ?? 0} days elapsed)`}
        badge={String(culture.status || 'active').toUpperCase()}
        breadcrumbs={[
          { label: 'KAKATIYA AQUA NEEDS' },
          { label: 'Culture Cycles', to: '/erp/cultures' },
          ...(farmer ? [{ label: farmer.name, to: `/erp/farmers/${farmer._id}` }] : []),
          { label: culture.cultureId },
        ]}
        actions={
          <div className="flex items-center gap-2 flex-wrap">
            <button type="button" onClick={() => navigate('/erp/cultures')} className="erp-btn-secondary text-xs">
              <ArrowLeft size={14} /> All Cultures
            </button>
            {farmer && (
              <Link to={`/erp/farmers/${farmer._id}`} className="erp-btn-secondary text-xs">
                Farmer Details →
              </Link>
            )}
            <button type="button" onClick={loadDetails} className="erp-btn-secondary text-xs">
              <RefreshCw size={13} /> Refresh
            </button>
            {canManage && culture.status === 'active' && (
              <button
                type="button"
                onClick={() => {
                  setEditForm({
                    startDate: culture.startDate ? String(culture.startDate).slice(0, 10) : '',
                    expectedHarvestDate: culture.expectedHarvestDate ? String(culture.expectedHarvestDate).slice(0, 10) : '',
                    pondLabel: culture.pondLabel || '',
                    areaAcres: culture.areaAcres != null ? String(culture.areaAcres) : '',
                    notes: culture.notes || '',
                  });
                  setEditOpen(true);
                }}
                className="erp-btn-secondary text-xs"
              >
                <Calendar size={13} /> Edit Metadata
              </button>
            )}
            {canComplete && culture.status === 'active' && (
              <button
                type="button"
                data-testid="end-culture-btn"
                onClick={() => {
                  setEndDate(getIstDateKey());
                  setCompletionNotes('');
                  setEndOpen(true);
                }}
                className="erp-btn-primary text-xs bg-emerald-700 hover:bg-emerald-800 border-emerald-700"
              >
                <CheckCircle2 size={14} /> End Culture
              </button>
            )}
          </div>
        }
      />

      {error && <ErpErrorBanner message={error} onDismiss={() => setError(null)} />}
      {success && <ErpSuccessBanner message={success} onDismiss={() => setSuccess(null)} />}

      <div className="grid grid-cols-1 sm:grid-cols-5 gap-3">
        <ErpKpiCard
          label="Total Purchases"
          value={formatINRFromPair(fs.totalPurchasesPaise)}
          sublabel={`Credit: ${formatINRFromPair(fs.creditPurchasesPaise)} · Cash: ${formatINRFromPair(fs.cashPurchasesPaise)}`}
          tone="royal"
        />
        <ErpKpiCard
          label="Confirmed Repayments"
          value={formatINRFromPair(fs.confirmedRepaymentsPaise)}
          sublabel={`Returns: ${formatINRFromPair(fs.totalReturnsCreditPaise)}`}
          tone="emerald"
        />
        <ErpKpiCard
          label="Approved Harvest Value"
          value={formatINRFromPair(fs.approvedHarvestValuePaise ?? fs.confirmedHarvestValuePaise)}
          sublabel={`Settled: ${formatINRFromPair(fs.confirmedHarvestValuePaise)} · Submitted/Est: ${formatINRFromPair((fs.submittedHarvestValuePaise ?? 0) + (fs.estimatedHarvestValuePaise ?? 0))}`}
          icon={<Wheat size={18} />}
          tone="slate"
        />
        <ErpKpiCard
          label="Harvest Recovery (Conf / Prop)"
          value={formatINRFromPair(fs.confirmedHarvestRecoveryPaise)}
          sublabel={`Proposed: ${formatINRFromPair(fs.proposedHarvestRecoveryPaise)} (No double-count)`}
          tone="slate"
        />
        <ErpKpiCard
          label="Culture Credit Outstanding"
          value={formatINRFromPair(fs.outstandingCreditPaise)}
          sublabel={`Farmer total debt: ${formatINRFromPair(fs.farmerOutstandingCreditPaise)}`}
          tone="amber"
        />
      </div>

      <div className="flex flex-wrap gap-1.5 border-b border-slate-200 pb-2">
        {TABS.map((item) => (
          <button
            key={item.key}
            type="button"
            data-testid={`culture-tab-${item.key}`}
            onClick={() => setTab(item.key)}
            className={
              tab === item.key
                ? 'erp-btn-primary py-1.5 px-3 text-xs'
                : 'erp-btn-secondary py-1.5 px-3 text-xs'
            }
          >
            {item.label}
            {item.badge !== undefined && (
              <span className={`ml-1 px-1.5 rounded-full text-[10px] ${tab === item.key ? 'bg-blue-700 text-white' : 'bg-slate-200 text-slate-700'}`}>
                {item.badge}
              </span>
            )}
          </button>
        ))}
      </div>

      {/* 1. OVERVIEW TAB */}
      {tab === 'overview' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-5 text-xs">
          <div className="erp-card p-5 space-y-3">
            <h3 className="font-bold uppercase text-slate-600">Culture Cycle Metadata</h3>
            <div className="grid grid-cols-2 gap-2.5">
              <div><span className="text-slate-500 block">Culture ID</span><strong className="font-mono text-blue-900">{culture.cultureId}</strong></div>
              <div><span className="text-slate-500 block">Status</span><ErpStatusBadge status={culture.status} /></div>
              <div><span className="text-slate-500 block">Species / Crop</span><strong>{culture.cropType || 'Vannamei'}</strong></div>
              <div><span className="text-slate-500 block">Elapsed Days</span><strong className="font-mono">{culture.elapsedDays ?? 0} days</strong></div>
              <div><span className="text-slate-500 block">Start Date</span><strong>{formatDateDMY(culture.startDate)}</strong></div>
              <div><span className="text-slate-500 block">Expected Harvest</span><strong>{culture.expectedHarvestDate ? formatDateDMY(culture.expectedHarvestDate) : '—'}</strong></div>
              <div><span className="text-slate-500 block">Pond / Location</span><strong>{culture.pondLabel || culture.pondId || 'Optional / Farmer-level'}</strong></div>
              <div><span className="text-slate-500 block">Area (Acres)</span><strong>{culture.areaAcres ?? '—'}</strong></div>
              {(culture.actualCompletionDate || culture.endDate) && (
                <>
                  <div><span className="text-slate-500 block">Actual End Date</span><strong className="text-emerald-800">{formatDateDMY(culture.actualCompletionDate || culture.endDate)}</strong></div>
                  <div><span className="text-slate-500 block">Closed By</span><strong>{culture.closedByName || culture.closedBy || 'Admin'}</strong></div>
                </>
              )}
              {(culture.completionNotes || culture.notes) && (
                <div className="col-span-2">
                  <span className="text-slate-500 block">Notes / Completion Remarks</span>
                  <p className="text-slate-800 mt-0.5">{culture.completionNotes || culture.notes}</p>
                </div>
              )}
            </div>
          </div>

          <div className="erp-card p-5 space-y-2.5">
            <h3 className="font-bold uppercase text-slate-600">Purchases, Recovery &amp; Credit Separation</h3>
            <div className="space-y-1.5">
              <div className="flex justify-between p-2 rounded bg-slate-50"><span>Credit Purchases (Inputs on Account)</span><strong>{formatINRFromPair(fs.creditPurchasesPaise)}</strong></div>
              <div className="flex justify-between p-2 rounded bg-slate-50"><span>Cash / Instant Purchases (Settled at Bill)</span><strong>{formatINRFromPair(fs.cashPurchasesPaise)}</strong></div>
              <div className="flex justify-between p-2 rounded bg-emerald-50"><span>Confirmed Cash/UPI/Bank Repayments</span><strong className="text-emerald-800">{formatINRFromPair(fs.confirmedRepaymentsPaise)}</strong></div>
              <div className="flex justify-between p-2 rounded bg-emerald-50"><span>Approved Credit Returns</span><strong className="text-emerald-800">{formatINRFromPair(fs.totalReturnsCreditPaise)}</strong></div>
              <div className="flex justify-between p-2 rounded bg-blue-50"><span>Confirmed Harvest Credit Recovery</span><strong className="text-blue-900">{formatINRFromPair(fs.confirmedHarvestRecoveryPaise)}</strong></div>
              <div className="flex justify-between p-2 rounded bg-amber-50"><span>Proposed Harvest Recovery (Pending Payment Verification)</span><strong className="text-amber-900">{formatINRFromPair(fs.proposedHarvestRecoveryPaise)}</strong></div>
              <div className="flex justify-between p-2.5 rounded bg-rose-50 border border-rose-200 font-bold text-rose-900">
                <span>Net Culture Credit Outstanding</span>
                <span>{formatINRFromPair(fs.outstandingCreditPaise)}</span>
              </div>
              <p className="text-[11px] text-slate-500">
                Confirmed harvest recoveries are reflected once in Ledger Balance and are never double-counted inside Confirmed Cash Repayments.
              </p>
            </div>
          </div>

          <div className="erp-card p-5 space-y-3">
            <h3 className="font-bold uppercase text-slate-600">Harvest &amp; Closure Readiness</h3>
            <div className="space-y-2">
              <div className="flex justify-between p-2 rounded bg-slate-50">
                <span>Total Harvest Entries</span>
                <strong>{fs.harvestCount ?? 0}</strong>
              </div>
              <div className="flex justify-between p-2 rounded bg-slate-50">
                <span>Upcoming / In Progress</span>
                <strong>{fs.upcomingHarvestCount ?? 0} Upcoming · {fs.inProgressHarvestCount ?? 0} In Progress</strong>
              </div>
              <div className="flex justify-between p-2 rounded bg-slate-50">
                <span>Approved Parcel / Final Harvests</span>
                <strong>{fs.approvedParcelHarvestCount ?? fs.parcelHarvestCount ?? 0} Parcel · {fs.approvedFinalHarvestCount ?? fs.finalHarvestCount ?? 0} Final</strong>
              </div>
              <div className="flex justify-between p-2 rounded bg-slate-50">
                <span>Total Confirmed Weight</span>
                <strong>{formatIndianNumber(fs.totalConfirmedWeightKg ?? 0)} kg</strong>
              </div>
              <div className="flex justify-between p-2 rounded bg-slate-50">
                <span>Pending Reviews / Correction Required</span>
                <strong>{fs.pendingHarvestReviewsCount ?? 0} review · {fs.correctionRequiredHarvestCount ?? 0} corr.</strong>
              </div>
              <div className="flex justify-between p-2 rounded bg-slate-50">
                <span>Incomplete Harvests (Blocking Closure)</span>
                <strong className={fs.incompleteOperationalDraftsCount > 0 ? 'text-rose-700' : 'text-emerald-700'}>
                  {fs.incompleteOperationalDraftsCount ?? 0}
                </strong>
              </div>
              {isFinancial && !fs.pendingBuyerPaymentsRestricted ? (
                <div className="flex justify-between p-2 rounded bg-blue-50">
                  <span>Pending Buyer Payments ({fs.pendingBuyerPaymentsCount ?? 0})</span>
                  <strong>{formatINRFromPair(fs.pendingBuyerPaymentsPaise)}</strong>
                </div>
              ) : (
                <div className="flex justify-between p-2 rounded bg-amber-50 text-amber-900">
                  <span>Pending Buyer Payment Entries</span>
                  <strong>{fs.pendingBuyerPaymentsCount ?? 0} entries (amounts restricted)</strong>
                </div>
              )}
              {Array.isArray(fs.closureBlockers) && fs.closureBlockers.length > 0 && culture.status === 'active' && (
                <div className="p-2.5 rounded bg-rose-50 border border-rose-200 text-rose-900 space-y-1">
                  <div className="font-bold flex items-center gap-1"><AlertTriangle size={13} /> Normal Closure Blocked:</div>
                  {fs.closureBlockers.map((b: string, i: number) => <p key={i}>• {b}</p>)}
                </div>
              )}
              {culture.status !== 'active' && (
                <div className="p-2.5 rounded bg-emerald-50 border border-emerald-200 text-emerald-900">
                  New credit purchases and new operational harvests are blocked for this completed culture. Existing harvest corrections, payments, and credit recovery remain permitted.
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* 2. PURCHASES & INVOICE DETAILS TAB */}
      {tab === 'purchases' && (
        <div className="space-y-4">
          <div className="erp-card p-3 flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex items-center gap-2 flex-wrap">
              <button type="button" onClick={() => setInvFilter('all')} className={invFilter === 'all' ? 'erp-btn-primary py-1 px-2.5 text-xs' : 'erp-btn-secondary py-1 px-2.5 text-xs'}>All ({invoices.length})</button>
              <button type="button" onClick={() => setInvFilter('credit')} className={invFilter === 'credit' ? 'erp-btn-primary py-1 px-2.5 text-xs' : 'erp-btn-secondary py-1 px-2.5 text-xs'}>Credit Invoices</button>
              <button type="button" onClick={() => setInvFilter('cash')} className={invFilter === 'cash' ? 'erp-btn-primary py-1 px-2.5 text-xs' : 'erp-btn-secondary py-1 px-2.5 text-xs'}>Cash Invoices</button>
            </div>
            <div className="relative">
              <Search size={13} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" />
              <input value={itemSearch} onChange={(e) => setItemSearch(e.target.value)} placeholder="Search invoice # or product..." className="erp-input pl-8 text-xs w-60" />
            </div>
          </div>

          <div className="erp-card overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-100 bg-slate-50/70">
              <h3 className="text-xs font-bold uppercase text-slate-700">Invoice Summary ({filteredInvoices.length})</h3>
            </div>
            {filteredInvoices.length === 0 ? (
              <ErpEmptyState title="No invoices linked to this culture" description="Invoices linked to this culture cycle appear here automatically." />
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left erp-table">
                  <thead>
                    <tr><th>Date (IST)</th><th>Invoice #</th><th>Purchase Type</th><th>Payment Mode</th><th className="text-right">Total</th><th className="text-right">Paid</th><th className="text-right">Credit Balance</th><th>Status</th></tr>
                  </thead>
                  <tbody>
                    {filteredInvoices.map((inv: any) => (
                      <tr key={inv._id}>
                        <td className="text-xs whitespace-nowrap">{formatDateDMY(inv.dateKey || inv.createdAt)}</td>
                        <td className="font-mono text-xs font-bold text-blue-900">{inv.invoiceNumber}</td>
                        <td>
                          <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${inv.isCreditPurchase ? 'bg-amber-100 text-amber-900' : 'bg-emerald-100 text-emerald-800'}`}>
                            {inv.billingTypeLabel} Purchase
                          </span>
                        </td>
                        <td className="text-xs">{inv.paymentMode || '—'}</td>
                        <td className="text-xs text-right font-bold">{formatINRFromPair(inv.totalAmountPaise, inv.totalAmount)}</td>
                        <td className="text-xs text-right text-emerald-700">{formatINRFromPair(inv.paidAmountPaise, inv.paidAmount)}</td>
                        <td className="text-xs text-right text-rose-700 font-semibold">{formatINRFromPair(inv.creditAmountPaise, inv.creditAmount)}</td>
                        <td><ErpStatusBadge status={inv.paymentStatus || inv.status} /></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          <div className="erp-card overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-100 bg-slate-50/70">
              <h3 className="text-xs font-bold uppercase text-slate-700">Date-wise &amp; Invoice-wise Product Breakdown ({filteredProductRows.length} items)</h3>
            </div>
            {filteredProductRows.length === 0 ? (
              <p className="text-xs text-slate-500 p-5 text-center">No product rows match current filters.</p>
            ) : (
              <div className="overflow-x-auto max-h-96">
                <table className="w-full text-left erp-table">
                  <thead>
                    <tr><th>Date</th><th>Invoice #</th><th>Type</th><th>Product</th><th>Category</th><th className="text-right">Qty</th><th className="text-right">Rate</th><th className="text-right">GST</th><th className="text-right">Line Total</th></tr>
                  </thead>
                  <tbody>
                    {filteredProductRows.map((row: any, idx: number) => (
                      <tr key={`${row.invoiceId}-${idx}`}>
                        <td className="text-xs whitespace-nowrap">{formatDateDMY(row.dateKey)}</td>
                        <td className="text-xs font-mono font-semibold">{row.invoiceNumber}</td>
                        <td className="text-[11px]">{row.billingTypeLabel}</td>
                        <td className="text-xs font-semibold">{row.productName}</td>
                        <td className="text-xs text-slate-600">{row.category}</td>
                        <td className="text-xs text-right">{row.quantity} {row.unit}</td>
                        <td className="text-xs text-right">{formatINRFromPair(row.unitPricePaise)}</td>
                        <td className="text-xs text-right text-slate-600">{formatINRFromPair(row.gstPaise)}</td>
                        <td className="text-xs text-right font-bold">{formatINRFromPair(row.lineTotalPaise)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* 3. HARVEST HISTORY TAB */}
      {tab === 'harvests' && (
        <div className="space-y-4">
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <ErpKpiCard label="Total Harvest Entries" value={fs.harvestCount ?? 0} sublabel={`Upcoming: ${fs.upcomingHarvestCount ?? 0} · In Progress: ${fs.inProgressHarvestCount ?? 0}`} tone="royal" />
            <ErpKpiCard label="Pending Reviews / Approved" value={`${fs.pendingHarvestReviewsCount ?? 0} / ${(fs.approvedParcelHarvestCount ?? 0) + (fs.approvedFinalHarvestCount ?? 0)}`} sublabel={`Approved Parcel: ${fs.approvedParcelHarvestCount ?? 0} · Final: ${fs.approvedFinalHarvestCount ?? 0}`} tone="slate" />
            <ErpKpiCard label="Total Confirmed Weight" value={`${formatIndianNumber(fs.totalConfirmedWeightKg ?? 0)} kg`} sublabel={`Approved Value: ${formatINRFromPair(fs.approvedHarvestValuePaise ?? fs.confirmedHarvestValuePaise)}`} tone="emerald" />
            <ErpKpiCard label="Submitted / Estimated" value={formatINRFromPair((fs.submittedHarvestValuePaise ?? 0) + (fs.estimatedHarvestValuePaise ?? 0))} sublabel={`Prop Rec: ${formatINRFromPair(fs.proposedHarvestRecoveryPaise)} · Conf Rec: ${formatINRFromPair(fs.confirmedHarvestRecoveryPaise)}`} tone="amber" />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
            <div className="erp-card p-3 flex justify-between items-center">
              <span className="text-slate-600">Total Approved Harvest Value</span>
              <strong className="text-emerald-800">{formatINRFromPair(fs.approvedHarvestValuePaise ?? fs.confirmedHarvestValuePaise)}</strong>
            </div>
            <div className="erp-card p-3 flex justify-between items-center">
              <span className="text-slate-600">Estimated / Submitted (Not Approved)</span>
              <strong className="text-amber-800">{formatINRFromPair((fs.submittedHarvestValuePaise ?? 0) + (fs.estimatedHarvestValuePaise ?? 0))}</strong>
            </div>
            <div className="erp-card p-3 flex justify-between items-center">
              <span className="text-slate-600">Outstanding Farmer Credit</span>
              <strong className="text-rose-700">{formatINRFromPair(fs.farmerOutstandingCreditPaise ?? fs.outstandingCreditPaise)}</strong>
            </div>
          </div>

          <div className="erp-card p-3 bg-emerald-50/50 border border-emerald-200 text-xs flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap gap-4">
              {isFinancial && (
                <span>
                  Verified → Kakatiya: <strong className="text-emerald-800">{formatINRFromPair(culturePayTotals.verifiedToKakatiyaPaise)}</strong>{' '}
                  (Pending: <strong className="text-amber-800">{formatINRFromPair(culturePayTotals.pendingKakatiyaPaise)}</strong>)
                </span>
              )}
              <span>
                Verified Direct → Farmer: <strong className="text-emerald-800">{formatINRFromPair(culturePayTotals.verifiedDirectFarmerPaise)}</strong>{' '}
                (Pending: <strong>{formatINRFromPair(culturePayTotals.pendingDirectFarmerPaise)}</strong>)
              </span>
              <span className="px-2 py-0.5 rounded bg-amber-100 text-amber-900 font-semibold">
                Verified Earmarked Recovery (Unposted): {formatINRFromPair(culturePayTotals.verifiedRecoveryEarmarkedPaise)}
              </span>
            </div>
            <Link to={`/erp/buyer-payments?cultureId=${id}`} className="text-blue-700 font-semibold hover:underline">
              Open Buyer Payments →
            </Link>
          </div>

          <div className="erp-card overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-100 flex items-center justify-between bg-slate-50/70">
              <h3 className="text-xs font-bold uppercase text-slate-700">
                Culture Canonical Harvest Records ({harvestRecords.length > 0 ? harvestRecords.length : settlements.length + drafts.filter((d: any) => !d.settlementId).length})
              </h3>
              <Link to="/erp/harvests" className="text-xs font-semibold text-blue-700 hover:underline">Manage in Harvest Settlements →</Link>
            </div>
            {harvestRecords.length === 0 && settlements.length === 0 && drafts.filter((d: any) => !d.settlementId).length === 0 ? (
              <ErpEmptyState title="No harvests recorded for this culture" description="Parcel and Final harvests recorded against this culture appear here cleanly." />
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left erp-table">
                  <thead>
                    <tr>
                      <th>Harvest Ref &amp; Type</th>
                      <th>Date</th>
                      <th>Buyer &amp; Staff</th>
                      <th className="text-right">Count Rows / Wt</th>
                      <th className="text-right">Rate / Value</th>
                      <th className="text-right">Recovery</th>
                      <th>Mode</th>
                      <th>Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(harvestRecords.length > 0 ? harvestRecords : [
                      ...settlements,
                      ...drafts.filter((d: any) => !d.settlementId),
                    ]).map((r: any) => {
                      const ref = r.harvestReference || r.settlementNumber || 'Draft';
                      const opStatus = r.operationalStatus || r.status;
                      const countLines = Array.isArray(r.countLines) ? r.countLines : [];
                      const allocs = Array.isArray(r.buyerAllocations) ? r.buyerAllocations : [];
                      const vehicles = Array.isArray(r.vehicleAllocations) ? r.vehicleAllocations : [];
                      const wt = r.acceptedWeightKg ?? r.weightKg ?? r.expectedWeightKg ?? 0;
                      const isEst = r.isEstimated || ['CREATED', 'IN_PROGRESS'].includes(String(opStatus || ''));
                      const rowKey = `${r.recordKind || 'rec'}-${r._id}`;
                      const canExpand = allocs.length > 0 || vehicles.length > 0 || countLines.length > 0;
                      const isExpanded = expandedHarvestId === rowKey;
                      return (
                        <React.Fragment key={rowKey}>
                        <tr>
                          <td className="font-mono text-xs font-bold text-blue-900">
                            <div>{ref}</div>
                            <div className="font-sans mt-0.5 flex flex-wrap items-center gap-1">
                              <ErpStatusBadge
                                status={r.settlementType === 'final' ? 'completed' : 'active'}
                                label={r.settlementType === 'final' ? 'Final Harvest' : 'Parcel Harvest'}
                              />
                              {canExpand && (
                                <button
                                  type="button"
                                  data-testid={`culture-expand-harvest-${ref}`}
                                  onClick={() => setExpandedHarvestId(isExpanded ? null : rowKey)}
                                  className="px-1.5 py-0.5 rounded bg-blue-50 border border-blue-200 text-blue-800 text-[10px] font-semibold hover:bg-blue-100"
                                >
                                  {isExpanded ? 'Hide' : 'Expand'}
                                </button>
                              )}
                            </div>
                          </td>
                          <td className="text-xs whitespace-nowrap">
                            <div>{formatDateDMY(r.actualHarvestDate || r.plannedHarvestDate || r.harvestDate || r.date || r.createdAt)}</div>
                            {r.plannedHarvestDate && r.actualHarvestDate && (
                              <div className="text-[10px] text-slate-500">Plan: {formatDateDMY(r.plannedHarvestDate)}</div>
                            )}
                          </td>
                          <td className="text-xs">
                            <div className="text-[10px] font-semibold text-slate-500">
                              {allocs.length > 1
                                ? `${allocs.length} Buyers · ${vehicles.length || r.vehicleCount || 0} Vehicles`
                                : r.harvestArrangementType === 'FARMER_ARRANGED'
                                  ? 'Farmer Arranged'
                                  : r.harvestArrangementType === 'KAKATIYA_ARRANGED'
                                    ? 'Kakatiya Arranged'
                                    : 'Standard'}
                            </div>
                            <div className="font-semibold">
                              {allocs.length >= 1
                                ? allocs.map((a: any) => a.buyerName || a.externalBuyerName).filter(Boolean).join(', ')
                                : (
                                  <>
                                    {r.buyerCodeSnapshot ? `${r.buyerCodeSnapshot} — ` : ''}
                                    {r.buyerName || r.externalBuyerName || 'Pending Buyer'}
                                  </>
                                )}
                            </div>
                            {r.assignedStaffName && (
                              <div className="text-[10px] text-slate-500">Staff: {r.assignedStaffName}</div>
                            )}
                          </td>
                          <td className="text-xs text-right">
                            <div>{formatIndianNumber(wt)} kg</div>
                            {countLines.length > 0 ? (
                              <div className="text-[10px] text-slate-500">
                                {countLines.map((cl: any) => `${cl.countPerKg}/kg (${formatIndianNumber(cl.acceptedWeightKg ?? cl.weightKg ?? 0)} kg)`).join(', ')}
                              </div>
                            ) : (
                              <div className="text-[11px] text-slate-500">Count: {r.countPerKg ?? '—'}</div>
                            )}
                          </td>
                          <td className="text-xs text-right">
                            {Number(r.grossValuePaise ?? 0) > 0 ? (
                              <>
                                <div className="font-bold">{formatINRFromPair(r.grossValuePaise, r.grossValue)}</div>
                                {isEst && <div className="text-[10px] text-amber-700">Estimated</div>}
                                <div className="text-[11px] text-slate-500">{formatINRFromPair(r.ratePerKgPaise, r.ratePerKg)}/kg</div>
                              </>
                            ) : (
                              <span className="text-slate-500 italic">Estimated / Pending Rate</span>
                            )}
                          </td>
                          <td className="text-xs text-right">
                            <div>Prop: {formatINRFromPair(r.proposedCreditRecoveryPaise ?? 0)}</div>
                            {Number(r.verifiedRecoveryEarmarkedPaise || 0) > 0 && (
                              <div className="text-[10px] text-amber-800 font-semibold">
                                Earmarked (Unposted): {formatINRFromPair(r.verifiedRecoveryEarmarkedPaise)}
                              </div>
                            )}
                            <div className="text-emerald-700 font-semibold">
                              Conf: {r.financialSettlementStatus === 'settled' || r.status === 'settled' ? formatINRFromPair(r.creditDeductedPaise) : '₹0.00'}
                            </div>
                          </td>
                          <td className="text-xs">{r.paymentArrangement || r.payoutMethod || '—'}</td>
                          <td>
                            <div className="space-y-0.5">
                              <ErpStatusBadge status={opStatus} />
                              {r.buyerPaymentStatus && (
                                <div className="text-[10px] text-slate-500">Pay: {r.buyerPaymentStatus}</div>
                              )}
                            </div>
                          </td>
                        </tr>
                        {isExpanded && (
                          <tr key={`${rowKey}-exp`}>
                            <td colSpan={8} className="bg-slate-50/90 p-3">
                              <HarvestAllocationBreakdown harvest={r} isFinancial={isFinancial} canViewBuyers compact />
                            </td>
                          </tr>
                        )}
                        </React.Fragment>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* 4. PAYMENTS & RETURNS TAB */}
      {tab === 'payments' && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="erp-card overflow-hidden">
              <div className="px-4 py-3 border-b border-slate-100 flex items-center justify-between bg-slate-50/70">
                <h3 className="text-xs font-bold uppercase text-slate-700 flex items-center gap-1.5"><Wallet size={14} className="text-emerald-700" /> Recorded Payments ({payments.length})</h3>
                {farmer && (
                  <Link to={`/erp/ledger?farmerId=${farmer._id}`} className="text-xs font-semibold text-blue-700 hover:underline">
                    Collect Payment →
                  </Link>
                )}
              </div>
              {payments.length === 0 ? (
                <p className="text-xs text-slate-500 p-5 text-center">No payments linked to this culture.</p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left erp-table">
                    <thead><tr><th>Payment #</th><th>Date</th><th>Type / Method</th><th className="text-right">Amount</th></tr></thead>
                    <tbody>
                      {payments.map((p: any) => (
                        <tr key={p._id}>
                          <td className="font-mono text-xs font-bold">{p.paymentNumber}</td>
                          <td className="text-xs">{formatDateDMY(p.createdAt)}</td>
                          <td className="text-xs">{p.paymentType} · {p.method}</td>
                          <td className="text-xs text-right font-bold text-emerald-700">{formatINRFromPair(p.amountPaise, p.amount)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>

            <div className="erp-card overflow-hidden">
              <div className="px-4 py-3 border-b border-slate-100 bg-slate-50/70">
                <h3 className="text-xs font-bold uppercase text-slate-700">Returns &amp; Credit Notes ({returns.length})</h3>
              </div>
              {returns.length === 0 ? (
                <p className="text-xs text-slate-500 p-5 text-center">No returns recorded for this culture.</p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left erp-table">
                    <thead><tr><th>Credit Note #</th><th>Date</th><th>Method</th><th>Status</th><th className="text-right">Refund</th></tr></thead>
                    <tbody>
                      {returns.map((r: any) => (
                        <tr key={r._id}>
                          <td className="font-mono text-xs font-bold">{r.creditNoteNumber || String(r._id).slice(-6)}</td>
                          <td className="text-xs">{formatDateDMY(r.createdAt)}</td>
                          <td className="text-xs">{r.refundMethod}</td>
                          <td><ErpStatusBadge status={r.refundStatus || 'approved'} /></td>
                          <td className="text-xs text-right font-bold">{formatINRFromPair(r.totalRefundPaise, r.totalRefund)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>

          <div className="erp-card p-4 bg-blue-50/50 border border-blue-200 text-xs flex flex-wrap justify-between gap-4">
            <div><span className="text-slate-600 block">Confirmed Harvest Recovery (Already Posted to Ledger)</span><strong className="text-emerald-800 text-sm">{formatINRFromPair(fs.confirmedHarvestRecoveryPaise)}</strong></div>
            <div><span className="text-slate-600 block">Verified Recovery (Unposted to Farmer Credit)</span><strong className="text-amber-800 text-sm">{formatINRFromPair(culturePayTotals.verifiedRecoveryEarmarkedPaise)}</strong></div>
            <div><span className="text-slate-600 block">Proposed Harvest Recovery (Pending Payment Verification)</span><strong className="text-slate-700 text-sm">{formatINRFromPair(fs.proposedHarvestRecoveryPaise)}</strong></div>
            <div><span className="text-slate-600 block">Cash Repayments Collected</span><strong className="text-blue-900 text-sm">{formatINRFromPair(fs.confirmedRepaymentsPaise)}</strong></div>
            <div><span className="text-slate-600 block">Culture Outstanding Balance</span><strong className="text-rose-800 text-sm">{formatINRFromPair(fs.outstandingCreditPaise)}</strong></div>
          </div>

          <div className="erp-card overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-100 flex items-center justify-between bg-slate-50/70">
              <div>
                <h3 className="text-xs font-bold uppercase text-slate-700">Verified Buyer Money Transfers ({buyerPayments.length})</h3>
                <p className="text-[11px] text-slate-500">Buyer transfers do NOT automatically reduce Farmer Credit until Phase 6 formal settlement posting.</p>
              </div>
              <Link to={`/erp/buyer-payments?cultureId=${id}`} className="text-xs font-semibold text-blue-700 hover:underline">
                View in Buyer Payments →
              </Link>
            </div>
            {buyerPayments.length === 0 ? (
              <p className="text-xs text-slate-500 p-5 text-center">No buyer payment transfers linked to harvests in this culture yet.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left erp-table text-xs">
                  <thead>
                    <tr>
                      <th>Payment Ref</th>
                      <th>Date</th>
                      <th>Payer Buyer</th>
                      <th>Channel &amp; Method</th>
                      <th>Ref / Cheque</th>
                      <th className="text-right">Amount</th>
                      <th>Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {buyerPayments.map((bp: any) => (
                      <tr key={bp._id}>
                        <td className="font-mono font-bold text-blue-900">{bp.paymentReference}</td>
                        <td>{formatDateDMY(bp.paymentDate)}</td>
                        <td>{bp.payerName}</td>
                        <td>{bp.receivingParty === 'FARMER' ? 'Direct to Farmer' : 'To Kakatiya'} · {bp.method}</td>
                        <td className="font-mono">{bp.utrReference || bp.chequeNumber || '—'}</td>
                        <td className="text-right font-bold">{formatINRFromPair(bp.amountPaise)}</td>
                        <td><ErpStatusBadge status={bp.verificationStatus} tone={bp.verificationStatus === 'REVERSED' ? 'red' : undefined} /></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* 5. CULTURE CREDIT LEDGER TAB */}
      {tab === 'ledger' && (
        <div className="erp-card overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-100 flex flex-wrap justify-between items-center gap-2 bg-slate-50/70">
            <h3 className="text-xs font-bold uppercase text-slate-700 flex items-center gap-1.5">
              <FileText size={14} className="text-blue-700" /> Culture-Specific Credit Ledger ({ledger.entries?.length || 0} entries)
            </h3>
            <div className="text-xs space-x-4">
              <span>Debit: <strong>{formatINRFromPair(ledger.totalDebitPaise)}</strong></span>
              <span>Credit: <strong className="text-emerald-700">{formatINRFromPair(ledger.totalCreditPaise)}</strong></span>
              <span>Closing Balance: <strong className="text-rose-700">{formatINRFromPair(ledger.closingBalancePaise)}</strong></span>
            </div>
          </div>
          {!ledger.entries?.length ? (
            <ErpEmptyState title="No ledger movements linked to this culture" description="Invoices, payments, returns, and settled harvest recoveries create chronological ledger entries." />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left erp-table">
                <thead><tr><th>Date</th><th>Entry Type</th><th>Description</th><th className="text-right">Debit (₹)</th><th className="text-right">Credit (₹)</th><th className="text-right">Balance (₹)</th></tr></thead>
                <tbody>
                  {ledger.entries.map((e: any, idx: number) => (
                    <tr key={e._id || idx}>
                      <td className="text-xs whitespace-nowrap">{formatDateDMY(e.date)}</td>
                      <td className="text-xs font-semibold">{e.type}</td>
                      <td className="text-xs">{e.description}</td>
                      <td className="text-xs text-right text-rose-700">{e.debitPaise ? formatINRFromPair(e.debitPaise) : '—'}</td>
                      <td className="text-xs text-right text-emerald-700">{e.creditPaise ? formatINRFromPair(e.creditPaise) : '—'}</td>
                      <td className="text-xs text-right font-bold">{formatINRFromPair(e.balancePaise)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* 6. REPORTS & DOCUMENTS TAB */}
      {tab === 'reports' && (
        <div className="space-y-5">
          <div className="erp-card p-5 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-bold text-slate-900">Culture Financial &amp; Harvest Summary Sheet</h3>
              <p className="text-xs text-slate-500">Printable A4 report containing purchases, repayments, harvest history, and culture completion record.</p>
            </div>
            <button type="button" onClick={() => setPrintOpen(true)} className="erp-btn-primary text-xs">
              <Printer size={14} /> Open Printable Culture Report
            </button>
          </div>

          <div className="erp-card p-5 space-y-2 text-xs">
            <h3 className="font-bold uppercase text-slate-600">Culture Lifecycle Audit Trail ({audits.length})</h3>
            {audits.length === 0 ? (
              <p className="text-slate-500">No audit entries recorded yet.</p>
            ) : (
              <div className="space-y-2 max-h-72 overflow-y-auto">
                {audits.map((a: any) => (
                  <div key={a._id} className="p-2.5 rounded border border-slate-100 bg-slate-50 flex justify-between gap-2">
                    <div>
                      <strong className="font-mono text-blue-900">{a.action}</strong>
                      {a.reason ? ` — ${a.reason}` : ''}
                      {a.metadata?.closedByName ? ` · Closed by ${a.metadata.closedByName}` : ''}
                    </div>
                    <span className="text-slate-500 whitespace-nowrap">{formatDateTimeIST(a.createdAt)}</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Explicit End Culture Modal */}
      <ErpModal
        open={endOpen}
        onClose={() => setEndOpen(false)}
        title={`End Culture — ${culture.cultureId}`}
        subtitle="Explicit authorized closure review. Ending a culture preserves history and never clears unpaid farmer credit."
        size="lg"
      >
        <form onSubmit={handleEndCulture} className="space-y-4 text-xs">
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 bg-slate-50 p-3.5 rounded-lg border border-slate-200">
            <div><span className="text-slate-500 block">Total Purchases</span><strong>{formatINRFromPair(fs.totalPurchasesPaise)}</strong><span className="block text-[10px] text-slate-500">Cred {formatINRFromPair(fs.creditPurchasesPaise)} · Cash {formatINRFromPair(fs.cashPurchasesPaise)}</span></div>
            <div><span className="text-slate-500 block">Confirmed Repayments</span><strong className="text-emerald-800">{formatINRFromPair(fs.confirmedRepaymentsPaise)}</strong></div>
            <div><span className="text-slate-500 block">Total Credit Returns</span><strong>{formatINRFromPair(fs.totalReturnsCreditPaise)}</strong></div>
            <div><span className="text-slate-500 block">Harvest History</span><strong>{fs.parcelHarvestCount ?? 0} Parcel · {fs.finalHarvestCount ?? 0} Final</strong><span className="block text-[10px] text-slate-500">{formatINRFromPair(fs.totalHarvestValuePaise)}</span></div>
            <div><span className="text-slate-500 block">Pending Reviews / Drafts</span><strong>{fs.pendingHarvestReviewsCount ?? 0} reviews · {fs.incompleteOperationalDraftsCount ?? 0} incomplete</strong></div>
            <div>
              <span className="text-slate-500 block">Pending Buyer Payments</span>
              <strong>{isFinancial && !fs.pendingBuyerPaymentsRestricted ? formatINRFromPair(fs.pendingBuyerPaymentsPaise) : `${fs.pendingBuyerPaymentsCount ?? 0} pending (restricted)`}</strong>
            </div>
            <div className="col-span-2 sm:col-span-3 pt-2 border-t border-slate-200 flex justify-between items-center text-rose-900 font-bold">
              <span>Outstanding Farmer Credit (Retained After Closure):</span>
              <span className="text-sm">{formatINRFromPair(fs.farmerOutstandingCreditPaise)} (Cycle: {formatINRFromPair(fs.outstandingCreditPaise)})</span>
            </div>
          </div>

          {!fs.closureReady && Array.isArray(fs.closureBlockers) && (
            <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-rose-900 space-y-1">
              <div className="font-bold flex items-center gap-1.5"><AlertTriangle size={15} /> Incomplete Operational Harvests Block Normal Closure</div>
              {fs.closureBlockers.map((msg: string, i: number) => <p key={i}>• {msg}</p>)}
              <Link to="/erp/harvests" className="inline-flex items-center gap-1 font-bold underline pt-1">Go to Harvest Management to convert/cancel drafts <ExternalLink size={11} /></Link>
            </div>
          )}

          <div className="p-2.5 rounded bg-blue-50 border border-blue-200 text-blue-900 flex items-start gap-2">
            <ShieldAlert size={15} className="shrink-0 mt-0.5 text-blue-700" />
            <span>Authorized User: <strong>{user?.name || user?.email || 'Admin'}</strong>. Completing moves this culture to Completed Cultures, blocks new credit bills/operational harvests, and permits payments &amp; recovery post-closure.</span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="font-bold text-slate-700 block mb-1">Actual Culture End Date *</label>
              <input type="date" required value={endDate} onChange={(e) => setEndDate(e.target.value)} className="erp-input" />
            </div>
            <div>
              <label className="font-bold text-slate-700 block mb-1">Authorized By</label>
              <input readOnly value={user?.name || user?.email || 'Authorized Admin'} className="erp-input bg-slate-100 text-slate-600" />
            </div>
          </div>
          <div>
            <label className="font-bold text-slate-700 block mb-1">Completion Notes</label>
            <textarea rows={2} value={completionNotes} onChange={(e) => setCompletionNotes(e.target.value)} placeholder="Outcome summary, pond yield notes, or settlement reminders..." className="erp-input" />
          </div>

          <div className="flex justify-end gap-2 pt-2 border-t border-slate-200">
            <button type="button" onClick={() => setEndOpen(false)} className="erp-btn-secondary">Cancel</button>
            <button type="submit" data-testid="confirm-end-culture-btn" disabled={saving || !fs.closureReady} className="erp-btn-primary bg-emerald-700 hover:bg-emerald-800 border-emerald-700 disabled:opacity-50">
              {saving ? 'Closing...' : 'Confirm End Culture'}
            </button>
          </div>
        </form>
      </ErpModal>

      {/* Edit Metadata Modal */}
      <ErpModal open={editOpen} onClose={() => setEditOpen(false)} title={`Edit Culture Metadata — ${culture.cultureId}`} size="md">
        <form onSubmit={handleSaveDates} className="space-y-3 text-xs">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="font-bold text-slate-700">Expected Harvest Date</label>
              <input type="date" value={editForm.expectedHarvestDate} onChange={(e) => setEditForm({ ...editForm, expectedHarvestDate: e.target.value })} className="erp-input mt-1" />
            </div>
            <div>
              <label className="font-bold text-slate-700">Area (Acres)</label>
              <input type="number" step="0.1" min="0" value={editForm.areaAcres} onChange={(e) => setEditForm({ ...editForm, areaAcres: e.target.value })} className="erp-input mt-1" />
            </div>
            <div className="col-span-2">
              <label className="font-bold text-slate-700">Location / Pond Label (Optional)</label>
              <input value={editForm.pondLabel} onChange={(e) => setEditForm({ ...editForm, pondLabel: e.target.value })} className="erp-input mt-1" />
            </div>
            <div className="col-span-2">
              <label className="font-bold text-slate-700">Notes</label>
              <input value={editForm.notes} onChange={(e) => setEditForm({ ...editForm, notes: e.target.value })} className="erp-input mt-1" />
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setEditOpen(false)} className="erp-btn-secondary">Cancel</button>
            <button type="submit" disabled={saving} className="erp-btn-primary">Save Changes</button>
          </div>
        </form>
      </ErpModal>

      {/* Printable Culture Summary Report Modal */}
      <ErpModal open={printOpen} onClose={() => setPrintOpen(false)} title={`Culture Report — ${culture.cultureId}`} size="xl" printable>
        <ErpPrintLetterhead
          documentTitle="CULTURE CYCLE SUMMARY & STATEMENT"
          documentNumber={culture.cultureId}
          generatedAt={new Date().toISOString()}
        >
          <div className="space-y-4 text-xs">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 p-3 bg-slate-50 border border-slate-200 rounded">
              <div><span className="text-slate-500 block">Farmer:</span><strong>{farmer?.name} ({farmer?.farmerCode})</strong></div>
              <div><span className="text-slate-500 block">Crop / Status:</span><strong>{culture.cropType} · {String(culture.status).toUpperCase()}</strong></div>
              <div><span className="text-slate-500 block">Period:</span><strong>{formatDateDMY(culture.startDate)} → {(culture.actualCompletionDate || culture.endDate) ? formatDateDMY(culture.actualCompletionDate || culture.endDate) : 'Active'}</strong></div>
              <div><span className="text-slate-500 block">Credit Outstanding:</span><strong className="text-rose-700">{formatINRFromPair(fs.outstandingCreditPaise)}</strong></div>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div className="p-2 border rounded"><span className="text-slate-500 block">Credit Purchases:</span><strong>{formatINRFromPair(fs.creditPurchasesPaise)}</strong></div>
              <div className="p-2 border rounded"><span className="text-slate-500 block">Cash Purchases:</span><strong>{formatINRFromPair(fs.cashPurchasesPaise)}</strong></div>
              <div className="p-2 border rounded"><span className="text-slate-500 block">Confirmed Repayments:</span><strong>{formatINRFromPair(fs.confirmedRepaymentsPaise)}</strong></div>
              <div className="p-2 border rounded"><span className="text-slate-500 block">Total Harvest Value:</span><strong>{formatINRFromPair(fs.totalHarvestValuePaise)}</strong></div>
            </div>
            {invoices.length > 0 && (
              <div>
                <p className="font-bold uppercase text-slate-600 mb-1">Invoices ({invoices.length})</p>
                <table className="erp-table">
                  <thead><tr><th>Date</th><th>Invoice #</th><th>Type</th><th className="text-right">Total</th><th className="text-right">Credit Balance</th></tr></thead>
                  <tbody>
                    {invoices.map((inv: any) => (
                      <tr key={inv._id}>
                        <td>{formatDateDMY(inv.dateKey || inv.createdAt)}</td>
                        <td className="font-mono">{inv.invoiceNumber}</td>
                        <td>{inv.billingTypeLabel}</td>
                        <td className="text-right font-bold">{formatINRFromPair(inv.totalAmountPaise)}</td>
                        <td className="text-right">{formatINRFromPair(inv.creditAmountPaise)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </ErpPrintLetterhead>
      </ErpModal>
    </div>
  );
};
