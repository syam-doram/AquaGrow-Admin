import React, { useEffect, useState } from 'react';
import { Ban, CheckCircle2, ExternalLink, History, RotateCcw, ShieldAlert } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { hasErpPermission, isFinancialRole } from '../rbac/erpPermissions';
import { shopErpApi } from '../services/shopErpApi';
import { formatDateDMY, formatDateTimeIST, formatErpError, formatINRFromPair } from '../utils/formatters';
import { emitSupplierPaymentsUpdated, supplierPaymentProofLabel } from '../utils/supplierPaymentHelpers';
import { ErpErrorBanner, ErpLoadingState, ErpModal, ErpStatusBadge } from './ErpUi';

export interface SupplierPaymentDetailModalProps {
  open: boolean;
  paymentId: string | null;
  onClose: () => void;
  onUpdated?: () => Promise<void> | void;
  onSelectPoId?: (poId: string) => void;
}

export const SupplierPaymentDetailModal: React.FC<SupplierPaymentDetailModalProps> = ({
  open,
  paymentId,
  onClose,
  onUpdated,
  onSelectPoId,
}) => {
  const { user } = useAuth();
  const isFinancial = isFinancialRole(user?.role, user?.backendRole);
  const canVerify =
    isFinancial &&
    (hasErpPermission(user?.role, 'purchases:payments:verify', user?.backendRole, user?.permissions) ||
      hasErpPermission(user?.role, 'purchases:rates:view', user?.backendRole, user?.permissions));
  const canReverse =
    isFinancial &&
    (hasErpPermission(user?.role, 'purchases:payments:reverse', user?.backendRole, user?.permissions) ||
      hasErpPermission(user?.role, 'purchases:rates:view', user?.backendRole, user?.permissions));

  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [data, setData] = useState<{ supplierPayment: any; linkedPurchaseOrders: any[]; auditHistory: any[] } | null>(null);

  const [actionMode, setActionMode] = useState<'none' | 'verify' | 'reject' | 'bounce' | 'reverse'>('none');
  const [reason, setReason] = useState('');

  const loadDetail = async () => {
    if (!paymentId) return;
    setLoading(true);
    setError(null);
    try {
      const res = await shopErpApi.getSupplierPaymentDetail(paymentId);
      setData(res);
    } catch (err) {
      setError(formatErpError(err));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (open && paymentId) {
      setActionMode('none');
      setReason('');
      void loadDetail();
    }
  }, [open, paymentId]);

  const sp = data?.supplierPayment;
  const linkedPos = data?.linkedPurchaseOrders || [];
  const audits = data?.auditHistory || [];

  const handleMutation = async (fn: () => Promise<any>) => {
    if (saving) return;
    setSaving(true);
    setError(null);
    try {
      await fn();
      setActionMode('none');
      setReason('');
      emitSupplierPaymentsUpdated({
        supplierId: sp?.supplierId?._id || sp?.supplierId,
        purchaseOrderId: sp?.purchaseOrderId,
      });
      await loadDetail();
      if (onUpdated) await onUpdated();
    } catch (err) {
      setError(formatErpError(err));
    } finally {
      setSaving(false);
    }
  };

  const vStatus = String(sp?.verificationStatus || 'VERIFIED');
  const isChequePending = sp?.method === 'Cheque' && sp?.chequeClearanceStatus === 'PENDING_CLEARANCE';

  return (
    <ErpModal
      open={open}
      onClose={() => { if (!saving) onClose(); }}
      title={`Complete Supplier Payment — ${sp?.paymentNumber || 'Transaction'}`}
      size="xl"
    >
      {loading ? (
        <ErpLoadingState message="Loading complete payment transaction..." />
      ) : (
        <div className="space-y-4 text-xs" data-testid="complete-payment-tx-modal">
          {error && <ErpErrorBanner message={error} onDismiss={() => setError(null)} />}

          {sp && (
            <>
              {/* Header Overview */}
              <div className="p-3.5 rounded-lg border border-slate-200 bg-slate-50 grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <p className="text-[10px] font-bold uppercase text-slate-500">Payment Reference & Date</p>
                  <p className="font-mono font-bold text-slate-900 text-sm">{sp.paymentNumber}</p>
                  <p className="text-slate-600 mt-0.5">{formatDateTimeIST(sp.paidAt || sp.createdAt)}</p>
                </div>
                <div>
                  <p className="text-[10px] font-bold uppercase text-slate-500">Supplier & Method</p>
                  <p className="font-bold text-slate-900">{sp.supplierId?.name || 'Supplier'}</p>
                  <p className="text-slate-600 mt-0.5">
                    {sp.method}
                    {sp.referenceNumber ? ` · Ref: ${sp.referenceNumber}` : ''}
                    {sp.chequeNumber ? ` · Cheque: ${sp.chequeNumber}` : ''}
                  </p>
                </div>
                <div className="sm:text-right">
                  <p className="text-[10px] font-bold uppercase text-slate-500">Total Transaction Amount</p>
                  <p className="font-mono font-extrabold text-blue-950 text-base">
                    {formatINRFromPair(sp.amountPaise, sp.amount)}
                  </p>
                  <div className="flex sm:justify-end gap-1.5 mt-1 flex-wrap">
                    <ErpStatusBadge status={vStatus} />
                    {sp.method === 'Cheque' && <ErpStatusBadge status={sp.chequeClearanceStatus || 'PENDING_CLEARANCE'} />}
                  </div>
                </div>
              </div>

              {/* Allocation Summary & Audit Attribution */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                <div className="p-2.5 rounded border border-emerald-200 bg-emerald-50/70">
                  <p className="text-[10px] font-bold uppercase text-emerald-700">Allocated to POs</p>
                  <p className="font-mono font-bold text-emerald-950 text-sm">{formatINRFromPair(sp.allocatedAmountPaise ?? 0)}</p>
                </div>
                <div className="p-2.5 rounded border border-blue-200 bg-blue-50/70">
                  <p className="text-[10px] font-bold uppercase text-blue-700">Unallocated Advance</p>
                  <p className="font-mono font-bold text-blue-950 text-sm">{formatINRFromPair(sp.unallocatedAmountPaise ?? 0)}</p>
                </div>
                <div className="p-2.5 rounded border border-slate-200 bg-white">
                  <p className="text-[10px] font-bold uppercase text-slate-500">Recorded By</p>
                  <p className="font-semibold text-slate-800 truncate">{sp.createdByName || sp.createdBy || '—'}</p>
                </div>
                <div className="p-2.5 rounded border border-slate-200 bg-white">
                  <p className="text-[10px] font-bold uppercase text-slate-500">Verified By</p>
                  <p className="font-semibold text-slate-800 truncate">
                    {sp.verifiedByName || sp.verifiedBy || (vStatus === 'PENDING_VERIFICATION' ? 'Pending Review' : '—')}
                  </p>
                </div>
              </div>

              {/* Reversal / Bounce / Rejection Banner */}
              {(sp.reversalReason || sp.rejectionReason || sp.chequeBounceReason) && (
                <div className="p-3 rounded-lg border border-rose-200 bg-rose-50 text-rose-950 space-y-1">
                  <p className="font-bold flex items-center gap-1.5">
                    <Ban size={14} className="text-rose-700" />
                    {sp.verificationStatus === 'REVERSED'
                      ? `Payment Reversed (${sp.reversalEntryRef || ''})`
                      : sp.chequeClearanceStatus === 'BOUNCED'
                        ? 'Cheque Bounced'
                        : 'Payment Rejected'}
                  </p>
                  <p>
                    <strong>Reason:</strong> {sp.reversalReason || sp.chequeBounceReason || sp.rejectionReason}
                  </p>
                  <p className="text-[11px] text-rose-800">
                    {sp.reversedAt ? `Reversed At: ${formatDateTimeIST(sp.reversedAt)}` : sp.rejectedAt ? `Rejected At: ${formatDateTimeIST(sp.rejectedAt)}` : ''}
                  </p>
                </div>
              )}

              {/* Proof & Notes */}
              {(sp.proofUrl || sp.proofName || supplierPaymentProofLabel(sp.proofType) || sp.notes) && (
                <div className="p-3 rounded border border-slate-200 bg-white flex flex-wrap items-center justify-between gap-2">
                  <div>
                    {sp.notes && (
                      <p className="text-slate-700">
                        <strong>Notes:</strong> {sp.notes}
                      </p>
                    )}
                    {(sp.proofUrl || sp.proofName || supplierPaymentProofLabel(sp.proofType)) && (
                      <p className="text-slate-600 mt-0.5">
                        <strong>Proof:</strong> {supplierPaymentProofLabel(sp.proofType) || 'Document'} {sp.proofName ? `· ${sp.proofName}` : ''}
                      </p>
                    )}
                  </div>
                  {sp.proofUrl && (
                    <a
                      href={sp.proofUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 font-bold text-blue-700 hover:underline"
                    >
                      Open Proof <ExternalLink size={12} />
                    </a>
                  )}
                </div>
              )}

              {/* Complete Multi-PO Allocation Breakdown */}
              <div>
                <h4 className="font-bold uppercase text-slate-600 mb-1.5">
                  PO Allocations Across Transaction ({(sp.poAllocations?.length || sp.requestedAllocations?.length || 0)})
                </h4>
                <div className="overflow-x-auto border border-slate-200 rounded-lg">
                  <table className="w-full text-left erp-table">
                    <thead>
                      <tr>
                        <th>Entry</th>
                        <th>Purchase Order</th>
                        <th className="text-right">Allocated Amount</th>
                        <th>Status</th>
                        <th>Notes / Action</th>
                      </tr>
                    </thead>
                    <tbody>
                      {(sp.poAllocations?.length ? sp.poAllocations : sp.requestedAllocations || []).map((alloc: any, idx: number) => {
                        const poObj = linkedPos.find((p) => String(p._id) === String(alloc.purchaseOrderId));
                        return (
                          <tr key={alloc.allocationEntryId || `${alloc.purchaseOrderId}-${idx}`}>
                            <td className="font-mono">{alloc.allocationEntryId || `REQ-${idx + 1}`}</td>
                            <td>
                              <span className="font-mono font-bold text-blue-900">
                                {alloc.poNumber || poObj?.poNumber || String(alloc.purchaseOrderId)}
                              </span>
                              {poObj?.orderDate && (
                                <span className="ml-2 text-[11px] text-slate-500">{formatDateDMY(poObj.orderDate)}</span>
                              )}
                            </td>
                            <td className="text-right font-mono font-bold">
                              {formatINRFromPair(alloc.allocatedAmountPaise, alloc.allocatedAmount)}
                            </td>
                            <td>
                              <ErpStatusBadge
                                status={alloc.status || (vStatus === 'PENDING_VERIFICATION' ? 'requested' : 'ACTIVE')}
                              />
                            </td>
                            <td className="flex items-center justify-between gap-2">
                              <span className="text-slate-600">{alloc.reversalReason || alloc.notes || '—'}</span>
                              {onSelectPoId && alloc.purchaseOrderId && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    onClose();
                                    onSelectPoId(String(alloc.purchaseOrderId));
                                  }}
                                  className="text-blue-700 font-bold hover:underline cursor-pointer shrink-0"
                                >
                                  Open PO
                                </button>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                      {(sp.poAllocations?.length || 0) === 0 && (sp.requestedAllocations?.length || 0) === 0 && (
                        <tr>
                          <td colSpan={5} className="text-center text-slate-500 py-3">
                            Unallocated supplier advance (no PO allocations assigned yet).
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Financial Verification / Cheque Clearance / Reversal Actions */}
              {(canVerify || canReverse) && !['REJECTED', 'REVERSED'].includes(vStatus) && (
                <div className="p-3 rounded-lg border border-slate-200 bg-slate-50 space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-bold text-slate-700 uppercase text-[11px]">Financial Controls</span>
                    <div className="flex flex-wrap items-center gap-2">
                      {canVerify && sp.method === 'Cheque' && sp.chequeClearanceStatus === 'PENDING_CLEARANCE' && (
                        <button
                          type="button"
                          disabled={saving}
                          onClick={() =>
                            handleMutation(() =>
                              shopErpApi.updateSupplierChequeStatus(sp._id, { chequeClearanceStatus: 'CLEARED' })
                            )
                          }
                          className="erp-btn-secondary text-xs py-1 px-2.5 border-emerald-300 text-emerald-800"
                        >
                          <CheckCircle2 size={13} /> Mark Cheque Cleared
                        </button>
                      )}
                      {canVerify && sp.method === 'Cheque' && sp.chequeClearanceStatus !== 'BOUNCED' && (
                        <button
                          type="button"
                          disabled={saving}
                          onClick={() => { setActionMode('bounce'); setReason(''); }}
                          className="erp-btn-secondary text-xs py-1 px-2.5 border-rose-300 text-rose-800"
                        >
                          <Ban size={13} /> Mark Cheque Bounced
                        </button>
                      )}
                      {canVerify && vStatus === 'PENDING_VERIFICATION' && (
                        <>
                          <button
                            type="button"
                            disabled={saving || isChequePending}
                            title={isChequePending ? 'Mark cheque as CLEARED first before verifying' : 'Verify and post payment to balances'}
                            onClick={() =>
                              handleMutation(() => shopErpApi.verifySupplierPayment(sp._id, {}))
                            }
                            className="erp-btn-primary text-xs py-1 px-2.5 disabled:opacity-45"
                          >
                            <CheckCircle2 size={13} /> Verify &amp; Post
                          </button>
                          <button
                            type="button"
                            disabled={saving}
                            onClick={() => { setActionMode('reject'); setReason(''); }}
                            className="erp-btn-secondary text-xs py-1 px-2.5 text-rose-700"
                          >
                            Reject
                          </button>
                        </>
                      )}
                      {canReverse && vStatus === 'VERIFIED' && (
                        <button
                          type="button"
                          disabled={saving}
                          onClick={() => { setActionMode('reverse'); setReason(''); }}
                          className="erp-btn-secondary text-xs py-1 px-2.5 border-rose-300 text-rose-800"
                        >
                          <RotateCcw size={13} /> Reverse Payment
                        </button>
                      )}
                    </div>
                  </div>

                  {isChequePending && vStatus === 'PENDING_VERIFICATION' && (
                    <p className="text-[11px] text-amber-800">
                      This Cheque is currently <strong>PENDING_CLEARANCE</strong>. Confirm bank clearance first before verifying &amp; posting.
                    </p>
                  )}

                  {actionMode !== 'none' && (
                    <div className="p-2.5 rounded bg-white border border-rose-200 space-y-2">
                      <label className="font-bold text-rose-900 flex items-center gap-1">
                        <ShieldAlert size={13} />
                        {actionMode === 'bounce'
                          ? 'Mandatory Cheque Bounce Reason *'
                          : actionMode === 'reject'
                            ? 'Mandatory Rejection Reason *'
                            : 'Mandatory Payment Reversal Reason *'}
                      </label>
                      <input
                        value={reason}
                        onChange={(e) => setReason(e.target.value)}
                        placeholder="Enter detailed audit reason..."
                        className="erp-input"
                      />
                      <div className="flex justify-end gap-2">
                        <button type="button" onClick={() => setActionMode('none')} className="erp-btn-secondary py-1 px-2 text-xs">
                          Cancel
                        </button>
                        <button
                          type="button"
                          disabled={saving || !reason.trim()}
                          onClick={() => {
                            if (actionMode === 'bounce') {
                              void handleMutation(() =>
                                shopErpApi.updateSupplierChequeStatus(sp._id, {
                                  chequeClearanceStatus: 'BOUNCED',
                                  chequeBounceReason: reason.trim(),
                                })
                              );
                            } else if (actionMode === 'reject') {
                              void handleMutation(() => shopErpApi.rejectSupplierPayment(sp._id, reason.trim()));
                            } else if (actionMode === 'reverse') {
                              void handleMutation(() => shopErpApi.reverseSupplierPayment(sp._id, reason.trim()));
                            }
                          }}
                          className="erp-btn-primary bg-rose-700 hover:bg-rose-800 text-xs py-1 px-2.5"
                        >
                          Confirm {actionMode === 'bounce' ? 'Bounce' : actionMode === 'reject' ? 'Rejection' : 'Reversal'}
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* Status Timeline & Audit History */}
              {((sp.statusHistory || []).length > 0 || audits.length > 0) && (
                <div className="border-t border-slate-200 pt-3 space-y-2">
                  <h4 className="font-bold uppercase text-slate-600 flex items-center gap-1.5">
                    <History size={13} /> Payment Lifecycle &amp; Audit History
                  </h4>
                  <div className="space-y-1 max-h-40 overflow-y-auto">
                    {(sp.statusHistory || []).map((st: any, idx: number) => (
                      <div key={idx} className="p-2 rounded bg-slate-50 border border-slate-200 flex justify-between gap-2 text-[11px]">
                        <span>
                          <strong className="font-mono">{st.action}</strong>{' '}
                          ({st.fromStatus || 'NEW'} → {st.toStatus})
                          {st.reason ? ` — ${st.reason}` : st.notes ? ` — ${st.notes}` : ''}
                        </span>
                        <span className="text-slate-500 shrink-0">
                          {st.actorName || st.actorId} · {formatDateTimeIST(st.timestamp)}
                        </span>
                      </div>
                    ))}
                    {audits.map((ev: any) => (
                      <div key={ev._id} className="p-2 rounded bg-white border border-slate-200 flex justify-between gap-2 text-[11px]">
                        <span>
                          <span className="font-mono font-semibold text-slate-700">{ev.action}</span>
                          {ev.reason ? ` — ${ev.reason}` : ''}
                        </span>
                        <span className="text-slate-500 shrink-0">{formatDateTimeIST(ev.createdAt)}</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      )}
    </ErpModal>
  );
};
