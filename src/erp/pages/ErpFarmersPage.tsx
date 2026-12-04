import React, { useCallback, useEffect, useState } from 'react';
import { Eye, Plus, RefreshCw, Search } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { shopErpApi } from '../services/shopErpApi';
import { hasErpPermission } from '../rbac/erpPermissions';
import { formatErpError, formatINRFromPair, generateIdempotencyKey } from '../utils/formatters';
import {
  ErpEmptyState,
  ErpErrorBanner,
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
  const canSeeCredit =
    hasErpPermission(user?.role, 'farmers:credit:manage', user?.backendRole) ||
    hasErpPermission(user?.role, 'finance:ledger:view', user?.backendRole);

  const [q, setQ] = useState('');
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
  const [saving, setSaving] = useState(false);
  const [key, setKey] = useState('');
  const [form, setForm] = useState({
    name: '',
    phoneNumber: '',
    alternatePhone: '',
    village: '',
    district: '',
    address: '',
    creditDueDays: '30',
    notes: '',
  });

  const loadFarmers = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await shopErpApi.listShopFarmers({
        q: q || undefined,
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
  }, [q, creditStatus, hasOutstanding, page]);

  useEffect(() => {
    loadFarmers();
  }, [loadFarmers]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving) return;
    setSaving(true);
    setError(null);
    try {
      const created = await shopErpApi.createShopFarmer(
        {
          ...form,
          creditDueDays: Number(form.creditDueDays || 30),
        },
        key
      );
      setModalOpen(false);
      setSuccess(`Shop Farmer "${created.name}" (${created.farmerCode || created._id}) registered.`);
      setForm({ name: '', phoneNumber: '', alternatePhone: '', village: '', district: '', address: '', creditDueDays: '30', notes: '' });
      await loadFarmers();
    } catch (err) {
      setError(formatErpError(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-5">
      <ErpPageHeader
        title="Shop Farmer Master Directory"
        subtitle="Isolated Kakatiya Aqua Needs customers, credit approval status, due terms & outstanding balances"
        breadcrumbs={[{ label: 'Shop ERP' }, { label: 'Farmers' }]}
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

      <div className="erp-card p-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2 flex-wrap">
          <div className="relative">
            <Search size={14} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              value={q}
              onChange={(e) => { setPage(1); setQ(e.target.value); }}
              placeholder="Search name, FRM code, phone, village..."
              className="erp-input pl-8 text-xs w-64"
            />
          </div>
          <select value={creditStatus} onChange={(e) => { setPage(1); setCreditStatus(e.target.value); }} className="erp-input text-xs w-40">
            <option value="">All Credit Statuses</option>
            <option value="approved">Approved</option>
            <option value="none">Cash Only (None)</option>
            <option value="pending">Pending Review</option>
            <option value="suspended">Suspended</option>
            <option value="blocked">Blocked</option>
          </select>
          <select value={hasOutstanding} onChange={(e) => { setPage(1); setHasOutstanding(e.target.value); }} className="erp-input text-xs w-44">
            <option value="">All Balances</option>
            <option value="true">Has Outstanding Dues</option>
          </select>
        </div>
        <button type="button" onClick={loadFarmers} className="erp-btn-secondary text-xs">
          <RefreshCw size={13} /> Refresh
        </button>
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
                <table className="w-full text-left erp-table">
                  <thead>
                    <tr>
                      <th>Farmer Code & Name</th>
                      <th>Phone</th>
                      <th>Village / District</th>
                      {canSeeCredit && (
                        <>
                          <th>Credit Status</th>
                          <th className="text-right">Approved Limit</th>
                          <th className="text-right">Outstanding</th>
                        </>
                      )}
                      <th>Due Days</th>
                      <th>Action</th>
                    </tr>
                  </thead>
                  <tbody>
                    {farmers.map((f) => (
                      <tr key={f._id}>
                        <td>
                          <p className="font-bold text-slate-900">{f.name}</p>
                          <p className="text-[11px] font-mono text-blue-800">{f.farmerCode || f._id}</p>
                        </td>
                        <td className="text-xs">
                          <p>{f.phoneNumber}</p>
                          {f.alternatePhone && <p className="text-[11px] text-slate-500">Alt: {f.alternatePhone}</p>}
                        </td>
                        <td className="text-xs">{[f.village, f.district].filter(Boolean).join(', ') || '—'}</td>
                        {canSeeCredit && (
                          <>
                            <td><ErpStatusBadge status={f.creditStatus || 'none'} /></td>
                            <td className="text-right text-xs">{formatINRFromPair(f.creditApproval?.approvedLimitPaise ?? f.creditLimitPaise, f.creditLimit)}</td>
                            <td className="text-right font-bold text-rose-700">{formatINRFromPair(f.totalCreditPaise, f.totalCredit)}</td>
                          </>
                        )}
                        <td className="text-xs">{f.creditDueDays ?? 30}d</td>
                        <td>
                          <button type="button" onClick={() => navigate(`/erp/farmers/${f._id}`)} className="text-xs font-bold text-blue-700 hover:underline inline-flex items-center gap-1 cursor-pointer">
                            <Eye size={13} /> Profile & Credit
                          </button>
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

      <ErpModal open={modalOpen} onClose={() => setModalOpen(false)} title="Register New Shop Farmer">
        <form onSubmit={handleCreate} className="space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="text-xs font-bold text-slate-700">Farmer Name *</label>
              <input required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} className="erp-input mt-1" />
            </div>
            <div>
              <label className="text-xs font-bold text-slate-700">Phone Number *</label>
              <input required value={form.phoneNumber} onChange={(e) => setForm({ ...form, phoneNumber: e.target.value })} className="erp-input mt-1" />
            </div>
            <div>
              <label className="text-xs font-bold text-slate-700">Alternate Phone</label>
              <input value={form.alternatePhone} onChange={(e) => setForm({ ...form, alternatePhone: e.target.value })} className="erp-input mt-1" />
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
    </div>
  );
};
