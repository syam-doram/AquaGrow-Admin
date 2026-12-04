import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { CheckCircle2, FileText, Plus, Printer, RefreshCw, ShieldAlert, Wheat } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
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
import { hasErpPermission } from '../rbac/erpPermissions';
import { shopErpApi } from '../services/shopErpApi';
import {
  computeHarvestSettlementPreview,
  formatDateDMY,
  formatErpError,
  formatIndianNumber,
  formatINRFromPair,
  formatINR,
  generateIdempotencyKey,
  getIstDateKey,
  resolveAmountRupees,
} from '../utils/formatters';

export const ErpHarvestSettlementPage: React.FC = () => {
  const { user } = useAuth();
  const canReview = hasErpPermission(user?.role, 'harvests:review', user?.backendRole);

  const [tab, setTab] = useState<'settlements' | 'drafts'>('settlements');
  const [settlements, setSettlements] = useState<any[]>([]);
  const [drafts, setDrafts] = useState<any[]>([]);
  const [farmers, setFarmers] = useState<any[]>([]);
  const [cultures, setCultures] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [statusFilter, setStatusFilter] = useState('');

  // Create settlement modal
  const [createOpen, setCreateOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [idempotencyKey, setIdempotencyKey] = useState(() => generateIdempotencyKey('harv'));
  const [farmerId, setFarmerId] = useState('');
  const [cultureId, setCultureId] = useState('');
  const [harvestDraftId, setHarvestDraftId] = useState('');
  const [settlementType, setSettlementType] = useState<'partial' | 'final'>('partial');
  const [closeCulture, setCloseCulture] = useState(false);
  const [shopAuthorized, setShopAuthorized] = useState(true);
  const [harvestDate, setHarvestDate] = useState(getIstDateKey());
  const [species, setSpecies] = useState('Vannamei');
  const [countPerKg, setCountPerKg] = useState('');
  const [weightKg, setWeightKg] = useState('');
  const [ratePerKg, setRatePerKg] = useState('');
  const [commissionPercent, setCommissionPercent] = useState('0');
  const [expenses, setExpenses] = useState<Array<{ description: string; category: string; amount: string }>>([]);
  const [creditDeducted, setCreditDeducted] = useState('');
  const [payoutMethod, setPayoutMethod] = useState<'Bank' | 'Cash' | 'UPI' | 'Credit Adjustment'>('Bank');
  const [payoutReference, setPayoutReference] = useState('');
  const [buyerName, setBuyerName] = useState('');
  const [buyerPhone, setBuyerPhone] = useState('');
  const [settleImmediately, setSettleImmediately] = useState(true);
  const [notes, setNotes] = useState('');

  // Live farmer/culture context inside modal
  const [selectedFarmerData, setSelectedFarmerData] = useState<any>(null);
  const [selectedCultureSummary, setSelectedCultureSummary] = useState<any>(null);

  // Approve draft modal
  const [approveModal, setApproveModal] = useState<any>(null);
  const [approvePayoutMethod, setApprovePayoutMethod] = useState<'Bank' | 'Cash' | 'UPI' | 'Credit Adjustment'>('Bank');
  const [approvePayoutRef, setApprovePayoutRef] = useState('');
  const [approveCloseCulture, setApproveCloseCulture] = useState(false);

  // Print Statement modal
  const [statementDoc, setStatementDoc] = useState<any>(null);

  const loadAll = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [sRes, dRes, fRes, cRes] = await Promise.all([
        shopErpApi.listHarvestSettlements(statusFilter ? { status: statusFilter } : undefined),
        shopErpApi.listHarvestDrafts(),
        shopErpApi.listShopFarmers({ limit: 200, paginate: true }),
        shopErpApi.listCultures({ limit: 200, paginate: true }),
      ]);
      setSettlements(Array.isArray(sRes) ? sRes : (sRes as any)?.items || []);
      setDrafts(Array.isArray(dRes) ? dRes : (dRes as any)?.items || []);
      setFarmers(Array.isArray(fRes) ? fRes : fRes?.items || []);
      setCultures(Array.isArray(cRes) ? cRes : cRes?.items || []);
    } catch (e) {
      setError(formatErpError(e));
    } finally {
      setLoading(false);
    }
  }, [statusFilter]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  useEffect(() => {
    if (!farmerId) {
      setSelectedFarmerData(null);
      return;
    }
    shopErpApi
      .getShopFarmer(farmerId)
      .then((res) => setSelectedFarmerData(res))
      .catch(() => setSelectedFarmerData(farmers.find((f) => f._id === farmerId) || null));
  }, [farmerId, farmers]);

  useEffect(() => {
    if (!cultureId) {
      setSelectedCultureSummary(null);
      return;
    }
    shopErpApi
      .getCultureSummary(cultureId)
      .then((res) => setSelectedCultureSummary(res))
      .catch(() => setSelectedCultureSummary(null));
  }, [cultureId]);

  const farmerCultures = useMemo(
    () => cultures.filter((c) => String(c.farmerId?._id || c.farmerId) === farmerId),
    [cultures, farmerId]
  );

  const currentCreditRupees = useMemo(() => {
    if (!selectedFarmerData) return 0;
    return resolveAmountRupees(selectedFarmerData.totalCreditPaise, selectedFarmerData.totalCredit);
  }, [selectedFarmerData]);

  const previewCalc = useMemo(
    () =>
      computeHarvestSettlementPreview({
        weightKg,
        ratePerKg,
        shopAuthorized,
        commissionPercent,
        expenses,
        currentCreditRupees,
        creditDeducted,
      }),
    [weightKg, ratePerKg, shopAuthorized, commissionPercent, expenses, currentCreditRupees, creditDeducted]
  );

  const totalsSummary = useMemo(() => {
    return settlements.reduce(
      (acc, s) => {
        acc.gross += resolveAmountRupees(s.grossValuePaise, s.grossValue);
        acc.recovered += resolveAmountRupees(s.creditDeductedPaise, s.creditDeducted);
        acc.payable += resolveAmountRupees(s.netPayableToFarmerPaise, s.netPayableToFarmer);
        return acc;
      },
      { gross: 0, recovered: 0, payable: 0 }
    );
  }, [settlements]);

  const openFromDraft = (draft: any) => {
    setIdempotencyKey(generateIdempotencyKey('harv'));
    setFarmerId(String(draft.farmerId || ''));
    setCultureId(String(draft.cultureId || ''));
    setHarvestDraftId(draft._id);
    setWeightKg(String(draft.weightKg || ''));
    setHarvestDate(draft.date ? getIstDateKey(new Date(draft.date)) : getIstDateKey());
    setNotes(draft.notes || '');
    setShopAuthorized(true);
    setExpenses([]);
    setCreditDeducted('');
    setCreateOpen(true);
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!farmerId || Number(weightKg) <= 0) return;
    setSaving(true);
    setError(null);
    setSuccess(null);
    try {
      const created = await shopErpApi.createHarvestSettlement(
        {
          farmerId,
          cultureId: cultureId || undefined,
          harvestDraftId: harvestDraftId || undefined,
          settlementType,
          closeCulture: settlementType === 'final' ? closeCulture : false,
          shopAuthorizedToHandleProceeds: shopAuthorized,
          harvestDate,
          species: species.trim() || undefined,
          countPerKg: countPerKg ? Number(countPerKg) : undefined,
          weightKg: Number(weightKg),
          ratePerKg: Number(ratePerKg) || 0,
          commissionPercent: shopAuthorized ? Number(commissionPercent) || 0 : 0,
          authorizedExpenses: shopAuthorized
            ? expenses
                .filter((x) => x.description.trim() && Number(x.amount) > 0)
                .map((x) => ({ description: x.description.trim(), category: x.category || 'handling', amount: Number(x.amount) }))
            : [],
          creditDeducted: shopAuthorized ? Number(creditDeducted) || 0 : 0,
          payoutMethod: settleImmediately ? payoutMethod : 'Pending',
          payoutReference: payoutReference.trim() || undefined,
          buyerName: buyerName.trim() || undefined,
          buyerPhone: buyerPhone.trim() || undefined,
          settleImmediately,
          notes: notes.trim() || undefined,
        },
        idempotencyKey
      );
      setCreateOpen(false);
      setSuccess(`Harvest Settlement ${created.settlementNumber || ''} (${created.status}) saved successfully.`);
      await loadAll();
    } catch (err) {
      setError(formatErpError(err));
    } finally {
      setSaving(false);
    }
  };

  const handleApproveDraft = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!approveModal) return;
    setSaving(true);
    setError(null);
    try {
      const res = await shopErpApi.approveHarvestSettlement(approveModal._id, {
        payoutMethod: approvePayoutMethod,
        payoutReference: approvePayoutRef.trim() || undefined,
        closeCulture: approveCloseCulture,
      });
      setSuccess(`Settlement ${res.settlementNumber} approved and settled atomically.`);
      setApproveModal(null);
      await loadAll();
    } catch (err) {
      setError(formatErpError(err));
    } finally {
      setSaving(false);
    }
  };

  const openPrintStatement = async (id: string) => {
    try {
      const stmt = await shopErpApi.getHarvestSettlementStatement(id);
      setStatementDoc(stmt);
    } catch (err) {
      setError(formatErpError(err));
    }
  };

  return (
    <div className="space-y-5">
      <ErpPageHeader
        title="Harvest Settlements & Drafts"
        subtitle="Partial & final pond-optional settlements with authorized proceeds deduction, credit recovery, and remaining debt preservation"
        badge="HARV-*"
        breadcrumbs={[{ label: 'KAKATIYA AQUA NEEDS' }, { label: 'Harvest Settlements' }]}
        actions={
          <>
            <button type="button" onClick={() => void loadAll()} className="erp-btn-secondary">
              <RefreshCw size={15} /> Refresh
            </button>
            {canReview && (
              <button
                type="button"
                onClick={() => {
                  setIdempotencyKey(generateIdempotencyKey('harv'));
                  setHarvestDraftId('');
                  setShopAuthorized(true);
                  setCreateOpen(true);
                }}
                className="erp-btn-primary"
              >
                <Plus size={15} /> New Harvest Settlement
              </button>
            )}
          </>
        }
      />

      {error && <ErpErrorBanner message={error} onRetry={() => void loadAll()} onDismiss={() => setError(null)} />}
      {success && <ErpSuccessBanner message={success} onDismiss={() => setSuccess(null)} />}

      <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
        <ErpKpiCard label="Total Settlements" value={settlements.length} sublabel="Partial & Final statements" tone="royal" icon={<Wheat size={18} />} />
        <ErpKpiCard label="Gross Harvest Value" value={formatINR(totalsSummary.gross)} sublabel="Proceeds handled" tone="slate" />
        <ErpKpiCard label="Credit Recovered" value={formatINR(totalsSummary.recovered)} sublabel="Atomic ledger offset" tone="emerald" />
        <ErpKpiCard
          label="Pending Draft Submissions"
          value={drafts.filter((d) => d.status === 'draft').length}
          sublabel="Awaiting review/settlement"
          tone="amber"
          onClick={() => setTab('drafts')}
        />
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setTab('settlements')}
            className={tab === 'settlements' ? 'erp-btn-primary py-1.5 text-xs' : 'erp-btn-secondary py-1.5 text-xs'}
          >
            Settlements ({settlements.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('drafts')}
            className={tab === 'drafts' ? 'erp-btn-primary py-1.5 text-xs' : 'erp-btn-secondary py-1.5 text-xs'}
          >
            Field Harvest Drafts ({drafts.length})
          </button>
        </div>

        {tab === 'settlements' && (
          <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className="erp-input w-auto text-xs">
            <option value="">All Statuses</option>
            <option value="draft">Draft</option>
            <option value="settled">Settled</option>
          </select>
        )}
      </div>

      {loading ? (
        <ErpLoadingState />
      ) : tab === 'settlements' ? (
        settlements.length === 0 ? (
          <ErpEmptyState
            title="No harvest settlements recorded yet"
            description="Create a partial or final harvest settlement against a registered farmer and optional culture cycle."
          />
        ) : (
          <div className="erp-card overflow-x-auto">
            <table className="erp-table">
              <thead>
                <tr>
                  <th>Settlement #</th>
                  <th>Date (IST)</th>
                  <th>Farmer / Culture</th>
                  <th>Weight / Gross</th>
                  <th>Proceeds Auth</th>
                  <th>Charges</th>
                  <th>Credit Deducted</th>
                  <th>Net to Farmer</th>
                  <th>Remaining Debt</th>
                  <th>Status</th>
                  <th className="text-right no-print">Actions</th>
                </tr>
              </thead>
              <tbody>
                {settlements.map((s) => (
                  <tr key={s._id}>
                    <td className="font-mono text-xs font-bold text-blue-900">
                      {s.settlementNumber}
                      <div className="text-[11px] font-sans font-normal text-slate-500 uppercase">{s.settlementType || 'partial'}</div>
                    </td>
                    <td className="text-xs whitespace-nowrap">{formatDateDMY(s.harvestDate || s.createdAt)}</td>
                    <td>
                      <div className="font-semibold text-slate-900">{s.farmerId?.name || 'Farmer'}</div>
                      <div className="text-xs text-slate-500">{s.cultureId?.cultureId || 'No Cycle Linked'}</div>
                    </td>
                    <td className="text-xs">
                      <div>{formatIndianNumber(s.weightKg)} kg @ {formatINRFromPair(s.ratePerKgPaise, s.ratePerKg)}</div>
                      <div className="font-bold text-slate-900">{formatINRFromPair(s.grossValuePaise, s.grossValue)}</div>
                    </td>
                    <td>
                      {s.shopAuthorizedToHandleProceeds === false ? (
                        <ErpStatusBadge status="blocked" label="NOT AUTHORIZED" />
                      ) : (
                        <ErpStatusBadge status="approved" label="AUTHORIZED" />
                      )}
                    </td>
                    <td className="text-xs">
                      {formatINRFromPair((s.commissionAmountPaise || 0) + (s.totalExpensesPaise || 0), undefined)}
                    </td>
                    <td className="font-semibold text-emerald-700">{formatINRFromPair(s.creditDeductedPaise, s.creditDeducted)}</td>
                    <td className="font-semibold text-blue-900">{formatINRFromPair(s.netPayableToFarmerPaise, s.netPayableToFarmer)}</td>
                    <td className="font-semibold text-rose-700">
                      {formatINRFromPair(s.remainingRecoverableCreditPaise, s.remainingRecoverableCredit)}
                    </td>
                    <td><ErpStatusBadge status={s.status} /></td>
                    <td className="text-right no-print">
                      <div className="inline-flex items-center gap-1.5">
                        {canReview && s.status === 'draft' && (
                          <button
                            type="button"
                            onClick={() => {
                              setApproveModal(s);
                              setApprovePayoutMethod((s.payoutMethod && s.payoutMethod !== 'Pending' ? s.payoutMethod : 'Bank') as any);
                              setApprovePayoutRef('');
                              setApproveCloseCulture(s.settlementType === 'final');
                            }}
                            className="erp-btn-primary py-1 px-2 text-xs"
                          >
                            <CheckCircle2 size={13} /> Approve
                          </button>
                        )}
                        <button type="button" onClick={() => void openPrintStatement(s._id)} className="erp-btn-secondary py-1 px-2 text-xs">
                          <Printer size={13} /> Statement
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )
      ) : drafts.length === 0 ? (
        <ErpEmptyState title="No harvest drafts submitted" description="Staff harvest submissions appear here for admin review and settlement conversion." />
      ) : (
        <div className="erp-card overflow-x-auto">
          <table className="erp-table">
            <thead>
              <tr>
                <th>Date (IST)</th>
                <th>Farmer</th>
                <th>Pond (Optional)</th>
                <th>Weight (kg)</th>
                <th>Submitted By</th>
                <th>Status</th>
                <th className="text-right">Action</th>
              </tr>
            </thead>
            <tbody>
              {drafts.map((d) => (
                <tr key={d._id}>
                  <td className="text-xs">{formatDateDMY(d.date || d.createdAt)}</td>
                  <td className="font-semibold">{d.farmerName || d.farmerId}</td>
                  <td className="text-xs">{d.pondId || 'Optional / Not Specified'}</td>
                  <td className="font-semibold">{formatIndianNumber(d.weightKg)} kg</td>
                  <td className="text-xs">{d.submittedByName || 'Staff'}</td>
                  <td><ErpStatusBadge status={d.status} /></td>
                  <td className="text-right">
                    {canReview && d.status !== 'settled' ? (
                      <button type="button" onClick={() => openFromDraft(d)} className="erp-btn-primary py-1 px-2.5 text-xs">
                        <FileText size={13} /> Convert to Settlement
                      </button>
                    ) : (
                      <span className="text-xs text-slate-400">Processed</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Create Harvest Settlement Modal */}
      <ErpModal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="Create Harvest Settlement"
        subtitle="Pond optional • Partial or Final • Medicine vs Feed credit context without double-counting"
        size="xl"
      >
        <form onSubmit={handleCreate} className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Shop Farmer *</label>
              <select required value={farmerId} onChange={(e) => { setFarmerId(e.target.value); setCultureId(''); }} className="erp-input">
                <option value="">Select farmer...</option>
                {farmers.map((f) => (
                  <option key={f._id} value={f._id}>
                    {f.name} ({f.village || f.phoneNumber})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Culture Cycle (Optional)</label>
              <select value={cultureId} onChange={(e) => setCultureId(e.target.value)} className="erp-input">
                <option value="">All / No Specific Cycle</option>
                {farmerCultures.map((c) => (
                  <option key={c._id} value={c._id}>
                    {c.cultureId} — {c.cropType} ({c.status})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Settlement Type *</label>
              <select value={settlementType} onChange={(e) => setSettlementType(e.target.value as any)} className="erp-input">
                <option value="partial">Partial Harvest Settlement</option>
                <option value="final">Final Harvest Settlement</option>
              </select>
            </div>
          </div>

          {selectedFarmerData && (
            <div className="p-3 rounded-lg bg-blue-50/80 border border-blue-200 grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
              <div>
                <p className="text-slate-500">Current Farmer Outstanding</p>
                <p className="font-bold text-rose-700 text-sm">{formatINR(currentCreditRupees)}</p>
              </div>
              {selectedCultureSummary ? (
                <>
                  <div>
                    <p className="text-slate-500">Cycle Total Purchased</p>
                    <p className="font-bold text-slate-900">
                      {formatINRFromPair(selectedCultureSummary.totals?.totalPurchasedPaise, selectedCultureSummary.totals?.totalPurchased)}
                    </p>
                  </div>
                  <div>
                    <p className="text-slate-500">Repayments & Returns (Context)</p>
                    <p className="font-bold text-emerald-700">
                      {formatINR(
                        resolveAmountRupees(selectedCultureSummary.totals?.totalPaidPaise, selectedCultureSummary.totals?.totalPaid) +
                          resolveAmountRupees(selectedCultureSummary.totals?.totalReturnsPaise, selectedCultureSummary.totals?.totalReturns)
                      )}
                    </p>
                  </div>
                  <div>
                    <p className="text-slate-500">Medicine / Feed Context</p>
                    <p className="font-semibold text-blue-900">Computed cleanly server-side without double-counting</p>
                  </div>
                </>
              ) : (
                <div className="col-span-3 flex items-center text-slate-600">
                  Category breakdown (Medicine vs Feed), previous repayments, and approved returns are attached automatically in the statement without double-counting.{' '}
                  <Link to={`/erp/farmers/${farmerId}`} className="text-blue-700 underline ml-1">View Farmer Profile</Link>
                </div>
              )}
            </div>
          )}

          <div className="p-3 rounded-lg border border-slate-200 bg-slate-50 space-y-2">
            <label className="flex items-center gap-2 text-xs font-bold text-slate-900 cursor-pointer">
              <input
                type="checkbox"
                checked={shopAuthorized}
                onChange={(e) => {
                  const checked = e.target.checked;
                  setShopAuthorized(checked);
                  if (!checked) {
                    setCommissionPercent('0');
                    setExpenses([]);
                    setCreditDeducted('0');
                  }
                }}
              />
              Shop is authorized by farmer & buyer to handle harvest proceeds (`shopAuthorizedToHandleProceeds`)
            </label>
            {!shopAuthorized && (
              <div className="flex items-start gap-2 text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded p-2">
                <ShieldAlert size={15} className="shrink-0 mt-0.5" />
                <span>
                  Because the shop is NOT authorized to handle harvest proceeds, commission, authorized expenses, and credit deductions must remain ₹0.00 (enforced by server 422 policy).
                </span>
              </div>
            )}
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Harvest Date (IST)</label>
              <input type="date" value={harvestDate} onChange={(e) => setHarvestDate(e.target.value)} className="erp-input" />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Species</label>
              <input value={species} onChange={(e) => setSpecies(e.target.value)} className="erp-input" placeholder="Vannamei / Fish" />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Count / kg</label>
              <input type="number" step="1" value={countPerKg} onChange={(e) => setCountPerKg(e.target.value)} className="erp-input" placeholder="e.g. 40" />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Weight (kg) *</label>
              <input type="number" step="0.01" min="0.01" required value={weightKg} onChange={(e) => setWeightKg(e.target.value)} className="erp-input" />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Rate / kg (₹) *</label>
              <input type="number" step="0.01" min="0" required value={ratePerKg} onChange={(e) => setRatePerKg(e.target.value)} className="erp-input" />
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Buyer Name</label>
              <input value={buyerName} onChange={(e) => setBuyerName(e.target.value)} className="erp-input" />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Buyer Phone</label>
              <input value={buyerPhone} onChange={(e) => setBuyerPhone(e.target.value)} className="erp-input" />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Commission %</label>
              <input
                type="number"
                step="0.01"
                min="0"
                max="100"
                disabled={!shopAuthorized}
                value={commissionPercent}
                onChange={(e) => setCommissionPercent(e.target.value)}
                className="erp-input"
              />
            </div>
          </div>

          {shopAuthorized && (
            <div className="space-y-2 border border-slate-200 rounded-lg p-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-slate-800 uppercase">Authorized Handling / Harvest Expenses</span>
                <button
                  type="button"
                  onClick={() => setExpenses((prev) => [...prev, { description: '', category: 'handling', amount: '' }])}
                  className="text-xs font-semibold text-blue-700 hover:underline cursor-pointer"
                >
                  + Add Expense Line
                </button>
              </div>
              {expenses.map((exp, idx) => (
                <div key={idx} className="grid grid-cols-12 gap-2">
                  <input
                    className="erp-input col-span-6 text-xs"
                    placeholder="Description (e.g. Ice / Nets / Transport)"
                    value={exp.description}
                    onChange={(e) => setExpenses((prev) => prev.map((x, i) => (i === idx ? { ...x, description: e.target.value } : x)))}
                  />
                  <input
                    className="erp-input col-span-3 text-xs"
                    placeholder="Category"
                    value={exp.category}
                    onChange={(e) => setExpenses((prev) => prev.map((x, i) => (i === idx ? { ...x, category: e.target.value } : x)))}
                  />
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    className="erp-input col-span-2 text-xs"
                    placeholder="₹ Amount"
                    value={exp.amount}
                    onChange={(e) => setExpenses((prev) => prev.map((x, i) => (i === idx ? { ...x, amount: e.target.value } : x)))}
                  />
                  <button
                    type="button"
                    onClick={() => setExpenses((prev) => prev.filter((_, i) => i !== idx))}
                    className="text-xs text-rose-700 font-semibold col-span-1 cursor-pointer"
                  >
                    Del
                  </button>
                </div>
              ))}
            </div>
          )}

          <div className="grid grid-cols-1 md:grid-cols-3 gap-3 items-end">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Credit Recovery Deduction (₹) {shopAuthorized ? `— Max ${formatINR(previewCalc.maxDeductible)}` : ''}
              </label>
              <div className="flex gap-1.5">
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  disabled={!shopAuthorized}
                  value={creditDeducted}
                  onChange={(e) => setCreditDeducted(e.target.value)}
                  className="erp-input"
                />
                {shopAuthorized && previewCalc.maxDeductible > 0 && (
                  <button
                    type="button"
                    onClick={() => setCreditDeducted(String(previewCalc.maxDeductible))}
                    className="erp-btn-secondary py-1 px-2 text-xs shrink-0"
                  >
                    Max
                  </button>
                )}
              </div>
              {previewCalc.overMax && (
                <p className="text-[11px] text-rose-700 mt-1">Deduction exceeds min(Net Proceeds, Farmer Outstanding).</p>
              )}
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Payout Method</label>
              <select value={payoutMethod} onChange={(e) => setPayoutMethod(e.target.value as any)} className="erp-input">
                <option value="Bank">Bank</option>
                <option value="UPI">UPI</option>
                <option value="Cash">Cash</option>
                <option value="Credit Adjustment">Credit Adjustment Only</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Payout / UTR Reference</label>
              <input value={payoutReference} onChange={(e) => setPayoutReference(e.target.value)} className="erp-input" />
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 p-3 rounded-lg bg-slate-900 text-white text-xs">
            <div>
              <p className="text-slate-300">Gross Value</p>
              <p className="text-sm font-bold">{formatINR(previewCalc.gross)}</p>
            </div>
            <div>
              <p className="text-slate-300">Charges (Comm + Exp)</p>
              <p className="text-sm font-bold">{formatINR(previewCalc.commAmt + previewCalc.expTotal)}</p>
            </div>
            <div>
              <p className="text-slate-300">Net Payable to Farmer</p>
              <p className="text-sm font-bold text-emerald-300">{formatINR(previewCalc.netPayable)}</p>
            </div>
            <div>
              <p className="text-slate-300">Remaining Unpaid Debt</p>
              <p className="text-sm font-bold text-amber-300">{formatINR(previewCalc.remainingDebt)}</p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-4 text-xs">
            <label className="flex items-center gap-2 font-semibold text-slate-800 cursor-pointer">
              <input type="checkbox" checked={settleImmediately} onChange={(e) => setSettleImmediately(e.target.checked)} />
              Settle immediately (post atomic credit recovery ledger entry now)
            </label>
            {settlementType === 'final' && cultureId && (
              <label className="flex items-center gap-2 font-semibold text-slate-800 cursor-pointer">
                <input type="checkbox" checked={closeCulture} onChange={(e) => setCloseCulture(e.target.checked)} />
                Mark linked Culture Cycle completed on final settlement
              </label>
            )}
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Notes</label>
            <input value={notes} onChange={(e) => setNotes(e.target.value)} className="erp-input" placeholder="Harvest remarks" />
          </div>

          <div className="flex justify-end gap-2 pt-2 border-t border-slate-200">
            <button type="button" onClick={() => setCreateOpen(false)} className="erp-btn-secondary">Cancel</button>
            <button
              type="submit"
              disabled={saving || previewCalc.overMax || previewCalc.chargesExceedGross}
              className="erp-btn-primary"
            >
              {saving ? 'Saving...' : settleImmediately ? 'Create & Settle Harvest' : 'Save Settlement Draft'}
            </button>
          </div>
        </form>
      </ErpModal>

      {/* Approve Draft Modal */}
      <ErpModal
        open={Boolean(approveModal)}
        onClose={() => setApproveModal(null)}
        title={`Approve & Settle ${approveModal?.settlementNumber || ''}`}
        size="md"
      >
        <form onSubmit={handleApproveDraft} className="space-y-4">
          <div className="text-xs bg-blue-50 border border-blue-200 rounded-lg p-3 space-y-1">
            <div>Gross Proceeds: <strong>{formatINRFromPair(approveModal?.grossValuePaise)}</strong></div>
            <div>Credit to Recover: <strong>{formatINRFromPair(approveModal?.creditDeductedPaise)}</strong></div>
            <div>Net Farmer Payout: <strong>{formatINRFromPair(approveModal?.netPayableToFarmerPaise)}</strong></div>
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Payout Method</label>
            <select value={approvePayoutMethod} onChange={(e) => setApprovePayoutMethod(e.target.value as any)} className="erp-input">
              <option value="Bank">Bank</option>
              <option value="UPI">UPI</option>
              <option value="Cash">Cash</option>
              <option value="Credit Adjustment">Credit Adjustment</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Payout Reference / UTR</label>
            <input value={approvePayoutRef} onChange={(e) => setApprovePayoutRef(e.target.value)} className="erp-input" />
          </div>
          {approveModal?.cultureId && (
            <label className="flex items-center gap-2 text-xs font-semibold cursor-pointer">
              <input type="checkbox" checked={approveCloseCulture} onChange={(e) => setApproveCloseCulture(e.target.checked)} />
              Complete linked culture cycle
            </label>
          )}
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setApproveModal(null)} className="erp-btn-secondary">Cancel</button>
            <button type="submit" disabled={saving} className="erp-btn-primary">
              {saving ? 'Settling...' : 'Confirm & Post Ledger'}
            </button>
          </div>
        </form>
      </ErpModal>

      {/* Printable Harvest Settlement Statement Modal */}
      <ErpModal
        open={Boolean(statementDoc)}
        onClose={() => setStatementDoc(null)}
        title="Printable Harvest Settlement Statement"
        size="lg"
      >
        {statementDoc && (
          <ErpPrintLetterhead
            documentTitle={`HARVEST SETTLEMENT (${statementDoc.settlementType?.toUpperCase() || 'PARTIAL'})`}
            documentNumber={statementDoc.settlementNumber}
            generatedAt={statementDoc.generatedAt}
          >
            <div className="grid grid-cols-2 gap-4 text-xs border-b border-slate-200 pb-3">
              <div>
                <p className="font-bold text-slate-800 uppercase">Farmer & Cycle</p>
                <p className="font-semibold text-sm">{statementDoc.farmer?.name}</p>
                <p>{statementDoc.farmer?.farmerCode} • {statementDoc.farmer?.village || statementDoc.farmer?.phoneNumber}</p>
                <p>Cycle: {statementDoc.culture?.cultureId || 'Standalone / All Cycles'}</p>
              </div>
              <div className="text-right">
                <p className="font-bold text-slate-800 uppercase">Buyer & Produce</p>
                <p>Buyer: {statementDoc.buyer?.buyerName || 'Direct / Unspecified'}</p>
                <p>Harvest Date: {formatDateDMY(statementDoc.harvestDate)}</p>
                <p>
                  {statementDoc.produce?.species || 'Aquaculture'} • {formatIndianNumber(statementDoc.produce?.weightKg)} kg @{' '}
                  {formatINRFromPair(statementDoc.produce?.ratePerKgPaise)}/kg
                </p>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-4 text-xs bg-slate-50 p-3 rounded border border-slate-200">
              <div>
                <p className="font-bold text-slate-800 uppercase mb-1">Credit Breakdown (Informational Context)</p>
                <div className="flex justify-between"><span>Medicine & Health Inputs:</span><span>{formatINRFromPair(statementDoc.creditContext?.medicineTotalPaise)}</span></div>
                <div className="flex justify-between"><span>Feed Inputs:</span><span>{formatINRFromPair(statementDoc.creditContext?.feedTotalPaise)}</span></div>
                <div className="flex justify-between"><span>Other Inputs:</span><span>{formatINRFromPair(statementDoc.creditContext?.otherCategoryTotalPaise)}</span></div>
                <div className="flex justify-between border-t border-slate-200 mt-1 pt-1 font-semibold">
                  <span>Previous Repayments & Returns:</span>
                  <span>
                    {formatINR(
                      resolveAmountRupees(statementDoc.creditContext?.previousRepaymentsPaise) +
                        resolveAmountRupees(statementDoc.creditContext?.approvedReturnsPaise)
                    )}
                  </span>
                </div>
              </div>
              <div>
                <p className="font-bold text-slate-800 uppercase mb-1">Settlement Waterfall</p>
                <div className="flex justify-between"><span>Gross Harvest Proceeds:</span><span className="font-semibold">{formatINRFromPair(statementDoc.produce?.grossValuePaise)}</span></div>
                <div className="flex justify-between"><span>Less Commission ({statementDoc.deductions?.commissionPercent || 0}%):</span><span>-{formatINRFromPair(statementDoc.deductions?.commissionAmountPaise)}</span></div>
                <div className="flex justify-between"><span>Less Authorized Expenses:</span><span>-{formatINRFromPair(statementDoc.deductions?.totalExpensesPaise)}</span></div>
                <div className="flex justify-between"><span>Less Credit Recovery Applied:</span><span>-{formatINRFromPair(statementDoc.deductions?.creditDeductedPaise)}</span></div>
                <div className="flex justify-between border-t border-slate-300 mt-1 pt-1 font-bold text-blue-950 text-sm">
                  <span>Net Payable to Farmer:</span>
                  <span>{formatINRFromPair(statementDoc.totals?.netPayableToFarmerPaise)}</span>
                </div>
                <div className="flex justify-between text-rose-700 font-semibold mt-1">
                  <span>Remaining Unpaid Debt Preserved:</span>
                  <span>{formatINRFromPair(statementDoc.totals?.remainingRecoverableCreditPaise)}</span>
                </div>
              </div>
            </div>
          </ErpPrintLetterhead>
        )}
      </ErpModal>
    </div>
  );
};
