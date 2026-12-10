import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  Building2,
  CheckCircle2,
  Eye,
  Lock,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  UserCheck,
  UserX,
  Users,
} from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { useErpI18n } from '../i18n/erpLabels';
import { hasErpPermission, isFinancialRole } from '../rbac/erpPermissions';
import { shopErpApi } from '../services/shopErpApi';
import {
  validateBuyerFormInput,
  type BuyerFormFields,
} from '../utils/buyerHelpers';
import { formatErpError, generateIdempotencyKey } from '../utils/formatters';
import {
  ErpConfirmDialog,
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

const EMPTY_FORM: BuyerFormFields = {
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
  agreementTitle: '',
  agreementNumber: '',
  notes: '',
};

function buyerToForm(b: any): BuyerFormFields {
  return {
    buyerName: b?.buyerName || '',
    companyName: b?.companyName || '',
    mobileNumber: b?.mobileNumber || '',
    alternateMobileNumber: b?.alternateMobileNumber || '',
    contactPerson: b?.contactPerson || '',
    location: b?.location || '',
    officeAddress: b?.officeAddress || '',
    factoryAddress: b?.factoryAddress || '',
    gstin: b?.gstin || '',
    defaultCommissionPercent:
      b?.defaultCommissionPercent != null ? String(b.defaultCommissionPercent) : '',
    paymentDueDays: b?.paymentDueDays != null ? String(b.paymentDueDays) : '0',
    accountHolderName: b?.bankDetails?.accountHolderName || '',
    bankName: b?.bankDetails?.bankName || '',
    accountNumber: b?.bankDetails?.accountNumber || '',
    ifscCode: b?.bankDetails?.ifscCode || '',
    agreementTitle: '',
    agreementNumber: '',
    notes: b?.notes || '',
  };
}

export const ErpBuyersPage: React.FC = () => {
  const { user } = useAuth();
  const { t } = useErpI18n();
  const navigate = useNavigate();

  const isFinancial = isFinancialRole(user?.role, user?.backendRole);
  const canCreate = hasErpPermission(user?.role, 'buyers:create', user?.backendRole);
  const canEdit = hasErpPermission(user?.role, 'buyers:edit', user?.backendRole);
  const canManageFinance =
    isFinancial && hasErpPermission(user?.role, 'buyers:finance:manage', user?.backendRole);

  const [q, setQ] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'true' | 'false'>('all');
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [summary, setSummary] = useState({ totalBuyers: 0, activeBuyers: 0, inactiveBuyers: 0 });
  const [buyers, setBuyers] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  // Add / Edit modal states
  const [formMode, setFormMode] = useState<'create' | 'edit' | null>(null);
  const [editTarget, setEditTarget] = useState<any>(null);
  const [form, setForm] = useState<BuyerFormFields>(EMPTY_FORM);
  const [editReason, setEditReason] = useState('');
  const [idempotencyKey, setIdempotencyKey] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  // Live & conflict duplicate warnings
  const [dupWarning, setDupWarning] = useState<{
    hasHardConflict?: boolean;
    hasPotentialDuplicate?: boolean;
    hardConflicts?: any[];
    potentialDuplicates?: any[];
  } | null>(null);
  const [allowPotentialDup, setAllowPotentialDup] = useState(false);

  // Activate / Deactivate confirm dialog
  const [statusTarget, setStatusTarget] = useState<any>(null);
  const [statusReason, setStatusReason] = useState('');

  const loadBuyers = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await shopErpApi.listBuyers({
        q: q.trim() || undefined,
        isActive: statusFilter,
        page,
        limit: 25,
      });
      setBuyers(Array.isArray(res?.items) ? res.items : []);
      setTotal(res?.total ?? 0);
      setTotalPages(res?.totalPages ?? 1);
      if (res?.summary) setSummary(res.summary);
    } catch (err) {
      setError(formatErpError(err));
    } finally {
      setLoading(false);
    }
  }, [q, statusFilter, page]);

  useEffect(() => {
    loadBuyers();
  }, [loadBuyers]);

  // Debounced live duplicate check while Add/Edit modal is open
  useEffect(() => {
    if (!formMode) {
      setDupWarning(null);
      return;
    }
    const hasLookupInput =
      form.mobileNumber.trim().length >= 10 ||
      form.gstin.trim().length >= 15 ||
      (form.buyerName.trim().length >= 2 &&
        (form.companyName.trim().length >= 2 || form.location.trim().length >= 2));
    if (!hasLookupInput) {
      setDupWarning(null);
      return;
    }

    const timer = setTimeout(async () => {
      try {
        const res = await shopErpApi.checkBuyerDuplicates({
          excludeId: formMode === 'edit' && editTarget?._id ? String(editTarget._id) : undefined,
          buyerName: form.buyerName.trim() || undefined,
          companyName: form.companyName.trim() || undefined,
          location: form.location.trim() || undefined,
          mobileNumber: form.mobileNumber.trim() || undefined,
          alternateMobileNumber: form.alternateMobileNumber.trim() || undefined,
          gstin: form.gstin.trim() || undefined,
        });
        setDupWarning(res);
      } catch {
        // ignore passive duplicate preview errors
      }
    }, 350);

    return () => clearTimeout(timer);
  }, [
    formMode,
    editTarget?._id,
    form.buyerName,
    form.companyName,
    form.location,
    form.mobileNumber,
    form.alternateMobileNumber,
    form.gstin,
  ]);

  const openCreateModal = () => {
    setForm(EMPTY_FORM);
    setEditTarget(null);
    setEditReason('');
    setFormError(null);
    setDupWarning(null);
    setAllowPotentialDup(false);
    setIdempotencyKey(generateIdempotencyKey('buyer'));
    setFormMode('create');
  };

  const openEditModal = (buyer: any) => {
    setForm(buyerToForm(buyer));
    setEditTarget(buyer);
    setEditReason('');
    setFormError(null);
    setDupWarning(null);
    setAllowPotentialDup(false);
    setFormMode('edit');
  };

  const handleSaveBuyer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving || !formMode) return;

    const validationErr = validateBuyerFormInput(form, { includeFinance: canManageFinance });
    if (validationErr) {
      setFormError(validationErr);
      return;
    }

    setSaving(true);
    setFormError(null);
    try {
      const payload: Record<string, any> = {
        buyerName: form.buyerName.trim(),
        companyName: form.companyName.trim(),
        mobileNumber: form.mobileNumber.trim(),
        alternateMobileNumber: form.alternateMobileNumber.trim(),
        contactPerson: form.contactPerson.trim(),
        location: form.location.trim(),
        officeAddress: form.officeAddress.trim(),
        factoryAddress: form.factoryAddress.trim(),
        gstin: form.gstin.trim().toUpperCase(),
        notes: form.notes.trim(),
        allowPotentialDuplicate: allowPotentialDup,
      };

      if (canManageFinance) {
        if (form.defaultCommissionPercent.trim() !== '') {
          payload.defaultCommissionPercent = Number(form.defaultCommissionPercent);
        } else if (formMode === 'edit') {
          payload.defaultCommissionPercent = null;
        }
        payload.paymentDueDays = form.paymentDueDays.trim() !== '' ? Number(form.paymentDueDays) : 0;
        payload.bankDetails = {
          accountHolderName: form.accountHolderName.trim(),
          bankName: form.bankName.trim(),
          accountNumber: form.accountNumber.replace(/\s+/g, ''),
          ifscCode: form.ifscCode.trim().toUpperCase(),
        };
      }

      if (formMode === 'create') {
        if (form.agreementTitle?.trim() || form.agreementNumber?.trim()) {
          payload.agreementDocuments = [
            {
              documentType: 'procurement_agreement',
              title: form.agreementTitle?.trim() || form.agreementNumber?.trim(),
              documentNumber: form.agreementNumber?.trim() || undefined,
              status: 'verified',
            },
          ];
        }
        const created = await shopErpApi.createBuyer(payload, idempotencyKey);
        setFormMode(null);
        setSuccess(`Buyer "${created.buyerName}" registered (${created.buyerCode}).`);
      } else if (editTarget?._id) {
        if (editReason.trim()) payload.reason = editReason.trim();
        const updated = await shopErpApi.updateBuyer(editTarget._id, payload);
        setFormMode(null);
        setSuccess(`Buyer "${updated.buyerName}" (${updated.buyerCode}) updated.`);
      }
      await loadBuyers();
    } catch (err: any) {
      setFormError(formatErpError(err));
    } finally {
      setSaving(false);
    }
  };

  const handleConfirmStatusToggle = async () => {
    if (!statusTarget || saving) return;
    setSaving(true);
    setError(null);
    try {
      const nextActive = statusTarget.isActive === false;
      const updated = await shopErpApi.updateBuyerStatus(statusTarget._id, {
        isActive: nextActive,
        reason: statusReason.trim() || undefined,
      });
      setStatusTarget(null);
      setStatusReason('');
      setSuccess(
        `Buyer "${updated.buyerName}" (${updated.buyerCode}) ${
          updated.isActive ? 'activated' : 'deactivated'
        }.`
      );
      await loadBuyers();
    } catch (err) {
      setError(formatErpError(err));
      setStatusTarget(null);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-5">
      <ErpPageHeader
        title={t('buyers.title')}
        subtitle={t('buyers.subtitle')}
        breadcrumbs={[
          { label: t('nav.section.operations') },
          { label: t('nav.buyers') },
        ]}
        actions={
          <>
            <button type="button" onClick={loadBuyers} className="erp-btn-secondary text-xs">
              <RefreshCw size={14} /> {t('common.refresh')}
            </button>
            {canCreate && (
              <button
                type="button"
                data-testid="add-buyer-btn"
                onClick={openCreateModal}
                className="erp-btn-primary text-xs"
              >
                <Plus size={14} /> {t('buyers.addBtn')}
              </button>
            )}
          </>
        }
      />

      {error && <ErpErrorBanner message={error} onDismiss={() => setError(null)} />}
      {success && <ErpSuccessBanner message={success} onDismiss={() => setSuccess(null)} />}

      {/* KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <ErpKpiCard
          label={t('buyers.totalCard')}
          value={summary.totalBuyers}
          sublabel="Registered harvest buyers"
          icon={<Users size={20} />}
          tone="royal"
          onClick={() => {
            setStatusFilter('all');
            setPage(1);
          }}
        />
        <ErpKpiCard
          label={t('buyers.activeCard')}
          value={summary.activeBuyers}
          sublabel="Available for procurement"
          icon={<UserCheck size={20} />}
          tone="emerald"
          onClick={() => {
            setStatusFilter('true');
            setPage(1);
          }}
        />
        <ErpKpiCard
          label={t('buyers.inactiveCard')}
          value={summary.inactiveBuyers}
          sublabel="Deactivated / archived"
          icon={<UserX size={20} />}
          tone="slate"
          onClick={() => {
            setStatusFilter('false');
            setPage(1);
          }}
        />
      </div>

      {/* Filters & Search */}
      <div className="erp-card p-4 flex flex-col sm:flex-row gap-3 items-stretch sm:items-center">
        <div className="relative flex-1 min-w-0">
          <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={q}
            onChange={(e) => {
              setQ(e.target.value);
              setPage(1);
            }}
            placeholder={t('buyers.searchPlaceholder')}
            className="erp-input pl-9"
          />
        </div>
        <select
          value={statusFilter}
          onChange={(e) => {
            setStatusFilter(e.target.value as 'all' | 'true' | 'false');
            setPage(1);
          }}
          aria-label="Filter buyers by status"
          className="erp-select sm:w-44"
        >
          <option value="all">{t('buyers.statusFilterAll')}</option>
          <option value="true">{t('buyers.statusFilterActive')}</option>
          <option value="false">{t('buyers.statusFilterInactive')}</option>
        </select>
        {(q || statusFilter !== 'all') && (
          <button
            type="button"
            onClick={() => {
              setQ('');
              setStatusFilter('all');
              setPage(1);
            }}
            className="erp-btn-secondary text-xs shrink-0"
          >
            Reset
          </button>
        )}
      </div>

      {/* Buyer List Table */}
      <div className="erp-card overflow-hidden">
        {loading ? (
          <ErpLoadingState message={t('common.loading')} />
        ) : buyers.length === 0 ? (
          <ErpEmptyState
            title="No buyers found"
            description="Adjust search or status filters, or add a new buyer to Buyer Master."
            action={
              canCreate ? (
                <button type="button" onClick={openCreateModal} className="erp-btn-primary text-xs">
                  <Plus size={14} /> {t('buyers.addBtn')}
                </button>
              ) : undefined
            }
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left erp-table">
              <thead>
                <tr>
                  <th>{t('buyers.code')}</th>
                  <th>{t('buyers.name')}</th>
                  <th>{t('buyers.company')}</th>
                  <th>{t('buyers.mobile')}</th>
                  <th>{t('buyers.location')}</th>
                  <th>{t('buyers.gstin')}</th>
                  {isFinancial && <th>Commission &amp; Terms</th>}
                  <th>{t('buyers.status')}</th>
                  <th className="text-right">Actions</th>
                </tr>
              </thead>
              <tbody>
                {buyers.map((b) => (
                  <tr key={b._id}>
                    <td>
                      <button
                        type="button"
                        onClick={() => navigate(`/erp/buyers/${b._id}`)}
                        className="font-mono text-xs font-bold text-blue-700 hover:underline cursor-pointer"
                      >
                        {b.buyerCode}
                      </button>
                    </td>
                    <td>
                      <p className="font-semibold text-slate-900">{b.buyerName}</p>
                      {b.contactPerson && (
                        <p className="text-[11px] text-slate-500">Contact: {b.contactPerson}</p>
                      )}
                    </td>
                    <td className="text-xs text-slate-700">
                      {b.companyName ? (
                        <span className="inline-flex items-center gap-1">
                          <Building2 size={12} className="text-slate-400 shrink-0" />
                          {b.companyName}
                        </span>
                      ) : (
                        '—'
                      )}
                    </td>
                    <td className="text-xs font-mono text-slate-800">
                      <p>{b.mobileNumber}</p>
                      {b.alternateMobileNumber && (
                        <p className="text-[11px] text-slate-500">Alt: {b.alternateMobileNumber}</p>
                      )}
                    </td>
                    <td className="text-xs text-slate-700">{b.location || '—'}</td>
                    <td className="text-xs font-mono text-slate-700">{b.gstin || '—'}</td>
                    {isFinancial && (
                      <td className="text-xs">
                        <p className="font-semibold text-slate-900">
                          {b.defaultCommissionPercent != null
                            ? `${b.defaultCommissionPercent}%`
                            : 'Not set'}
                        </p>
                        <p className="text-[11px] text-slate-500">
                          Due: {b.paymentDueDays ?? 0}d
                          {b.bankDetails?.bankName ? ` · ${b.bankDetails.bankName}` : ''}
                        </p>
                      </td>
                    )}
                    <td>
                      <ErpStatusBadge status={b.isActive !== false ? 'active' : 'inactive'} />
                    </td>
                    <td className="text-right">
                      <div className="inline-flex flex-wrap items-center justify-end gap-x-2 gap-y-1">
                        <button
                          type="button"
                          onClick={() => navigate(`/erp/buyers/${b._id}`)}
                          className="text-xs font-bold text-blue-700 hover:underline inline-flex items-center gap-1 cursor-pointer"
                        >
                          <Eye size={13} /> View
                        </button>
                        {canEdit && (
                          <>
                            <button
                              type="button"
                              onClick={() => openEditModal(b)}
                              className="text-xs font-bold text-slate-700 hover:text-blue-700 inline-flex items-center gap-1 cursor-pointer"
                            >
                              <Pencil size={13} /> {t('common.edit')}
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setStatusTarget(b);
                                setStatusReason('');
                              }}
                              className={`text-xs font-bold hover:underline cursor-pointer ${
                                b.isActive !== false ? 'text-rose-700' : 'text-emerald-700'
                              }`}
                            >
                              {b.isActive !== false ? t('buyers.deactivate') : t('buyers.activate')}
                            </button>
                          </>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <ErpPaginationBar
          page={page}
          totalPages={totalPages}
          total={total}
          limit={25}
          onPageChange={setPage}
        />
      </div>

      {/* Add / Edit Buyer Modal */}
      <ErpModal
        open={Boolean(formMode)}
        onClose={() => {
          setFormMode(null);
          setFormError(null);
        }}
        title={
          formMode === 'edit'
            ? `${t('buyers.editBtn')} — ${editTarget?.buyerCode || ''}`
            : t('buyers.addBtn')
        }
        subtitle={
          formMode === 'edit'
            ? 'Buyer Code remains permanent. Financial fields are restricted to Authorized Finance roles.'
            : 'Auto-generates unique Buyer Code (BUY-YYYY-XXXX) with duplicate mobile and GSTIN validation.'
        }
        size="xl"
      >
        <form onSubmit={handleSaveBuyer} className="space-y-4">
          {formError && <ErpErrorBanner message={formError} onDismiss={() => setFormError(null)} />}

          {(dupWarning?.hasHardConflict || dupWarning?.hasPotentialDuplicate) && (
            <div
              className={`rounded-lg border p-3 text-xs space-y-1.5 ${
                dupWarning.hasHardConflict
                  ? 'bg-rose-50 border-rose-200 text-rose-900'
                  : 'bg-amber-50 border-amber-200 text-amber-900'
              }`}
            >
              <div className="flex items-center gap-1.5 font-bold">
                <AlertTriangle size={14} />
                {dupWarning.hasHardConflict
                  ? 'Duplicate Buyer Conflict (Blocked)'
                  : 'Potential Duplicate Buyer Detected'}
              </div>
              {(dupWarning.hardConflicts || []).map((c: any) => (
                <p key={c._id}>
                  <strong>{c.buyerName}</strong> ({c.buyerCode}) · {c.mobileNumber} — {c.reason}
                </p>
              ))}
              {(dupWarning.potentialDuplicates || []).map((p: any) => (
                <p key={p._id}>
                  <strong>{p.buyerName}</strong> ({p.buyerCode}) · {p.companyName || p.location || ''} — {p.reason}
                </p>
              ))}
              {!dupWarning.hasHardConflict && dupWarning.hasPotentialDuplicate && (
                <label className="flex items-center gap-2 font-semibold pt-1 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={allowPotentialDup}
                    onChange={(e) => setAllowPotentialDup(e.target.checked)}
                  />
                  Confirm this is a separate buyer entity despite matching name/company/location
                </label>
              )}
            </div>
          )}

          {formMode === 'edit' && editTarget?.buyerCode && (
            <div className="px-3 py-2 rounded bg-slate-50 border border-slate-200 text-xs flex items-center justify-between">
              <span className="font-semibold text-slate-600">{t('buyers.code')} (Immutable)</span>
              <span className="font-mono font-bold text-blue-900">{editTarget.buyerCode}</span>
            </div>
          )}

          {/* Core Identity & Contact */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 text-xs">
            <div>
              <label className="font-bold text-slate-700">{t('buyers.name')} *</label>
              <input
                required
                value={form.buyerName}
                onChange={(e) => setForm({ ...form, buyerName: e.target.value })}
                placeholder="e.g. Sri Sai Marine Exports"
                className="erp-input mt-1"
              />
            </div>
            <div>
              <label className="font-bold text-slate-700">{t('buyers.company')}</label>
              <input
                value={form.companyName}
                onChange={(e) => setForm({ ...form, companyName: e.target.value })}
                placeholder="Registered company / trading name"
                className="erp-input mt-1"
              />
            </div>
            <div>
              <label className="font-bold text-slate-700">{t('buyers.contactPerson')}</label>
              <input
                value={form.contactPerson}
                onChange={(e) => setForm({ ...form, contactPerson: e.target.value })}
                placeholder="Procurement manager name"
                className="erp-input mt-1"
              />
            </div>
            <div>
              <label className="font-bold text-slate-700">{t('buyers.mobile')} *</label>
              <input
                required
                value={form.mobileNumber}
                onChange={(e) => setForm({ ...form, mobileNumber: e.target.value })}
                placeholder="10-digit Indian mobile"
                className="erp-input mt-1 font-mono"
              />
            </div>
            <div>
              <label className="font-bold text-slate-700">{t('buyers.altMobile')}</label>
              <input
                value={form.alternateMobileNumber}
                onChange={(e) => setForm({ ...form, alternateMobileNumber: e.target.value })}
                placeholder="Optional alternate mobile"
                className="erp-input mt-1 font-mono"
              />
            </div>
            <div>
              <label className="font-bold text-slate-700">{t('buyers.location')}</label>
              <input
                value={form.location}
                onChange={(e) => setForm({ ...form, location: e.target.value })}
                placeholder="e.g. Bhimavaram, West Godavari"
                className="erp-input mt-1"
              />
            </div>
            <div>
              <label className="font-bold text-slate-700">{t('buyers.gstin')}</label>
              <input
                value={form.gstin}
                onChange={(e) => setForm({ ...form, gstin: e.target.value.toUpperCase() })}
                placeholder="15-char GSTIN (optional)"
                maxLength={15}
                className="erp-input mt-1 font-mono uppercase"
              />
            </div>
            <div className="sm:col-span-2 lg:col-span-1">
              <label className="font-bold text-slate-700">{t('buyers.officeAddress')}</label>
              <input
                value={form.officeAddress}
                onChange={(e) => setForm({ ...form, officeAddress: e.target.value })}
                placeholder="Office street / city / PIN"
                className="erp-input mt-1"
              />
            </div>
            <div className="sm:col-span-2 lg:col-span-1">
              <label className="font-bold text-slate-700">{t('buyers.factoryAddress')}</label>
              <input
                value={form.factoryAddress}
                onChange={(e) => setForm({ ...form, factoryAddress: e.target.value })}
                placeholder="Processing plant / ice plant address"
                className="erp-input mt-1"
              />
            </div>
          </div>

          {/* Commission, Payment Terms & Bank Details (Authorized Finance Only) */}
          {canManageFinance ? (
            <div className="p-3.5 rounded-lg border border-blue-200 bg-blue-50/40 space-y-3 text-xs">
              <p className="font-bold uppercase text-blue-900 flex items-center gap-1.5">
                <CheckCircle2 size={14} /> Commission, Payment Terms &amp; Bank Details (Finance Authorized)
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                <div>
                  <label className="font-bold text-slate-700">{t('buyers.commission')}</label>
                  <input
                    type="number"
                    min={0}
                    max={100}
                    step="0.01"
                    value={form.defaultCommissionPercent}
                    onChange={(e) => setForm({ ...form, defaultCommissionPercent: e.target.value })}
                    placeholder="e.g. 2.5"
                    className="erp-input mt-1"
                  />
                </div>
                <div>
                  <label className="font-bold text-slate-700">{t('buyers.paymentDueDays')}</label>
                  <input
                    type="number"
                    min={0}
                    max={3650}
                    step={1}
                    value={form.paymentDueDays}
                    onChange={(e) => setForm({ ...form, paymentDueDays: e.target.value })}
                    className="erp-input mt-1"
                  />
                </div>
                <div>
                  <label className="font-bold text-slate-700">{t('buyers.accountHolder')}</label>
                  <input
                    value={form.accountHolderName}
                    onChange={(e) => setForm({ ...form, accountHolderName: e.target.value })}
                    placeholder="Beneficiary name"
                    className="erp-input mt-1"
                  />
                </div>
                <div>
                  <label className="font-bold text-slate-700">{t('buyers.bankName')}</label>
                  <input
                    value={form.bankName}
                    onChange={(e) => setForm({ ...form, bankName: e.target.value })}
                    placeholder="e.g. State Bank of India"
                    className="erp-input mt-1"
                  />
                </div>
                <div>
                  <label className="font-bold text-slate-700">{t('buyers.accountNumber')}</label>
                  <input
                    value={form.accountNumber}
                    onChange={(e) => setForm({ ...form, accountNumber: e.target.value })}
                    placeholder="9-18 digits"
                    className="erp-input mt-1 font-mono"
                  />
                </div>
                <div>
                  <label className="font-bold text-slate-700">{t('buyers.ifsc')}</label>
                  <input
                    value={form.ifscCode}
                    onChange={(e) => setForm({ ...form, ifscCode: e.target.value.toUpperCase() })}
                    placeholder="e.g. SBIN0001234"
                    maxLength={11}
                    className="erp-input mt-1 font-mono uppercase"
                  />
                </div>
              </div>
            </div>
          ) : (
            <div className="p-3 rounded-lg border border-amber-200 bg-amber-50/70 text-xs text-amber-900 flex items-center gap-2">
              <Lock size={14} className="shrink-0" />
              <span>{t('buyers.financeRestrictedDesc')}</span>
            </div>
          )}

          {formMode === 'create' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div>
                <label className="font-bold text-slate-700">Agreement Document Title (Optional)</label>
                <input
                  value={form.agreementTitle || ''}
                  onChange={(e) => setForm({ ...form, agreementTitle: e.target.value })}
                  placeholder="e.g. Annual Vannamei Procurement MOU"
                  className="erp-input mt-1"
                />
              </div>
              <div>
                <label className="font-bold text-slate-700">Agreement Reference # (Optional)</label>
                <input
                  value={form.agreementNumber || ''}
                  onChange={(e) => setForm({ ...form, agreementNumber: e.target.value })}
                  placeholder="e.g. AGR-2026-01"
                  className="erp-input mt-1 font-mono"
                />
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
            <div className={formMode === 'edit' ? '' : 'sm:col-span-2'}>
              <label className="font-bold text-slate-700">{t('buyers.notes')}</label>
              <textarea
                rows={2}
                value={form.notes}
                onChange={(e) => setForm({ ...form, notes: e.target.value })}
                placeholder="Operational notes, count grades handled, dispatch schedule..."
                className="erp-input mt-1"
              />
            </div>
            {formMode === 'edit' && (
              <div>
                <label className="font-bold text-slate-700">Edit Reason (Recorded in Audit History)</label>
                <textarea
                  rows={2}
                  value={editReason}
                  onChange={(e) => setEditReason(e.target.value)}
                  placeholder="e.g. Updated factory address / contact mobile"
                  className="erp-input mt-1"
                />
              </div>
            )}
          </div>

          <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
            <button
              type="button"
              onClick={() => setFormMode(null)}
              className="erp-btn-secondary"
            >
              {t('common.cancel')}
            </button>
            <button
              type="submit"
              disabled={saving || Boolean(dupWarning?.hasHardConflict)}
              className="erp-btn-primary"
            >
              {saving ? 'Saving...' : formMode === 'edit' ? 'Save Buyer Changes' : 'Register Buyer'}
            </button>
          </div>
        </form>
      </ErpModal>

      {/* Activate / Deactivate Confirmation Dialog */}
      <ErpConfirmDialog
        open={Boolean(statusTarget)}
        title={
          statusTarget?.isActive !== false
            ? `Deactivate Buyer ${statusTarget?.buyerCode || ''}?`
            : `Activate Buyer ${statusTarget?.buyerCode || ''}?`
        }
        description={
          statusTarget?.isActive !== false
            ? `Deactivating "${statusTarget?.buyerName}" preserves all historical records while marking the buyer inactive.`
            : `Reactivating "${statusTarget?.buyerName}" makes the buyer active again for procurement operations.`
        }
        confirmLabel={
          statusTarget?.isActive !== false ? t('buyers.deactivate') : t('buyers.activate')
        }
        tone={statusTarget?.isActive !== false ? 'danger' : 'royal'}
        loading={saving}
        onConfirm={handleConfirmStatusToggle}
        onCancel={() => {
          setStatusTarget(null);
          setStatusReason('');
        }}
      >
        <div className="text-xs">
          <label className="font-bold text-slate-700">Reason (Optional Audit Note)</label>
          <input
            value={statusReason}
            onChange={(e) => setStatusReason(e.target.value)}
            placeholder="e.g. Seasonal halt / contract renewed"
            className="erp-input mt-1"
          />
        </div>
      </ErpConfirmDialog>
    </div>
  );
};
