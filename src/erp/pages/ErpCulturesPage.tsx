import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  Calendar,
  CheckCircle2,
  ExternalLink,
  Eye,
  Plus,
  RefreshCw,
  Search,
  ShieldAlert,
  Sprout,
} from 'lucide-react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { shopErpApi } from '../services/shopErpApi';
import { hasErpPermission, isFinancialRole } from '../rbac/erpPermissions';
import { formatDateDMY, formatErpError, formatINRFromPair, generateIdempotencyKey, getIstDateKey } from '../utils/formatters';
import {
  ErpEmptyState,
  ErpErrorBanner,
  ErpKpiCard,
  ErpLoadingState,
  ErpModal,
  ErpPageHeader,
  ErpPaginationBar,
  ErpStatusBadge,
  ErpSuccessBanner,
} from '../components/ErpUi';

type CultureTab = 'active' | 'completed' | 'all';

export const ErpCulturesPage: React.FC = () => {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const isFinancial = isFinancialRole(user?.role, user?.backendRole);
  const canManage = hasErpPermission(user?.role, 'cultures:manage', user?.backendRole);
  const canComplete =
    Boolean(user?.role && ['owner', 'super_admin', 'shop_admin', 'finance_admin', 'operations_admin', 'sales_admin'].includes(user.role)) ||
    isFinancial;

  const [tab, setTab] = useState<CultureTab>('active');
  const [farmerFilter, setFarmerFilter] = useState(() => searchParams.get('farmerId') || '');
  const [statusFilter, setStatusFilter] = useState('');
  const [q, setQ] = useState('');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(1);

  const [cultures, setCultures] = useState<any[]>([]);
  const [farmers, setFarmers] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const [createOpen, setCreateOpen] = useState(false);
  const [cKey, setCKey] = useState('');
  const [cForm, setCForm] = useState({
    farmerId: '',
    cropType: 'Vannamei',
    pondId: '',
    pondLabel: '',
    areaAcres: '',
    startDate: '',
    expectedHarvestDate: '',
    notes: '',
  });

  // Pre-closure Readiness & End Culture Modal
  const [endTarget, setEndTarget] = useState<any>(null);
  const [endReadiness, setEndReadiness] = useState<any>(null);
  const [endLoading, setEndLoading] = useState(false);
  const [endDate, setEndDate] = useState(getIstDateKey());
  const [completionNotes, setCompletionNotes] = useState('');

  const [cancelTarget, setCancelTarget] = useState<any>(null);
  const [cancelReason, setCancelReason] = useState('');
  const [editTarget, setEditTarget] = useState<any>(null);
  const [editForm, setEditForm] = useState({
    expectedHarvestDate: '',
    pondLabel: '',
    areaAcres: '',
    notes: '',
  });

  const effectiveStatus = tab === 'active' ? 'active' : tab === 'completed' ? 'completed' : statusFilter || 'all';

  const loadAll = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [cRes, fRes] = await Promise.all([
        shopErpApi.listCultures({
          farmerId: farmerFilter || undefined,
          status: effectiveStatus,
          q: q.trim() || undefined,
          from: fromDate || undefined,
          to: toDate || undefined,
          paginate: true,
          page,
          limit: 25,
        }),
        shopErpApi.listShopFarmers({ isActive: 'true', limit: 500 }),
      ]);
      const items = Array.isArray(cRes) ? cRes : cRes?.items || [];
      setCultures(items);
      setTotal(cRes?.total ?? items.length);
      setTotalPages(cRes?.totalPages ?? 1);
      setFarmers(Array.isArray(fRes) ? fRes : fRes?.items || []);
    } catch (err) {
      setError(formatErpError(err));
    } finally {
      setLoading(false);
    }
  }, [farmerFilter, effectiveStatus, q, fromDate, toDate, page]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving) return;
    setSaving(true);
    setError(null);
    try {
      const created = await shopErpApi.createCulture(
        {
          farmerId: cForm.farmerId,
          cropType: cForm.cropType,
          pondId: cForm.pondId.trim() || undefined,
          pondLabel: cForm.pondLabel.trim() || undefined,
          areaAcres: cForm.areaAcres ? Number(cForm.areaAcres) : undefined,
          startDate: cForm.startDate || undefined,
          expectedHarvestDate: cForm.expectedHarvestDate || undefined,
          notes: cForm.notes || undefined,
          allowMultiple: true,
        },
        cKey
      );
      setCreateOpen(false);
      setSuccess(`Culture cycle ${created.cultureId} started cleanly (pond selection optional).`);
      setCForm({ farmerId: '', cropType: 'Vannamei', pondId: '', pondLabel: '', areaAcres: '', startDate: '', expectedHarvestDate: '', notes: '' });
      await loadAll();
    } catch (err) {
      setError(formatErpError(err));
    } finally {
      setSaving(false);
    }
  };

  const openEndCultureModal = async (c: any) => {
    setEndTarget(c);
    setEndReadiness(null);
    setEndLoading(true);
    setEndDate(getIstDateKey());
    setCompletionNotes('');
    try {
      const det = await shopErpApi.getCultureDetails(c._id);
      setEndReadiness(det);
    } catch (err) {
      setError(formatErpError(err));
      setEndTarget(null);
    } finally {
      setEndLoading(false);
    }
  };

  const handleComplete = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!endTarget || saving) return;
    setSaving(true);
    setError(null);
    try {
      await shopErpApi.completeCulture(endTarget._id, {
        actualCompletionDate: endDate || getIstDateKey(),
        completionNotes: completionNotes.trim() || undefined,
      });
      setSuccess(`Culture cycle ${endTarget.cultureId} completed cleanly. Unpaid credit balances remain intact.`);
      setEndTarget(null);
      await loadAll();
    } catch (err) {
      setError(formatErpError(err));
    } finally {
      setSaving(false);
    }
  };

  const handleCancel = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!cancelTarget || !cancelReason.trim() || saving) return;
    setSaving(true);
    try {
      await shopErpApi.cancelCulture(cancelTarget._id, cancelReason.trim());
      setSuccess(`Culture cycle ${cancelTarget.cultureId} cancelled.`);
      setCancelTarget(null);
      setCancelReason('');
      await loadAll();
    } catch (err) {
      setError(formatErpError(err));
    } finally {
      setSaving(false);
    }
  };

  const handleEditCulture = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editTarget || saving) return;
    setSaving(true);
    setError(null);
    try {
      await shopErpApi.updateCulture(editTarget._id, {
        expectedHarvestDate: editForm.expectedHarvestDate || null,
        pondLabel: editForm.pondLabel.trim() || undefined,
        areaAcres: editForm.areaAcres ? Number(editForm.areaAcres) : undefined,
        notes: editForm.notes.trim() || undefined,
      });
      setSuccess(`Culture cycle ${editTarget.cultureId} updated.`);
      setEditTarget(null);
      await loadAll();
    } catch (err) {
      setError(formatErpError(err));
    } finally {
      setSaving(false);
    }
  };

  const pageCreditPurchasesPaise = cultures.reduce((s, c) => s + Number(c.metrics?.creditPurchasesPaise ?? c.totalPurchasedPaise ?? 0), 0);
  const pageHarvestValuePaise = cultures.reduce((s, c) => s + Number(c.metrics?.totalHarvestValuePaise ?? 0), 0);
  const pageOutstandingPaise = cultures.reduce((s, c) => s + Number(c.metrics?.outstandingCreditPaise ?? 0), 0);
  const endSummary = endReadiness?.financialSummary || {};

  return (
    <div className="space-y-5">
      <ErpPageHeader
        title="Farmer Culture Cycle Management"
        subtitle="Full-width farmer-centric & culture-centric management • Click any cycle for Purchases, Harvests, Repayments & Credit Ledger"
        badge="CULT-*"
        breadcrumbs={[{ label: 'KAKATIYA AQUA NEEDS' }, { label: 'Culture Cycles' }]}
        actions={
          canManage && (
            <button
              type="button"
              data-testid="start-culture-btn"
              onClick={() => {
                setCKey(generateIdempotencyKey('cult'));
                setCForm((p) => ({ ...p, farmerId: farmerFilter || farmers[0]?._id || '' }));
                setCreateOpen(true);
              }}
              className="erp-btn-primary text-xs"
            >
              <Plus size={15} /> Start Culture Cycle
            </button>
          )
        }
      />

      {error && <ErpErrorBanner message={error} onRetry={loadAll} onDismiss={() => setError(null)} />}
      {success && <ErpSuccessBanner message={success} onDismiss={() => setSuccess(null)} />}

      <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
        <ErpKpiCard label="Total Matching Cycles" value={total} sublabel={`${tab === 'active' ? 'Active' : tab === 'completed' ? 'Completed' : 'All'} tab`} icon={<Sprout size={18} />} tone="royal" />
        <ErpKpiCard label="Credit Purchases (Page)" value={formatINRFromPair(pageCreditPurchasesPaise)} sublabel="Linked cycle credit inputs" tone="slate" />
        <ErpKpiCard label="Total Harvest Value (Page)" value={formatINRFromPair(pageHarvestValuePaise)} sublabel="Confirmed + unposted drafts" tone="emerald" />
        <ErpKpiCard label="Culture Outstanding (Page)" value={formatINRFromPair(pageOutstandingPaise)} sublabel="Preserved on completion" tone="amber" />
      </div>

      {/* Tabs + Full-width Filters */}
      <div className="erp-card p-3 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <button
              type="button"
              data-testid="cultures-tab-active"
              onClick={() => { setPage(1); setTab('active'); }}
              className={tab === 'active' ? 'erp-btn-primary py-1.5 text-xs' : 'erp-btn-secondary py-1.5 text-xs'}
            >
              Active Cultures
            </button>
            <button
              type="button"
              data-testid="cultures-tab-completed"
              onClick={() => { setPage(1); setTab('completed'); }}
              className={tab === 'completed' ? 'erp-btn-primary py-1.5 text-xs' : 'erp-btn-secondary py-1.5 text-xs'}
            >
              Completed Cultures
            </button>
            <button
              type="button"
              data-testid="cultures-tab-all"
              onClick={() => { setPage(1); setTab('all'); }}
              className={tab === 'all' ? 'erp-btn-primary py-1.5 text-xs' : 'erp-btn-secondary py-1.5 text-xs'}
            >
              All Cultures
            </button>
          </div>
          <button type="button" onClick={loadAll} className="erp-btn-secondary text-xs py-1.5">
            <RefreshCw size={13} /> Refresh
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5 items-center">
          <div className="relative">
            <Search size={14} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              value={q}
              onChange={(e) => { setPage(1); setQ(e.target.value); }}
              placeholder="Search farmer, code, CULT ID..."
              data-testid="culture-search-input"
              className="erp-input pl-8 text-xs"
            />
          </div>
          <select
            value={farmerFilter}
            onChange={(e) => { setPage(1); setFarmerFilter(e.target.value); }}
            aria-label="Filter by farmer"
            className="erp-input text-xs"
          >
            <option value="">All Shop Farmers</option>
            {farmers.map((f) => <option key={f._id} value={f._id}>{f.name} ({f.farmerCode || f.phoneNumber})</option>)}
          </select>
          <input
            type="date"
            value={fromDate}
            onChange={(e) => { setPage(1); setFromDate(e.target.value); }}
            title="Start Date From"
            className="erp-input text-xs"
          />
          <input
            type="date"
            value={toDate}
            onChange={(e) => { setPage(1); setToDate(e.target.value); }}
            title="Start Date To"
            className="erp-input text-xs"
          />
          <div className="flex items-center gap-2">
            {tab === 'all' && (
              <select
                value={statusFilter}
                onChange={(e) => { setPage(1); setStatusFilter(e.target.value); }}
                aria-label="Filter by status"
                className="erp-input text-xs"
              >
                <option value="">All Statuses</option>
                <option value="active">Active</option>
                <option value="completed">Completed</option>
                <option value="cancelled">Cancelled</option>
              </select>
            )}
            {(farmerFilter || statusFilter || q || fromDate || toDate) && (
              <button
                type="button"
                onClick={() => {
                  setFarmerFilter('');
                  setStatusFilter('');
                  setQ('');
                  setFromDate('');
                  setToDate('');
                  setPage(1);
                }}
                className="erp-btn-secondary text-xs py-1.5 shrink-0"
              >
                Reset
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Responsive Full-Width Table */}
      {loading ? (
        <ErpLoadingState />
      ) : (
        <div className="erp-card overflow-hidden">
          {cultures.length === 0 ? (
            <ErpEmptyState title="No Culture Cycles Found" description="Adjust filters or start a new culture cycle for a Shop Farmer." />
          ) : (
            <>
              <div className="overflow-x-auto">
                <table className="w-full text-left erp-table [&>thead>tr>th]:px-2 [&>tbody>tr>td]:px-2">
                  <thead>
                    <tr>
                      <th>Culture ID</th>
                      <th>Farmer</th>
                      <th>Crop &amp; Loc.</th>
                      <th>Start Date</th>
                      <th className="text-right">Days</th>
                      <th className="text-right">Credit Pur.</th>
                      <th className="text-right">Repaid</th>
                      <th className="text-right">Harv.</th>
                      <th className="text-right">Harv. Value</th>
                      <th className="text-right">Outstanding</th>
                      <th>Status</th>
                      <th className="text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {cultures.map((c) => {
                      const m = c.metrics || {};
                      const f = c.farmerId && typeof c.farmerId === 'object' ? c.farmerId : null;
                      return (
                        <tr key={c._id} className="hover:bg-blue-50/30">
                          <td>
                            <Link
                              to={`/erp/cultures/${c._id}`}
                              data-testid={`culture-link-${c.cultureId}`}
                              className="font-mono text-xs font-bold text-blue-700 hover:underline inline-flex items-center gap-1"
                            >
                              {c.cultureId} <ExternalLink size={11} />
                            </Link>
                          </td>
                          <td className="text-xs">
                            {f ? (
                              <Link to={`/erp/farmers/${f._id}`} className="font-semibold text-slate-900 hover:text-blue-700 hover:underline block">
                                {f.name}
                              </Link>
                            ) : (
                              <span className="font-semibold">Farmer</span>
                            )}
                            {f?.farmerCode && <span className="text-[11px] font-mono text-slate-500">{f.farmerCode}</span>}
                          </td>
                          <td className="text-xs">
                            <p className="font-semibold text-slate-800">{c.cropType}</p>
                            <p className="text-[11px] text-slate-500">{c.pondLabel || c.pondId || 'Farmer-level'}</p>
                          </td>
                          <td className="text-xs whitespace-nowrap">
                            <div>{formatDateDMY(c.startDate)}</div>
                            {(c.actualCompletionDate || c.endDate) && (
                              <div className="text-[10px] text-emerald-700">End: {formatDateDMY(c.actualCompletionDate || c.endDate)}</div>
                            )}
                          </td>
                          <td className="text-xs text-right font-mono">{c.elapsedDays ?? m.elapsedDays ?? 0}d</td>
                          <td className="text-xs text-right font-semibold">
                            <div>{formatINRFromPair(m.creditPurchasesPaise ?? c.totalPurchasedPaise)}</div>
                            {(m.cashPurchasesPaise || 0) > 0 && (
                              <div className="text-[10px] text-slate-500">+{formatINRFromPair(m.cashPurchasesPaise)} Cash</div>
                            )}
                          </td>
                          <td className="text-xs text-right font-semibold text-emerald-700">
                            {formatINRFromPair(m.confirmedRepaymentsPaise ?? c.totalPaidPaise)}
                          </td>
                          <td className="text-xs text-right font-mono">
                            <div>{m.harvestCount ?? 0}</div>
                            {(m.harvestCount ?? 0) > 0 && (
                              <div className="text-[10px] text-slate-500">{m.parcelHarvestCount ?? 0}P / {m.finalHarvestCount ?? 0}F</div>
                            )}
                          </td>
                          <td className="text-xs text-right font-semibold text-blue-900">
                            <div>{formatINRFromPair(m.totalHarvestValuePaise)}</div>
                            {(m.draftHarvestValuePaise || 0) > 0 && (
                              <div className="text-[10px] text-amber-700">Draft: {formatINRFromPair(m.draftHarvestValuePaise)}</div>
                            )}
                          </td>
                          <td className="text-xs text-right font-bold text-rose-700">
                            {formatINRFromPair(m.outstandingCreditPaise)}
                          </td>
                          <td><ErpStatusBadge status={c.status} /></td>
                          <td className="text-right whitespace-nowrap">
                            <div className="inline-flex items-center gap-1.5 justify-end">
                              <Link
                                to={`/erp/cultures/${c._id}`}
                                data-testid={`view-culture-${c.cultureId}`}
                                className="erp-btn-secondary py-1 px-2 text-xs text-blue-800"
                              >
                                <Eye size={12} /> Details
                              </Link>
                              {canManage && c.status === 'active' && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setEditTarget(c);
                                    setEditForm({
                                      expectedHarvestDate: c.expectedHarvestDate ? String(c.expectedHarvestDate).slice(0, 10) : '',
                                      pondLabel: c.pondLabel || '',
                                      areaAcres: c.areaAcres ? String(c.areaAcres) : '',
                                      notes: c.notes || '',
                                    });
                                  }}
                                  className="text-xs text-slate-600 hover:underline px-1 cursor-pointer"
                                  title="Edit Culture Dates"
                                >
                                  <Calendar size={12} />
                                </button>
                              )}
                              {canComplete && c.status === 'active' && (
                                <>
                                  <button
                                    type="button"
                                    data-testid={`end-culture-${c.cultureId}`}
                                    onClick={() => void openEndCultureModal(c)}
                                    className="erp-btn-secondary py-1 px-2 text-xs text-emerald-800 border-emerald-300"
                                  >
                                    <CheckCircle2 size={12} /> End Culture
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setCancelTarget(c)}
                                    className="text-xs text-rose-700 font-semibold hover:underline px-1 cursor-pointer"
                                  >
                                    Cancel
                                  </button>
                                </>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
              <ErpPaginationBar page={page} totalPages={totalPages} total={total} limit={25} onPageChange={setPage} />
            </>
          )}
        </div>
      )}

      {/* Start Culture Modal */}
      <ErpModal open={createOpen} onClose={() => setCreateOpen(false)} title="Start Farmer Culture Cycle" subtitle="Multiple active cycles allowed per farmer; pond tracking is optional.">
        <form onSubmit={handleCreate} className="space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="text-xs font-bold text-slate-700">Shop Farmer *</label>
              <select required value={cForm.farmerId} onChange={(e) => setCForm({ ...cForm, farmerId: e.target.value })} className="erp-input mt-1">
                <option value="">-- Select Farmer --</option>
                {farmers.map((f) => <option key={f._id} value={f._id}>{f.name} ({f.farmerCode || f.phoneNumber})</option>)}
              </select>
            </div>
            <div>
              <label className="text-xs font-bold text-slate-700">Species / Crop Type</label>
              <input value={cForm.cropType} onChange={(e) => setCForm({ ...cForm, cropType: e.target.value })} className="erp-input mt-1" />
            </div>
            <div>
              <label className="text-xs font-bold text-slate-700">Pond Label (Optional)</label>
              <input value={cForm.pondLabel} onChange={(e) => setCForm({ ...cForm, pondLabel: e.target.value })} placeholder="Leave blank if tracking farmer-wide" className="erp-input mt-1" />
            </div>
            <div>
              <label className="text-xs font-bold text-slate-700">Area (Acres, Optional)</label>
              <input type="number" step="0.1" min="0" value={cForm.areaAcres} onChange={(e) => setCForm({ ...cForm, areaAcres: e.target.value })} className="erp-input mt-1" />
            </div>
            <div>
              <label className="text-xs font-bold text-slate-700">Start Date</label>
              <input type="date" value={cForm.startDate} onChange={(e) => setCForm({ ...cForm, startDate: e.target.value })} className="erp-input mt-1" />
            </div>
            <div>
              <label className="text-xs font-bold text-slate-700">Expected Harvest Date</label>
              <input type="date" value={cForm.expectedHarvestDate} onChange={(e) => setCForm({ ...cForm, expectedHarvestDate: e.target.value })} className="erp-input mt-1" />
            </div>
          </div>
          <div>
            <label className="text-xs font-bold text-slate-700">Notes</label>
            <input value={cForm.notes} onChange={(e) => setCForm({ ...cForm, notes: e.target.value })} className="erp-input mt-1" />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setCreateOpen(false)} className="erp-btn-secondary">Cancel</button>
            <button type="submit" disabled={saving} className="erp-btn-primary">Start Cycle</button>
          </div>
        </form>
      </ErpModal>

      {/* End Culture / Pre-Closure Review Modal */}
      <ErpModal
        open={Boolean(endTarget)}
        onClose={() => setEndTarget(null)}
        title={`End Culture — ${endTarget?.cultureId || ''}`}
        subtitle="Review financial & harvest readiness before closing. Unpaid farmer credit is NEVER cleared."
        size="lg"
      >
        {endLoading ? (
          <ErpLoadingState />
        ) : endReadiness && (
          <form onSubmit={handleComplete} className="space-y-4 text-xs">
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 bg-slate-50 p-3.5 rounded-lg border border-slate-200">
              <div><span className="text-slate-500 block">Total Purchases</span><strong>{formatINRFromPair(endSummary.totalPurchasesPaise)}</strong><span className="block text-[10px] text-slate-500">Credit {formatINRFromPair(endSummary.creditPurchasesPaise)} · Cash {formatINRFromPair(endSummary.cashPurchasesPaise)}</span></div>
              <div><span className="text-slate-500 block">Confirmed Repayments</span><strong className="text-emerald-800">{formatINRFromPair(endSummary.confirmedRepaymentsPaise)}</strong></div>
              <div><span className="text-slate-500 block">Total Returns</span><strong>{formatINRFromPair(endSummary.totalReturnsCreditPaise)}</strong></div>
              <div><span className="text-slate-500 block">Parcel / Final Harvests</span><strong>{endSummary.parcelHarvestCount ?? 0} Parcel · {endSummary.finalHarvestCount ?? 0} Final</strong></div>
              <div><span className="text-slate-500 block">Pending Reviews / Drafts</span><strong>{endSummary.pendingHarvestReviewsCount ?? 0} · ({endSummary.incompleteOperationalDraftsCount ?? 0} incomplete)</strong></div>
              <div><span className="text-slate-500 block">Pending Buyer Payments</span><strong>{isFinancial && !endSummary.pendingBuyerPaymentsRestricted ? formatINRFromPair(endSummary.pendingBuyerPaymentsPaise) : `${endSummary.pendingBuyerPaymentsCount ?? 0} pending (restricted)`}</strong></div>
              <div className="col-span-2 sm:col-span-3 pt-2 border-t border-slate-200 flex justify-between items-center text-rose-900 font-bold">
                <span>Outstanding Farmer Credit (Retained After Closure):</span>
                <span>{formatINRFromPair(endSummary.farmerOutstandingCreditPaise)}</span>
              </div>
            </div>

            {!endSummary.closureReady && Array.isArray(endSummary.closureBlockers) && (
              <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-rose-900 space-y-1">
                <div className="font-bold flex items-center gap-1.5"><AlertTriangle size={15} /> Resolve Incomplete Operational Harvests First</div>
                {endSummary.closureBlockers.map((msg: string, i: number) => <p key={i}>• {msg}</p>)}
              </div>
            )}

            <div className="p-2.5 rounded bg-blue-50 border border-blue-200 text-blue-900 flex items-start gap-2">
              <ShieldAlert size={15} className="shrink-0 mt-0.5 text-blue-700" />
              <span>Completing prevents new credit bills and new harvest entries on this culture, while allowing existing harvest reviews, corrections, payments, and credit recovery.</span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="font-bold text-slate-700 block mb-1">Actual Culture End Date *</label>
                <input type="date" required value={endDate} onChange={(e) => setEndDate(e.target.value)} className="erp-input" />
              </div>
              <div>
                <label className="font-bold text-slate-700 block mb-1">Authorized User</label>
                <input readOnly value={user?.name || user?.email || 'Authorized Admin'} className="erp-input bg-slate-100 text-slate-600" />
              </div>
            </div>
            <div>
              <label className="font-bold text-slate-700 block mb-1">Completion Notes</label>
              <textarea rows={2} value={completionNotes} onChange={(e) => setCompletionNotes(e.target.value)} placeholder="Outcome summary or closure notes..." className="erp-input" />
            </div>

            <div className="flex justify-end gap-2 pt-2 border-t border-slate-200">
              <button type="button" onClick={() => setEndTarget(null)} className="erp-btn-secondary">Cancel</button>
              <button type="submit" data-testid="confirm-end-culture-btn" disabled={saving || !endSummary.closureReady} className="erp-btn-primary bg-emerald-700 hover:bg-emerald-800 border-emerald-700 disabled:opacity-50">
                {saving ? 'Closing...' : 'Confirm End Culture'}
              </button>
            </div>
          </form>
        )}
      </ErpModal>

      <ErpModal open={Boolean(cancelTarget)} onClose={() => setCancelTarget(null)} title={`Cancel Culture ${cancelTarget?.cultureId || ''}`} size="md">
        <form onSubmit={handleCancel} className="space-y-3">
          <div>
            <label className="text-xs font-bold text-slate-700">Mandatory Cancellation Reason *</label>
            <input required value={cancelReason} onChange={(e) => setCancelReason(e.target.value)} className="erp-input mt-1" />
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setCancelTarget(null)} className="erp-btn-secondary">Close</button>
            <button type="submit" disabled={saving || !cancelReason.trim()} className="inline-flex items-center px-4 py-2 rounded-lg text-sm font-semibold bg-rose-700 text-white hover:bg-rose-800 cursor-pointer">
              Confirm Cancel
            </button>
          </div>
        </form>
      </ErpModal>

      {/* Edit Culture Dates Modal */}
      <ErpModal open={Boolean(editTarget)} onClose={() => setEditTarget(null)} title={`Edit Culture Metadata — ${editTarget?.cultureId || ''}`} size="md">
        <form onSubmit={handleEditCulture} className="space-y-3">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-xs font-bold text-slate-700">Expected Harvest Date</label>
              <input type="date" value={editForm.expectedHarvestDate} onChange={(e) => setEditForm({ ...editForm, expectedHarvestDate: e.target.value })} className="erp-input mt-1" />
            </div>
            <div>
              <label className="text-xs font-bold text-slate-700">Area (Acres, Optional)</label>
              <input type="number" step="0.1" min="0" value={editForm.areaAcres} onChange={(e) => setEditForm({ ...editForm, areaAcres: e.target.value })} className="erp-input mt-1" />
            </div>
          </div>
          <div>
            <label className="text-xs font-bold text-slate-700">Location / Pond Label (Optional)</label>
            <input value={editForm.pondLabel} onChange={(e) => setEditForm({ ...editForm, pondLabel: e.target.value })} placeholder="Leave blank if farmer-wide" className="erp-input mt-1" />
          </div>
          <div>
            <label className="text-xs font-bold text-slate-700">Notes</label>
            <input value={editForm.notes} onChange={(e) => setEditForm({ ...editForm, notes: e.target.value })} className="erp-input mt-1" />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setEditTarget(null)} className="erp-btn-secondary">Cancel</button>
            <button type="submit" disabled={saving} className="erp-btn-primary">{saving ? 'Saving...' : 'Save Changes'}</button>
          </div>
        </form>
      </ErpModal>
    </div>
  );
};
