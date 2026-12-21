import React, { useCallback, useEffect, useState } from 'react';
import {
  ArrowLeft,
  CheckCircle2,
  ExternalLink,
  FileCheck2,
  FileText,
  Lock,
  PauseCircle,
  Pencil,
  PlayCircle,
  Plus,
  Printer,
  Search,
  ShieldCheck,
  Sprout,
  Wallet,
  Wheat,
} from 'lucide-react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { shopErpApi } from '../services/shopErpApi';
import { hasErpPermission, isFinancialRole } from '../rbac/erpPermissions';
import { HarvestAllocationBreakdown } from '../components/HarvestAllocationBreakdown';
import { DateWisePurchaseHistoryView } from '../components/DateWisePurchaseHistoryView';
import { FarmerCashAdvanceSection } from '../components/FarmerCashAdvanceSection';
import { SaleReturnWorkflowSection } from '../components/SaleReturnWorkflowSection';
import { useErpI18n } from '../i18n/erpLabels';
import { formatDateDMY, formatDateTimeIST, formatErpError, formatIndianNumber, formatINR, formatINRFromPair, generateIdempotencyKey } from '../utils/formatters';
import {
  ErpConfirmDialog,
  ErpEmptyState,
  ErpErrorBanner,
  ErpKpiCard,
  ErpLoadingState,
  ErpModal,
  ErpPageHeader,
  ErpPrintLetterhead,
  ErpRestrictedPanel,
  ErpStatusBadge,
  ErpSuccessBanner,
} from '../components/ErpUi';

type FarmerDetailTab =
  | 'overview'
  | 'active_cultures'
  | 'completed_cultures'
  | 'purchases'
  | 'harvests'
  | 'ledger'
  | 'agreements';

export const ErpFarmerDetailPage: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { user } = useAuth();
  const { t } = useErpI18n();
  const isFinancial = isFinancialRole(user?.role, user?.backendRole);
  const canCreditManage = isFinancial && hasErpPermission(user?.role, 'farmers:credit:manage', user?.backendRole);
  const canSeeCredit =
    hasErpPermission(user?.role, 'farmers:credit:manage', user?.backendRole) ||
    hasErpPermission(user?.role, 'finance:ledger:view', user?.backendRole);
  const canViewLedger = hasErpPermission(user?.role, 'finance:ledger:view', user?.backendRole);
  const canEditFarmer = hasErpPermission(user?.role, 'farmers:edit', user?.backendRole);
  const canViewAgreements =
    isFinancial ||
    hasErpPermission(user?.role, 'farmers:credit:manage', user?.backendRole) ||
    hasErpPermission(user?.role, 'farmers:edit', user?.backendRole);
  const canManageCultures = hasErpPermission(user?.role, 'cultures:manage', user?.backendRole);
  const canViewAudit =
    hasErpPermission(user?.role, 'audit:view', user?.backendRole) ||
    hasErpPermission(user?.role, 'farmers:credit:manage', user?.backendRole) ||
    hasErpPermission(user?.role, 'farmers:edit', user?.backendRole);

  const [activeTab, setActiveTab] = useState<FarmerDetailTab>('overview');
  const [farmer, setFarmer] = useState<any>(null);
  const [purchases, setPurchases] = useState<any>(null);
  const [harvestData, setHarvestData] = useState<any>(null);
  const [ledgerData, setLedgerData] = useState<any>(null);
  const [pFrom, setPFrom] = useState('');
  const [pTo, setPTo] = useState('');
  const [pCultureId, setPCultureId] = useState('all');
  const [pCategory, setPCategory] = useState('all');
  const [pPaymentMode, setPPaymentMode] = useState<'all' | 'cash' | 'credit'>('all');
  const [pSortOrder, setPSortOrder] = useState<'asc' | 'desc'>('desc');
  const [pSearch, setPSearch] = useState('');
  const [pLoading, setPLoading] = useState(false);
  const [pPdfLoading, setPPdfLoading] = useState(false);
  const [statementOpen, setStatementOpen] = useState(false);
  const [statementData, setStatementData] = useState<any>(null);
  const [cultures, setCultures] = useState<any[]>([]);
  const [agreements, setAgreements] = useState<any[]>([]);
  const [cheques, setCheques] = useState<any[]>([]);
  const [audits, setAudits] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const [approvalOpen, setApprovalOpen] = useState(false);
  const [expandedHarvestId, setExpandedHarvestId] = useState<string | null>(null);
  const [appForm, setAppForm] = useState({ status: 'approved', approvedLimit: '', agreementNumber: '', remarks: '' });

  const [suspendOpen, setSuspendOpen] = useState(false);
  const [suspendReason, setSuspendReason] = useState('');
  const [reactivateOpen, setReactivateOpen] = useState(false);

  const [chequeOpen, setChequeOpen] = useState(false);
  const [cheqForm, setCheqForm] = useState({ chequeNumber: '', bankName: '', accountLast4: '', amount: '', notes: '' });

  const [agrOpen, setAgrOpen] = useState(false);
  const emptyAgreement = { documentType: 'credit_agreement', documentNumber: '', title: '', signedAt: '', validUntil: '', cultureId: '', notes: '', verifyImmediately: false };
  const [agrForm, setAgrForm] = useState(emptyAgreement);
  const [agrPdf, setAgrPdf] = useState<File | null>(null);
  const [agrError, setAgrError] = useState<string | null>(null);

  const [startCultureOpen, setStartCultureOpen] = useState(false);
  const [cultureKey, setCultureKey] = useState('');
  const [cultureForm, setCultureForm] = useState({ cropType: 'Vannamei', pondLabel: '', areaAcres: '', startDate: '', expectedHarvestDate: '', notes: '' });

  const [editProfileOpen, setEditProfileOpen] = useState(false);
  const [editProfileError, setEditProfileError] = useState<string | null>(null);
  const [editProfileForm, setEditProfileForm] = useState({
    name: '',
    phoneNumber: '',
    alternatePhone: '',
    whatsappNumber: '',
    whatsappOptIn: false,
    whatsappLifecycleOptIn: false,
    village: '',
    district: '',
    address: '',
    notes: '',
    reason: '',
  });

  const loadProfile = useCallback(async () => {
    if (!id) return;
    setLoading(true);
    setError(null);
    try {
      const [fRes, pRes, cRes, hRes, lRes, aRes, chRes, auRes] = await Promise.allSettled([
        shopErpApi.getShopFarmer(id),
        shopErpApi.getFarmerPurchaseHistory(id, {
          from: pFrom || undefined,
          to: pTo || undefined,
          cultureId: pCultureId || 'all',
          category: pCategory || 'all',
          paymentMode: pPaymentMode,
          sortOrder: pSortOrder,
          q: pSearch.trim() || undefined,
        }),
        canManageCultures ? shopErpApi.listCultures({ farmerId: id, limit: 200 }) : Promise.resolve(null),
        shopErpApi.getFarmerHarvests(id),
        canViewLedger ? shopErpApi.getFarmerLedger(id) : Promise.resolve(null),
        canViewAgreements ? shopErpApi.getFarmerAgreements(id) : Promise.resolve(null),
        isFinancial ? shopErpApi.getFarmerCheques(id) : Promise.resolve(null),
        canViewAudit ? shopErpApi.getFarmerAuditHistory(id) : Promise.resolve(null),
      ]);

      if (fRes.status === 'fulfilled') setFarmer(fRes.value);
      else setError(formatErpError(fRes.reason));

      if (pRes.status === 'fulfilled') setPurchases(pRes.value);
      if (cRes.status === 'fulfilled' && cRes.value) setCultures(Array.isArray(cRes.value) ? cRes.value : cRes.value?.items || []);
      if (hRes.status === 'fulfilled' && hRes.value) setHarvestData(hRes.value);
      if (lRes.status === 'fulfilled' && lRes.value) setLedgerData(lRes.value);
      if (aRes.status === 'fulfilled' && aRes.value) setAgreements(aRes.value?.agreementDocs || []);
      if (chRes.status === 'fulfilled' && chRes.value) setCheques(chRes.value?.chequeReferences || []);
      if (auRes.status === 'fulfilled' && auRes.value) setAudits(auRes.value?.logs || []);
    } catch (err) {
      setError(formatErpError(err));
    } finally {
      setLoading(false);
    }
  }, [id, isFinancial, canViewAudit, canViewAgreements, canManageCultures, canViewLedger]);

  const refreshPurchases = useCallback(async () => {
    if (!id) return;
    setPLoading(true);
    try {
      const pRes = await shopErpApi.getFarmerPurchaseHistory(id, {
        from: pFrom || undefined,
        to: pTo || undefined,
        cultureId: pCultureId || 'all',
        category: pCategory || 'all',
        paymentMode: pPaymentMode,
        sortOrder: pSortOrder,
        q: pSearch.trim() || undefined,
      });
      setPurchases(pRes);
    } catch (err) {
      setError(formatErpError(err));
    } finally {
      setPLoading(false);
    }
  }, [id, pFrom, pTo, pCultureId, pCategory, pPaymentMode, pSortOrder, pSearch]);

  useEffect(() => {
    loadProfile();
  }, [loadProfile]);

  const handleCreditApproval = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!id || saving) return;
    setSaving(true);
    setError(null);
    try {
      await shopErpApi.approveFarmerCredit(id, {
        status: appForm.status,
        approvedLimit: appForm.approvedLimit ? Number(appForm.approvedLimit) : undefined,
        agreementNumber: appForm.agreementNumber || undefined,
        remarks: appForm.remarks || undefined,
      });
      setApprovalOpen(false);
      setSuccess(`Credit approval updated (${appForm.status}).`);
      await loadProfile();
    } catch (err) {
      setError(formatErpError(err));
    } finally {
      setSaving(false);
    }
  };

  const handleSuspend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!id || saving || !suspendReason.trim()) return;
    setSaving(true);
    try {
      await shopErpApi.suspendFarmerCredit(id, suspendReason.trim());
      setSuspendOpen(false);
      setSuspendReason('');
      setSuccess('Credit facility suspended. Cash purchases and collections remain permitted.');
      await loadProfile();
    } catch (err) {
      setError(formatErpError(err));
    } finally {
      setSaving(false);
    }
  };

  const handleReactivate = async () => {
    if (!id || saving) return;
    setSaving(true);
    try {
      await shopErpApi.reactivateFarmerCredit(id, { reason: 'Reactivated from Admin ERP' });
      setReactivateOpen(false);
      setSuccess('Farmer credit facility reactivated.');
      await loadProfile();
    } catch (err) {
      setError(formatErpError(err));
    } finally {
      setSaving(false);
    }
  };

  const handleAddCheque = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!id || saving) return;
    setSaving(true);
    try {
      await shopErpApi.addFarmerCheque(id, {
        chequeNumber: cheqForm.chequeNumber,
        bankName: cheqForm.bankName || undefined,
        accountLast4: cheqForm.accountLast4 || undefined,
        amount: cheqForm.amount ? Number(cheqForm.amount) : undefined,
        notes: cheqForm.notes || undefined,
      });
      setChequeOpen(false);
      setCheqForm({ chequeNumber: '', bankName: '', accountLast4: '', amount: '', notes: '' });
      setSuccess('Confidential cheque security reference saved.');
      await loadProfile();
    } catch (err) {
      setError(formatErpError(err));
    } finally {
      setSaving(false);
    }
  };

  const openAgreement = () => {
    setAgrForm({ ...emptyAgreement, cultureId: cultures.filter(c => c.status === 'active').length === 1 ? String(cultures.find(c => c.status === 'active')._id) : '' });
    setAgrPdf(null);
    setAgrError(null);
    setAgrOpen(true);
  };
  const handleDownloadAgreement = async (agreementId: string) => {
    if (!id) return;
    try {
      const blob = await shopErpApi.getFarmerAgreementPdf(id, agreementId);
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = 'signed-agreement.pdf';
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (err) { setError(formatErpError(err)); }
  };
  const handleAddAgreement = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!id || saving) return;
    setAgrError(null);
    setSaving(true);
    try {
      let signedPdf: string | undefined;
      if (agrPdf) {
        if (agrPdf.type !== 'application/pdf' || agrPdf.size > 2 * 1024 * 1024) throw new Error('Choose a PDF file up to 2 MB.');
        if (agrForm.documentType !== 'credit_agreement' || !agrForm.documentNumber.trim() || !agrForm.signedAt || !agrForm.verifyImmediately) throw new Error('Enter the signed agreement reference and date, and verify the signed original.');
        if (cultures.filter(c => c.status === 'active').length > 1 && !agrForm.cultureId) throw new Error('Select the active culture for this agreement.');
        signedPdf = await new Promise<string>((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => resolve(String(reader.result));
          reader.onerror = () => reject(new Error('Could not read the signed PDF.'));
          reader.readAsDataURL(agrPdf);
        });
      }
      await shopErpApi.addFarmerAgreement(id, {
        ...agrForm,
        signedAt: agrForm.signedAt || undefined,
        validUntil: agrForm.validUntil || undefined,
        cultureId: agrForm.cultureId || undefined,
        signedPdf,
      });
      setAgrOpen(false);
      setAgrPdf(null);
      setSuccess(signedPdf ? 'Verified signed agreement saved. Check WhatsApp Management for notification status.' : 'Agreement reference added.');
      await loadProfile();
    } catch (err) {
      setAgrError(formatErpError(err));
    } finally {
      setSaving(false);
    }
  };

  const handleStartCulture = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!id || saving) return;
    setSaving(true);
    try {
      const created = await shopErpApi.createCulture(
        {
          farmerId: id,
          cropType: cultureForm.cropType.trim() || 'Vannamei',
          pondLabel: cultureForm.pondLabel.trim() || undefined,
          areaAcres: cultureForm.areaAcres ? Number(cultureForm.areaAcres) : undefined,
          startDate: cultureForm.startDate || undefined,
          expectedHarvestDate: cultureForm.expectedHarvestDate || undefined,
          notes: cultureForm.notes.trim() || undefined,
          allowMultiple: true,
        },
        cultureKey
      );
      setStartCultureOpen(false);
      setCultureForm({ cropType: 'Vannamei', pondLabel: '', areaAcres: '', startDate: '', expectedHarvestDate: '', notes: '' });
      setSuccess(`Culture cycle ${created.cultureId} started cleanly.`);
      await loadProfile();
    } catch (err) {
      setError(formatErpError(err));
    } finally {
      setSaving(false);
    }
  };

  const openEditProfileModal = () => {
    if (!farmer) return;
    setEditProfileError(null);
    setEditProfileForm({
      name: farmer.name || '',
      phoneNumber: farmer.phoneNumber || '',
      alternatePhone: farmer.alternatePhone || '',
      whatsappNumber: farmer.whatsappNumber || farmer.phoneNumber || '',
      whatsappOptIn: Boolean(farmer.whatsappOptIn),
      whatsappLifecycleOptIn: farmer.whatsappLifecycleOptIn === true,
      village: farmer.village || '',
      district: farmer.district || '',
      address: farmer.address || '',
      notes: farmer.notes || '',
      reason: '',
    });
    setEditProfileOpen(true);
  };

  const handleSaveFarmerProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!id || saving) return;
    setSaving(true);
    setEditProfileError(null);
    setError(null);
    try {
      const updated = await shopErpApi.updateShopFarmer(id, {
        name: editProfileForm.name.trim(),
        phoneNumber: editProfileForm.phoneNumber.trim(),
        alternatePhone: editProfileForm.alternatePhone.trim(),
        whatsappNumber: editProfileForm.whatsappNumber.trim(),
        whatsappOptIn: Boolean(editProfileForm.whatsappOptIn),
        whatsappLifecycleOptIn: editProfileForm.whatsappLifecycleOptIn,
        village: editProfileForm.village.trim(),
        district: editProfileForm.district.trim(),
        address: editProfileForm.address.trim(),
        notes: editProfileForm.notes.trim(),
        reason: editProfileForm.reason.trim() || 'Farmer contact/profile details corrected via Admin Profile',
      });
      setEditProfileOpen(false);
      setSuccess(`Customer details updated for "${updated.name}". New invoices & WhatsApp messages will use updated details; old invoices keep their original snapshot.`);
      await loadProfile();
    } catch (err) {
      setEditProfileError(formatErpError(err));
    } finally {
      setSaving(false);
    }
  };

  const openPrintStatement = async () => {
    if (!id) return;
    try {
      const stmt = await shopErpApi.getFarmerPurchaseStatement(id, {
        from: pFrom || undefined,
        to: pTo || undefined,
        cultureId: pCultureId || 'all',
        category: pCategory || 'all',
        paymentMode: pPaymentMode,
        sortOrder: pSortOrder,
        q: pSearch.trim() || undefined,
      });
      setStatementData(stmt);
      setStatementOpen(true);
    } catch (err) {
      setError(formatErpError(err));
    }
  };

  const downloadPurchasesPdf = async () => {
    if (!id || pPdfLoading) return;
    setPPdfLoading(true);
    try {
      const blob = await shopErpApi.getFarmerPurchaseHistoryPdfBlob(id, {
        from: pFrom || undefined,
        to: pTo || undefined,
        cultureId: pCultureId || 'all',
        category: pCategory || 'all',
        paymentMode: pPaymentMode,
        sortOrder: pSortOrder,
        q: pSearch.trim() || undefined,
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `purchase-history-${farmer?.farmerCode || id}.pdf`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 10000);
    } catch (err) {
      setError(formatErpError(err));
    } finally {
      setPPdfLoading(false);
    }
  };

  if (loading) return <ErpLoadingState />;
  if (error && !farmer) return <ErpErrorBanner message={error} onRetry={loadProfile} />;
  if (!farmer) return <ErpErrorBanner message="Farmer not found" onRetry={loadProfile} />;

  const activeCultures = cultures.filter((c) => c.status === 'active');
  const completedCultures = cultures.filter((c) => ['completed', 'closed', 'cancelled'].includes(c.status));
  const limitPaise = farmer.creditApproval?.approvedLimitPaise ?? farmer.creditLimitPaise ?? 0;
  const outPaise = farmer.totalCreditPaise ?? 0;
  const utilPct = limitPaise > 0 ? Math.min(100, Math.round((outPaise / limitPaise) * 1000) / 10) : 0;

  const hSummary = harvestData?.summary || {
    totalCount: 0,
    upcomingCount: 0,
    inProgressCount: 0,
    pendingReviewCount: 0,
    correctionRequiredCount: 0,
    approvedCount: 0,
    approvedParcelCount: 0,
    approvedFinalCount: 0,
    totalConfirmedWeightKg: 0,
    approvedValuePaise: 0,
    submittedValuePaise: 0,
    estimatedValuePaise: 0,
    confirmedCount: 0,
    draftCount: 0,
    confirmedValuePaise: 0,
    draftValuePaise: 0,
    confirmedRecoveryPaise: 0,
    proposedRecoveryPaise: 0,
  };
  const hRecords: any[] = harvestData?.records || [];
  const hBuyerPayments: any[] = Array.isArray(harvestData?.buyerPayments) ? harvestData.buyerPayments : [];
  const farmerBuyerPayTotals = hRecords.reduce(
    (acc, r) => {
      acc.verifiedToKakatiyaPaise += Number(r.verifiedPaidToKakatiyaPaise || 0);
      acc.verifiedDirectFarmerPaise += Number(r.verifiedPaidDirectToFarmerPaise || 0);
      acc.pendingTotalPaise += Number(r.pendingTotalObligationPaise ?? 0);
      acc.verifiedRecoveryEarmarkedPaise += Number(r.verifiedRecoveryEarmarkedPaise || 0);
      return acc;
    },
    {
      verifiedToKakatiyaPaise: 0,
      verifiedDirectFarmerPaise: 0,
      pendingTotalPaise: 0,
      verifiedRecoveryEarmarkedPaise: 0,
    }
  );
  const hSettlements = harvestData?.settlements || [];
  const hDrafts = harvestData?.drafts || [];
  const payments = ledgerData?.payments || [];
  const returnsList = ledgerData?.returns || [];
  const ledgerRows = ledgerData?.ledger || [];

  const TABS: Array<{ key: FarmerDetailTab; label: string; badge?: number }> = [
    { key: 'overview', label: 'Overview' },
    { key: 'active_cultures', label: 'Active Cultures', badge: activeCultures.length },
    { key: 'completed_cultures', label: 'Completed Cultures', badge: completedCultures.length },
    { key: 'purchases', label: 'Purchase History', badge: purchases?.billCount ?? 0 },
    { key: 'harvests', label: 'Harvest History', badge: hSummary.totalCount },
    { key: 'ledger', label: 'Payments & Credit Ledger' },
    { key: 'agreements', label: 'Agreements & Documents', badge: agreements.length },
  ];

  return (
    <div className="space-y-5">
      <ErpPageHeader
        title={`${farmer.farmerCode || 'FARMER'} — ${farmer.name}`}
        subtitle={`${farmer.phoneNumber}${farmer.alternatePhone ? ` · Alt: ${farmer.alternatePhone}` : ''}${farmer.whatsappNumber ? ` · WA: ${farmer.whatsappNumber}` : ''}${farmer.whatsappOptIn ? ' (WA Opt-In)' : ''}${farmer.village ? ` · ${farmer.village}` : ''}${farmer.district ? `, ${farmer.district}` : ''} · Due ${farmer.creditDueDays ?? 30} days`}
        badge={String(farmer.creditStatus || 'none').toUpperCase()}
        breadcrumbs={[{ label: 'KAKATIYA AQUA NEEDS' }, { label: 'Farmer Master', to: '/erp/farmers' }, { label: farmer.name }]}
        actions={
          <div className="flex items-center gap-2 flex-wrap">
            <button type="button" onClick={() => navigate('/erp/farmers')} className="erp-btn-secondary text-xs">
              <ArrowLeft size={14} /> Farmers
            </button>
            {canEditFarmer && (
              <button type="button" onClick={openEditProfileModal} className="erp-btn-secondary text-xs border-blue-300 text-blue-900">
                <Pencil size={13} /> Edit Farmer / Customer
              </button>
            )}
            {canManageCultures && (
              <button
                type="button"
                data-testid="farmer-start-culture-btn"
                onClick={() => {
                  setCultureKey(generateIdempotencyKey('cult'));
                  setStartCultureOpen(true);
                }}
                className="erp-btn-secondary text-xs text-emerald-800 border-emerald-300"
              >
                <Sprout size={14} /> Start Culture
              </button>
            )}
            {canCreditManage && (
              <>
                <button
                  type="button"
                  onClick={() => {
                    setAppForm({
                      status: 'approved',
                      approvedLimit: limitPaise ? String(limitPaise / 100) : '',
                      agreementNumber: farmer.creditApproval?.agreementNumber || '',
                      remarks: '',
                    });
                    setApprovalOpen(true);
                  }}
                  className="erp-btn-primary text-xs"
                >
                  <ShieldCheck size={14} /> Configure Credit Limit
                </button>
                {farmer.creditStatus === 'suspended' ? (
                  <button type="button" onClick={() => setReactivateOpen(true)} className="erp-btn-secondary text-xs text-emerald-700 border-emerald-300">
                    <PlayCircle size={14} /> Reactivate Credit
                  </button>
                ) : farmer.creditStatus === 'approved' ? (
                  <button type="button" onClick={() => setSuspendOpen(true)} className="erp-btn-secondary text-xs text-rose-700 border-rose-300">
                    <PauseCircle size={14} /> Suspend Credit
                  </button>
                ) : null}
              </>
            )}
          </div>
        }
      />

      {error && <ErpErrorBanner message={error} onDismiss={() => setError(null)} />}
      {success && <ErpSuccessBanner message={success} onDismiss={() => setSuccess(null)} />}

      <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
        <ErpKpiCard
          label="Active / Completed Cultures"
          value={`${activeCultures.length} / ${completedCultures.length}`}
          sublabel={`${cultures.length} total culture cycles`}
          icon={<Sprout size={18} />}
          tone="emerald"
        />
        <ErpKpiCard
          label="Total Purchased"
          value={formatINRFromPair(purchases?.totalPurchasedPaise)}
          sublabel={`${purchases?.billCount ?? 0} bills`}
          tone="royal"
        />
        {canSeeCredit && (
          <>
            <ErpKpiCard
              label="Outstanding Balance"
              value={formatINRFromPair(outPaise, farmer.totalCredit)}
              sublabel={`Credit status: ${farmer.creditStatus || 'none'}`}
              tone="amber"
            />
            <ErpKpiCard
              label="Approved Credit Limit"
              value={formatINRFromPair(limitPaise, farmer.creditLimit)}
              sublabel={`Utilization: ${utilPct}%`}
              tone="royal"
            />
          </>
        )}
      </div>

      {/* Structured 7-Tab Navigation */}
      <div className="flex flex-wrap gap-1.5 border-b border-slate-200 pb-2">
        {TABS.map((tab) => (
          <button
            key={tab.key}
            type="button"
            data-testid={`farmer-tab-${tab.key}`}
            onClick={() => setActiveTab(tab.key)}
            className={
              activeTab === tab.key
                ? 'erp-btn-primary py-1.5 px-3 text-xs'
                : 'erp-btn-secondary py-1.5 px-3 text-xs'
            }
          >
            {tab.label}
            {tab.badge !== undefined && (
              <span
                className={`ml-1 px-1.5 py-0.2 rounded-full text-[10px] ${
                  activeTab === tab.key ? 'bg-blue-700 text-white' : 'bg-slate-200 text-slate-700'
                }`}
              >
                {tab.badge}
              </span>
            )}
          </button>
        ))}
      </div>

      {/* 1. OVERVIEW TAB */}
      {activeTab === 'overview' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
          <div className="erp-card p-5 space-y-3 text-xs">
            <h3 className="text-xs font-bold uppercase text-slate-600">Farmer Contact &amp; Address</h3>
            <div className="grid grid-cols-2 gap-2.5">
              <div><span className="text-slate-500 block">Farmer Code</span><strong className="font-mono text-blue-900">{farmer.farmerCode}</strong></div>
              <div><span className="text-slate-500 block">Status</span><ErpStatusBadge status={farmer.isActive === false ? 'inactive' : 'active'} label={farmer.isActive === false ? 'Inactive' : 'Active'} /></div>
              <div><span className="text-slate-500 block">Primary Mobile</span><strong className="font-mono">{farmer.phoneNumber}</strong></div>
              <div><span className="text-slate-500 block">WhatsApp</span><strong className="font-mono">{farmer.whatsappNumber || farmer.phoneNumber}</strong></div>
              <div><span className="text-slate-500 block">Location</span><strong>{[farmer.village, farmer.district].filter(Boolean).join(', ') || '—'}</strong></div>
              <div><span className="text-slate-500 block">Credit Terms</span><strong>{farmer.creditDueDays ?? 30} days due</strong></div>
              <div className="col-span-2"><span className="text-slate-500 block">Address / Notes</span><span className="text-slate-800">{farmer.address || '—'}{farmer.notes ? ` · ${farmer.notes}` : ''}</span></div>
            </div>
          </div>

          <div className="erp-card p-5 space-y-3 text-xs">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-bold uppercase text-slate-600">Active Culture Cycles ({activeCultures.length})</h3>
              <button type="button" onClick={() => setActiveTab('active_cultures')} className="text-blue-700 font-semibold hover:underline">
                View All →
              </button>
            </div>
            {activeCultures.length === 0 ? (
              <p className="text-slate-500 py-4 text-center">No active culture cycles.</p>
            ) : (
              <div className="space-y-2">
                {activeCultures.slice(0, 4).map((c) => (
                  <Link
                    key={c._id}
                    to={`/erp/cultures/${c._id}`}
                    className="block p-3 rounded-lg border border-blue-200 bg-blue-50/40 hover:bg-blue-50 transition"
                  >
                    <div className="flex justify-between items-center">
                      <span className="font-mono font-bold text-blue-900 flex items-center gap-1">
                        {c.cultureId} <ExternalLink size={11} />
                      </span>
                      <span className="font-semibold text-emerald-700">{c.elapsedDays ?? 0}d elapsed</span>
                    </div>
                    <div className="flex justify-between text-[11px] text-slate-600 mt-1">
                      <span>{c.cropType} · Started {formatDateDMY(c.startDate)}</span>
                      <span className="font-bold text-slate-900">Outstanding: {formatINRFromPair(c.metrics?.outstandingCreditPaise)}</span>
                    </div>
                  </Link>
                ))}
              </div>
            )}
          </div>

          <div className="erp-card p-5 space-y-3 text-xs">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-bold uppercase text-slate-600">Real Activity Snapshot</h3>
              <button type="button" onClick={() => setActiveTab('harvests')} className="text-blue-700 font-semibold hover:underline">
                Harvests →
              </button>
            </div>
            <div className="space-y-2">
              <div className="flex justify-between p-2 rounded bg-slate-50">
                <span className="text-slate-600">Total Purchased ({purchases?.billCount ?? 0} bills)</span>
                <strong className="text-slate-900">{formatINRFromPair(purchases?.totalPurchasedPaise)}</strong>
              </div>
              <div className="flex justify-between p-2 rounded bg-emerald-50">
                <span className="text-emerald-800">Confirmed Settled Harvests ({hSummary.confirmedCount})</span>
                <strong className="text-emerald-900">{formatINRFromPair(hSummary.confirmedValuePaise)}</strong>
              </div>
              <div className="flex justify-between p-2 rounded bg-amber-50">
                <span className="text-amber-800">Draft / Pending Harvests ({hSummary.draftCount})</span>
                <strong className="text-amber-900">{formatINRFromPair(hSummary.draftValuePaise)}</strong>
              </div>
              {canViewLedger && (
                <div className="flex justify-between p-2 rounded bg-blue-50">
                  <span className="text-blue-900">Confirmed Payments Recorded</span>
                  <strong className="text-blue-950">{payments.length} entries</strong>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* 2. ACTIVE CULTURES TAB & 3. COMPLETED CULTURES TAB */}
      {(activeTab === 'active_cultures' || activeTab === 'completed_cultures') && (
        <div className="erp-card overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-100 flex flex-wrap items-center justify-between gap-2 bg-slate-50/70">
            <h3 className="text-xs font-bold uppercase text-slate-700">
              {activeTab === 'active_cultures'
                ? `Active Cultures (${activeCultures.length})`
                : `Completed & Historical Cultures (${completedCultures.length})`}
            </h3>
            <div className="flex items-center gap-2">
              <Link to={`/erp/cultures?farmerId=${id}`} className="erp-btn-secondary py-1 px-2.5 text-xs">
                Open in Culture Management →
              </Link>
              {activeTab === 'active_cultures' && canManageCultures && (
                <button
                  type="button"
                  onClick={() => {
                    setCultureKey(generateIdempotencyKey('cult'));
                    setStartCultureOpen(true);
                  }}
                  className="erp-btn-primary py-1 px-2.5 text-xs"
                >
                  <Plus size={13} /> Start Culture Cycle
                </button>
              )}
            </div>
          </div>
          {(activeTab === 'active_cultures' ? activeCultures : completedCultures).length === 0 ? (
            <ErpEmptyState
              title={activeTab === 'active_cultures' ? 'No active culture cycles' : 'No completed cultures yet'}
              description="Click Start Culture Cycle to begin tracking purchases, harvests, and credit per culture."
            />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left erp-table">
                <thead>
                  <tr>
                    <th>Culture ID</th>
                    <th>Crop &amp; Location</th>
                    <th>Start Date / End</th>
                    <th className="text-right">Elapsed Days</th>
                    <th className="text-right">Credit Purchases</th>
                    <th className="text-right">Confirmed Repayments</th>
                    <th className="text-right">Harvests &amp; Value</th>
                    <th className="text-right">Outstanding</th>
                    <th>Status</th>
                    <th className="text-right">Action</th>
                  </tr>
                </thead>
                <tbody>
                  {(activeTab === 'active_cultures' ? activeCultures : completedCultures).map((c) => {
                    const m = c.metrics || {};
                    return (
                      <tr key={c._id} className="hover:bg-blue-50/40">
                        <td>
                          <Link
                            to={`/erp/cultures/${c._id}`}
                            data-testid={`farmer-culture-link-${c.cultureId}`}
                            className="font-mono text-xs font-bold text-blue-700 hover:underline inline-flex items-center gap-1"
                          >
                            {c.cultureId} <ExternalLink size={11} />
                          </Link>
                        </td>
                        <td className="text-xs">
                          <div className="font-semibold text-slate-900">{c.cropType}</div>
                          <div className="text-[11px] text-slate-500">{c.pondLabel || c.pondId || 'Farmer-level'}</div>
                        </td>
                        <td className="text-xs">
                          <div>{formatDateDMY(c.startDate)}</div>
                          {(c.actualCompletionDate || c.endDate) && (
                            <div className="text-[11px] text-slate-500">End: {formatDateDMY(c.actualCompletionDate || c.endDate)}</div>
                          )}
                        </td>
                        <td className="text-xs text-right font-mono">{c.elapsedDays ?? m.elapsedDays ?? 0}d</td>
                        <td className="text-xs text-right font-semibold">{formatINRFromPair(m.creditPurchasesPaise ?? c.totalPurchasedPaise)}</td>
                        <td className="text-xs text-right text-emerald-700 font-semibold">{formatINRFromPair(m.confirmedRepaymentsPaise ?? c.totalPaidPaise)}</td>
                        <td className="text-xs text-right">
                          <div className="font-semibold">{m.harvestCount ?? 0} harvests</div>
                          <div className="text-[11px] text-slate-600">{formatINRFromPair(m.totalHarvestValuePaise)}</div>
                        </td>
                        <td className="text-xs text-right font-bold text-rose-700">{formatINRFromPair(m.outstandingCreditPaise)}</td>
                        <td><ErpStatusBadge status={c.status} /></td>
                        <td className="text-right">
                          <Link to={`/erp/cultures/${c._id}`} className="erp-btn-secondary py-1 px-2 text-xs">
                            Open Culture
                          </Link>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* 4. PURCHASE HISTORY TAB */}
      {activeTab === 'purchases' && (
        <div className="erp-card p-5">
          <DateWisePurchaseHistoryView
            data={purchases}
            loading={pLoading}
            cultures={cultures}
            filters={{
              from: pFrom,
              to: pTo,
              cultureId: pCultureId,
              category: pCategory,
              paymentMode: pPaymentMode,
              q: pSearch,
              sortOrder: pSortOrder,
            }}
            onFiltersChange={(next) => {
              setPFrom(next.from);
              setPTo(next.to);
              setPCultureId(next.cultureId);
              setPCategory(next.category);
              setPPaymentMode(next.paymentMode);
              setPSearch(next.q);
              setPSortOrder(next.sortOrder);
            }}
            onApply={() => void refreshPurchases()}
            onPrint={() => void openPrintStatement()}
            onDownloadPdf={() => void downloadPurchasesPdf()}
            downloadingPdf={pPdfLoading}
          />
        </div>
      )}

      {/* 5. HARVEST HISTORY TAB (CANONICAL MERGED RECORDS) */}
      {activeTab === 'harvests' && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
            <ErpKpiCard
              label="Total Harvest Entries"
              value={hSummary.totalCount}
              sublabel={`${hSummary.upcomingCount ?? 0} upcoming · ${hSummary.inProgressCount ?? 0} in progress · ${hSummary.pendingReviewCount ?? 0} review`}
              icon={<Wheat size={18} />}
              tone="royal"
            />
            <ErpKpiCard
              label="Approved Harvest Value"
              value={formatINRFromPair(hSummary.approvedValuePaise ?? hSummary.confirmedValuePaise)}
              sublabel={`Financially settled: ${formatINRFromPair(hSummary.confirmedValuePaise)}`}
              tone="emerald"
            />
            <ErpKpiCard
              label="Submitted / Estimated Value"
              value={formatINRFromPair((hSummary.submittedValuePaise ?? 0) + (hSummary.estimatedValuePaise ?? 0))}
              sublabel={`Submitted: ${formatINRFromPair(hSummary.submittedValuePaise ?? 0)} · Est: ${formatINRFromPair(hSummary.estimatedValuePaise ?? 0)}`}
              tone="amber"
            />
            <ErpKpiCard
              label="Proposed / Confirmed Recovery"
              value={`${formatINRFromPair(hSummary.proposedRecoveryPaise)} / ${formatINRFromPair(hSummary.confirmedRecoveryPaise)}`}
              sublabel="Proposed vs Ledger settled"
              tone="slate"
            />
          </div>

          <div className="erp-card p-3 bg-blue-50/60 border border-blue-200 text-xs flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap gap-4">
              {isFinancial && (
                <span>
                  Verified Transfers → Kakatiya: <strong className="text-emerald-800">{formatINRFromPair(farmerBuyerPayTotals.verifiedToKakatiyaPaise)}</strong>
                </span>
              )}
              <span>
                Verified Direct → Farmer: <strong className="text-emerald-800">{formatINRFromPair(farmerBuyerPayTotals.verifiedDirectFarmerPaise)}</strong>
              </span>
              {isFinancial && (
                <span>
                  Pending Buyer Payments: <strong className="text-amber-800">{formatINRFromPair(farmerBuyerPayTotals.pendingTotalPaise)}</strong>
                </span>
              )}
              <span className="px-2 py-0.5 rounded bg-amber-100 text-amber-900 font-semibold">
                Verified Earmarked Recovery (Unposted): {formatINRFromPair(farmerBuyerPayTotals.verifiedRecoveryEarmarkedPaise)}
              </span>
            </div>
            <Link to={`/erp/buyer-payments?farmerId=${id}`} className="text-blue-700 font-semibold hover:underline">
              Buyer Payments ({hBuyerPayments.length}) →
            </Link>
          </div>

          <div className="erp-card overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-100 flex items-center justify-between bg-slate-50/70">
              <h3 className="text-xs font-bold uppercase text-slate-700">
                Linked Canonical Harvest Records ({hRecords.length > 0 ? hRecords.length : hSettlements.length + hDrafts.length})
              </h3>
              <Link to="/erp/harvests" className="text-xs font-semibold text-blue-700 hover:underline">
                Open Harvest Management →
              </Link>
            </div>
            {hRecords.length === 0 && hSettlements.length === 0 && hDrafts.length === 0 ? (
              <ErpEmptyState title="No harvest records yet" description="Initial entries, field harvests, and approved settlements linked to this farmer appear here with a single canonical reference." />
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left erp-table">
                  <thead>
                    <tr>
                      <th>Harvest Ref &amp; Type</th>
                      <th>Dates &amp; Staff</th>
                      <th>Culture</th>
                      <th>Arrangement &amp; Buyer</th>
                      <th className="text-right">Count / Weight</th>
                      <th className="text-right">Value</th>
                      <th className="text-right">Recovery (Prop / Conf)</th>
                      <th>Op / Payment Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(hRecords.length > 0 ? hRecords : [...hSettlements, ...hDrafts]).map((r: any) => {
                      const cObj = r.cultureId && typeof r.cultureId === 'object' ? r.cultureId : null;
                      const ref = r.harvestReference || r.settlementNumber || 'Draft';
                      const opStatus = r.operationalStatus || r.status;
                      const countLines = Array.isArray(r.countLines) ? r.countLines : [];
                      const allocs = Array.isArray(r.buyerAllocations) ? r.buyerAllocations : [];
                      const vehicles = Array.isArray(r.vehicleAllocations) ? r.vehicleAllocations : [];
                      const weightVal = r.acceptedWeightKg ?? r.weightKg ?? r.expectedWeightKg ?? 0;
                      const hasGross = Number(r.grossValuePaise ?? 0) > 0;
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
                                  data-testid={`farmer-expand-harvest-${ref}`}
                                  onClick={() => setExpandedHarvestId(isExpanded ? null : rowKey)}
                                  className="px-1.5 py-0.5 rounded bg-blue-50 border border-blue-200 text-blue-800 text-[10px] font-semibold hover:bg-blue-100"
                                >
                                  {isExpanded ? 'Hide Details' : 'Expand'}
                                </button>
                              )}
                            </div>
                          </td>
                          <td className="text-xs whitespace-nowrap">
                            <div>{formatDateDMY(r.actualHarvestDate || r.plannedHarvestDate || r.harvestDate || r.date || r.createdAt)}</div>
                            {r.plannedHarvestDate && r.actualHarvestDate && (
                              <div className="text-[10px] text-slate-500">Plan: {formatDateDMY(r.plannedHarvestDate)}</div>
                            )}
                            {r.assignedStaffName && (
                              <div className="text-[10px] text-slate-600">Staff: {r.assignedStaffName}</div>
                            )}
                          </td>
                          <td className="text-xs font-mono">
                            {cObj?._id ? (
                              <Link to={`/erp/cultures/${cObj._id}`} className="text-blue-700 font-bold hover:underline">
                                {cObj.cultureId}
                              </Link>
                            ) : '—'}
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
                                : r.buyerName || r.externalBuyerName || 'Pending Buyer'}
                            </div>
                          </td>
                          <td className="text-xs text-right">
                            <div>{formatIndianNumber(weightVal)} kg{r.expectedWeightKg && !r.acceptedWeightKg ? ' (est)' : ''}</div>
                            {countLines.length > 1 ? (
                              <div className="text-[10px] text-blue-800 font-medium">
                                {countLines.length} count rows
                              </div>
                            ) : (
                              <div className="text-[11px] text-slate-500">
                                {r.countPerKg != null ? `${r.countPerKg}/kg` : ''} {Number(r.ratePerKgPaise ?? 0) > 0 ? `@ ${formatINRFromPair(r.ratePerKgPaise, r.ratePerKg)}` : ''}
                              </div>
                            )}
                          </td>
                          <td className="text-xs text-right">
                            {hasGross ? (
                              <>
                                <div className="font-bold">{formatINRFromPair(r.grossValuePaise, r.grossValue)}</div>
                                {isEst && <div className="text-[10px] text-amber-700">Estimated</div>}
                              </>
                            ) : (
                              <span className="text-slate-500 italic">Pending Rate</span>
                            )}
                          </td>
                          <td className="text-xs text-right">
                            <div>Prop: {formatINRFromPair(r.proposedCreditRecoveryPaise ?? 0)}</div>
                            {Number(r.verifiedRecoveryEarmarkedPaise || 0) > 0 && (
                              <div className="text-[10px] text-amber-800 font-semibold">
                                Unposted Earmarked: {formatINRFromPair(r.verifiedRecoveryEarmarkedPaise)}
                              </div>
                            )}
                            <div className="text-emerald-700 font-semibold">
                              Conf: {r.financialSettlementStatus === 'settled' || r.status === 'settled' ? formatINRFromPair(r.creditDeductedPaise) : '₹0.00'}
                            </div>
                          </td>
                          <td>
                            <div className="space-y-0.5">
                              <ErpStatusBadge status={opStatus} />
                              {r.buyerPaymentStatus && (
                                <div className="text-[10px] text-slate-500">
                                  Pay: {r.buyerPaymentStatus}
                                </div>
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

      {/* 6. PAYMENTS & CREDIT LEDGER TAB */}
      {activeTab === 'ledger' && (
        <div className="space-y-4">
          {!canViewLedger ? (
            <ErpRestrictedPanel
              title="Payments & Credit Ledger Restricted"
              description="Customer credit ledger and payment history require finance:ledger:view permission."
            />
          ) : (
            <>
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                <div className="erp-card overflow-hidden">
                  <div className="px-4 py-3 border-b border-slate-100 flex items-center justify-between bg-slate-50/70">
                    <h3 className="text-xs font-bold uppercase text-slate-700 flex items-center gap-1.5">
                      <Wallet size={14} className="text-emerald-700" /> Confirmed Payments ({payments.length})
                    </h3>
                    <Link to={`/erp/ledger?farmerId=${id}`} className="text-xs font-semibold text-blue-700 hover:underline">
                      Open Full Ledger &amp; Collect →
                    </Link>
                  </div>
                  {payments.length === 0 ? (
                    <p className="text-xs text-slate-500 p-5 text-center">No payments recorded yet.</p>
                  ) : (
                    <div className="overflow-x-auto max-h-72">
                      <table className="w-full text-left erp-table">
                        <thead><tr><th>Payment #</th><th>Date</th><th>Culture</th><th>Method</th><th className="text-right">Amount</th></tr></thead>
                        <tbody>
                          {payments.map((p: any) => (
                            <tr key={p._id}>
                              <td className="font-mono text-xs font-bold">{p.paymentNumber}</td>
                              <td className="text-xs">{formatDateDMY(p.createdAt)}</td>
                              <td className="text-xs font-mono">
                                {p.cultureId?._id ? (
                                  <Link to={`/erp/cultures/${p.cultureId._id}`} className="text-blue-700 hover:underline">{p.cultureId.cultureId}</Link>
                                ) : 'General'}
                              </td>
                              <td className="text-xs">{p.method}</td>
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
                    <h3 className="text-xs font-bold uppercase text-slate-700">Sales Returns / Credit Notes ({returnsList.length})</h3>
                  </div>
                  {returnsList.length === 0 ? (
                    <p className="text-xs text-slate-500 p-5 text-center">No sales returns recorded.</p>
                  ) : (
                    <div className="overflow-x-auto max-h-72">
                      <table className="w-full text-left erp-table">
                        <thead><tr><th>Credit Note #</th><th>Date</th><th>Refund Method</th><th className="text-right">Refund</th></tr></thead>
                        <tbody>
                          {returnsList.map((r: any) => (
                            <tr key={r._id}>
                              <td className="font-mono text-xs font-bold">{r.creditNoteNumber || String(r._id).slice(-6)}</td>
                              <td className="text-xs">{formatDateDMY(r.createdAt)}</td>
                              <td className="text-xs">{r.refundMethod}</td>
                              <td className="text-xs text-right font-bold">{formatINRFromPair(r.totalRefundPaise, r.totalRefund)}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              </div>

              {id && (
                <FarmerCashAdvanceSection
                  farmerId={id}
                  farmerName={farmer?.name}
                  cultures={cultures}
                  onChanged={loadProfile}
                />
              )}

              {id && (
                <SaleReturnWorkflowSection
                  farmerId={id}
                  compactTitle="Farmer Product Returns & Pending Approvals"
                  onChanged={loadProfile}
                />
              )}

              <div className="erp-card overflow-hidden">
                <div className="px-4 py-3 border-b border-slate-100 flex items-center justify-between bg-slate-50/70">
                  <div>
                    <h3 className="text-xs font-bold uppercase text-slate-700">
                      Buyer Money Transfers Tracked (Phase 4 — {hBuyerPayments.length})
                    </h3>
                    <p className="text-[11px] text-slate-500">
                      Verified buyer payments earmarked for recovery ({formatINRFromPair(farmerBuyerPayTotals.verifiedRecoveryEarmarkedPaise)}) remain unposted until Phase 6 formal settlement. Farmer outstanding credit is unchanged.
                    </p>
                  </div>
                  <Link to={`/erp/buyer-payments?farmerId=${id}`} className="text-xs font-semibold text-blue-700 hover:underline">
                    Open Buyer Payments →
                  </Link>
                </div>
                {hBuyerPayments.length === 0 ? (
                  <p className="text-xs text-slate-500 p-5 text-center">No buyer payment transfers linked to this farmer yet.</p>
                ) : (
                  <div className="overflow-x-auto max-h-72">
                    <table className="w-full text-left erp-table text-xs">
                      <thead>
                        <tr><th>Payment Ref</th><th>Date</th><th>Buyer</th><th>Channel &amp; Method</th><th className="text-right">Amount</th><th>Status</th></tr>
                      </thead>
                      <tbody>
                        {hBuyerPayments.map((bp: any) => (
                          <tr key={bp._id}>
                            <td className="font-mono font-bold text-blue-900">{bp.paymentReference}</td>
                            <td>{formatDateDMY(bp.paymentDate)}</td>
                            <td>{bp.payerName}</td>
                            <td>{bp.receivingParty === 'FARMER' ? 'Direct to Farmer' : 'To Kakatiya'} · {bp.method}</td>
                            <td className="text-right font-bold">{formatINRFromPair(bp.amountPaise)}</td>
                            <td><ErpStatusBadge status={bp.verificationStatus} tone={bp.verificationStatus === 'REVERSED' ? 'red' : undefined} /></td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>

              <div className="erp-card overflow-hidden">
                <div className="px-4 py-3 border-b border-slate-100 flex justify-between items-center bg-slate-50/70">
                  <h3 className="text-xs font-bold uppercase text-slate-700 flex items-center gap-1.5">
                    <FileText size={14} className="text-blue-700" /> Chronological Credit Ledger ({ledgerRows.length} entries)
                  </h3>
                  <span className="text-xs font-bold text-rose-700">Closing Balance: {formatINRFromPair(ledgerData?.outstandingPaise, ledgerData?.outstanding)}</span>
                </div>
                {ledgerRows.length === 0 ? (
                  <p className="text-xs text-slate-500 p-5 text-center">No ledger movements recorded yet.</p>
                ) : (
                  <div className="overflow-x-auto max-h-96">
                    <table className="w-full text-left erp-table">
                      <thead>
                        <tr><th>Date</th><th>Type</th><th>Description</th><th className="text-right">Debit (₹)</th><th className="text-right">Credit (₹)</th><th className="text-right">Balance (₹)</th></tr>
                      </thead>
                      <tbody>
                        {ledgerRows.map((row: any, idx: number) => (
                          <tr key={row._id || idx}>
                            <td className="text-xs whitespace-nowrap">{formatDateDMY(row.date)}</td>
                            <td className="text-xs font-semibold">{row.type}</td>
                            <td className="text-xs">{row.description}</td>
                            <td className="text-xs text-right text-rose-700">{row.debitPaise ? formatINRFromPair(row.debitPaise) : '—'}</td>
                            <td className="text-xs text-right text-emerald-700">{row.creditPaise ? formatINRFromPair(row.creditPaise) : '—'}</td>
                            <td className="text-xs text-right font-bold">{formatINRFromPair(row.balancePaise)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </>
          )}
        </div>
      )}

      {/* 7. AGREEMENTS, CHEQUES & AUDIT TRAIL TAB */}
      {activeTab === 'agreements' && (
        <div className="space-y-5">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            <div className="erp-card p-5 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-bold uppercase text-slate-600 flex items-center gap-1.5">
                  <FileCheck2 size={14} className="text-blue-700" /> Agreement &amp; KYC References ({agreements.length})
                </h3>
                {canEditFarmer && (
                  <button type="button" onClick={openAgreement} className="erp-btn-secondary text-xs py-1 px-2">
                    <Plus size={12} /> Add Agreement
                  </button>
                )}
              </div>
              {agreements.length === 0 ? (
                <p className="text-xs text-slate-500">No agreements attached.</p>
              ) : (
                <div className="space-y-2">
                  {agreements.map((a, idx) => (
                    <div key={a._id || idx} className="p-2.5 rounded border border-slate-200 text-xs flex justify-between items-center">
                      <div>
                        <p className="font-bold">{a.title || a.documentType} ({a.documentNumber || '—'})</p>
                        <p className="text-slate-500">Signed: {formatDateDMY(a.signedAt)} · Valid until: {formatDateDMY(a.validUntil)}</p>
                        {a.cultureId && <p className="text-slate-500">Culture: {cultures.find(c => String(c._id) === String(a.cultureId))?.cultureId || 'Linked culture'}</p>}
                        {a.hasSignedPdf && (canEditFarmer || canCreditManage) && <button type="button" className="erp-btn-secondary text-xs mt-2" onClick={() => void handleDownloadAgreement(String(a._id))}>Download signed PDF</button>}
                      </div>
                      <ErpStatusBadge status={a.status} />
                    </div>
                  ))}
                </div>
              )}
            </div>

            {isFinancial ? (
              <div className="erp-card p-5 space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="text-xs font-bold uppercase text-blue-900 flex items-center gap-1.5">
                    <Lock size={14} /> Confidential Cheque Security References ({cheques.length})
                  </h3>
                  {canCreditManage && (
                    <button type="button" onClick={() => setChequeOpen(true)} className="erp-btn-secondary text-xs py-1 px-2">
                      <Plus size={12} /> Add Cheque Ref
                    </button>
                  )}
                </div>
                {cheques.length === 0 ? (
                  <p className="text-xs text-slate-500">No cheque security instruments on file.</p>
                ) : (
                  <div className="space-y-2">
                    {cheques.map((ch, idx) => (
                      <div key={ch._id || idx} className="p-2.5 rounded border border-blue-200 bg-blue-50/40 text-xs flex justify-between items-center">
                        <div>
                          <p className="font-mono font-bold text-blue-950">{ch.chequeNumber} · {ch.bankName || 'Bank'} {ch.accountLast4 ? `(**${ch.accountLast4})` : ''}</p>
                          <p className="text-slate-600">{ch.notes || 'Security reference'}</p>
                        </div>
                        <div className="text-right">
                          <p className="font-bold">{ch.amountPaise ? formatINRFromPair(ch.amountPaise) : '—'}</p>
                          <ErpStatusBadge status={ch.status} />
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            ) : (
              <ErpRestrictedPanel
                title="Cheque Security References Restricted"
                description="Cheque security details are confidential financial records visible exclusively to Owner and Finance Admin roles."
              />
            )}
          </div>

          {audits.length > 0 && (
            <div className="erp-card p-5 space-y-2">
              <h3 className="text-xs font-bold uppercase text-slate-600">Credit &amp; Profile Audit Trail ({audits.length})</h3>
              <div className="space-y-2 max-h-60 overflow-y-auto text-xs">
                {audits.map((log) => (
                  <div key={log._id} className="p-2 rounded border border-slate-100 bg-slate-50/70 space-y-1">
                    <div className="flex justify-between gap-2">
                      <span>
                        <strong className="font-mono text-blue-950">{log.action}</strong>{' '}
                        {log.reason ? `— ${log.reason}` : ''}
                        {log.metadata?.updatedByName ? ` · by ${log.metadata.updatedByName}` : ''}
                      </span>
                      <span className="text-slate-500 whitespace-nowrap">{formatDateTimeIST(log.createdAt)}</span>
                    </div>
                    {Array.isArray(log.metadata?.changedFields) && log.metadata.changedFields.length > 0 && (
                      <div className="text-[11px] text-slate-600 pl-2 border-l-2 border-blue-200 space-y-0.5">
                        {log.metadata.changedFields.map((cf: any, idx: number) => (
                          <div key={idx}>
                            <strong>{cf.field}:</strong>{' '}
                            <span className="line-through text-rose-700">{cf.oldValue == null || cf.oldValue === '' ? '—' : String(cf.oldValue)}</span>{' '}
                            → <span className="font-semibold text-emerald-800">{cf.newValue == null || cf.newValue === '' ? '—' : String(cf.newValue)}</span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Start Culture Modal */}
      <ErpModal open={startCultureOpen} onClose={() => setStartCultureOpen(false)} title={`Start Culture Cycle — ${farmer.name}`} subtitle="Multiple active cycles supported; pond reference optional.">
        <form onSubmit={handleStartCulture} className="space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
            <div>
              <label className="font-bold text-slate-700">Species / Crop Type</label>
              <input value={cultureForm.cropType} onChange={(e) => setCultureForm({ ...cultureForm, cropType: e.target.value })} className="erp-input mt-1" />
            </div>
            <div>
              <label className="font-bold text-slate-700">Location / Pond Label (Optional)</label>
              <input value={cultureForm.pondLabel} onChange={(e) => setCultureForm({ ...cultureForm, pondLabel: e.target.value })} placeholder="Leave blank if farmer-wide" className="erp-input mt-1" />
            </div>
            <div>
              <label className="font-bold text-slate-700">Start Date</label>
              <input type="date" value={cultureForm.startDate} onChange={(e) => setCultureForm({ ...cultureForm, startDate: e.target.value })} className="erp-input mt-1" />
            </div>
            <div>
              <label className="font-bold text-slate-700">Expected Harvest Date</label>
              <input type="date" value={cultureForm.expectedHarvestDate} onChange={(e) => setCultureForm({ ...cultureForm, expectedHarvestDate: e.target.value })} className="erp-input mt-1" />
            </div>
          </div>
          <div>
            <label className="text-xs font-bold text-slate-700">Notes</label>
            <input value={cultureForm.notes} onChange={(e) => setCultureForm({ ...cultureForm, notes: e.target.value })} className="erp-input mt-1" />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setStartCultureOpen(false)} className="erp-btn-secondary">Cancel</button>
            <button type="submit" disabled={saving} className="erp-btn-primary"><CheckCircle2 size={14} /> Start Culture Cycle</button>
          </div>
        </form>
      </ErpModal>

      {/* Credit Approval Modal */}
      <ErpModal open={approvalOpen} onClose={() => setApprovalOpen(false)} title="Credit Limit & Approval Configuration" size="md">
        <form onSubmit={handleCreditApproval} className="space-y-3">
          <div>
            <label className="text-xs font-bold text-slate-700">Credit Status *</label>
            <select value={appForm.status} onChange={(e) => setAppForm({ ...appForm, status: e.target.value })} className="erp-input mt-1">
              <option value="approved">Approved</option>
              <option value="pending">Pending</option>
              <option value="rejected">Rejected</option>
              <option value="suspended">Suspended</option>
              <option value="blocked">Blocked</option>
            </select>
          </div>
          <div>
            <label className="text-xs font-bold text-slate-700">Approved Credit Limit (₹) *</label>
            <input required type="number" min="0" step="100" value={appForm.approvedLimit} onChange={(e) => setAppForm({ ...appForm, approvedLimit: e.target.value })} className="erp-input mt-1" />
          </div>
          <div>
            <label className="text-xs font-bold text-slate-700">Agreement Number</label>
            <input value={appForm.agreementNumber} onChange={(e) => setAppForm({ ...appForm, agreementNumber: e.target.value })} className="erp-input mt-1" />
          </div>
          <div>
            <label className="text-xs font-bold text-slate-700">Admin Remarks</label>
            <input value={appForm.remarks} onChange={(e) => setAppForm({ ...appForm, remarks: e.target.value })} className="erp-input mt-1" />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setApprovalOpen(false)} className="erp-btn-secondary">Cancel</button>
            <button type="submit" disabled={saving} className="erp-btn-primary">Save Credit Decision</button>
          </div>
        </form>
      </ErpModal>

      {/* Suspend Modal */}
      <ErpModal open={suspendOpen} onClose={() => setSuspendOpen(false)} title="Suspend Farmer Credit Facility" size="md">
        <form onSubmit={handleSuspend} className="space-y-3">
          <p className="text-xs text-slate-600">Suspending credit immediately prevents new credit invoices while keeping cash bills and debt repayments permitted.</p>
          <div>
            <label className="text-xs font-bold text-slate-700">Mandatory Audit Reason *</label>
            <input required value={suspendReason} onChange={(e) => setSuspendReason(e.target.value)} placeholder="e.g., Overdue balance beyond 45 days" className="erp-input mt-1" />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setSuspendOpen(false)} className="erp-btn-secondary">Cancel</button>
            <button type="submit" disabled={saving || !suspendReason.trim()} className="inline-flex items-center px-4 py-2 rounded-lg text-sm font-semibold bg-rose-700 text-white hover:bg-rose-800 cursor-pointer">
              Confirm Suspend
            </button>
          </div>
        </form>
      </ErpModal>

      <ErpConfirmDialog
        open={reactivateOpen}
        title="Reactivate Credit Facility"
        description={`Restore credit billing eligibility for ${farmer.name} under existing approved limit (${formatINRFromPair(limitPaise)})?`}
        confirmLabel="Reactivate Credit"
        loading={saving}
        onConfirm={handleReactivate}
        onCancel={() => setReactivateOpen(false)}
      />

      {/* Cheque Modal */}
      <ErpModal open={chequeOpen} onClose={() => setChequeOpen(false)} title="Add Confidential Cheque Reference" size="md">
        <form onSubmit={handleAddCheque} className="space-y-3">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-xs font-bold text-slate-700">Cheque Number *</label>
              <input required value={cheqForm.chequeNumber} onChange={(e) => setCheqForm({ ...cheqForm, chequeNumber: e.target.value })} className="erp-input mt-1 font-mono" />
            </div>
            <div>
              <label className="text-xs font-bold text-slate-700">Bank Name</label>
              <input value={cheqForm.bankName} onChange={(e) => setCheqForm({ ...cheqForm, bankName: e.target.value })} className="erp-input mt-1" />
            </div>
            <div>
              <label className="text-xs font-bold text-slate-700">Account Last 4</label>
              <input maxLength={4} value={cheqForm.accountLast4} onChange={(e) => setCheqForm({ ...cheqForm, accountLast4: e.target.value })} className="erp-input mt-1 font-mono" />
            </div>
            <div>
              <label className="text-xs font-bold text-slate-700">Security Amount (₹)</label>
              <input type="number" min="0" value={cheqForm.amount} onChange={(e) => setCheqForm({ ...cheqForm, amount: e.target.value })} className="erp-input mt-1" />
            </div>
          </div>
          <div>
            <label className="text-xs font-bold text-slate-700">Notes</label>
            <input value={cheqForm.notes} onChange={(e) => setCheqForm({ ...cheqForm, notes: e.target.value })} className="erp-input mt-1" />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setChequeOpen(false)} className="erp-btn-secondary">Cancel</button>
            <button type="submit" disabled={saving} className="erp-btn-primary">Save Cheque Reference</button>
          </div>
        </form>
      </ErpModal>

      {/* Agreement Modal */}
      <ErpModal open={agrOpen} onClose={() => setAgrOpen(false)} title="Attach Agreement" size="md">
        <form onSubmit={handleAddAgreement} className="space-y-3">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-xs font-bold text-slate-700">Document Type</label>
              <select value={agrForm.documentType} onChange={(e) => { setAgrPdf(null); setAgrForm({ ...agrForm, documentType: e.target.value }); }} className="erp-input mt-1">
                <option value="credit_agreement">Credit Agreement</option>
                <option value="kyc_aadhaar">KYC Document</option>
                <option value="promissory_note">Promissory Note</option>
                <option value="other">Other</option>
              </select>
            </div>
            <div>
              <label className="text-xs font-bold text-slate-700">Document #</label>
              <input value={agrForm.documentNumber} onChange={(e) => setAgrForm({ ...agrForm, documentNumber: e.target.value })} className="erp-input mt-1 font-mono" />
            </div>
            <div>
              <label className="text-xs font-bold text-slate-700">Title</label>
              <input value={agrForm.title} onChange={(e) => setAgrForm({ ...agrForm, title: e.target.value })} className="erp-input mt-1" />
            </div>
            <div>
              <label className="text-xs font-bold text-slate-700">Valid Until</label>
              <input type="date" value={agrForm.validUntil} onChange={(e) => setAgrForm({ ...agrForm, validUntil: e.target.value })} className="erp-input mt-1" />
            </div>
          </div>
          {agrForm.documentType === 'credit_agreement' && (
            <div className="space-y-3">
              <div className="grid grid-cols-2 gap-3">
                <div><label className="text-xs font-bold text-slate-700">Signed date</label>
                  <input type="date" value={agrForm.signedAt} onChange={e => setAgrForm({ ...agrForm, signedAt: e.target.value })} className="erp-input mt-1" /></div>
                <div><label className="text-xs font-bold text-slate-700">Culture</label>
                  <select value={agrForm.cultureId} onChange={e => setAgrForm({ ...agrForm, cultureId: e.target.value })} className="erp-input mt-1">
                    <option value="">{activeCultures.length ? 'Select culture' : 'Next culture'}</option>
                    {activeCultures.map(c => <option key={c._id} value={c._id}>{c.cultureId}</option>)}
                  </select></div>
              </div>
              <label className="block text-xs font-bold text-slate-700">Signed agreement PDF (up to 2 MB)
                <input type="file" accept="application/pdf,.pdf" className="erp-input mt-1" onChange={e => setAgrPdf(e.target.files?.[0] || null)} />
              </label>
              <p className="text-xs text-slate-500">Upload the actual signed document. With WhatsApp automation enabled, a verified document linked to an active culture is sent to the opted-in farmer and configured shop number. A reference alone does not send a document.</p>
            </div>
          )}
          {agrError && <ErpErrorBanner message={agrError} />}
          <label className="flex items-center gap-2 text-xs font-bold text-slate-800 cursor-pointer">
            <input type="checkbox" checked={agrForm.verifyImmediately} onChange={(e) => setAgrForm({ ...agrForm, verifyImmediately: e.target.checked })} />
            I have checked the original document — mark verified
          </label>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setAgrOpen(false)} className="erp-btn-secondary">Cancel</button>
            <button type="submit" disabled={saving} className="erp-btn-primary">Save Agreement</button>
          </div>
        </form>
      </ErpModal>

      {/* Edit Farmer / Customer Modal */}
      <ErpModal
        open={editProfileOpen}
        onClose={() => { setEditProfileOpen(false); setEditProfileError(null); }}
        title={`Edit Farmer / Customer — ${farmer.farmerCode || farmer.name}`}
        subtitle={`Farmer ID ${String(farmer._id)} & Code ${farmer.farmerCode || '—'} remain permanent. Credit config requires Financial Admin.`}
      >
        <form onSubmit={handleSaveFarmerProfile} className="space-y-3">
          {editProfileError && <ErpErrorBanner message={editProfileError} onDismiss={() => setEditProfileError(null)} />}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
            <div>
              <label className="font-bold text-slate-700">Farmer / Customer Name *</label>
              <input required value={editProfileForm.name} onChange={(e) => setEditProfileForm({ ...editProfileForm, name: e.target.value })} className="erp-input mt-1" />
            </div>
            <div>
              <label className="font-bold text-slate-700">Primary Mobile Number *</label>
              <input required value={editProfileForm.phoneNumber} onChange={(e) => setEditProfileForm({ ...editProfileForm, phoneNumber: e.target.value, whatsappLifecycleOptIn: false })} className="erp-input mt-1 font-mono" />
            </div>
            <div>
              <label className="font-bold text-slate-700">Alternate Mobile Number</label>
              <input value={editProfileForm.alternatePhone} onChange={(e) => setEditProfileForm({ ...editProfileForm, alternatePhone: e.target.value })} className="erp-input mt-1 font-mono" />
            </div>
            <div>
              <label className="font-bold text-slate-700">WhatsApp Mobile Number</label>
              <input value={editProfileForm.whatsappNumber} onChange={(e) => setEditProfileForm({ ...editProfileForm, whatsappNumber: e.target.value, whatsappLifecycleOptIn: false })} className="erp-input mt-1 font-mono" />
            </div>
            <div>
              <label className="font-bold text-slate-700">Village</label>
              <input value={editProfileForm.village} onChange={(e) => setEditProfileForm({ ...editProfileForm, village: e.target.value })} className="erp-input mt-1" />
            </div>
            <div>
              <label className="font-bold text-slate-700">District</label>
              <input value={editProfileForm.district} onChange={(e) => setEditProfileForm({ ...editProfileForm, district: e.target.value })} className="erp-input mt-1" />
            </div>
            <div className="sm:col-span-2">
              <label className="font-bold text-slate-700">Address / Landmark</label>
              <input value={editProfileForm.address} onChange={(e) => setEditProfileForm({ ...editProfileForm, address: e.target.value })} className="erp-input mt-1" />
            </div>
            <div className="sm:col-span-2">
              <label className="flex items-center gap-2 font-bold text-slate-800 cursor-pointer">
                <input type="checkbox" checked={editProfileForm.whatsappOptIn} onChange={(e) => setEditProfileForm({ ...editProfileForm, whatsappOptIn: e.target.checked })} />
                WhatsApp invoices &amp; reminders consent
              </label>
              <label className="flex items-center gap-2 font-bold text-slate-800 cursor-pointer mt-2">
                <input type="checkbox" checked={editProfileForm.whatsappLifecycleOptIn} onChange={e => setEditProfileForm({ ...editProfileForm, whatsappLifecycleOptIn: e.target.checked })} />
                Customer agrees to WhatsApp account and signed culture agreement updates
              </label>
            </div>
            <div className="sm:col-span-2">
              <label className="font-bold text-slate-700">Notes</label>
              <textarea rows={2} value={editProfileForm.notes} onChange={(e) => setEditProfileForm({ ...editProfileForm, notes: e.target.value })} className="erp-input mt-1" />
            </div>
            <div className="sm:col-span-2">
              <label className="font-bold text-slate-700">Edit Reason (Recorded in Audit History)</label>
              <input value={editProfileForm.reason} onChange={(e) => setEditProfileForm({ ...editProfileForm, reason: e.target.value })} placeholder="e.g., Corrected primary/WhatsApp mobile number" className="erp-input mt-1" />
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
            <button type="button" onClick={() => setEditProfileOpen(false)} className="erp-btn-secondary">Cancel</button>
            <button type="submit" disabled={saving} className="erp-btn-primary">Save Farmer Changes</button>
          </div>
        </form>
      </ErpModal>

      {/* Printable Farmer / Culture Purchase History Statement */}
      <ErpModal open={statementOpen} onClose={() => setStatementOpen(false)} title="Printable Farmer Purchase History Statement" size="xl" printable>
        {statementData && (
          <ErpPrintLetterhead
            documentTitle="FARMER PURCHASE HISTORY STATEMENT"
            documentNumber={statementData.farmerCode || String(statementData.farmerId || '')}
            generatedAt={statementData.generatedAt}
          >
            <div className="space-y-4 text-xs">
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 p-3 rounded border bg-slate-50">
                <div><span className="text-slate-500">Farmer:</span><strong className="block">{statementData.farmerName} ({statementData.farmerCode})</strong></div>
                <div><span className="text-slate-500">Filter Scope:</span><strong className="block">{statementData.filters?.from || 'All'} to {statementData.filters?.to || 'Today'}</strong></div>
                <div><span className="text-slate-500">Total Purchased:</span><strong className="block">{formatINR(Number(statementData.totalPurchasedPaise || 0) / 100)}</strong></div>
                <div><span className="text-slate-500">Outstanding Due:</span><strong className="block text-rose-700">{formatINR(Number(statementData.totalOutstandingPaise || 0) / 100)}</strong></div>
              </div>
              <table className="erp-table">
                <thead>
                  <tr><th>Date</th><th>Invoice #</th><th>Cycle</th><th>Product</th><th>Qty</th><th>Rate</th><th>Total</th></tr>
                </thead>
                <tbody>
                  {(statementData.productRows || []).map((r: any, idx: number) => (
                    <tr key={idx}>
                      <td>{formatDateDMY(r.dateKey)}</td>
                      <td className="font-mono">{r.invoiceNumber}</td>
                      <td className="font-mono">{r.cultureCode || 'General'}</td>
                      <td>{r.productName}</td>
                      <td>{r.quantity} {r.unit}</td>
                      <td>{formatINR(Number(r.unitPricePaise || 0) / 100)}</td>
                      <td className="font-bold">{formatINR(Number(r.lineTotalPaise || 0) / 100)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </ErpPrintLetterhead>
        )}
      </ErpModal>
    </div>
  );
};
