import React, { useCallback, useEffect, useState } from 'react';
import { Eye, Pencil, Plus, RefreshCw, Search, Sprout } from 'lucide-react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { shopErpApi } from '../services/shopErpApi';
import { hasErpPermission } from '../rbac/erpPermissions';
import { formatErpError, formatINRFromPair, generateIdempotencyKey } from '../utils/formatters';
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

export const ErpFarmersPage: React.FC = () => {
  const { user } = useAuth();
  const navigate = useNavigate();
  const canCreate = hasErpPermission(user?.role, 'farmers:create', user?.backendRole);
  const canEdit = hasErpPermission(user?.role, 'farmers:edit', user?.backendRole);
  const canSeeCredit =
    hasErpPermission(user?.role, 'farmers:credit:manage', user?.backendRole) ||
    hasErpPermission(user?.role, 'finance:ledger:view', user?.backendRole);

  const [q, setQ] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'true' | 'false'>('true');
  const [creditStatus, setCreditStatus] = useState('');
  const [hasOutstanding, setHasOutstanding] = useState('');
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(1);

  const [farmers, setFarmers] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const [modalOpen, setModalOpen] = useState(false);
  const [modalError, setModalError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [key, setKey] = useState('');
  const [form, setForm] = useState({
    name: '',
    phoneNumber: '',
    alternatePhone: '',
    whatsappNumber: '',
    whatsappOptIn: false,
    village: '',
    district: '',
    address: '',
    creditDueDays: '30',
    notes: '',
  });

  const [editOpen, setEditOpen] = useState(false);
  const [editTarget, setEditTarget] = useState<any>(null);
  const [editError, setEditError] = useState<string | null>(null);
  const [editForm, setEditForm] = useState({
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

  const loadFarmers = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await shopErpApi.listShopFarmers({
        q: q || undefined,
        isActive: statusFilter,
        creditStatus: creditStatus || undefined,
        hasOutstanding: hasOutstanding || undefined,
        paginate: true,
        page,
        limit: 25,
      });
      const items = Array.isArray(res) ? res : res?.items || [];
      setFarmers(items);
      setTotal(res?.total ?? items.length);
      setTotalPages(res?.totalPages ?? 1);
    } catch (err) {
      setError(formatErpError(err));
    } finally {
      setLoading(false);
    }
  }, [q, statusFilter, creditStatus, hasOutstanding, page]);

  useEffect(() => {
    loadFarmers();
  }, [loadFarmers]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving) return;
    setSaving(true);
    setModalError(null);
    setError(null);
    try {
      const created = await shopErpApi.createShopFarmer(
        {
          ...form,
          whatsappLifecycleOptIn: form.whatsappOptIn,
          whatsappNumber: form.whatsappNumber.trim() || undefined,
          alternatePhone: form.alternatePhone.trim() || undefined,
          creditDueDays: Number(form.creditDueDays || 30),
        },
        key
      );
      setModalOpen(false);
      setSuccess(`Shop Farmer "${created.name}" (${created.farmerCode || created._id}) registered.`);
      setForm({
        name: '',
        phoneNumber: '',
        alternatePhone: '',
        whatsappNumber: '',
        whatsappOptIn: false,
        village: '',
        district: '',
        address: '',
        creditDueDays: '30',
        notes: '',
      });
      await loadFarmers();
    } catch (err) {
      setModalError(formatErpError(err));
    } finally {
      setSaving(false);
    }
  };

  const openEditModal = (f: any) => {
    setEditTarget(f);
    setEditError(null);
    setEditForm({
      name: f.name || '',
      phoneNumber: f.phoneNumber || '',
      alternatePhone: f.alternatePhone || '',
      whatsappNumber: f.whatsappNumber || f.phoneNumber || '',
      whatsappOptIn: Boolean(f.whatsappOptIn),
      whatsappLifecycleOptIn: f.whatsappLifecycleOptIn === true,
      village: f.village || '',
      district: f.district || '',
      address: f.address || '',
      notes: f.notes || '',
      reason: '',
    });
    setEditOpen(true);
  };

  const handleEditSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editTarget || saving) return;
    setSaving(true);
    setEditError(null);
    setError(null);
    try {
      const updated = await shopErpApi.updateShopFarmer(editTarget._id, {
        name: editForm.name.trim(),
        phoneNumber: editForm.phoneNumber.trim(),
        alternatePhone: editForm.alternatePhone.trim(),
        whatsappNumber: editForm.whatsappNumber.trim(),
        whatsappOptIn: Boolean(editForm.whatsappOptIn),
        whatsappLifecycleOptIn: editForm.whatsappLifecycleOptIn,
        village: editForm.village.trim(),
        district: editForm.district.trim(),
        address: editForm.address.trim(),
        notes: editForm.notes.trim(),
        reason: editForm.reason.trim() || 'Farmer contact/profile details corrected via Admin List',
      });
      setEditOpen(false);
      setSuccess(`Updated customer "${updated.name}" (${updated.farmerCode || updated._id}). Past invoices retain their issued snapshot.`);
      await loadFarmers();
    } catch (err) {
      setEditError(formatErpError(err));
    } finally {
      setSaving(false);
    }
  };

  const activeCultureTotal = farmers.reduce((s, f) => s + Number(f.activeCultureCount || 0), 0);
  const completedCultureTotal = farmers.reduce((s, f) => s + Number(f.completedCultureCount || 0), 0);
  const totalPageOutstandingPaise = farmers.reduce((s, f) => s + Number(f.totalCreditPaise || 0), 0);

  return (
    <div className="space-y-5">
      <ErpPageHeader
        title="Farmer Master Directory"
        subtitle="Farmer-centric profiles, active & completed culture cycle counts, outstanding credit and customer governance"
        badge="FRM-*"
        breadcrumbs={[{ label: 'KAKATIYA AQUA NEEDS' }, { label: 'Farmer Master' }]}
        actions={
          canCreate && (
            <button
              type="button"
              onClick={() => {
                setKey(generateIdempotencyKey('frm'));
                setModalOpen(true);
              }}
              className="erp-btn-primary text-xs"
            >
              <Plus size={15} /> Register Shop Farmer
            </button>
          )
        }
      />

      {error && <ErpErrorBanner message={error} onRetry={loadFarmers} onDismiss={() => setError(null)} />}
      {success && <ErpSuccessBanner message={success} onDismiss={() => setSuccess(null)} />}

      <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
        <ErpKpiCard label="Farmers Listed" value={total} sublabel={`Page ${page} of ${totalPages}`} tone="royal" />
        <ErpKpiCard label="Active Cultures (Page)" value={activeCultureTotal} sublabel="Live linked crop cycles" icon={<Sprout size={18} />} tone="emerald" />
        <ErpKpiCard label="Completed Cultures (Page)" value={completedCultureTotal} sublabel="Historical closed cycles" tone="slate" />
        {canSeeCredit && (
          <ErpKpiCard label="Outstanding Credit (Page)" value={formatINRFromPair(totalPageOutstandingPaise)} sublabel="Across listed farmers" tone="amber" />
        )}
      </div>

      <div className="erp-card p-3 flex flex-wrap items-center justify-between gap-3">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5 flex-1">
          <div className="relative">
            <Search size={14} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              value={q}
              onChange={(e) => { setPage(1); setQ(e.target.value); }}
              placeholder="Search name, FRM code, mobile, location..."
              data-testid="farmer-search-input"
              className="erp-input pl-8 text-xs"
            />
          </div>
          <select
            value={statusFilter}
            onChange={(e) => { setPage(1); setStatusFilter(e.target.value as any); }}
            aria-label="Filter by farmer active status"
            className="erp-input text-xs"
          >
            <option value="true">Active Farmers</option>
            <option value="false">Inactive Farmers</option>
            <option value="all">All Farmers</option>
          </select>
          <select
            value={creditStatus}
            onChange={(e) => { setPage(1); setCreditStatus(e.target.value); }}
            aria-label="Filter by credit status"
            className="erp-input text-xs"
          >
            <option value="">All Credit Statuses</option>
            <option value="approved">Approved</option>
            <option value="none">Cash Only (None)</option>
            <option value="pending">Pending Review</option>
            <option value="suspended">Suspended</option>
            <option value="blocked">Blocked</option>
          </select>
          <select
            value={hasOutstanding}
            onChange={(e) => { setPage(1); setHasOutstanding(e.target.value); }}
            aria-label="Filter by outstanding balance"
            className="erp-input text-xs"
          >
            <option value="">All Balances</option>
            <option value="true">Has Outstanding Dues</option>
          </select>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          {(q || statusFilter !== 'true' || creditStatus || hasOutstanding) && (
            <button
              type="button"
              onClick={() => {
                setQ('');
                setStatusFilter('true');
                setCreditStatus('');
                setHasOutstanding('');
                setPage(1);
              }}
              className="erp-btn-secondary text-xs py-1.5"
            >
              Reset
            </button>
          )}
          <button type="button" onClick={loadFarmers} className="erp-btn-secondary text-xs">
            <RefreshCw size={13} /> Refresh
          </button>
        </div>
      </div>

      {loading ? (
        <ErpLoadingState />
      ) : (
        <div className="erp-card overflow-hidden">
          {farmers.length === 0 ? (
            <ErpEmptyState title="No Shop Farmers Found" description="Register farmers or clear active search filters." />
          ) : (
            <>
              <div className="overflow-x-auto">
                <table className="w-full text-left erp-table [&>thead>tr>th]:px-2.5 [&>tbody>tr>td]:px-2.5">
                  <thead>
                    <tr>
                      <th>Farmer Code &amp; Name</th>
                      <th>Mobile Number</th>
                      <th>Location</th>
                      <th className="text-center">Active Cultures</th>
                      <th className="text-center">Completed Cultures</th>
                      {canSeeCredit && (
                        <>
                          <th className="text-right">Outstanding Credit</th>
                          <th className="text-right">Approved Limit</th>
                        </>
                      )}
                      <th>Farmer Status</th>
                      <th>Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {farmers.map((f) => (
                      <tr key={f._id}>
                        <td>
                          <Link
                            to={`/erp/farmers/${f._id}`}
                            className="font-bold text-blue-950 hover:text-blue-700 hover:underline block"
                          >
                            {f.name}
                          </Link>
                          <p className="text-[11px] font-mono text-blue-700">{f.farmerCode || f._id}</p>
                        </td>
                        <td className="text-xs">
                          <p className="font-mono">{f.phoneNumber}</p>
                          {f.alternatePhone && <p className="text-[11px] text-slate-500">Alt: {f.alternatePhone}</p>}
                          {f.whatsappNumber && f.whatsappNumber !== f.phoneNumber && (
                            <p className="text-[11px] text-emerald-700">WA: {f.whatsappNumber}</p>
                          )}
                        </td>
                        <td className="text-xs">{[f.village, f.district].filter(Boolean).join(', ') || '—'}</td>
                        <td className="text-center">
                          <Link
                            to={`/erp/cultures?farmerId=${f._id}`}
                            className="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-bold bg-emerald-100 text-emerald-800 hover:bg-emerald-200"
                          >
                            {f.activeCultureCount ?? 0}
                          </Link>
                        </td>
                        <td className="text-center">
                          <span className="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-semibold bg-slate-100 text-slate-700">
                            {f.completedCultureCount ?? 0}
                          </span>
                        </td>
                        {canSeeCredit && (
                          <>
                            <td className="text-right font-bold text-rose-700">{formatINRFromPair(f.totalCreditPaise, f.totalCredit)}</td>
                            <td className="text-right text-xs text-slate-700">
                              {formatINRFromPair(f.creditApproval?.approvedLimitPaise ?? f.creditLimitPaise, f.creditLimit)}
                            </td>
                          </>
                        )}
                        <td className="text-xs">
                          <div className="flex flex-col gap-1 items-start">
                            <ErpStatusBadge
                              status={f.isActive === false ? 'inactive' : 'active'}
                              label={f.isActive === false ? 'Inactive' : 'Active'}
                            />
                            {canSeeCredit && <ErpStatusBadge status={f.creditStatus || 'none'} />}
                          </div>
                        </td>
                        <td>
                          <div className="flex items-center gap-2.5 flex-wrap">
                            <button
                              type="button"
                              onClick={() => navigate(`/erp/farmers/${f._id}`)}
                              className="erp-btn-secondary py-1 px-2 text-xs text-blue-800"
                            >
                              <Eye size={13} /> Details
                            </button>
                            {canEdit && (
                              <button type="button" onClick={() => openEditModal(f)} className="text-xs font-semibold text-slate-700 hover:text-blue-700 hover:underline inline-flex items-center gap-1 cursor-pointer">
                                <Pencil size={12} /> Edit
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <ErpPaginationBar page={page} totalPages={totalPages} total={total} limit={25} onPageChange={setPage} />
            </>
          )}
        </div>
      )}

      <ErpModal open={modalOpen} onClose={() => { setModalOpen(false); setModalError(null); }} title="Register New Shop Farmer">
        <form onSubmit={handleCreate} className="space-y-3">
          {modalError && <ErpErrorBanner message={modalError} onDismiss={() => setModalError(null)} />}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="text-xs font-bold text-slate-700">Farmer Name *</label>
              <input required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} className="erp-input mt-1" />
            </div>
            <div>
              <label className="text-xs font-bold text-slate-700">Primary Mobile Number *</label>
              <input required value={form.phoneNumber} onChange={(e) => setForm({ ...form, phoneNumber: e.target.value, whatsappOptIn: false })} className="erp-input mt-1" />
            </div>
            <div>
              <label className="text-xs font-bold text-slate-700">Alternate Mobile Number</label>
              <input value={form.alternatePhone} onChange={(e) => setForm({ ...form, alternatePhone: e.target.value })} className="erp-input mt-1" />
            </div>
            <div>
              <label className="text-xs font-bold text-slate-700">WhatsApp Mobile Number</label>
              <input value={form.whatsappNumber} onChange={(e) => setForm({ ...form, whatsappNumber: e.target.value, whatsappOptIn: false })} placeholder="Defaults to Primary Mobile" className="erp-input mt-1" />
            </div>
            <div>
              <label className="text-xs font-bold text-slate-700">Credit Due Days</label>
              <input type="number" min="0" value={form.creditDueDays} onChange={(e) => setForm({ ...form, creditDueDays: e.target.value })} className="erp-input mt-1" />
            </div>
            <div>
              <label className="text-xs font-bold text-slate-700">Village</label>
              <input value={form.village} onChange={(e) => setForm({ ...form, village: e.target.value })} className="erp-input mt-1" />
            </div>
            <div>
              <label className="text-xs font-bold text-slate-700">District</label>
              <input value={form.district} onChange={(e) => setForm({ ...form, district: e.target.value })} className="erp-input mt-1" />
            </div>
            <div className="flex items-end pb-2">
              <label className="flex items-center gap-2 text-xs font-bold text-slate-800 cursor-pointer">
                <input type="checkbox" checked={form.whatsappOptIn} onChange={(e) => setForm({ ...form, whatsappOptIn: e.target.checked })} />
                Customer agrees to WhatsApp account, culture agreement, invoice &amp; service updates
              </label>
            </div>
          </div>
          <div>
            <label className="text-xs font-bold text-slate-700">Address / Landmark</label>
            <input value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} className="erp-input mt-1" />
          </div>
          <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
            <button type="button" onClick={() => setModalOpen(false)} className="erp-btn-secondary">Cancel</button>
            <button type="submit" disabled={saving} className="erp-btn-primary">Register Farmer</button>
          </div>
        </form>
      </ErpModal>

      <ErpModal
        open={editOpen}
        onClose={() => { setEditOpen(false); setEditError(null); }}
        title={`Edit Farmer / Customer — ${editTarget?.farmerCode || editTarget?.name || ''}`}
        subtitle="Preserves existing farmer ID, code, purchase history, invoices, cycles & balances."
      >
        <form onSubmit={handleEditSave} className="space-y-3">
          {editError && <ErpErrorBanner message={editError} onDismiss={() => setEditError(null)} />}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
            <div>
              <label className="font-bold text-slate-700">Farmer / Customer Name *</label>
              <input required value={editForm.name} onChange={(e) => setEditForm({ ...editForm, name: e.target.value })} className="erp-input mt-1" />
            </div>
            <div>
              <label className="font-bold text-slate-700">Primary Mobile Number *</label>
              <input required value={editForm.phoneNumber} onChange={(e) => setEditForm({ ...editForm, phoneNumber: e.target.value, whatsappLifecycleOptIn: false })} className="erp-input mt-1 font-mono" />
            </div>
            <div>
              <label className="font-bold text-slate-700">Alternate Mobile Number</label>
              <input value={editForm.alternatePhone} onChange={(e) => setEditForm({ ...editForm, alternatePhone: e.target.value })} className="erp-input mt-1 font-mono" />
            </div>
            <div>
              <label className="font-bold text-slate-700">WhatsApp Mobile Number</label>
              <input value={editForm.whatsappNumber} onChange={(e) => setEditForm({ ...editForm, whatsappNumber: e.target.value, whatsappLifecycleOptIn: false })} className="erp-input mt-1 font-mono" />
            </div>
            <div>
              <label className="font-bold text-slate-700">Village</label>
              <input value={editForm.village} onChange={(e) => setEditForm({ ...editForm, village: e.target.value })} className="erp-input mt-1" />
            </div>
            <div>
              <label className="font-bold text-slate-700">District</label>
              <input value={editForm.district} onChange={(e) => setEditForm({ ...editForm, district: e.target.value })} className="erp-input mt-1" />
            </div>
            <div className="sm:col-span-2">
              <label className="font-bold text-slate-700">Address / Landmark</label>
              <input value={editForm.address} onChange={(e) => setEditForm({ ...editForm, address: e.target.value })} className="erp-input mt-1" />
            </div>
            <div className="sm:col-span-2">
              <label className="flex items-center gap-2 font-bold text-slate-800 cursor-pointer">
                <input type="checkbox" checked={editForm.whatsappOptIn} onChange={(e) => setEditForm({ ...editForm, whatsappOptIn: e.target.checked })} />
                WhatsApp Invoices &amp; Reminders Consent Enabled
              </label>
              <label className="flex items-center gap-2 font-bold text-slate-800 cursor-pointer mt-2">
                <input type="checkbox" checked={editForm.whatsappLifecycleOptIn} onChange={e => setEditForm({ ...editForm, whatsappLifecycleOptIn: e.target.checked })} />
                Customer agrees to WhatsApp account and signed culture agreement updates
              </label>
            </div>
            <div className="sm:col-span-2">
              <label className="font-bold text-slate-700">Notes</label>
              <textarea rows={2} value={editForm.notes} onChange={(e) => setEditForm({ ...editForm, notes: e.target.value })} className="erp-input mt-1" />
            </div>
            <div className="sm:col-span-2">
              <label className="font-bold text-slate-700">Edit Reason (Audit History)</label>
              <input value={editForm.reason} onChange={(e) => setEditForm({ ...editForm, reason: e.target.value })} placeholder="e.g., Customer updated primary mobile number" className="erp-input mt-1" />
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
            <button type="button" onClick={() => setEditOpen(false)} className="erp-btn-secondary">Cancel</button>
            <button type="submit" disabled={saving} className="erp-btn-primary">Save Farmer Changes</button>
          </div>
        </form>
      </ErpModal>
    </div>
  );
};
