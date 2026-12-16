import React, { useCallback, useEffect, useState } from 'react';
import {
  ArrowLeft,
  Building2,
  Eye,
  EyeOff,
  FileText,
  History,
  Info,
  Landmark,
  Lock,
  MapPin,
  Pencil,
  Phone,
  Plus,
  UserCheck,
  UserX,
  Wallet,
  Wheat,
} from 'lucide-react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { useErpI18n } from '../i18n/erpLabels';
import { hasErpPermission, isFinancialRole } from '../rbac/erpPermissions';
import { shopErpApi } from '../services/shopErpApi';
import { validateBuyerFormInput, type BuyerFormFields } from '../utils/buyerHelpers';
import {
  formatDateDMY,
  formatDateTimeIST,
  formatErpError,
  formatIndianNumber,
  formatINRFromPair,
} from '../utils/formatters';
import {
  ErpConfirmDialog,
  ErpErrorBanner,
  ErpLoadingState,
  ErpModal,
  ErpPageHeader,
  ErpRestrictedPanel,
  ErpStatusBadge,
  ErpSuccessBanner,
} from '../components/ErpUi';

export const ErpBuyerDetailPage: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { user } = useAuth();
  const { t } = useErpI18n();

  const isFinancial = isFinancialRole(user?.role, user?.backendRole);
  const canEdit = hasErpPermission(user?.role, 'buyers:edit', user?.backendRole);
  const canManageFinance =
    isFinancial && hasErpPermission(user?.role, 'buyers:finance:manage', user?.backendRole);
  const canViewAudit =
    hasErpPermission(user?.role, 'buyers:view', user?.backendRole) ||
    hasErpPermission(user?.role, 'audit:view', user?.backendRole);
  const canViewHarvests = hasErpPermission(user?.role, 'harvests:review', user?.backendRole);

  const [buyer, setBuyer] = useState<any>(null);
  const [audits, setAudits] = useState<any[]>([]);
  const [harvests, setHarvests] = useState<any[]>([]);
  const [buyerPayData, setBuyerPayData] = useState<any>(null);
  const [activeTab, setActiveTab] = useState<'profile' | 'harvests' | 'payments'>('profile');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [revealAcct, setRevealAcct] = useState(false);

  // Edit profile modal
  const [editOpen, setEditOpen] = useState(false);
  const [editError, setEditError] = useState<string | null>(null);
  const [editReason, setEditReason] = useState('');
  const [editForm, setEditForm] = useState<BuyerFormFields>({
    buyerName: '',
    companyName: '',
    mobileNumber: '',
    alternateMobileNumber: '',
    contactPerson: '',
    location: '',
    officeAddress: '',
    factoryAddress: '',
    gstin: '',
    defaultCommissionPercent: '',
    paymentDueDays: '0',
    accountHolderName: '',
    bankName: '',
    accountNumber: '',
    ifscCode: '',
    notes: '',
  });

  // Dedicated Finance modal (Authorized Finance roles)
  const [finOpen, setFinOpen] = useState(false);
  const [finError, setFinError] = useState<string | null>(null);
  const [finForm, setFinForm] = useState({
    defaultCommissionPercent: '',
    paymentDueDays: '0',
    accountHolderName: '',
    bankName: '',
    accountNumber: '',
    ifscCode: '',
    reason: '',
  });

  // Add agreement document modal
  const [agrOpen, setAgrOpen] = useState(false);
  const [agrError, setAgrError] = useState<string | null>(null);
  const [agrForm, setAgrForm] = useState({
    documentType: 'procurement_agreement',
    title: '',
    documentNumber: '',
    fileUrl: '',
    signedAt: '',
    validUntil: '',
    notes: '',
  });

  // Status toggle confirmation
  const [statusConfirmOpen, setStatusConfirmOpen] = useState(false);
  const [statusReason, setStatusReason] = useState('');

  const loadBuyerDetail = useCallback(async () => {
    if (!id) return;
    setLoading(true);
    setError(null);
    try {
      const [bRes, auRes, hvRes, bpRes] = await Promise.allSettled([
        shopErpApi.getBuyer(id),
        canViewAudit ? shopErpApi.getBuyerAuditHistory(id) : Promise.resolve(null),
        shopErpApi.getBuyerHarvests(id),
        shopErpApi.getBuyerPaymentSummary(id),
      ]);
      if (bRes.status === 'fulfilled') setBuyer(bRes.value);
      else setError(formatErpError(bRes.reason));

      if (auRes.status === 'fulfilled' && auRes.value) {
        setAudits(Array.isArray(auRes.value?.logs) ? auRes.value.logs : []);
      }
      if (hvRes.status === 'fulfilled' && hvRes.value) {
        setHarvests(Array.isArray(hvRes.value?.items) ? hvRes.value.items : []);
      }
      if (bpRes.status === 'fulfilled' && bpRes.value) {
        setBuyerPayData(bpRes.value);
      }
    } finally {
      setLoading(false);
    }
  }, [id, canViewAudit]);

  useEffect(() => {
    loadBuyerDetail();
  }, [loadBuyerDetail]);

  const openEditProfile = () => {
    if (!buyer) return;
    setEditForm({
      buyerName: buyer.buyerName || '',
      companyName: buyer.companyName || '',
      mobileNumber: buyer.mobileNumber || '',
      alternateMobileNumber: buyer.alternateMobileNumber || '',
      contactPerson: buyer.contactPerson || '',
      location: buyer.location || '',
      officeAddress: buyer.officeAddress || '',
      factoryAddress: buyer.factoryAddress || '',
      gstin: buyer.gstin || '',
      defaultCommissionPercent:
        buyer.defaultCommissionPercent != null ? String(buyer.defaultCommissionPercent) : '',
      paymentDueDays: buyer.paymentDueDays != null ? String(buyer.paymentDueDays) : '0',
      accountHolderName: buyer.bankDetails?.accountHolderName || '',
      bankName: buyer.bankDetails?.bankName || '',
      accountNumber: buyer.bankDetails?.accountNumber || '',
      ifscCode: buyer.bankDetails?.ifscCode || '',
      notes: buyer.notes || '',
    });
    setEditReason('');
    setEditError(null);
    setEditOpen(true);
  };

  const openFinanceModal = () => {
    if (!buyer) return;
    setFinForm({
      defaultCommissionPercent:
        buyer.defaultCommissionPercent != null ? String(buyer.defaultCommissionPercent) : '',
      paymentDueDays: buyer.paymentDueDays != null ? String(buyer.paymentDueDays) : '0',
      accountHolderName: buyer.bankDetails?.accountHolderName || '',
      bankName: buyer.bankDetails?.bankName || '',
      accountNumber: buyer.bankDetails?.accountNumber || '',
      ifscCode: buyer.bankDetails?.ifscCode || '',
      reason: '',
    });
    setFinError(null);
    setFinOpen(true);
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!id || saving) return;
    const errMsg = validateBuyerFormInput(editForm, { includeFinance: false });
    if (errMsg) {
      setEditError(errMsg);
      return;
    }
    setSaving(true);
    setEditError(null);
    try {
      await shopErpApi.updateBuyer(id, {
        buyerName: editForm.buyerName.trim(),
        companyName: editForm.companyName.trim(),
        mobileNumber: editForm.mobileNumber.trim(),
        alternateMobileNumber: editForm.alternateMobileNumber.trim(),
        contactPerson: editForm.contactPerson.trim(),
        location: editForm.location.trim(),
        officeAddress: editForm.officeAddress.trim(),
        factoryAddress: editForm.factoryAddress.trim(),
        gstin: editForm.gstin.trim().toUpperCase(),
        notes: editForm.notes.trim(),
        reason: editReason.trim() || undefined,
      });
      setEditOpen(false);
      setSuccess('Buyer master profile updated and logged.');
      await loadBuyerDetail();
    } catch (err) {
      setEditError(formatErpError(err));
    } finally {
      setSaving(false);
    }
  };

  const handleSaveFinance = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!id || saving) return;
    if (finForm.defaultCommissionPercent.trim() !== '') {
      const c = Number(finForm.defaultCommissionPercent);
      if (!Number.isFinite(c) || c < 0 || c > 100) {
        setFinError('Default commission % must be between 0 and 100.');
        return;
      }
    }
    const due = Number(finForm.paymentDueDays || '0');
    if (!Number.isFinite(due) || !Number.isInteger(due) || due < 0 || due > 3650) {
      setFinError('Payment due days must be a whole integer between 0 and 3650.');
      return;
    }

    setSaving(true);
    setFinError(null);
    try {
      await shopErpApi.updateBuyerFinance(id, {
        defaultCommissionPercent:
          finForm.defaultCommissionPercent.trim() !== ''
            ? Number(finForm.defaultCommissionPercent)
            : null,
        paymentDueDays: due,
        bankDetails: {
          accountHolderName: finForm.accountHolderName.trim(),
          bankName: finForm.bankName.trim(),
          accountNumber: finForm.accountNumber.replace(/\s+/g, ''),
          ifscCode: finForm.ifscCode.trim().toUpperCase(),
        },
        reason: finForm.reason.trim() || undefined,
      });
      setFinOpen(false);
      setSuccess('Commission percentage, payment terms, and bank details updated.');
      await loadBuyerDetail();
    } catch (err) {
      setFinError(formatErpError(err));
    } finally {
      setSaving(false);
    }
  };

  const handleAddAgreement = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!id || saving) return;
    if (!agrForm.title.trim() && !agrForm.documentNumber.trim()) {
      setAgrError('Document title or reference number is required.');
      return;
    }
    setSaving(true);
    setAgrError(null);
    try {
      await shopErpApi.addBuyerAgreement(id, {
        documentType: agrForm.documentType,
        title: agrForm.title.trim() || agrForm.documentNumber.trim(),
        documentNumber: agrForm.documentNumber.trim() || undefined,
        fileUrl: agrForm.fileUrl.trim() || undefined,
        signedAt: agrForm.signedAt || undefined,
        validUntil: agrForm.validUntil || undefined,
        notes: agrForm.notes.trim() || undefined,
      });
      setAgrOpen(false);
      setAgrForm({
        documentType: 'procurement_agreement',
        title: '',
        documentNumber: '',
        fileUrl: '',
        signedAt: '',
        validUntil: '',
        notes: '',
      });
      setSuccess('Agreement document reference added.');
      await loadBuyerDetail();
    } catch (err) {
      setAgrError(formatErpError(err));
    } finally {
      setSaving(false);
    }
  };

  const handleToggleStatus = async () => {
    if (!id || !buyer || saving) return;
    setSaving(true);
    try {
      const nextActive = buyer.isActive === false;
      await shopErpApi.updateBuyerStatus(id, {
        isActive: nextActive,
        reason: statusReason.trim() || undefined,
      });
      setStatusConfirmOpen(false);
      setStatusReason('');
      setSuccess(`Buyer marked ${nextActive ? 'Active' : 'Inactive'}.`);
      await loadBuyerDetail();
    } catch (err) {
      setError(formatErpError(err));
      setStatusConfirmOpen(false);
    } finally {
      setSaving(false);
    }
  };

  if (loading && !buyer) {
    return <ErpLoadingState message={t('common.loading')} />;
  }

  if (!buyer) {
    return (
      <div className="space-y-4">
        {error && <ErpErrorBanner message={error} />}
        <button type="button" onClick={() => navigate('/erp/buyers')} className="erp-btn-secondary text-xs">
          <ArrowLeft size={14} /> Back to Buyer Management
        </button>
      </div>
    );
  }

  const agreements: any[] = Array.isArray(buyer.agreementDocuments) ? buyer.agreementDocuments : [];

  return (
    <div className="space-y-5">
      <ErpPageHeader
        title={`${buyer.buyerName} (${buyer.buyerCode})`}
        subtitle={buyer.companyName || 'Registered Harvest Buyer'}
        badge={buyer.isActive !== false ? t('buyers.active') : t('buyers.inactive')}
        breadcrumbs={[
          { label: t('nav.section.operations') },
          { label: t('nav.buyers') },
          { label: buyer.buyerCode },
        ]}
        actions={
          <>
            <button type="button" onClick={() => navigate('/erp/buyers')} className="erp-btn-secondary text-xs">
              <ArrowLeft size={14} /> Back to List
            </button>
            {canEdit && (
              <>
                <button type="button" onClick={openEditProfile} className="erp-btn-secondary text-xs">
                  <Pencil size={14} /> {t('buyers.editBtn')}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setStatusReason('');
                    setStatusConfirmOpen(true);
                  }}
                  className={buyer.isActive !== false ? 'erp-btn-secondary text-xs text-rose-700' : 'erp-btn-primary text-xs'}
                >
                  {buyer.isActive !== false ? <UserX size={14} /> : <UserCheck size={14} />}
                  {buyer.isActive !== false ? t('buyers.deactivate') : t('buyers.activate')}
                </button>
              </>
            )}
          </>
        }
      />

      {error && <ErpErrorBanner message={error} onDismiss={() => setError(null)} />}
      {success && <ErpSuccessBanner message={success} onDismiss={() => setSuccess(null)} />}

      {/* Phase 4 Buyer Tracking scope banner */}
      <div className="rounded-lg border border-blue-200 bg-blue-50/70 px-4 py-2.5 text-xs text-blue-950 flex items-center gap-2">
        <Info size={15} className="shrink-0 text-blue-700" />
        <span>
          Showing actual harvest slice shares, receivables, and verified payment transfers for <strong>{buyer.buyerCode}</strong>. Buyer Ledger &amp; Commission Receivable accounting remain scheduled for Phase 5.
        </span>
      </div>

      {/* Buyer Detail Navigation Tabs */}
      <div className="flex flex-wrap items-center gap-2 border-b border-slate-200 pb-2">
        <button
          type="button"
          onClick={() => setActiveTab('profile')}
          className={activeTab === 'profile' ? 'erp-btn-primary text-xs py-1.5' : 'erp-btn-secondary text-xs py-1.5'}
        >
          <Building2 size={14} /> Profile &amp; Agreements
        </button>
        <button
          type="button"
          data-testid="buyer-harvest-history-tab"
          onClick={() => setActiveTab('harvests')}
          className={activeTab === 'harvests' ? 'erp-btn-primary text-xs py-1.5' : 'erp-btn-secondary text-xs py-1.5'}
        >
          <Wheat size={14} /> {t('buyers.harvestHistory')} ({harvests.length})
        </button>
        <button
          type="button"
          data-testid="buyer-payments-tab"
          onClick={() => setActiveTab('payments')}
          className={activeTab === 'payments' ? 'erp-btn-primary text-xs py-1.5' : 'erp-btn-secondary text-xs py-1.5'}
        >
          <Wallet size={14} /> Payments &amp; Advances ({buyerPayData?.payments?.length ?? 0})
        </button>
      </div>

      {activeTab === 'payments' ? (
        <div className="space-y-4">
          {buyerPayData?.summary && (
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3 text-xs">
              {isFinancial && (
                <>
                  <div className="erp-card p-3 border-l-4 border-l-blue-700">
                    <span className="text-slate-500 text-[10px] uppercase font-bold block">Buyer Share Obligation</span>
                    <strong className="text-sm text-slate-900">{formatINRFromPair(buyerPayData.summary.expectedTotalObligationPaise)}</strong>
                    <span className="text-[11px] text-slate-500 block">Exp Kakatiya: {formatINRFromPair(buyerPayData.summary.expectedToKakatiyaPaise)}</span>
                  </div>
                  <div className="erp-card p-3 border-l-4 border-l-emerald-600">
                    <span className="text-slate-500 text-[10px] uppercase font-bold block">Verified → Kakatiya</span>
                    <strong className="text-sm text-emerald-800">{formatINRFromPair(buyerPayData.summary.verifiedPaidToKakatiyaPaise)}</strong>
                    <span className="text-[11px] text-amber-700 block">Pending: {formatINRFromPair(buyerPayData.summary.pendingKakatiyaReceivablePaise)}</span>
                  </div>
                  <div className="erp-card p-3 border-l-4 border-l-rose-600">
                    <span className="text-slate-500 text-[10px] uppercase font-bold block">Overdue (Kakatiya)</span>
                    <strong className="text-sm text-rose-700">{formatINRFromPair(buyerPayData.summary.overdueKakatiyaPaise)}</strong>
                  </div>
                </>
              )}
              <div className="erp-card p-3 border-l-4 border-l-slate-500">
                <span className="text-slate-500 text-[10px] uppercase font-bold block">Verified Direct → Farmer</span>
                <strong className="text-sm text-slate-900">{formatINRFromPair(buyerPayData.summary.verifiedPaidDirectToFarmerPaise)}</strong>
                <span className="text-[11px] text-slate-500 block">Pending: {formatINRFromPair(buyerPayData.summary.pendingDirectFarmerPaise)}</span>
              </div>
              <div className="erp-card p-3 border-l-4 border-l-amber-500">
                <span className="text-slate-500 text-[10px] uppercase font-bold block">Pending Verification</span>
                <strong className="text-sm text-amber-800">{formatINRFromPair(buyerPayData.summary.pendingVerificationPaise)}</strong>
              </div>
              <div className="erp-card p-3 border-l-4 border-l-emerald-500">
                <span className="text-slate-500 text-[10px] uppercase font-bold block">Unallocated Advances</span>
                <strong className="text-sm text-emerald-700">{formatINRFromPair(buyerPayData.summary.unallocatedAdvancesPaise)}</strong>
              </div>
            </div>
          )}

          <div className="erp-card overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-100 flex items-center justify-between bg-slate-50/70">
              <h3 className="text-xs font-bold uppercase text-slate-700">Harvest-Wise Receivables (Buyer Allocation Share Only)</h3>
              <Link to={`/erp/buyer-payments?buyerId=${buyer._id}`} className="text-xs font-semibold text-blue-700 hover:underline">
                Manage in Buyer Payments →
              </Link>
            </div>
            {(buyerPayData?.receivables || []).length === 0 ? (
              <div className="p-6 text-center text-xs text-slate-500">No harvest receivables for this buyer yet.</div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left erp-table text-xs">
                  <thead>
                    <tr>
                      <th>Harvest Ref</th>
                      <th>Farmer</th>
                      <th>Due Date</th>
                      <th className="text-right">Harvest Share</th>
                      {isFinancial && <th className="text-right">Paid / Pend Kakatiya</th>}
                      <th className="text-right">Direct Farmer</th>
                      <th>Payment Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(buyerPayData?.receivables || []).map((r: any) => (
                      <tr key={r.key}>
                        <td className="font-mono font-bold text-blue-900">{r.harvestReference} ({r.buyerAllocationId})</td>
                        <td>{r.farmerName}</td>
                        <td>
                          {r.dueDate ? formatDateDMY(r.dueDate) : '—'}
                          {r.isOverdue && <span className="ml-1 px-1 py-0.5 rounded bg-rose-100 text-rose-800 text-[10px] font-bold">OVERDUE {r.overdueDays}d</span>}
                        </td>
                        <td className="text-right font-semibold">{formatINRFromPair(r.grossValuePaise)}</td>
                        {isFinancial && (
                          <td className="text-right">
                            <span className="text-emerald-700 font-semibold">{formatINRFromPair(r.verifiedPaidToKakatiyaPaise)}</span>
                            <span className="text-slate-400"> / </span>
                            <span className="text-amber-700">{formatINRFromPair(r.pendingKakatiyaReceivablePaise)}</span>
                          </td>
                        )}
                        <td className="text-right">{formatINRFromPair(r.verifiedPaidDirectToFarmerPaise)} / {formatINRFromPair(r.pendingDirectFarmerPaise)}</td>
                        <td><ErpStatusBadge status={r.buyerPaymentStatus} /></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          <div className="erp-card overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-100 bg-slate-50/70">
              <h3 className="text-xs font-bold uppercase text-slate-700">Payment Transactions ({buyerPayData?.payments?.length ?? 0})</h3>
            </div>
            {(buyerPayData?.payments || []).length === 0 ? (
              <div className="p-6 text-center text-xs text-slate-500">No buyer payments recorded for {buyer.buyerCode} yet.</div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left erp-table text-xs">
                  <thead>
                    <tr>
                      <th>Payment Ref</th>
                      <th>Date</th>
                      <th>Channel &amp; Method</th>
                      <th>Ref / Cheque</th>
                      <th className="text-right">Amount</th>
                      <th className="text-right">Unallocated</th>
                      <th>Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(buyerPayData?.payments || []).map((p: any) => (
                      <tr key={p._id}>
                        <td className="font-mono font-bold text-blue-900">{p.paymentReference}</td>
                        <td>{formatDateDMY(p.paymentDate)}</td>
                        <td>{p.receivingParty === 'FARMER' ? 'Direct Farmer' : 'To Kakatiya'} · {p.method}</td>
                        <td className="font-mono">{p.utrReference || p.chequeNumber || '—'}</td>
                        <td className="text-right font-bold">{formatINRFromPair(p.amountPaise)}</td>
                        <td className="text-right text-amber-700">{formatINRFromPair(p.unallocatedAmountPaise)}</td>
                        <td><ErpStatusBadge status={p.verificationStatus} tone={p.verificationStatus === 'REVERSED' ? 'red' : undefined} /></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      ) : activeTab === 'harvests' ? (
        <div className="erp-card overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-100 flex flex-wrap items-center justify-between gap-2 bg-slate-50/70">
            <div>
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-700 flex items-center gap-1.5">
                <Wheat size={14} className="text-blue-700" /> Linked Harvest History ({harvests.length})
              </h3>
              <p className="text-[11px] text-slate-500 mt-0.5">
                Actual registered harvest allocations for {buyer.buyerCode} showing this buyer&apos;s slice share and verified payment status.
              </p>
            </div>
            {canViewHarvests && (
              <Link to={`/erp/harvests?buyerId=${buyer._id}`} className="erp-btn-secondary text-xs py-1 px-2.5">
                Open in Harvest Settlements →
              </Link>
            )}
          </div>
          {harvests.length === 0 ? (
            <div className="p-8 text-center text-xs text-slate-500">
              No harvest settlements linked to {buyer.buyerName} ({buyer.buyerCode}) yet.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left erp-table">
                <thead>
                  <tr>
                    <th>Harvest Date</th>
                    <th>Harvest Ref</th>
                    <th>Farmer</th>
                    <th>Culture ID</th>
                    <th>Harvest Type</th>
                    <th className="text-right">Count (/kg)</th>
                    <th className="text-right">Weight (kg)</th>
                    <th className="text-right">Rate (/kg)</th>
                    <th className="text-right">Gross Value</th>
                    <th>Status</th>
                  </tr>
                </thead>
                <tbody>
                  {harvests.map((h: any) => (
                    <tr key={h._id}>
                      <td className="text-xs whitespace-nowrap">{formatDateDMY(h.actualHarvestDate || h.plannedHarvestDate || h.harvestDate || h.createdAt)}</td>
                      <td className="font-mono text-xs font-bold text-blue-900">{h.harvestReference || h.settlementNumber || '—'}</td>
                      <td className="text-xs font-semibold text-slate-900">{h.farmerId?.name || h.farmerName || '—'}</td>
                      <td className="font-mono text-xs text-slate-700">{h.cultureId?.cultureId || '—'}</td>
                      <td className="text-xs">
                        <ErpStatusBadge
                          status={h.settlementType === 'final' ? 'completed' : 'active'}
                          label={h.settlementType === 'final' ? t('harvest.typeFinal') : t('harvest.typeParcel')}
                        />
                      </td>
                      <td className="text-xs text-right font-mono">
                        {Array.isArray(h.countLines) && h.countLines.length > 1
                          ? `${h.countLines.length} lots`
                          : h.countPerKg != null
                            ? formatIndianNumber(h.countPerKg)
                            : '—'}
                      </td>
                      <td className="text-xs text-right font-semibold">
                        {formatIndianNumber(h.acceptedWeightKg ?? h.weightKg ?? h.expectedWeightKg ?? 0)}
                        {h.isMultiBuyerHarvest && (
                          <div className="text-[10px] font-normal text-indigo-700" data-testid="buyer-slice-share-badge">
                            Share of {h.buyerCountInHarvest}-Buyer Harvest ({formatIndianNumber(h.fullHarvestWeightKg ?? 0)} kg total)
                          </div>
                        )}
                      </td>
                      <td className="text-xs text-right font-mono">{formatINRFromPair(h.ratePerKgPaise, h.ratePerKg)}</td>
                      <td className="text-xs text-right font-bold text-slate-900">
                        <div>{formatINRFromPair(h.grossValuePaise, h.grossValue)}</div>
                        {isFinancial && !h.commissionRestricted && Number(h.buyerCommissionPaise ?? 0) > 0 && (
                          <div className="text-[10px] font-normal text-blue-800">
                            Oblig: {formatINRFromPair(h.totalBuyerObligationPaise ?? h.grossValuePaise)} (Incl. {formatINRFromPair(h.buyerCommissionPaise)} Comm)
                          </div>
                        )}
                        {h.isMultiBuyerHarvest && h.fullHarvestGrossValuePaise != null && (
                          <div className="text-[10px] font-normal text-slate-500">
                            Full Harvest: {formatINRFromPair(h.fullHarvestGrossValuePaise)}
                          </div>
                        )}
                        {h.isEstimated && (
                          <div className="text-[10px] font-normal text-amber-700">Estimated</div>
                        )}
                      </td>
                      <td>
                        <div className="space-y-0.5">
                          <ErpStatusBadge status={h.operationalStatus || h.status} />
                          {h.financialSettlementStatus && (
                            <div className="text-[10px] text-slate-500">
                              Pay: {h.buyerPaymentStatus || 'pending'} · {h.financialSettlementStatus}
                            </div>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      ) : (
      <>
      {/* Main Details Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* Registered Buyer Information */}
        <div className="erp-card p-5 space-y-3">
          <div className="flex items-center justify-between border-b border-slate-100 pb-2">
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-600 flex items-center gap-1.5">
              <Building2 size={14} /> Registered Buyer Information
            </h3>
            <ErpStatusBadge status={buyer.isActive !== false ? 'active' : 'inactive'} />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
            <div>
              <p className="text-slate-500">{t('buyers.code')}</p>
              <p className="font-mono font-bold text-slate-900">{buyer.buyerCode}</p>
            </div>
            <div>
              <p className="text-slate-500">{t('buyers.company')}</p>
              <p className="font-semibold text-slate-900">{buyer.companyName || '—'}</p>
            </div>
            <div>
              <p className="text-slate-500 flex items-center gap-1"><Phone size={12} /> {t('buyers.mobile')}</p>
              <p className="font-mono font-semibold text-slate-900">{buyer.mobileNumber}</p>
            </div>
            <div>
              <p className="text-slate-500">{t('buyers.altMobile')}</p>
              <p className="font-mono text-slate-900">{buyer.alternateMobileNumber || '—'}</p>
            </div>
            <div>
              <p className="text-slate-500">{t('buyers.contactPerson')}</p>
              <p className="text-slate-900">{buyer.contactPerson || '—'}</p>
            </div>
            <div>
              <p className="text-slate-500 flex items-center gap-1"><MapPin size={12} /> {t('buyers.location')}</p>
              <p className="text-slate-900">{buyer.location || '—'}</p>
            </div>
            <div>
              <p className="text-slate-500">{t('buyers.gstin')}</p>
              <p className="font-mono text-slate-900">{buyer.gstin || 'Unregistered / Not Provided'}</p>
            </div>
            <div>
              <p className="text-slate-500">Created / Updated (IST)</p>
              <p className="text-slate-700">{formatDateTimeIST(buyer.updatedAt || buyer.createdAt)}</p>
            </div>
            <div className="sm:col-span-2">
              <p className="text-slate-500">{t('buyers.officeAddress')}</p>
              <p className="text-slate-900">{buyer.officeAddress || '—'}</p>
            </div>
            <div className="sm:col-span-2">
              <p className="text-slate-500">{t('buyers.factoryAddress')}</p>
              <p className="text-slate-900">{buyer.factoryAddress || '—'}</p>
            </div>
            {buyer.notes && (
              <div className="sm:col-span-2 p-2.5 rounded bg-slate-50 border border-slate-200">
                <p className="text-[11px] font-bold text-slate-500 mb-0.5">{t('buyers.notes')}</p>
                <p className="text-slate-800 whitespace-pre-wrap">{buyer.notes}</p>
              </div>
            )}
          </div>
        </div>

        {/* Commission Agreement, Payment Terms & Bank Details */}
        {isFinancial ? (
          <div className="erp-card p-5 space-y-3">
            <div className="flex items-center justify-between border-b border-slate-100 pb-2">
              <h3 className="text-xs font-bold uppercase tracking-wider text-blue-900 flex items-center gap-1.5">
                <Landmark size={14} /> Commission Agreement, Terms &amp; Bank Details
              </h3>
              {canManageFinance && (
                <button type="button" onClick={openFinanceModal} className="erp-btn-secondary text-xs py-1 px-2.5">
                  <Pencil size={12} /> Edit Terms &amp; Bank
                </button>
              )}
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div className="p-3 rounded-lg bg-blue-50/50 border border-blue-200">
                <p className="text-slate-500">{t('buyers.commission')}</p>
                <p className="text-lg font-extrabold text-blue-950">
                  {buyer.defaultCommissionPercent != null ? `${buyer.defaultCommissionPercent}%` : 'Not configured'}
                </p>
              </div>
              <div className="p-3 rounded-lg bg-slate-50 border border-slate-200">
                <p className="text-slate-500">{t('buyers.paymentDueDays')}</p>
                <p className="text-lg font-extrabold text-slate-900">
                  {buyer.paymentDueDays ?? 0} days
                </p>
              </div>
              <div>
                <p className="text-slate-500">{t('buyers.accountHolder')}</p>
                <p className="font-semibold text-slate-900">{buyer.bankDetails?.accountHolderName || '—'}</p>
              </div>
              <div>
                <p className="text-slate-500">{t('buyers.bankName')}</p>
                <p className="font-semibold text-slate-900">{buyer.bankDetails?.bankName || '—'}</p>
              </div>
              <div>
                <p className="text-slate-500">{t('buyers.accountNumber')}</p>
                <div className="flex items-center gap-2">
                  <p className="font-mono font-semibold text-slate-900">
                    {buyer.bankDetails?.accountNumber
                      ? revealAcct
                        ? buyer.bankDetails.accountNumber
                        : buyer.bankDetails.accountNumberMasked || '••••'
                      : '—'}
                  </p>
                  {buyer.bankDetails?.accountNumber && (
                    <button
                      type="button"
                      onClick={() => setRevealAcct((v) => !v)}
                      className="text-blue-700 hover:underline text-[11px] inline-flex items-center gap-0.5 cursor-pointer"
                    >
                      {revealAcct ? <EyeOff size={12} /> : <Eye size={12} />}
                      {revealAcct ? 'Hide' : 'Show'}
                    </button>
                  )}
                </div>
              </div>
              <div>
                <p className="text-slate-500">{t('buyers.ifsc')}</p>
                <p className="font-mono font-semibold text-slate-900">{buyer.bankDetails?.ifscCode || '—'}</p>
              </div>
            </div>
          </div>
        ) : (
          <ErpRestrictedPanel
            title={t('buyers.financeRestrictedTitle')}
            description={t('buyers.financeRestrictedDesc')}
          />
        )}
      </div>

      {/* Agreement Documents */}
      <div className="erp-card p-5 space-y-3">
        <div className="flex items-center justify-between border-b border-slate-100 pb-2">
          <h3 className="text-xs font-bold uppercase tracking-wider text-slate-600 flex items-center gap-1.5">
            <FileText size={14} /> {t('buyers.agreements')} ({agreements.length})
          </h3>
          {(canEdit || canManageFinance) && (
            <button type="button" onClick={() => setAgrOpen(true)} className="erp-btn-secondary text-xs py-1 px-2.5">
              <Plus size={12} /> Add Agreement Ref
            </button>
          )}
        </div>
        {agreements.length === 0 ? (
          <p className="text-xs text-slate-500">No agreement document references attached yet.</p>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
            {agreements.map((doc: any, idx: number) => (
              <div key={doc._id || idx} className="p-3 rounded-lg border border-slate-200 bg-slate-50/70 space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <strong className="text-slate-900">{doc.title}</strong>
                  <ErpStatusBadge status={doc.status || 'verified'} />
                </div>
                <p className="text-[11px] text-slate-600 font-mono">
                  {doc.documentType} {doc.documentNumber ? `· Ref: ${doc.documentNumber}` : ''}
                </p>
                {(doc.signedAt || doc.validUntil) && (
                  <p className="text-[11px] text-slate-500">
                    {doc.signedAt ? `Signed: ${formatDateDMY(doc.signedAt)}` : ''}
                    {doc.signedAt && doc.validUntil ? ' · ' : ''}
                    {doc.validUntil ? `Valid until: ${formatDateDMY(doc.validUntil)}` : ''}
                  </p>
                )}
                {doc.fileUrl && (
                  <a
                    href={doc.fileUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="text-[11px] text-blue-700 hover:underline inline-block"
                  >
                    View Reference Link
                  </a>
                )}
                {doc.notes && <p className="text-[11px] text-slate-600">{doc.notes}</p>}
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Audit History */}
      {canViewAudit && (
        <div className="erp-card p-5 space-y-2.5">
          <h3 className="text-xs font-bold uppercase tracking-wider text-slate-600 flex items-center gap-1.5">
            <History size={14} /> {t('buyers.auditHistory')} ({audits.length})
          </h3>
          {audits.length === 0 ? (
            <p className="text-xs text-slate-500">No audit history entries recorded.</p>
          ) : (
            <div className="space-y-2 max-h-72 overflow-y-auto text-xs">
              {audits.map((log: any) => (
                <div key={log._id} className="p-2.5 rounded border border-slate-200 bg-slate-50/70 space-y-1">
                  <div className="flex flex-wrap justify-between gap-2">
                    <span>
                      <strong className="font-mono text-blue-950">{log.action}</strong>
                      {log.reason ? ` — ${log.reason}` : ''}
                      {log.metadata?.updatedByName ? ` · by ${log.metadata.updatedByName}` : ''}
                    </span>
                    <span className="text-slate-500 whitespace-nowrap">{formatDateTimeIST(log.createdAt)}</span>
                  </div>
                  {Array.isArray(log.metadata?.changedFields) && log.metadata.changedFields.length > 0 && (
                    <div className="text-[11px] text-slate-600 pl-2 border-l-2 border-blue-200 space-y-0.5">
                      {log.metadata.changedFields.map((cf: any, idx: number) => (
                        <p key={idx}>
                          <span className="font-mono font-semibold">{cf.field}</span>:{' '}
                          {typeof cf.oldValue === 'object' ? JSON.stringify(cf.oldValue) : String(cf.oldValue ?? '—')}{' '}
                          → {typeof cf.newValue === 'object' ? JSON.stringify(cf.newValue) : String(cf.newValue ?? '—')}
                        </p>
                      ))}
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}
      </>
      )}

      {/* Edit Profile Modal */}
      <ErpModal
        open={editOpen}
        onClose={() => { setEditOpen(false); setEditError(null); }}
        title={`${t('buyers.editBtn')} — ${buyer.buyerCode}`}
        subtitle="Buyer Code remains immutable. Bank details & commission require Authorized Finance role."
        size="lg"
      >
        <form onSubmit={handleSaveProfile} className="space-y-3 text-xs">
          {editError && <ErpErrorBanner message={editError} onDismiss={() => setEditError(null)} />}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="font-bold text-slate-700">{t('buyers.name')} *</label>
              <input required value={editForm.buyerName} onChange={(e) => setEditForm({ ...editForm, buyerName: e.target.value })} className="erp-input mt-1" />
            </div>
            <div>
              <label className="font-bold text-slate-700">{t('buyers.company')}</label>
              <input value={editForm.companyName} onChange={(e) => setEditForm({ ...editForm, companyName: e.target.value })} className="erp-input mt-1" />
            </div>
            <div>
              <label className="font-bold text-slate-700">{t('buyers.mobile')} *</label>
              <input required value={editForm.mobileNumber} onChange={(e) => setEditForm({ ...editForm, mobileNumber: e.target.value })} className="erp-input mt-1 font-mono" />
            </div>
            <div>
              <label className="font-bold text-slate-700">{t('buyers.altMobile')}</label>
              <input value={editForm.alternateMobileNumber} onChange={(e) => setEditForm({ ...editForm, alternateMobileNumber: e.target.value })} className="erp-input mt-1 font-mono" />
            </div>
            <div>
              <label className="font-bold text-slate-700">{t('buyers.contactPerson')}</label>
              <input value={editForm.contactPerson} onChange={(e) => setEditForm({ ...editForm, contactPerson: e.target.value })} className="erp-input mt-1" />
            </div>
            <div>
              <label className="font-bold text-slate-700">{t('buyers.location')}</label>
              <input value={editForm.location} onChange={(e) => setEditForm({ ...editForm, location: e.target.value })} className="erp-input mt-1" />
            </div>
            <div>
              <label className="font-bold text-slate-700">{t('buyers.gstin')}</label>
              <input value={editForm.gstin} onChange={(e) => setEditForm({ ...editForm, gstin: e.target.value.toUpperCase() })} maxLength={15} className="erp-input mt-1 font-mono uppercase" />
            </div>
            <div>
              <label className="font-bold text-slate-700">Edit Reason (Audit)</label>
              <input value={editReason} onChange={(e) => setEditReason(e.target.value)} placeholder="e.g. Updated factory address" className="erp-input mt-1" />
            </div>
            <div className="sm:col-span-2">
              <label className="font-bold text-slate-700">{t('buyers.officeAddress')}</label>
              <input value={editForm.officeAddress} onChange={(e) => setEditForm({ ...editForm, officeAddress: e.target.value })} className="erp-input mt-1" />
            </div>
            <div className="sm:col-span-2">
              <label className="font-bold text-slate-700">{t('buyers.factoryAddress')}</label>
              <input value={editForm.factoryAddress} onChange={(e) => setEditForm({ ...editForm, factoryAddress: e.target.value })} className="erp-input mt-1" />
            </div>
            <div className="sm:col-span-2">
              <label className="font-bold text-slate-700">{t('buyers.notes')}</label>
              <textarea rows={2} value={editForm.notes} onChange={(e) => setEditForm({ ...editForm, notes: e.target.value })} className="erp-input mt-1" />
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
            <button type="button" onClick={() => setEditOpen(false)} className="erp-btn-secondary">{t('common.cancel')}</button>
            <button type="submit" disabled={saving} className="erp-btn-primary">{saving ? 'Saving...' : t('common.save')}</button>
          </div>
        </form>
      </ErpModal>

      {/* Finance Terms & Bank Modal */}
      {canManageFinance && (
        <ErpModal
          open={finOpen}
          onClose={() => { setFinOpen(false); setFinError(null); }}
          title={`Commission & Bank Settings — ${buyer.buyerCode}`}
          subtitle="Restricted to Authorized Finance roles. All modifications are written to the immutable audit trail."
          size="md"
        >
          <form onSubmit={handleSaveFinance} className="space-y-3 text-xs">
            {finError && <ErpErrorBanner message={finError} onDismiss={() => setFinError(null)} />}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="font-bold text-slate-700">{t('buyers.commission')}</label>
                <input type="number" min={0} max={100} step="0.01" value={finForm.defaultCommissionPercent} onChange={(e) => setFinForm({ ...finForm, defaultCommissionPercent: e.target.value })} className="erp-input mt-1" />
              </div>
              <div>
                <label className="font-bold text-slate-700">{t('buyers.paymentDueDays')}</label>
                <input type="number" min={0} max={3650} step={1} value={finForm.paymentDueDays} onChange={(e) => setFinForm({ ...finForm, paymentDueDays: e.target.value })} className="erp-input mt-1" />
              </div>
              <div>
                <label className="font-bold text-slate-700">{t('buyers.accountHolder')}</label>
                <input value={finForm.accountHolderName} onChange={(e) => setFinForm({ ...finForm, accountHolderName: e.target.value })} className="erp-input mt-1" />
              </div>
              <div>
                <label className="font-bold text-slate-700">{t('buyers.bankName')}</label>
                <input value={finForm.bankName} onChange={(e) => setFinForm({ ...finForm, bankName: e.target.value })} className="erp-input mt-1" />
              </div>
              <div>
                <label className="font-bold text-slate-700">{t('buyers.accountNumber')}</label>
                <input value={finForm.accountNumber} onChange={(e) => setFinForm({ ...finForm, accountNumber: e.target.value })} className="erp-input mt-1 font-mono" />
              </div>
              <div>
                <label className="font-bold text-slate-700">{t('buyers.ifsc')}</label>
                <input value={finForm.ifscCode} onChange={(e) => setFinForm({ ...finForm, ifscCode: e.target.value.toUpperCase() })} maxLength={11} className="erp-input mt-1 font-mono uppercase" />
              </div>
              <div className="sm:col-span-2">
                <label className="font-bold text-slate-700">Reason (Audit Note)</label>
                <input value={finForm.reason} onChange={(e) => setFinForm({ ...finForm, reason: e.target.value })} placeholder="e.g. Revised seasonal commission rate" className="erp-input mt-1" />
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
              <button type="button" onClick={() => setFinOpen(false)} className="erp-btn-secondary">{t('common.cancel')}</button>
              <button type="submit" disabled={saving} className="erp-btn-primary">{saving ? 'Saving...' : 'Update Finance Terms'}</button>
            </div>
          </form>
        </ErpModal>
      )}

      {/* Add Agreement Reference Modal */}
      <ErpModal
        open={agrOpen}
        onClose={() => { setAgrOpen(false); setAgrError(null); }}
        title={`Add Agreement Document Reference — ${buyer.buyerCode}`}
        size="md"
      >
        <form onSubmit={handleAddAgreement} className="space-y-3 text-xs">
          {agrError && <ErpErrorBanner message={agrError} onDismiss={() => setAgrError(null)} />}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="font-bold text-slate-700">Document Type</label>
              <select value={agrForm.documentType} onChange={(e) => setAgrForm({ ...agrForm, documentType: e.target.value })} className="erp-select mt-1">
                <option value="procurement_agreement">Procurement Agreement</option>
                <option value="gst_certificate">GST Certificate</option>
                <option value="pan_card">PAN Card</option>
                <option value="bank_proof">Bank Cancelled Cheque / Passbook</option>
                <option value="kyc_aadhaar">KYC / Identity</option>
                <option value="other">Other</option>
              </select>
            </div>
            <div>
              <label className="font-bold text-slate-700">Reference Number</label>
              <input value={agrForm.documentNumber} onChange={(e) => setAgrForm({ ...agrForm, documentNumber: e.target.value })} placeholder="e.g. MOU-2026-09" className="erp-input mt-1 font-mono" />
            </div>
            <div className="sm:col-span-2">
              <label className="font-bold text-slate-700">Title *</label>
              <input required value={agrForm.title} onChange={(e) => setAgrForm({ ...agrForm, title: e.target.value })} placeholder="e.g. Signed Buyer Procurement Agreement" className="erp-input mt-1" />
            </div>
            <div>
              <label className="font-bold text-slate-700">Signed Date</label>
              <input type="date" value={agrForm.signedAt} onChange={(e) => setAgrForm({ ...agrForm, signedAt: e.target.value })} className="erp-input mt-1" />
            </div>
            <div>
              <label className="font-bold text-slate-700">Valid Until</label>
              <input type="date" value={agrForm.validUntil} onChange={(e) => setAgrForm({ ...agrForm, validUntil: e.target.value })} className="erp-input mt-1" />
            </div>
            <div className="sm:col-span-2">
              <label className="font-bold text-slate-700">Document URL / Reference Link (Optional)</label>
              <input value={agrForm.fileUrl} onChange={(e) => setAgrForm({ ...agrForm, fileUrl: e.target.value })} placeholder="https://..." className="erp-input mt-1" />
            </div>
            <div className="sm:col-span-2">
              <label className="font-bold text-slate-700">Notes</label>
              <textarea rows={2} value={agrForm.notes} onChange={(e) => setAgrForm({ ...agrForm, notes: e.target.value })} className="erp-input mt-1" />
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
            <button type="button" onClick={() => setAgrOpen(false)} className="erp-btn-secondary">{t('common.cancel')}</button>
            <button type="submit" disabled={saving} className="erp-btn-primary">{saving ? 'Saving...' : 'Add Reference'}</button>
          </div>
        </form>
      </ErpModal>

      <ErpConfirmDialog
        open={statusConfirmOpen}
        title={buyer.isActive !== false ? `Deactivate ${buyer.buyerCode}?` : `Activate ${buyer.buyerCode}?`}
        description="Status change preserves all buyer metadata and records an audit entry."
        confirmLabel={buyer.isActive !== false ? t('buyers.deactivate') : t('buyers.activate')}
        tone={buyer.isActive !== false ? 'danger' : 'royal'}
        loading={saving}
        onConfirm={handleToggleStatus}
        onCancel={() => setStatusConfirmOpen(false)}
      >
        <div className="text-xs">
          <label className="font-bold text-slate-700">Reason (Optional Audit Note)</label>
          <input value={statusReason} onChange={(e) => setStatusReason(e.target.value)} className="erp-input mt-1" />
        </div>
      </ErpConfirmDialog>
    </div>
  );
};
