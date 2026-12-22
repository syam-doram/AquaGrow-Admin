import React, { useCallback, useEffect, useState } from 'react';
import { CheckCircle2, FileText, Plus, Printer, RotateCcw, ShieldAlert, XCircle } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { hasErpPermission, isFinancialRole } from '../rbac/erpPermissions';
import { shopErpApi } from '../services/shopErpApi';
import { formatDateDMY, formatErpError, formatINRFromPair, generateIdempotencyKey, getIstDateKey } from '../utils/formatters';
import { ErpErrorBanner, ErpModal, ErpPrintLetterhead, ErpStatusBadge, ErpSuccessBanner } from './ErpUi';

const CONDITION_GRADES = [
  { value: 'SEALED_SALEABLE', label: 'Sealed & Saleable (Restore to Original Batch)' },
  { value: 'OPENED', label: 'Opened Pack (Route to Quarantine)' },
  { value: 'DAMAGED', label: 'Damaged Pack / Product (Route to Quarantine)' },
  { value: 'EXPIRED', label: 'Expired Stock (Route to Quarantine)' },
  { value: 'BATCH_UNCERTAIN', label: 'Batch Uncertain / Missing (Route to Quarantine)' },
] as const;

export interface SaleReturnWorkflowSectionProps {
  farmerId?: string;
  cultureId?: string;
  invoiceId?: string;
  compactTitle?: string;
  onChanged?: () => void | Promise<void>;
}

export const SaleReturnWorkflowSection: React.FC<SaleReturnWorkflowSectionProps> = ({
  farmerId,
  cultureId,
  invoiceId,
  compactTitle,
  onChanged,
}) => {
  const { user } = useAuth();
  const isFinancial = isFinancialRole(user?.role, user?.backendRole);
  const canRequest =
    hasErpPermission(user?.role, 'sales:return:request', user?.backendRole) ||
    hasErpPermission(user?.role, 'sales:return', user?.backendRole);
  const canApprove = isFinancial && hasErpPermission(user?.role, 'sales:return:approve', user?.backendRole);

  const [returnsList, setReturnsList] = useState<any[]>([]);
  const [eligibleInvoices, setEligibleInvoices] = useState<any[]>([]);
  const [accounts, setAccounts] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const [reqOpen, setReqOpen] = useState(false);
  const [idemKey, setIdemKey] = useState('');
  const [selectedInvId, setSelectedInvId] = useState(invoiceId || '');
  const [returnDate, setReturnDate] = useState(getIstDateKey());
  const [refundMethod, setRefundMethod] = useState<'Credit Adjustment' | 'Cash' | 'UPI' | 'Bank'>('Credit Adjustment');
  const [reason, setReason] = useState('');
  const [lineDrafts, setLineDrafts] = useState<Record<string, { qty: string; grade: string }>>({});

  const [inspectTarget, setInspectTarget] = useState<any>(null);
  const [inspectGrades, setInspectGrades] = useState<Record<string, string>>({});
  const [inspectRefundMethod, setInspectRefundMethod] = useState<'Credit Adjustment' | 'Cash' | 'UPI' | 'Bank'>('Credit Adjustment');
  const [inspectAccountId, setInspectAccountId] = useState('');
  const [inspectNotes, setInspectNotes] = useState('');

  const [reasonAction, setReasonAction] = useState<{ mode: 'reject' | 'reverse'; item: any } | null>(null);
  const [actionReason, setActionReason] = useState('');
  const [creditNoteData, setCreditNoteData] = useState<any>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [retRes, accRes] = await Promise.allSettled([
        shopErpApi.listSaleReturns({
          ...(farmerId ? { farmerId } : {}),
          ...(cultureId ? { cultureId } : {}),
          ...(invoiceId ? { invoiceId } : {}),
        }),
        isFinancial ? shopErpApi.listFinanceAccounts() : Promise.resolve(null),
      ]);
      if (retRes.status === 'fulfilled') setReturnsList(Array.isArray(retRes.value) ? retRes.value : []);
      if (accRes.status === 'fulfilled' && accRes.value) {
        const list = Array.isArray(accRes.value) ? accRes.value : accRes.value?.accounts || accRes.value?.items || [];
        setAccounts(list.filter((a: any) => a.isActive !== false));
      }
    } catch (err) {
      setError(formatErpError(err));
    } finally {
      setLoading(false);
    }
  }, [farmerId, cultureId, invoiceId, isFinancial]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const openRequestModal = async () => {
    setError(null);
    setIdemKey(generateIdempotencyKey('sret'));
    setReturnDate(getIstDateKey());
    setReason('');
    try {
      const elig = await shopErpApi.getReturnEligibleInvoices({
        ...(farmerId ? { farmerId } : {}),
        ...(cultureId ? { cultureId } : {}),
        ...(invoiceId ? { invoiceId } : {}),
      });
      const list = (Array.isArray(elig) ? elig : []).filter((i: any) => i.hasReturnableItems);
      setEligibleInvoices(list);
      const firstId = invoiceId && list.some((x) => String(x._id) === invoiceId) ? invoiceId : list[0]?._id || '';
      setSelectedInvId(firstId);
      const chosenInv = list.find((x) => String(x._id) === firstId);
      setRefundMethod(chosenInv?.billingMode === 'cash' ? 'Cash' : 'Credit Adjustment');
      setLineDrafts({});
      setReqOpen(true);
    } catch (err) {
      setError(formatErpError(err));
    }
  };

  const selectedInvoice = eligibleInvoices.find((i) => String(i._id) === selectedInvId);

  const handleSubmitRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedInvoice || saving) return;
    const items = (selectedInvoice.items || [])
      .map((it: any) => {
        const d = lineDrafts[String(it.saleLineId || it.productId)];
        const qty = Number(d?.qty || 0);
        if (!Number.isFinite(qty) || qty <= 0) return null;
        return {
          productId: it.productId, saleLineId: it.saleLineId,
          quantity: qty,
          conditionGrade: d?.grade || 'SEALED_SALEABLE',
        };
      })
      .filter(Boolean);

    if (items.length === 0) {
      setError('Enter return quantity (> 0) for at least one eligible product.');
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const res = await shopErpApi.createSaleReturnRequest(
        selectedInvoice._id,
        {
          items,
          refundMethod,
          returnDate,
          reason: reason.trim(),
        },
        idemKey
      );
      setReqOpen(false);
      setSuccess(`Return request ${res.saleReturn?.returnNumber || ''} submitted as Pending Approval.`);
      await loadData();
      if (onChanged) await onChanged();
    } catch (err) {
      setError(formatErpError(err));
    } finally {
      setSaving(false);
    }
  };

  const openInspectModal = (ret: any) => {
    const map: Record<string, string> = {};
    for (const it of ret.items || []) {
      map[String(it.saleLineId || it.productId)] = it.conditionGrade || 'SEALED_SALEABLE';
    }
    setInspectGrades(map);
    setInspectRefundMethod(ret.refundMethod || 'Credit Adjustment');
    setInspectAccountId(accounts[0]?._id || '');
    setInspectNotes('');
    setInspectTarget(ret);
  };

  const handleApproveInspect = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!inspectTarget || saving) return;
    setSaving(true);
    setError(null);
    try {
      const inspectedItems = (inspectTarget.items || []).map((it: any) => ({
        productId: String(it.productId), saleLineId: it.saleLineId,
        conditionGrade: inspectGrades[String(it.saleLineId || it.productId)] || it.conditionGrade || 'SEALED_SALEABLE',
      }));
      await shopErpApi.approveSaleReturn(inspectTarget._id, {
        inspectedItems,
        refundMethod: inspectRefundMethod,
        financialAccountId: ['Cash', 'UPI', 'Bank'].includes(inspectRefundMethod) ? inspectAccountId || undefined : undefined,
        inspectionNotes: inspectNotes.trim() || undefined,
      });
      setInspectTarget(null);
      setSuccess(`Return ${inspectTarget.returnNumber} inspected & approved cleanly.`);
      await loadData();
      if (onChanged) await onChanged();
    } catch (err) {
      setError(formatErpError(err));
    } finally {
      setSaving(false);
    }
  };

  const handleReasonAction = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reasonAction || saving || !actionReason.trim()) return;
    setSaving(true);
    setError(null);
    try {
      if (reasonAction.mode === 'reject') {
        await shopErpApi.rejectSaleReturn(reasonAction.item._id, actionReason.trim());
        setSuccess(`Return request ${reasonAction.item.returnNumber} rejected.`);
      } else {
        await shopErpApi.reverseSaleReturn(reasonAction.item._id, actionReason.trim());
        setSuccess(`Approved return ${reasonAction.item.returnNumber} reversed with audit trail.`);
      }
      setReasonAction(null);
      setActionReason('');
      await loadData();
      if (onChanged) await onChanged();
    } catch (err) {
      setError(formatErpError(err));
    } finally {
      setSaving(false);
    }
  };

  const viewCreditNote = async (retId: string) => {
    try {
      const cn = await shopErpApi.getSaleReturnCreditNote(retId);
      setCreditNoteData(cn);
    } catch (err) {
      setError(formatErpError(err));
    }
  };

  const pendingCount = returnsList.filter(
    (r) => r.approvalStatus === 'PENDING_APPROVAL' || r.refundStatus === 'pending_approval'
  ).length;

  return (
    <div className="erp-card overflow-hidden">
      <div className="px-4 py-3 border-b border-slate-100 flex flex-wrap items-center justify-between gap-2 bg-slate-50/70">
        <div>
          <h3 className="text-xs font-bold uppercase text-slate-700 flex items-center gap-1.5">
            <RotateCcw size={14} className="text-amber-700" />
            {compactTitle || `Product Returns & Inspection Queue (${returnsList.length})`}
          </h3>
          {pendingCount > 0 && (
            <p className="text-[11px] text-amber-800 font-semibold">
              {pendingCount} return request(s) awaiting Financial Admin inspection &amp; approval.
            </p>
          )}
        </div>
        {canRequest && (
          <button
            type="button"
            data-testid="request-product-return-btn"
            onClick={() => void openRequestModal()}
            className="erp-btn-secondary text-xs py-1.5 px-2.5"
          >
            <Plus size={13} /> Initiate Product Return
          </button>
        )}
      </div>

      {error && <div className="p-3"><ErpErrorBanner message={error} onDismiss={() => setError(null)} /></div>}
      {success && <div className="p-3"><ErpSuccessBanner message={success} onDismiss={() => setSuccess(null)} /></div>}

      {loading ? (
        <p className="text-xs text-slate-500 p-5 text-center">Loading returns...</p>
      ) : returnsList.length === 0 ? (
        <p className="text-xs text-slate-500 p-5 text-center">No product returns recorded.</p>
      ) : (
        <div className="overflow-x-auto max-h-80">
          <table className="w-full text-left erp-table text-xs">
            <thead>
              <tr>
                <th>Return / CN #</th>
                <th>Date</th>
                <th>Invoice #</th>
                <th>Items &amp; Disposition</th>
                <th>Refund Mode</th>
                <th className="text-right">Credit / Refund</th>
                <th>Status</th>
                <th className="text-right">Actions</th>
              </tr>
            </thead>
            <tbody>
              {returnsList.map((r) => {
                const st = r.approvalStatus || (r.refundStatus === 'pending_approval' ? 'PENDING_APPROVAL' : r.refundStatus === 'rejected' ? 'REJECTED' : 'APPROVED');
                return (
                  <tr key={r._id}>
                    <td className="font-mono font-bold text-blue-900">
                      <div>{r.returnNumber}</div>
                      {r.creditNoteNumber && <div className="text-[10px] text-slate-500">{r.creditNoteNumber}</div>}
                    </td>
                    <td className="whitespace-nowrap">{formatDateDMY(r.returnDate || r.createdAt)}</td>
                    <td className="font-mono">{r.invoiceId?.invoiceNumber || '—'}</td>
                    <td>
                      {(r.items || []).map((it: any, idx: number) => (
                        <div key={idx} className="text-[11px]">
                          <strong>{it.productName}</strong> × {it.quantity}
                          <span className="ml-1 text-[10px] text-slate-500">
                            ({it.conditionGrade || it.condition}
                            {it.stockDisposition === 'QUARANTINED_NON_SALEABLE' ? ' → Quarantine' : it.stockDisposition === 'RESTOCK_ORIGINAL_BATCH' ? ' → Original Batch' : ''})
                          </span>
                        </div>
                      ))}
                    </td>
                    <td>
                      <div>{r.refundMethod}</div>
                      {Number(r.excessRefundPaise || 0) > 0 && (
                        <div className="text-[10px] font-bold text-blue-700">
                          Excess Payable: {formatINRFromPair(r.excessRefundPaise)}
                        </div>
                      )}
                      {r.cultureCompletedAtReturn && (
                        <span className="text-[10px] text-amber-800 font-semibold">Post-Closure Adj.</span>
                      )}
                    </td>
                    <td className="text-right font-bold font-mono">{formatINRFromPair(r.totalRefundPaise, r.totalRefund)}</td>
                    <td>
                      <ErpStatusBadge
                        status={st}
                        tone={st === 'APPROVED' ? 'green' : st === 'PENDING_APPROVAL' ? 'amber' : 'red'}
                      />
                    </td>
                    <td className="text-right whitespace-nowrap space-x-1">
                      {st === 'PENDING_APPROVAL' && canApprove && (
                        <>
                          <button
                            type="button"
                            onClick={() => openInspectModal(r)}
                            className="inline-flex items-center gap-1 px-2 py-1 rounded bg-emerald-600 text-white text-[10px] font-bold hover:bg-emerald-700"
                          >
                            <CheckCircle2 size={11} /> Inspect &amp; Approve
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setActionReason('');
                              setReasonAction({ mode: 'reject', item: r });
                            }}
                            className="inline-flex items-center gap-1 px-2 py-1 rounded bg-rose-100 text-rose-800 text-[10px] font-bold hover:bg-rose-200"
                          >
                            <XCircle size={11} /> Reject
                          </button>
                        </>
                      )}
                      {st === 'APPROVED' && (
                        <>
                          <button
                            type="button"
                            onClick={() => void viewCreditNote(r._id)}
                            className="inline-flex items-center gap-1 px-2 py-1 rounded bg-slate-100 text-slate-800 text-[10px] font-bold hover:bg-slate-200"
                          >
                            <FileText size={11} /> Credit Note
                          </button>
                          {canApprove && (
                            <button
                              type="button"
                              onClick={() => {
                                setActionReason('');
                                setReasonAction({ mode: 'reverse', item: r });
                              }}
                              className="inline-flex items-center gap-1 px-2 py-1 rounded bg-amber-100 text-amber-900 text-[10px] font-bold hover:bg-amber-200"
                            >
                              <RotateCcw size={11} /> Reverse
                            </button>
                          )}
                        </>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {/* Stage 1: Submit Return Request Modal */}
      <ErpModal open={reqOpen} onClose={() => setReqOpen(false)} title="Initiate Farmer Product Return Request" size="lg">
        {eligibleInvoices.length === 0 ? (
          <div className="p-4 text-xs text-slate-600 text-center">
            No invoices with remaining returnable quantities exist in this scope.
          </div>
        ) : (
          <form onSubmit={handleSubmitRequest} className="space-y-3 text-xs">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="font-bold text-slate-700 block mb-1">Original Invoice *</label>
                <select
                  value={selectedInvId}
                  onChange={(e) => {
                    const nextInv = eligibleInvoices.find((x) => String(x._id) === e.target.value);
                    setSelectedInvId(e.target.value);
                    setRefundMethod(nextInv?.billingMode === 'cash' ? 'Cash' : 'Credit Adjustment');
                    setLineDrafts({});
                  }}
                  className="erp-input"
                >
                  {eligibleInvoices.map((inv) => (
                    <option key={inv._id} value={inv._id}>
                      {inv.invoiceNumber} ({formatDateDMY(inv.createdAt)} · {inv.billingMode === 'cash' ? 'Cash' : 'Credit'})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="font-bold text-slate-700 block mb-1">Return Date *</label>
                <input type="date" required value={returnDate} onChange={(e) => setReturnDate(e.target.value)} className="erp-input" />
              </div>
              <div>
                <label className="font-bold text-slate-700 block mb-1">Proposed Settlement Method *</label>
                <select
                  value={refundMethod}
                  onChange={(e) => setRefundMethod(e.target.value as any)}
                  className="erp-input"
                >
                  <option value="Credit Adjustment">Credit Adjustment / Reduce Debt</option>
                  <option value="Cash">Cash Refund</option>
                  <option value="UPI">UPI Refund</option>
                  <option value="Bank">Bank Refund</option>
                </select>
              </div>
            </div>

            {selectedInvoice && (
              <div className="overflow-x-auto border border-slate-200 rounded-lg">
                <table className="w-full text-left erp-table text-xs">
                  <thead>
                    <tr>
                      <th>Product</th>
                      <th className="text-right">Billed / Rem.</th>
                      <th className="text-right">Hist. Rate</th>
                      <th>Return Qty *</th>
                      <th>Inspection Condition Grade *</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(selectedInvoice.items || []).map((it: any) => {
                      const pid = String(it.saleLineId || it.productId);
                      const cur = lineDrafts[pid] || { qty: '', grade: 'SEALED_SALEABLE' };
                      const rem = Number(it.remainingReturnableQuantity || 0);
                      return (
                        <tr key={pid}>
                          <td>
                            <strong>{it.productName}</strong>
                            {it.batchNumber && <div className="text-[10px] font-mono text-slate-500">Batch: {it.batchNumber}</div>}
                            {!it.isReturnable && <span className="text-[10px] text-rose-700 font-bold block">Non-Returnable</span>}
                          </td>
                          <td className="text-right font-mono">{it.billedQuantity} / <strong>{rem}</strong> {it.unit}</td>
                          <td className="text-right font-mono">{formatINRFromPair(it.unitPricePaise)}</td>
                          <td className="w-28">
                            <input
                              type="number"
                              min="0"
                              max={rem}
                              step="0.001"
                              disabled={!it.isReturnable || rem <= 0}
                              value={cur.qty}
                              onChange={(e) => setLineDrafts({ ...lineDrafts, [pid]: { ...cur, qty: e.target.value } })}
                              placeholder="0"
                              className="erp-input text-xs py-1"
                            />
                          </td>
                          <td>
                            <select
                              disabled={!it.isReturnable || rem <= 0}
                              value={cur.grade}
                              onChange={(e) => setLineDrafts({ ...lineDrafts, [pid]: { ...cur, grade: e.target.value } })}
                              className="erp-input text-xs py-1"
                            >
                              {CONDITION_GRADES.map((g) => (
                                <option key={g.value} value={g.value}>{g.label}</option>
                              ))}
                            </select>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}

            <div>
              <label className="font-bold text-slate-700 block mb-1">Return Reason *</label>
              <input
                required
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder="e.g. Excess unused sealed feed bags returned after final harvest"
                className="erp-input"
              />
            </div>

            <div className="p-2.5 rounded bg-amber-50 border border-amber-200 text-amber-900 flex items-center gap-2">
              <ShieldAlert size={14} />
              Return enters Pending Approval. Stock, batch, farmer credit, and Cash/Bank do not change until Financial Admin inspects and approves.
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setReqOpen(false)} className="erp-btn-secondary">Cancel</button>
              <button type="submit" disabled={saving} className="erp-btn-primary">
                {saving ? 'Submitting...' : 'Submit Return Request'}
              </button>
            </div>
          </form>
        )}
      </ErpModal>

      {/* Stage 2: Admin Inspection & Financial Approval Modal */}
      <ErpModal
        open={Boolean(inspectTarget)}
        onClose={() => setInspectTarget(null)}
        title={`Inspect & Approve Return — ${inspectTarget?.returnNumber || ''}`}
        size="lg"
      >
        {inspectTarget && (
          <form onSubmit={handleApproveInspect} className="space-y-3 text-xs">
            <div className="p-2.5 rounded bg-slate-50 border border-slate-200 flex flex-wrap justify-between gap-2">
              <span>Original Invoice: <strong className="font-mono">{inspectTarget.invoiceId?.invoiceNumber || '—'}</strong></span>
              <span>Historical Refund Value: <strong className="font-mono">{formatINRFromPair(inspectTarget.totalRefundPaise)}</strong></span>
            </div>
            <div className="overflow-x-auto border border-slate-200 rounded-lg">
              <table className="w-full text-left erp-table text-xs">
                <thead><tr><th>Product</th><th className="text-right">Qty</th><th>Verified Physical Condition &amp; Stock Action *</th></tr></thead>
                <tbody>
                  {(inspectTarget.items || []).map((it: any) => {
                    const pid = String(it.saleLineId || it.productId);
                    return (
                      <tr key={pid}>
                        <td><strong>{it.productName}</strong> {it.batchNumber ? `(${it.batchNumber})` : ''}</td>
                        <td className="text-right font-mono">{it.quantity} {it.unit}</td>
                        <td>
                          <select
                            value={inspectGrades[pid] || it.conditionGrade || 'SEALED_SALEABLE'}
                            onChange={(e) => setInspectGrades({ ...inspectGrades, [pid]: e.target.value })}
                            className="erp-input text-xs py-1"
                          >
                            {CONDITION_GRADES.map((g) => (
                              <option key={g.value} value={g.value}>{g.label}</option>
                            ))}
                          </select>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="font-bold text-slate-700 block mb-1">Confirmed Settlement Method *</label>
                <select value={inspectRefundMethod} onChange={(e) => setInspectRefundMethod(e.target.value as any)} className="erp-input">
                  <option value="Credit Adjustment">Credit Adjustment (Reduce Debt / Excess Payable)</option>
                  <option value="Cash">Immediate Cash Refund (Cash/Bank Outflow)</option>
                  <option value="UPI">UPI Refund (Cash/Bank Outflow)</option>
                  <option value="Bank">Bank Refund (Cash/Bank Outflow)</option>
                </select>
              </div>
              {['Cash', 'UPI', 'Bank'].includes(inspectRefundMethod) && (
                <div>
                  <label className="font-bold text-slate-700 block mb-1">Refund Account</label>
                  <select value={inspectAccountId} onChange={(e) => setInspectAccountId(e.target.value)} className="erp-input">
                    <option value="">Default Account for {inspectRefundMethod}</option>
                    {accounts.map((a) => (
                      <option key={a._id} value={a._id}>{a.accountName} — Bal: {formatINRFromPair(a.currentBalancePaise)}</option>
                    ))}
                  </select>
                </div>
              )}
            </div>
            <div>
              <label className="font-bold text-slate-700 block mb-1">Admin Inspection Notes</label>
              <input value={inspectNotes} onChange={(e) => setInspectNotes(e.target.value)} placeholder="Condition verified, seal intact / batch verified" className="erp-input" />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setInspectTarget(null)} className="erp-btn-secondary">Cancel</button>
              <button type="submit" disabled={saving} className="erp-btn-primary bg-emerald-700 border-emerald-700">
                {saving ? 'Approving...' : 'Approve Return & Post Credit Note'}
              </button>
            </div>
          </form>
        )}
      </ErpModal>

      {/* Reject / Reverse Reason Modal */}
      <ErpModal
        open={Boolean(reasonAction)}
        onClose={() => setReasonAction(null)}
        title={reasonAction ? `${reasonAction.mode === 'reject' ? 'Reject' : 'Reverse'} Return ${reasonAction.item.returnNumber}` : ''}
        size="md"
      >
        {reasonAction && (
          <form onSubmit={handleReasonAction} className="space-y-3 text-xs">
            <label className="font-bold text-slate-700 block">Mandatory Reason *</label>
            <textarea required rows={3} value={actionReason} onChange={(e) => setActionReason(e.target.value)} className="erp-input" placeholder="Enter audit reason..." />
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setReasonAction(null)} className="erp-btn-secondary">Cancel</button>
              <button type="submit" disabled={saving} className="erp-btn-primary">Confirm</button>
            </div>
          </form>
        )}
      </ErpModal>

      {/* Printable Credit Note Modal */}
      <ErpModal open={Boolean(creditNoteData)} onClose={() => setCreditNoteData(null)} title={`Credit Note — ${creditNoteData?.creditNoteNumber || ''}`} size="lg" printable>
        {creditNoteData && (
          <ErpPrintLetterhead
            documentTitle="SALES RETURN CREDIT NOTE"
            documentNumber={creditNoteData.creditNoteNumber}
            generatedAt={creditNoteData.generatedAt}
          >
            <div className="space-y-3 text-xs">
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 p-3 rounded bg-slate-50 border">
                <div><span className="text-slate-500 block">Return #:</span><strong>{creditNoteData.returnNumber}</strong></div>
                <div><span className="text-slate-500 block">Original Invoice #:</span><strong>{creditNoteData.invoiceNumber || '—'}</strong></div>
                <div><span className="text-slate-500 block">Return Date:</span><strong>{formatDateDMY(creditNoteData.returnDate)}</strong></div>
                <div><span className="text-slate-500 block">Settlement Mode:</span><strong>{creditNoteData.refundMethod}</strong></div>
              </div>
              <table className="erp-table">
                <thead>
                  <tr><th>Product</th><th>Condition &amp; Action</th><th className="text-right">Qty</th><th className="text-right">Taxable</th><th className="text-right">GST</th><th className="text-right">Credit Note Value</th></tr>
                </thead>
                <tbody>
                  {(creditNoteData.items || []).map((it: any, idx: number) => (
                    <tr key={idx}>
                      <td>{it.productName} {it.batchNumber ? `(${it.batchNumber})` : ''}</td>
                      <td>{it.conditionGrade || it.condition}</td>
                      <td className="text-right">{it.quantity} {it.unit}</td>
                      <td className="text-right">{formatINRFromPair(it.taxableAdjustmentPaise)}</td>
                      <td className="text-right">{formatINRFromPair(it.gstAdjustmentPaise)}</td>
                      <td className="text-right font-bold">{formatINRFromPair(it.refundAmountPaise)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <div className="flex justify-between items-center p-3 rounded bg-emerald-50 border border-emerald-200 font-bold">
                <span>Total Return Credit / Refund Value (incl. GST Reversal):</span>
                <span className="text-base text-emerald-900">{formatINRFromPair(creditNoteData.totalRefundPaise)}</span>
              </div>
              {Number(creditNoteData.excessRefundPaise || 0) > 0 && (
                <div className="p-2.5 rounded bg-blue-50 border border-blue-200 text-blue-900 font-semibold">
                  Post-Recovery Excess Credit Payable to Farmer: {formatINRFromPair(creditNoteData.excessRefundPaise)}
                </div>
              )}
              <div className="text-right pt-1 no-print">
                <button type="button" onClick={() => window.print()} className="erp-btn-secondary text-xs"><Printer size={13} /> Print Credit Note</button>
              </div>
            </div>
          </ErpPrintLetterhead>
        )}
      </ErpModal>
    </div>
  );
};
