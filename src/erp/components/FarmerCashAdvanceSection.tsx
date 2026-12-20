import React, { useCallback, useEffect, useState } from 'react';
import { Banknote, CheckCircle2, Plus, RotateCcw, XCircle } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { hasErpPermission, isFinancialRole } from '../rbac/erpPermissions';
import { shopErpApi } from '../services/shopErpApi';
import { formatDateDMY, formatErpError, formatINRFromPair, generateIdempotencyKey, getIstDateKey } from '../utils/formatters';
import { ErpErrorBanner, ErpModal, ErpStatusBadge, ErpSuccessBanner } from './ErpUi';

export interface FarmerCashAdvanceSectionProps {
  farmerId: string;
  farmerName?: string;
  cultures?: any[];
  fixedCultureId?: string;
  onChanged?: () => void | Promise<void>;
}

export const FarmerCashAdvanceSection: React.FC<FarmerCashAdvanceSectionProps> = ({
  farmerId,
  farmerName,
  cultures = [],
  fixedCultureId,
  onChanged,
}) => {
  const { user } = useAuth();
  const isFinancial = isFinancialRole(user?.role, user?.backendRole);
  const canRequest = hasErpPermission(user?.role, 'farmers:advances:request', user?.backendRole);
  const canApprove = isFinancial && hasErpPermission(user?.role, 'farmers:advances:approve', user?.backendRole);
  const canReverse = isFinancial && hasErpPermission(user?.role, 'farmers:advances:reverse', user?.backendRole);

  const activeCultures = cultures.filter((c) => c.status === 'active');

  const [advances, setAdvances] = useState<any[]>([]);
  const [accounts, setAccounts] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const [createOpen, setCreateOpen] = useState(false);
  const [idemKey, setIdemKey] = useState('');
  const [form, setForm] = useState({
    cultureId: fixedCultureId || '',
    advanceDate: getIstDateKey(),
    amount: '',
    paymentMethod: 'Cash',
    purposeCategory: 'HARVEST_LABOUR',
    purpose: '',
    notes: '',
    utrReference: '',
    chequeNumber: '',
    approveImmediately: false,
    financialAccountId: '',
  });

  const [actionTarget, setActionTarget] = useState<{ mode: 'approve' | 'reject' | 'reverse'; item: any } | null>(null);
  const [actionForm, setActionForm] = useState({ financialAccountId: '', utrReference: '', reason: '', notes: '' });

  const loadData = useCallback(async () => {
    if (!farmerId) return;
    setLoading(true);
    try {
      const [advRes, accRes] = await Promise.allSettled([
        shopErpApi.listFarmerAdvances(farmerId, fixedCultureId ? { cultureId: fixedCultureId } : undefined),
        isFinancial ? shopErpApi.listFinanceAccounts() : Promise.resolve(null),
      ]);
      if (advRes.status === 'fulfilled') setAdvances(Array.isArray(advRes.value) ? advRes.value : []);
      if (accRes.status === 'fulfilled' && accRes.value) {
        const list = Array.isArray(accRes.value) ? accRes.value : accRes.value?.accounts || accRes.value?.items || [];
        setAccounts(list.filter((a: any) => a.isActive !== false));
      }
    } catch (err) {
      setError(formatErpError(err));
    } finally {
      setLoading(false);
    }
  }, [farmerId, fixedCultureId, isFinancial]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const approvedTotalPaise = advances
    .filter((a) => a.status === 'APPROVED')
    .reduce((s, a) => s + Number(a.amountPaise || 0), 0);
  const pendingRows = advances.filter((a) => a.status === 'PENDING_VERIFICATION');
  const pendingTotalPaise = pendingRows.reduce((s, a) => s + Number(a.amountPaise || 0), 0);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!farmerId || saving) return;
    const amtNum = Number(form.amount);
    if (!Number.isFinite(amtNum) || amtNum <= 0 || !form.purpose.trim()) {
      setError('Positive amount and advance purpose are required.');
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await shopErpApi.createFarmerAdvance(
        farmerId,
        {
          cultureId: fixedCultureId || form.cultureId || undefined,
          advanceDate: form.advanceDate || getIstDateKey(),
          amount: amtNum,
          paymentMethod: form.paymentMethod,
          purposeCategory: form.purposeCategory,
          purpose: form.purpose.trim(),
          notes: form.notes.trim() || undefined,
          utrReference: form.utrReference.trim() || undefined,
          chequeNumber: form.chequeNumber.trim() || undefined,
          approveImmediately: canApprove && form.approveImmediately,
          financialAccountId: canApprove && form.approveImmediately ? form.financialAccountId || undefined : undefined,
        },
        idemKey || generateIdempotencyKey('fca')
      );
      setCreateOpen(false);
      setForm({
        cultureId: fixedCultureId || '',
        advanceDate: getIstDateKey(),
        amount: '',
        paymentMethod: 'Cash',
        purposeCategory: 'HARVEST_LABOUR',
        purpose: '',
        notes: '',
        utrReference: '',
        chequeNumber: '',
        approveImmediately: false,
        financialAccountId: '',
      });
      setSuccess(
        canApprove && form.approveImmediately
          ? 'Cash advance approved, disbursed from Cash/Bank & posted to Farmer Ledger.'
          : 'Cash advance request submitted for Financial Admin verification.'
      );
      await loadData();
      if (onChanged) await onChanged();
    } catch (err) {
      setError(formatErpError(err));
    } finally {
      setSaving(false);
    }
  };

  const handleActionSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!actionTarget || saving) return;
    setSaving(true);
    setError(null);
    try {
      if (actionTarget.mode === 'approve') {
        await shopErpApi.approveFarmerAdvance(actionTarget.item._id, {
          financialAccountId: actionForm.financialAccountId || undefined,
          utrReference: actionForm.utrReference.trim() || undefined,
          notes: actionForm.notes.trim() || undefined,
        });
        setSuccess(`Advance ${actionTarget.item.advanceNumber} approved & posted to Cash/Bank and Farmer Ledger.`);
      } else if (actionTarget.mode === 'reject') {
        await shopErpApi.rejectFarmerAdvance(actionTarget.item._id, actionForm.reason.trim());
        setSuccess(`Advance ${actionTarget.item.advanceNumber} rejected with zero ledger impact.`);
      } else {
        await shopErpApi.reverseFarmerAdvance(actionTarget.item._id, actionForm.reason.trim());
        setSuccess(`Advance ${actionTarget.item.advanceNumber} reversed & Cash/Bank refunded.`);
      }
      setActionTarget(null);
      setActionForm({ financialAccountId: '', utrReference: '', reason: '', notes: '' });
      await loadData();
      if (onChanged) await onChanged();
    } catch (err) {
      setError(formatErpError(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="erp-card overflow-hidden">
      <div className="px-4 py-3 border-b border-slate-100 flex flex-wrap items-center justify-between gap-2 bg-slate-50/70">
        <div>
          <h3 className="text-xs font-bold uppercase text-slate-700 flex items-center gap-1.5">
            <Banknote size={14} className="text-blue-700" />
            Farmer Cash Advances ({advances.length})
          </h3>
          <p className="text-[11px] text-slate-500">
            Disbursed Advances: <strong className="text-slate-900">{formatINRFromPair(approvedTotalPaise)}</strong>
            {pendingRows.length > 0 && (
              <span className="ml-2 text-amber-800 font-semibold">
                · Pending Verification: {pendingRows.length} ({formatINRFromPair(pendingTotalPaise)})
              </span>
            )}
          </p>
        </div>
        {canRequest && (
          <button
            type="button"
            data-testid="record-cash-advance-btn"
            onClick={() => {
              setIdemKey(generateIdempotencyKey('fca'));
              setForm((prev) => ({
                ...prev,
                cultureId: fixedCultureId || activeCultures[0]?._id || '',
                advanceDate: getIstDateKey(),
                approveImmediately: canApprove,
                financialAccountId: accounts[0]?._id || '',
              }));
              setCreateOpen(true);
            }}
            className="erp-btn-primary text-xs py-1.5 px-2.5"
          >
            <Plus size={13} /> {canApprove ? 'Record Cash Advance' : 'Request Cash Advance'}
          </button>
        )}
      </div>

      {error && <div className="p-3"><ErpErrorBanner message={error} onDismiss={() => setError(null)} /></div>}
      {success && <div className="p-3"><ErpSuccessBanner message={success} onDismiss={() => setSuccess(null)} /></div>}

      {loading ? (
        <p className="text-xs text-slate-500 p-5 text-center">Loading cash advances...</p>
      ) : advances.length === 0 ? (
        <p className="text-xs text-slate-500 p-5 text-center">No cash advances recorded for this scope.</p>
      ) : (
        <div className="overflow-x-auto max-h-80">
          <table className="w-full text-left erp-table text-xs">
            <thead>
              <tr>
                <th>Advance #</th>
                <th>Date</th>
                <th>Cycle</th>
                <th>Purpose &amp; Method</th>
                {isFinancial && <th>Paid From Account</th>}
                <th className="text-right">Amount</th>
                <th>Status</th>
                {(canApprove || canReverse) && <th className="text-right">Actions</th>}
              </tr>
            </thead>
            <tbody>
              {advances.map((a) => (
                <tr key={a._id}>
                  <td className="font-mono font-bold text-blue-900">{a.advanceNumber}</td>
                  <td className="whitespace-nowrap">{formatDateDMY(a.dateKey || a.advanceDate)}</td>
                  <td className="font-mono text-[11px]">{a.cultureId?.cultureId || 'General'}</td>
                  <td>
                    <div className="font-semibold text-slate-900">{a.purpose}</div>
                    <div className="text-[10px] text-slate-500">
                      {a.purposeCategory} · {a.paymentMethod}
                      {a.utrReference ? ` · Ref: ${a.utrReference}` : ''}
                    </div>
                  </td>
                  {isFinancial && (
                    <td className="text-[11px] text-slate-700">{a.financialAccountName || (a.status === 'PENDING_VERIFICATION' ? 'Select on Approve' : '—')}</td>
                  )}
                  <td className="text-right font-bold font-mono">{formatINRFromPair(a.amountPaise, a.amount)}</td>
                  <td>
                    <ErpStatusBadge
                      status={a.status}
                      tone={a.status === 'APPROVED' ? 'green' : a.status === 'PENDING_VERIFICATION' ? 'amber' : 'red'}
                    />
                  </td>
                  {(canApprove || canReverse) && (
                    <td className="text-right whitespace-nowrap space-x-1">
                      {a.status === 'PENDING_VERIFICATION' && canApprove && (
                        <>
                          <button
                            type="button"
                            onClick={() => {
                              setActionTarget({ mode: 'approve', item: a });
                              setActionForm({ financialAccountId: accounts[0]?._id || '', utrReference: a.utrReference || '', reason: '', notes: '' });
                            }}
                            className="inline-flex items-center gap-1 px-2 py-1 rounded bg-emerald-600 text-white text-[10px] font-bold hover:bg-emerald-700"
                          >
                            <CheckCircle2 size={11} /> Approve
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setActionTarget({ mode: 'reject', item: a });
                              setActionForm({ financialAccountId: '', utrReference: '', reason: '', notes: '' });
                            }}
                            className="inline-flex items-center gap-1 px-2 py-1 rounded bg-rose-100 text-rose-800 text-[10px] font-bold hover:bg-rose-200"
                          >
                            <XCircle size={11} /> Reject
                          </button>
                        </>
                      )}
                      {a.status === 'APPROVED' && canReverse && (
                        <button
                          type="button"
                          onClick={() => {
                            setActionTarget({ mode: 'reverse', item: a });
                            setActionForm({ financialAccountId: '', utrReference: '', reason: '', notes: '' });
                          }}
                          className="inline-flex items-center gap-1 px-2 py-1 rounded bg-slate-200 text-slate-800 text-[10px] font-bold hover:bg-slate-300"
                        >
                          <RotateCcw size={11} /> Reverse
                        </button>
                      )}
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Create / Request Advance Modal */}
      <ErpModal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title={`Farmer Cash Advance — ${farmerName || 'Farmer'}`}
        size="md"
      >
        <form onSubmit={handleCreate} className="space-y-3 text-xs">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="font-bold text-slate-700 block mb-1">Advance Date *</label>
              <input
                type="date"
                required
                value={form.advanceDate}
                onChange={(e) => setForm({ ...form, advanceDate: e.target.value })}
                className="erp-input"
              />
            </div>
            <div>
              <label className="font-bold text-slate-700 block mb-1">Amount (₹) *</label>
              <input
                type="number"
                required
                min="1"
                step="0.01"
                value={form.amount}
                onChange={(e) => setForm({ ...form, amount: e.target.value })}
                placeholder="e.g. 15000"
                className="erp-input"
              />
            </div>
            {!fixedCultureId && (
              <div>
                <label className="font-bold text-slate-700 block mb-1">Active Culture Cycle</label>
                <select
                  value={form.cultureId}
                  onChange={(e) => setForm({ ...form, cultureId: e.target.value })}
                  className="erp-input"
                >
                  <option value="">General Farmer Account</option>
                  {activeCultures.map((c) => (
                    <option key={c._id} value={c._id}>
                      {c.cultureId} ({c.cropType || 'Active'})
                    </option>
                  ))}
                </select>
              </div>
            )}
            <div>
              <label className="font-bold text-slate-700 block mb-1">Payment Method *</label>
              <select
                value={form.paymentMethod}
                onChange={(e) => setForm({ ...form, paymentMethod: e.target.value })}
                className="erp-input"
              >
                <option value="Cash">Cash</option>
                <option value="UPI">UPI</option>
                <option value="Bank Transfer">Bank Transfer</option>
                <option value="NEFT">NEFT</option>
                <option value="RTGS">RTGS</option>
                <option value="IMPS">IMPS</option>
                <option value="Cheque">Cheque</option>
              </select>
            </div>
            <div>
              <label className="font-bold text-slate-700 block mb-1">Purpose Category</label>
              <select
                value={form.purposeCategory}
                onChange={(e) => setForm({ ...form, purposeCategory: e.target.value })}
                className="erp-input"
              >
                <option value="HARVEST_LABOUR">Harvest Labour</option>
                <option value="POND_EXPENSE">Pond / Farm Expense</option>
                <option value="FEED_SUPPORT">Emergency Feed / Input Support</option>
                <option value="PERSONAL_NEED">Farmer Need</option>
                <option value="OTHER">Other Approved Purpose</option>
              </select>
            </div>
            <div>
              <label className="font-bold text-slate-700 block mb-1">UTR / Reference</label>
              <input
                value={form.utrReference}
                onChange={(e) => setForm({ ...form, utrReference: e.target.value })}
                placeholder="Optional UTR / voucher #"
                className="erp-input"
              />
            </div>
          </div>
          <div>
            <label className="font-bold text-slate-700 block mb-1">Purpose / Reason *</label>
            <input
              required
              value={form.purpose}
              onChange={(e) => setForm({ ...form, purpose: e.target.value })}
              placeholder="e.g. Harvest net pulling labour advance"
              className="erp-input"
            />
          </div>
          <div>
            <label className="font-bold text-slate-700 block mb-1">Notes</label>
            <textarea
              rows={2}
              value={form.notes}
              onChange={(e) => setForm({ ...form, notes: e.target.value })}
              className="erp-input"
            />
          </div>

          {canApprove && (
            <div className="p-3 rounded-lg bg-blue-50 border border-blue-200 space-y-2">
              <label className="flex items-center gap-2 font-bold text-blue-950 cursor-pointer">
                <input
                  type="checkbox"
                  checked={form.approveImmediately}
                  onChange={(e) => setForm({ ...form, approveImmediately: e.target.checked })}
                />
                Approve &amp; Disburse Immediately (Debits Farmer Ledger + Cash/Bank MONEY_OUT)
              </label>
              {form.approveImmediately && (
                <div>
                  <label className="font-bold text-slate-700 block mb-1">Disburse From Account</label>
                  <select
                    value={form.financialAccountId}
                    onChange={(e) => setForm({ ...form, financialAccountId: e.target.value })}
                    className="erp-input"
                  >
                    <option value="">Default Account for {form.paymentMethod}</option>
                    {accounts.map((acc) => (
                      <option key={acc._id} value={acc._id}>
                        {acc.accountName} ({acc.accountType}) — Bal: {formatINRFromPair(acc.currentBalancePaise)}
                      </option>
                    ))}
                  </select>
                </div>
              )}
            </div>
          )}

          <div className="flex justify-end gap-2 pt-2 border-t border-slate-200">
            <button type="button" onClick={() => setCreateOpen(false)} className="erp-btn-secondary">
              Cancel
            </button>
            <button type="submit" disabled={saving} className="erp-btn-primary">
              {saving ? 'Saving...' : canApprove && form.approveImmediately ? 'Approve & Disburse' : 'Submit Request'}
            </button>
          </div>
        </form>
      </ErpModal>

      {/* Approve / Reject / Reverse Modal */}
      <ErpModal
        open={Boolean(actionTarget)}
        onClose={() => setActionTarget(null)}
        title={
          actionTarget
            ? `${actionTarget.mode.toUpperCase()} Advance ${actionTarget.item.advanceNumber}`
            : ''
        }
        size="md"
      >
        {actionTarget && (
          <form onSubmit={handleActionSubmit} className="space-y-3 text-xs">
            <div className="p-2.5 rounded bg-slate-50 border border-slate-200">
              <div>Amount: <strong>{formatINRFromPair(actionTarget.item.amountPaise)}</strong></div>
              <div>Purpose: {actionTarget.item.purpose}</div>
            </div>
            {actionTarget.mode === 'approve' ? (
              <>
                <div>
                  <label className="font-bold text-slate-700 block mb-1">Disburse From Cash/Bank Account</label>
                  <select
                    value={actionForm.financialAccountId}
                    onChange={(e) => setActionForm({ ...actionForm, financialAccountId: e.target.value })}
                    className="erp-input"
                  >
                    <option value="">Default Account for {actionTarget.item.paymentMethod}</option>
                    {accounts.map((acc) => (
                      <option key={acc._id} value={acc._id}>
                        {acc.accountName} ({acc.accountType}) — Bal: {formatINRFromPair(acc.currentBalancePaise)}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="font-bold text-slate-700 block mb-1">UTR / Reference (Optional)</label>
                  <input
                    value={actionForm.utrReference}
                    onChange={(e) => setActionForm({ ...actionForm, utrReference: e.target.value })}
                    className="erp-input"
                  />
                </div>
                <div>
                  <label className="font-bold text-slate-700 block mb-1">Verification Notes</label>
                  <input
                    value={actionForm.notes}
                    onChange={(e) => setActionForm({ ...actionForm, notes: e.target.value })}
                    className="erp-input"
                  />
                </div>
              </>
            ) : (
              <div>
                <label className="font-bold text-slate-700 block mb-1">Mandatory Reason *</label>
                <textarea
                  required
                  rows={3}
                  value={actionForm.reason}
                  onChange={(e) => setActionForm({ ...actionForm, reason: e.target.value })}
                  placeholder="Enter reason for audit log..."
                  className="erp-input"
                />
              </div>
            )}
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setActionTarget(null)} className="erp-btn-secondary">
                Cancel
              </button>
              <button type="submit" disabled={saving} className="erp-btn-primary">
                {saving ? 'Processing...' : 'Confirm'}
              </button>
            </div>
          </form>
        )}
      </ErpModal>
    </div>
  );
};
