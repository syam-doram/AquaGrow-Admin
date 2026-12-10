import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  AlertTriangle,
  CheckCircle2,
  Eye,
  FileText,
  Lock,
  Plus,
  Printer,
  RefreshCw,
  Search,
  ShieldAlert,
  UserCheck,
  Wheat,
} from 'lucide-react';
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
import { hasErpPermission, isFinancialRole } from '../rbac/erpPermissions';
import { shopErpApi } from '../services/shopErpApi';
import {
  computeHarvestSettlementPreview,
  formatDateDMY,
  formatErpError,
  formatIndianNumber,
  formatINR,
  formatINRFromPair,
  generateIdempotencyKey,
  getIstDateKey,
  resolveAmountRupees,
} from '../utils/formatters';

function formatHarvestTypeLabel(type?: string): string {
  return type === 'final' ? 'Final Harvest' : 'Parcel Harvest';
}

export const ErpHarvestSettlementPage: React.FC = () => {
  const { user } = useAuth();
  const [searchParams] = useSearchParams();
  const canReview = hasErpPermission(user?.role, 'harvests:review', user?.backendRole);
  const canViewBuyers = hasErpPermission(user?.role, 'buyers:view', user?.backendRole);
  const canManageCultures = hasErpPermission(user?.role, 'cultures:manage', user?.backendRole);
  const isFinancial = isFinancialRole(user?.role, user?.backendRole);

  const [tab, setTab] = useState<'settlements' | 'drafts'>('settlements');
  const [settlements, setSettlements] = useState<any[]>([]);
  const [drafts, setDrafts] = useState<any[]>([]);
  const [farmers, setFarmers] = useState<any[]>([]);
  const [cultures, setCultures] = useState<any[]>([]);
  const [buyers, setBuyers] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const [statusFilter, setStatusFilter] = useState('');
  const [typeFilter, setTypeFilter] = useState('');
  const [buyerFilter, setBuyerFilter] = useState(() => searchParams.get('buyerId') || '');

  // Create settlement modal (financial safety: proceeds authorization & settleImmediately default FALSE)
  const [createOpen, setCreateOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [idempotencyKey, setIdempotencyKey] = useState(() => generateIdempotencyKey('harv'));
  const [farmerId, setFarmerId] = useState('');
  const [cultureId, setCultureId] = useState('');
  const [harvestDraftId, setHarvestDraftId] = useState('');
  const [settlementType, setSettlementType] = useState<'partial' | 'final'>('partial');
  const [closeCulture, setCloseCulture] = useState(false);
  const [shopAuthorized, setShopAuthorized] = useState(false);
  const [harvestDate, setHarvestDate] = useState(getIstDateKey());
  const [species, setSpecies] = useState('Vannamei');
  const [countPerKg, setCountPerKg] = useState('');
  const [weightKg, setWeightKg] = useState('');
  const [ratePerKg, setRatePerKg] = useState('');
  const [selectedBuyerId, setSelectedBuyerId] = useState('');
  const [buyerSearchQuery, setBuyerSearchQuery] = useState('');
  const [commissionPercent, setCommissionPercent] = useState('0');
  const [commissionOverrideReason, setCommissionOverrideReason] = useState('');
  const [expenses, setExpenses] = useState<Array<{ description: string; category: string; amount: string }>>([]);
  const [creditDeducted, setCreditDeducted] = useState('');
  const [payoutMethod, setPayoutMethod] = useState<'Bank' | 'Cash' | 'UPI' | 'Credit Adjustment'>('Bank');
  const [payoutReference, setPayoutReference] = useState('');
  const [settleImmediately, setSettleImmediately] = useState(false);
  const [notes, setNotes] = useState('');

  // Live farmer/culture context inside modal
  const [selectedFarmerData, setSelectedFarmerData] = useState<any>(null);
  const [selectedFarmerCultures, setSelectedFarmerCultures] = useState<any[]>([]);
  const [selectedCultureSummary, setSelectedCultureSummary] = useState<any>(null);

  // Detail, Approve draft & Print Statement modals
  const [detailModal, setDetailModal] = useState<any>(null);
  const [approveModal, setApproveModal] = useState<any>(null);
  const [approvePayoutMethod, setApprovePayoutMethod] = useState<'Bank' | 'Cash' | 'UPI' | 'Credit Adjustment'>('Bank');
  const [approvePayoutRef, setApprovePayoutRef] = useState('');
  const [approveAuthorized, setApproveAuthorized] = useState(false);
  const [approveCloseCulture, setApproveCloseCulture] = useState(false);
  const [statementDoc, setStatementDoc] = useState<any>(null);

  const loadAll = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [sRes, dRes, fRes, cRes, bRes] = await Promise.all([
        shopErpApi.listHarvestSettlements({
          ...(statusFilter ? { status: statusFilter } : {}),
          ...(typeFilter ? { settlementType: typeFilter } : {}),
          ...(buyerFilter ? { buyerId: buyerFilter } : {}),
        }),
        shopErpApi.listHarvestDrafts(),
        shopErpApi.listShopFarmers({ limit: 200, paginate: true }),
        shopErpApi.listCultures({ limit: 200, paginate: true }),
        canViewBuyers ? shopErpApi.listBuyers({ limit: 500 }) : Promise.resolve({ items: [] }),
      ]);
      setSettlements(Array.isArray(sRes) ? sRes : (sRes as any)?.items || []);
      setDrafts(Array.isArray(dRes) ? dRes : (dRes as any)?.items || []);
      setFarmers(Array.isArray(fRes) ? fRes : fRes?.items || []);
      setCultures(Array.isArray(cRes) ? cRes : cRes?.items || []);
      setBuyers(Array.isArray(bRes) ? bRes : bRes?.items || []);
    } catch (e) {
      setError(formatErpError(e));
    } finally {
      setLoading(false);
    }
  }, [statusFilter, typeFilter, buyerFilter, canViewBuyers]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  useEffect(() => {
    if (!farmerId) {
      setSelectedFarmerData(null);
      setSelectedFarmerCultures([]);
      return;
    }
    shopErpApi
      .getShopFarmer(farmerId)
      .then((res) => setSelectedFarmerData(res))
      .catch(() => setSelectedFarmerData(farmers.find((f) => f._id === farmerId) || null));

    shopErpApi
      .listCultures({ farmerId, limit: 100 })
      .then((res) => {
        const list = Array.isArray(res) ? res : res?.items || [];
        setSelectedFarmerCultures(list.filter((c: any) => c.status !== 'cancelled'));
      })
      .catch(() => {
        setSelectedFarmerCultures(
          cultures.filter(
            (c) => String(c.farmerId?._id || c.farmerId) === farmerId && c.status !== 'cancelled'
          )
        );
      });
  }, [farmerId, farmers, cultures]);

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

  const activeBuyers = useMemo(() => buyers.filter((b) => b.isActive !== false), [buyers]);

  const filteredActiveBuyers = useMemo(() => {
    const q = buyerSearchQuery.trim().toLowerCase();
    if (!q) return activeBuyers;
    return activeBuyers.filter((b) =>
      [b.buyerCode, b.buyerName, b.companyName, b.mobileNumber, b.location]
        .filter(Boolean)
        .some((v) => String(v).toLowerCase().includes(q))
    );
  }, [activeBuyers, buyerSearchQuery]);

  const selectedBuyer = useMemo(
    () => activeBuyers.find((b) => b._id === selectedBuyerId) || null,
    [activeBuyers, selectedBuyerId]
  );

  const buyerDefaultCommissionPct = useMemo(() => {
    if (!selectedBuyer || !isFinancial) return 0;
    return selectedBuyer.defaultCommissionPercent != null
      ? Math.round(Number(selectedBuyer.defaultCommissionPercent) * 100) / 100
      : 0;
  }, [selectedBuyer, isFinancial]);

  const isCommissionOverridden = useMemo(() => {
    if (!isFinancial || !selectedBuyer) return false;
    const applied = Number(commissionPercent === '' ? buyerDefaultCommissionPct : commissionPercent);
    return Math.round(applied * 100) / 100 !== buyerDefaultCommissionPct;
  }, [isFinancial, selectedBuyer, commissionPercent, buyerDefaultCommissionPct]);

  const hasCommissionConflict = useMemo(() => {
    if (!isFinancial) return Number(buyerDefaultCommissionPct) > 0;
    return Number(commissionPercent || 0) > 0;
  }, [isFinancial, commissionPercent, buyerDefaultCommissionPct]);

  const farmerCultures = useMemo(() => {
    if (selectedFarmerCultures.length > 0) return selectedFarmerCultures;
    return cultures.filter(
      (c) => String(c.farmerId?._id || c.farmerId) === farmerId && c.status !== 'cancelled'
    );
  }, [selectedFarmerCultures, cultures, farmerId]);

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
        commissionPercent: isFinancial ? commissionPercent : '0',
        expenses,
        currentCreditRupees,
        creditDeducted,
      }),
    [weightKg, ratePerKg, shopAuthorized, isFinancial, commissionPercent, expenses, currentCreditRupees, creditDeducted]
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

  const resetCreateForm = useCallback(() => {
    setIdempotencyKey(generateIdempotencyKey('harv'));
    setFarmerId('');
    setCultureId('');
    setHarvestDraftId('');
    setSettlementType('partial');
    setCloseCulture(false);
    setShopAuthorized(false);
    setHarvestDate(getIstDateKey());
    setSpecies('Vannamei');
    setCountPerKg('');
    setWeightKg('');
    setRatePerKg('');
    setSelectedBuyerId('');
    setBuyerSearchQuery('');
    setCommissionPercent('0');
    setCommissionOverrideReason('');
    setExpenses([]);
    setCreditDeducted('');
    setPayoutMethod('Bank');
    setPayoutReference('');
    setSettleImmediately(false);
    setNotes('');
  }, []);

  const handleSelectBuyer = (nextId: string) => {
    setSelectedBuyerId(nextId);
    const match = activeBuyers.find((b) => b._id === nextId);
    if (match && isFinancial) {
      const defPct = match.defaultCommissionPercent != null ? Number(match.defaultCommissionPercent) : 0;
      setCommissionPercent(String(defPct));
      if (defPct > 0) setSettleImmediately(false);
    } else {
      setCommissionPercent('0');
    }
    setCommissionOverrideReason('');
  };

  const openFromDraft = (draft: any) => {
    resetCreateForm();
    setFarmerId(String(draft.farmerId || ''));
    setCultureId(String(draft.cultureId || ''));
    setHarvestDraftId(draft._id);
    setSettlementType(draft.settlementType === 'final' ? 'final' : 'partial');
    setWeightKg(String(draft.weightKg || ''));
    setHarvestDate(draft.date ? getIstDateKey(new Date(draft.date)) : getIstDateKey());
    setNotes(draft.notes || '');
    if (draft.buyerId && activeBuyers.some((b) => b._id === String(draft.buyerId))) {
      const match = activeBuyers.find((b) => b._id === String(draft.buyerId));
      setSelectedBuyerId(String(draft.buyerId));
      if (match && isFinancial) {
        const defPct = match.defaultCommissionPercent != null ? Number(match.defaultCommissionPercent) : 0;
        setCommissionPercent(String(defPct));
      }
    }
    setCreateOpen(true);
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!farmerId || !cultureId || !selectedBuyerId || Number(weightKg) <= 0) return;
    if (isCommissionOverridden && !commissionOverrideReason.trim()) {
      setError('Commission override reason is required when modifying buyer default commission %.');
      return;
    }
    setSaving(true);
    setError(null);
    setSuccess(null);
    try {
      const canSettleNow = Boolean(settleImmediately && shopAuthorized && !hasCommissionConflict);
      const payload: Record<string, any> = {
        farmerId,
        cultureId,
        buyerId: selectedBuyerId,
        harvestDraftId: harvestDraftId || undefined,
        settlementType,
        closeCulture: settlementType === 'final' && canSettleNow ? closeCulture : false,
        shopAuthorizedToHandleProceeds: shopAuthorized,
        harvestDate,
        species: species.trim() || undefined,
        countPerKg: countPerKg ? Number(countPerKg) : undefined,
        weightKg: Number(weightKg),
        ratePerKg: Number(ratePerKg) || 0,
        authorizedExpenses: shopAuthorized
          ? expenses
              .filter((x) => x.description.trim() && Number(x.amount) > 0)
              .map((x) => ({
                description: x.description.trim(),
                category: x.category || 'handling',
                amount: Number(x.amount),
              }))
          : [],
        creditDeducted: shopAuthorized ? Number(creditDeducted) || 0 : 0,
        payoutMethod: canSettleNow ? payoutMethod : 'Pending',
        payoutReference: payoutReference.trim() || undefined,
        settleImmediately: canSettleNow,
        notes: notes.trim() || undefined,
      };

      if (isFinancial) {
        payload.commissionPercent = Number(commissionPercent || 0);
        if (isCommissionOverridden) {
          payload.commissionOverrideReason = commissionOverrideReason.trim();
        }
      }

      const created = await shopErpApi.createHarvestSettlement(payload, idempotencyKey);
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
        shopAuthorizedToHandleProceeds:
          approveModal.shopAuthorizedToHandleProceeds === true || approveAuthorized,
        closeCulture: approveModal.settlementType === 'final' ? approveCloseCulture : false,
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

  const openDetailModal = async (s: any) => {
    setDetailModal(s);
    try {
      const full = await shopErpApi.getHarvestSettlement(s._id);
      setDetailModal(full);
    } catch {
      // keep row snapshot fallback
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

  const approveHasCommissionConflict = Boolean(
    approveModal?.buyerId &&
      (Number(approveModal.commissionAmountPaise || 0) > 0 ||
        Number(approveModal.appliedCommissionPercent ?? approveModal.commissionPercent ?? 0) > 0)
  );

  return (
    <div className="space-y-5">
      <ErpPageHeader
        title="Harvest Settlements & Drafts"
        subtitle="Parcel & Final Harvest settlements linked to registered Buyer Master records, culture cycles, credit recovery, and remaining debt preservation"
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
                data-testid="new-harvest-btn"
                onClick={() => {
                  resetCreateForm();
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
        <ErpKpiCard label="Total Harvests" value={settlements.length} sublabel="Parcel & Final entries" tone="royal" icon={<Wheat size={18} />} />
        <ErpKpiCard label="Gross Harvest Value" value={formatINR(totalsSummary.gross)} sublabel="Registered harvest value" tone="slate" />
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
            Harvest Settlements ({settlements.length})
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
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={typeFilter}
              onChange={(e) => setTypeFilter(e.target.value)}
              aria-label="Filter by harvest type"
              className="erp-input w-auto text-xs"
            >
              <option value="">All Harvest Types</option>
              <option value="partial">Parcel Harvest</option>
              <option value="final">Final Harvest</option>
            </select>
            <select
              value={buyerFilter}
              onChange={(e) => setBuyerFilter(e.target.value)}
              aria-label="Filter by registered buyer"
              className="erp-input w-auto text-xs max-w-xs"
            >
              <option value="">All Buyers</option>
              {buyers.map((b) => (
                <option key={b._id} value={b._id}>
                  {b.buyerCode} — {b.buyerName}
                </option>
              ))}
            </select>
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              aria-label="Filter by settlement status"
              className="erp-input w-auto text-xs"
            >
              <option value="">All Statuses</option>
              <option value="draft">Draft</option>
              <option value="settled">Settled</option>
            </select>
            {(statusFilter || typeFilter || buyerFilter) && (
              <button
                type="button"
                onClick={() => {
                  setStatusFilter('');
                  setTypeFilter('');
                  setBuyerFilter('');
                }}
                className="erp-btn-secondary py-1.5 px-2.5 text-xs"
              >
                Reset
              </button>
            )}
          </div>
        )}
      </div>

      {loading ? (
        <ErpLoadingState />
      ) : tab === 'settlements' ? (
        settlements.length === 0 ? (
          <ErpEmptyState
            title="No harvest settlements recorded yet"
            description="Create a Parcel Harvest or Final Harvest linked to a farmer, culture cycle, and active registered buyer."
          />
        ) : (
        <div className="erp-card overflow-x-auto">
            <table className="erp-table">
              <thead>
                <tr>
                  <th>Harvest Ref &amp; Type</th>
                  <th>Date (IST)</th>
                  <th>Farmer &amp; Culture</th>
                  <th>Registered Buyer</th>
                  <th className="text-right">Count / Weight</th>
                  <th className="text-right">Rate / Gross</th>
                  <th className="text-right">Recovery / Net</th>
                  <th>Status</th>
                  <th className="text-right no-print">Actions</th>
                </tr>
              </thead>
              <tbody>
                {settlements.map((s) => {
                  const linkedBuyerId = s.buyerId?._id ? String(s.buyerId._id) : s.buyerId ? String(s.buyerId) : '';
                  const buyerCode = s.buyerCodeSnapshot || s.buyerId?.buyerCode;
                  const buyerDisplayName = s.buyerName || s.buyerId?.buyerName;
                  return (
                    <tr key={s._id}>
                      <td className="font-mono text-xs font-bold text-blue-900">
                        <div>{s.settlementNumber}</div>
                        <div className="mt-0.5 font-sans">
                          <ErpStatusBadge
                            status={s.settlementType === 'final' ? 'completed' : 'active'}
                            label={formatHarvestTypeLabel(s.settlementType)}
                          />
                        </div>
                      </td>
                      <td className="text-xs whitespace-nowrap">{formatDateDMY(s.harvestDate || s.createdAt)}</td>
                      <td>
                        <div className="font-semibold text-slate-900 text-xs">{s.farmerId?.name || s.farmerName || 'Farmer'}</div>
                        <div className="text-[11px] font-mono text-slate-600">{s.cultureId?.cultureId || 'Historical (No Cycle)'}</div>
                      </td>
                      <td className="text-xs">
                        {linkedBuyerId ? (
                          <div>
                            {canViewBuyers ? (
                              <Link
                                to={`/erp/buyers/${linkedBuyerId}`}
                                className="font-mono text-[11px] font-bold text-blue-700 hover:underline"
                              >
                                {buyerCode}
                              </Link>
                            ) : (
                              <span className="font-mono text-[11px] font-bold text-slate-700">{buyerCode}</span>
                            )}
                            <div className="font-semibold text-slate-900">{buyerDisplayName}</div>
                            {s.buyerLocationSnapshot && <div className="text-[11px] text-slate-500">{s.buyerLocationSnapshot}</div>}
                          </div>
                        ) : (
                          <div>
                            <div className="font-semibold text-slate-800">{buyerDisplayName || 'Unlinked'}</div>
                            {s.buyerPhone && <div className="text-[11px] font-mono text-slate-500">{s.buyerPhone}</div>}
                            {buyerDisplayName && <span className="text-[10px] text-slate-400">Historical entry</span>}
                          </div>
                        )}
                      </td>
                      <td className="text-xs text-right">
                        <div className="font-semibold">{formatIndianNumber(s.weightKg)} kg</div>
                        <div className="text-[11px] text-slate-500">
                          Count: {s.countPerKg != null ? formatIndianNumber(s.countPerKg) : '—'}
                        </div>
                      </td>
                      <td className="text-xs text-right">
                        <div>{formatINRFromPair(s.ratePerKgPaise, s.ratePerKg)}/kg</div>
                        <div className="font-bold text-slate-900">{formatINRFromPair(s.grossValuePaise, s.grossValue)}</div>
                      </td>
                      <td className="text-xs text-right">
                        <div className="font-semibold text-blue-900">
                          {formatINRFromPair(s.netPayableToFarmerPaise, s.netPayableToFarmer)}
                        </div>
                        <div className="text-[11px] text-emerald-700">
                          Cr: {formatINRFromPair(s.creditDeductedPaise, s.creditDeducted)}
                        </div>
                      </td>
                      <td>
                        <div className="space-y-0.5">
                          <ErpStatusBadge status={s.status} />
                          <div>
                            {s.shopAuthorizedToHandleProceeds === false ? (
                              <span className="text-[10px] font-semibold text-rose-700">Proceeds Unauth</span>
                            ) : (
                              <span className="text-[10px] font-semibold text-emerald-700">Authorized</span>
                            )}
                          </div>
                        </div>
                      </td>
                      <td className="text-right no-print">
                        <div className="inline-flex flex-wrap items-center justify-end gap-1">
                          <button type="button" onClick={() => void openDetailModal(s)} className="erp-btn-secondary py-1 px-2 text-xs">
                            <Eye size={13} /> Details
                          </button>
                          {canReview && s.status === 'draft' && (
                            <button
                              type="button"
                              onClick={() => {
                                setApproveModal(s);
                                setApprovePayoutMethod((s.payoutMethod && s.payoutMethod !== 'Pending' ? s.payoutMethod : 'Bank') as any);
                                setApprovePayoutRef('');
                                setApproveAuthorized(s.shopAuthorizedToHandleProceeds === true);
                                setApproveCloseCulture(false);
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
                  );
                })}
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
                <th>Type / Buyer</th>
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
                  <td className="font-semibold text-xs">{d.farmerName || d.farmerId}</td>
                  <td className="text-xs">
                    <div>{formatHarvestTypeLabel(d.settlementType)}</div>
                    {d.buyerName && <div className="text-[11px] text-slate-500">{d.buyerCodeSnapshot ? `${d.buyerCodeSnapshot} · ` : ''}{d.buyerName}</div>}
                  </td>
                  <td className="text-xs">{d.pondId || 'Optional / Not Specified'}</td>
                  <td className="font-semibold text-xs">{formatIndianNumber(d.weightKg)} kg</td>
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
        subtitle="Pond optional • Parcel or Final Harvest • Registered Active Buyer • Medicine vs Feed credit context without double-counting"
        size="xl"
      >
        <form onSubmit={handleCreate} className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Shop Farmer *</label>
              <select
                required
                data-testid="harvest-farmer-select"
                value={farmerId}
                onChange={(e) => {
                  setFarmerId(e.target.value);
                  setCultureId('');
                }}
                className="erp-input"
              >
                <option value="">Select farmer...</option>
                {farmers.map((f) => (
                  <option key={f._id} value={f._id}>
                    {f.name} ({f.village || f.phoneNumber})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Culture Cycle *</label>
              <select
                required
                data-testid="harvest-culture-select"
                value={cultureId}
                onChange={(e) => setCultureId(e.target.value)}
                disabled={!farmerId}
                className="erp-input"
              >
                <option value="">{farmerId ? 'Select eligible culture cycle...' : 'Select farmer first'}</option>
                {farmerCultures.map((c) => (
                  <option key={c._id} value={c._id}>
                    {c.cultureId} — {c.cropType} ({c.status})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Harvest Type *</label>
              <select
                data-testid="harvest-type-select"
                value={settlementType}
                onChange={(e) => {
                  const nextType = e.target.value as 'partial' | 'final';
                  setSettlementType(nextType);
                  if (nextType !== 'final') setCloseCulture(false);
                }}
                className="erp-input"
              >
                <option value="partial">Parcel Harvest</option>
                <option value="final">Final Harvest</option>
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
                    <p className="text-slate-500">Repayments &amp; Returns (Context)</p>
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

          {/* Registered Active Buyer Selection (Phase 2) */}
          <div className="p-3.5 rounded-lg border border-blue-200 bg-blue-50/40 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-bold uppercase text-blue-950 flex items-center gap-1.5">
                <UserCheck size={14} /> Registered Buyer Selection (Active Buyers Only) *
              </span>
              {canViewBuyers && (
                <Link to="/erp/buyers" className="text-xs font-semibold text-blue-700 hover:underline">
                  Buyer not registered? Add in Buyer Management →
                </Link>
              )}
            </div>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">Filter Active Buyers</label>
                <div className="relative">
                  <Search size={13} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
                  <input
                    type="text"
                    value={buyerSearchQuery}
                    onChange={(e) => setBuyerSearchQuery(e.target.value)}
                    placeholder="Code, name, company, mobile or location..."
                    style={{ paddingLeft: '2.1rem' }}
                    className="erp-input text-xs"
                  />
                </div>
              </div>
              <div className="md:col-span-2">
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">Select Registered Buyer *</label>
                <select
                  required
                  data-testid="harvest-buyer-select"
                  value={selectedBuyerId}
                  onChange={(e) => handleSelectBuyer(e.target.value)}
                  className="erp-input text-xs"
                >
                  <option value="">Select active registered buyer ({filteredActiveBuyers.length} available)...</option>
                  {filteredActiveBuyers.map((b) => (
                    <option key={b._id} value={b._id}>
                      {b.buyerCode} — {b.buyerName}
                      {b.companyName ? ` (${b.companyName})` : ''} · {b.mobileNumber}
                      {b.location ? ` · ${b.location}` : ''}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {selectedBuyer && (
              <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5 bg-white border border-blue-100 rounded p-2.5 text-xs">
                <div>
                  <span className="text-[10px] uppercase text-slate-500 block">Buyer Code</span>
                  <strong className="font-mono text-blue-900">{selectedBuyer.buyerCode}</strong>
                </div>
                <div>
                  <span className="text-[10px] uppercase text-slate-500 block">Buyer / Company</span>
                  <strong className="text-slate-900">{selectedBuyer.buyerName}</strong>
                  {selectedBuyer.companyName && <p className="text-[11px] text-slate-500">{selectedBuyer.companyName}</p>}
                </div>
                <div>
                  <span className="text-[10px] uppercase text-slate-500 block">Mobile</span>
                  <span className="font-mono text-slate-800">{selectedBuyer.mobileNumber}</span>
                </div>
                <div>
                  <span className="text-[10px] uppercase text-slate-500 block">Location</span>
                  <span className="text-slate-800">{selectedBuyer.location || '—'}</span>
                </div>
                {isFinancial ? (
                  <div>
                    <span className="text-[10px] uppercase text-slate-500 block">Default Terms</span>
                    <strong className="text-slate-900">{buyerDefaultCommissionPct}% comm · {selectedBuyer.paymentDueDays ?? 0}d due</strong>
                  </div>
                ) : (
                  <div className="flex items-center gap-1 text-[11px] text-amber-800">
                    <Lock size={12} /> Commission Terms Confidential
                  </div>
                )}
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
              <input type="number" step="1" min="0" value={countPerKg} onChange={(e) => setCountPerKg(e.target.value)} className="erp-input" placeholder="e.g. 40" />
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

          {/* Commission Handling (Authorized Finance Only + Buyer-Paid Conflict Guard) */}
          {isFinancial ? (
            <div className="p-3.5 rounded-lg border border-slate-200 bg-slate-50 space-y-2.5 text-xs">
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3 items-start">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    Applied Commission % {selectedBuyer ? `(Buyer Default: ${buyerDefaultCommissionPct}%)` : ''}
                  </label>
                  <input
                    type="number"
                    data-testid="harvest-commission-input"
                    step="0.01"
                    min="0"
                    max="100"
                    value={commissionPercent}
                    onChange={(e) => {
                      const val = e.target.value;
                      setCommissionPercent(val);
                      if (Number(val || 0) > 0) setSettleImmediately(false);
                    }}
                    className="erp-input"
                  />
                </div>
                {isCommissionOverridden && (
                  <div className="md:col-span-2">
                    <label className="block font-semibold text-amber-900 mb-1">
                      Commission Override Reason * (Override: {buyerDefaultCommissionPct}% → {commissionPercent}%)
                    </label>
                    <input
                      required
                      data-testid="harvest-commission-reason-input"
                      value={commissionOverrideReason}
                      onChange={(e) => setCommissionOverrideReason(e.target.value)}
                      placeholder="Explain why buyer default commission % is overridden for this harvest"
                      className="erp-input"
                    />
                  </div>
                )}
              </div>

              {hasCommissionConflict && (
                <div className="flex items-start gap-2 text-xs text-rose-900 bg-rose-50 border border-rose-200 rounded p-2.5">
                  <AlertTriangle size={15} className="shrink-0 mt-0.5 text-rose-700" />
                  <span>
                    <strong>Buyer-Paid Commission Calculation Blocker:</strong> Current settlement math deducts commission (
                    {commissionPercent}%, {formatINR(Math.round((previewCalc.gross * Number(commissionPercent || 0))) / 100)}) from the farmer&apos;s harvest proceeds, which conflicts with buyer-paid commission requirements. Financial settlement (<code>Settle Immediately</code> / <code>Approve &amp; Post Ledger</code>) is blocked until owner approves the corrected calculation. Save as <strong>Draft</strong> to preserve linked buyer and commission override snapshots safely.
                  </span>
                </div>
              )}
            </div>
          ) : (
            <div className="p-3 rounded-lg border border-amber-200 bg-amber-50/70 text-xs text-amber-900 flex items-center gap-2">
              <Lock size={14} className="shrink-0" />
              <span>
                Buyer commission rate and payment terms are resolved confidentially on the server from Buyer Master. Commission visibility and overrides are restricted to Authorized Finance roles.
              </span>
            </div>
          )}

          {/* Proceeds Authorization (Unchecked by Default) */}
          <div className="p-3 rounded-lg border border-slate-200 bg-slate-50 space-y-2">
            <label className="flex items-center gap-2 text-xs font-bold text-slate-900 cursor-pointer">
              <input
                type="checkbox"
                data-testid="shop-authorized-checkbox"
                checked={shopAuthorized}
                onChange={(e) => {
                  const checked = e.target.checked;
                  setShopAuthorized(checked);
                  if (!checked) {
                    setExpenses([]);
                    setCreditDeducted('0');
                    setSettleImmediately(false);
                  }
                }}
              />
              Shop is explicitly authorized by farmer &amp; buyer to handle harvest proceeds (`shopAuthorizedToHandleProceeds`)
            </label>
            {!shopAuthorized && (
              <div className="flex items-start gap-2 text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded p-2">
                <ShieldAlert size={15} className="shrink-0 mt-0.5" />
                <span>
                  Unchecked by default for financial safety. Draft harvest entries can be saved without posting ledger transactions. Expenses, credit deduction, and financial settlement require explicit authorization.
                </span>
              </div>
            )}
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
              <select
                value={payoutMethod}
                disabled={!settleImmediately}
                onChange={(e) => setPayoutMethod(e.target.value as any)}
                className="erp-input"
              >
                <option value="Bank">Bank</option>
                <option value="UPI">UPI</option>
                <option value="Cash">Cash</option>
                <option value="Credit Adjustment">Credit Adjustment Only</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Payout / UTR Reference</label>
              <input value={payoutReference} disabled={!settleImmediately} onChange={(e) => setPayoutReference(e.target.value)} className="erp-input" />
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 p-3 rounded-lg bg-slate-900 text-white text-xs">
            <div>
              <p className="text-slate-300">Gross Value</p>
              <p className="text-sm font-bold">{formatINR(previewCalc.gross)}</p>
            </div>
            <div>
              <p className="text-slate-300">{isFinancial ? 'Legacy Charges (Comm + Exp)' : 'Handling Expenses'}</p>
              <p className="text-sm font-bold">{formatINR(isFinancial ? previewCalc.commAmt + previewCalc.expTotal : previewCalc.expTotal)}</p>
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
            <label
              className={`flex items-center gap-2 font-semibold ${
                shopAuthorized && !hasCommissionConflict ? 'text-slate-800 cursor-pointer' : 'text-slate-400 cursor-not-allowed'
              }`}
            >
              <input
                type="checkbox"
                data-testid="settle-immediately-checkbox"
                disabled={!shopAuthorized || hasCommissionConflict}
                checked={settleImmediately}
                onChange={(e) => {
                  setSettleImmediately(e.target.checked);
                  if (!e.target.checked) setCloseCulture(false);
                }}
              />
              Settle immediately (disabled by default; requires authorization &amp; 0% commission conflict)
            </label>
            {settlementType === 'final' && settleImmediately && cultureId && canManageCultures && (
              <label className="flex items-center gap-2 font-semibold text-slate-800 cursor-pointer">
                <input
                  type="checkbox"
                  checked={closeCulture}
                  onChange={(e) => setCloseCulture(e.target.checked)}
                />
                Separately confirm closing linked Culture Cycle after final settlement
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
              data-testid="submit-harvest-btn"
              disabled={
                saving ||
                !farmerId ||
                !cultureId ||
                !selectedBuyerId ||
                Number(weightKg) <= 0 ||
                previewCalc.overMax ||
                previewCalc.chargesExceedGross
              }
              className="erp-btn-primary"
            >
              {saving ? 'Saving...' : settleImmediately ? 'Create & Settle Harvest' : 'Save Harvest Draft'}
            </button>
          </div>
        </form>
      </ErpModal>

      {/* Harvest Settlement Detail Modal */}
      <ErpModal
        open={Boolean(detailModal)}
        onClose={() => setDetailModal(null)}
        title={`Harvest Details — ${detailModal?.settlementNumber || ''}`}
        subtitle={`${formatHarvestTypeLabel(detailModal?.settlementType)} • ${detailModal?.status?.toUpperCase() || ''}`}
        size="lg"
      >
        {detailModal && (
          <div className="space-y-4 text-xs">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="p-3 rounded-lg border border-slate-200 bg-slate-50/70 space-y-1">
                <p className="font-bold uppercase text-slate-500 text-[10px]">Farmer &amp; Culture Cycle</p>
                <p className="font-semibold text-slate-900 text-sm">{detailModal.farmerId?.name || detailModal.farmerName}</p>
                <p className="font-mono text-slate-700">Culture: {detailModal.cultureId?.cultureId || 'Historical (No Cycle Linked)'}</p>
                <p>Harvest Date: {formatDateDMY(detailModal.harvestDate || detailModal.createdAt)}</p>
                <p>Type: <strong>{formatHarvestTypeLabel(detailModal.settlementType)}</strong></p>
              </div>
              <div className="p-3 rounded-lg border border-blue-200 bg-blue-50/40 space-y-1">
                <p className="font-bold uppercase text-blue-900 text-[10px]">Buyer Snapshot</p>
                {detailModal.buyerId ? (
                  <>
                    <p className="font-mono font-bold text-blue-900">
                      {detailModal.buyerCodeSnapshot || detailModal.buyerId?.buyerCode}
                    </p>
                    <p className="font-semibold text-slate-900 text-sm">{detailModal.buyerName}</p>
                    {detailModal.buyerCompanyNameSnapshot && <p className="text-slate-600">{detailModal.buyerCompanyNameSnapshot}</p>}
                    <p className="font-mono text-slate-700">{detailModal.buyerPhone}</p>
                    {detailModal.buyerLocationSnapshot && <p className="text-slate-600">{detailModal.buyerLocationSnapshot}</p>}
                    {canViewBuyers && (
                      <Link
                        to={`/erp/buyers/${detailModal.buyerId?._id || detailModal.buyerId}`}
                        className="inline-block font-semibold text-blue-700 hover:underline pt-1"
                      >
                        Open Buyer Details →
                      </Link>
                    )}
                  </>
                ) : (
                  <>
                    <p className="font-semibold text-slate-900">{detailModal.buyerName || 'Historical / Free-text'}</p>
                    {detailModal.buyerPhone && <p className="font-mono text-slate-600">{detailModal.buyerPhone}</p>}
                  </>
                )}
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 p-3 rounded-lg border border-slate-200 bg-white">
              <div><span className="text-slate-500 block">Count (/kg)</span><strong>{detailModal.countPerKg ?? '—'}</strong></div>
              <div><span className="text-slate-500 block">Weight</span><strong>{formatIndianNumber(detailModal.weightKg)} kg</strong></div>
              <div><span className="text-slate-500 block">Rate (/kg)</span><strong>{formatINRFromPair(detailModal.ratePerKgPaise, detailModal.ratePerKg)}</strong></div>
              <div><span className="text-slate-500 block">Gross Value</span><strong className="text-blue-950">{formatINRFromPair(detailModal.grossValuePaise, detailModal.grossValue)}</strong></div>
            </div>

            {isFinancial && !detailModal.commissionRestricted && (
              <div className="p-3 rounded-lg border border-amber-200 bg-amber-50/50 space-y-1">
                <p className="font-bold uppercase text-amber-900 text-[10px]">Commission Snapshot Audit (Finance Only)</p>
                <div className="flex flex-wrap gap-4">
                  <span>Buyer Default Snapshot: <strong>{detailModal.defaultCommissionPercentSnapshot ?? 0}%</strong></span>
                  <span>Applied Commission: <strong>{detailModal.appliedCommissionPercent ?? detailModal.commissionPercent ?? 0}%</strong></span>
                  <span>Payment Due Days Snapshot: <strong>{detailModal.paymentDueDaysSnapshot ?? 0} days</strong></span>
                </div>
                {detailModal.commissionOverridden && (
                  <p className="text-amber-900">
                    Override Reason: <strong>{detailModal.commissionOverrideReason}</strong> (by {detailModal.commissionAuthorizedByName || detailModal.commissionAuthorizedBy})
                  </p>
                )}
              </div>
            )}

            <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
              <button type="button" onClick={() => setDetailModal(null)} className="erp-btn-secondary">Close</button>
              <button type="button" onClick={() => { const id = detailModal._id; setDetailModal(null); void openPrintStatement(id); }} className="erp-btn-primary">
                <Printer size={14} /> View Statement
              </button>
            </div>
          </div>
        )}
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
            <div>Harvest Type: <strong>{formatHarvestTypeLabel(approveModal?.settlementType)}</strong></div>
            {approveModal?.buyerName && (
              <div>Buyer: <strong>{approveModal.buyerCodeSnapshot ? `${approveModal.buyerCodeSnapshot} — ` : ''}{approveModal.buyerName}</strong></div>
            )}
            <div>Gross Proceeds: <strong>{formatINRFromPair(approveModal?.grossValuePaise)}</strong></div>
            <div>Credit to Recover: <strong>{formatINRFromPair(approveModal?.creditDeductedPaise)}</strong></div>
            <div>Net Farmer Payout: <strong>{formatINRFromPair(approveModal?.netPayableToFarmerPaise)}</strong></div>
          </div>

          {approveHasCommissionConflict && (
            <div className="flex items-start gap-2 text-xs text-rose-900 bg-rose-50 border border-rose-200 rounded p-2.5">
              <AlertTriangle size={15} className="shrink-0 mt-0.5 text-rose-700" />
              <span>
                <strong>Settlement Blocked:</strong> Buyer commission &gt; 0% currently deducts from Farmer proceeds under legacy math, conflicting with Buyer-paid commission requirements pending owner approval.
              </span>
            </div>
          )}

          {approveModal && approveModal.shopAuthorizedToHandleProceeds !== true && !approveHasCommissionConflict && (
            <label className="flex items-center gap-2 text-xs font-semibold text-slate-800 cursor-pointer">
              <input
                type="checkbox"
                checked={approveAuthorized}
                onChange={(e) => setApproveAuthorized(e.target.checked)}
              />
              Confirm explicit shop proceeds handling authorization before posting settlement
            </label>
          )}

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
          {approveModal?.cultureId && approveModal?.settlementType === 'final' && canManageCultures && (
            <label className="flex items-center gap-2 text-xs font-semibold cursor-pointer">
              <input type="checkbox" checked={approveCloseCulture} onChange={(e) => setApproveCloseCulture(e.target.checked)} />
              Separately confirm closing linked culture cycle on settlement
            </label>
          )}
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setApproveModal(null)} className="erp-btn-secondary">Cancel</button>
            <button
              type="submit"
              disabled={
                saving ||
                approveHasCommissionConflict ||
                (approveModal?.shopAuthorizedToHandleProceeds !== true && !approveAuthorized)
              }
              className="erp-btn-primary"
            >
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
            documentTitle={`HARVEST SETTLEMENT (${statementDoc.harvestTypeLabel?.toUpperCase() || formatHarvestTypeLabel(statementDoc.settlementType).toUpperCase()})`}
            documentNumber={statementDoc.settlementNumber}
            generatedAt={statementDoc.generatedAt}
          >
            <div className="grid grid-cols-2 gap-4 text-xs border-b border-slate-200 pb-3">
              <div>
                <p className="font-bold text-slate-800 uppercase">Farmer &amp; Cycle</p>
                <p className="font-semibold text-sm">{statementDoc.farmer?.name}</p>
                <p>{statementDoc.farmer?.farmerCode} • {statementDoc.farmer?.village || statementDoc.farmer?.phoneNumber}</p>
                <p>Cycle: {statementDoc.culture?.cultureId || 'Standalone / Historical'}</p>
              </div>
              <div className="text-right">
                <p className="font-bold text-slate-800 uppercase">Buyer &amp; Produce</p>
                <p>
                  Buyer: {statementDoc.buyer?.buyerCode ? `${statementDoc.buyer.buyerCode} — ` : ''}
                  {statementDoc.buyer?.buyerName || 'Direct / Unspecified'}
                </p>
                <p>Harvest Date: {formatDateDMY(statementDoc.harvestDate)}</p>
                <p>
                  {statementDoc.produce?.species || 'Aquaculture'}
                  {statementDoc.produce?.countPerKg ? ` · Count ${statementDoc.produce.countPerKg}/kg` : ''} •{' '}
                  {formatIndianNumber(statementDoc.produce?.weightKg)} kg @ {formatINRFromPair(statementDoc.produce?.ratePerKgPaise)}/kg
                </p>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-4 text-xs bg-slate-50 p-3 rounded border border-slate-200">
              <div>
                <p className="font-bold text-slate-800 uppercase mb-1">Credit Breakdown (Informational Context)</p>
                <div className="flex justify-between"><span>Medicine &amp; Health Inputs:</span><span>{formatINRFromPair(statementDoc.creditContext?.medicineTotalPaise)}</span></div>
                <div className="flex justify-between"><span>Feed Inputs:</span><span>{formatINRFromPair(statementDoc.creditContext?.feedTotalPaise)}</span></div>
                <div className="flex justify-between"><span>Other Inputs:</span><span>{formatINRFromPair(statementDoc.creditContext?.otherCategoryTotalPaise)}</span></div>
                <div className="flex justify-between border-t border-slate-200 mt-1 pt-1 font-semibold">
                  <span>Previous Repayments &amp; Returns:</span>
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
                {isFinancial && !statementDoc.deductions?.commissionRestricted && (
                  <div className="flex justify-between">
                    <span>Less Commission ({statementDoc.deductions?.commissionPercent || 0}%):</span>
                    <span>-{formatINRFromPair(statementDoc.deductions?.commissionAmountPaise)}</span>
                  </div>
                )}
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
