import React, { useCallback, useEffect, useState } from 'react';
import { Calendar, CheckCircle2, Eye, Plus, RefreshCw, Sprout } from 'lucide-react';
import { Link } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { shopErpApi } from '../services/shopErpApi';
import { hasErpPermission, isFinancialRole } from '../rbac/erpPermissions';
import { formatDateDMY, formatErpError, formatINRFromPair, generateIdempotencyKey } from '../utils/formatters';
import {
  ErpConfirmDialog,
  ErpEmptyState,
  ErpErrorBanner,
  ErpLoadingState,
  ErpModal,
  ErpPageHeader,
  ErpPaginationBar,
  ErpStatusBadge,
  ErpSuccessBanner,
} from '../components/ErpUi';

export const ErpCulturesPage: React.FC = () => {
  const { user } = useAuth();
  const canManage = hasErpPermission(user?.role, 'cultures:manage', user?.backendRole);
  const canComplete = user?.role ? ['owner', 'super_admin', 'shop_admin', 'finance_admin', 'operations_admin', 'sales_admin'].includes(user.role) || isFinancialRole(user?.role, user?.backendRole) : false;

  const [farmerFilter, setFarmerFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(1);

  const [cultures, setCultures] = useState<any[]>([]);
  const [farmers, setFarmers] = useState<any[]>([]);
  const [summary, setSummary] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const [createOpen, setCreateOpen] = useState(false);
  const [cKey, setCKey] = useState('');
  const [cForm, setCForm] = useState({
    farmerId: '',
    cropType: 'Vannamei',
    pondId: '',
    pondLabel: '',
    areaAcres: '',
    startDate: '',
    expectedHarvestDate: '',
    notes: '',
  });

  const [completeTarget, setCompleteTarget] = useState<any>(null);
  const [cancelTarget, setCancelTarget] = useState<any>(null);
  const [cancelReason, setCancelReason] = useState('');
  const [editTarget, setEditTarget] = useState<any>(null);
  const [editForm, setEditForm] = useState({
    startDate: '',
    expectedHarvestDate: '',
    pondLabel: '',
    areaAcres: '',
    notes: '',
  });

  const loadAll = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [cRes, fRes] = await Promise.all([
        shopErpApi.listCultures({
          farmerId: farmerFilter || undefined,
          status: statusFilter || undefined,
          paginate: true,
          page,
          limit: 25,
        }),
        shopErpApi.listShopFarmers({ isActive: 'true', limit: 500 }),
      ]);
      const items = Array.isArray(cRes) ? cRes : cRes?.items || [];
      setCultures(items);
      setTotal(cRes?.total ?? items.length);
      setTotalPages(cRes?.totalPages ?? 1);
      setFarmers(Array.isArray(fRes) ? fRes : fRes?.items || []);
    } catch (err) {
      setError(formatErpError(err));
    } finally {
      setLoading(false);
    }
  }, [farmerFilter, statusFilter, page]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const inspectSummary = async (id: string) => {
    try {
      const s = await shopErpApi.getCultureSummary(id);
      setSummary(s);
    } catch (err) {
      setError(formatErpError(err));
    }
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving) return;
    setSaving(true);
    setError(null);
    try {
      const created = await shopErpApi.createCulture(
        {
          farmerId: cForm.farmerId,
          cropType: cForm.cropType,
          pondId: cForm.pondId.trim() || undefined,
          pondLabel: cForm.pondLabel.trim() || undefined,
          areaAcres: cForm.areaAcres ? Number(cForm.areaAcres) : undefined,
          startDate: cForm.startDate || undefined,
          expectedHarvestDate: cForm.expectedHarvestDate || undefined,
          notes: cForm.notes || undefined,
          allowMultiple: true,
        },
        cKey
      );
      setCreateOpen(false);
      setSuccess(`Culture cycle ${created.cultureId} started cleanly (pond selection optional).`);
      setCForm({ farmerId: '', cropType: 'Vannamei', pondId: '', pondLabel: '', areaAcres: '', startDate: '', expectedHarvestDate: '', notes: '' });
      await loadAll();
    } catch (err) {
      setError(formatErpError(err));
    } finally {
      setSaving(false);
    }
  };

  const handleComplete = async () => {
    if (!completeTarget || saving) return;
    setSaving(true);
    try {
      await shopErpApi.completeCulture(completeTarget._id, {});
      setSuccess(`Culture cycle ${completeTarget.cultureId} marked completed. Unpaid credit balances remain intact.`);
      setCompleteTarget(null);
      await loadAll();
      if (summary?.culture?._id === completeTarget._id) await inspectSummary(completeTarget._id);
    } catch (err) {
      setError(formatErpError(err));
    } finally {
      setSaving(false);
    }
  };

  const handleCancel = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!cancelTarget || !cancelReason.trim() || saving) return;
    setSaving(true);
    try {
      await shopErpApi.cancelCulture(cancelTarget._id, cancelReason.trim());
      setSuccess(`Culture cycle ${cancelTarget.cultureId} cancelled.`);
      setCancelTarget(null);
      setCancelReason('');
      await loadAll();
    } catch (err) {
      setError(formatErpError(err));
    } finally {
      setSaving(false);
    }
  };

  const handleEditCulture = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editTarget || saving) return;
    setSaving(true);
    setError(null);
    try {
      await shopErpApi.updateCulture(editTarget._id, {
        startDate: editForm.startDate || undefined,
        expectedHarvestDate: editForm.expectedHarvestDate || null,
        pondLabel: editForm.pondLabel.trim() || undefined,
        areaAcres: editForm.areaAcres ? Number(editForm.areaAcres) : undefined,
        notes: editForm.notes.trim() || undefined,
      });
      setSuccess(`Culture cycle ${editTarget.cultureId} dates updated.`);
      setEditTarget(null);
      await loadAll();
    } catch (err) {
      setError(formatErpError(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-5">
      <ErpPageHeader
        title="Farmer Culture / Crop Cycle Management"
        subtitle="Support multiple active cycles per farmer; pond selection optional; cycle closure never clears unpaid farmer credit"
        breadcrumbs={[{ label: 'Shop ERP' }, { label: 'Culture Cycles' }]}
        actions={
          canManage && (
            <button
              type="button"
              onClick={() => {
                setCKey(generateIdempotencyKey('cult'));
                setCForm((p) => ({ ...p, farmerId: farmers[0]?._id || '' }));
                setCreateOpen(true);
              }}
              className="erp-btn-primary text-xs"
            >
              <Plus size={15} /> Start Culture Cycle
            </button>
          )
        }
      />

      {error && <ErpErrorBanner message={error} onRetry={loadAll} onDismiss={() => setError(null)} />}
      {success && <ErpSuccessBanner message={success} onDismiss={() => setSuccess(null)} />}

      <div className="erp-card p-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2 flex-wrap">
          <select value={farmerFilter} onChange={(e) => { setPage(1); setFarmerFilter(e.target.value); }} className="erp-input text-xs w-56">
            <option value="">All Shop Farmers</option>
            {farmers.map((f) => <option key={f._id} value={f._id}>{f.name} ({f.farmerCode || f.phoneNumber})</option>)}
          </select>
          <select value={statusFilter} onChange={(e) => { setPage(1); setStatusFilter(e.target.value); }} className="erp-input text-xs w-40">
            <option value="">All Statuses</option>
            <option value="active">Active</option>
            <option value="completed">Completed</option>
            <option value="closed">Closed</option>
            <option value="cancelled">Cancelled</option>
          </select>
        </div>
        <button type="button" onClick={loadAll} className="erp-btn-secondary text-xs">
          <RefreshCw size={13} /> Refresh
        </button>
      </div>

      {loading ? (
        <ErpLoadingState />
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <div className="erp-card overflow-hidden lg:col-span-7">
            {cultures.length === 0 ? (
              <ErpEmptyState title="No Culture Cycles" description="Start a culture cycle for any registered Shop Farmer." />
            ) : (
              <>
                <div className="overflow-x-auto">
                  <table className="w-full text-left erp-table">
                    <thead>
                      <tr>
                        <th>Cycle ID & Farmer</th>
                        <th>Crop / Optional Pond</th>
                        <th>Start / Exp Harvest</th>
                        <th className="text-right">Purchased</th>
                        <th>Status</th>
                        <th>Actions</th>
                      </tr>
                    </thead>
                    <tbody>
                      {cultures.map((c) => (
                        <tr key={c._id} className={summary?.culture?._id === c._id ? 'bg-blue-50/70' : ''}>
                          <td>
                            <p className="font-mono font-bold text-blue-950">{c.cultureId}</p>
                            <p className="text-[11px] text-slate-600">{c.farmerId?.name || 'Farmer'}</p>
                          </td>
                          <td className="text-xs">
                            <p className="font-semibold">{c.cropType}</p>
                            <p className="text-[11px] text-slate-500">{c.pondLabel || c.pondId || 'Optional / Unspecified'}</p>
                          </td>
                          <td className="text-xs">
                            <p>{formatDateDMY(c.startDate)}</p>
                            {c.expectedHarvestDate && <p className="text-[11px] text-slate-500">Exp: {formatDateDMY(c.expectedHarvestDate)}</p>}
                          </td>
                          <td className="text-right font-bold">{formatINRFromPair(c.totalPurchasedPaise, c.totalPurchased)}</td>
                          <td><ErpStatusBadge status={c.status} /></td>
                          <td className="text-xs space-x-2 whitespace-nowrap">
                            <button type="button" onClick={() => inspectSummary(c._id)} className="text-blue-700 font-bold hover:underline inline-flex items-center gap-0.5 cursor-pointer">
                              <Eye size={13} /> Summary
                            </button>
                            {canManage && (
                              <button
                                type="button"
                                onClick={() => {
                                  setEditTarget(c);
                                  setEditForm({
                                    startDate: c.startDate ? String(c.startDate).slice(0, 10) : '',
                                    expectedHarvestDate: c.expectedHarvestDate ? String(c.expectedHarvestDate).slice(0, 10) : '',
                                    pondLabel: c.pondLabel || '',
                                    areaAcres: c.areaAcres ? String(c.areaAcres) : '',
                                    notes: c.notes || '',
                                  });
                                }}
                                className="text-slate-700 font-bold hover:underline inline-flex items-center gap-0.5 cursor-pointer"
                              >
                                <Calendar size={12} /> Edit Dates
                              </button>
                            )}
                            {c.farmerId && (
                              <Link
                                to={`/erp/farmers/${c.farmerId?._id || c.farmerId}`}
                                className="text-blue-900 font-semibold hover:underline"
                              >
                                History
                              </Link>
                            )}
                            {canComplete && c.status === 'active' && (
                              <>
                                <button type="button" onClick={() => setCompleteTarget(c)} className="text-emerald-700 font-bold hover:underline cursor-pointer">
                                  Complete
                                </button>
                                <button type="button" onClick={() => setCancelTarget(c)} className="text-rose-700 font-bold hover:underline cursor-pointer">
                                  Cancel
                                </button>
                              </>
                            )}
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

          <div className="erp-card p-5 lg:col-span-5 space-y-4">
            {!summary ? (
              <div className="text-center py-12 text-xs text-slate-500">
                <Sprout size={28} className="mx-auto mb-2 text-slate-300" />
                Select a culture cycle to inspect purchases, repayments, returns, harvest settlements & cycle credit balance.
              </div>
            ) : (
              <>
                <div className="border-b border-slate-200 pb-3 flex justify-between items-start">
                  <div>
                    <h3 className="text-base font-bold text-slate-900 font-mono">{summary.culture?.cultureId}</h3>
                    <p className="text-xs text-slate-500">{summary.culture?.farmerId?.name} · {summary.culture?.cropType}</p>
                  </div>
                  <ErpStatusBadge status={summary.culture?.status} />
                </div>
                <div className="grid grid-cols-2 gap-2 text-xs">
                  <div className="p-2.5 rounded bg-slate-50 border border-slate-200">
                    <p className="text-[10px] font-bold text-slate-500">Total Purchased ({summary.billCount} bills)</p>
                    <p className="font-bold">{formatINRFromPair(summary.totalPurchasedPaise)}</p>
                  </div>
                  <div className="p-2.5 rounded bg-emerald-50 border border-emerald-200">
                    <p className="text-[10px] font-bold text-emerald-700">Repaid + Returns</p>
                    <p className="font-bold text-emerald-900">{formatINRFromPair((summary.totalRepaidPaise || 0) + (summary.totalReturnsCreditPaise || 0))}</p>
                  </div>
                  <div className="p-2.5 rounded bg-blue-50 border border-blue-200">
                    <p className="text-[10px] font-bold text-blue-700">Harvest Credit Deducted</p>
                    <p className="font-bold text-blue-900">{formatINRFromPair(summary.totalHarvestCreditDeductedPaise)}</p>
                  </div>
                  <div className="p-2.5 rounded bg-rose-50 border border-rose-200">
                    <p className="text-[10px] font-bold text-rose-700">Cycle Credit Outstanding</p>
                    <p className="font-extrabold text-rose-900">{formatINRFromPair(summary.outstandingCultureCreditPaise)}</p>
                  </div>
                </div>
                <div>
                  <h4 className="text-xs font-bold uppercase text-slate-500 mb-1.5">Cycle Invoices ({summary.invoices?.length || 0})</h4>
                  <div className="space-y-1 max-h-52 overflow-y-auto text-xs">
                    {(summary.invoices || []).map((inv: any) => (
                      <div key={inv._id} className="p-2 rounded border border-slate-200 flex justify-between">
                        <span className="font-mono font-semibold">{inv.invoiceNumber} ({formatDateDMY(inv.createdAt)})</span>
                        <span className="font-bold">{formatINRFromPair(inv.totalAmountPaise, inv.totalAmount)}</span>
                      </div>
                    ))}
                  </div>
                </div>
              </>
            )}
          </div>
        </div>
      )}

      {/* Start Culture Modal */}
      <ErpModal open={createOpen} onClose={() => setCreateOpen(false)} title="Start Farmer Culture Cycle" subtitle="Multiple active cycles allowed per farmer; pond tracking is optional.">
        <form onSubmit={handleCreate} className="space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="text-xs font-bold text-slate-700">Shop Farmer *</label>
              <select required value={cForm.farmerId} onChange={(e) => setCForm({ ...cForm, farmerId: e.target.value })} className="erp-input mt-1">
                <option value="">-- Select Farmer --</option>
                {farmers.map((f) => <option key={f._id} value={f._id}>{f.name} ({f.farmerCode || f.phoneNumber})</option>)}
              </select>
            </div>
            <div>
              <label className="text-xs font-bold text-slate-700">Species / Crop Type</label>
              <input value={cForm.cropType} onChange={(e) => setCForm({ ...cForm, cropType: e.target.value })} className="erp-input mt-1" />
            </div>
            <div>
              <label className="text-xs font-bold text-slate-700">Pond Label (Optional)</label>
              <input value={cForm.pondLabel} onChange={(e) => setCForm({ ...cForm, pondLabel: e.target.value })} placeholder="Leave blank if tracking farmer-wide" className="erp-input mt-1" />
            </div>
            <div>
              <label className="text-xs font-bold text-slate-700">Area (Acres, Optional)</label>
              <input type="number" step="0.1" min="0" value={cForm.areaAcres} onChange={(e) => setCForm({ ...cForm, areaAcres: e.target.value })} className="erp-input mt-1" />
            </div>
            <div>
              <label className="text-xs font-bold text-slate-700">Start Date</label>
              <input type="date" value={cForm.startDate} onChange={(e) => setCForm({ ...cForm, startDate: e.target.value })} className="erp-input mt-1" />
            </div>
            <div>
              <label className="text-xs font-bold text-slate-700">Expected Harvest Date</label>
              <input type="date" value={cForm.expectedHarvestDate} onChange={(e) => setCForm({ ...cForm, expectedHarvestDate: e.target.value })} className="erp-input mt-1" />
            </div>
          </div>
          <div>
            <label className="text-xs font-bold text-slate-700">Notes</label>
            <input value={cForm.notes} onChange={(e) => setCForm({ ...cForm, notes: e.target.value })} className="erp-input mt-1" />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setCreateOpen(false)} className="erp-btn-secondary">Cancel</button>
            <button type="submit" disabled={saving} className="erp-btn-primary">Start Cycle</button>
          </div>
        </form>
      </ErpModal>

      <ErpConfirmDialog
        open={Boolean(completeTarget)}
        title={`Complete Culture ${completeTarget?.cultureId || ''}`}
        description="Completing this culture blocks new sales against it while preserving any unpaid farmer debt cleanly."
        confirmLabel="Mark Completed"
        loading={saving}
        onConfirm={handleComplete}
        onCancel={() => setCompleteTarget(null)}
      />

      <ErpModal open={Boolean(cancelTarget)} onClose={() => setCancelTarget(null)} title={`Cancel Culture ${cancelTarget?.cultureId || ''}`} size="md">
        <form onSubmit={handleCancel} className="space-y-3">
          <div>
            <label className="text-xs font-bold text-slate-700">Mandatory Cancellation Reason *</label>
            <input required value={cancelReason} onChange={(e) => setCancelReason(e.target.value)} className="erp-input mt-1" />
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setCancelTarget(null)} className="erp-btn-secondary">Close</button>
            <button type="submit" disabled={saving || !cancelReason.trim()} className="inline-flex items-center px-4 py-2 rounded-lg text-sm font-semibold bg-rose-700 text-white hover:bg-rose-800 cursor-pointer">
              Confirm Cancel
            </button>
          </div>
        </form>
      </ErpModal>
      {/* Edit Culture Dates Modal */}
      <ErpModal open={Boolean(editTarget)} onClose={() => setEditTarget(null)} title={`Edit Culture Dates — ${editTarget?.cultureId || ''}`} size="md">
        <form onSubmit={handleEditCulture} className="space-y-3">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-xs font-bold text-slate-700">Start Date</label>
              <input type="date" value={editForm.startDate} onChange={(e) => setEditForm({ ...editForm, startDate: e.target.value })} className="erp-input mt-1" />
            </div>
            <div>
              <label className="text-xs font-bold text-slate-700">Expected Harvest / End Date</label>
              <input type="date" value={editForm.expectedHarvestDate} onChange={(e) => setEditForm({ ...editForm, expectedHarvestDate: e.target.value })} className="erp-input mt-1" />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-xs font-bold text-slate-700">Pond Label (Optional)</label>
              <input value={editForm.pondLabel} onChange={(e) => setEditForm({ ...editForm, pondLabel: e.target.value })} placeholder="Leave blank if farmer-wide" className="erp-input mt-1" />
            </div>
            <div>
              <label className="text-xs font-bold text-slate-700">Area (Acres, Optional)</label>
              <input type="number" step="0.1" min="0" value={editForm.areaAcres} onChange={(e) => setEditForm({ ...editForm, areaAcres: e.target.value })} className="erp-input mt-1" />
            </div>
          </div>
          <div>
            <label className="text-xs font-bold text-slate-700">Notes</label>
            <input value={editForm.notes} onChange={(e) => setEditForm({ ...editForm, notes: e.target.value })} className="erp-input mt-1" />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setEditTarget(null)} className="erp-btn-secondary">Cancel</button>
            <button type="submit" disabled={saving} className="erp-btn-primary">{saving ? 'Saving...' : 'Save Dates'}</button>
          </div>
        </form>
      </ErpModal>
    </div>
  );
};
