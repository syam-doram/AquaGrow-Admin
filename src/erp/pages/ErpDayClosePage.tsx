import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Calculator, CheckCircle2, LockOpen, Plus, RefreshCw, RotateCcw, XCircle } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import {
  ErpConfirmDialog,
  ErpEmptyState,
  ErpErrorBanner,
  ErpKpiCard,
  ErpLoadingState,
  ErpModal,
  ErpPageHeader,
  ErpStatusBadge,
  ErpSuccessBanner,
} from '../components/ErpUi';
import { hasErpPermission } from '../rbac/erpPermissions';
import { shopErpApi } from '../services/shopErpApi';
import {
  computeDayCloseCashPreview,
  formatDateDMY,
  formatErpError,
  formatINR,
  formatINRFromPair,
  generateIdempotencyKey,
  getIstDateKey,
  resolveAmountRupees,
} from '../utils/formatters';

export const ErpDayClosePage: React.FC = () => {
  const { user } = useAuth();
  const canSubmit = hasErpPermission(user?.role, 'dayclose:submit', user?.backendRole);
  const canApprove = hasErpPermission(user?.role, 'dayclose:approve', user?.backendRole);

  const [dateKey, setDateKey] = useState(getIstDateKey());
  const [preview, setPreview] = useState<any>(null);
  const [dayCloses, setDayCloses] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  // Submit form state
  const [submitOpen, setSubmitOpen] = useState(false);
  const [submitKey, setSubmitKey] = useState(() => generateIdempotencyKey('dc'));
  const [openingCash, setOpeningCash] = useState('0');
  const [actualCashBalance, setActualCashBalance] = useState('');
  const [dailyExpenses, setDailyExpenses] = useState<Array<{ category: string; description: string; amount: string; paidFromCash: boolean }>>([]);
  const [staffNotes, setStaffNotes] = useState('');

  // Approve / Reject / Reopen dialogs
  const [approveDoc, setApproveDoc] = useState<any>(null);
  const [applyStockAdj, setApplyStockAdj] = useState(false);
  const [ownerNotes, setOwnerNotes] = useState('');
  const [rejectDoc, setRejectDoc] = useState<any>(null);
  const [reopenDoc, setReopenDoc] = useState<any>(null);
  const [reopenReason, setReopenReason] = useState('');

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const tasks: Promise<any>[] = [
        canSubmit ? shopErpApi.getDayClosePreview(dateKey).catch(() => null) : Promise.resolve(null),
        canApprove ? shopErpApi.listDayCloses().catch(() => []) : Promise.resolve([]),
      ];
      const [prevRes, listRes] = await Promise.all(tasks);
      setPreview(prevRes);
      setDayCloses(Array.isArray(listRes) ? listRes : []);
    } catch (e) {
      setError(formatErpError(e));
    } finally {
      setLoading(false);
    }
  }, [canApprove, canSubmit, dateKey]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const cashCalc = useMemo(
    () =>
      computeDayCloseCashPreview({
        openingCash,
        cashSalesRupees: resolveAmountRupees(preview?.cashSalesPaise, preview?.cashSales),
        cashRecoveriesRupees: resolveAmountRupees(preview?.cashCreditRecoveriesPaise, preview?.cashCreditRecoveries),
        cashRefundsRupees: resolveAmountRupees(preview?.cashRefundsPaise, preview?.cashRefunds),
        dailyExpenses,
        actualCashBalance,
      }),
    [openingCash, preview, dailyExpenses, actualCashBalance]
  );

  const handleSubmitDayClose = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    setSuccess(null);
    try {
      const created = await shopErpApi.submitDayClose(
        {
          date: dateKey,
          openingCash: Number(openingCash) || 0,
          actualCashBalance: actualCashBalance === '' ? cashCalc.expected : Number(actualCashBalance) || 0,
          dailyExpenses: dailyExpenses
            .filter((x) => x.description.trim() && Number(x.amount) > 0)
            .map((x) => ({
              category: x.category || 'misc',
              description: x.description.trim(),
              amount: Number(x.amount),
              paidFromCash: x.paidFromCash,
            })),
          physicalCount: {},
          staffNotes: staffNotes.trim() || undefined,
        },
        submitKey
      );
      setSuccess(`Day Close submitted for ${formatDateDMY(created.date || dateKey)} (Status: ${created.status}).`);
      setSubmitOpen(false);
      await loadData();
    } catch (err) {
      setError(formatErpError(err));
    } finally {
      setSaving(false);
    }
  };

  const handleApprove = async () => {
    if (!approveDoc) return;
    setSaving(true);
    setError(null);
    try {
      await shopErpApi.approveDayClose(approveDoc._id, {
        applyStockAdjustment: applyStockAdj,
        ownerNotes: ownerNotes.trim() || undefined,
      });
      setSuccess(`Day Close for ${approveDoc.dateKey || formatDateDMY(approveDoc.date)} approved.`);
      setApproveDoc(null);
      setOwnerNotes('');
      setApplyStockAdj(false);
      await loadData();
    } catch (err) {
      setError(formatErpError(err));
    } finally {
      setSaving(false);
    }
  };

  const handleReject = async () => {
    if (!rejectDoc) return;
    setSaving(true);
    setError(null);
    try {
      await shopErpApi.rejectDayClose(rejectDoc._id, ownerNotes.trim() || 'Rejected by admin');
      setSuccess(`Day Close marked rejected.`);
      setRejectDoc(null);
      setOwnerNotes('');
      await loadData();
    } catch (err) {
      setError(formatErpError(err));
    } finally {
      setSaving(false);
    }
  };

  const handleReopen = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reopenDoc || !reopenReason.trim()) return;
    setSaving(true);
    setError(null);
    try {
      await shopErpApi.reopenDayClose(reopenDoc._id, reopenReason.trim());
      setSuccess(`Day Close reopened with audit log entry.`);
      setReopenDoc(null);
      setReopenReason('');
      await loadData();
    } catch (err) {
      setError(formatErpError(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-5">
      <ErpPageHeader
        title="Daily Shop Closing & Cash Reconciliation"
        subtitle="Server-computed IST daily cash/UPI/bank/credit preview, petty counter expenses, Admin approval, and audited reopen workflow"
        badge="IST Day Close"
        breadcrumbs={[{ label: 'KAKATIYA AQUA NEEDS' }, { label: 'Daily Shop Closing' }]}
        actions={
          <div className="flex items-center gap-2 flex-wrap">
            <input type="date" value={dateKey} onChange={(e) => setDateKey(e.target.value)} className="erp-input w-auto text-xs" />
            <button type="button" onClick={() => void loadData()} className="erp-btn-secondary">
              <RefreshCw size={15} /> Refresh
            </button>
            {canSubmit && (
              <button
                type="button"
                onClick={() => {
                  setSubmitKey(generateIdempotencyKey('dc'));
                  setSubmitOpen(true);
                }}
                className="erp-btn-primary"
              >
                <Plus size={15} /> Submit Day Close ({formatDateDMY(dateKey)})
              </button>
            )}
          </div>
        }
      />

      {error && <ErpErrorBanner message={error} onRetry={() => void loadData()} onDismiss={() => setError(null)} />}
      {success && <ErpSuccessBanner message={success} onDismiss={() => setSuccess(null)} />}

      {preview && (
        <div className="erp-card p-4 space-y-3 border-blue-200 bg-blue-50/40">
          <div className="flex items-center justify-between flex-wrap gap-2">
            <h2 className="text-sm font-bold text-blue-950 flex items-center gap-2">
              <Calculator size={16} /> Authoritative Server Preview — {formatDateDMY(dateKey)} ({preview.billCount || 0} bills)
            </h2>
            <span className="text-xs text-slate-600">Computed from Invoice, Payment & SaleReturn records in IST</span>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-6 gap-3 text-xs">
            <div className="bg-white rounded-lg p-2.5 border border-slate-200">
              <p className="text-slate-500">Total Sales</p>
              <p className="font-bold text-slate-900">{formatINRFromPair(preview.salesTotalPaise, preview.salesTotal)}</p>
            </div>
            <div className="bg-white rounded-lg p-2.5 border border-slate-200">
              <p className="text-slate-500">Cash Sales</p>
              <p className="font-bold text-emerald-700">{formatINRFromPair(preview.cashSalesPaise, preview.cashSales)}</p>
            </div>
            <div className="bg-white rounded-lg p-2.5 border border-slate-200">
              <p className="text-slate-500">UPI / Bank</p>
              <p className="font-bold text-blue-900">
                {formatINR(
                  resolveAmountRupees(preview.upiSalesPaise, preview.upiSales) +
                    resolveAmountRupees(preview.bankSalesPaise, preview.bankSales)
                )}
              </p>
            </div>
            <div className="bg-white rounded-lg p-2.5 border border-slate-200">
              <p className="text-slate-500">Credit Sales</p>
              <p className="font-bold text-amber-700">{formatINRFromPair(preview.creditSalesPaise, preview.creditSales)}</p>
            </div>
            <div className="bg-white rounded-lg p-2.5 border border-slate-200">
              <p className="text-slate-500">Cash Recoveries</p>
              <p className="font-bold text-emerald-700">{formatINRFromPair(preview.cashCreditRecoveriesPaise, preview.cashCreditRecoveries)}</p>
            </div>
            <div className="bg-white rounded-lg p-2.5 border border-slate-200">
              <p className="text-slate-500">Cash Refunds</p>
              <p className="font-bold text-rose-700">{formatINRFromPair(preview.cashRefundsPaise, preview.cashRefunds)}</p>
            </div>
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <ErpKpiCard label="Total Submitted Closings" value={dayCloses.length} sublabel="Historical daily records" tone="royal" />
        <ErpKpiCard label="Pending Review" value={dayCloses.filter((d) => d.status === 'pending' || (!d.isApproved && !d.isRejected && d.status !== 'reopened')).length} sublabel="Awaiting admin approval" tone="amber" />
        <ErpKpiCard label="Approved Closings" value={dayCloses.filter((d) => d.isApproved).length} sublabel="Locked & audited" tone="emerald" />
      </div>

      {loading ? (
        <ErpLoadingState />
      ) : dayCloses.length === 0 ? (
        <ErpEmptyState title="No day close submissions found" description="Submit today's daily closing count to reconcile opening cash, cash sales, recoveries, refunds, and daily expenses." />
      ) : (
        <div className="erp-card overflow-x-auto">
          <table className="erp-table">
            <thead>
              <tr>
                <th>IST Business Date</th>
                <th>Submitted By</th>
                <th>Sales / Cash</th>
                <th>Expenses</th>
                <th>Expected Cash</th>
                <th>Actual Cash</th>
                <th>Cash Variance</th>
                <th>Status</th>
                <th className="text-right">Actions</th>
              </tr>
            </thead>
            <tbody>
              {dayCloses.map((d) => {
                const cashVar = resolveAmountRupees(d.cashVariancePaise, d.cashVariance);
                return (
                  <tr key={d._id}>
                    <td className="font-semibold whitespace-nowrap">{formatDateDMY(d.date || d.dateKey)}</td>
                    <td className="text-xs">{d.submittedByName || 'Staff'}</td>
                    <td className="text-xs">
                      <div>Sales: {formatINRFromPair(d.salesTotalPaise)}</div>
                      <div className="text-slate-500">Cash: {formatINRFromPair(d.cashTotalPaise)}</div>
                    </td>
                    <td className="text-xs">{formatINRFromPair(d.authorizedExpensesPaise)}</td>
                    <td className="font-semibold text-xs">{formatINRFromPair(d.expectedCashBalancePaise)}</td>
                    <td className="font-semibold text-xs">{formatINRFromPair(d.actualCashBalancePaise)}</td>
                    <td className={`font-bold text-xs ${Math.abs(cashVar) < 0.01 ? 'text-emerald-700' : 'text-rose-700'}`}>
                      {formatINR(cashVar)}
                    </td>
                    <td><ErpStatusBadge status={d.status} /></td>
                    <td className="text-right">
                      <div className="inline-flex items-center gap-1.5">
                        {canApprove && !d.isApproved && d.status !== 'rejected' && (
                          <>
                            <button type="button" onClick={() => setApproveDoc(d)} className="erp-btn-primary py-1 px-2 text-xs">
                              <CheckCircle2 size={13} /> Approve
                            </button>
                            <button type="button" onClick={() => setRejectDoc(d)} className="erp-btn-secondary py-1 px-2 text-xs text-rose-700">
                              <XCircle size={13} /> Reject
                            </button>
                          </>
                        )}
                        {canApprove && (d.isApproved || d.isRejected) && (
                          <button type="button" onClick={() => setReopenDoc(d)} className="erp-btn-secondary py-1 px-2 text-xs">
                            <LockOpen size={13} /> Reopen
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {/* Submit Day Close Modal */}
      <ErpModal open={submitOpen} onClose={() => setSubmitOpen(false)} title={`Submit Day Close — ${formatDateDMY(dateKey)}`} size="lg">
        <form onSubmit={handleSubmitDayClose} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Opening Drawer Cash (₹)</label>
              <input type="number" step="0.01" min="0" value={openingCash} onChange={(e) => setOpeningCash(e.target.value)} className="erp-input" />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Actual Physical Cash Count (₹) — Expected {formatINR(cashCalc.expected)}
              </label>
              <input
                type="number"
                step="0.01"
                min="0"
                value={actualCashBalance}
                onChange={(e) => setActualCashBalance(e.target.value)}
                placeholder={String(cashCalc.expected)}
                className="erp-input"
              />
            </div>
          </div>

          <div className="border border-slate-200 rounded-lg p-3 space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold uppercase text-slate-700">Daily Counter / Petty Expenses</span>
              <button
                type="button"
                onClick={() => setDailyExpenses((prev) => [...prev, { category: 'misc', description: '', amount: '', paidFromCash: true }])}
                className="text-xs font-semibold text-blue-700 hover:underline cursor-pointer"
              >
                + Add Expense
              </button>
            </div>
            {dailyExpenses.map((exp, idx) => (
              <div key={idx} className="grid grid-cols-12 gap-2 items-center">
                <input
                  className="erp-input col-span-3 text-xs"
                  placeholder="Category"
                  value={exp.category}
                  onChange={(e) => setDailyExpenses((prev) => prev.map((x, i) => (i === idx ? { ...x, category: e.target.value } : x)))}
                />
                <input
                  className="erp-input col-span-4 text-xs"
                  placeholder="Description"
                  value={exp.description}
                  onChange={(e) => setDailyExpenses((prev) => prev.map((x, i) => (i === idx ? { ...x, description: e.target.value } : x)))}
                />
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  className="erp-input col-span-2 text-xs"
                  placeholder="₹"
                  value={exp.amount}
                  onChange={(e) => setDailyExpenses((prev) => prev.map((x, i) => (i === idx ? { ...x, amount: e.target.value } : x)))}
                />
                <label className="col-span-2 text-[11px] flex items-center gap-1 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={exp.paidFromCash}
                    onChange={(e) => setDailyExpenses((prev) => prev.map((x, i) => (i === idx ? { ...x, paidFromCash: e.target.checked } : x)))}
                  />
                  Cash?
                </label>
                <button
                  type="button"
                  onClick={() => setDailyExpenses((prev) => prev.filter((_, i) => i !== idx))}
                  className="col-span-1 text-xs text-rose-700 font-semibold cursor-pointer"
                >
                  Del
                </button>
              </div>
            ))}
          </div>

          <div className="grid grid-cols-3 gap-3 p-3 rounded-lg bg-slate-900 text-white text-xs">
            <div><p className="text-slate-300">Expected Cash</p><p className="font-bold text-sm">{formatINR(cashCalc.expected)}</p></div>
            <div><p className="text-slate-300">Actual Count</p><p className="font-bold text-sm">{formatINR(cashCalc.actual)}</p></div>
            <div><p className="text-slate-300">Cash Variance</p><p className={`font-bold text-sm ${cashCalc.variance === 0 ? 'text-emerald-300' : 'text-amber-300'}`}>{formatINR(cashCalc.variance)}</p></div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Closing Notes</label>
            <input value={staffNotes} onChange={(e) => setStaffNotes(e.target.value)} className="erp-input" />
          </div>

          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setSubmitOpen(false)} className="erp-btn-secondary">Cancel</button>
            <button type="submit" disabled={saving} className="erp-btn-primary">{saving ? 'Submitting...' : 'Submit Day Close'}</button>
          </div>
        </form>
      </ErpModal>

      {/* Approve Modal */}
      <ErpModal open={Boolean(approveDoc)} onClose={() => setApproveDoc(null)} title={`Approve Day Close (${formatDateDMY(approveDoc?.date || approveDoc?.dateKey)})`} size="md">
        <div className="space-y-4">
          <div className="text-xs bg-slate-50 border border-slate-200 rounded-lg p-3 space-y-1">
            <div>Expected Cash Balance: <strong>{formatINRFromPair(approveDoc?.expectedCashBalancePaise)}</strong></div>
            <div>Actual Cash Counted: <strong>{formatINRFromPair(approveDoc?.actualCashBalancePaise)}</strong></div>
            <div>Cash Variance: <strong>{formatINRFromPair(approveDoc?.cashVariancePaise)}</strong></div>
          </div>
          <label className="flex items-center gap-2 text-xs font-semibold cursor-pointer">
            <input type="checkbox" checked={applyStockAdj} onChange={(e) => setApplyStockAdj(e.target.checked)} />
            Apply inventory physical-count variance adjustments (`applyStockAdjustment`)
          </label>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Owner / Reviewer Notes</label>
            <input value={ownerNotes} onChange={(e) => setOwnerNotes(e.target.value)} className="erp-input" />
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setApproveDoc(null)} className="erp-btn-secondary">Cancel</button>
            <button type="button" disabled={saving} onClick={() => void handleApprove()} className="erp-btn-primary">
              {saving ? 'Approving...' : 'Approve & Lock Day Close'}
            </button>
          </div>
        </div>
      </ErpModal>

      {/* Reject Confirm */}
      <ErpConfirmDialog
        open={Boolean(rejectDoc)}
        title="Reject Day Close?"
        description="Rejecting returns the day close as rejected and records it in the audit trail. You can reopen it later if needed."
        confirmLabel="Reject Day Close"
        tone="danger"
        loading={saving}
        onConfirm={handleReject}
        onCancel={() => setRejectDoc(null)}
      />

      {/* Reopen with Mandatory Audit Reason */}
      <ErpModal open={Boolean(reopenDoc)} onClose={() => setReopenDoc(null)} title="Reopen Approved/Rejected Day Close" size="md">
        <form onSubmit={handleReopen} className="space-y-4">
          <p className="text-xs text-slate-600">
            Reopening creates an immutable `DAYCLOSE_REOPEN` audit log entry and permits corrected re-submission for {formatDateDMY(reopenDoc?.date || reopenDoc?.dateKey)}.
          </p>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Mandatory Reopen Reason *</label>
            <input required value={reopenReason} onChange={(e) => setReopenReason(e.target.value)} className="erp-input" placeholder="e.g. Missed petty freight expense / cash recount" />
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setReopenDoc(null)} className="erp-btn-secondary">Cancel</button>
            <button type="submit" disabled={saving || !reopenReason.trim()} className="erp-btn-primary">
              <RotateCcw size={14} /> {saving ? 'Reopening...' : 'Reopen with Audit Log'}
            </button>
          </div>
        </form>
      </ErpModal>
    </div>
  );
};
