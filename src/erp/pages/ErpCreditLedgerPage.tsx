import React, { useCallback, useEffect, useState } from 'react';
import { Banknote, FilePlus, MessageSquare, Plus, Printer, RefreshCw } from 'lucide-react';
import { useSearchParams } from 'react-router-dom';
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
  ErpPrintLetterhead,
  ErpStatusBadge,
  ErpSuccessBanner,
} from '../components/ErpUi';

export const ErpCreditLedgerPage: React.FC = () => {
  const { user } = useAuth();
  const [searchParams] = useSearchParams();
  const isFinancial = isFinancialRole(user?.role, user?.backendRole);
  const canAdjust = isFinancial && hasErpPermission(user?.role, 'farmers:credit:manage', user?.backendRole);
  const canCollect = hasErpPermission(user?.role, 'sales:create', user?.backendRole);
  const canPrepReminder = hasErpPermission(user?.role, 'whatsapp:manage', user?.backendRole);

  const [tab, setTab] = useState<'ledger' | 'overdue'>('ledger');
  const [farmers, setFarmers] = useState<any[]>([]);
  const [farmerId, setFarmerId] = useState(() => searchParams.get('farmerId') || '');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');

  const [statement, setStatement] = useState<any>(null);
  const [overdue, setOverdue] = useState<any>(null);
  const [asOfDays, setAsOfDays] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const [printOpen, setPrintOpen] = useState(false);
  const [msgPreview, setMsgPreview] = useState<any>(null);

  // Payment recovery
  const [payOpen, setPayOpen] = useState(false);
  const [payKey, setPayKey] = useState('');
  const [payForm, setPayForm] = useState({ amount: '', method: 'Cash', referenceNumber: '', notes: '' });

  // Opening balance / Adjustment (Admin + Financial only)
  const [obOpen, setObOpen] = useState(false);
  const [obKey, setObKey] = useState('');
  const [obForm, setObForm] = useState({ direction: 'DEBIT', amount: '', notes: '' });

  const [adjOpen, setAdjOpen] = useState(false);
  const [adjConfirmOpen, setAdjConfirmOpen] = useState(false);
  const [adjKey, setAdjKey] = useState('');
  const [adjForm, setAdjForm] = useState({ direction: 'DEBIT', amount: '', reason: '', notes: '' });

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [fRes, oRes] = await Promise.all([
        shopErpApi.listShopFarmers({ isActive: 'true', limit: 500 }),
        shopErpApi.getOverdueLedger(asOfDays ? Number(asOfDays) : undefined),
      ]);
      const fList = Array.isArray(fRes) ? fRes : fRes?.items || [];
      setFarmers(fList);
      setOverdue(oRes);

      const targetId = farmerId || fList[0]?._id || '';
      if (targetId && !farmerId) setFarmerId(targetId);
      if (targetId) {
        const stmt = await shopErpApi.getFarmerStatement(targetId, {
          from: fromDate || undefined,
          to: toDate || undefined,
        });
        setStatement(stmt);
      } else {
        setStatement(null);
      }
    } catch (err) {
      setError(formatErpError(err));
    } finally {
      setLoading(false);
    }
  }, [farmerId, fromDate, toDate, asOfDays]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleCollection = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!farmerId || saving) return;
    setSaving(true);
    setError(null);
    try {
      await shopErpApi.recordFarmerCreditRecovery(
        farmerId,
        {
          amount: Number(payForm.amount),
          method: payForm.method,
          notes: payForm.notes || `Recovery Ref ${payForm.referenceNumber}`,
        },
        payKey
      );
      setPayOpen(false);
      setPayForm({ amount: '', method: 'Cash', referenceNumber: '', notes: '' });
      setSuccess(`Recorded credit recovery of ₹${payForm.amount}.`);
      await loadData();
    } catch (err) {
      setError(formatErpError(err));
    } finally {
      setSaving(false);
    }
  };

  const handleOpeningBalance = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!farmerId || saving) return;
    setSaving(true);
    try {
      await shopErpApi.recordFarmerOpeningBalance(
        farmerId,
        { direction: obForm.direction, amount: Number(obForm.amount), notes: obForm.notes },
        obKey
      );
      setObOpen(false);
      setObForm({ direction: 'DEBIT', amount: '', notes: '' });
      setSuccess('Farmer opening balance approved and posted to canonical ledger.');
      await loadData();
    } catch (err) {
      setError(formatErpError(err));
    } finally {
      setSaving(false);
    }
  };

  const handleAdjustment = async () => {
    if (!farmerId || saving) return;
    setSaving(true);
    try {
      await shopErpApi.recordFarmerAdjustment(
        farmerId,
        { direction: adjForm.direction, amount: Number(adjForm.amount), reason: adjForm.reason.trim(), notes: adjForm.notes },
        adjKey
      );
      setAdjConfirmOpen(false);
      setAdjOpen(false);
      setAdjForm({ direction: 'DEBIT', amount: '', reason: '', notes: '' });
      setSuccess('Audited ledger adjustment recorded.');
      await loadData();
    } catch (err) {
      setError(formatErpError(err));
    } finally {
      setSaving(false);
    }
  };

  const handlePrepReminder = async (targetFarmerId: string) => {
    try {
      const res = await shopErpApi.prepareCreditReminderMessage(targetFarmerId);
      setMsgPreview(res);
    } catch (err) {
      setError(formatErpError(err));
    }
  };

  return (
    <div className="space-y-5">
      <ErpPageHeader
        title="Farmer Credit Ledger, Collections & Overdue Aging"
        subtitle="Chronological paise ledger, Medicine vs Feed breakdown, repayments, opening balances, audited adjustments & printable statements"
        breadcrumbs={[{ label: 'Shop ERP' }, { label: 'Credit Ledger' }]}
        actions={
          <div className="flex items-center gap-2 flex-wrap">
            {statement && (
              <button type="button" onClick={() => setPrintOpen(true)} className="erp-btn-secondary text-xs">
                <Printer size={14} /> Printable Statement
              </button>
            )}
            {canCollect && farmerId && (
              <button
                type="button"
                onClick={() => {
                  setPayKey(generateIdempotencyKey('rec'));
                  setPayOpen(true);
                }}
                className="erp-btn-primary text-xs"
              >
                <Banknote size={14} /> Record Recovery
              </button>
            )}
            {canAdjust && farmerId && (
              <>
                <button
                  type="button"
                  onClick={() => {
                    setObKey(generateIdempotencyKey('ob'));
                    setObOpen(true);
                  }}
                  className="erp-btn-secondary text-xs"
                >
                  <FilePlus size={14} /> Opening Balance
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setAdjKey(generateIdempotencyKey('ladj'));
                    setAdjOpen(true);
                  }}
                  className="erp-btn-secondary text-xs"
                >
                  <Plus size={14} /> Adjustment
                </button>
              </>
            )}
          </div>
        }
      />

      {error && <ErpErrorBanner message={error} onRetry={loadData} onDismiss={() => setError(null)} />}
      {success && <ErpSuccessBanner message={success} onDismiss={() => setSuccess(null)} />}

      <div className="erp-card p-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <button type="button" onClick={() => setTab('ledger')} className={`px-3 py-1.5 rounded-md text-xs font-bold cursor-pointer ${tab === 'ledger' ? 'bg-blue-700 text-white' : 'bg-slate-100 text-slate-700'}`}>
            Date-Wise Credit Ledger
          </button>
          <button type="button" onClick={() => setTab('overdue')} className={`px-3 py-1.5 rounded-md text-xs font-bold cursor-pointer ${tab === 'overdue' ? 'bg-rose-700 text-white' : 'bg-slate-100 text-slate-700'}`}>
            Overdue Credit Aging ({overdue?.overdueCount ?? 0})
          </button>
        </div>

        <div className="flex items-center gap-2 flex-wrap text-xs">
          {tab === 'ledger' ? (
            <>
              <select value={farmerId} onChange={(e) => setFarmerId(e.target.value)} className="erp-input text-xs w-56">
                <option value="">-- Select Shop Farmer --</option>
                {farmers.map((f) => <option key={f._id} value={f._id}>{f.name} ({f.farmerCode || f.phoneNumber})</option>)}
              </select>
              <input type="date" value={fromDate} onChange={(e) => setFromDate(e.target.value)} className="erp-input w-auto text-xs" />
              <span>to</span>
              <input type="date" value={toDate} onChange={(e) => setToDate(e.target.value)} className="erp-input w-auto text-xs" />
            </>
          ) : (
            <input type="number" min="0" value={asOfDays} onChange={(e) => setAsOfDays(e.target.value)} placeholder="Due days override" className="erp-input w-40 text-xs" />
          )}
          <button type="button" onClick={loadData} className="erp-btn-secondary text-xs">
            <RefreshCw size={13} /> Refresh
          </button>
        </div>
      </div>

      {loading ? (
        <ErpLoadingState />
      ) : tab === 'ledger' ? (
        !statement ? (
          <ErpEmptyState title="Select a Farmer" description="Choose a Shop Farmer above to inspect their running credit ledger and spend breakdown." />
        ) : (
          <div className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-5 gap-3 text-xs">
              <div className="erp-card p-3">
                <p className="text-[10px] font-bold text-slate-500">Opening Balance</p>
                <p className="text-base font-bold text-slate-900">{formatINRFromPair(statement.openingBalancePaise)}</p>
              </div>
              <div className="erp-card p-3">
                <p className="text-[10px] font-bold text-slate-500">Period Debits / Credits</p>
                <p className="text-xs font-bold text-slate-900">
                  +{formatINRFromPair(statement.totalDebitPaise)} / -{formatINRFromPair(statement.totalCreditPaise)}
                </p>
              </div>
              <div className="erp-card p-3">
                <p className="text-[10px] font-bold text-blue-700">Medicine vs Feed Spend</p>
                <p className="text-xs font-bold">
                  Med {formatINRFromPair(statement.categoryBreakdown?.medicineTotalPaise)} · Feed {formatINRFromPair(statement.categoryBreakdown?.feedTotalPaise)}
                </p>
              </div>
              <div className="erp-card p-3">
                <p className="text-[10px] font-bold text-slate-500">Limit Utilization</p>
                <p className="text-base font-bold">{statement.farmer?.limitUtilizationPercent ?? 0}%</p>
              </div>
              <div className="erp-card p-3 border-l-4 border-l-rose-600">
                <p className="text-[10px] font-bold text-rose-700">Closing Outstanding</p>
                <p className="text-base font-extrabold text-rose-900">{formatINRFromPair(statement.closingBalancePaise)}</p>
              </div>
            </div>

            <div className="erp-card overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-left erp-table">
                  <thead>
                    <tr>
                      <th>Date</th>
                      <th>Entry Type</th>
                      <th>Description / Reason</th>
                      <th className="text-right">Debit (+)</th>
                      <th className="text-right">Credit (-)</th>
                      <th className="text-right">Running Balance</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(statement.entries || []).length === 0 ? (
                      <tr><td colSpan={6} className="text-center text-slate-500 py-5">No ledger entries in period.</td></tr>
                    ) : (
                      (statement.entries || []).map((row: any, idx: number) => (
                        <tr key={row._id || idx}>
                          <td>{formatDateDMY(row.date)}</td>
                          <td><ErpStatusBadge status={row.type} /></td>
                          <td className="text-xs">{row.description}{row.reason ? ` — ${row.reason}` : ''}</td>
                          <td className="text-right font-semibold">{row.debitPaise ? formatINRFromPair(row.debitPaise) : '—'}</td>
                          <td className="text-right font-semibold text-emerald-700">{row.creditPaise ? formatINRFromPair(row.creditPaise) : '—'}</td>
                          <td className="text-right font-bold">{formatINRFromPair(row.balancePaise)}</td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )
      ) : (
        <div className="erp-card overflow-hidden">
          <div className="p-3 bg-rose-50 border-b border-rose-200 flex justify-between text-xs text-rose-900">
            <span>Total Overdue Farmers: <strong>{overdue?.overdueCount ?? 0}</strong></span>
            <span>Total Overdue Amount: <strong>{formatINRFromPair(overdue?.totalOverdueAmountPaise)}</strong></span>
          </div>
          {(overdue?.items || []).length === 0 ? (
            <ErpEmptyState title="Zero Overdue Credit Accounts" description="No active farmer invoices currently exceed their creditDueDays window." />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left erp-table">
                <thead>
                  <tr>
                    <th>Farmer</th>
                    <th>Phone / Village</th>
                    <th>Due Days / Max Overdue</th>
                    <th className="text-right">Total Outstanding</th>
                    <th className="text-right">Overdue Balance</th>
                    <th>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {(overdue?.items || []).map((it: any) => (
                    <tr key={it.farmerId}>
                      <td>
                        <p className="font-bold">{it.name}</p>
                        <p className="text-[11px] font-mono text-blue-800">{it.farmerCode}</p>
                      </td>
                      <td className="text-xs">{it.phoneNumber} · {it.village || '—'}</td>
                      <td className="text-xs">{it.creditDueDays}d term · <strong className="text-rose-700">{it.maxOverdueDays}d overdue</strong></td>
                      <td className="text-right">{formatINRFromPair(it.outstandingPaise)}</td>
                      <td className="text-right font-extrabold text-rose-700">{formatINRFromPair(it.overdueAmountPaise)}</td>
                      <td>
                        {canPrepReminder && (
                          <button type="button" onClick={() => handlePrepReminder(it.farmerId)} className="text-xs font-bold text-blue-700 hover:underline inline-flex items-center gap-1 cursor-pointer">
                            <MessageSquare size={13} /> Prepare Reminder
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* Printable Credit Statement Modal */}
      <ErpModal open={printOpen} onClose={() => setPrintOpen(false)} title="Printable Farmer Credit Statement" size="xl">
        {statement && (
          <ErpPrintLetterhead documentTitle="FARMER CREDIT STATEMENT" documentNumber={statement.farmer?.farmerCode}>
            <div className="grid grid-cols-2 gap-4 text-xs bg-slate-50 p-3 rounded border border-slate-200">
              <div>
                <p className="font-bold text-slate-900">{statement.farmer?.name} ({statement.farmer?.farmerCode})</p>
                <p>{statement.farmer?.phoneNumber} {statement.farmer?.village ? `· ${statement.farmer.village}` : ''}</p>
              </div>
              <div className="text-right">
                <p>Approved Limit: <strong>{formatINRFromPair(statement.farmer?.approvedLimitPaise)}</strong> ({statement.farmer?.limitUtilizationPercent}% used)</p>
                <p>Closing Outstanding: <strong className="text-rose-800">{formatINRFromPair(statement.closingBalancePaise)}</strong></p>
              </div>
            </div>
            <table className="w-full text-left erp-table border border-slate-200">
              <thead>
                <tr>
                  <th>Date</th>
                  <th>Type</th>
                  <th>Particulars</th>
                  <th className="text-right">Debit</th>
                  <th className="text-right">Credit</th>
                  <th className="text-right">Balance</th>
                </tr>
              </thead>
              <tbody>
                {(statement.entries || []).map((e: any, idx: number) => (
                  <tr key={idx}>
                    <td>{formatDateDMY(e.date)}</td>
                    <td>{e.type}</td>
                    <td>{e.description}</td>
                    <td className="text-right">{e.debitPaise ? formatINRFromPair(e.debitPaise) : '—'}</td>
                    <td className="text-right">{e.creditPaise ? formatINRFromPair(e.creditPaise) : '—'}</td>
                    <td className="text-right font-bold">{formatINRFromPair(e.balancePaise)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </ErpPrintLetterhead>
        )}
      </ErpModal>

      {/* Recovery Modal */}
      <ErpModal open={payOpen} onClose={() => setPayOpen(false)} title="Record Farmer Credit Recovery" size="md">
        <form onSubmit={handleCollection} className="space-y-3">
          <div>
            <label className="text-xs font-bold text-slate-700">Amount Recovered (₹) *</label>
            <input required type="number" min="0.01" step="0.01" value={payForm.amount} onChange={(e) => setPayForm({ ...payForm, amount: e.target.value })} className="erp-input mt-1" />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-xs font-bold text-slate-700">Method</label>
              <select value={payForm.method} onChange={(e) => setPayForm({ ...payForm, method: e.target.value })} className="erp-input mt-1">
                <option value="Cash">Cash</option>
                <option value="UPI">UPI</option>
                <option value="Bank">Bank</option>
              </select>
            </div>
            <div>
              <label className="text-xs font-bold text-slate-700">Ref / UTR</label>
              <input value={payForm.referenceNumber} onChange={(e) => setPayForm({ ...payForm, referenceNumber: e.target.value })} className="erp-input mt-1" />
            </div>
          </div>
          <div>
            <label className="text-xs font-bold text-slate-700">Notes</label>
            <input value={payForm.notes} onChange={(e) => setPayForm({ ...payForm, notes: e.target.value })} className="erp-input mt-1" />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setPayOpen(false)} className="erp-btn-secondary">Cancel</button>
            <button type="submit" disabled={saving} className="erp-btn-primary">Post Recovery</button>
          </div>
        </form>
      </ErpModal>

      {/* Opening Balance Modal */}
      <ErpModal open={obOpen} onClose={() => setObOpen(false)} title="Approve Farmer Opening Balance" size="md">
        <form onSubmit={handleOpeningBalance} className="space-y-3">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-xs font-bold text-slate-700">Direction *</label>
              <select value={obForm.direction} onChange={(e) => setObForm({ ...obForm, direction: e.target.value })} className="erp-input mt-1">
                <option value="DEBIT">DEBIT (Farmer Owes Shop)</option>
                <option value="CREDIT">CREDIT (Advance Balance)</option>
              </select>
            </div>
            <div>
              <label className="text-xs font-bold text-slate-700">Amount (₹) *</label>
              <input required type="number" min="0.01" step="0.01" value={obForm.amount} onChange={(e) => setObForm({ ...obForm, amount: e.target.value })} className="erp-input mt-1" />
            </div>
          </div>
          <div>
            <label className="text-xs font-bold text-slate-700">Approval Notes *</label>
            <input required value={obForm.notes} onChange={(e) => setObForm({ ...obForm, notes: e.target.value })} className="erp-input mt-1" />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setObOpen(false)} className="erp-btn-secondary">Cancel</button>
            <button type="submit" disabled={saving} className="erp-btn-primary">Post Opening Balance</button>
          </div>
        </form>
      </ErpModal>

      {/* Ledger Adjustment Modal */}
      <ErpModal open={adjOpen} onClose={() => setAdjOpen(false)} title="Authorized Ledger Adjustment" size="md">
        <div className="space-y-3">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-xs font-bold text-slate-700">Direction *</label>
              <select value={adjForm.direction} onChange={(e) => setAdjForm({ ...adjForm, direction: e.target.value })} className="erp-input mt-1">
                <option value="DEBIT">DEBIT (+ Outstanding)</option>
                <option value="CREDIT">CREDIT (- Outstanding)</option>
              </select>
            </div>
            <div>
              <label className="text-xs font-bold text-slate-700">Amount (₹) *</label>
              <input type="number" min="0.01" step="0.01" value={adjForm.amount} onChange={(e) => setAdjForm({ ...adjForm, amount: e.target.value })} className="erp-input mt-1" />
            </div>
          </div>
          <div>
            <label className="text-xs font-bold text-slate-700">Mandatory Reason *</label>
            <input value={adjForm.reason} onChange={(e) => setAdjForm({ ...adjForm, reason: e.target.value })} className="erp-input mt-1" />
          </div>
          <div>
            <label className="text-xs font-bold text-slate-700">Notes</label>
            <input value={adjForm.notes} onChange={(e) => setAdjForm({ ...adjForm, notes: e.target.value })} className="erp-input mt-1" />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setAdjOpen(false)} className="erp-btn-secondary">Cancel</button>
            <button type="button" disabled={!adjForm.amount || Number(adjForm.amount) <= 0 || !adjForm.reason.trim()} onClick={() => setAdjConfirmOpen(true)} className="erp-btn-primary">
              Review Adjustment
            </button>
          </div>
        </div>
      </ErpModal>

      <ErpConfirmDialog
        open={adjConfirmOpen}
        title="Confirm Audited Ledger Adjustment"
        description={`Post ${adjForm.direction} adjustment of ₹${adjForm.amount} with reason "${adjForm.reason}"? Posted ledger rows are immutable.`}
        confirmLabel="Post Adjustment"
        tone="danger"
        loading={saving}
        onConfirm={handleAdjustment}
        onCancel={() => setAdjConfirmOpen(false)}
      />

      {/* Safe Reminder Preview */}
      <ErpModal open={Boolean(msgPreview)} onClose={() => setMsgPreview(null)} title="Credit Reminder Preview (No-Send)" subtitle="dispatchMode: PREPARED_NO_SEND" size="md">
        {msgPreview && (
          <pre className="p-3 rounded bg-slate-900 text-slate-100 whitespace-pre-wrap font-mono text-xs">
            {msgPreview.whatsappText || msgPreview.smsText}
          </pre>
        )}
      </ErpModal>
    </div>
  );
};
