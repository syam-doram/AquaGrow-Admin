import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Banknote,
  CheckCircle2,
  Clock,
  Eye,
  Filter,
  IndianRupee,
  Landmark,
  Layers,
  Lock,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  ShieldAlert,
  Trash2,
  UserCheck,
  Wallet,
  XCircle,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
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
import { hasErpPermission, isFinancialRole } from '../rbac/erpPermissions';
import { SearchableBuyerSelect } from '../components/SearchableBuyerSelect';
import { shopErpApi } from '../services/shopErpApi';
import {
  filterReceivablesForBuyer,
  hasBuyerSelectionForTargets,
  normalizeBuyerOptionsResponse,
} from '../utils/buyerSelectionHelpers';
import {
  formatDateDMY,
  formatDateTimeIST,
  formatErpError,
  formatINRFromPair,
  getIstDateKey,
} from '../utils/formatters';

interface AllocDraftLine {
  harvestSettlementId: string;
  buyerAllocationId: string;
  purpose: 'HARVEST_PROCEEDS' | 'FARMER_CREDIT_RECOVERY' | 'BUYER_COMMISSION' | 'OTHER_APPROVED_CHARGE';
  allocatedAmount: string;
}

export const ErpBuyerPaymentsPage: React.FC = () => {
  const { user } = useAuth();
  const financial = isFinancialRole(user?.role, user?.backendRole);
  const canCreate = hasErpPermission(user?.role, 'buyer_payments:create', user?.backendRole, (user as any)?.permissions);
  const canVerify = financial && hasErpPermission(user?.role, 'buyer_payments:verify', user?.backendRole, (user as any)?.permissions);
  const canReject = financial && hasErpPermission(user?.role, 'buyer_payments:reject', user?.backendRole, (user as any)?.permissions);
  const canAllocate = financial && hasErpPermission(user?.role, 'buyer_payments:allocate', user?.backendRole, (user as any)?.permissions);
  const canReverse = financial && hasErpPermission(user?.role, 'buyer_payments:reverse', user?.backendRole, (user as any)?.permissions);

  const [tab, setTab] = useState<'transactions' | 'receivables' | 'advances'>('transactions');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const [dashboard, setDashboard] = useState<any>(null);
  const [payments, setPayments] = useState<any[]>([]);
  const [totalPayments, setTotalPayments] = useState(0);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [receivables, setReceivables] = useState<any[]>([]);
  const [buyers, setBuyers] = useState<any[]>([]);
  const [buyersLoading, setBuyersLoading] = useState(false);
  const [buyersError, setBuyersError] = useState<string | null>(null);
  const [farmers, setFarmers] = useState<any[]>([]);

  // Filters
  const [q, setQ] = useState('');
  const [buyerFilter, setBuyerFilter] = useState('');
  const [farmerFilter, setFarmerFilter] = useState('');
  const [harvestRefFilter, setHarvestRefFilter] = useState('');
  const [methodFilter, setMethodFilter] = useState('ALL');
  const [partyFilter, setPartyFilter] = useState('ALL');
  const [verifFilter, setVerifFilter] = useState('ALL');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [overdueOnly, setOverdueOnly] = useState(false);

  // Modals
  const [showRecordModal, setShowRecordModal] = useState(false);
  const [verifyTarget, setVerifyTarget] = useState<any>(null);
  const [allocateTarget, setAllocateTarget] = useState<any>(null);
  const [reasonModal, setReasonModal] = useState<{ mode: 'reject' | 'reverse'; payment: any } | null>(null);
  const [detailData, setDetailData] = useState<{ payment: any; audits: any[] } | null>(null);
  const [busy, setBusy] = useState(false);

  // Record Form State
  const [recBuyerMode, setRecBuyerMode] = useState<'registered' | 'external'>('registered');
  const [recBuyerId, setRecBuyerId] = useState('');
  const [recExtName, setRecExtName] = useState('');
  const [recExtMobile, setRecExtMobile] = useState('');
  const [recExtCompany, setRecExtCompany] = useState('');
  const [recExtLocation, setRecExtLocation] = useState('');
  const [recPayerAcct, setRecPayerAcct] = useState('');
  const [recParty, setRecParty] = useState<'KAKATIYA' | 'FARMER'>('KAKATIYA');
  const [recReceivingAcct, setRecReceivingAcct] = useState('');
  const [recPaymentDate, setRecPaymentDate] = useState(() => getIstDateKey());
  const [recAmount, setRecAmount] = useState('');
  const [recMethod, setRecMethod] = useState<'CASH' | 'UPI' | 'NEFT' | 'RTGS' | 'IMPS' | 'CHEQUE' | 'OTHER'>('UPI');
  const [recUtr, setRecUtr] = useState('');
  const [recChequeNo, setRecChequeNo] = useState('');
  const [recChequeDate, setRecChequeDate] = useState('');
  const [recChequeBank, setRecChequeBank] = useState('');
  const [recProofType, setRecProofType] = useState('UPI_RECEIPT');
  const [recProofRef, setRecProofRef] = useState('');
  const [recProofUrl, setRecProofUrl] = useState('');
  const [recBankConfirmed, setRecBankConfirmed] = useState(false);
  const [recFarmerConfirmed, setRecFarmerConfirmed] = useState(false);
  const [recFarmerConfirmBy, setRecFarmerConfirmBy] = useState('');
  const [recNotes, setRecNotes] = useState('');
  const [recAllocs, setRecAllocs] = useState<AllocDraftLine[]>([]);
  const [recIdemKey, setRecIdemKey] = useState('');

  // Verify / Allocate modal states
  const [vProofType, setVProofType] = useState('BANK_STATEMENT');
  const [vProofRef, setVProofRef] = useState('');
  const [vProofUrl, setVProofUrl] = useState('');
  const [vBankConfirmed, setVBankConfirmed] = useState(true);
  const [vFarmerConfirmed, setVFarmerConfirmed] = useState(true);
  const [vFarmerConfirmBy, setVFarmerConfirmBy] = useState('');
  const [vNotes, setVNotes] = useState('');
  const [vAllocs, setVAllocs] = useState<AllocDraftLine[]>([]);
  const [reasonText, setReasonText] = useState('');

  const loadBuyers = useCallback(async () => {
    setBuyersLoading(true);
    setBuyersError(null);
    try {
      const buyersRes = await shopErpApi.listBuyers({ limit: 500 });
      setBuyers(normalizeBuyerOptionsResponse(buyersRes));
    } catch (err) {
      setBuyers([]);
      setBuyersError(formatErpError(err));
    } finally {
      setBuyersLoading(false);
    }
  }, []);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    if (buyers.length === 0) {
      setBuyersLoading(true);
      setBuyersError(null);
    }
    try {
      const [dashRes, listRes, recRes, buyersResult, farmersRes] = await Promise.all([
        shopErpApi.getBuyerPaymentsDashboard(),
        shopErpApi.listBuyerPayments({
          q: q.trim() || undefined,
          buyerId: buyerFilter || undefined,
          farmerId: farmerFilter || undefined,
          harvestReference: harvestRefFilter.trim() || undefined,
          from: fromDate || undefined,
          to: toDate || undefined,
          method: methodFilter !== 'ALL' ? methodFilter : undefined,
          receivingParty: partyFilter !== 'ALL' ? partyFilter : undefined,
          verificationStatus: verifFilter !== 'ALL' ? verifFilter : undefined,
          hasUnallocated: tab === 'advances' ? true : undefined,
          page,
          limit: 50,
        }),
        shopErpApi.listBuyerPaymentReceivables({
          q: q.trim() || undefined,
          buyerId: buyerFilter || undefined,
          farmerId: farmerFilter || undefined,
          harvestReference: harvestRefFilter.trim() || undefined,
          overdueOnly: overdueOnly || undefined,
        }),
        buyers.length === 0
          ? shopErpApi
              .listBuyers({ limit: 500 })
              .then((res) => ({ ok: true as const, res }))
              .catch((err) => ({ ok: false as const, err }))
          : Promise.resolve({ ok: true as const, res: { items: buyers } }),
        farmers.length === 0 ? shopErpApi.listShopFarmers({ limit: 200 }) : Promise.resolve({ farmers }),
      ]);
      setDashboard(dashRes);
      setPayments(Array.isArray(listRes?.items) ? listRes.items : []);
      setTotalPayments(Number(listRes?.total || 0));
      setTotalPages(Number(listRes?.totalPages || 1));
      setReceivables(Array.isArray(recRes?.items) ? recRes.items : []);
      if (buyers.length === 0) {
        if (buyersResult.ok) {
          setBuyers(normalizeBuyerOptionsResponse(buyersResult.res));
          setBuyersError(null);
        } else {
          setBuyers([]);
          setBuyersError(formatErpError('err' in buyersResult ? buyersResult.err : new Error('Failed to load buyers')));
        }
      }
      if (farmers.length === 0) {
        const fList = Array.isArray(farmersRes?.farmers) ? farmersRes.farmers : Array.isArray(farmersRes?.items) ? farmersRes.items : [];
        setFarmers(fList);
      }
    } catch (err) {
      setError(formatErpError(err));
    } finally {
      setLoading(false);
      setBuyersLoading(false);
    }
  }, [q, buyerFilter, farmerFilter, harvestRefFilter, fromDate, toDate, methodFilter, partyFilter, verifFilter, tab, page, overdueOnly]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const receivablesForPayer = useCallback(
    (bId?: string, extName?: string, extMobile?: string) =>
      filterReceivablesForBuyer({
        receivables,
        buyerMode: bId ? 'registered' : 'external',
        buyerId: bId,
        externalBuyerName: extName,
        externalBuyerMobile: extMobile,
      }),
    [receivables]
  );

  const canSelectRecTargets = hasBuyerSelectionForTargets({
    buyerMode: recBuyerMode,
    buyerId: recBuyerId,
    externalBuyerName: recExtName,
    externalBuyerMobile: recExtMobile,
  });

  const activeBuyersOnly = useMemo(() => buyers.filter((b) => b.isActive !== false), [buyers]);

  const recHistoricalBuyer = useMemo(() => {
    if (!recBuyerId || activeBuyersOnly.some((b) => b._id === recBuyerId)) return null;
    const known = buyers.find((b) => b._id === recBuyerId);
    if (known) return known;
    const r = receivables.find((it) => String(it.buyerId || '') === recBuyerId);
    if (!r) return null;
    return {
      _id: recBuyerId,
      buyerCode: r.buyerCode,
      buyerName: r.buyerName,
      mobileNumber: r.buyerMobile,
      isActive: false,
    };
  }, [recBuyerId, activeBuyersOnly, buyers, receivables]);

  const openRecordModal = (prefillRec?: any) => {
    setError(null);
    setRecIdemKey(`adm-bpay-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`);
    setRecPayerAcct('');
    setRecReceivingAcct('');
    setRecPaymentDate(getIstDateKey());
    setRecMethod('UPI');
    setRecUtr('');
    setRecChequeNo('');
    setRecChequeDate('');
    setRecChequeBank('');
    setRecProofType('UPI_RECEIPT');
    setRecProofRef('');
    setRecProofUrl('');
    setRecBankConfirmed(false);
    setRecFarmerConfirmed(false);
    setRecNotes('');

    if (prefillRec) {
      if (prefillRec.buyerId) {
        setRecBuyerMode('registered');
        setRecBuyerId(prefillRec.buyerId);
        setRecExtName('');
        setRecExtMobile('');
        setRecExtCompany('');
        setRecExtLocation('');
      } else {
        setRecBuyerMode('external');
        setRecBuyerId('');
        setRecExtName(prefillRec.buyerName || '');
        setRecExtMobile(prefillRec.buyerMobile || '');
        setRecExtCompany('');
        setRecExtLocation('');
      }
      const preferDirect =
        prefillRec.paymentArrangement === 'DIRECT_TO_FARMER' ||
        ((prefillRec.pendingDirectFarmerPaise || 0) > 0 && prefillRec.pendingKakatiyaReceivablePaise === 0);
      const party = preferDirect ? 'FARMER' : 'KAKATIYA';
      setRecParty(party);
      setRecFarmerConfirmBy(prefillRec.farmerName || '');
      const purpose: AllocDraftLine['purpose'] =
        party === 'FARMER'
          ? 'HARVEST_PROCEEDS'
          : prefillRec.paymentArrangement === 'CREDIT_RECOVERY_ONLY'
            ? 'FARMER_CREDIT_RECOVERY'
            : 'HARVEST_PROCEEDS';
      const sugPaise =
        party === 'FARMER'
          ? Number(prefillRec.pendingDirectFarmerPaise || 0)
          : Number(prefillRec.pendingKakatiyaReceivablePaise ?? prefillRec.grossValuePaise ?? 0);
      const rs = sugPaise > 0 ? (sugPaise / 100).toFixed(2) : '';
      setRecAmount(rs);
      setRecAllocs([
        {
          harvestSettlementId: prefillRec.harvestSettlementId,
          buyerAllocationId: prefillRec.buyerAllocationId,
          purpose,
          allocatedAmount: rs,
        },
      ]);
    } else {
      setRecBuyerMode('registered');
      setRecBuyerId('');
      setRecExtName('');
      setRecExtMobile('');
      setRecExtCompany('');
      setRecExtLocation('');
      setRecParty('KAKATIYA');
      setRecFarmerConfirmBy('');
      setRecAmount('');
      setRecAllocs([]);
    }
    setShowRecordModal(true);
  };

  const handleCreatePayment = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const numAmt = Number(recAmount);
    if (!Number.isFinite(numAmt) || numAmt <= 0) {
      setError('Amount must be greater than zero.');
      return;
    }
    if (recBuyerMode === 'registered' && !recBuyerId) {
      setError('Select a registered buyer.');
      return;
    }
    if (recBuyerMode === 'external' && !recExtName.trim()) {
      setError('Enter the external buyer name.');
      return;
    }
    const cleanTargetsCheck = recAllocs.filter((a) => a.harvestSettlementId && Number(a.allocatedAmount) > 0);
    const hasUnrelated = cleanTargetsCheck.some(
      (t) =>
        !recMatchingTargets.some(
          (mr) =>
            mr.harvestSettlementId === t.harvestSettlementId &&
            (!t.buyerAllocationId || mr.buyerAllocationId === t.buyerAllocationId)
        )
    );
    if (hasUnrelated) {
      setError('Allocation targets must belong strictly to the selected buyer.');
      return;
    }
    setBusy(true);
    try {
      const cleanTargets = recAllocs
        .filter((a) => a.harvestSettlementId && Number(a.allocatedAmount) > 0)
        .map((a) => ({
          harvestSettlementId: a.harvestSettlementId,
          buyerAllocationId: a.buyerAllocationId || undefined,
          purpose: a.purpose,
          allocatedAmount: Number(a.allocatedAmount),
        }));
      const matchedRec = receivables.find((r) => r.harvestSettlementId === cleanTargets[0]?.harvestSettlementId);
      const res = await shopErpApi.recordBuyerPayment(
        {
          buyerId: recBuyerMode === 'registered' ? recBuyerId : undefined,
          externalBuyerName: recBuyerMode === 'external' ? recExtName.trim() : undefined,
          externalBuyerMobile: recBuyerMode === 'external' ? recExtMobile.trim() || undefined : undefined,
          externalBuyerCompany: recBuyerMode === 'external' ? recExtCompany.trim() || undefined : undefined,
          externalBuyerLocation: recBuyerMode === 'external' ? recExtLocation.trim() || undefined : undefined,
          payerAccountRef: recPayerAcct.trim() || undefined,
          receivingParty: recParty,
          receivingAccountRef: recReceivingAcct.trim() || undefined,
          farmerId: recParty === 'FARMER' ? matchedRec?.farmerId : undefined,
          paymentDate: recPaymentDate,
          amount: numAmt,
          method: recMethod,
          utrReference: recUtr.trim() || undefined,
          chequeNumber: recMethod === 'CHEQUE' ? recChequeNo.trim() : undefined,
          chequeDate: recMethod === 'CHEQUE' && recChequeDate ? recChequeDate : undefined,
          chequeBankName: recMethod === 'CHEQUE' && recChequeBank.trim() ? recChequeBank.trim() : undefined,
          proofEvidence: {
            proofType: recProofType,
            proofRef: recProofRef.trim() || undefined,
            proofUrl: recProofUrl.trim() || undefined,
            bankEntryConfirmed: recBankConfirmed,
            farmerConfirmed: recFarmerConfirmed,
            farmerConfirmationBy: recFarmerConfirmBy.trim() || undefined,
          },
          notes: recNotes.trim() || undefined,
          requestedAllocations: cleanTargets,
        },
        recIdemKey
      );
      setShowRecordModal(false);
      setSuccess(`Recorded payment ${res?.payment?.paymentReference || ''} as Pending Verification.`);
      await loadData();
    } catch (err) {
      setError(formatErpError(err));
    } finally {
      setBusy(false);
    }
  };

  const openVerifyModal = (payment: any) => {
    setError(null);
    setVerifyTarget(payment);
    const prevType = payment.proofEvidence?.proofType || 'BANK_STATEMENT';
    setVProofType(
      payment.receivingParty === 'FARMER'
        ? prevType === 'SCREENSHOT'
          ? 'FARMER_CONFIRMATION'
          : prevType
        : payment.method === 'CHEQUE'
          ? 'CLEARED_CHEQUE'
          : prevType === 'SCREENSHOT'
            ? 'BANK_STATEMENT'
            : prevType
    );
    setVProofRef(payment.proofEvidence?.proofRef || '');
    setVProofUrl(payment.proofEvidence?.proofUrl || '');
    setVBankConfirmed(payment.receivingParty === 'KAKATIYA' ? true : Boolean(payment.proofEvidence?.bankEntryConfirmed));
    setVFarmerConfirmed(payment.receivingParty === 'FARMER' ? true : Boolean(payment.proofEvidence?.farmerConfirmed));
    setVFarmerConfirmBy(payment.proofEvidence?.farmerConfirmationBy || '');
    setVNotes('');

    const reqAllocs = Array.isArray(payment.requestedAllocations) ? payment.requestedAllocations : [];
    setVAllocs(
      reqAllocs.map((a: any) => ({
        harvestSettlementId: String(a.harvestSettlementId || ''),
        buyerAllocationId: String(a.buyerAllocationId || ''),
        purpose: a.purpose || 'HARVEST_PROCEEDS',
        allocatedAmount: String(((a.allocatedAmountPaise || 0) / 100).toFixed(2)),
      }))
    );
  };

  const handleMarkChequeCleared = async (payment: any, status: 'CLEARED' | 'BOUNCED', bounceReason?: string) => {
    setBusy(true);
    setError(null);
    try {
      const res = await shopErpApi.updateBuyerPaymentChequeStatus(payment._id, {
        chequeClearanceStatus: status,
        chequeBounceReason: bounceReason,
      });
      if (verifyTarget && verifyTarget._id === payment._id) {
        setVerifyTarget(res?.payment || res);
      }
      setSuccess(`Cheque ${payment.chequeNumber || payment.paymentReference} marked ${status}.`);
      await loadData();
    } catch (err) {
      setError(formatErpError(err));
    } finally {
      setBusy(false);
    }
  };

  const handleVerifyConfirm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!verifyTarget) return;
    setBusy(true);
    setError(null);
    try {
      const allocsPayload = vAllocs
        .filter((a) => a.harvestSettlementId && Number(a.allocatedAmount) > 0)
        .map((a) => ({
          harvestSettlementId: a.harvestSettlementId,
          buyerAllocationId: a.buyerAllocationId || undefined,
          purpose: a.purpose,
          allocatedAmount: Number(a.allocatedAmount),
        }));
      await shopErpApi.verifyBuyerPayment(verifyTarget._id, {
        proofEvidence: {
          proofType: vProofType,
          proofRef: vProofRef.trim() || undefined,
          proofUrl: vProofUrl.trim() || undefined,
          bankEntryConfirmed: vBankConfirmed,
          farmerConfirmed: vFarmerConfirmed,
          farmerConfirmationBy: vFarmerConfirmBy.trim() || undefined,
        },
        allocations: allocsPayload,
        verificationNotes: vNotes.trim() || undefined,
      });
      const ref = verifyTarget.paymentReference;
      setVerifyTarget(null);
      setSuccess(`Verified ${ref} cleanly. Buyer tracking rollups updated without altering Farmer Credit Ledger.`);
      await loadData();
    } catch (err) {
      setError(formatErpError(err));
    } finally {
      setBusy(false);
    }
  };

  const openAllocateModal = (payment: any) => {
    setError(null);
    setAllocateTarget(payment);
    const matching = receivablesForPayer(
      payment.buyerId?._id || payment.buyerId,
      payment.payerName,
      payment.payerMobile
    ).filter((r) => r.buyerPaymentStatus !== 'PAID');
    setVNotes('');
    setVAllocs(
      matching.length > 0
        ? [
            {
              harvestSettlementId: matching[0].harvestSettlementId,
              buyerAllocationId: matching[0].buyerAllocationId,
              purpose: payment.receivingParty === 'FARMER' ? 'HARVEST_PROCEEDS' : 'HARVEST_PROCEEDS',
              allocatedAmount: ((payment.unallocatedAmountPaise || 0) / 100).toFixed(2),
            },
          ]
        : []
    );
  };

  const handleAllocateBalanceConfirm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!allocateTarget) return;
    setBusy(true);
    setError(null);
    try {
      const allocsPayload = vAllocs
        .filter((a) => a.harvestSettlementId && Number(a.allocatedAmount) > 0)
        .map((a) => ({
          harvestSettlementId: a.harvestSettlementId,
          buyerAllocationId: a.buyerAllocationId || undefined,
          purpose: a.purpose,
          allocatedAmount: Number(a.allocatedAmount),
        }));
      await shopErpApi.allocateBuyerPayment(allocateTarget._id, {
        allocations: allocsPayload,
        notes: vNotes.trim() || undefined,
      });
      const ref = allocateTarget.paymentReference;
      setAllocateTarget(null);
      setSuccess(`Allocated advance balance on ${ref} cleanly.`);
      await loadData();
    } catch (err) {
      setError(formatErpError(err));
    } finally {
      setBusy(false);
    }
  };

  const handleReasonSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reasonModal) return;
    if (reasonText.trim().length < 3) {
      setError('Mandatory reason is required (at least 3 characters).');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      if (reasonModal.mode === 'reject') {
        await shopErpApi.rejectBuyerPayment(reasonModal.payment._id, { reason: reasonText.trim() });
        setSuccess(`Rejected ${reasonModal.payment.paymentReference} with reason.`);
      } else {
        const res = await shopErpApi.reverseBuyerPayment(reasonModal.payment._id, { reason: reasonText.trim() });
        setSuccess(`Reversed ${reasonModal.payment.paymentReference} cleanly (${res?.payment?.reversalEntryRef || 'BREV'}).`);
      }
      setReasonModal(null);
      setReasonText('');
      await loadData();
    } catch (err) {
      setError(formatErpError(err));
    } finally {
      setBusy(false);
    }
  };

  const inspectDetail = async (id: string) => {
    try {
      const res = await shopErpApi.getBuyerPaymentDetail(id);
      setDetailData(res);
    } catch (err) {
      setError(formatErpError(err));
    }
  };

  const recMatchingTargets = useMemo(() => {
    if (recBuyerMode === 'registered') {
      return receivablesForPayer(recBuyerId || undefined);
    }
    return receivablesForPayer(undefined, recExtName || undefined, recExtMobile || undefined);
  }, [receivablesForPayer, recBuyerMode, recBuyerId, recExtName, recExtMobile]);

  const verifyMatchingTargets = useMemo(() => {
    const p = verifyTarget || allocateTarget;
    if (!p) return [];
    const bId = p.buyerId?._id
      ? String(p.buyerId._id)
      : typeof p.buyerId === 'string' && p.buyerId
        ? p.buyerId
        : undefined;
    return receivablesForPayer(bId, p.payerName, p.payerMobile);
  }, [verifyTarget, allocateTarget, receivablesForPayer]);

  const modalAllocRupees = vAllocs.reduce((s, r) => s + (Number(r.allocatedAmount) || 0), 0);
  const modalCapRupees = verifyTarget
    ? Number(verifyTarget.amountPaise || 0) / 100
    : allocateTarget
      ? Number(allocateTarget.unallocatedAmountPaise || 0) / 100
      : 0;

  return (
    <div className="space-y-5">
      <ErpPageHeader
        title="Buyer Payment Management & Verified Money Transfers"
        subtitle="Track actual buyer transfers to Kakatiya vs direct payments to farmers, cheque clearance, multi-harvest allocations, unallocated advances & auditable reversals"
        breadcrumbs={[{ label: 'Shop ERP' }, { label: 'Harvests & Buyers' }, { label: 'Buyer Payments' }]}
        actions={
          <div className="flex items-center gap-2">
            <button type="button" onClick={loadData} className="erp-btn-secondary">
              <RefreshCw size={14} /> Refresh
            </button>
            {canCreate && (
              <button type="button" data-testid="admin-record-buyer-payment-btn" onClick={() => openRecordModal()} className="erp-btn-primary">
                <Plus size={14} /> Record Buyer Payment
              </button>
            )}
          </div>
        }
      />

      {/* Phase 4 Financial Safety Boundary Banner */}
      <div className="rounded-lg border border-blue-200 bg-blue-50 px-4 py-2.5 text-xs text-blue-900 flex items-start gap-2.5">
        <ShieldAlert className="w-4 h-4 text-blue-700 shrink-0 mt-0.5" />
        <div>
          <strong>Phase 4 Financial Boundary:</strong> Verifying buyer transfers updates buyer payment tracking & earmarked recovery balances only. Direct farmer payments are tracked separately from Kakatiya receipts. Farmer credit outstanding (<code className="font-mono">totalCreditPaise</code>), formal commission ledgers, and final farmer settlement postings remain untouched until Phase 5/6.
        </div>
      </div>

      {!financial && (
        <div className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-2.5 text-xs text-amber-900 flex items-center gap-2">
          <Lock size={14} className="shrink-0 text-amber-700" />
          <span>Financial totals, buyer commissions, account numbers & verification controls are restricted to Authorized Finance Admins.</span>
        </div>
      )}

      {error && <ErpErrorBanner message={error} onDismiss={() => setError(null)} onRetry={loadData} />}
      {success && <ErpSuccessBanner message={success} onDismiss={() => setSuccess(null)} />}

      {/* KPI Dashboard */}
      {financial ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3">
          <ErpKpiCard
            label="Expected to Kakatiya"
            value={formatINRFromPair(dashboard?.expectedToKakatiyaPaise ?? 0)}
            sublabel={`Total Buyer Oblig: ${formatINRFromPair(dashboard?.expectedBuyerObligationsPaise ?? 0)}`}
            tone="royal"
            icon={<Landmark size={18} />}
          />
          <ErpKpiCard
            label="Verified Receipts (Kakatiya)"
            value={formatINRFromPair(dashboard?.verifiedReceiptsKakatiyaPaise ?? 0)}
            sublabel="Confirmed in Kakatiya accounts"
            tone="emerald"
            icon={<CheckCircle2 size={18} />}
          />
          <ErpKpiCard
            label="Pending Kakatiya"
            value={formatINRFromPair(dashboard?.pendingReceiptsKakatiyaPaise ?? 0)}
            sublabel="Remaining Kakatiya receivable"
            tone="amber"
            icon={<Clock size={18} />}
          />
          <ErpKpiCard
            label="Awaiting Verification"
            value={formatINRFromPair(dashboard?.awaitingVerificationPaise ?? 0)}
            sublabel={`${dashboard?.awaitingVerificationCount ?? 0} pending queue item(s)`}
            tone="amber"
            onClick={() => { setTab('transactions'); setVerifFilter('PENDING_VERIFICATION'); }}
            icon={<ShieldAlert size={18} />}
          />
          <ErpKpiCard
            label="Direct Farmer Payments"
            value={formatINRFromPair(dashboard?.verifiedDirectFarmerPaise ?? 0)}
            sublabel={`Expected Direct: ${formatINRFromPair(dashboard?.expectedDirectFarmerPaise ?? 0)}`}
            tone="slate"
            icon={<UserCheck size={18} />}
          />
          <ErpKpiCard
            label="Overdue Receivables"
            value={formatINRFromPair(dashboard?.overdueKakatiyaPaise ?? 0)}
            sublabel={`Total Overdue: ${formatINRFromPair(dashboard?.overdueTotalPaise ?? 0)}`}
            tone="rose"
            onClick={() => { setTab('receivables'); setOverdueOnly(true); }}
            icon={<AlertTriangle size={18} />}
          />
          <ErpKpiCard
            label="Unallocated Advances"
            value={formatINRFromPair(dashboard?.unallocatedAdvancesPaise ?? 0)}
            sublabel="Ready for harvest allocation"
            tone="emerald"
            onClick={() => setTab('advances')}
            icon={<Wallet size={18} />}
          />
        </div>
      ) : (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <ErpKpiCard
            label="Awaiting Verification"
            value={formatINRFromPair(dashboard?.awaitingVerificationPaise ?? 0)}
            sublabel={`${dashboard?.awaitingVerificationCount ?? 0} transfer(s)`}
            tone="amber"
          />
          <ErpKpiCard
            label="Direct Farmer Verified"
            value={formatINRFromPair(dashboard?.verifiedDirectFarmerPaise ?? 0)}
            sublabel={`Pending Direct: ${formatINRFromPair(dashboard?.pendingDirectFarmerPaise ?? 0)}`}
            tone="emerald"
          />
          <ErpKpiCard
            label="Harvest Slices"
            value={`${dashboard?.allocationCounts?.unpaidCount ?? 0} / ${dashboard?.allocationCounts?.partialCount ?? 0} / ${dashboard?.allocationCounts?.paidCount ?? 0}`}
            sublabel="Unpaid / Partial / Paid"
            tone="royal"
          />
          <ErpKpiCard
            label="Rejected / Reversed"
            value={`${dashboard?.rejectedCount ?? 0} / ${dashboard?.reversedCount ?? 0}`}
            tone="slate"
          />
        </div>
      )}

      {/* Navigation Tabs + Comprehensive Filter Bar */}
      <div className="erp-card p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-1.5 bg-slate-100 p-1 rounded-lg">
            {[
              { id: 'transactions', label: `Transactions & Verification (${totalPayments})` },
              { id: 'receivables', label: `Receivables & Due Dates (${receivables.length})` },
              { id: 'advances', label: 'Unallocated Advances' },
            ].map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => { setTab(t.id as any); setPage(1); }}
                className={`px-3 py-1.5 rounded-md text-xs font-semibold transition cursor-pointer ${
                  tab === t.id ? 'bg-blue-900 text-white shadow-sm' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>
          {tab === 'receivables' && (
            <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={overdueOnly}
                onChange={(e) => setOverdueOnly(e.target.checked)}
                className="rounded border-slate-300"
              />
              Show Overdue Only
            </label>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-2.5">
          <div className="relative lg:col-span-2">
            <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={q}
              onChange={(e) => { setQ(e.target.value); setPage(1); }}
              placeholder="Search BPAY ref, UTR, cheque, buyer, farmer, harvest..."
              className="erp-input pl-8 text-xs"
            />
          </div>
          <select
            value={buyerFilter}
            onChange={(e) => { setBuyerFilter(e.target.value); setPage(1); }}
            className="erp-input text-xs"
          >
            <option value="">All Registered Buyers</option>
            {buyers.map((b) => (
              <option key={b._id} value={b._id}>{b.buyerCode} — {b.buyerName}</option>
            ))}
          </select>
          <select
            value={farmerFilter}
            onChange={(e) => { setFarmerFilter(e.target.value); setPage(1); }}
            className="erp-input text-xs"
          >
            <option value="">All Farmers</option>
            {farmers.map((f) => (
              <option key={f._id} value={f._id}>{f.farmerCode || ''} {f.name}</option>
            ))}
          </select>
          <select
            value={methodFilter}
            onChange={(e) => { setMethodFilter(e.target.value); setPage(1); }}
            className="erp-input text-xs"
          >
            <option value="ALL">All Payment Methods</option>
            <option value="UPI">UPI</option>
            <option value="NEFT">NEFT</option>
            <option value="RTGS">RTGS</option>
            <option value="IMPS">IMPS</option>
            <option value="CASH">Cash</option>
            <option value="CHEQUE">Cheque</option>
            <option value="OTHER">Other</option>
          </select>
          <select
            value={verifFilter}
            onChange={(e) => { setVerifFilter(e.target.value); setPage(1); }}
            className="erp-input text-xs"
          >
            <option value="ALL">All Verification Statuses</option>
            <option value="PENDING_VERIFICATION">Pending Verification</option>
            <option value="VERIFIED">Verified</option>
            <option value="REJECTED">Rejected</option>
            <option value="REVERSED">Reversed</option>
          </select>
          <input
            type="text"
            value={harvestRefFilter}
            onChange={(e) => { setHarvestRefFilter(e.target.value); setPage(1); }}
            placeholder="Filter Harvest Ref..."
            className="erp-input text-xs"
          />
          <select
            value={partyFilter}
            onChange={(e) => { setPartyFilter(e.target.value); setPage(1); }}
            className="erp-input text-xs"
          >
            <option value="ALL">All Receiving Parties</option>
            <option value="KAKATIYA">To Kakatiya</option>
            <option value="FARMER">Direct to Farmer</option>
          </select>
          <input
            type="date"
            value={fromDate}
            onChange={(e) => { setFromDate(e.target.value); setPage(1); }}
            title="From payment date"
            className="erp-input text-xs"
          />
          <input
            type="date"
            value={toDate}
            onChange={(e) => { setToDate(e.target.value); setPage(1); }}
            title="To payment date"
            className="erp-input text-xs"
          />
        </div>
      </div>

      {/* Main Content */}
      {loading ? (
        <ErpLoadingState />
      ) : tab === 'receivables' ? (
        receivables.length === 0 ? (
          <ErpEmptyState title="No receivables found" description="Approved harvests with buyer allocations will appear here." />
        ) : (
          <div className="erp-card overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-slate-600 uppercase text-[11px]">
                  <th className="py-2.5 px-3">Harvest & Date</th>
                  <th className="py-2.5 px-3">Farmer & Culture</th>
                  <th className="py-2.5 px-3">Buyer & Arrangement</th>
                  <th className="py-2.5 px-3">Due Date & Status</th>
                  <th className="py-2.5 px-3 text-right">Harvest Value</th>
                  {financial && <th className="py-2.5 px-3 text-right">Kakatiya (Exp / Ver / Pend)</th>}
                  <th className="py-2.5 px-3 text-right">Direct Farmer (Exp / Ver / Pend)</th>
                  <th className="py-2.5 px-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {receivables.map((r) => (
                  <tr key={r.key} className="hover:bg-slate-50">
                    <td className="py-2.5 px-3">
                      <p className="font-mono font-bold text-blue-800">{r.harvestReference}</p>
                      <p className="text-[11px] text-slate-500">Slice {r.buyerAllocationId} · {formatDateDMY(r.harvestDate)}</p>
                    </td>
                    <td className="py-2.5 px-3">
                      <Link to={`/erp/farmers/${r.farmerId}`} className="font-semibold text-slate-900 hover:underline">
                        {r.farmerName}
                      </Link>
                      <p className="text-[11px] text-slate-500">
                        {r.cultureId ? (
                          <Link to={`/erp/cultures/${r.cultureId}`} className="text-blue-700 hover:underline">
                            {r.cultureCode || 'Culture'} ({r.cultureStatus || 'active'})
                          </Link>
                        ) : 'Culture'}
                      </p>
                    </td>
                    <td className="py-2.5 px-3">
                      {r.buyerId ? (
                        <Link to={`/erp/buyers/${r.buyerId}`} className="font-semibold text-blue-800 hover:underline">
                          {r.buyerName} ({r.buyerCode})
                        </Link>
                      ) : (
                        <span className="font-semibold text-slate-900">{r.buyerName} <span className="text-amber-700 text-[10px]">(External)</span></span>
                      )}
                      <p className="text-[11px] text-slate-500">{r.paymentArrangement?.replace(/_/g, ' ')}</p>
                    </td>
                    <td className="py-2.5 px-3 space-y-1">
                      <ErpStatusBadge status={r.buyerPaymentStatus} />
                      <div className="text-[11px] text-slate-600">
                        {r.dueDate ? `Due ${formatDateDMY(r.dueDate)}` : 'No due date'}
                        {r.isOverdue && (
                          <span className="ml-1.5 px-1.5 py-0.5 rounded bg-rose-100 text-rose-800 font-bold text-[10px]">
                            OVERDUE {r.overdueDays}d
                          </span>
                        )}
                      </div>
                      {(r.verifiedRecoveryEarmarkedPaise ?? 0) > 0 && (
                        <span className="inline-block px-1.5 py-0.5 rounded bg-amber-50 border border-amber-200 text-amber-800 text-[10px] font-semibold">
                          Verified Recovery (Unposted): {formatINRFromPair(r.verifiedRecoveryEarmarkedPaise)}
                        </span>
                      )}
                    </td>
                    <td className="py-2.5 px-3 text-right font-semibold">
                      {formatINRFromPair(r.grossValuePaise)}
                      {financial && (r.buyerCommissionPaise ?? 0) > 0 && (
                        <p className="text-[10px] text-slate-500">+ Comm {formatINRFromPair(r.buyerCommissionPaise)}</p>
                      )}
                    </td>
                    {financial && (
                      <td className="py-2.5 px-3 text-right">
                        <p className="text-slate-700">Exp: {formatINRFromPair(r.expectedBuyerPaymentToKakatiyaPaise ?? 0)}</p>
                        <p className="text-emerald-700 font-semibold">Ver: {formatINRFromPair(r.verifiedPaidToKakatiyaPaise ?? 0)}</p>
                        <p className="text-amber-700">Pend: {formatINRFromPair(r.pendingKakatiyaReceivablePaise ?? 0)}</p>
                      </td>
                    )}
                    <td className="py-2.5 px-3 text-right">
                      <p className="text-slate-700">Exp: {formatINRFromPair(r.expectedBuyerPaymentToFarmerPaise ?? 0)}</p>
                      <p className="text-emerald-700 font-semibold">Ver: {formatINRFromPair(r.verifiedPaidDirectToFarmerPaise ?? 0)}</p>
                      <p className="text-slate-500">Pend: {formatINRFromPair(r.pendingDirectFarmerPaise ?? 0)}</p>
                    </td>
                    <td className="py-2.5 px-3 text-right">
                      {canCreate && r.buyerPaymentStatus !== 'PAID' && (
                        <button type="button" onClick={() => openRecordModal(r)} className="erp-btn-secondary py-1 px-2.5 text-[11px]">
                          <Plus size={12} /> Record Payment
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )
      ) : payments.length === 0 ? (
        <ErpEmptyState
          title={tab === 'advances' ? 'No unallocated buyer advances' : 'No buyer payments found'}
          description="Record a new buyer transfer or adjust your search filters."
        />
      ) : (
        <div className="erp-card overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-slate-600 uppercase text-[11px]">
                <th className="py-2.5 px-3">Payment Ref & Date</th>
                <th className="py-2.5 px-3">Payer Buyer</th>
                <th className="py-2.5 px-3">Channel & Method</th>
                <th className="py-2.5 px-3">Status & Cheque</th>
                <th className="py-2.5 px-3 text-right">Amount / Unallocated</th>
                <th className="py-2.5 px-3">Targets / Allocations</th>
                <th className="py-2.5 px-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {payments.map((p) => (
                <tr key={p._id} className="hover:bg-slate-50">
                  <td className="py-2.5 px-3">
                    <p className="font-mono font-bold text-blue-800">{p.paymentReference}</p>
                    <p className="text-[11px] text-slate-500">{formatDateDMY(p.paymentDate)}</p>
                    <p className="text-[10px] text-slate-400">By {p.recordedByName || 'User'}</p>
                  </td>
                  <td className="py-2.5 px-3">
                    {p.buyerId?._id ? (
                      <Link to={`/erp/buyers/${p.buyerId._id}`} className="font-semibold text-blue-800 hover:underline">
                        {p.payerName} ({p.buyerCodeSnapshot || p.buyerId.buyerCode})
                      </Link>
                    ) : (
                      <span className="font-semibold text-slate-900">{p.payerName} <span className="text-[10px] text-amber-700">(External)</span></span>
                    )}
                    {p.payerMobile && <p className="text-[11px] text-slate-500">{p.payerMobile}</p>}
                  </td>
                  <td className="py-2.5 px-3">
                    <span className={`px-2 py-0.5 rounded-full text-[10px] font-semibold border ${p.receivingParty === 'FARMER' ? 'bg-purple-50 text-purple-800 border-purple-200' : 'bg-blue-50 text-blue-800 border-blue-200'}`}>
                      {p.receivingParty === 'FARMER' ? 'Direct to Farmer' : 'To Kakatiya'}
                    </span>
                    <p className="text-[11px] font-semibold text-slate-800 mt-1">{p.method} {p.utrReference ? `· ${p.utrReference}` : ''}</p>
                    {p.chequeNumber && <p className="text-[11px] font-mono text-slate-600">Chq: {p.chequeNumber}</p>}
                  </td>
                  <td className="py-2.5 px-3 space-y-1">
                    <ErpStatusBadge
                      status={p.verificationStatus}
                      tone={p.verificationStatus === 'REVERSED' ? 'red' : undefined}
                    />
                    {p.method === 'CHEQUE' && (
                      <div className="flex flex-wrap items-center gap-1 mt-1">
                        <ErpStatusBadge status={p.chequeClearanceStatus} />
                        {canVerify && p.verificationStatus === 'PENDING_VERIFICATION' && p.chequeClearanceStatus === 'PENDING_CLEARANCE' && (
                          <button
                            type="button"
                            onClick={() => handleMarkChequeCleared(p, 'CLEARED')}
                            className="text-[10px] font-semibold text-emerald-700 underline cursor-pointer"
                          >
                            Mark Cleared
                          </button>
                        )}
                      </div>
                    )}
                    {p.reversalEntryRef && <p className="text-[10px] font-mono text-rose-700">{p.reversalEntryRef}</p>}
                  </td>
                  <td className="py-2.5 px-3 text-right">
                    <p className="font-bold text-slate-900">{formatINRFromPair(p.amountPaise)}</p>
                    {p.verificationStatus === 'VERIFIED' && (
                      <p className="text-[11px] text-slate-500">
                        Alloc: {formatINRFromPair(p.allocatedAmountPaise)}
                        {p.unallocatedAmountPaise > 0 && (
                          <span className="block text-amber-700 font-semibold">Unalloc: {formatINRFromPair(p.unallocatedAmountPaise)}</span>
                        )}
                      </p>
                    )}
                  </td>
                  <td className="py-2.5 px-3">
                    {((p.verificationStatus === 'VERIFIED' ? p.allocations : p.requestedAllocations) || []).length === 0 ? (
                      <span className="text-[11px] italic text-slate-500">Unallocated advance</span>
                    ) : (
                      <div className="space-y-0.5">
                        {(p.verificationStatus === 'VERIFIED' ? p.allocations : p.requestedAllocations).slice(0, 3).map((a: any, i: number) => (
                          <div key={i} className="text-[11px] text-slate-700">
                            <span className="font-mono font-semibold">{a.harvestReference}</span> · {a.purpose?.replace(/_/g, ' ')} ({formatINRFromPair(a.allocatedAmountPaise)})
                          </div>
                        ))}
                      </div>
                    )}
                  </td>
                  <td className="py-2.5 px-3 text-right">
                    <div className="flex items-center justify-end gap-1.5 flex-wrap">
                      <button type="button" onClick={() => inspectDetail(p._id)} className="erp-btn-secondary py-1 px-2 text-[11px]" title="Inspect details & audit history">
                        <Eye size={12} /> View
                      </button>
                      {canVerify && p.verificationStatus === 'PENDING_VERIFICATION' && (
                        <button type="button" onClick={() => openVerifyModal(p)} className="erp-btn-primary py-1 px-2.5 text-[11px]">
                          <CheckCircle2 size={12} /> Verify & Allocate
                        </button>
                      )}
                      {canAllocate && p.verificationStatus === 'VERIFIED' && p.unallocatedAmountPaise > 0 && (
                        <button type="button" onClick={() => openAllocateModal(p)} className="erp-btn-secondary py-1 px-2.5 text-[11px]">
                          <Layers size={12} /> Allocate Advance
                        </button>
                      )}
                      {canReject && p.verificationStatus === 'PENDING_VERIFICATION' && (
                        <button
                          type="button"
                          onClick={() => { setReasonModal({ mode: 'reject', payment: p }); setReasonText(''); }}
                          className="px-2 py-1 rounded border border-rose-200 bg-rose-50 text-rose-800 hover:bg-rose-100 text-[11px] font-semibold cursor-pointer"
                        >
                          Reject
                        </button>
                      )}
                      {canReverse && p.verificationStatus === 'VERIFIED' && (
                        <button
                          type="button"
                          onClick={() => { setReasonModal({ mode: 'reverse', payment: p }); setReasonText(''); }}
                          className="px-2 py-1 rounded border border-rose-200 bg-rose-50 text-rose-800 hover:bg-rose-100 text-[11px] font-semibold cursor-pointer"
                        >
                          <RotateCcw size={11} className="inline mr-0.5" /> Reverse
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <ErpPaginationBar page={page} totalPages={totalPages} total={totalPayments} limit={50} onPageChange={setPage} />
        </div>
      )}

      {/* Record Payment Modal */}
      <ErpModal open={showRecordModal} onClose={() => setShowRecordModal(false)} title="Record Buyer Payment Transfer" subtitle="Creates a PENDING_VERIFICATION payment requiring Financial Admin verification">
        <form onSubmit={handleCreatePayment} className="space-y-4 text-xs">
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => {
                if (recBuyerMode !== 'registered') {
                  setRecBuyerMode('registered');
                  setRecAllocs([]);
                }
              }}
              className={`py-2 rounded-lg font-semibold border cursor-pointer ${recBuyerMode === 'registered' ? 'bg-blue-900 text-white border-blue-900' : 'bg-slate-50 text-slate-700 border-slate-200'}`}
            >
              Registered Buyer Master
            </button>
            <button
              type="button"
              onClick={() => {
                if (recBuyerMode !== 'external') {
                  setRecBuyerMode('external');
                  setRecBuyerId('');
                  setRecAllocs([]);
                }
              }}
              className={`py-2 rounded-lg font-semibold border cursor-pointer ${recBuyerMode === 'external' ? 'bg-amber-600 text-white border-amber-600' : 'bg-slate-50 text-slate-700 border-slate-200'}`}
            >
              External Farmer-Arranged Buyer
            </button>
          </div>

          {recBuyerMode === 'registered' ? (
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Registered Buyer *</label>
              <SearchableBuyerSelect
                buyers={activeBuyersOnly}
                value={recBuyerId}
                onChange={(nextId) => {
                  if (nextId !== recBuyerId) {
                    setRecBuyerId(nextId);
                    setRecAllocs([]);
                  }
                }}
                historicalBuyer={recHistoricalBuyer}
                loading={buyersLoading}
                error={buyersError}
                onRetry={loadBuyers}
                allowClear
                required
                placeholder="-- Search & Select Registered Buyer --"
                testId="admin-payment-buyer-select"
              />
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">External Buyer Name *</label>
                <input
                  type="text"
                  value={recExtName}
                  onChange={(e) => {
                    const nextName = e.target.value;
                    setRecExtName(nextName);
                    const validKeys = new Set(
                      filterReceivablesForBuyer({
                        receivables,
                        buyerMode: 'external',
                        externalBuyerName: nextName,
                        externalBuyerMobile: recExtMobile,
                      }).map((mr) => `${mr.harvestSettlementId}::${mr.buyerAllocationId}`)
                    );
                    setRecAllocs((prev) =>
                      prev.filter((it) => validKeys.has(`${it.harvestSettlementId}::${it.buyerAllocationId}`))
                    );
                  }}
                  className="erp-input"
                  required
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">External Mobile</label>
                <input
                  type="text"
                  value={recExtMobile}
                  onChange={(e) => {
                    const nextMobile = e.target.value;
                    setRecExtMobile(nextMobile);
                    const validKeys = new Set(
                      filterReceivablesForBuyer({
                        receivables,
                        buyerMode: 'external',
                        externalBuyerName: recExtName,
                        externalBuyerMobile: nextMobile,
                      }).map((mr) => `${mr.harvestSettlementId}::${mr.buyerAllocationId}`)
                    );
                    setRecAllocs((prev) =>
                      prev.filter((it) => validKeys.has(`${it.harvestSettlementId}::${it.buyerAllocationId}`))
                    );
                  }}
                  className="erp-input"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Company</label>
                <input type="text" value={recExtCompany} onChange={(e) => setRecExtCompany(e.target.value)} className="erp-input" />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Location</label>
                <input type="text" value={recExtLocation} onChange={(e) => setRecExtLocation(e.target.value)} className="erp-input" />
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Receiving Party *</label>
              <select value={recParty} onChange={(e) => setRecParty(e.target.value as any)} className="erp-input">
                <option value="KAKATIYA">Kakatiya Aqua Needs</option>
                <option value="FARMER">Direct to Farmer</option>
              </select>
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Method *</label>
              <select value={recMethod} onChange={(e) => setRecMethod(e.target.value as any)} className="erp-input">
                <option value="UPI">UPI</option>
                <option value="NEFT">NEFT</option>
                <option value="RTGS">RTGS</option>
                <option value="IMPS">IMPS</option>
                <option value="CASH">Cash</option>
                <option value="CHEQUE">Cheque</option>
                <option value="OTHER">Other</option>
              </select>
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Amount (₹) *</label>
              <input type="number" step="0.01" min="0.01" value={recAmount} onChange={(e) => setRecAmount(e.target.value)} className="erp-input" required />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Payment Date *</label>
              <input type="date" value={recPaymentDate} onChange={(e) => setRecPaymentDate(e.target.value)} className="erp-input" required />
            </div>
            {recMethod === 'CHEQUE' ? (
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Cheque Number *</label>
                <input type="text" value={recChequeNo} onChange={(e) => setRecChequeNo(e.target.value)} className="erp-input" required />
              </div>
            ) : (
              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  UTR / Transaction Ref {['UPI', 'NEFT', 'RTGS', 'IMPS'].includes(recMethod) ? '*' : ''}
                </label>
                <input
                  type="text"
                  value={recUtr}
                  onChange={(e) => setRecUtr(e.target.value)}
                  className="erp-input"
                  required={['UPI', 'NEFT', 'RTGS', 'IMPS'].includes(recMethod)}
                />
              </div>
            )}
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Payer Account Ref (Masked)</label>
              <input type="text" value={recPayerAcct} onChange={(e) => setRecPayerAcct(e.target.value)} placeholder="e.g. SBI ****1234" className="erp-input" />
            </div>
          </div>

          {recMethod === 'CHEQUE' && (
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Cheque Date</label>
                <input type="date" value={recChequeDate} onChange={(e) => setRecChequeDate(e.target.value)} className="erp-input" />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Cheque Bank Name</label>
                <input type="text" value={recChequeBank} onChange={(e) => setRecChequeBank(e.target.value)} className="erp-input" />
              </div>
            </div>
          )}

          <div className="rounded-lg bg-slate-50 border border-slate-200 p-3 space-y-2.5">
            <p className="font-bold text-slate-800">Proof & Verification Evidence</p>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              <select value={recProofType} onChange={(e) => setRecProofType(e.target.value)} className="erp-input">
                <option value="SCREENSHOT">Screenshot (Requires verify proof)</option>
                <option value="UPI_RECEIPT">UPI Receipt</option>
                <option value="BANK_STATEMENT">Bank Statement</option>
                <option value="CASH_RECEIPT">Cash Receipt</option>
                <option value="DIRECT_TRANSFER_SLIP">Direct Transfer Slip</option>
                <option value="FARMER_CONFIRMATION">Farmer Confirmation</option>
              </select>
              <input type="text" value={recProofRef} onChange={(e) => setRecProofRef(e.target.value)} placeholder="Receipt / Statement Ref" className="erp-input" />
              <input type="text" value={recReceivingAcct} onChange={(e) => setRecReceivingAcct(e.target.value)} placeholder="Kakatiya/Farmer Acct Ref" className="erp-input" />
            </div>
          </div>

          <div className="rounded-lg bg-slate-50 border border-slate-200 p-3 space-y-2">
            <div className="flex items-center justify-between">
              <div>
                <p className="font-bold text-slate-800">Target Harvest Allocations (Optional)</p>
                <p className="text-[11px] text-slate-500">Leave empty to hold full payment as Unallocated Advance.</p>
              </div>
              <button
                type="button"
                disabled={!canSelectRecTargets || recMatchingTargets.length === 0}
                onClick={() =>
                  setRecAllocs((prev) => [
                    ...prev,
                    {
                      harvestSettlementId: recMatchingTargets[0]?.harvestSettlementId || '',
                      buyerAllocationId: recMatchingTargets[0]?.buyerAllocationId || 'BA-01',
                      purpose: 'HARVEST_PROCEEDS',
                      allocatedAmount: '',
                    },
                  ])
                }
                className="erp-btn-secondary py-1 px-2 text-[11px] disabled:opacity-40 disabled:cursor-not-allowed"
              >
                <Plus size={12} /> Add Target
              </button>
            </div>
            {!canSelectRecTargets ? (
              <p data-testid="admin-targets-select-buyer-hint" className="text-[11px] text-amber-700">
                {recBuyerMode === 'registered'
                  ? 'Select a registered buyer first to view their eligible harvest obligations.'
                  : 'Enter external buyer name or mobile to match their eligible harvest obligations.'}
              </p>
            ) : recMatchingTargets.length === 0 ? (
              <p data-testid="admin-targets-empty-hint" className="text-[11px] text-slate-500">
                No pending harvest obligations for this buyer. Leave empty to record an Unallocated Advance.
              </p>
            ) : null}
            {recAllocs.map((row, idx) => (
              <div key={idx} className="grid grid-cols-12 gap-2 items-center">
                <select
                  value={`${row.harvestSettlementId}::${row.buyerAllocationId}`}
                  onChange={(e) => {
                    const [hId, bId] = e.target.value.split('::');
                    setRecAllocs((prev) => prev.map((it, i) => (i === idx ? { ...it, harvestSettlementId: hId, buyerAllocationId: bId } : it)));
                  }}
                  className="col-span-5 erp-input text-xs"
                >
                  <option value="::">-- Select Harvest Allocation --</option>
                  {recMatchingTargets.map((mr) => (
                    <option key={mr.key} value={`${mr.harvestSettlementId}::${mr.buyerAllocationId}`}>
                      {mr.harvestReference} ({mr.buyerAllocationId}) — {mr.farmerName} ({formatINRFromPair(mr.grossValuePaise)})
                    </option>
                  ))}
                </select>
                <select
                  value={row.purpose}
                  onChange={(e) => setRecAllocs((prev) => prev.map((it, i) => (i === idx ? { ...it, purpose: e.target.value as any } : it)))}
                  className="col-span-3 erp-input text-xs"
                >
                  <option value="HARVEST_PROCEEDS">Harvest Proceeds</option>
                  {recParty === 'KAKATIYA' && <option value="FARMER_CREDIT_RECOVERY">Credit Recovery</option>}
                  {recParty === 'KAKATIYA' && financial && <option value="BUYER_COMMISSION">Buyer Commission</option>}
                  {recParty === 'KAKATIYA' && <option value="OTHER_APPROVED_CHARGE">Other Charge</option>}
                </select>
                <input
                  type="number"
                  step="0.01"
                  min="0.01"
                  value={row.allocatedAmount}
                  onChange={(e) => setRecAllocs((prev) => prev.map((it, i) => (i === idx ? { ...it, allocatedAmount: e.target.value } : it)))}
                  placeholder="₹"
                  className="col-span-3 erp-input text-xs"
                />
                <button type="button" onClick={() => setRecAllocs((prev) => prev.filter((_, i) => i !== idx))} className="col-span-1 text-rose-600 p-1">
                  <Trash2 size={14} />
                </button>
              </div>
            ))}
          </div>

          <textarea rows={2} value={recNotes} onChange={(e) => setRecNotes(e.target.value)} placeholder="Optional payment notes..." className="erp-input" />
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setShowRecordModal(false)} className="erp-btn-secondary">Cancel</button>
            <button type="submit" disabled={busy} className="erp-btn-primary">Submit for Verification</button>
          </div>
        </form>
      </ErpModal>

      {/* Verify & Allocate Modal */}
      <ErpModal
        open={Boolean(verifyTarget)}
        onClose={() => setVerifyTarget(null)}
        title={`Verify & Allocate Payment ${verifyTarget?.paymentReference || ''}`}
        subtitle={`${verifyTarget?.payerName || ''} · ${formatINRFromPair(verifyTarget?.amountPaise || 0)} (${verifyTarget?.method || ''})`}
      >
        {verifyTarget && (
          <form onSubmit={handleVerifyConfirm} className="space-y-4 text-xs">
            {verifyTarget.method === 'CHEQUE' && verifyTarget.chequeClearanceStatus !== 'CLEARED' && (
              <div className="rounded-lg border border-amber-300 bg-amber-50 p-3 flex flex-wrap items-center justify-between gap-2 text-amber-900">
                <span>
                  Cheque clearance status is <strong>{verifyTarget.chequeClearanceStatus}</strong>. Mark Cheque CLEARED before confirming verification.
                </span>
                <div className="flex gap-2">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => handleMarkChequeCleared(verifyTarget, 'CLEARED')}
                    className="px-2.5 py-1 rounded bg-emerald-700 text-white font-semibold cursor-pointer"
                  >
                    Mark Cheque CLEARED
                  </button>
                </div>
              </div>
            )}

            <div className="rounded-lg bg-slate-50 border border-slate-200 p-3 space-y-3">
              <p className="font-bold text-slate-800">Receipt Verification Evidence ({verifyTarget.receivingParty === 'FARMER' ? 'Direct to Farmer' : 'Kakatiya Account'})</p>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                <select value={vProofType} onChange={(e) => setVProofType(e.target.value)} className="erp-input">
                  <option value="BANK_STATEMENT">Bank Statement Entry</option>
                  <option value="CASH_RECEIPT">Signed Cash Receipt</option>
                  <option value="CLEARED_CHEQUE">Cleared Cheque Memo</option>
                  <option value="UPI_RECEIPT">Verified UPI Settled Receipt</option>
                  <option value="DIRECT_TRANSFER_SLIP">Direct Transfer Slip</option>
                  <option value="FARMER_CONFIRMATION">Farmer Confirmation</option>
                </select>
                <input type="text" value={vProofRef} onChange={(e) => setVProofRef(e.target.value)} placeholder="Bank Statement / Receipt Ref" className="erp-input" />
                <input type="text" value={vProofUrl} onChange={(e) => setVProofUrl(e.target.value)} placeholder="Proof URL" className="erp-input" />
              </div>
              {verifyTarget.receivingParty === 'KAKATIYA' ? (
                <label className="flex items-center gap-2 font-semibold text-slate-800 cursor-pointer">
                  <input type="checkbox" checked={vBankConfirmed} onChange={(e) => setVBankConfirmed(e.target.checked)} />
                  Confirmed actual receipt in Kakatiya bank statement / cash register
                </label>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <label className="flex items-center gap-2 font-semibold text-slate-800 cursor-pointer">
                    <input type="checkbox" checked={vFarmerConfirmed} onChange={(e) => setVFarmerConfirmed(e.target.checked)} />
                    Confirmed farmer received direct transfer
                  </label>
                  <input
                    type="text"
                    value={vFarmerConfirmBy}
                    onChange={(e) => setVFarmerConfirmBy(e.target.value)}
                    placeholder="Confirmed by (farmer name)"
                    className="erp-input"
                  />
                </div>
              )}
            </div>

            <div className="rounded-lg bg-slate-50 border border-slate-200 p-3 space-y-2.5">
              <div className="flex items-center justify-between">
                <div>
                  <p className="font-bold text-slate-800">Allocate Verified Amount Across Harvests</p>
                  <p className="text-[11px] text-slate-500">Unallocated excess stays safely on the buyer's Unallocated Advance balance.</p>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    setVAllocs((prev) => [
                      ...prev,
                      {
                        harvestSettlementId: verifyMatchingTargets[0]?.harvestSettlementId || '',
                        buyerAllocationId: verifyMatchingTargets[0]?.buyerAllocationId || 'BA-01',
                        purpose: 'HARVEST_PROCEEDS',
                        allocatedAmount: '',
                      },
                    ])
                  }
                  className="erp-btn-secondary py-1 px-2 text-[11px]"
                >
                  <Plus size={12} /> Add Allocation Line
                </button>
              </div>
              {vAllocs.map((row, idx) => (
                <div key={idx} className="grid grid-cols-12 gap-2 items-center">
                  <select
                    value={`${row.harvestSettlementId}::${row.buyerAllocationId}`}
                    onChange={(e) => {
                      const [hId, bId] = e.target.value.split('::');
                      setVAllocs((prev) => prev.map((it, i) => (i === idx ? { ...it, harvestSettlementId: hId, buyerAllocationId: bId } : it)));
                    }}
                    className="col-span-5 erp-input text-xs"
                  >
                    <option value="::">-- Select Harvest --</option>
                    {verifyMatchingTargets.map((mr) => (
                      <option key={mr.key} value={`${mr.harvestSettlementId}::${mr.buyerAllocationId}`}>
                        {mr.harvestReference} ({mr.buyerAllocationId}) — {mr.farmerName} ({formatINRFromPair(mr.grossValuePaise)})
                      </option>
                    ))}
                  </select>
                  <select
                    value={row.purpose}
                    onChange={(e) => setVAllocs((prev) => prev.map((it, i) => (i === idx ? { ...it, purpose: e.target.value as any } : it)))}
                    className="col-span-3 erp-input text-xs"
                  >
                    <option value="HARVEST_PROCEEDS">Harvest Proceeds</option>
                    {verifyTarget.receivingParty === 'KAKATIYA' && <option value="FARMER_CREDIT_RECOVERY">Credit Recovery</option>}
                    {verifyTarget.receivingParty === 'KAKATIYA' && <option value="BUYER_COMMISSION">Buyer Commission</option>}
                    {verifyTarget.receivingParty === 'KAKATIYA' && <option value="OTHER_APPROVED_CHARGE">Other Charge</option>}
                  </select>
                  <input
                    type="number"
                    step="0.01"
                    min="0.01"
                    value={row.allocatedAmount}
                    onChange={(e) => setVAllocs((prev) => prev.map((it, i) => (i === idx ? { ...it, allocatedAmount: e.target.value } : it)))}
                    placeholder="₹"
                    className="col-span-3 erp-input text-xs"
                  />
                  <button type="button" onClick={() => setVAllocs((prev) => prev.filter((_, i) => i !== idx))} className="col-span-1 text-rose-600 p-1">
                    <Trash2 size={14} />
                  </button>
                </div>
              ))}
              <div className="flex justify-between pt-2 border-t border-slate-200 font-semibold text-slate-700">
                <span>Allocated: ₹{modalAllocRupees.toLocaleString('en-IN', { minimumFractionDigits: 2 })}</span>
                <span>Remaining Unallocated Advance: ₹{Math.max(0, modalCapRupees - modalAllocRupees).toLocaleString('en-IN', { minimumFractionDigits: 2 })}</span>
              </div>
            </div>

            <input type="text" value={vNotes} onChange={(e) => setVNotes(e.target.value)} placeholder="Verification notes..." className="erp-input" />
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setVerifyTarget(null)} className="erp-btn-secondary">Cancel</button>
              <button type="submit" disabled={busy} className="erp-btn-primary">Verify & Post Tracking Allocations</button>
            </div>
          </form>
        )}
      </ErpModal>

      {/* Allocate Unallocated Advance Modal */}
      <ErpModal
        open={Boolean(allocateTarget)}
        onClose={() => setAllocateTarget(null)}
        title={`Allocate Unallocated Balance (${allocateTarget?.paymentReference || ''})`}
        subtitle={`Available Unallocated Balance: ${formatINRFromPair(allocateTarget?.unallocatedAmountPaise || 0)}`}
      >
        {allocateTarget && (
          <form onSubmit={handleAllocateBalanceConfirm} className="space-y-4 text-xs">
            <div className="flex items-center justify-between">
              <p className="font-semibold text-slate-700">Select target harvest allocations for {allocateTarget.payerName}:</p>
              <button
                type="button"
                onClick={() =>
                  setVAllocs((prev) => [
                    ...prev,
                    {
                      harvestSettlementId: verifyMatchingTargets[0]?.harvestSettlementId || '',
                      buyerAllocationId: verifyMatchingTargets[0]?.buyerAllocationId || 'BA-01',
                      purpose: 'HARVEST_PROCEEDS',
                      allocatedAmount: '',
                    },
                  ])
                }
                className="erp-btn-secondary py-1 px-2 text-[11px]"
              >
                <Plus size={12} /> Add Line
              </button>
            </div>
            {vAllocs.map((row, idx) => (
              <div key={idx} className="grid grid-cols-12 gap-2 items-center">
                <select
                  value={`${row.harvestSettlementId}::${row.buyerAllocationId}`}
                  onChange={(e) => {
                    const [hId, bId] = e.target.value.split('::');
                    setVAllocs((prev) => prev.map((it, i) => (i === idx ? { ...it, harvestSettlementId: hId, buyerAllocationId: bId } : it)));
                  }}
                  className="col-span-5 erp-input text-xs"
                >
                  <option value="::">-- Select Harvest --</option>
                  {verifyMatchingTargets.map((mr) => (
                    <option key={mr.key} value={`${mr.harvestSettlementId}::${mr.buyerAllocationId}`}>
                      {mr.harvestReference} ({mr.buyerAllocationId}) — {mr.farmerName} ({formatINRFromPair(mr.grossValuePaise)})
                    </option>
                  ))}
                </select>
                <select
                  value={row.purpose}
                  onChange={(e) => setVAllocs((prev) => prev.map((it, i) => (i === idx ? { ...it, purpose: e.target.value as any } : it)))}
                  className="col-span-3 erp-input text-xs"
                >
                  <option value="HARVEST_PROCEEDS">Harvest Proceeds</option>
                  {allocateTarget.receivingParty === 'KAKATIYA' && <option value="FARMER_CREDIT_RECOVERY">Credit Recovery</option>}
                  {allocateTarget.receivingParty === 'KAKATIYA' && <option value="BUYER_COMMISSION">Buyer Commission</option>}
                  {allocateTarget.receivingParty === 'KAKATIYA' && <option value="OTHER_APPROVED_CHARGE">Other Charge</option>}
                </select>
                <input
                  type="number"
                  step="0.01"
                  min="0.01"
                  value={row.allocatedAmount}
                  onChange={(e) => setVAllocs((prev) => prev.map((it, i) => (i === idx ? { ...it, allocatedAmount: e.target.value } : it)))}
                  placeholder="₹"
                  className="col-span-3 erp-input text-xs"
                />
                <button type="button" onClick={() => setVAllocs((prev) => prev.filter((_, i) => i !== idx))} className="col-span-1 text-rose-600 p-1">
                  <Trash2 size={14} />
                </button>
              </div>
            ))}
            <div className="flex justify-between pt-2 border-t border-slate-200 font-semibold">
              <span>Allocating Now: ₹{modalAllocRupees.toLocaleString('en-IN', { minimumFractionDigits: 2 })}</span>
              <span>Remaining Unallocated: ₹{Math.max(0, modalCapRupees - modalAllocRupees).toLocaleString('en-IN', { minimumFractionDigits: 2 })}</span>
            </div>
            <input type="text" value={vNotes} onChange={(e) => setVNotes(e.target.value)} placeholder="Allocation note..." className="erp-input" />
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setAllocateTarget(null)} className="erp-btn-secondary">Cancel</button>
              <button type="submit" disabled={busy || vAllocs.length === 0} className="erp-btn-primary">Confirm Allocation</button>
            </div>
          </form>
        )}
      </ErpModal>

      {/* Reject / Reverse Reason Modal */}
      <ErpModal
        open={Boolean(reasonModal)}
        onClose={() => setReasonModal(null)}
        title={reasonModal?.mode === 'reject' ? 'Reject Buyer Payment' : 'Reverse Verified Buyer Payment'}
        subtitle={`${reasonModal?.payment?.paymentReference || ''} · ${formatINRFromPair(reasonModal?.payment?.amountPaise || 0)}`}
        size="md"
      >
        <form onSubmit={handleReasonSubmit} className="space-y-4 text-xs">
          <div className="rounded-lg border border-rose-200 bg-rose-50 p-3 text-rose-900">
            {reasonModal?.mode === 'reject'
              ? 'Rejecting marks this unverified entry REJECTED permanently without deleting the audit record.'
              : 'Reversing creates an auditable BREV reversal entry, preserves the original record, and recalculates affected harvest balances back cleanly.'}
          </div>
          <div>
            <label className="block font-semibold text-slate-700 mb-1">Mandatory Reason *</label>
            <textarea rows={3} value={reasonText} onChange={(e) => setReasonText(e.target.value)} className="erp-input" required placeholder="Enter detailed reason (min 3 characters)..." />
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setReasonModal(null)} className="erp-btn-secondary">Cancel</button>
            <button type="submit" disabled={busy} className="px-4 py-2 rounded-lg bg-rose-700 text-white font-semibold hover:bg-rose-800 cursor-pointer">
              {reasonModal?.mode === 'reject' ? 'Confirm Rejection' : 'Confirm Reversal'}
            </button>
          </div>
        </form>
      </ErpModal>

      {/* Inspect Payment & Audit History Modal */}
      <ErpModal
        open={Boolean(detailData)}
        onClose={() => setDetailData(null)}
        title={`Payment Details — ${detailData?.payment?.paymentReference || ''}`}
        subtitle={`${detailData?.payment?.payerName || ''} · ${formatINRFromPair(detailData?.payment?.amountPaise || 0)}`}
      >
        {detailData && (
          <div className="space-y-4 text-xs">
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
              <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200">
                <p className="text-slate-500">Status</p>
                <ErpStatusBadge status={detailData.payment.verificationStatus} />
              </div>
              <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200">
                <p className="text-slate-500">Channel & Method</p>
                <p className="font-bold text-slate-900 mt-0.5">{detailData.payment.receivingParty} · {detailData.payment.method}</p>
              </div>
              <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200">
                <p className="text-slate-500">Reference / Cheque</p>
                <p className="font-mono font-bold text-slate-900 mt-0.5">{detailData.payment.utrReference || detailData.payment.chequeNumber || '—'}</p>
              </div>
              <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200">
                <p className="text-slate-500">Allocated / Unallocated</p>
                <p className="font-bold text-slate-900 mt-0.5">
                  {formatINRFromPair(detailData.payment.allocatedAmountPaise)} / {formatINRFromPair(detailData.payment.unallocatedAmountPaise)}
                </p>
              </div>
              <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200">
                <p className="text-slate-500">Proof Evidence</p>
                <p className="font-semibold text-slate-800 mt-0.5">{detailData.payment.proofEvidence?.proofType} {detailData.payment.proofEvidence?.proofRef ? `(${detailData.payment.proofEvidence.proofRef})` : ''}</p>
              </div>
              {financial && (
                <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200">
                  <p className="text-slate-500">Accounts (Payer → Recv)</p>
                  <p className="font-mono text-slate-800 mt-0.5">{detailData.payment.payerAccountRef || '—'} → {detailData.payment.receivingAccountRef || '—'}</p>
                </div>
              )}
            </div>

            {((detailData.payment.allocations || []).length > 0 || (detailData.payment.requestedAllocations || []).length > 0) && (
              <div>
                <h3 className="font-bold text-slate-800 mb-1.5">
                  {detailData.payment.verificationStatus === 'VERIFIED' ? 'Verified Harvest Allocations' : 'Allocation Lines'}
                </h3>
                <div className="border border-slate-200 rounded-lg divide-y divide-slate-100">
                  {(detailData.payment.verificationStatus === 'VERIFIED' ? detailData.payment.allocations : detailData.payment.requestedAllocations).map((a: any, idx: number) => (
                    <div key={idx} className="px-3 py-2 flex items-center justify-between">
                      <div>
                        <span className="font-mono font-bold text-blue-800">{a.harvestReference}</span>
                        <span className="mx-1.5 text-slate-400">·</span>
                        <span>Slice {a.buyerAllocationId}</span>
                        <span className="mx-1.5 text-slate-400">·</span>
                        <span className="font-semibold">{a.purpose?.replace(/_/g, ' ')}</span>
                        <span className="ml-2 text-slate-500">({a.status})</span>
                      </div>
                      <span className="font-bold text-slate-900">{formatINRFromPair(a.allocatedAmountPaise)}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            <div>
              <h3 className="font-bold text-slate-800 mb-1.5">Status Timeline ({(detailData.payment.statusHistory || []).length})</h3>
              <div className="space-y-1.5">
                {(detailData.payment.statusHistory || []).map((h: any, idx: number) => (
                  <div key={idx} className="p-2.5 rounded-lg bg-slate-50 border border-slate-200 flex justify-between gap-2">
                    <div>
                      <span className="font-bold text-slate-900">{h.action}</span>
                      <span className="text-slate-600"> by {h.actorName || 'User'} ({h.actorRole || ''})</span>
                      {(h.reason || h.notes) && <p className="text-slate-600 mt-0.5">{h.reason || h.notes}</p>}
                    </div>
                    <span className="text-slate-500 shrink-0">{formatDateTimeIST(h.timestamp)}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}
      </ErpModal>
    </div>
  );
};
