import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  AlertTriangle,
  CheckCircle2,
  Edit3,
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

function formatArrangementLabel(type?: string): string {
  if (type === 'FARMER_ARRANGED') return 'Farmer Arranged';
  if (type === 'KAKATIYA_ARRANGED') return 'Kakatiya Arranged';
  return 'Legacy / Unspecified';
}

function formatPaymentArrangementLabel(mode?: string): string {
  if (mode === 'CREDIT_RECOVERY_ONLY') return 'Credit Recovery Only';
  if (mode === 'DIRECT_TO_FARMER') return 'Direct to Farmer';
  if (mode === 'FULL_VIA_KAKATIYA') return 'Full via Kakatiya';
  return 'Standard';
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
  const [arrangementFilter, setArrangementFilter] = useState('');
  const [paymentFilter, setPaymentFilter] = useState('');
  const [buyerFilter, setBuyerFilter] = useState(() => searchParams.get('buyerId') || '');

  // Create / Edit Draft settlement modal (financial safety: no auto ledger posting)
  const [createOpen, setCreateOpen] = useState(false);
  const [editingSettlementId, setEditingSettlementId] = useState<string | null>(null);
  const [editingSettlementNumber, setEditingSettlementNumber] = useState<string>('');
  const [saving, setSaving] = useState(false);
  const [idempotencyKey, setIdempotencyKey] = useState(() => generateIdempotencyKey('harv'));
  const [farmerId, setFarmerId] = useState('');
  const [cultureId, setCultureId] = useState('');
  const [harvestDraftId, setHarvestDraftId] = useState('');
  const [settlementType, setSettlementType] = useState<'partial' | 'final'>('partial');
  const [harvestArrangementType, setHarvestArrangementType] = useState<'KAKATIYA_ARRANGED' | 'FARMER_ARRANGED'>('KAKATIYA_ARRANGED');
  const [farmerBuyerMode, setFarmerBuyerMode] = useState<'external' | 'registered'>('external');
  const [externalBuyerName, setExternalBuyerName] = useState('');
  const [externalBuyerMobile, setExternalBuyerMobile] = useState('');
  const [externalBuyerCompany, setExternalBuyerCompany] = useState('');
  const [externalBuyerLocation, setExternalBuyerLocation] = useState('');
  const [paymentArrangement, setPaymentArrangement] = useState<'FULL_VIA_KAKATIYA' | 'CREDIT_RECOVERY_ONLY' | 'DIRECT_TO_FARMER'>('FULL_VIA_KAKATIYA');
  const [shopAuthorized, setShopAuthorized] = useState(false);
  const [harvestDate, setHarvestDate] = useState(getIstDateKey());
  const [species, setSpecies] = useState('Vannamei');
  const [countPerKg, setCountPerKg] = useState('');
  const [weightKg, setWeightKg] = useState('');
  const [ratePerKg, setRatePerKg] = useState('');
  const [selectedBuyerId, setSelectedBuyerId] = useState('');
  const [buyerSearchQuery, setBuyerSearchQuery] = useState('');
  const [commissionApplicable, setCommissionApplicable] = useState(false);
  const [commissionPercent, setCommissionPercent] = useState('0');
  const [commissionOverrideReason, setCommissionOverrideReason] = useState('');
  const [expenses, setExpenses] = useState<Array<{ description: string; category: string; amount: string }>>([]);
  const [creditDeducted, setCreditDeducted] = useState('');
  const [payoutMethod, setPayoutMethod] = useState<'Bank' | 'Cash' | 'UPI' | 'Credit Adjustment'>('Bank');
  const [payoutReference, setPayoutReference] = useState('');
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
          ...(arrangementFilter ? { harvestArrangementType: arrangementFilter } : {}),
          ...(paymentFilter ? { paymentArrangement: paymentFilter } : {}),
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
  }, [statusFilter, typeFilter, arrangementFilter, paymentFilter, buyerFilter, canViewBuyers]);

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

  const originalApplicableDefaultPct = useMemo(() => {
    if (!isFinancial) return 0;
    if (harvestArrangementType === 'FARMER_ARRANGED') return 0;
    return buyerDefaultCommissionPct;
  }, [isFinancial, harvestArrangementType, buyerDefaultCommissionPct]);

  const effectiveCommissionPct = useMemo(() => {
    if (!isFinancial || !commissionApplicable) return 0;
    return Math.round((Number(commissionPercent) || 0) * 100) / 100;
  }, [isFinancial, commissionApplicable, commissionPercent]);

  const requiresCommissionReason = useMemo(() => {
    if (!isFinancial) return false;
    // Reason is ONLY required when changing or waiving a positive applicable buyer commission agreement (> 0%).
    return originalApplicableDefaultPct > 0 && effectiveCommissionPct !== originalApplicableDefaultPct;
  }, [isFinancial, originalApplicableDefaultPct, effectiveCommissionPct]);

  const farmerCultures = useMemo(() => {
    const base =
      selectedFarmerCultures.length > 0
        ? selectedFarmerCultures
        : cultures.filter(
            (c) => String(c.farmerId?._id || c.farmerId) === farmerId && c.status !== 'cancelled'
          );
    return editingSettlementId ? base : base.filter((c) => c.status === 'active');
  }, [selectedFarmerCultures, cultures, farmerId, editingSettlementId]);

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
        harvestArrangementType,
        commissionApplicable: isFinancial ? commissionApplicable : false,
        commissionPercent: isFinancial && commissionApplicable ? commissionPercent : '0',
        paymentArrangement,
        expenses,
        currentCreditRupees,
        creditDeducted,
      }),
    [
      weightKg,
      ratePerKg,
      shopAuthorized,
      harvestArrangementType,
      isFinancial,
      commissionApplicable,
      commissionPercent,
      paymentArrangement,
      expenses,
      currentCreditRupees,
      creditDeducted,
    ]
  );

  const totalsSummary = useMemo(() => {
    return settlements.reduce(
      (acc, s) => {
        acc.gross += resolveAmountRupees(s.grossValuePaise, s.grossValue);
        acc.proposedRecovery += resolveAmountRupees(s.proposedCreditRecoveryPaise ?? s.creditDeductedPaise, s.creditDeducted);
        acc.toFarmer += resolveAmountRupees(s.expectedBuyerPaymentToFarmerPaise, 0) + resolveAmountRupees(s.expectedKakatiyaPayoutToFarmerPaise ?? s.netPayableToFarmerPaise, s.netPayableToFarmer);
        return acc;
      },
      { gross: 0, proposedRecovery: 0, toFarmer: 0 }
    );
  }, [settlements]);

  const resetCreateForm = useCallback(() => {
    setEditingSettlementId(null);
    setEditingSettlementNumber('');
    setIdempotencyKey(generateIdempotencyKey('harv'));
    setFarmerId('');
    setCultureId('');
    setHarvestDraftId('');
    setSettlementType('partial');
    setHarvestArrangementType('KAKATIYA_ARRANGED');
    setFarmerBuyerMode('external');
    setExternalBuyerName('');
    setExternalBuyerMobile('');
    setExternalBuyerCompany('');
    setExternalBuyerLocation('');
    setPaymentArrangement('FULL_VIA_KAKATIYA');
    setShopAuthorized(false);
    setHarvestDate(getIstDateKey());
    setSpecies('Vannamei');
    setCountPerKg('');
    setWeightKg('');
    setRatePerKg('');
    setSelectedBuyerId('');
    setBuyerSearchQuery('');
    setCommissionApplicable(false);
    setCommissionPercent('0');
    setCommissionOverrideReason('');
    setExpenses([]);
    setCreditDeducted('');
    setPayoutMethod('Bank');
    setPayoutReference('');
    setNotes('');
  }, []);

  const handleArrangementChange = (nextArr: 'KAKATIYA_ARRANGED' | 'FARMER_ARRANGED') => {
    setHarvestArrangementType(nextArr);
    setCommissionOverrideReason('');
    if (nextArr === 'FARMER_ARRANGED') {
      setFarmerBuyerMode(selectedBuyerId ? 'registered' : 'external');
      setCommissionApplicable(false);
      setCommissionPercent('0');
      setPaymentArrangement(currentCreditRupees > 0 ? 'CREDIT_RECOVERY_ONLY' : 'DIRECT_TO_FARMER');
      if (currentCreditRupees === 0) setCreditDeducted('0');
    } else {
      setFarmerBuyerMode('registered');
      setPaymentArrangement('FULL_VIA_KAKATIYA');
      if (selectedBuyer && isFinancial) {
        const defPct = selectedBuyer.defaultCommissionPercent != null ? Number(selectedBuyer.defaultCommissionPercent) : 0;
        setCommissionApplicable(defPct > 0);
        setCommissionPercent(String(defPct));
      } else {
        setCommissionApplicable(false);
        setCommissionPercent('0');
      }
    }
  };

  const handleSelectBuyer = (nextId: string) => {
    setSelectedBuyerId(nextId);
    const match = activeBuyers.find((b) => b._id === nextId);
    if (harvestArrangementType === 'KAKATIYA_ARRANGED' && match && isFinancial) {
      const defPct = match.defaultCommissionPercent != null ? Number(match.defaultCommissionPercent) : 0;
      setCommissionApplicable(defPct > 0);
      setCommissionPercent(String(defPct));
    } else if (harvestArrangementType === 'FARMER_ARRANGED') {
      // Farmer-arranged harvests always default to zero commission
      setCommissionApplicable(false);
      setCommissionPercent('0');
    } else {
      setCommissionApplicable(false);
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
    const arr = draft.harvestArrangementType === 'FARMER_ARRANGED' ? 'FARMER_ARRANGED' : 'KAKATIYA_ARRANGED';
    setHarvestArrangementType(arr);
    setWeightKg(String(draft.weightKg || ''));
    setHarvestDate(draft.date ? getIstDateKey(new Date(draft.date)) : getIstDateKey());
    setNotes(draft.notes || '');
    if (draft.buyerId && activeBuyers.some((b) => b._id === String(draft.buyerId))) {
      const match = activeBuyers.find((b) => b._id === String(draft.buyerId));
      setFarmerBuyerMode('registered');
      setSelectedBuyerId(String(draft.buyerId));
      if (arr === 'KAKATIYA_ARRANGED' && match && isFinancial) {
        const defPct = match.defaultCommissionPercent != null ? Number(match.defaultCommissionPercent) : 0;
        setCommissionApplicable(defPct > 0);
        setCommissionPercent(String(defPct));
      }
    } else if (draft.externalBuyerName || (arr === 'FARMER_ARRANGED' && draft.buyerName)) {
      setFarmerBuyerMode('external');
      setExternalBuyerName(draft.externalBuyerName || draft.buyerName || '');
      setExternalBuyerMobile(draft.externalBuyerMobile || draft.buyerPhone || '');
      setExternalBuyerCompany(draft.externalBuyerCompany || draft.buyerCompanyNameSnapshot || '');
      setExternalBuyerLocation(draft.externalBuyerLocation || draft.buyerLocationSnapshot || '');
    }
    if (draft.paymentArrangement) {
      setPaymentArrangement(draft.paymentArrangement);
    } else if (arr === 'FARMER_ARRANGED') {
      setPaymentArrangement('CREDIT_RECOVERY_ONLY');
    }
    setCreateOpen(true);
  };

  const openEditDraft = async (row: any) => {
    let s = row;
    try {
      s = await shopErpApi.getHarvestSettlement(row._id);
    } catch {
      // use row fallback
    }
    resetCreateForm();
    setEditingSettlementId(String(s._id));
    setEditingSettlementNumber(s.settlementNumber || '');
    setFarmerId(String(s.farmerId?._id || s.farmerId || ''));
    setCultureId(String(s.cultureId?._id || s.cultureId || ''));
    setSettlementType(s.settlementType === 'final' ? 'final' : 'partial');
    const arr: 'KAKATIYA_ARRANGED' | 'FARMER_ARRANGED' =
      s.harvestArrangementType === 'FARMER_ARRANGED' || s.buyerSource === 'external_farmer_buyer'
        ? 'FARMER_ARRANGED'
        : 'KAKATIYA_ARRANGED';
    setHarvestArrangementType(arr);
    const linkedBId = s.buyerId?._id ? String(s.buyerId._id) : s.buyerId ? String(s.buyerId) : '';
    if (linkedBId) {
      setFarmerBuyerMode('registered');
      setSelectedBuyerId(linkedBId);
    } else {
      setFarmerBuyerMode('external');
      setSelectedBuyerId('');
      setExternalBuyerName(s.externalBuyerName || s.buyerName || '');
      setExternalBuyerMobile(s.externalBuyerMobile || s.buyerPhone || '');
      setExternalBuyerCompany(s.externalBuyerCompany || s.buyerCompanyNameSnapshot || '');
      setExternalBuyerLocation(s.externalBuyerLocation || s.buyerLocationSnapshot || '');
    }
    setPaymentArrangement(
      s.paymentArrangement ||
        (arr === 'FARMER_ARRANGED' ? 'CREDIT_RECOVERY_ONLY' : 'FULL_VIA_KAKATIYA')
    );
    setShopAuthorized(Boolean(s.shopAuthorizedToHandleProceeds));
    setHarvestDate(s.harvestDate ? getIstDateKey(new Date(s.harvestDate)) : getIstDateKey());
    setSpecies(s.species || 'Vannamei');
    setCountPerKg(s.countPerKg != null ? String(s.countPerKg) : '');
    setWeightKg(s.weightKg != null ? String(s.weightKg) : '');
    setRatePerKg(
      s.ratePerKgPaise != null ? String(s.ratePerKgPaise / 100) : s.ratePerKg != null ? String(s.ratePerKg) : ''
    );
    if (isFinancial && !s.commissionRestricted) {
      const pct = Number(s.appliedCommissionPercent ?? s.commissionPercent ?? 0);
      setCommissionApplicable(Boolean(s.commissionApplicable ?? pct > 0));
      setCommissionPercent(String(pct));
      setCommissionOverrideReason(s.commissionOverrideReason || '');
    }
    setExpenses(
      Array.isArray(s.authorizedExpenses)
        ? s.authorizedExpenses.map((ex: any) => ({
            description: ex.description || '',
            category: ex.category || 'handling',
            amount: String(resolveAmountRupees(ex.amountPaise, ex.amount)),
          }))
        : []
    );
    const recRupees = resolveAmountRupees(s.proposedCreditRecoveryPaise ?? s.creditDeductedPaise, s.creditDeducted);
    setCreditDeducted(recRupees > 0 ? String(recRupees) : '0');
    setNotes(s.notes || '');
    setCreateOpen(true);
  };

  const hasValidBuyerForSubmit =
    harvestArrangementType === 'KAKATIYA_ARRANGED'
      ? Boolean(selectedBuyerId)
      : farmerBuyerMode === 'registered'
        ? Boolean(selectedBuyerId)
        : Boolean(externalBuyerName.trim());

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!farmerId || !cultureId || !hasValidBuyerForSubmit || Number(weightKg) <= 0) return;
    if (requiresCommissionReason && !commissionOverrideReason.trim()) {
      setError('Commission override or waiver reason is required when changing a registered buyer agreement %.');
      return;
    }
    setSaving(true);
    setError(null);
    setSuccess(null);
    try {
      const useRegisteredBuyer = harvestArrangementType === 'KAKATIYA_ARRANGED' || farmerBuyerMode === 'registered';
      const recAmount = paymentArrangement === 'DIRECT_TO_FARMER' ? 0 : Math.max(0, Number(creditDeducted) || 0);
      const payload: Record<string, any> = {
        farmerId,
        cultureId,
        harvestArrangementType,
        paymentArrangement,
        buyerId: useRegisteredBuyer ? selectedBuyerId : null,
        ...(!useRegisteredBuyer
          ? {
              externalBuyerName: externalBuyerName.trim(),
              externalBuyerMobile: externalBuyerMobile.trim() || undefined,
              externalBuyerCompany: externalBuyerCompany.trim() || undefined,
              externalBuyerLocation: externalBuyerLocation.trim() || undefined,
            }
          : {}),
        ...(harvestDraftId && !editingSettlementId ? { harvestDraftId } : {}),
        settlementType,
        shopAuthorizedToHandleProceeds: shopAuthorized || recAmount > 0,
        harvestDate,
        species: species.trim() || undefined,
        countPerKg: countPerKg ? Number(countPerKg) : undefined,
        weightKg: Number(weightKg),
        ratePerKg: Number(ratePerKg) || 0,
        authorizedExpenses: expenses
          .filter((x) => x.description.trim() && Number(x.amount) > 0)
          .map((x) => ({
            description: x.description.trim(),
            category: x.category || 'handling',
            amount: Number(x.amount),
          })),
        proposedCreditRecovery: recAmount,
        creditDeducted: recAmount,
        payoutMethod: 'Pending',
        payoutReference: payoutReference.trim() || undefined,
        settleImmediately: false,
        notes: notes.trim() || undefined,
      };

      if (isFinancial) {
        payload.commissionApplicable = commissionApplicable;
        payload.commissionPercent = commissionApplicable ? Number(commissionPercent || 0) : 0;
        if (commissionOverrideReason.trim()) {
          payload.commissionOverrideReason = commissionOverrideReason.trim();
        }
      }

      if (editingSettlementId) {
        const updated = await shopErpApi.updateHarvestSettlementDraft(editingSettlementId, payload);
        setCreateOpen(false);
        setSuccess(`Harvest Draft ${updated.settlementNumber || ''} recalculated safely without ledger mutation.`);
      } else {
        const created = await shopErpApi.createHarvestSettlement(payload, idempotencyKey);
        setCreateOpen(false);
        setSuccess(`Harvest Draft ${created.settlementNumber || ''} (${created.status}) saved safely.`);
      }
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

  const approveLockedPhase2A = Boolean(
    approveModal?.harvestArrangementType ||
      approveModal?.paymentArrangement ||
      approveModal?.buyerId ||
      approveModal?.buyerSource === 'external_farmer_buyer'
  );

  return (
    <div className="space-y-5">
      <ErpPageHeader
        title="Harvest Settlements & Drafts"
        subtitle="Kakatiya Arranged & Farmer Arranged harvests • Conditional Buyer Master or external snapshots • Optional buyer-paid commission • Payment separation without premature ledger posting"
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
                <Plus size={15} /> New Harvest Entry
              </button>
            )}
          </>
        }
      />

      {error && <ErpErrorBanner message={error} onRetry={() => void loadAll()} onDismiss={() => setError(null)} />}
      {success && <ErpSuccessBanner message={success} onDismiss={() => setSuccess(null)} />}

      <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
        <ErpKpiCard label="Total Harvests" value={settlements.length} sublabel="Parcel & Final entries" tone="royal" icon={<Wheat size={18} />} />
        <ErpKpiCard label="Gross Harvest Value" value={formatINR(totalsSummary.gross)} sublabel="Farmer harvest value" tone="slate" />
        <ErpKpiCard label="Proposed Credit Recovery" value={formatINR(totalsSummary.proposedRecovery)} sublabel="Pending verified receipt" tone="emerald" />
        <ErpKpiCard
          label="Pending Draft Submissions"
          value={drafts.filter((d) => d.status === 'draft').length}
          sublabel="Awaiting review/conversion"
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
              value={arrangementFilter}
              onChange={(e) => setArrangementFilter(e.target.value)}
              aria-label="Filter by harvest arrangement"
              className="erp-input w-auto text-xs"
            >
              <option value="">All Arrangements</option>
              <option value="KAKATIYA_ARRANGED">Kakatiya Arranged</option>
              <option value="FARMER_ARRANGED">Farmer Arranged</option>
            </select>
            <select
              value={paymentFilter}
              onChange={(e) => setPaymentFilter(e.target.value)}
              aria-label="Filter by payment arrangement"
              className="erp-input w-auto text-xs"
            >
              <option value="">All Payment Modes</option>
              <option value="FULL_VIA_KAKATIYA">Full via Kakatiya</option>
              <option value="CREDIT_RECOVERY_ONLY">Credit Recovery Only</option>
              <option value="DIRECT_TO_FARMER">Direct to Farmer</option>
            </select>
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
            {(statusFilter || typeFilter || buyerFilter || arrangementFilter || paymentFilter) && (
              <button
                type="button"
                onClick={() => {
                  setStatusFilter('');
                  setTypeFilter('');
                  setBuyerFilter('');
                  setArrangementFilter('');
                  setPaymentFilter('');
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
                  <th>Arrangement &amp; Buyer</th>
                  <th className="text-right">Count / Weight</th>
                  <th className="text-right">Gross / Obligation</th>
                  <th className="text-right">Payment Split</th>
                  <th>Status</th>
                  <th className="text-right no-print">Actions</th>
                </tr>
              </thead>
              <tbody>
                {settlements.map((s) => {
                  const linkedBuyerId = s.buyerId?._id ? String(s.buyerId._id) : s.buyerId ? String(s.buyerId) : '';
                  const buyerCode = s.buyerCodeSnapshot || s.buyerId?.buyerCode;
                  const buyerDisplayName = s.buyerName || s.buyerId?.buyerName || s.externalBuyerName;
                  const isExternal = s.buyerSource === 'external_farmer_buyer' && !linkedBuyerId;
                  return (
                    <tr key={s._id}>
                      <td className="font-mono text-xs font-bold text-blue-900">
                        <div>{s.settlementNumber}</div>
                        <div className="mt-0.5 font-sans flex flex-wrap gap-1">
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
                        <div className="mb-0.5">
                          <span
                            className={`inline-block px-1.5 py-0.5 rounded text-[10px] font-semibold ${
                              s.harvestArrangementType === 'FARMER_ARRANGED'
                                ? 'bg-amber-100 text-amber-900'
                                : 'bg-blue-100 text-blue-900'
                            }`}
                          >
                            {formatArrangementLabel(s.harvestArrangementType)}
                          </span>
                        </div>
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
                        ) : isExternal ? (
                          <div>
                            <div className="font-semibold text-slate-900">{buyerDisplayName}</div>
                            <div className="text-[10px] text-amber-800">
                              External Buyer{s.externalBuyerCompany ? ` · ${s.externalBuyerCompany}` : ''}
                              {s.externalBuyerMobile ? ` · ${s.externalBuyerMobile}` : ''}
                            </div>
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
                        <div className="font-bold text-slate-900">{formatINRFromPair(s.grossValuePaise, s.grossValue)}</div>
                        <div className="text-[11px] text-slate-500">{formatINRFromPair(s.ratePerKgPaise, s.ratePerKg)}/kg</div>
                        {isFinancial && !s.commissionRestricted && (
                          <div className="text-[10px] text-blue-800">
                            Oblig: {formatINRFromPair(s.totalBuyerObligationPaise ?? s.grossValuePaise)}
                            {Number(s.buyerCommissionPaise ?? s.commissionAmountPaise ?? 0) > 0
                              ? ` (+${s.appliedCommissionPercent ?? s.commissionPercent}% Comm)`
                              : ' (0% Comm)'}
                          </div>
                        )}
                      </td>
                      <td className="text-xs text-right">
                        <div className="text-[10px] font-semibold text-slate-600">{formatPaymentArrangementLabel(s.paymentArrangement)}</div>
                        <div className="text-[11px] text-emerald-700">
                          Recovery: {formatINRFromPair(s.proposedCreditRecoveryPaise ?? s.creditDeductedPaise, s.creditDeducted)}
                        </div>
                        <div className="font-semibold text-blue-900">
                          To Farmer: {formatINR(resolveAmountRupees(s.expectedBuyerPaymentToFarmerPaise, 0) + resolveAmountRupees(s.expectedKakatiyaPayoutToFarmerPaise ?? s.netPayableToFarmerPaise, s.netPayableToFarmer))}
                        </div>
                      </td>
                      <td>
                        <div className="space-y-0.5">
                          <ErpStatusBadge status={s.status} />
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
                              data-testid={`edit-draft-${s.settlementNumber}`}
                              onClick={() => void openEditDraft(s)}
                              className="erp-btn-secondary py-1 px-2 text-xs text-blue-800 border-blue-200"
                            >
                              <Edit3 size={13} /> Edit Draft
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

      {/* Create / Edit Harvest Draft Modal */}
      <ErpModal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title={
          editingSettlementId
            ? `Edit & Recalculate Harvest Draft — ${editingSettlementNumber}`
            : 'Create Harvest Draft (Phase 2A)'
        }
        subtitle="Kakatiya Arranged or Farmer Arranged • Optional Buyer-Paid Commission • Payment Arrangement & Separation"
        size="xl"
      >
        <form onSubmit={handleCreate} className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Shop Farmer *</label>
              <select
                required
                disabled={Boolean(editingSettlementId)}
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
                onChange={(e) => setSettlementType(e.target.value as 'partial' | 'final')}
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
                    <p className="text-slate-500">Repayments &amp; Returns</p>
                    <p className="font-bold text-emerald-700">
                      {formatINR(
                        resolveAmountRupees(selectedCultureSummary.totals?.totalPaidPaise, selectedCultureSummary.totals?.totalPaid) +
                          resolveAmountRupees(selectedCultureSummary.totals?.totalReturnsPaise, selectedCultureSummary.totals?.totalReturns)
                      )}
                    </p>
                  </div>
                  <div>
                    <p className="text-slate-500">Credit Safeguarding &amp; Breakdown</p>
                    <p className="font-semibold text-blue-900">Computed without double-counting; debt stays untouched until payment verification</p>
                  </div>
                </>
              ) : (
                <div className="col-span-3 flex items-center text-slate-600">
                  Farmer credit debt remains untouched until an actual verified buyer payment is allocated in Phase 3.{' '}
                  <Link to={`/erp/farmers/${farmerId}`} className="text-blue-700 underline ml-1">View Farmer Profile</Link>
                </div>
              )}
            </div>
          )}

          {/* Arrangement Type Selector (Phase 2A) */}
          <div className="p-3.5 rounded-lg border border-blue-200 bg-blue-50/40 space-y-3">
            <div>
              <span className="text-xs font-bold uppercase text-blue-950 block mb-2">
                1. Harvest Arrangement Type *
              </span>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <button
                  type="button"
                  data-testid="arrangement-kakatiya-btn"
                  onClick={() => handleArrangementChange('KAKATIYA_ARRANGED')}
                  className={`text-left p-2.5 rounded-lg border text-xs transition ${
                    harvestArrangementType === 'KAKATIYA_ARRANGED'
                      ? 'bg-blue-900 text-white border-blue-900'
                      : 'bg-white text-slate-800 border-slate-300 hover:border-blue-400'
                  }`}
                >
                  <div className="font-bold">Kakatiya Arranged</div>
                  <div className={`text-[11px] mt-0.5 ${harvestArrangementType === 'KAKATIYA_ARRANGED' ? 'text-blue-100' : 'text-slate-500'}`}>
                    Select active registered Buyer Master &amp; load buyer&apos;s agreed commission % (optional).
                  </div>
                </button>
                <button
                  type="button"
                  data-testid="arrangement-farmer-btn"
                  onClick={() => handleArrangementChange('FARMER_ARRANGED')}
                  className={`text-left p-2.5 rounded-lg border text-xs transition ${
                    harvestArrangementType === 'FARMER_ARRANGED'
                      ? 'bg-amber-600 text-white border-amber-600'
                      : 'bg-white text-slate-800 border-slate-300 hover:border-amber-400'
                  }`}
                >
                  <div className="font-bold">Farmer Arranged</div>
                  <div className={`text-[11px] mt-0.5 ${harvestArrangementType === 'FARMER_ARRANGED' ? 'text-amber-50' : 'text-slate-500'}`}>
                    Registered OR external buyer snapshot (never forces Buyer Master registration) · 0% default commission.
                  </div>
                </button>
              </div>
            </div>

            {harvestArrangementType === 'FARMER_ARRANGED' && (
              <div className="flex flex-wrap items-center gap-3 pt-1 text-xs">
                <span className="font-semibold text-slate-700">Buyer Source:</span>
                <label className="flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="radio"
                    name="farmerBuyerMode"
                    data-testid="buyer-mode-external"
                    checked={farmerBuyerMode === 'external'}
                    onChange={() => {
                      setFarmerBuyerMode('external');
                      setSelectedBuyerId('');
                      setCommissionApplicable(false);
                      setCommissionPercent('0');
                    }}
                  />
                  External Buyer (Harvest-level snapshot only)
                </label>
                <label className="flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="radio"
                    name="farmerBuyerMode"
                    data-testid="buyer-mode-registered"
                    checked={farmerBuyerMode === 'registered'}
                    onChange={() => {
                      setFarmerBuyerMode('registered');
                      setCommissionApplicable(false);
                      setCommissionPercent('0');
                    }}
                  />
                  Registered Buyer from Master (Optional)
                </label>
              </div>
            )}

            {harvestArrangementType === 'KAKATIYA_ARRANGED' || farmerBuyerMode === 'registered' ? (
              <div className="space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-bold uppercase text-blue-950 flex items-center gap-1.5">
                    <UserCheck size={14} /> Registered Buyer Selection (Active Buyers Only) *
                  </span>
                  {canViewBuyers && (
                    <Link to="/erp/buyers" className="text-xs font-semibold text-blue-700 hover:underline">
                      Add Registered Buyer in Buyer Management →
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
                        placeholder="Code, name, company, mobile..."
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
                        <span className="text-[10px] uppercase text-slate-500 block">Buyer Master Terms</span>
                        <strong className="text-slate-900">
                          {harvestArrangementType === 'FARMER_ARRANGED' ? '0% default (Farmer Arranged)' : `${buyerDefaultCommissionPct}% comm`} · {selectedBuyer.paymentDueDays ?? 0}d
                        </strong>
                      </div>
                    ) : (
                      <div className="flex items-center gap-1 text-[11px] text-amber-800">
                        <Lock size={12} /> Commission Terms Confidential
                      </div>
                    )}
                  </div>
                )}
              </div>
            ) : (
              <div className="space-y-2.5 bg-white border border-amber-200 rounded-lg p-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-amber-950">External Buyer Details (Snapshot Only)</span>
                  <span className="text-[11px] text-slate-500">Does NOT create a Buyer Master record</span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-4 gap-2.5">
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-700 mb-1">External Buyer Name *</label>
                    <input
                      required
                      data-testid="external-buyer-name-input"
                      value={externalBuyerName}
                      onChange={(e) => setExternalBuyerName(e.target.value)}
                      placeholder="e.g. Godavari Traders"
                      className="erp-input text-xs"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-700 mb-1">Mobile Number</label>
                    <input
                      data-testid="external-buyer-mobile-input"
                      value={externalBuyerMobile}
                      onChange={(e) => setExternalBuyerMobile(e.target.value)}
                      placeholder="10-digit mobile"
                      className="erp-input text-xs"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-700 mb-1">Company / Trading Name</label>
                    <input
                      data-testid="external-buyer-company-input"
                      value={externalBuyerCompany}
                      onChange={(e) => setExternalBuyerCompany(e.target.value)}
                      placeholder="Optional company"
                      className="erp-input text-xs"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-700 mb-1">Location / Market</label>
                    <input
                      data-testid="external-buyer-location-input"
                      value={externalBuyerLocation}
                      onChange={(e) => setExternalBuyerLocation(e.target.value)}
                      placeholder="Optional village / town"
                      className="erp-input text-xs"
                    />
                  </div>
                </div>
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

          {/* Optional Buyer-Paid Commission (Authorized Finance Only) */}
          {isFinancial ? (
            <div className="p-3.5 rounded-lg border border-slate-200 bg-slate-50 space-y-2.5 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label className="flex items-center gap-2 font-bold text-slate-900 cursor-pointer">
                  <input
                    type="checkbox"
                    data-testid="commission-applicable-checkbox"
                    checked={commissionApplicable}
                    onChange={(e) => {
                      const next = e.target.checked;
                      setCommissionApplicable(next);
                      if (!next) {
                        setCommissionPercent('0');
                      } else if (originalApplicableDefaultPct > 0 && Number(commissionPercent || 0) === 0) {
                        setCommissionPercent(String(originalApplicableDefaultPct));
                      }
                    }}
                  />
                  Commission Applicable (Buyer pays additionally — NEVER deducted from farmer proceeds)
                </label>
                <span className="text-[11px] text-slate-500">
                  Applicable Default: <strong>{originalApplicableDefaultPct}%</strong>
                </span>
              </div>

              {commissionApplicable && (
                <div className="grid grid-cols-1 md:grid-cols-3 gap-3 items-start pt-1">
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">
                      Buyer Commission %
                    </label>
                    <input
                      type="number"
                      data-testid="harvest-commission-input"
                      step="0.01"
                      min="0"
                      max="100"
                      value={commissionPercent}
                      onChange={(e) => setCommissionPercent(e.target.value)}
                      className="erp-input"
                    />
                  </div>
                  <div className="md:col-span-2 flex items-center gap-4 pt-5 text-xs text-slate-700">
                    <span>Buyer Commission Amount: <strong className="text-blue-900">{formatINR(previewCalc.buyerCommission)}</strong></span>
                    <span>Total Buyer Obligation: <strong className="text-blue-950">{formatINR(previewCalc.totalBuyerObligation)}</strong></span>
                  </div>
                </div>
              )}

              {requiresCommissionReason && (
                <div>
                  <label className="block font-semibold text-amber-900 mb-1">
                    Waiver / Override Reason * (Original Buyer Agreement: {originalApplicableDefaultPct}% → {effectiveCommissionPct}%)
                  </label>
                  <input
                    required
                    data-testid="harvest-commission-reason-input"
                    value={commissionOverrideReason}
                    onChange={(e) => setCommissionOverrideReason(e.target.value)}
                    placeholder="Explain why the registered buyer commission agreement was waived or overridden"
                    className="erp-input"
                  />
                </div>
              )}
            </div>
          ) : (
            <div className="p-3 rounded-lg border border-amber-200 bg-amber-50/70 text-xs text-amber-900 flex items-center gap-2">
              <Lock size={14} className="shrink-0" />
              <span>
                Buyer commission, total buyer obligation, and Kakatiya commission terms are restricted to Authorized Finance roles.
              </span>
            </div>
          )}

          {/* Intended Payment Arrangement (Phase 2A) */}
          <div className="p-3.5 rounded-lg border border-slate-200 bg-slate-50 space-y-3 text-xs">
            <div>
              <label className="block font-bold uppercase text-slate-800 mb-1.5">
                2. Intended Payment Arrangement *
              </label>
              <select
                data-testid="payment-arrangement-select"
                value={paymentArrangement}
                onChange={(e) => {
                  const nextMode = e.target.value as 'FULL_VIA_KAKATIYA' | 'CREDIT_RECOVERY_ONLY' | 'DIRECT_TO_FARMER';
                  setPaymentArrangement(nextMode);
                  if (nextMode === 'DIRECT_TO_FARMER') {
                    setCreditDeducted('0');
                  }
                }}
                className="erp-input font-semibold"
              >
                <option value="FULL_VIA_KAKATIYA">
                  Full via Kakatiya — Buyer pays total proceeds + commission to Kakatiya; Kakatiya pays net to farmer
                </option>
                <option value="CREDIT_RECOVERY_ONLY">
                  Credit Recovery Only — Buyer pays credit recovery + commission to Kakatiya, balance directly to farmer
                </option>
                <option value="DIRECT_TO_FARMER">
                  Direct to Farmer — Buyer pays harvest proceeds directly to farmer; farmer debt unchanged until paid
                </option>
              </select>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 items-end">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  Proposed Credit Recovery (₹) {paymentArrangement !== 'DIRECT_TO_FARMER' ? `— Max ${formatINR(previewCalc.maxDeductible)}` : '— ₹0 (Direct to Farmer)'}
                </label>
                <div className="flex gap-1.5">
                  <input
                    type="number"
                    data-testid="proposed-recovery-input"
                    step="0.01"
                    min="0"
                    disabled={paymentArrangement === 'DIRECT_TO_FARMER'}
                    value={paymentArrangement === 'DIRECT_TO_FARMER' ? '0' : creditDeducted}
                    onChange={(e) => setCreditDeducted(e.target.value)}
                    placeholder="0.00"
                    className="erp-input"
                  />
                  {paymentArrangement !== 'DIRECT_TO_FARMER' && previewCalc.maxDeductible > 0 && (
                    <button
                      type="button"
                      data-testid="max-recovery-btn"
                      onClick={() => {
                        setCreditDeducted(String(previewCalc.maxDeductible));
                        setShopAuthorized(true);
                      }}
                      className="erp-btn-secondary py-1 px-2.5 text-xs shrink-0"
                    >
                      Max ({formatINR(previewCalc.maxDeductible)})
                    </button>
                  )}
                </div>
                {previewCalc.overMax && (
                  <p className="text-[11px] text-rose-700 mt-1">Proposed recovery exceeds min(Net Proceeds, Farmer Outstanding).</p>
                )}
              </div>

              <label className="flex items-center gap-2 font-semibold text-slate-800 cursor-pointer pb-2">
                <input
                  type="checkbox"
                  data-testid="shop-authorized-checkbox"
                  checked={shopAuthorized}
                  onChange={(e) => {
                    const checked = e.target.checked;
                    setShopAuthorized(checked);
                    if (!checked) {
                      setExpenses([]);
                    }
                  }}
                />
                Farmer &amp; buyer authorized credit recovery / handling terms
              </label>
            </div>
          </div>

          {shopAuthorized && (
            <div className="space-y-2 border border-slate-200 rounded-lg p-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-slate-800 uppercase">Authorized Handling Expenses (Optional)</span>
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
                    placeholder="Description (e.g. Ice / Nets)"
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

          {/* 8-Value Financial Separation Preview Card */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 p-3.5 rounded-lg bg-slate-900 text-white text-xs">
            <div>
              <p className="text-slate-300">Gross Harvest Value</p>
              <p className="text-sm font-bold" data-testid="preview-gross-value">{formatINR(previewCalc.grossValue)}</p>
            </div>
            {isFinancial ? (
              <>
                <div>
                  <p className="text-slate-300">Buyer Commission (+)</p>
                  <p className="text-sm font-bold text-sky-300" data-testid="preview-buyer-commission">{formatINR(previewCalc.buyerCommission)}</p>
                </div>
                <div>
                  <p className="text-slate-300">Total Buyer Obligation</p>
                  <p className="text-sm font-bold text-indigo-300" data-testid="preview-total-obligation">{formatINR(previewCalc.totalBuyerObligation)}</p>
                </div>
              </>
            ) : (
              <>
                <div>
                  <p className="text-slate-300">Buyer Commission</p>
                  <p className="text-xs text-amber-300">Restricted</p>
                </div>
                <div>
                  <p className="text-slate-300">Total Obligation</p>
                  <p className="text-xs text-amber-300">Restricted</p>
                </div>
              </>
            )}
            <div>
              <p className="text-slate-300">Farmer Credit Outstanding</p>
              <p className="text-sm font-bold text-amber-300" data-testid="preview-farmer-credit">{formatINR(previewCalc.farmerCreditOutstanding)}</p>
            </div>
            <div>
              <p className="text-slate-300">Proposed Credit Recovery</p>
              <p className="text-sm font-bold text-emerald-300" data-testid="preview-proposed-recovery">{formatINR(previewCalc.proposedCreditRecovery)}</p>
            </div>
            {isFinancial ? (
              <div>
                <p className="text-slate-300">Expected Buyer → Kakatiya</p>
                <p className="text-sm font-bold text-blue-300" data-testid="preview-expected-kakatiya">{formatINR(previewCalc.expectedBuyerPaymentToKakatiya)}</p>
              </div>
            ) : (
              <div>
                <p className="text-slate-300">Expected Buyer → Kakatiya</p>
                <p className="text-xs text-amber-300">Restricted</p>
              </div>
            )}
            <div>
              <p className="text-slate-300">Expected Buyer → Farmer</p>
              <p className="text-sm font-bold text-emerald-300" data-testid="preview-expected-buyer-farmer">{formatINR(previewCalc.expectedBuyerPaymentToFarmer)}</p>
            </div>
            <div>
              <p className="text-slate-300">Expected Kakatiya Payout</p>
              <p className="text-sm font-bold text-emerald-300" data-testid="preview-kakatiya-payout">{formatINR(previewCalc.expectedKakatiyaPayoutToFarmer)}</p>
            </div>
          </div>

          <div className="flex items-start gap-2 text-xs text-blue-950 bg-blue-50 border border-blue-200 rounded p-2.5">
            <ShieldAlert size={15} className="shrink-0 mt-0.5 text-blue-700" />
            <span>
              <strong>Financial Posting Safeguard (Phase 2A):</strong> Saving or recalculating a harvest draft records expected obligations without treating expected payments as cash receipts or reducing farmer credit debt. Actual debt reduction requires verified payment allocation in Phase 3.
            </span>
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
                !hasValidBuyerForSubmit ||
                Number(weightKg) <= 0 ||
                previewCalc.overMax ||
                previewCalc.directPaymentConflict ||
                previewCalc.chargesExceedGross
              }
              className="erp-btn-primary"
            >
              {saving ? 'Saving...' : editingSettlementId ? 'Recalculate & Save Draft' : 'Save Harvest Draft'}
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
                <p>Harvest Type: <strong>{formatHarvestTypeLabel(detailModal.settlementType)}</strong></p>
                <p>Arrangement: <strong>{formatArrangementLabel(detailModal.harvestArrangementType)}</strong> · Payment: <strong>{formatPaymentArrangementLabel(detailModal.paymentArrangement)}</strong></p>
              </div>
              <div className="p-3 rounded-lg border border-blue-200 bg-blue-50/40 space-y-1">
                <p className="font-bold uppercase text-blue-900 text-[10px]">
                  Buyer Snapshot ({detailModal.buyerId ? 'Registered Master' : detailModal.buyerSource === 'external_farmer_buyer' ? 'External Snapshot' : 'Legacy'})
                </p>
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
                    <p className="font-semibold text-slate-900">{detailModal.externalBuyerName || detailModal.buyerName || 'Historical / Free-text'}</p>
                    {(detailModal.externalBuyerCompany || detailModal.buyerCompanyNameSnapshot) && (
                      <p className="text-slate-600">{detailModal.externalBuyerCompany || detailModal.buyerCompanyNameSnapshot}</p>
                    )}
                    {(detailModal.externalBuyerMobile || detailModal.buyerPhone) && (
                      <p className="font-mono text-slate-600">{detailModal.externalBuyerMobile || detailModal.buyerPhone}</p>
                    )}
                    {(detailModal.externalBuyerLocation || detailModal.buyerLocationSnapshot) && (
                      <p className="text-slate-600">{detailModal.externalBuyerLocation || detailModal.buyerLocationSnapshot}</p>
                    )}
                  </>
                )}
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 p-3 rounded-lg border border-slate-200 bg-white">
              <div><span className="text-slate-500 block">Count (/kg)</span><strong>{detailModal.countPerKg ?? '—'}</strong></div>
              <div><span className="text-slate-500 block">Weight</span><strong>{formatIndianNumber(detailModal.weightKg)} kg</strong></div>
              <div><span className="text-slate-500 block">Rate (/kg)</span><strong>{formatINRFromPair(detailModal.ratePerKgPaise, detailModal.ratePerKg)}</strong></div>
              <div><span className="text-slate-500 block">Gross Value</span><strong className="text-blue-950">{formatINRFromPair(detailModal.grossValuePaise, detailModal.grossValue)}</strong></div>
              <div><span className="text-slate-500 block">Farmer Credit Outstanding</span><strong className="text-amber-700">{formatINRFromPair(detailModal.farmerCreditOutstandingPaise)}</strong></div>
              <div><span className="text-slate-500 block">Proposed Credit Recovery</span><strong className="text-emerald-700">{formatINRFromPair(detailModal.proposedCreditRecoveryPaise ?? detailModal.creditDeductedPaise)}</strong></div>
              <div><span className="text-slate-500 block">Expected Buyer → Farmer</span><strong>{formatINRFromPair(detailModal.expectedBuyerPaymentToFarmerPaise)}</strong></div>
              <div><span className="text-slate-500 block">Expected Kakatiya Payout</span><strong>{formatINRFromPair(detailModal.expectedKakatiyaPayoutToFarmerPaise ?? detailModal.netPayableToFarmerPaise)}</strong></div>
            </div>

            {isFinancial && !detailModal.commissionRestricted && (
              <div className="p-3 rounded-lg border border-amber-200 bg-amber-50/50 space-y-1">
                <p className="font-bold uppercase text-amber-900 text-[10px]">Buyer-Paid Commission &amp; Obligation (Finance Only)</p>
                <div className="flex flex-wrap gap-4">
                  <span>Commission Applicable: <strong>{detailModal.commissionApplicable ? 'Yes' : 'No (0%)'}</strong></span>
                  <span>Applied Commission: <strong>{detailModal.appliedCommissionPercent ?? detailModal.commissionPercent ?? 0}%</strong> ({formatINRFromPair(detailModal.buyerCommissionPaise ?? detailModal.commissionAmountPaise)})</span>
                  <span>Total Buyer Obligation: <strong>{formatINRFromPair(detailModal.totalBuyerObligationPaise ?? detailModal.grossValuePaise)}</strong></span>
                  <span>Expected Buyer → Kakatiya: <strong>{formatINRFromPair(detailModal.expectedBuyerPaymentToKakatiyaPaise)}</strong></span>
                </div>
                {detailModal.commissionOverridden && (
                  <p className="text-amber-900">
                    Waiver / Override Reason: <strong>{detailModal.commissionOverrideReason || 'Optional default adjustment'}</strong> (by {detailModal.commissionAuthorizedByName || detailModal.commissionAuthorizedBy})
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

          {approveLockedPhase2A && (
            <div className="flex items-start gap-2 text-xs text-rose-900 bg-rose-50 border border-rose-200 rounded p-2.5">
              <AlertTriangle size={15} className="shrink-0 mt-0.5 text-rose-700" />
              <span>
                <strong>Settlement Locked (Phase 2A):</strong> Verified buyer payment processing and transaction allocation will be added in Phase 3. Use <strong>Edit Draft</strong> to recalculate unposted drafts safely.
              </span>
            </div>
          )}

          {approveModal && approveModal.shopAuthorizedToHandleProceeds !== true && !approveLockedPhase2A && (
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
                approveLockedPhase2A ||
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
                <p className="font-bold text-slate-800 uppercase mb-1">Financial Separation Summary</p>
                <div className="flex justify-between"><span>Gross Harvest Value:</span><span className="font-semibold">{formatINRFromPair(statementDoc.produce?.grossValuePaise)}</span></div>
                {isFinancial && !statementDoc.deductions?.commissionRestricted && (
                  <>
                    <div className="flex justify-between text-sky-900">
                      <span>Buyer-Paid Commission ({statementDoc.deductions?.appliedCommissionPercent ?? statementDoc.deductions?.commissionPercent ?? 0}%):</span>
                      <span>+{formatINRFromPair(statementDoc.financialSeparation?.buyerCommissionPaise ?? statementDoc.deductions?.commissionAmountPaise)}</span>
                    </div>
                    <div className="flex justify-between font-semibold text-blue-950">
                      <span>Total Buyer Obligation:</span>
                      <span>{formatINRFromPair(statementDoc.financialSeparation?.totalBuyerObligationPaise ?? statementDoc.produce?.grossValuePaise)}</span>
                    </div>
                    <div className="flex justify-between">
                      <span>Expected Buyer → Kakatiya:</span>
                      <span>{formatINRFromPair(statementDoc.financialSeparation?.expectedBuyerPaymentToKakatiyaPaise)}</span>
                    </div>
                  </>
                )}
                <div className="flex justify-between"><span>Less Authorized Expenses:</span><span>-{formatINRFromPair(statementDoc.deductions?.totalExpensesPaise)}</span></div>
                <div className="flex justify-between"><span>Proposed Credit Recovery:</span><span>-{formatINRFromPair(statementDoc.financialSeparation?.proposedCreditRecoveryPaise ?? statementDoc.deductions?.creditDeductedPaise)}</span></div>
                <div className="flex justify-between"><span>Expected Buyer → Farmer Direct:</span><span>{formatINRFromPair(statementDoc.financialSeparation?.expectedBuyerPaymentToFarmerPaise)}</span></div>
                <div className="flex justify-between border-t border-slate-300 mt-1 pt-1 font-bold text-blue-950 text-sm">
                  <span>Expected Kakatiya Payout to Farmer:</span>
                  <span>{formatINRFromPair(statementDoc.financialSeparation?.expectedKakatiyaPayoutToFarmerPaise ?? statementDoc.totals?.netPayableToFarmerPaise)}</span>
                </div>
                <div className="flex justify-between text-rose-700 font-semibold mt-1">
                  <span>Remaining Farmer Credit Outstanding:</span>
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
