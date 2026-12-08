import React, { useCallback, useEffect, useState } from 'react';
import { ArrowLeft, FileCheck2, Lock, PauseCircle, Pencil, PlayCircle, Plus, Printer, Search, ShieldCheck, Sprout } from 'lucide-react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { shopErpApi } from '../services/shopErpApi';
import { hasErpPermission, isFinancialRole } from '../rbac/erpPermissions';
import { useErpI18n } from '../i18n/erpLabels';
import { formatDateDMY, formatDateTimeIST, formatErpError, formatINR, formatINRFromPair } from '../utils/formatters';
import {
  ErpConfirmDialog,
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

export const ErpFarmerDetailPage: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { user } = useAuth();
  const { t } = useErpI18n();
  const isFinancial = isFinancialRole(user?.role, user?.backendRole);
  const canCreditManage = isFinancial && hasErpPermission(user?.role, 'farmers:credit:manage', user?.backendRole);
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

  const [farmer, setFarmer] = useState<any>(null);
  const [purchases, setPurchases] = useState<any>(null);
  const [pFrom, setPFrom] = useState('');
  const [pTo, setPTo] = useState('');
  const [pCultureId, setPCultureId] = useState('all');
  const [pCategory, setPCategory] = useState('all');
  const [pSearch, setPSearch] = useState('');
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
  const [appForm, setAppForm] = useState({ status: 'approved', approvedLimit: '', agreementNumber: '', remarks: '' });

  const [suspendOpen, setSuspendOpen] = useState(false);
  const [suspendReason, setSuspendReason] = useState('');
  const [reactivateOpen, setReactivateOpen] = useState(false);

  const [chequeOpen, setChequeOpen] = useState(false);
  const [cheqForm, setCheqForm] = useState({ chequeNumber: '', bankName: '', accountLast4: '', amount: '', notes: '' });

  const [agrOpen, setAgrOpen] = useState(false);
  const [agrForm, setAgrForm] = useState({ documentType: 'credit_agreement', documentNumber: '', title: '', validUntil: '', notes: '', verifyImmediately: true });

  const [editProfileOpen, setEditProfileOpen] = useState(false);
  const [editProfileError, setEditProfileError] = useState<string | null>(null);
  const [editProfileForm, setEditProfileForm] = useState({
    name: '',
    phoneNumber: '',
    alternatePhone: '',
    whatsappNumber: '',
    whatsappOptIn: false,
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
      const [fRes, pRes, cRes, aRes, chRes, auRes] = await Promise.allSettled([
        shopErpApi.getShopFarmer(id),
        shopErpApi.getFarmerPurchaseHistory(id, {
          from: pFrom || undefined,
          to: pTo || undefined,
          cultureId: pCultureId || 'all',
          category: pCategory || 'all',
          q: pSearch.trim() || undefined,
        }),
        canManageCultures ? shopErpApi.listCultures({ farmerId: id }) : Promise.resolve(null),
        canViewAgreements ? shopErpApi.getFarmerAgreements(id) : Promise.resolve(null),
        isFinancial ? shopErpApi.getFarmerCheques(id) : Promise.resolve(null),
        canViewAudit ? shopErpApi.getFarmerAuditHistory(id) : Promise.resolve(null),
      ]);

      if (fRes.status === 'fulfilled') setFarmer(fRes.value);
      else setError(formatErpError(fRes.reason));

      if (pRes.status === 'fulfilled') setPurchases(pRes.value);
      if (cRes.status === 'fulfilled' && cRes.value) setCultures(Array.isArray(cRes.value) ? cRes.value : cRes.value?.items || []);
      if (aRes.status === 'fulfilled' && aRes.value) setAgreements(aRes.value?.agreementDocs || []);
      if (chRes.status === 'fulfilled' && chRes.value) setCheques(chRes.value?.chequeReferences || []);
      if (auRes.status === 'fulfilled' && auRes.value) setAudits(auRes.value?.logs || []);
    } catch (err) {
      setError(formatErpError(err));
    } finally {
      setLoading(false);
    }
  }, [id, isFinancial, canViewAudit, canViewAgreements, canManageCultures]);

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

  const handleAddAgreement = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!id || saving) return;
    setSaving(true);
    try {
      await shopErpApi.addFarmerAgreement(id, {
        ...agrForm,
        validUntil: agrForm.validUntil || undefined,
      });
      setAgrOpen(false);
      setSuccess('Agreement reference added.');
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
        q: pSearch.trim() || undefined,
      });
      setStatementData(stmt);
      setStatementOpen(true);
    } catch (err) {
      setError(formatErpError(err));
    }
  };

  if (loading) return <ErpLoadingState />;
  if (error || !farmer) return <ErpErrorBanner message={error || 'Farmer not found'} onRetry={loadProfile} />;

  const limitPaise = farmer.creditApproval?.approvedLimitPaise ?? farmer.creditLimitPaise ?? 0;
  const outPaise = farmer.totalCreditPaise ?? 0;
  const utilPct = limitPaise > 0 ? Math.min(100, Math.round((outPaise / limitPaise) * 1000) / 10) : 0;

  return (
    <div className="space-y-5">
      <ErpPageHeader
        title={`${farmer.farmerCode || 'FARMER'} — ${farmer.name}`}
        subtitle={`${farmer.phoneNumber}${farmer.alternatePhone ? ` · Alt: ${farmer.alternatePhone}` : ''}${farmer.whatsappNumber ? ` · WA: ${farmer.whatsappNumber}` : ''}${farmer.whatsappOptIn ? ' (WA Opt-In)' : ''}${farmer.village ? ` · ${farmer.village}` : ''}${farmer.district ? `, ${farmer.district}` : ''} · Due ${farmer.creditDueDays ?? 30} days`}
        badge={String(farmer.creditStatus || 'none').toUpperCase()}
        breadcrumbs={[{ label: 'Shop ERP' }, { label: 'Farmers', to: '/erp/farmers' }, { label: farmer.name }]}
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
            <Link to={`/erp/ledger?farmerId=${id}`} className="erp-btn-secondary text-xs">
              Ledger & Statement
            </Link>
            {canCreditManage && (
              <>
                <button
                  type="button"
                  onClick={() => {
                    setAppForm({
                      status: farmer.creditStatus === 'approved' ? 'approved' : 'approved',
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
        <ErpKpiCard label="Approved Credit Limit" value={formatINRFromPair(limitPaise, farmer.creditLimit)} sublabel={`Utilization: ${utilPct}%`} tone="royal" />
        <ErpKpiCard label="Outstanding Balance" value={formatINRFromPair(outPaise, farmer.totalCredit)} sublabel={`Status: ${farmer.creditStatus || 'none'}`} tone="amber" />
        <ErpKpiCard label="Total Purchased" value={formatINRFromPair(purchases?.totalPurchasedPaise)} sublabel={`${purchases?.billCount ?? 0} bills`} tone="royal" />
        <ErpKpiCard label="Active Culture Cycles" value={cultures.filter((c) => c.status === 'active').length} sublabel={`${cultures.length} total cycles`} icon={<Sprout size={18} />} tone="emerald" />
      </div>

      {/* Purchase History & Cultures */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <div className="erp-card p-5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-xs font-bold uppercase text-slate-600">Farmer Purchase History ({purchases?.invoices?.length || 0})</h3>
            <button type="button" onClick={() => void openPrintStatement()} className="erp-btn-secondary text-xs py-1 px-2">
              <Printer size={12} /> Print Statement
            </button>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 text-xs">
            <input type="date" value={pFrom} onChange={(e) => setPFrom(e.target.value)} title={t('common.fromDate')} className="erp-input text-xs py-1" />
            <input type="date" value={pTo} onChange={(e) => setPTo(e.target.value)} title={t('common.toDate')} className="erp-input text-xs py-1" />
            <select value={pCultureId} onChange={(e) => setPCultureId(e.target.value)} className="erp-input text-xs py-1">
              <option value="all">{t('common.allCultures')}</option>
              {(purchases?.cultures || cultures).map((c: any) => (
                <option key={c._id} value={c._id}>{c.cultureId} ({c.cropType || c.species || 'Cycle'})</option>
              ))}
            </select>
            <select value={pCategory} onChange={(e) => setPCategory(e.target.value)} className="erp-input text-xs py-1">
              <option value="all">All Categories</option>
              <option value="Feed">Feed</option>
              <option value="Medicine">Medicine</option>
              <option value="Probiotic">Probiotic</option>
              <option value="Minerals">Minerals</option>
              <option value="Equipment">Equipment</option>
            </select>
            <div className="flex gap-1">
              <input value={pSearch} onChange={(e) => setPSearch(e.target.value)} placeholder="Item / Inv..." className="erp-input text-xs py-1" />
              <button type="button" onClick={() => void loadProfile()} className="erp-btn-primary text-xs py-1 px-2" aria-label="Apply purchase filters">
                <Search size={12} />
              </button>
            </div>
          </div>

          <div className="overflow-x-auto max-h-64 border border-slate-200 rounded-lg">
            <table className="w-full text-left erp-table">
              <thead>
                <tr>
                  <th>Date / Invoice #</th>
                  <th>Culture</th>
                  <th className="text-right">Total</th>
                  <th className="text-right">Credit Due</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {(purchases?.invoices || []).length === 0 ? (
                  <tr><td colSpan={5} className="text-center text-slate-500 py-4">No invoices match current filters.</td></tr>
                ) : (
                  (purchases?.invoices || []).map((inv: any) => (
                    <tr key={inv._id}>
                      <td>
                        <p className="font-mono font-bold text-xs">{inv.invoiceNumber}</p>
                        <p className="text-[11px] text-slate-500">{formatDateDMY(inv.dateKey || inv.createdAt)}</p>
                      </td>
                      <td className="text-xs font-mono text-slate-600">{inv.cultureCode || 'General'}</td>
                      <td className="text-right font-bold">{formatINRFromPair(inv.totalAmountPaise, inv.totalAmount)}</td>
                      <td className="text-right text-rose-700">{formatINRFromPair(inv.creditAmountPaise, inv.creditAmount)}</td>
                      <td><ErpStatusBadge status={inv.paymentStatus || inv.status} /></td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          {(purchases?.productRows || []).length > 0 && (
            <div className="space-y-1.5 pt-2">
              <p className="text-[11px] font-bold uppercase text-slate-500">Date-wise Product Breakdown ({purchases.productRows.length} items)</p>
              <div className="overflow-x-auto max-h-52 border border-slate-200 rounded-lg">
                <table className="w-full text-left erp-table">
                  <thead>
                    <tr>
                      <th>Date</th>
                      <th>Product (Cat)</th>
                      <th>Cycle</th>
                      <th className="text-right">Qty</th>
                      <th className="text-right">Amount</th>
                    </tr>
                  </thead>
                  <tbody>
                    {purchases.productRows.map((row: any, rIdx: number) => (
                      <tr key={`${row.invoiceId}-${rIdx}`}>
                        <td className="text-[11px]">{formatDateDMY(row.dateKey)}</td>
                        <td className="text-xs font-medium">{row.productName} <span className="text-[10px] text-slate-500">({row.category})</span></td>
                        <td className="text-[11px] font-mono">{row.cultureCode || '—'}</td>
                        <td className="text-right text-xs">{row.quantity} {row.unit}</td>
                        <td className="text-right text-xs font-bold">{formatINR(Number(row.lineTotalPaise || 0) / 100)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>

        <div className="erp-card p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-bold uppercase text-slate-600">Culture Cycles ({cultures.length})</h3>
            <Link to="/erp/cultures" className="text-xs font-bold text-blue-700 hover:underline">Manage Cultures</Link>
          </div>
          <div className="space-y-2 max-h-64 overflow-y-auto">
            {cultures.length === 0 ? (
              <p className="text-xs text-slate-500 py-4 text-center">No culture cycles started for this farmer.</p>
            ) : (
              cultures.map((c) => (
                <div key={c._id} className="p-3 rounded-lg border border-slate-200 bg-slate-50 flex items-center justify-between text-xs">
                  <div>
                    <p className="font-bold font-mono text-blue-950">{c.cultureId} — {c.cropType}</p>
                    <p className="text-slate-500">
                      Started {formatDateDMY(c.startDate)}
                      {c.pondLabel ? ` · Pond ${c.pondLabel}` : ' · Farmer-level'}
                      {c.expectedHarvestDate ? ` · Exp Harvest ${formatDateDMY(c.expectedHarvestDate)}` : ''}
                    </p>
                  </div>
                  <div className="text-right">
                    <ErpStatusBadge status={c.status} />
                    <p className="font-bold mt-1">{formatINRFromPair(c.totalPurchasedPaise, c.totalPurchased)}</p>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      </div>

      {/* Agreements & Strictly Financial-Only Cheques */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <div className="erp-card p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-bold uppercase text-slate-600 flex items-center gap-1.5">
              <FileCheck2 size={14} className="text-blue-700" /> Agreement & KYC References ({agreements.length})
            </h3>
            <button type="button" onClick={() => setAgrOpen(true)} className="erp-btn-secondary text-xs py-1 px-2">
              <Plus size={12} /> Add Agreement Ref
            </button>
          </div>
          {agreements.length === 0 ? (
            <p className="text-xs text-slate-500">No agreements attached.</p>
          ) : (
            <div className="space-y-2">
              {agreements.map((a, idx) => (
                <div key={a._id || idx} className="p-2.5 rounded border border-slate-200 text-xs flex justify-between items-center">
                  <div>
                    <p className="font-bold">{a.title || a.documentType} ({a.documentNumber || '—'})</p>
                    <p className="text-slate-500">Valid until: {formatDateDMY(a.validUntil)}</p>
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

      {/* Audit History */}
      {audits.length > 0 && (
        <div className="erp-card p-5 space-y-2">
          <h3 className="text-xs font-bold uppercase text-slate-600">Credit & Profile Audit Trail ({audits.length})</h3>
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
      <ErpModal open={agrOpen} onClose={() => setAgrOpen(false)} title="Attach Agreement Reference" size="md">
        <form onSubmit={handleAddAgreement} className="space-y-3">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-xs font-bold text-slate-700">Document Type</label>
              <select value={agrForm.documentType} onChange={(e) => setAgrForm({ ...agrForm, documentType: e.target.value })} className="erp-input mt-1">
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
          <label className="flex items-center gap-2 text-xs font-bold text-slate-800 cursor-pointer">
            <input type="checkbox" checked={agrForm.verifyImmediately} onChange={(e) => setAgrForm({ ...agrForm, verifyImmediately: e.target.checked })} />
            Mark Verified Immediately
          </label>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setAgrOpen(false)} className="erp-btn-secondary">Cancel</button>
            <button type="submit" disabled={saving} className="erp-btn-primary">Attach Reference</button>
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
              <input required value={editProfileForm.phoneNumber} onChange={(e) => setEditProfileForm({ ...editProfileForm, phoneNumber: e.target.value })} className="erp-input mt-1 font-mono" />
            </div>
            <div>
              <label className="font-bold text-slate-700">Alternate Mobile Number</label>
              <input value={editProfileForm.alternatePhone} onChange={(e) => setEditProfileForm({ ...editProfileForm, alternatePhone: e.target.value })} className="erp-input mt-1 font-mono" />
            </div>
            <div>
              <label className="font-bold text-slate-700">WhatsApp Mobile Number</label>
              <input value={editProfileForm.whatsappNumber} onChange={(e) => setEditProfileForm({ ...editProfileForm, whatsappNumber: e.target.value })} className="erp-input mt-1 font-mono" />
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
                WhatsApp Consent Opt-In (Future invoices &amp; reminders)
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
