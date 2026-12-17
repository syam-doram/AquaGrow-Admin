import React, { useEffect, useState } from 'react';
import { ArrowRightLeft, Info } from 'lucide-react';
import { shopErpApi } from '../services/shopErpApi';
import { formatErpError, formatINRFromPair } from '../utils/formatters';
import { emitSupplierPaymentsUpdated } from '../utils/supplierPaymentHelpers';
import { ErpErrorBanner, ErpModal } from './ErpUi';

interface SupplierAdvanceAllocateModalProps {
  open: boolean;
  onClose: () => void;
  supplierId: string;
  supplierName?: string;
  payment: any | null;
  eligiblePos: any[];
  onAllocated: (result: any) => Promise<void> | void;
}

export const SupplierAdvanceAllocateModal: React.FC<SupplierAdvanceAllocateModalProps> = ({
  open,
  onClose,
  supplierId,
  supplierName,
  payment,
  eligiblePos,
  onAllocated,
}) => {
  const [mode, setMode] = useState<'fifo' | 'manual'>('fifo');
  const [manualAmounts, setManualAmounts] = useState<Record<string, string>>({});
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const availablePaise = Math.max(0, Number(payment?.unallocatedAmountPaise || 0));
  const openPos = (eligiblePos || []).filter((p: any) => Number(p.remainingPayablePaise ?? p.balancePaise ?? 0) > 0);

  useEffect(() => {
    if (!open) return;
    setError(null);
    setMode('fifo');
    setManualAmounts({});
  }, [open, payment?._id]);

  const manualTotalPaise = openPos.reduce((sum: number, po: any) => {
    const val = Number(manualAmounts[String(po._id)] || 0);
    return sum + (Number.isFinite(val) && val > 0 ? Math.round(val * 100) : 0);
  }, 0);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!payment?._id || submitting) return;
    setError(null);

    let body: { paymentId: string; poAllocations?: any[]; autoAllocateFifo?: boolean };
    if (mode === 'fifo') {
      body = { paymentId: payment._id, autoAllocateFifo: true };
    } else {
      const poAllocations = openPos
        .map((po: any) => {
          const val = Number(manualAmounts[String(po._id)] || 0);
          return {
            purchaseOrderId: po._id,
            amountPaise: Math.round(val * 100),
          };
        })
        .filter((a) => a.amountPaise > 0);

      if (poAllocations.length === 0) {
        setError('Enter at least one positive PO allocation amount.');
        return;
      }
      if (manualTotalPaise > availablePaise) {
        setError(
          `Requested allocation (${formatINRFromPair(manualTotalPaise)}) exceeds available unallocated advance (${formatINRFromPair(availablePaise)}).`
        );
        return;
      }
      body = { paymentId: payment._id, poAllocations, autoAllocateFifo: false };
    }

    setSubmitting(true);
    try {
      const res = await shopErpApi.allocateSupplierAdvance(supplierId, body);
      emitSupplierPaymentsUpdated({ supplierId });
      onClose();
      await onAllocated(res);
    } catch (err) {
      setError(formatErpError(err));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <ErpModal
      open={open}
      onClose={onClose}
      title={`Allocate Supplier Advance · ${payment?.paymentNumber || ''}`}
      size="md"
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        {error && <ErpErrorBanner message={error} onDismiss={() => setError(null)} />}

        <div className="rounded-lg border border-sky-200 bg-sky-50 p-3 text-xs text-sky-900 space-y-1">
          <div className="flex items-center justify-between font-bold">
            <span>{supplierName || 'Supplier'}</span>
            <span>Available Unallocated: {formatINRFromPair(availablePaise)}</span>
          </div>
          <p className="flex items-center gap-1.5 text-[11px] text-sky-800">
            <Info size={13} className="shrink-0" />
            Allocating an existing advance applies credit to eligible PO payables with ZERO duplicate cash or bank outflow.
          </p>
        </div>

        <div className="flex gap-2 text-xs">
          <button
            type="button"
            onClick={() => setMode('fifo')}
            className={mode === 'fifo' ? 'erp-btn-primary py-1.5 px-3' : 'erp-btn-secondary py-1.5 px-3'}
          >
            Auto FIFO (Oldest Due POs)
          </button>
          <button
            type="button"
            onClick={() => setMode('manual')}
            className={mode === 'manual' ? 'erp-btn-primary py-1.5 px-3' : 'erp-btn-secondary py-1.5 px-3'}
          >
            Manual PO Split
          </button>
        </div>

        {openPos.length === 0 ? (
          <div className="p-4 rounded-lg border border-amber-200 bg-amber-50 text-xs text-amber-900">
            No eligible Purchase Orders currently have a remaining payable balance for allocation.
          </div>
        ) : mode === 'fifo' ? (
          <div className="p-3 rounded-lg border border-slate-200 bg-slate-50 text-xs text-slate-700">
            FIFO will automatically allocate up to <strong>{formatINRFromPair(availablePaise)}</strong> across{' '}
            <strong>{openPos.length}</strong> open PO(s), starting with the earliest order date.
          </div>
        ) : (
          <div className="max-h-60 overflow-y-auto border border-slate-200 rounded-lg">
            <table className="w-full text-left erp-table text-xs">
              <thead>
                <tr>
                  <th>PO #</th>
                  <th className="text-right">Remaining Payable</th>
                  <th className="text-right">Allocate (₹)</th>
                </tr>
              </thead>
              <tbody>
                {openPos.map((po: any) => {
                  const due = Number(po.remainingPayablePaise ?? po.balancePaise ?? 0);
                  return (
                    <tr key={po._id}>
                      <td className="font-mono font-bold text-slate-900">{po.poNumber}</td>
                      <td className="text-right font-semibold text-amber-700">{formatINRFromPair(due)}</td>
                      <td className="text-right">
                        <input
                          type="number"
                          step="0.01"
                          min="0"
                          max={Math.min(availablePaise, due) / 100}
                          value={manualAmounts[String(po._id)] || ''}
                          onChange={(e) =>
                            setManualAmounts((prev) => ({ ...prev, [String(po._id)]: e.target.value }))
                          }
                          className="erp-input text-right py-1 text-xs"
                          style={{ width: '110px', marginLeft: 'auto' }}
                          placeholder="0.00"
                        />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        <div className="flex items-center justify-between pt-2 border-t border-slate-200 text-xs">
          <span className="text-slate-600">
            {mode === 'manual' ? `Allocating: ${formatINRFromPair(manualTotalPaise)}` : ''}
          </span>
          <div className="flex gap-2">
            <button type="button" onClick={onClose} className="erp-btn-secondary text-xs">
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting || openPos.length === 0 || availablePaise <= 0}
              className="erp-btn-primary text-xs"
            >
              <ArrowRightLeft size={14} /> {submitting ? 'Allocating...' : 'Confirm Advance Allocation'}
            </button>
          </div>
        </div>
      </form>
    </ErpModal>
  );
};
