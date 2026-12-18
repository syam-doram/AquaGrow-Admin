import React, { useEffect, useState } from 'react';
import { Banknote, CheckCircle2 } from 'lucide-react';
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
import { emitSupplierPaymentsUpdated } from '../utils/supplierPaymentHelpers';
import { ErpErrorBanner, ErpModal, ErpStatusBadge } from './ErpUi';

export interface PoExpensePaymentModalProps {
  open: boolean;
  purchaseOrderId: string;
  poNumber: string;
  expense: any | null;
  onClose: () => void;
  onSuccess?: () => Promise<void> | void;
}

export const PoExpensePaymentModal: React.FC<PoExpensePaymentModalProps> = ({
  open,
  purchaseOrderId,
  poNumber,
  expense,
  onClose,
  onSuccess,
}) => {
  const [idemKey, setIdemKey] = useState('');
  const [amount, setAmount] = useState('');
  const [method, setMethod] = useState<'Cash' | 'UPI' | 'Bank' | 'Cheque'>('Cash');
  const [financialAccountId, setFinancialAccountId] = useState('');
  const [accounts, setAccounts] = useState<any[]>([]);
  const [referenceNumber, setReferenceNumber] = useState('');
  const [paidAt, setPaidAt] = useState(getIstDateKey());
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const totalPaise = Number(expense?.amountPaise ?? rupeesToPaise(expense?.amount || 0));
  const paidPaise = Number(
    expense?.paidAmountPaise ?? (expense?.paymentStatus === 'paid' ? totalPaise : 0)
  );
  const balancePaise = Math.max(0, Number(expense?.balancePaise ?? Math.max(0, totalPaise - paidPaise)));

  useEffect(() => {
    if (!open || !expense) return;
    setIdemKey(generateIdempotencyKey('exppay'));
    setAmount(balancePaise > 0 ? String(paiseToRupees(balancePaise)) : '');
    setMethod('Cash');
    setFinancialAccountId('');
    setReferenceNumber('');
    setPaidAt(getIstDateKey());
    setNotes('');
    setError(null);
    shopErpApi.listFinanceAccounts().then((r) => setAccounts(r?.accounts || [])).catch(() => {});
  }, [open, expense, balancePaise]);

  if (!expense) return null;

  const enteredPaise = rupeesToPaise(amount);
  const afterPaise = Math.max(0, balancePaise - Math.min(enteredPaise, balancePaise));
  const exceedsBalance = enteredPaise > balancePaise;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving || enteredPaise <= 0 || exceedsBalance) return;
    setSaving(true);
    setError(null);
    try {
      await shopErpApi.payPOExpense(
        purchaseOrderId,
        expense._id,
        {
          amount: enteredPaise / 100,
          method,
          ...(financialAccountId ? { financialAccountId } : {}),
          referenceNumber: referenceNumber.trim() || undefined,
          paidAt,
          notes: notes.trim() || undefined,
        },
        idemKey
      );
      emitSupplierPaymentsUpdated({ purchaseOrderId });
      onClose();
      if (onSuccess) await onSuccess();
    } catch (err) {
      setError(formatErpError(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <ErpModal
      open={open}
      onClose={() => { if (!saving) onClose(); }}
      title={`Pay Procurement Expense — ${poNumber}`}
      size="md"
    >
      <form onSubmit={handleSubmit} className="space-y-3 text-xs" data-testid="expense-payment-modal">
        {error && <ErpErrorBanner message={error} onDismiss={() => setError(null)} />}

        <div className="p-3 rounded-lg border border-slate-200 bg-slate-50 space-y-1.5">
          <div className="flex items-center justify-between gap-2">
            <span className="font-bold uppercase text-slate-900">{expense.category}</span>
            <ErpStatusBadge status={expense.payableParty || 'THIRD_PARTY'} />
          </div>
          <p className="text-slate-600">{expense.vendorName ? `${expense.vendorName} · ` : ''}{expense.notes || 'Procurement expense'}</p>
          <div className="grid grid-cols-3 gap-2 pt-1.5 border-t border-slate-200">
            <div>
              <p className="text-[10px] font-bold text-slate-500">Total Charge</p>
              <p className="font-mono font-bold text-slate-900">{formatINRFromPair(totalPaise)}</p>
            </div>
            <div>
              <p className="text-[10px] font-bold text-emerald-700">Paid So Far</p>
              <p className="font-mono font-bold text-emerald-900">{formatINRFromPair(paidPaise)}</p>
            </div>
            <div>
              <p className="text-[10px] font-bold text-rose-700">Remaining</p>
              <p className="font-mono font-extrabold text-rose-900">{formatINRFromPair(balancePaise)}</p>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <div className="flex items-center justify-between">
              <label className="font-bold text-slate-700">Pay Amount (₹) *</label>
              <div className="flex gap-1">
                <button
                  type="button"
                  onClick={() => setAmount(String(paiseToRupees(Math.round(balancePaise / 2))))}
                  className="px-1.5 py-0.5 rounded bg-slate-100 text-[10px] font-bold cursor-pointer"
                >
                  50%
                </button>
                <button
                  type="button"
                  onClick={() => setAmount(String(paiseToRupees(balancePaise)))}
                  className="px-1.5 py-0.5 rounded bg-blue-100 text-blue-800 text-[10px] font-bold cursor-pointer"
                >
                  Full
                </button>
              </div>
            </div>
            <input
              type="number"
              min="0.01"
              step="0.01"
              required
              data-testid="expense-pay-amount-input"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              className="erp-input mt-1 font-mono font-bold"
            />
          </div>
          <div>
            <label className="font-bold text-slate-700">Payment Date *</label>
            <input type="date" required value={paidAt} onChange={(e) => setPaidAt(e.target.value)} className="erp-input mt-1" />
          </div>
          <div>
            <label className="font-bold text-slate-700">Method *</label>
            <select value={method} onChange={(e) => setMethod(e.target.value as any)} className="erp-input mt-1">
              <option value="Cash">Cash</option>
              <option value="UPI">UPI</option>
              <option value="Bank">Bank Transfer</option>
              <option value="Cheque">Cheque</option>
            </select>
          </div>
          <div>
            <label className="font-bold text-slate-700">Reference / UTR</label>
            <input value={referenceNumber} onChange={(e) => setReferenceNumber(e.target.value)} className="erp-input mt-1 font-mono" />
          </div>
          {accounts.length > 0 && (
            <div className="col-span-2">
              <label className="font-bold text-slate-700">Source Cash / Bank Account</label>
              <select value={financialAccountId} onChange={(e) => setFinancialAccountId(e.target.value)} className="erp-input mt-1">
                <option value="">Auto-select default account for {method}</option>
                {accounts.filter((a) => a.isActive !== false).map((a) => (
                  <option key={a._id} value={a._id}>{a.accountName} ({formatINRFromPair(a.currentBalancePaise)})</option>
                ))}
              </select>
            </div>
          )}
        </div>

        <div>
          <label className="font-bold text-slate-700">Notes</label>
          <input value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Driver / lorry slip / voucher reference" className="erp-input mt-1" />
        </div>

        <div className={`p-2.5 rounded border text-xs flex justify-between items-center ${exceedsBalance ? 'bg-rose-50 border-rose-200 text-rose-800' : 'bg-emerald-50 border-emerald-200 text-emerald-950'}`}>
          <span>{exceedsBalance ? 'Amount exceeds remaining expense payable.' : 'Remaining Expense Balance After Payment:'}</span>
          {!exceedsBalance && <strong className="font-mono">{formatINRFromPair(afterPaise)}</strong>}
        </div>

        {(expense.expensePayments || []).length > 0 && (
          <div className="border-t border-slate-200 pt-2 space-y-1">
            <p className="font-bold text-[11px] uppercase text-slate-500">Previous Expense Payments ({expense.expensePayments.length})</p>
            <div className="max-h-28 overflow-y-auto space-y-1">
              {expense.expensePayments.map((ep: any, idx: number) => (
                <div key={ep.paymentEntryId || idx} className="p-1.5 rounded bg-slate-50 border border-slate-200 flex justify-between text-[11px]">
                  <span>
                    {formatDateDMY(ep.paidAt)} · <strong>{ep.method}</strong> {ep.referenceNumber ? `(${ep.referenceNumber})` : ''}
                  </span>
                  <span className="font-mono font-bold">{formatINRFromPair(ep.amountPaise, ep.amount)}</span>
                </div>
              ))}
            </div>
          </div>
        )}

        <div className="flex justify-end gap-2 pt-2 border-t border-slate-200">
          <button type="button" onClick={onClose} className="erp-btn-secondary">Cancel</button>
          <button
            type="submit"
            data-testid="confirm-expense-pay-btn"
            disabled={saving || enteredPaise <= 0 || exceedsBalance}
            className="erp-btn-primary disabled:opacity-50"
          >
            {saving ? <Banknote size={14} /> : <CheckCircle2 size={14} />}
            {saving ? 'Recording...' : 'Record Expense Payment'}
          </button>
        </div>
      </form>
    </ErpModal>
  );
};
