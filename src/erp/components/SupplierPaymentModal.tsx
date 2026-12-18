import React, { useEffect, useMemo, useState } from 'react';
import { AlertTriangle, Banknote, CheckCircle2, Info, Lock, ShieldCheck } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { hasErpPermission, isFinancialRole } from '../rbac/erpPermissions';
import { shopErpApi } from '../services/shopErpApi';
import {
  formatDateDMY,
  formatErpError,
  formatINRFromPair,
  generateIdempotencyKey,
  getIstDateKey,
  paiseToRupees,
  rupeesToPaise,
} from '../utils/formatters';
import {
  computePoPaymentPreview,
  emitSupplierPaymentsUpdated,
  type PaymentProofType,
  type SupplierPaymentMethod,
  validateSupplierPaymentSubmission,
} from '../utils/supplierPaymentHelpers';
import { ErpErrorBanner, ErpModal, ErpStatusBadge } from './ErpUi';

export interface SupplierPaymentPoContext {
  purchaseOrderId: string;
  poNumber: string;
  supplierId: string;
  supplierName: string;
  supplierCode?: string;
  confirmedPayablePaise?: number;
  verifiedPaidPaise?: number;
  remainingPayablePaise?: number;
  pendingVerificationAmountPaise?: number;
  paymentDueDate?: string | Date | null;
  isOverdue?: boolean;
  overdueDays?: number;
}

export interface SupplierPaymentSupplierContext {
  supplierId: string;
  supplierName: string;
  supplierCode?: string;
  outstandingPayablePaise?: number;
  unallocatedAdvancePaise?: number;
  purchaseOrders?: any[];
}

export interface SupplierPaymentModalProps {
  open: boolean;
  onClose: () => void;
  poContext?: SupplierPaymentPoContext | null;
  supplierContext?: SupplierPaymentSupplierContext | null;
  onSuccess?: (result: any) => Promise<void> | void;
}

export const SupplierPaymentModal: React.FC<SupplierPaymentModalProps> = ({
  open,
  onClose,
  poContext,
  supplierContext,
  onSuccess,
}) => {
  const { user } = useAuth();
  const isFinancial = isFinancialRole(user?.role, user?.backendRole);
  const canVerify =
    isFinancial &&
    (hasErpPermission(user?.role, 'purchases:payments:verify', user?.backendRole, user?.permissions) ||
      hasErpPermission(user?.role, 'purchases:rates:view', user?.backendRole, user?.permissions));
  const canSubmit = hasErpPermission(user?.role, 'purchases:payments:submit', user?.backendRole, user?.permissions);

  const isPoMode = Boolean(poContext);
  const supplierId = poContext?.supplierId || supplierContext?.supplierId || '';
  const supplierName = poContext?.supplierName || supplierContext?.supplierName || 'Supplier';

  const [idemKey, setIdemKey] = useState('');
  const [amount, setAmount] = useState('');
  const [paidAt, setPaidAt] = useState(getIstDateKey());
  const [method, setMethod] = useState<SupplierPaymentMethod>('Bank');
  const [financialAccountId, setFinancialAccountId] = useState('');
  const [financeAccounts, setFinanceAccounts] = useState<any[]>([]);
  const [referenceNumber, setReferenceNumber] = useState('');
  const [chequeNumber, setChequeNumber] = useState('');
  const [chequeDate, setChequeDate] = useState(getIstDateKey());
  const [chequeBankName, setChequeBankName] = useState('');
  const [chequeClearedImmediate, setChequeClearedImmediate] = useState(false);
  const [proofType, setProofType] = useState<PaymentProofType>('NONE');
  const [proofName, setProofName] = useState('');
  const [proofUrl, setProofUrl] = useState('');
  const [notes, setNotes] = useState('');
  const [allowAdvanceOnExcess, setAllowAdvanceOnExcess] = useState(false);
  const [submitForVerificationOnly, setSubmitForVerificationOnly] = useState(false);

  // Supplier-level allocation controls (used when opened from Supplier Profile)
  const [supStrategy, setSupStrategy] = useState<'fifo' | 'single_po' | 'manual_multi_po' | 'advance'>('fifo');
  const [selectedSupPoId, setSelectedSupPoId] = useState('');
  const [manualMap, setManualMap] = useState<Record<string, string>>({});

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmStep, setConfirmStep] = useState(false);

  useEffect(() => {
    if (!open) return;
    setIdemKey(generateIdempotencyKey('spay'));
    setPaidAt(getIstDateKey());
    setMethod('Bank');
    setFinancialAccountId('');
    setReferenceNumber('');
    if (isFinancial) {
      shopErpApi.listFinanceAccounts().then((r) => setFinanceAccounts(r?.accounts || [])).catch(() => {});
    }
    setChequeNumber('');
    setChequeDate(getIstDateKey());
    setChequeBankName('');
    setChequeClearedImmediate(false);
    setProofType('NONE');
    setProofName('');
    setProofUrl('');
    setNotes('');
    setAllowAdvanceOnExcess(false);
    setSubmitForVerificationOnly(!canVerify);
    setError(null);
    setConfirmStep(false);

    if (poContext) {
      const remP = Math.max(0, Number(poContext.remainingPayablePaise || 0));
      setAmount(isFinancial && remP > 0 ? String(paiseToRupees(remP)) : '');
    } else {
      setAmount('');
      setSupStrategy('fifo');
      const openPos = (supplierContext?.purchaseOrders || []).filter(
        (p) => Number(p.balancePaise ?? p.remainingPayablePaise ?? 0) > 0 && String(p.status).toUpperCase() !== 'CANCELLED'
      );
      setSelectedSupPoId(openPos[0]?._id || '');
      setManualMap({});
    }
  }, [open, poContext, supplierContext, isFinancial, canVerify]);

  const poRemainingPaise = Math.max(0, Number(poContext?.remainingPayablePaise || 0));

  const poPreview = useMemo(() => {
    if (!isPoMode) return null;
    return computePoPaymentPreview({
      remainingPayablePaise: poRemainingPaise,
      enteredRupees: amount,
      allowAdvanceOnExcess,
      isFinancialUser: isFinancial,
    });
  }, [isPoMode, poRemainingPaise, amount, allowAdvanceOnExcess, isFinancial]);

  const openSupplierPos = useMemo(
    () =>
      (supplierContext?.purchaseOrders || []).filter(
        (p) => Number(p.balancePaise ?? p.remainingPayablePaise ?? 0) > 0 && String(p.status).toUpperCase() !== 'CANCELLED'
      ),
    [supplierContext]
  );

  const manualAllocList = useMemo(() => {
    return Object.entries(manualMap)
      .map(([pid, val]) => ({ purchaseOrderId: pid, amountPaise: rupeesToPaise(val), amount: rupeesToPaise(val) / 100 }))
      .filter((x) => x.amountPaise > 0);
  }, [manualMap]);

  const supplierValidationError = useMemo(() => {
    if (isPoMode) return null;
    const amtP = rupeesToPaise(amount);
    if (amtP <= 0) return 'Enter a valid positive payment amount.';
    if (supStrategy === 'single_po' && !selectedSupPoId) return 'Select a target Purchase Order.';
    if (supStrategy === 'single_po' && isFinancial && selectedSupPoId) {
      const target = openSupplierPos.find((p) => String(p._id) === String(selectedSupPoId));
      const rem = Number(target?.balancePaise ?? target?.remainingPayablePaise ?? 0);
      if (amtP > rem && !allowAdvanceOnExcess) {
        return 'Amount exceeds selected PO remaining payable. Reduce amount or enable Supplier Advance for excess.';
      }
    }
    if (supStrategy === 'manual_multi_po') {
      if (manualAllocList.length === 0) return 'Enter allocation amount for at least one open Purchase Order.';
      const allocSum = manualAllocList.reduce((s, a) => s + a.amountPaise, 0);
      if (allocSum > amtP) return 'Total PO allocations exceed the entered payment amount.';
      if (allocSum < amtP && !allowAdvanceOnExcess) {
        return 'Unallocated remainder exists. Match allocation sum to payment amount or opt in to Supplier Advance.';
      }
      for (const a of manualAllocList) {
        const po = openSupplierPos.find((p) => String(p._id) === a.purchaseOrderId);
        const rem = Number(po?.balancePaise ?? po?.remainingPayablePaise ?? 0);
        if (a.amountPaise > rem) {
          return `Allocation for ${po?.poNumber || 'PO'} exceeds its remaining payable.`;
        }
      }
    }
    return null;
  }, [isPoMode, amount, supStrategy, selectedSupPoId, openSupplierPos, isFinancial, allowAdvanceOnExcess, manualAllocList]);

  const formValidationError = useMemo(
    () =>
      validateSupplierPaymentSubmission({
        amount,
        paidAt,
        method,
        chequeNumber,
        previewError: isPoMode ? poPreview?.error : supplierValidationError,
      }),
    [amount, paidAt, method, chequeNumber, isPoMode, poPreview?.error, supplierValidationError]
  );

  const handleReviewSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (formValidationError) {
      setError(formValidationError);
      return;
    }
    setError(null);
    setConfirmStep(true);
  };

  const executePost = async () => {
    if (submitting || !supplierId) return;
    setSubmitting(true);
    setError(null);
    try {
      const basePayload: Record<string, any> = {
        amount: rupeesToPaise(amount) / 100,
        method,
        ...(financialAccountId ? { financialAccountId } : {}),
        paidAt,
        referenceNumber: referenceNumber.trim() || undefined,
        notes: notes.trim() || undefined,
        proofType,
        proofName: proofName.trim() || undefined,
        proofUrl: proofUrl.trim() || undefined,
        allowAdvanceOnExcess: isFinancial ? allowAdvanceOnExcess : false,
        submitForVerification: !canVerify || submitForVerificationOnly,
        ...(method === 'Cheque'
          ? {
              chequeNumber: chequeNumber.trim(),
              chequeDate: chequeDate || undefined,
              chequeBankName: chequeBankName.trim() || undefined,
              chequeClearedImmediate: canVerify && !submitForVerificationOnly ? chequeClearedImmediate : false,
            }
          : {}),
      };

      let result: any;
      if (isPoMode && poContext) {
        result = await shopErpApi.recordPOPayment(
          poContext.purchaseOrderId,
          {
            ...basePayload,
            allocationMode: poRemainingPaise === 0 && allowAdvanceOnExcess ? 'advance' : 'single_po',
          },
          idemKey
        );
      } else {
        result = await shopErpApi.recordSupplierPayment(
          supplierId,
          {
            ...basePayload,
            allocationMode:
              supStrategy === 'fifo'
                ? 'fifo'
                : supStrategy === 'single_po'
                  ? 'single_po'
                  : supStrategy === 'manual_multi_po'
                    ? 'manual_multi_po'
                    : 'advance',
            autoAllocateFifo: supStrategy === 'fifo',
            purchaseOrderId: supStrategy === 'single_po' ? selectedSupPoId : undefined,
            poAllocations:
              supStrategy === 'manual_multi_po'
                ? manualAllocList.map((m) => ({ purchaseOrderId: m.purchaseOrderId, amount: m.amount }))
                : undefined,
          },
          idemKey
        );
      }

      emitSupplierPaymentsUpdated({ supplierId, purchaseOrderId: poContext?.purchaseOrderId });
      setConfirmStep(false);
      onClose();
      if (onSuccess) await onSuccess(result);
    } catch (err) {
      setError(formatErpError(err));
      setConfirmStep(false);
    } finally {
      setSubmitting(false);
    }
  };

  if (!canSubmit && !canVerify) {
    return (
      <ErpModal open={open} onClose={onClose} title="Supplier Payment Restricted" size="md">
        <div className="p-4 rounded-lg bg-amber-50 border border-amber-200 text-xs text-amber-900 flex items-start gap-2">
          <Lock size={16} className="shrink-0 mt-0.5 text-amber-700" />
          <span>You do not have permission to record or submit supplier payments.</span>
        </div>
      </ErpModal>
    );
  }

  return (
    <ErpModal
      open={open}
      onClose={() => { if (!submitting) onClose(); }}
      title={
        isPoMode
          ? `${canVerify ? 'Record Supplier Payment' : 'Submit Supplier Payment'} — ${poContext?.poNumber}`
          : `${canVerify ? 'Record Supplier Payment' : 'Submit Supplier Payment'} — ${supplierName}`
      }
      size="lg"
    >
      <form onSubmit={handleReviewSubmit} className="space-y-4 text-xs" data-testid="supplier-payment-modal-form">
        {error && <ErpErrorBanner message={error} onDismiss={() => setError(null)} />}

        {/* Preselected Supplier & PO Banner */}
        <div className="p-3 rounded-lg border border-blue-200 bg-blue-50/70 grid grid-cols-1 sm:grid-cols-2 gap-2">
          <div>
            <p className="text-[10px] font-bold uppercase text-blue-700">Supplier (Locked)</p>
            <p className="font-bold text-blue-950 text-sm">{supplierName}</p>
            {(poContext?.supplierCode || supplierContext?.supplierCode) && (
              <p className="text-[11px] font-mono text-blue-800">{poContext?.supplierCode || supplierContext?.supplierCode}</p>
            )}
          </div>
          {isPoMode && poContext ? (
            <div className="sm:text-right">
              <p className="text-[10px] font-bold uppercase text-blue-700">Target Purchase Order</p>
              <p className="font-mono font-bold text-blue-950 text-sm">{poContext.poNumber}</p>
              {isFinancial && poContext.paymentDueDate && (
                <p className="text-[11px] text-slate-700 mt-0.5">
                  Due: {formatDateDMY(poContext.paymentDueDate)}
                  {poContext.isOverdue && (
                    <span className="ml-1.5 px-1.5 py-0.5 rounded bg-rose-100 text-rose-800 font-bold">
                      Overdue {poContext.overdueDays ? `${poContext.overdueDays}d` : ''}
                    </span>
                  )}
                </p>
              )}
            </div>
          ) : (
            <div className="sm:text-right">
              <p className="text-[10px] font-bold uppercase text-blue-700">Supplier Balance</p>
              {isFinancial ? (
                <>
                  <p className="font-bold text-rose-800 text-sm">
                    {formatINRFromPair(supplierContext?.outstandingPayablePaise)} Due
                  </p>
                  {(supplierContext?.unallocatedAdvancePaise || 0) > 0 && (
                    <p className="text-[11px] text-emerald-700 font-semibold">
                      Unallocated Advance: {formatINRFromPair(supplierContext?.unallocatedAdvancePaise)}
                    </p>
                  )}
                </>
              ) : (
                <p className="text-[11px] text-slate-600">Confidential balance hidden</p>
              )}
            </div>
          )}
        </div>

        {/* Non-financial staff notice OR financial PO payable cards */}
        {!isFinancial ? (
          <div className="p-3 rounded-lg border border-amber-200 bg-amber-50 text-amber-950 flex items-start gap-2">
            <ShieldCheck size={16} className="shrink-0 text-amber-700 mt-0.5" />
            <div>
              <p className="font-bold">Staff Submission Mode (Pending Financial Verification)</p>
              <p className="text-[11px] text-amber-900 mt-0.5">
                This entry will be recorded as <span className="font-mono font-bold">PENDING_VERIFICATION</span> and will not reduce supplier payable until reviewed and verified by Finance Admin or Owner.
              </p>
            </div>
          </div>
        ) : isPoMode && poContext ? (
          <div className="grid grid-cols-3 gap-2.5" data-testid="po-payment-summary-strip">
            <div className="p-2.5 rounded-lg border border-slate-200 bg-slate-50">
              <p className="text-[10px] font-bold uppercase text-slate-500">Confirmed Payable</p>
              <p className="font-mono font-bold text-slate-900 text-sm mt-0.5">
                {formatINRFromPair(poContext.confirmedPayablePaise ?? 0)}
              </p>
            </div>
            <div className="p-2.5 rounded-lg border border-emerald-200 bg-emerald-50/70">
              <p className="text-[10px] font-bold uppercase text-emerald-700">Previously Verified</p>
              <p className="font-mono font-bold text-emerald-900 text-sm mt-0.5">
                {formatINRFromPair(poContext.verifiedPaidPaise ?? 0)}
              </p>
            </div>
            <div className="p-2.5 rounded-lg border border-rose-200 bg-rose-50/70">
              <p className="text-[10px] font-bold uppercase text-rose-700">Remaining Payable</p>
              <p className="font-mono font-extrabold text-rose-900 text-sm mt-0.5" data-testid="modal-remaining-before">
                {formatINRFromPair(poRemainingPaise)}
              </p>
              {(poContext.pendingVerificationAmountPaise || 0) > 0 && (
                <p className="text-[10px] text-amber-800 font-semibold mt-0.5">
                  +{formatINRFromPair(poContext.pendingVerificationAmountPaise)} pending verification
                </p>
              )}
            </div>
          </div>
        ) : null}

        {/* Amount + Quick Partial / Full Controls + Payment Date */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <div className="flex items-center justify-between">
              <label className="font-bold text-slate-700">Payment Amount (₹) *</label>
              {isPoMode && isFinancial && poRemainingPaise > 0 && (
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setAmount(String(paiseToRupees(Math.round(poRemainingPaise / 2))))}
                    className="px-1.5 py-0.5 rounded bg-slate-100 hover:bg-slate-200 text-[10px] font-bold text-slate-700 cursor-pointer"
                  >
                    50%
                  </button>
                  <button
                    type="button"
                    onClick={() => setAmount(String(paiseToRupees(poRemainingPaise)))}
                    className="px-1.5 py-0.5 rounded bg-blue-100 hover:bg-blue-200 text-[10px] font-bold text-blue-800 cursor-pointer"
                  >
                    Full Due
                  </button>
                </div>
              )}
            </div>
            <input
              type="number"
              min="0.01"
              step="0.01"
              required
              data-testid="payment-amount-input"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              placeholder="0.00"
              className="erp-input mt-1 font-mono font-bold text-sm"
            />
          </div>
          <div>
            <label className="font-bold text-slate-700">Actual Payment Date *</label>
            <input
              type="date"
              required
              value={paidAt}
              onChange={(e) => setPaidAt(e.target.value)}
              className="erp-input mt-1"
            />
          </div>
        </div>

        {/* Supplier-level Allocation Strategy (only when opened from Supplier Profile) */}
        {!isPoMode && (
          <div className="p-3 rounded-lg border border-slate-200 bg-slate-50 space-y-2.5">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="font-bold text-slate-700">Allocation Strategy</label>
                <select value={supStrategy} onChange={(e) => setSupStrategy(e.target.value as any)} className="erp-input mt-1">
                  <option value="fifo">Auto-Allocate FIFO Across Open POs</option>
                  <option value="single_po">Specific Purchase Order</option>
                  <option value="manual_multi_po">Manual Multi-PO Split</option>
                  <option value="advance">Park as Unallocated Supplier Advance</option>
                </select>
              </div>
              {supStrategy === 'single_po' && (
                <div>
                  <label className="font-bold text-slate-700">Target Purchase Order *</label>
                  <select value={selectedSupPoId} onChange={(e) => setSelectedSupPoId(e.target.value)} className="erp-input mt-1">
                    <option value="">-- Select Open PO --</option>
                    {openSupplierPos.map((po: any) => (
                      <option key={po._id} value={po._id}>
                        {po.poNumber} (Rem: {formatINRFromPair(po.balancePaise ?? po.remainingPayablePaise)})
                      </option>
                    ))}
                  </select>
                </div>
              )}
            </div>

            {supStrategy === 'manual_multi_po' && (
              <div className="space-y-1.5">
                <p className="font-bold text-slate-600 text-[11px]">Allocate Payment Across Open POs:</p>
                {openSupplierPos.length === 0 ? (
                  <p className="text-slate-500 italic">No open POs with remaining payable. Switch strategy to Supplier Advance.</p>
                ) : (
                  <div className="max-h-40 overflow-y-auto space-y-1.5">
                    {openSupplierPos.map((po: any) => (
                      <div key={po._id} className="flex items-center justify-between gap-2 p-2 rounded bg-white border border-slate-200">
                        <div>
                          <span className="font-mono font-bold text-slate-900">{po.poNumber}</span>
                          <span className="ml-2 text-slate-500">Rem: {formatINRFromPair(po.balancePaise ?? po.remainingPayablePaise)}</span>
                        </div>
                        <input
                          type="number"
                          min="0"
                          step="0.01"
                          value={manualMap[po._id] || ''}
                          onChange={(e) => setManualMap((p) => ({ ...p, [po._id]: e.target.value }))}
                          placeholder="0.00"
                          className="erp-input w-28 text-right font-mono py-1"
                        />
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {/* Payment Method & UTR / Transaction Reference */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="font-bold text-slate-700">Payment Method *</label>
            <select
              data-testid="payment-method-select"
              value={method}
              onChange={(e) => setMethod(e.target.value as SupplierPaymentMethod)}
              className="erp-input mt-1"
            >
              <option value="Bank">Bank Transfer (NEFT / RTGS / IMPS)</option>
              <option value="UPI">UPI</option>
              <option value="Cash">Cash</option>
              <option value="Cheque">Cheque</option>
            </select>
          </div>
          <div>
            <label className="font-bold text-slate-700">
              {method === 'Cash' ? 'Voucher / Receipt Ref' : 'UTR / Transaction Reference'}
            </label>
            <input
              data-testid="payment-utr-input"
              value={referenceNumber}
              onChange={(e) => setReferenceNumber(e.target.value)}
              placeholder={method === 'UPI' ? 'UTR / UPI Ref #' : method === 'Bank' ? 'NEFT / RTGS / IMPS Ref #' : 'Optional ref'}
              className="erp-input mt-1 font-mono"
            />
          </div>
          {isFinancial && financeAccounts.length > 0 && (
            <div className="sm:col-span-2">
              <label className="font-bold text-slate-700">Pay From Financial Account (Optional)</label>
              <select
                value={financialAccountId}
                onChange={(e) => setFinancialAccountId(e.target.value)}
                className="erp-input mt-1"
              >
                <option value="">Auto-select default account for {method}</option>
                {financeAccounts.filter((a) => a.isActive !== false).map((a) => (
                  <option key={a._id} value={a._id}>
                    {a.accountName} ({formatINRFromPair(a.currentBalancePaise)})
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>

        {/* Cheque Details (when method === 'Cheque') */}
        {method === 'Cheque' && (
          <div className="p-3 rounded-lg border border-amber-200 bg-amber-50/60 space-y-2.5" data-testid="cheque-details-section">
            <p className="font-bold text-amber-950">Cheque Details</p>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              <div>
                <label className="font-semibold text-slate-700">Cheque Number *</label>
                <input
                  required
                  value={chequeNumber}
                  onChange={(e) => setChequeNumber(e.target.value)}
                  className="erp-input mt-1 font-mono"
                  placeholder="CHQ-000123"
                />
              </div>
              <div>
                <label className="font-semibold text-slate-700">Cheque Date</label>
                <input
                  type="date"
                  value={chequeDate}
                  onChange={(e) => setChequeDate(e.target.value)}
                  className="erp-input mt-1"
                />
              </div>
              <div>
                <label className="font-semibold text-slate-700">Issuing Bank</label>
                <input
                  value={chequeBankName}
                  onChange={(e) => setChequeBankName(e.target.value)}
                  className="erp-input mt-1"
                  placeholder="e.g. SBI / HDFC"
                />
              </div>
            </div>
            {canVerify && !submitForVerificationOnly ? (
              <label className="flex items-center gap-2 cursor-pointer text-slate-800 pt-1">
                <input
                  type="checkbox"
                  checked={chequeClearedImmediate}
                  onChange={(e) => setChequeClearedImmediate(e.target.checked)}
                />
                <span>
                  Cheque already <strong>CLEARED</strong> in bank statement (if unchecked, stays{' '}
                  <span className="font-mono font-bold">PENDING_CLEARANCE</span> and does not reduce payable yet)
                </span>
              </label>
            ) : (
              <p className="text-[11px] text-amber-900">
                Uncleared cheques are recorded as <strong>PENDING_CLEARANCE</strong> and will never reduce confirmed payable until bank clearance is verified.
              </p>
            )}
          </div>
        )}

        {/* Payment Proof & Notes */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div>
            <label className="font-bold text-slate-700">Proof Type</label>
            <select value={proofType} onChange={(e) => setProofType(e.target.value as PaymentProofType)} className="erp-input mt-1">
              <option value="NONE">None</option>
              <option value="UTR">UTR / Bank Advice</option>
              <option value="UPI_SCREENSHOT">UPI Screenshot</option>
              <option value="BANK_STATEMENT">Bank Statement</option>
              <option value="RECEIPT">Cash Receipt</option>
              <option value="CHEQUE_COPY">Cheque Copy</option>
              <option value="OTHER">Other Document</option>
            </select>
          </div>
          <div>
            <label className="font-bold text-slate-700">Proof Label / Slip #</label>
            <input
              value={proofName}
              onChange={(e) => setProofName(e.target.value)}
              placeholder="e.g. HDFC-advice.pdf"
              className="erp-input mt-1"
            />
          </div>
          <div>
            <label className="font-bold text-slate-700">Proof Attachment URL</label>
            <input
              value={proofUrl}
              onChange={(e) => setProofUrl(e.target.value)}
              placeholder="https://..."
              className="erp-input mt-1"
            />
          </div>
        </div>

        <div>
          <label className="font-bold text-slate-700">Notes</label>
          <input
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Optional remarks for audit trail & ledger"
            className="erp-input mt-1"
          />
        </div>

        {/* Financial-Only Controls: Explicit Advance Toggle, Hold as Pending Verification & After-Payment Preview */}
        {isFinancial && (
          <div className="space-y-2.5 pt-1">
            <div className="flex flex-wrap items-center gap-4">
              <label className="flex items-center gap-1.5 cursor-pointer text-slate-800">
                <input
                  type="checkbox"
                  data-testid="allow-advance-checkbox"
                  checked={allowAdvanceOnExcess}
                  onChange={(e) => setAllowAdvanceOnExcess(e.target.checked)}
                />
                <span>Allow excess amount as explicit <strong>Supplier Advance</strong> (never silently over-allocates PO)</span>
              </label>
              {canVerify && (
                <label className="flex items-center gap-1.5 cursor-pointer text-slate-700">
                  <input
                    type="checkbox"
                    checked={submitForVerificationOnly}
                    onChange={(e) => setSubmitForVerificationOnly(e.target.checked)}
                  />
                  <span>Save as <strong>Pending Verification</strong> instead of immediate posting</span>
                </label>
              )}
            </div>

            {isPoMode && poPreview && (
              <div
                className={`p-3 rounded-lg border text-xs ${
                  poPreview.exceedsRemainingWithoutAdvance
                    ? 'bg-rose-50 border-rose-200 text-rose-900'
                    : 'bg-emerald-50/70 border-emerald-200 text-emerald-950'
                }`}
                data-testid="po-payment-preview-box"
              >
                {poPreview.exceedsRemainingWithoutAdvance ? (
                  <div className="flex items-start gap-2">
                    <AlertTriangle size={15} className="shrink-0 mt-0.5 text-rose-700" />
                    <span>{poPreview.error}</span>
                  </div>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                    <div>
                      <p className="text-[10px] font-bold uppercase text-emerald-700">Applied to This PO</p>
                      <p className="font-mono font-bold text-sm">
                        {formatINRFromPair(poPreview.allocatedToPoPreviewPaise)}
                      </p>
                    </div>
                    <div>
                      <p className="text-[10px] font-bold uppercase text-slate-600">Remaining PO Payable After</p>
                      <p className="font-mono font-extrabold text-sm" data-testid="modal-remaining-after">
                        {method === 'Cheque' && !chequeClearedImmediate
                          ? `${formatINRFromPair(poRemainingPaise)} (until cleared)`
                          : submitForVerificationOnly
                            ? `${formatINRFromPair(poRemainingPaise)} (pending verify)`
                            : formatINRFromPair(poPreview.remainingAfterPaise)}
                      </p>
                    </div>
                    <div>
                      <p className="text-[10px] font-bold uppercase text-blue-700">Supplier Advance Created</p>
                      <p className="font-mono font-bold text-sm">
                        {formatINRFromPair(poPreview.excessAdvancePreviewPaise)}
                      </p>
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {/* Confirmation Banner or Footer Buttons */}
        {confirmStep ? (
          <div className="p-3.5 rounded-lg border border-blue-300 bg-blue-50 space-y-2.5" data-testid="payment-confirm-box">
            <div className="flex items-start gap-2 text-blue-950">
              <Info size={16} className="shrink-0 mt-0.5 text-blue-700" />
              <div>
                <p className="font-bold">
                  {canVerify && !submitForVerificationOnly && (method !== 'Cheque' || chequeClearedImmediate)
                    ? `Confirm & Post Verified Payment of ₹${amount}?`
                    : `Confirm Pending Payment Submission of ₹${amount}?`}
                </p>
                <p className="text-[11px] text-blue-900 mt-0.5">
                  Method: <strong>{method}</strong> · Date: <strong>{paidAt}</strong>
                  {referenceNumber ? ` · Ref: ${referenceNumber}` : ''}
                  {method === 'Cheque' ? ` · Cheque ${chequeNumber} (${chequeClearedImmediate && canVerify && !submitForVerificationOnly ? 'CLEARED' : 'PENDING_CLEARANCE'})` : ''}
                </p>
              </div>
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                disabled={submitting}
                onClick={() => setConfirmStep(false)}
                className="erp-btn-secondary"
              >
                Edit Details
              </button>
              <button
                type="button"
                data-testid="confirm-post-payment-btn"
                disabled={submitting}
                onClick={executePost}
                className="erp-btn-primary"
              >
                <CheckCircle2 size={14} />
                {submitting ? 'Posting...' : canVerify && !submitForVerificationOnly ? 'Confirm & Post' : 'Submit for Verification'}
              </button>
            </div>
          </div>
        ) : (
          <div className="flex justify-end gap-2 pt-2 border-t border-slate-200">
            <button type="button" onClick={onClose} className="erp-btn-secondary">
              Cancel
            </button>
            <button
              type="submit"
              data-testid="review-payment-btn"
              disabled={Boolean(formValidationError) || submitting}
              className="erp-btn-primary disabled:opacity-50"
            >
              <Banknote size={14} />
              {canVerify && !submitForVerificationOnly ? 'Review & Post Payment' : 'Submit Payment Entry'}
            </button>
          </div>
        )}
      </form>
    </ErpModal>
  );
};
