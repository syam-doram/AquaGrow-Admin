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
import { HarvestAllocationBreakdown } from '../components/HarvestAllocationBreakdown';
import { SearchableBuyerSelect } from '../components/SearchableBuyerSelect';
import { shopErpApi } from '../services/shopErpApi';
import { normalizeBuyerOptionsResponse } from '../utils/buyerSelectionHelpers';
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
  const canViewOps =
    hasErpPermission(user?.role, 'harvests:view', user?.backendRole, user?.permissions) ||
    hasErpPermission(user?.role, 'harvests:review', user?.backendRole, user?.permissions);
  const canReview = hasErpPermission(user?.role, 'harvests:review', user?.backendRole, user?.permissions);
  const canApproveOps = hasErpPermission(user?.role, 'harvests:approve', user?.backendRole, user?.permissions);
  const canCancelOps = hasErpPermission(user?.role, 'harvests:cancel', user?.backendRole, user?.permissions);
  const canAssignOps = hasErpPermission(user?.role, 'harvests:assign', user?.backendRole, user?.permissions);
  const canViewBuyers = hasErpPermission(user?.role, 'buyers:view', user?.backendRole, user?.permissions);
  const canManageCultures = hasErpPermission(user?.role, 'cultures:manage', user?.backendRole, user?.permissions);
  const isFinancial = isFinancialRole(user?.role, user?.backendRole);

  const initialTabParam = searchParams.get('tab');
  const [tab, setTab] = useState<'settlements' | 'pending_review' | 'operations' | 'drafts' | 'outside_farmers'>(
    initialTabParam === 'pending_review' || initialTabParam === 'operations' || initialTabParam === 'drafts' || initialTabParam === 'outside_farmers'
      ? initialTabParam
      : 'settlements'
  );
  const [outsideCustomers, setOutsideCustomers] = useState<any[]>([]);
  const [linkOutsideModal, setLinkOutsideModal] = useState<any>(null);
  const [linkTargetFarmerId, setLinkTargetFarmerId] = useState('');
  const canEditFarmers = hasErpPermission(user?.role, 'farmers:edit', user?.backendRole, user?.permissions);
  const [settlements, setSettlements] = useState<any[]>([]);
  const [drafts, setDrafts] = useState<any[]>([]);
  const [opsItems, setOpsItems] = useState<any[]>([]);
  const [opsKpis, setOpsKpis] = useState<any>({
    total: 0,
    upcoming: 0,
    inProgress: 0,
    pendingReview: 0,
    correctionRequired: 0,
    completed: 0,
    cancelled: 0,
  });
  const [assignableStaff, setAssignableStaff] = useState<any[]>([]);
  const [opsStatusFilter, setOpsStatusFilter] = useState('ALL');
  const [opsSearch, setOpsSearch] = useState('');
  const [opsReviewTarget, setOpsReviewTarget] = useState<any>(null);
  const [opsActionMode, setOpsActionMode] = useState<'none' | 'approve' | 'correct' | 'cancel' | 'post_corr'>('none');
  const [opsActionReason, setOpsActionReason] = useState('');
  const [opsApprovalNotes, setOpsApprovalNotes] = useState('');
  const [opsProposedRecovery, setOpsProposedRecovery] = useState('');
  const [opsReassignId, setOpsReassignId] = useState('');
  const [opsBuyerEdits, setOpsBuyerEdits] = useState<
    Array<{
      allocationId: string;
      label: string;
      paymentArrangement: string;
      commissionPercent: string;
      defaultCommissionPercent?: number;
      commissionApplicable: boolean;
      commissionWaived: boolean;
      commissionOverrideReason: string;
      proposedCreditRecovery: string;
    }>
  >([]);
  const [postCorrForm, setPostCorrForm] = useState<{
    actualHarvestDate: string;
    harvestLocation: string;
    vehicleNumber: string;
    driverName: string;
    driverPhone: string;
    deliveryDestination: string;
    completionNotes: string;
    countLines: Array<{ countPerKg: string; weightKg: string; ratePerKg: string; notes: string }>;
  }>({
    actualHarvestDate: '',
    harvestLocation: '',
    vehicleNumber: '',
    driverName: '',
    driverPhone: '',
    deliveryDestination: '',
    completionNotes: '',
    countLines: [],
  });
  const [farmers, setFarmers] = useState<any[]>([]);
  const [cultures, setCultures] = useState<any[]>([]);
  const [buyers, setBuyers] = useState<any[]>([]);
  const [buyersLoading, setBuyersLoading] = useState(false);
  const [buyersError, setBuyersError] = useState<string | null>(null);
  const [historicalBuyerSnapshot, setHistoricalBuyerSnapshot] = useState<any>(null);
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
  const [createFarmerType, setCreateFarmerType] = useState<'SHOP_FARMER' | 'OUTSIDE_FARMER'>('SHOP_FARMER');
  const [externalFarmerId, setExternalFarmerId] = useState('');
  const [externalFarmerName, setExternalFarmerName] = useState('');
  const [externalFarmerMobile, setExternalFarmerMobile] = useState('');
  const [externalFarmerVillage, setExternalFarmerVillage] = useState('');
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

  const loadBuyers = useCallback(async () => {
    if (!canViewBuyers) {
      setBuyers([]);
      setBuyersError(null);
      return;
    }
    setBuyersLoading(true);
    setBuyersError(null);
    try {
      const bRes = await shopErpApi.listBuyers({ limit: 500 });
      setBuyers(normalizeBuyerOptionsResponse(bRes));
    } catch (e) {
      setBuyers([]);
      setBuyersError(formatErpError(e));
    } finally {
      setBuyersLoading(false);
    }
  }, [canViewBuyers]);

  const loadAll = useCallback(async () => {
    setLoading(true);
    setError(null);
    if (canViewBuyers) {
      setBuyersLoading(true);
      setBuyersError(null);
    }
    try {
      const [sRes, dRes, opsRes, staffRes, fRes, cRes, bResult, outRes] = await Promise.all([
        canReview
          ? shopErpApi
              .listHarvestSettlements({
                ...(statusFilter ? { status: statusFilter } : {}),
                ...(typeFilter ? { settlementType: typeFilter } : {}),
                ...(arrangementFilter ? { harvestArrangementType: arrangementFilter } : {}),
                ...(paymentFilter ? { paymentArrangement: paymentFilter } : {}),
                ...(buyerFilter ? { buyerId: buyerFilter } : {}),
              })
              .catch(() => [])
          : Promise.resolve([]),
        canReview ? shopErpApi.listHarvestDrafts().catch(() => []) : Promise.resolve([]),
        canViewOps
          ? shopErpApi.listOperationalHarvests({
              ...(opsSearch.trim() ? { q: opsSearch.trim() } : {}),
            }).catch(() => ({ items: [], kpis: {} }))
          : Promise.resolve({ items: [], kpis: {} }),
        canAssignOps
          ? shopErpApi.listHarvestAssignableStaff().catch(() => ({ staff: [] }))
          : Promise.resolve({ staff: [] }),
        shopErpApi.listShopFarmers({ limit: 200, paginate: true }),
        shopErpApi.listCultures({ limit: 200, paginate: true }),
        canViewBuyers
          ? shopErpApi
              .listBuyers({ limit: 500 })
              .then((res) => ({ ok: true as const, res }))
              .catch((err) => ({ ok: false as const, err }))
          : Promise.resolve({ ok: true as const, res: { items: [] } }),
        canViewOps
          ? shopErpApi.listOutsideHarvestCustomers({ limit: 200 }).catch(() => ({ items: [] }))
          : Promise.resolve({ items: [] }),
      ]);
      setSettlements(Array.isArray(sRes) ? sRes : (sRes as any)?.items || []);
      setDrafts(Array.isArray(dRes) ? dRes : (dRes as any)?.items || []);
      setOpsItems(Array.isArray((opsRes as any)?.items) ? (opsRes as any).items : []);
      if ((opsRes as any)?.kpis) setOpsKpis((opsRes as any).kpis);
      setAssignableStaff(Array.isArray((staffRes as any)?.staff) ? (staffRes as any).staff : []);
      setFarmers(Array.isArray(fRes) ? fRes : fRes?.items || []);
      setCultures(Array.isArray(cRes) ? cRes : cRes?.items || []);
      setOutsideCustomers(Array.isArray((outRes as any)?.items) ? (outRes as any).items : []);
      if (bResult.ok) {
        setBuyers(normalizeBuyerOptionsResponse(bResult.res));
        setBuyersError(null);
      } else {
        setBuyers([]);
        setBuyersError(formatErpError('err' in bResult ? bResult.err : new Error('Failed to load buyers')));
      }
    } catch (e) {
      setError(formatErpError(e));
    } finally {
      setLoading(false);
      setBuyersLoading(false);
    }
  }, [statusFilter, typeFilter, arrangementFilter, paymentFilter, buyerFilter, opsSearch, canReview, canViewOps, canAssignOps, canViewBuyers]);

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

  const selectedBuyer = useMemo(
    () =>
      buyers.find((b) => b._id === selectedBuyerId) ||
      (historicalBuyerSnapshot && String(historicalBuyerSnapshot._id) === selectedBuyerId
        ? historicalBuyerSnapshot
        : null),
    [buyers, selectedBuyerId, historicalBuyerSnapshot]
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
    setCreateFarmerType('SHOP_FARMER');
    setExternalFarmerId('');
    setExternalFarmerName('');
    setExternalFarmerMobile('');
    setExternalFarmerVillage('');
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
    setHistoricalBuyerSnapshot(null);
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
    const match =
      buyers.find((b) => b._id === nextId) ||
      (historicalBuyerSnapshot && String(historicalBuyerSnapshot._id) === nextId ? historicalBuyerSnapshot : null);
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
    if (draft.buyerId) {
      const bId = String(draft.buyerId?._id || draft.buyerId);
      const match = buyers.find((b) => b._id === bId);
      const bObj = draft.buyerId && typeof draft.buyerId === 'object' ? draft.buyerId : null;
      setHistoricalBuyerSnapshot(
        match || {
          _id: bId,
          buyerCode: bObj?.buyerCode || draft.buyerCodeSnapshot,
          buyerName: bObj?.buyerName || draft.buyerName || 'Saved Registered Buyer',
          companyName: bObj?.companyName || draft.buyerCompanyNameSnapshot,
          mobileNumber: bObj?.mobileNumber || draft.buyerPhone,
          location: bObj?.location || draft.buyerLocationSnapshot,
          isActive: bObj?.isActive ?? false,
        }
      );
      setFarmerBuyerMode('registered');
      setSelectedBuyerId(bId);
      if (arr === 'KAKATIYA_ARRANGED' && (match || bObj) && isFinancial) {
        const commSrc = match || bObj;
        const defPct = commSrc?.defaultCommissionPercent != null ? Number(commSrc.defaultCommissionPercent) : 0;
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
    const isOut = s.farmerType === 'OUTSIDE_FARMER' && !s.farmerId;
    setCreateFarmerType(isOut ? 'OUTSIDE_FARMER' : 'SHOP_FARMER');
    setExternalFarmerId(s.externalFarmerId ? String(s.externalFarmerId?._id || s.externalFarmerId) : '');
    setExternalFarmerName(s.externalFarmerName || '');
    setExternalFarmerMobile(s.externalFarmerMobile || '');
    setExternalFarmerVillage(s.externalFarmerVillage || '');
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
      const sBuyerObj = s.buyerId && typeof s.buyerId === 'object' ? s.buyerId : null;
      const match = buyers.find((b) => b._id === linkedBId);
      setHistoricalBuyerSnapshot(
        match || {
          _id: linkedBId,
          buyerCode: sBuyerObj?.buyerCode || s.buyerCodeSnapshot,
          buyerName: sBuyerObj?.buyerName || s.buyerName || 'Saved Registered Buyer',
          companyName: sBuyerObj?.companyName || s.buyerCompanyNameSnapshot,
          mobileNumber: sBuyerObj?.mobileNumber || s.buyerPhone,
          location: sBuyerObj?.location || s.buyerLocationSnapshot,
          isActive: sBuyerObj?.isActive ?? false,
        }
      );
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
    if (createFarmerType === 'SHOP_FARMER') {
      if (!farmerId || (farmerCultures.length > 0 && !cultureId) || !hasValidBuyerForSubmit || Number(weightKg) <= 0) return;
    } else {
      if (!externalFarmerId && (!externalFarmerName.trim() || !externalFarmerMobile.trim() || !externalFarmerVillage.trim())) {
        setError('Outside farmer requires name, valid 10-digit mobile number, and village/location.');
        return;
      }
      if (!hasValidBuyerForSubmit || Number(weightKg) <= 0) return;
      if (paymentArrangement === 'CREDIT_RECOVERY_ONLY') {
        setError('Credit Recovery Only is not applicable to outside farmers without a Shop Farmer credit account.');
        return;
      }
    }
    if (requiresCommissionReason && !commissionOverrideReason.trim()) {
      setError('Commission override or waiver reason is required when changing a registered buyer agreement %.');
      return;
    }
    setSaving(true);
    setError(null);
    setSuccess(null);
    try {
      const useRegisteredBuyer = harvestArrangementType === 'KAKATIYA_ARRANGED' || farmerBuyerMode === 'registered';
      const recAmount =
        createFarmerType === 'OUTSIDE_FARMER' || paymentArrangement === 'DIRECT_TO_FARMER'
          ? 0
          : Math.max(0, Number(creditDeducted) || 0);
      const payload: Record<string, any> = {
        farmerType: createFarmerType,
        ...(createFarmerType === 'SHOP_FARMER'
          ? {
              farmerId,
              ...(cultureId ? { cultureId } : { allowWithoutCulture: true }),
            }
          : {
              ...(externalFarmerId ? { externalFarmerId } : {}),
              externalFarmerName: externalFarmerName.trim(),
              externalFarmerMobile: externalFarmerMobile.trim(),
              externalFarmerVillage: externalFarmerVillage.trim(),
            }),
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

  const pendingReviewOps = useMemo(
    () => opsItems.filter((item) => item.operationalStatus === 'SUBMITTED_FOR_REVIEW'),
    [opsItems]
  );

  const filteredOpsItems = useMemo(() => {
    return opsItems.filter((item) => {
      if (tab === 'pending_review') return item.operationalStatus === 'SUBMITTED_FOR_REVIEW';
      if (opsStatusFilter !== 'ALL' && item.operationalStatus !== opsStatusFilter) return false;
      return true;
    });
  }, [opsItems, tab, opsStatusFilter]);

  const openOpsReviewModal = async (row: any, initialMode: 'none' | 'approve' | 'correct' | 'cancel' | 'post_corr' = 'none') => {
    const hydrateOpsBuyerEdits = (h: any) => {
      const allocs: any[] = Array.isArray(h?.buyerAllocations) ? h.buyerAllocations : [];
      setOpsBuyerEdits(
        allocs.map((a: any, idx: number) => ({
          allocationId: a.allocationId || `BAL-${idx + 1}`,
          label: `${a.buyerCodeSnapshot || a.buyerId?.buyerCode || a.allocationId || `Buyer ${idx + 1}`} — ${a.buyerName || a.externalBuyerName || 'Buyer'}`,
          paymentArrangement: a.paymentArrangement || (a.harvestArrangementType === 'FARMER_ARRANGED' ? 'DIRECT_TO_FARMER' : 'FULL_VIA_KAKATIYA'),
          commissionPercent:
            a.appliedCommissionPercent != null
              ? String(a.appliedCommissionPercent)
              : a.defaultCommissionPercentSnapshot != null
                ? String(a.defaultCommissionPercentSnapshot)
                : '0',
          defaultCommissionPercent: a.defaultCommissionPercentSnapshot,
          commissionApplicable: Boolean(a.commissionApplicable || Number(a.appliedCommissionPercent ?? 0) > 0),
          commissionWaived: Boolean(a.commissionWaived),
          commissionOverrideReason: a.commissionOverrideReason || '',
          proposedCreditRecovery: a.proposedCreditRecoveryPaise != null ? String(Math.round(a.proposedCreditRecoveryPaise / 100)) : '0',
        }))
      );
    };

    setOpsReviewTarget(row);
    setOpsActionMode(initialMode);
    setOpsActionReason('');
    setOpsApprovalNotes('');
    setOpsProposedRecovery(
      row.proposedCreditRecoveryPaise != null ? String(Math.round(row.proposedCreditRecoveryPaise / 100)) : ''
    );
    setOpsReassignId(row.assignedStaffId || '');
    hydrateOpsBuyerEdits(row);
    setPostCorrForm({
      actualHarvestDate: row.actualHarvestDate ? String(row.actualHarvestDate).slice(0, 10) : getIstDateKey(),
      harvestLocation: row.harvestLocation || '',
      vehicleNumber: row.vehicleDetails?.vehicleNumber || '',
      driverName: row.vehicleDetails?.driverName || '',
      driverPhone: row.vehicleDetails?.driverPhone || '',
      deliveryDestination: row.vehicleDetails?.deliveryDestination || '',
      completionNotes: row.completionNotes || '',
      countLines:
        Array.isArray(row.countLines) && row.countLines.length > 0
          ? row.countLines.map((cl: any) => ({
              countPerKg: String(cl.countPerKg ?? ''),
              weightKg: String(cl.acceptedWeightKg ?? cl.weightKg ?? ''),
              ratePerKg: String(cl.ratePerKg ?? Math.round(Number(cl.ratePerKgPaise || 0) / 100)),
              notes: cl.notes || '',
            }))
          : [
              {
                countPerKg: String(row.countPerKg ?? ''),
                weightKg: String(row.acceptedWeightKg ?? row.weightKg ?? ''),
                ratePerKg: String(row.ratePerKg ?? Math.round(Number(row.ratePerKgPaise || 0) / 100)),
                notes: '',
              },
            ],
    });
    const lookupId = row.harvestDraftId || (row.recordKind === 'draft' ? row._id : null);
    if (lookupId) {
      try {
        const detail = await shopErpApi.getOperationalHarvest(lookupId);
        if (detail?.harvest) {
          const mergedTarget = { ...row, ...detail.harvest, settlementSnapshot: detail.settlement || null };
          setOpsReviewTarget(mergedTarget);
          hydrateOpsBuyerEdits(mergedTarget);
        }
      } catch {
        // retain list row snapshot cleanly
      }
    }
  };

  const handleOpsRequestCorrection = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!opsReviewTarget || saving) return;
    if (!opsActionReason.trim()) {
      setError('Mandatory correction reason is required.');
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const targetId = String(opsReviewTarget.harvestDraftId || opsReviewTarget._id);
      const updated = await shopErpApi.requestOperationalHarvestCorrection(targetId, opsActionReason.trim());
      setSuccess(
        `Returned ${updated.harvestReference || opsReviewTarget.harvestReference} to Staff Portal (CORRECTION_REQUIRED).`
      );
      setOpsReviewTarget(null);
      await loadAll();
    } catch (err) {
      setError(formatErpError(err));
    } finally {
      setSaving(false);
    }
  };

  const handleOpsApprove = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!opsReviewTarget || saving) return;
    setSaving(true);
    setError(null);
    try {
      const targetId = String(opsReviewTarget.harvestDraftId || opsReviewTarget._id);
      const rec = opsProposedRecovery.trim() ? Number(opsProposedRecovery) : undefined;
      const existingAllocs: any[] = Array.isArray(opsReviewTarget.buyerAllocations) ? opsReviewTarget.buyerAllocations : [];
      const buyerAllocsPayload =
        isFinancial && !opsReviewTarget.commissionRestricted && existingAllocs.length > 0 && opsBuyerEdits.length > 0
          ? existingAllocs.map((orig: any) => {
              const ed = opsBuyerEdits.find((x) => x.allocationId === orig.allocationId);
              if (!ed) return orig;
              const pct = Math.max(0, Number(ed.commissionPercent || 0));
              const recAmt = Math.max(0, Number(ed.proposedCreditRecovery || 0));
              return {
                ...orig,
                paymentArrangement: ed.paymentArrangement,
                commissionApplicable: !ed.commissionWaived && pct > 0,
                commissionWaived: ed.commissionWaived,
                appliedCommissionPercent: ed.commissionWaived ? 0 : pct,
                ...(ed.commissionOverrideReason.trim() ? { commissionOverrideReason: ed.commissionOverrideReason.trim() } : {}),
                proposedCreditRecovery: recAmt,
                proposedCreditRecoveryPaise: Math.round(recAmt * 100),
              };
            })
          : undefined;

      const res = await shopErpApi.approveOperationalHarvest(targetId, {
        approvalNotes: opsApprovalNotes.trim() || undefined,
        ...(buyerAllocsPayload
          ? { buyerAllocations: buyerAllocsPayload }
          : rec != null && Number.isFinite(rec) && rec >= 0
            ? { proposedCreditRecovery: rec }
            : {}),
      });
      setSuccess(
        `Operationally approved ${res.harvest?.harvestReference || opsReviewTarget.harvestReference}. Linked draft settlement ${res.settlement?.settlementNumber || ''} created without posting ledger or payment entries.`
      );
      setOpsReviewTarget(null);
      await loadAll();
    } catch (err) {
      setError(formatErpError(err));
    } finally {
      setSaving(false);
    }
  };

  const handleOpsCancel = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!opsReviewTarget || saving) return;
    if (!opsActionReason.trim()) {
      setError('Mandatory cancellation reason is required.');
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const targetId = String(opsReviewTarget.harvestDraftId || opsReviewTarget._id);
      const res = await shopErpApi.cancelOperationalHarvest(targetId, opsActionReason.trim());
      setSuccess(`Cancelled operational harvest ${res.harvest?.harvestReference || opsReviewTarget.harvestReference}.`);
      setOpsReviewTarget(null);
      await loadAll();
    } catch (err) {
      setError(formatErpError(err));
    } finally {
      setSaving(false);
    }
  };

  const handleOpsReassignStaff = async () => {
    if (!opsReviewTarget || !opsReassignId || saving) return;
    setSaving(true);
    setError(null);
    try {
      const targetId = String(opsReviewTarget.harvestDraftId || opsReviewTarget._id);
      const updated = await shopErpApi.assignOperationalHarvestStaff(targetId, {
        assignedStaffId: opsReassignId,
        reason: 'Reassigned from Admin Operational Review',
      });
      setOpsReviewTarget((prev: any) => (prev ? { ...prev, ...updated } : updated));
      setSuccess(`Assigned staff updated to ${updated.assignedStaffName}.`);
      await loadAll();
    } catch (err) {
      setError(formatErpError(err));
    } finally {
      setSaving(false);
    }
  };

  const handlePostApprovalCorrection = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!opsReviewTarget || saving) return;
    if (!opsActionReason.trim()) {
      setError('Mandatory audit reason is required for post-approval correction.');
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const targetId = String(opsReviewTarget.harvestDraftId || opsReviewTarget._id);
      const isMultiBuyer = Array.isArray(opsReviewTarget.buyerAllocations) && opsReviewTarget.buyerAllocations.length > 1;
      const validLines = postCorrForm.countLines
        .filter((l) => Number(l.countPerKg) > 0 && Number(l.weightKg) > 0)
        .map((l) => ({
          countPerKg: Number(l.countPerKg),
          acceptedWeightKg: Number(l.weightKg),
          ratePerKg: Number(l.ratePerKg || 0),
          ...(l.notes.trim() ? { notes: l.notes.trim() } : {}),
        }));
      const res = await shopErpApi.postApprovalHarvestCorrection(targetId, {
        reason: opsActionReason.trim(),
        actualHarvestDate: postCorrForm.actualHarvestDate || undefined,
        harvestLocation: postCorrForm.harvestLocation.trim() || undefined,
        completionNotes: postCorrForm.completionNotes.trim() || undefined,
        ...(!isMultiBuyer
          ? {
              countLines: validLines,
              vehicleDetails: {
                vehicleNumber: postCorrForm.vehicleNumber.trim() || undefined,
                driverName: postCorrForm.driverName.trim() || undefined,
                driverPhone: postCorrForm.driverPhone.trim() || undefined,
                deliveryDestination: postCorrForm.deliveryDestination.trim() || undefined,
              },
            }
          : {}),
      });
      setSuccess(`Post-approval correction audited & applied on ${res.harvest?.harvestReference || opsReviewTarget.harvestReference}.`);
      setOpsReviewTarget(null);
      await loadAll();
    } catch (err) {
      setError(formatErpError(err));
    } finally {
      setSaving(false);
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

      <div className="grid grid-cols-1 sm:grid-cols-5 gap-4">
        <ErpKpiCard
          label="Pending Harvest Reviews"
          value={opsKpis.pendingReview ?? pendingReviewOps.length}
          sublabel="Submitted by field staff"
          tone="amber"
          onClick={() => setTab('pending_review')}
        />
        <ErpKpiCard
          label="Upcoming / In Progress"
          value={(opsKpis.upcoming ?? 0) + (opsKpis.inProgress ?? 0)}
          sublabel={`${opsKpis.upcoming ?? 0} upcoming · ${opsKpis.inProgress ?? 0} active`}
          tone="royal"
          onClick={() => setTab('operations')}
        />
        <ErpKpiCard
          label="Operationally Approved"
          value={opsKpis.completed ?? 0}
          sublabel={`${opsKpis.correctionRequired ?? 0} needing correction`}
          tone="emerald"
          onClick={() => {
            setTab('operations');
            setOpsStatusFilter('APPROVED');
          }}
        />
        <ErpKpiCard label="Total Settlements" value={settlements.length} sublabel="Parcel & Final entries" tone="slate" icon={<Wheat size={18} />} />
        <ErpKpiCard label="Gross Settlement Value" value={formatINR(totalsSummary.gross)} sublabel={`Prop Rec: ${formatINR(totalsSummary.proposedRecovery)}`} tone="slate" />
      </div>

      {pendingReviewOps.length > 0 && tab !== 'pending_review' && (
        <div className="erp-card p-3.5 border-amber-300 bg-amber-50/70 flex flex-wrap items-center justify-between gap-3">
          <div className="text-xs text-amber-950">
            <strong>{pendingReviewOps.length} Harvest{pendingReviewOps.length > 1 ? 's' : ''} Submitted for Operational Review</strong>{' '}
            — Inspect buyer details, count-wise weights/rates, vehicle slips, then approve operationally or request correction.
          </div>
          <button
            type="button"
            data-testid="goto-pending-reviews-btn"
            onClick={() => setTab('pending_review')}
            className="erp-btn-primary py-1.5 px-3 text-xs"
          >
            Review Pending Harvests ({pendingReviewOps.length})
          </button>
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            data-testid="tab-pending-review"
            onClick={() => setTab('pending_review')}
            className={tab === 'pending_review' ? 'erp-btn-primary py-1.5 text-xs' : 'erp-btn-secondary py-1.5 text-xs'}
          >
            Pending Harvest Reviews ({pendingReviewOps.length})
          </button>
          <button
            type="button"
            data-testid="tab-operations"
            onClick={() => setTab('operations')}
            className={tab === 'operations' ? 'erp-btn-primary py-1.5 text-xs' : 'erp-btn-secondary py-1.5 text-xs'}
          >
            Operational Lifecycle ({opsItems.length})
          </button>
          {canReview && (
            <>
              <button
                type="button"
                data-testid="tab-settlements"
                onClick={() => setTab('settlements')}
                className={tab === 'settlements' ? 'erp-btn-primary py-1.5 text-xs' : 'erp-btn-secondary py-1.5 text-xs'}
              >
                Harvest Settlements ({settlements.length})
              </button>
              <button
                type="button"
                data-testid="tab-drafts"
                onClick={() => setTab('drafts')}
                className={tab === 'drafts' ? 'erp-btn-primary py-1.5 text-xs' : 'erp-btn-secondary py-1.5 text-xs'}
              >
                Legacy Field Drafts ({drafts.length})
              </button>
              <button
                type="button"
                data-testid="tab-outside-farmers"
                onClick={() => setTab('outside_farmers')}
                className={tab === 'outside_farmers' ? 'erp-btn-primary py-1.5 text-xs' : 'erp-btn-secondary py-1.5 text-xs'}
              >
                Outside Farmers ({outsideCustomers.length})
              </button>
            </>
          )}
        </div>

        {(tab === 'pending_review' || tab === 'operations') && (
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 w-full sm:w-auto">
            <div className="relative">
              <Search size={13} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                value={opsSearch}
                onChange={(e) => setOpsSearch(e.target.value)}
                placeholder="Search HARV ref, farmer, buyer..."
                className="erp-input pl-8 text-xs"
              />
            </div>
            {tab === 'operations' && (
              <select
                value={opsStatusFilter}
                onChange={(e) => setOpsStatusFilter(e.target.value)}
                className="erp-input text-xs"
                aria-label="Filter by operational status"
              >
                <option value="ALL">All Operational Statuses</option>
                <option value="CREATED">Created (Upcoming)</option>
                <option value="IN_PROGRESS">In Progress</option>
                <option value="SUBMITTED_FOR_REVIEW">Pending Review</option>
                <option value="CORRECTION_REQUIRED">Correction Required</option>
                <option value="APPROVED">Operationally Approved</option>
                <option value="CANCELLED">Cancelled</option>
              </select>
            )}
          </div>
        )}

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
      ) : tab === 'pending_review' || tab === 'operations' ? (
        filteredOpsItems.length === 0 ? (
          <ErpEmptyState
            title={tab === 'pending_review' ? 'No harvests waiting for review' : 'No operational harvests match filters'}
            description="Staff-initiated harvests, in-progress entries, submissions awaiting manager approval, and completed records appear here."
          />
        ) : (
          <div className="erp-card overflow-x-auto">
            <table className="erp-table">
              <thead>
                <tr>
                  <th>Harvest Ref &amp; Type</th>
                  <th>Planned / Actual Date</th>
                  <th>Farmer &amp; Culture</th>
                  <th>Arrangement &amp; Buyer</th>
                  <th className="text-right">Count Rows / Weight</th>
                  <th className="text-right">Value</th>
                  <th>Assigned Staff</th>
                  <th>Operational / Payment</th>
                  <th className="text-right no-print">Actions</th>
                </tr>
              </thead>
              <tbody>
                {filteredOpsItems.map((op) => {
                  const fObj = op.farmerId && typeof op.farmerId === 'object' ? op.farmerId : null;
                  const cObj = op.cultureId && typeof op.cultureId === 'object' ? op.cultureId : null;
                  const ref = op.harvestReference || op.settlementNumber || '—';
                  const lines = Array.isArray(op.countLines) ? op.countLines : [];
                  const wt = op.acceptedWeightKg ?? op.weightKg ?? op.expectedWeightKg ?? 0;
                  return (
                    <tr key={`op-${op._id}`} data-testid={`ops-row-${ref}`}>
                      <td className="font-mono text-xs font-bold text-blue-900">
                        <div>{ref}</div>
                        <div className="font-sans mt-0.5">
                          <ErpStatusBadge
                            status={op.settlementType === 'final' ? 'completed' : 'active'}
                            label={formatHarvestTypeLabel(op.settlementType)}
                          />
                        </div>
                      </td>
                      <td className="text-xs whitespace-nowrap">
                        <div>{formatDateDMY(op.actualHarvestDate || op.plannedHarvestDate || op.harvestDate || op.createdAt)}</div>
                        {op.plannedHarvestDate && op.actualHarvestDate && (
                          <div className="text-[10px] text-slate-500">Plan: {formatDateDMY(op.plannedHarvestDate)}</div>
                        )}
                      </td>
                      <td className="text-xs">
                        <div className="font-semibold text-slate-900">{fObj?.name || op.farmerName || 'Farmer'}</div>
                        <div className="text-[11px] font-mono text-slate-600">{cObj?.cultureId || '—'}</div>
                      </td>
                      <td className="text-xs">
                        <div className="text-[10px] font-semibold text-slate-500">
                          {Array.isArray(op.buyerAllocations) && op.buyerAllocations.length > 1
                            ? `${op.buyerAllocations.length} Buyers · ${op.vehicleAllocations?.length || op.vehicleCount || 0} Vehicles`
                            : formatArrangementLabel(op.harvestArrangementType)}
                        </div>
                        <div className="font-semibold text-slate-900">
                          {Array.isArray(op.buyerAllocations) && op.buyerAllocations.length > 1
                            ? op.buyerAllocations.map((a: any) => a.buyerName || a.externalBuyerName).filter(Boolean).join(', ')
                            : op.buyerName || op.externalBuyerName || 'Pending Buyer'}
                        </div>
                      </td>
                      <td className="text-xs text-right">
                        <div className="font-semibold">{formatIndianNumber(wt)} kg</div>
                        {lines.length > 0 ? (
                          <div className="text-[10px] text-slate-500">
                            {lines.length} count row{lines.length > 1 ? 's' : ''}
                          </div>
                        ) : (
                          <div className="text-[10px] text-slate-400">Count: {op.countPerKg ?? '—'}</div>
                        )}
                      </td>
                      <td className="text-xs text-right font-bold">
                        {Number(op.grossValuePaise ?? 0) > 0 ? (
                          <>
                            {formatINRFromPair(op.grossValuePaise, op.grossValue)}
                            {op.isEstimated && <div className="text-[10px] font-normal text-amber-700">Estimated</div>}
                          </>
                        ) : (
                          <span className="text-slate-400 font-normal">Pending</span>
                        )}
                      </td>
                      <td className="text-xs">{op.assignedStaffName || 'Unassigned'}</td>
                      <td>
                        <div className="space-y-0.5">
                          <ErpStatusBadge status={op.operationalStatus} />
                          <div className="text-[10px] text-slate-500">
                            Pay: {op.buyerPaymentStatus || 'pending'} · {op.financialSettlementStatus || 'unposted'}
                          </div>
                        </div>
                      </td>
                      <td className="text-right no-print">
                        <div className="inline-flex flex-wrap items-center justify-end gap-1">
                          <button
                            type="button"
                            data-testid={`review-op-${ref}`}
                            onClick={() => void openOpsReviewModal(op, 'none')}
                            className="erp-btn-primary py-1 px-2.5 text-xs"
                          >
                            <Eye size={13} /> Inspect / Review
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
                        <div className="mb-0.5 flex flex-wrap gap-1">
                          <span
                            className={`inline-block px-1.5 py-0.5 rounded text-[10px] font-semibold ${
                              s.harvestArrangementType === 'FARMER_ARRANGED'
                                ? 'bg-amber-100 text-amber-900'
                                : 'bg-blue-100 text-blue-900'
                            }`}
                          >
                            {Array.isArray(s.buyerAllocations) && s.buyerAllocations.length > 1
                              ? `${s.buyerAllocations.length} Buyers · ${s.vehicleAllocations?.length || 0} Vehicles`
                              : formatArrangementLabel(s.harvestArrangementType)}
                          </span>
                        </div>
                        {Array.isArray(s.buyerAllocations) && s.buyerAllocations.length > 1 ? (
                          <div className="font-semibold text-slate-900">
                            {s.buyerAllocations.map((a: any) => a.buyerName || a.externalBuyerName).filter(Boolean).join(', ')}
                          </div>
                        ) : linkedBuyerId ? (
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
                            Oblig: {formatINRFromPair(s.combinedBuyerObligationPaise ?? s.totalBuyerObligationPaise ?? s.grossValuePaise)}
                            {Number(s.buyerCommissionPaise ?? s.commissionAmountPaise ?? 0) > 0
                              ? ` (+${formatINRFromPair(s.buyerCommissionPaise ?? s.commissionAmountPaise)} Comm)`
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
      ) : tab === 'outside_farmers' ? (
        outsideCustomers.length === 0 ? (
          <ErpEmptyState
            title="No outside harvest farmers recorded yet"
            description="Outside farmers needing harvest-only services without a shop credit account or culture cycle will appear here with their cumulative harvest history."
          />
        ) : (
          <div className="erp-card overflow-x-auto" data-testid="outside-farmers-panel">
            <table className="erp-table">
              <thead>
                <tr>
                  <th>Outside Code</th>
                  <th>Farmer Name</th>
                  <th>Mobile Number</th>
                  <th>Village / Location</th>
                  <th className="text-right">Harvests</th>
                  <th className="text-right">Total Weight (kg)</th>
                  <th>Last Harvest</th>
                  <th>Farmer Master Link</th>
                  <th className="text-right">Action</th>
                </tr>
              </thead>
              <tbody>
                {outsideCustomers.map((oc) => (
                  <tr key={oc._id}>
                    <td className="font-mono font-bold text-xs text-blue-900">{oc.customerCode}</td>
                    <td className="font-semibold text-xs">{oc.name}</td>
                    <td className="font-mono text-xs">{oc.mobileNumber}</td>
                    <td className="text-xs">{oc.village || '—'}</td>
                    <td className="text-right text-xs font-semibold">{oc.harvestCount ?? 0}</td>
                    <td className="text-right text-xs font-semibold">{formatIndianNumber(oc.totalWeightKg || 0)} kg</td>
                    <td className="text-xs">{oc.latestHarvestDate ? formatDateDMY(oc.latestHarvestDate) : '—'}</td>
                    <td className="text-xs">
                      {oc.linkedFarmerId ? (
                        <Link
                          to={`/erp/farmers/${oc.linkedFarmerId?._id || oc.linkedFarmerId}`}
                          className="text-emerald-700 font-semibold hover:underline"
                        >
                          Linked: {oc.linkedFarmerCode || oc.linkedFarmerId?.farmerCode || 'View Farmer'}
                        </Link>
                      ) : (
                        <span className="px-2 py-0.5 rounded bg-amber-100 text-amber-800 text-[11px] font-semibold">
                          Outside Only
                        </span>
                      )}
                    </td>
                    <td className="text-right">
                      {!oc.linkedFarmerId && canEditFarmers && (
                        <button
                          type="button"
                          onClick={() => {
                            setLinkOutsideModal(oc);
                            setLinkTargetFarmerId('');
                          }}
                          className="erp-btn-secondary py-1 px-2 text-[11px]"
                        >
                          Link to Farmer Master
                        </button>
                      )}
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
          {!editingSettlementId && (
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                data-testid="admin-farmer-type-shop"
                onClick={() => setCreateFarmerType('SHOP_FARMER')}
                className={`py-2 px-3 rounded-lg border text-xs font-semibold cursor-pointer ${
                  createFarmerType === 'SHOP_FARMER'
                    ? 'bg-blue-900 text-white border-blue-900'
                    : 'bg-slate-50 text-slate-700 border-slate-200'
                }`}
              >
                Registered Shop Farmer (Culture / Cash)
              </button>
              <button
                type="button"
                data-testid="admin-farmer-type-outside"
                onClick={() => {
                  setCreateFarmerType('OUTSIDE_FARMER');
                  if (paymentArrangement === 'CREDIT_RECOVERY_ONLY') setPaymentArrangement('FULL_VIA_KAKATIYA');
                }}
                className={`py-2 px-3 rounded-lg border text-xs font-semibold cursor-pointer ${
                  createFarmerType === 'OUTSIDE_FARMER'
                    ? 'bg-amber-600 text-white border-amber-600'
                    : 'bg-slate-50 text-slate-700 border-slate-200'
                }`}
              >
                Outside Farmer (Harvest Only · No Credit/Culture)
              </button>
            </div>
          )}

          {createFarmerType === 'SHOP_FARMER' ? (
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
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Culture Cycle {farmerCultures.length > 0 ? '*' : '(Optional — Cash / No-Credit)'}
                </label>
                <select
                  required={farmerCultures.length > 0}
                  data-testid="harvest-culture-select"
                  value={cultureId}
                  onChange={(e) => setCultureId(e.target.value)}
                  disabled={!farmerId || farmerCultures.length === 0}
                  className="erp-input"
                >
                  <option value="">
                    {!farmerId
                      ? 'Select farmer first'
                      : farmerCultures.length === 0
                        ? 'No active culture — Standalone Harvest'
                        : 'Select eligible culture cycle...'}
                  </option>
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
          ) : (
            <div className="p-3 rounded-lg bg-amber-50 border border-amber-200 space-y-2.5 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-bold text-amber-950 uppercase">
                  Outside Farmer Harvest Service (No Credit Account / No Mandatory Culture)
                </span>
                {outsideCustomers.length > 0 && !editingSettlementId && (
                  <select
                    value={externalFarmerId}
                    onChange={(e) => {
                      const id = e.target.value;
                      setExternalFarmerId(id);
                      const hit = outsideCustomers.find((c) => String(c._id) === id);
                      if (hit) {
                        setExternalFarmerName(hit.name || '');
                        setExternalFarmerMobile(hit.mobileNumber || '');
                        setExternalFarmerVillage(hit.village || '');
                      }
                    }}
                    className="erp-input w-auto text-xs"
                  >
                    <option value="">+ New Outside Farmer (or select existing)</option>
                    {outsideCustomers.map((c) => (
                      <option key={c._id} value={c._id}>
                        {c.customerCode} — {c.name} ({c.mobileNumber} · {c.village})
                      </option>
                    ))}
                  </select>
                )}
              </div>
              <div className="grid grid-cols-1 md:grid-cols-4 gap-2.5">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 mb-1">Outside Farmer Name *</label>
                  <input
                    required
                    data-testid="admin-outside-farmer-name"
                    value={externalFarmerName}
                    onChange={(e) => { setExternalFarmerName(e.target.value); if (externalFarmerId) setExternalFarmerId(''); }}
                    placeholder="Farmer name"
                    className="erp-input"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 mb-1">Mobile Number *</label>
                  <input
                    required
                    data-testid="admin-outside-farmer-mobile"
                    value={externalFarmerMobile}
                    onChange={(e) => { setExternalFarmerMobile(e.target.value); if (externalFarmerId) setExternalFarmerId(''); }}
                    placeholder="10-digit mobile"
                    className="erp-input"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 mb-1">Village / Location *</label>
                  <input
                    required
                    data-testid="admin-outside-farmer-village"
                    value={externalFarmerVillage}
                    onChange={(e) => setExternalFarmerVillage(e.target.value)}
                    placeholder="Village / location"
                    className="erp-input"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 mb-1">Harvest Type *</label>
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
            </div>
          )}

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
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                    Select Registered Buyer * ({activeBuyers.length} active)
                  </label>
                  <SearchableBuyerSelect
                    buyers={activeBuyers}
                    value={selectedBuyerId}
                    onChange={(id) => handleSelectBuyer(id)}
                    historicalBuyer={historicalBuyerSnapshot}
                    loading={buyersLoading}
                    error={buyersError}
                    onRetry={loadBuyers}
                    allowClear={harvestArrangementType === 'FARMER_ARRANGED'}
                    required
                    placeholder={`Search active registered buyer (${activeBuyers.length} available)...`}
                    testId="harvest-buyer-select"
                  />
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
                  <span>Combined Buyer Obligation: <strong>{formatINRFromPair(detailModal.combinedBuyerObligationPaise ?? detailModal.totalBuyerObligationPaise ?? detailModal.grossValuePaise)}</strong></span>
                  <span>Expected Buyer → Kakatiya: <strong>{formatINRFromPair(detailModal.expectedBuyerPaymentToKakatiyaPaise)}</strong></span>
                </div>
                {detailModal.commissionOverridden && (
                  <p className="text-amber-900">
                    Waiver / Override Reason: <strong>{detailModal.commissionOverrideReason || 'Optional default adjustment'}</strong> (by {detailModal.commissionAuthorizedByName || detailModal.commissionAuthorizedBy})
                  </p>
                )}
              </div>
            )}

            <HarvestAllocationBreakdown
              harvest={detailModal}
              isFinancial={isFinancial}
              canViewBuyers={canViewBuyers}
              compact
            />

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
                      <span>Combined Buyer Obligation:</span>
                      <span>{formatINRFromPair(statementDoc.financialSeparation?.combinedBuyerObligationPaise ?? statementDoc.financialSeparation?.totalBuyerObligationPaise ?? statementDoc.produce?.grossValuePaise)}</span>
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

            {Array.isArray(statementDoc.buyerAllocations) && statementDoc.buyerAllocations.length > 0 && (
              <div className="pt-2">
                <HarvestAllocationBreakdown
                  harvest={{
                    buyerAllocations: statementDoc.buyerAllocations,
                    vehicleAllocations: statementDoc.vehicleAllocations,
                    weightReconciliation: statementDoc.weightReconciliation,
                    expenseBreakdown: statementDoc.expenseBreakdown,
                    operationalExpenses: statementDoc.operationalExpenses,
                    commissionRestricted: statementDoc.financialSeparation?.commissionRestricted,
                    grossValuePaise: statementDoc.produce?.grossValuePaise,
                    buyerCommissionPaise: statementDoc.financialSeparation?.buyerCommissionPaise,
                    combinedBuyerObligationPaise: statementDoc.financialSeparation?.combinedBuyerObligationPaise,
                    kakatiyaEarningsPaise: statementDoc.financialSeparation?.kakatiyaEarningsPaise,
                    proposedCreditRecoveryPaise: statementDoc.financialSeparation?.proposedCreditRecoveryPaise,
                    expectedBuyerPaymentToKakatiyaPaise: statementDoc.financialSeparation?.expectedBuyerPaymentToKakatiyaPaise,
                    expectedBuyerPaymentToFarmerPaise: statementDoc.financialSeparation?.expectedBuyerPaymentToFarmerPaise,
                    expectedKakatiyaPayoutToFarmerPaise: statementDoc.financialSeparation?.expectedKakatiyaPayoutToFarmerPaise,
                  }}
                  isFinancial={isFinancial}
                  compact
                />
              </div>
            )}
          </ErpPrintLetterhead>
        )}
      </ErpModal>

      {/* Stage C & E Operational Harvest Review / Correction / Approval Modal */}
      <ErpModal
        open={Boolean(opsReviewTarget)}
        onClose={() => setOpsReviewTarget(null)}
        title={`Operational Review — ${opsReviewTarget?.harvestReference || opsReviewTarget?.settlementNumber || 'Harvest'}`}
        subtitle="Verify buyer, count-wise quantities, vehicle & supporting documents. Operational approval does NOT post ledger or credit recovery."
        size="xl"
      >
        {opsReviewTarget && (
          <div className="space-y-4 text-xs">
            <div className="grid grid-cols-1 md:grid-cols-4 gap-3 bg-slate-50 border border-slate-200 rounded-lg p-3">
              <div>
                <span className="text-slate-500 block">Farmer &amp; Culture</span>
                <strong className="text-slate-900">
                  {opsReviewTarget.farmerId?.name || opsReviewTarget.farmerName || 'Farmer'}
                </strong>
                <div className="font-mono text-[11px] text-blue-800">
                  {opsReviewTarget.cultureId?.cultureId || '—'} · {formatHarvestTypeLabel(opsReviewTarget.settlementType)}
                </div>
              </div>
              <div>
                <span className="text-slate-500 block">Arrangement &amp; Buyer</span>
                <strong className="text-slate-900">
                  {opsReviewTarget.buyerName || opsReviewTarget.externalBuyerName || 'Pending Buyer'}
                </strong>
                <div className="text-[11px] text-slate-600">{formatArrangementLabel(opsReviewTarget.harvestArrangementType)}</div>
              </div>
              <div>
                <span className="text-slate-500 block">Planned / Actual Dates</span>
                <strong>{formatDateDMY(opsReviewTarget.plannedHarvestDate || opsReviewTarget.date)}</strong>
                {opsReviewTarget.actualHarvestDate && (
                  <div className="text-[11px] text-emerald-700">Actual: {formatDateDMY(opsReviewTarget.actualHarvestDate)}</div>
                )}
              </div>
              <div>
                <span className="text-slate-500 block">Operational / Settlement Status</span>
                <ErpStatusBadge status={opsReviewTarget.operationalStatus} />
                <div className="text-[11px] text-slate-500 mt-1">
                  Pay: {opsReviewTarget.buyerPaymentStatus || 'pending'} · Settle: {opsReviewTarget.financialSettlementStatus || 'unposted'}
                </div>
              </div>
            </div>

            {opsReviewTarget.correctionReason && (
              <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-rose-900">
                <strong>Latest Correction Reason:</strong> {opsReviewTarget.correctionReason}
              </div>
            )}

            {/* Assigned Staff & Optional Reassignment */}
            <div className="flex flex-wrap items-center justify-between gap-2 p-3 rounded-lg border border-slate-200 bg-white">
              <div>
                <span className="text-slate-500">Assigned Field Staff: </span>
                <strong className="text-slate-900">{opsReviewTarget.assignedStaffName || 'Unassigned'}</strong>
                {opsReviewTarget.harvestLocation && (
                  <span className="ml-3 text-slate-600">Location: <strong>{opsReviewTarget.harvestLocation}</strong></span>
                )}
              </div>
              {canAssignOps && assignableStaff.length > 0 && opsReviewTarget.operationalStatus !== 'APPROVED' && opsReviewTarget.operationalStatus !== 'CANCELLED' && (
                <div className="flex items-center gap-2">
                  <select
                    value={opsReassignId}
                    onChange={(e) => setOpsReassignId(e.target.value)}
                    className="erp-input text-xs py-1 w-48"
                  >
                    <option value="">Select staff...</option>
                    {assignableStaff.map((s) => (
                      <option key={s._id} value={s._id}>{s.name} ({s.role})</option>
                    ))}
                  </select>
                  <button
                    type="button"
                    disabled={!opsReassignId || saving}
                    onClick={() => void handleOpsReassignStaff()}
                    className="erp-btn-secondary py-1 px-2.5 text-xs"
                  >
                    Reassign Staff
                  </button>
                </div>
              )}
            </div>

            {/* Multi-Buyer, Count-wise, Vehicle Reconciliation & Expenses */}
            <HarvestAllocationBreakdown
              harvest={opsReviewTarget}
              isFinancial={isFinancial}
              canViewBuyers={canViewBuyers}
            />

            {/* Supporting Weight Slips & Documents */}
            <div className="p-3 rounded-lg border border-slate-200 bg-white space-y-1">
              <p className="font-bold uppercase text-slate-600">Weight Slips &amp; Documents</p>
              {Array.isArray(opsReviewTarget.supportingDocuments) && opsReviewTarget.supportingDocuments.length > 0 ? (
                opsReviewTarget.supportingDocuments.map((doc: any, i: number) => (
                  <div key={i} className="flex items-center justify-between gap-2 border-b border-slate-100 pb-1">
                    <span>{doc.title || doc.label || doc.docType}{doc.referenceNumber ? ` (${doc.referenceNumber})` : ''}</span>
                    {(doc.fileUrl || doc.url) ? (
                      <a href={doc.fileUrl || doc.url} target="_blank" rel="noreferrer" className="text-blue-700 underline truncate max-w-[140px]">Open</a>
                    ) : (
                      <span className="text-slate-400">Ref Only</span>
                    )}
                  </div>
                ))
              ) : (
                <p className="text-slate-500">No supporting documents attached.</p>
              )}
            </div>

            {opsReviewTarget.completionNotes && (
              <div className="p-2.5 rounded bg-slate-50 border border-slate-200">
                <strong>Field Notes / Completion Remarks:</strong> {opsReviewTarget.completionNotes}
              </div>
            )}

            {/* Status History Timeline */}
            {Array.isArray(opsReviewTarget.statusHistory) && opsReviewTarget.statusHistory.length > 0 && (
              <div className="p-3 rounded-lg border border-slate-200 bg-slate-50/70 space-y-1 max-h-40 overflow-y-auto">
                <p className="font-bold uppercase text-slate-600 mb-1">Operational Audit Timeline</p>
                {opsReviewTarget.statusHistory.map((h: any, idx: number) => (
                  <div key={idx} className="flex flex-wrap items-center gap-2 text-[11px] border-b border-slate-200/70 pb-1">
                    <span className="font-mono font-bold text-blue-900">{h.action || h.toStatus}</span>
                    {h.fromStatus && <span className="text-slate-500">({h.fromStatus} → {h.toStatus})</span>}
                    <span>by <strong>{h.actorName || h.actorId || 'User'}</strong></span>
                    {h.reason && <span className="text-rose-800">— Reason: {h.reason}</span>}
                    {h.notes && <span className="text-slate-600">— {h.notes}</span>}
                  </div>
                ))}
              </div>
            )}

            {/* Manager Decision Bar */}
            {opsActionMode === 'none' && (
              <div className="flex flex-wrap items-center justify-end gap-2 pt-2 border-t border-slate-200">
                {(canReview || canApproveOps) && ['SUBMITTED_FOR_REVIEW', 'IN_PROGRESS', 'CREATED', 'CORRECTION_REQUIRED'].includes(opsReviewTarget.operationalStatus) && (
                  <button
                    type="button"
                    data-testid="ops-request-correction-btn"
                    onClick={() => { setOpsActionMode('correct'); setOpsActionReason(''); }}
                    className="erp-btn-secondary border-rose-300 text-rose-800 hover:bg-rose-50"
                  >
                    <ShieldAlert size={14} /> Request Correction
                  </button>
                )}
                {canApproveOps && opsReviewTarget.operationalStatus === 'SUBMITTED_FOR_REVIEW' && (
                  <button
                    type="button"
                    data-testid="ops-approve-btn"
                    onClick={() => setOpsActionMode('approve')}
                    className="erp-btn-primary bg-emerald-700 hover:bg-emerald-800 border-emerald-700"
                  >
                    <UserCheck size={14} /> Approve Operational Harvest
                  </button>
                )}
                {canApproveOps && opsReviewTarget.operationalStatus === 'APPROVED' && opsReviewTarget.financialSettlementStatus !== 'settled' && (
                  <button
                    type="button"
                    data-testid="ops-post-corr-btn"
                    onClick={() => { setOpsActionMode('post_corr'); setOpsActionReason(''); }}
                    className="erp-btn-secondary border-amber-300 text-amber-900"
                  >
                    <Edit3 size={14} /> Post-Approval Operational Correction
                  </button>
                )}
                {canCancelOps && opsReviewTarget.operationalStatus !== 'CANCELLED' && opsReviewTarget.financialSettlementStatus !== 'settled' && (opsReviewTarget.operationalStatus !== 'APPROVED' || canApproveOps) && (
                  <button
                    type="button"
                    data-testid="ops-cancel-btn"
                    onClick={() => { setOpsActionMode('cancel'); setOpsActionReason(''); }}
                    className="erp-btn-secondary border-rose-300 text-rose-700"
                  >
                    Cancel Harvest
                  </button>
                )}
                <button type="button" onClick={() => setOpsReviewTarget(null)} className="erp-btn-secondary">Close</button>
              </div>
            )}

            {/* Sub-form: Request Correction */}
            {opsActionMode === 'correct' && (
              <form onSubmit={handleOpsRequestCorrection} className="p-3 rounded-lg border border-rose-200 bg-rose-50/70 space-y-2.5">
                <label className="block font-bold text-rose-900">Mandatory Reason for Returning to Staff Portal *</label>
                <textarea
                  required
                  rows={2}
                  data-testid="ops-correction-reason-input"
                  value={opsActionReason}
                  onChange={(e) => setOpsActionReason(e.target.value)}
                  placeholder="Specify exactly what staff must fix (e.g., verify weight slip or update count line 40/kg)..."
                  className="erp-input"
                />
                <div className="flex justify-end gap-2">
                  <button type="button" onClick={() => setOpsActionMode('none')} className="erp-btn-secondary">Back</button>
                  <button type="submit" disabled={saving} data-testid="ops-confirm-correction-btn" className="erp-btn-primary bg-rose-700 border-rose-700 hover:bg-rose-800">
                    {saving ? 'Returning...' : 'Return for Staff Correction'}
                  </button>
                </div>
              </form>
            )}

            {/* Sub-form: Approve Operational Harvest (Zero Financial Settlement) */}
            {opsActionMode === 'approve' && (
              <form onSubmit={handleOpsApprove} className="p-3 rounded-lg border border-emerald-200 bg-emerald-50/70 space-y-3">
                <div className="p-2 rounded bg-white border border-emerald-200 text-emerald-950 font-medium">
                  Operational approval validates count-wise weights, buyer details, and vehicle documents and creates a linked 1:1 <strong>DRAFT</strong> settlement (<span className="font-mono">settlementPaymentStatus: pending</span>). Farmer credit &amp; buyer ledgers remain untouched until verified financial settlement.
                </div>
                {isFinancial && !opsReviewTarget.commissionRestricted && opsBuyerEdits.length > 0 ? (
                  <div className="space-y-2">
                    <p className="font-bold text-emerald-950 text-[11px] uppercase">Per-Buyer Commission Agreement &amp; Unposted Recovery Terms (Finance Only)</p>
                    {opsBuyerEdits.map((ed, idx) => (
                      <div key={ed.allocationId} className="p-2.5 rounded border border-emerald-200 bg-white grid grid-cols-1 sm:grid-cols-5 gap-2 items-end">
                        <div className="sm:col-span-5 font-semibold text-slate-900">{ed.label}</div>
                        <div>
                          <label className="block text-[10px] text-slate-500 mb-0.5">Payment Mode</label>
                          <select
                            value={ed.paymentArrangement}
                            onChange={(ev) => setOpsBuyerEdits((ls) => ls.map((x, i) => (i === idx ? { ...x, paymentArrangement: ev.target.value } : x)))}
                            className="erp-input text-xs py-1"
                          >
                            <option value="FULL_VIA_KAKATIYA">Full Via Kakatiya</option>
                            <option value="CREDIT_RECOVERY_ONLY">Credit Recovery Only</option>
                            <option value="DIRECT_TO_FARMER">Direct To Farmer</option>
                          </select>
                        </div>
                        <div>
                          <label className="block text-[10px] text-slate-500 mb-0.5">Commission % (Buyer-Paid)</label>
                          <input
                            type="number"
                            min="0"
                            step="0.01"
                            disabled={ed.commissionWaived}
                            value={ed.commissionWaived ? '0' : ed.commissionPercent}
                            onChange={(ev) => setOpsBuyerEdits((ls) => ls.map((x, i) => (i === idx ? { ...x, commissionPercent: ev.target.value } : x)))}
                            className="erp-input text-xs py-1"
                          />
                        </div>
                        <div>
                          <label className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-700 py-1.5 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={ed.commissionWaived}
                              onChange={(ev) => setOpsBuyerEdits((ls) => ls.map((x, i) => (i === idx ? { ...x, commissionWaived: ev.target.checked } : x)))}
                            />
                            Waive Commission
                          </label>
                        </div>
                        <div>
                          <label className="block text-[10px] text-slate-500 mb-0.5">Proposed Recovery (₹)</label>
                          <input
                            type="number"
                            min="0"
                            step="1"
                            data-testid={`ops-buyer-recovery-${idx}`}
                            value={ed.proposedCreditRecovery}
                            onChange={(ev) => setOpsBuyerEdits((ls) => ls.map((x, i) => (i === idx ? { ...x, proposedCreditRecovery: ev.target.value } : x)))}
                            className="erp-input text-xs py-1"
                          />
                        </div>
                        <div>
                          <label className="block text-[10px] text-slate-500 mb-0.5">Override / Waiver Reason</label>
                          <input
                            value={ed.commissionOverrideReason}
                            onChange={(ev) => setOpsBuyerEdits((ls) => ls.map((x, i) => (i === idx ? { ...x, commissionOverrideReason: ev.target.value } : x)))}
                            placeholder="If changed from default"
                            className="erp-input text-xs py-1"
                          />
                        </div>
                      </div>
                    ))}
                    <div>
                      <label className="block font-semibold mb-1">Approval Remarks (Optional)</label>
                      <input
                        value={opsApprovalNotes}
                        onChange={(e) => setOpsApprovalNotes(e.target.value)}
                        placeholder="Verified slips & buyer weights"
                        className="erp-input"
                      />
                    </div>
                  </div>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block font-semibold mb-1">Proposed Credit Recovery ₹ (Optional, Unposted)</label>
                      <input
                        type="number"
                        min="0"
                        step="1"
                        value={opsProposedRecovery}
                        onChange={(e) => setOpsProposedRecovery(e.target.value)}
                        className="erp-input"
                      />
                    </div>
                    <div>
                      <label className="block font-semibold mb-1">Approval Remarks (Optional)</label>
                      <input
                        value={opsApprovalNotes}
                        onChange={(e) => setOpsApprovalNotes(e.target.value)}
                        placeholder="Verified slips & buyer weights"
                        className="erp-input"
                      />
                    </div>
                  </div>
                )}
                <div className="flex justify-end gap-2">
                  <button type="button" onClick={() => setOpsActionMode('none')} className="erp-btn-secondary">Back</button>
                  <button type="submit" disabled={saving} data-testid="ops-confirm-approve-btn" className="erp-btn-primary bg-emerald-700 border-emerald-700 hover:bg-emerald-800">
                    {saving ? 'Approving...' : 'Confirm Operational Approval'}
                  </button>
                </div>
              </form>
            )}

            {/* Sub-form: Cancel Operational Harvest */}
            {opsActionMode === 'cancel' && (
              <form onSubmit={handleOpsCancel} className="p-3 rounded-lg border border-rose-200 bg-rose-50/70 space-y-2.5">
                <label className="block font-bold text-rose-900">Mandatory Cancellation Reason *</label>
                <textarea
                  required
                  rows={2}
                  data-testid="ops-cancel-reason-input"
                  value={opsActionReason}
                  onChange={(e) => setOpsActionReason(e.target.value)}
                  placeholder="Why is this operational harvest being cancelled?"
                  className="erp-input"
                />
                <div className="flex justify-end gap-2">
                  <button type="button" onClick={() => setOpsActionMode('none')} className="erp-btn-secondary">Back</button>
                  <button type="submit" disabled={saving} className="erp-btn-primary bg-rose-700 border-rose-700 hover:bg-rose-800">
                    {saving ? 'Cancelling...' : 'Confirm Harvest Cancellation'}
                  </button>
                </div>
              </form>
            )}

            {/* Sub-form: Authorized Post-Approval Operational Correction */}
            {opsActionMode === 'post_corr' && (
              <form onSubmit={handlePostApprovalCorrection} className="p-3 rounded-lg border border-amber-300 bg-amber-50/60 space-y-3">
                <p className="font-bold text-amber-950">Audited Post-Approval Operational Correction (Draft Settlements Only)</p>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  <div>
                    <label className="block font-semibold mb-1">Actual Harvest Date</label>
                    <input type="date" value={postCorrForm.actualHarvestDate} onChange={(e) => setPostCorrForm((f) => ({ ...f, actualHarvestDate: e.target.value }))} className="erp-input" />
                  </div>
                  <div>
                    <label className="block font-semibold mb-1">Harvest Location</label>
                    <input value={postCorrForm.harvestLocation} onChange={(e) => setPostCorrForm((f) => ({ ...f, harvestLocation: e.target.value }))} className="erp-input" />
                  </div>
                  <div>
                    <label className="block font-semibold mb-1">Completion Notes</label>
                    <input value={postCorrForm.completionNotes} onChange={(e) => setPostCorrForm((f) => ({ ...f, completionNotes: e.target.value }))} className="erp-input" />
                  </div>
                </div>
                {!(Array.isArray(opsReviewTarget.buyerAllocations) && opsReviewTarget.buyerAllocations.length > 1) && (
                  <>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      <div>
                        <label className="block font-semibold mb-1">Vehicle Number</label>
                        <input value={postCorrForm.vehicleNumber} onChange={(e) => setPostCorrForm((f) => ({ ...f, vehicleNumber: e.target.value }))} className="erp-input" />
                      </div>
                      <div>
                        <label className="block font-semibold mb-1">Delivery Destination</label>
                        <input value={postCorrForm.deliveryDestination} onChange={(e) => setPostCorrForm((f) => ({ ...f, deliveryDestination: e.target.value }))} className="erp-input" />
                      </div>
                    </div>
                    <div className="space-y-1.5">
                      <div className="flex justify-between items-center">
                        <span className="font-semibold">Count-Wise Lines</span>
                        <button
                          type="button"
                          onClick={() =>
                            setPostCorrForm((f) => ({
                              ...f,
                              countLines: [...f.countLines, { countPerKg: '', weightKg: '', ratePerKg: '', notes: '' }],
                            }))
                          }
                          className="erp-btn-secondary py-0.5 px-2 text-xs"
                        >
                          + Add Count Row
                        </button>
                      </div>
                      {postCorrForm.countLines.map((cl, idx) => (
                        <div key={idx} className="grid grid-cols-4 gap-2">
                          <input type="number" step="0.1" min="0.1" placeholder="Count/kg" value={cl.countPerKg} onChange={(e) => setPostCorrForm((f) => ({ ...f, countLines: f.countLines.map((r, i) => i === idx ? { ...r, countPerKg: e.target.value } : r) }))} className="erp-input" />
                          <input type="number" step="0.01" min="0.01" placeholder="Weight kg" value={cl.weightKg} onChange={(e) => setPostCorrForm((f) => ({ ...f, countLines: f.countLines.map((r, i) => i === idx ? { ...r, weightKg: e.target.value } : r) }))} className="erp-input" />
                          <input type="number" step="0.01" min="0" placeholder="Rate ₹/kg" value={cl.ratePerKg} onChange={(e) => setPostCorrForm((f) => ({ ...f, countLines: f.countLines.map((r, i) => i === idx ? { ...r, ratePerKg: e.target.value } : r) }))} className="erp-input" />
                          <input placeholder="Notes" value={cl.notes} onChange={(e) => setPostCorrForm((f) => ({ ...f, countLines: f.countLines.map((r, i) => i === idx ? { ...r, notes: e.target.value } : r) }))} className="erp-input" />
                        </div>
                      ))}
                    </div>
                  </>
                )}
                <div>
                  <label className="block font-bold text-amber-950 mb-1">Mandatory Audit Correction Reason *</label>
                  <input required value={opsActionReason} onChange={(e) => setOpsActionReason(e.target.value)} placeholder="Reason for modifying an approved operational harvest..." className="erp-input" />
                </div>
                <div className="flex justify-end gap-2">
                  <button type="button" onClick={() => setOpsActionMode('none')} className="erp-btn-secondary">Back</button>
                  <button type="submit" disabled={saving} className="erp-btn-primary">Save Audited Correction</button>
                </div>
              </form>
            )}
          </div>
        )}
      </ErpModal>
      <ErpModal
        open={Boolean(linkOutsideModal)}
        onClose={() => setLinkOutsideModal(null)}
        title={`Link Outside Farmer to Shop Farmer Master — ${linkOutsideModal?.customerCode || ''}`}
        subtitle="Links historical harvests without duplicating records or forcing credit enrollment"
      >
        {linkOutsideModal && (
          <div className="space-y-4 text-xs">
            <div className="p-3 rounded bg-slate-50 border border-slate-200">
              <p><strong>Outside Farmer:</strong> {linkOutsideModal.name} ({linkOutsideModal.customerCode})</p>
              <p><strong>Mobile:</strong> {linkOutsideModal.mobileNumber} · <strong>Village:</strong> {linkOutsideModal.village}</p>
              <p><strong>Historical Harvests:</strong> {linkOutsideModal.harvestCount ?? 0} ({formatIndianNumber(linkOutsideModal.totalWeightKg || 0)} kg)</p>
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Select Existing Shop Farmer (Optional — leave empty to register fresh non-credit Shop Farmer)</label>
              <select value={linkTargetFarmerId} onChange={(e) => setLinkTargetFarmerId(e.target.value)} className="erp-input">
                <option value="">Create new non-credit Shop Farmer from {linkOutsideModal.name}</option>
                {farmers.map((f) => (
                  <option key={f._id} value={f._id}>
                    {f.farmerCode || 'FRM'} — {f.name} ({f.phoneNumber})
                  </option>
                ))}
              </select>
            </div>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setLinkOutsideModal(null)} className="erp-btn-secondary">Cancel</button>
              <button
                type="button"
                disabled={saving}
                onClick={async () => {
                  setSaving(true);
                  setError(null);
                  try {
                    const out = await shopErpApi.linkOutsideCustomerToFarmer(linkOutsideModal._id, {
                      ...(linkTargetFarmerId ? { shopFarmerId: linkTargetFarmerId } : {}),
                    });
                    setLinkOutsideModal(null);
                    setSuccess(`Linked ${linkOutsideModal.customerCode} to Shop Farmer ${out.shopFarmer?.farmerCode || ''} without duplicating historical harvests.`);
                    await loadAll();
                  } catch (err) {
                    setError(formatErpError(err));
                  } finally {
                    setSaving(false);
                  }
                }}
                className="erp-btn-primary"
              >
                Confirm Authorized Link
              </button>
            </div>
          </div>
        )}
      </ErpModal>
    </div>
  );
};
