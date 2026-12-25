import React, { useState } from 'react';
import {
  Ban,
  Banknote,
  CalendarClock,
  CheckCircle2,
  ClipboardList,
  Copy,
  Edit3,
  ExternalLink,
  FileText,
  History,
  Layers,
  Plus,
  Printer,
  RotateCcw,
  ShieldAlert,
  Truck,
} from 'lucide-react';
import { formatDateDMY, formatDateTimeIST, formatINRFromPair, rupeesToPaise } from '../utils/formatters';
import { isPoCancellableStatus, isPoCloneableStatus, normalizePoStatusKey } from '../utils/poLifecycleHelpers';
import { formatPoDueStatusText, resolvePaymentAllocatedToPoPaise } from '../utils/supplierPaymentHelpers';
import { ErpErrorBanner, ErpModal, ErpRestrictedPanel, ErpStatusBadge } from './ErpUi';

export interface PurchaseOrderDetailWorkspaceProps {
  poDetail: any;
  poLogistics: any;
  isFinancial: boolean;
  canCreate: boolean;
  canReceive: boolean;
  canLogistics: boolean;
  canExpenses: boolean;
  onReviewStaffCost: (shipment: any, action: "record" | "reject") => void;
  canRecordPayment: boolean;
  canSubmitPayment: boolean;
  saving: boolean;
  payHistFrom: string;
  payHistTo: string;
  payHistoryRows: any[] | null;
  onChangePayHistFrom: (v: string) => void;
  onChangePayHistTo: (v: string) => void;
  onFilterPayHistory: () => void;
  onClearPayHistory: () => void;
  onInspectSourcePo: (sourcePoId: string, sourcePoNumber: string) => void;
  onPrintPo: (poId: string) => void;
  onEditDraftPo: () => void;
  onReorderPo: (poId: string) => void;
  onClonePo: (poId: string) => void;
  onTransition: (action: 'approve' | 'order' | 'close', title: string, description: string) => void;
  onOpenDispatch: () => void;
  onOpenLogistics: () => void;
  onOpenGrn: () => void;
  onOpenCancel: () => void;
  onOpenRecordPayment: () => void;
  onOpenPaymentDetail: (paymentId: string) => void;
  onOpenAddExpense: () => void;
  onOpenAllocateExpenses: () => void;
  onOpenPayExpense: (expense: any) => void;
  onReverseExpense: (expenseId: string, reason: string) => Promise<void>;
}

export const PurchaseOrderDetailWorkspace: React.FC<PurchaseOrderDetailWorkspaceProps> = ({
  poDetail,
  poLogistics,
  isFinancial,
  canCreate,
  canReceive,
  canLogistics,
  canExpenses,
  onReviewStaffCost,
  canRecordPayment,
  canSubmitPayment,
  saving,
  payHistFrom,
  payHistTo,
  payHistoryRows,
  onChangePayHistFrom,
  onChangePayHistTo,
  onFilterPayHistory,
  onClearPayHistory,
  onInspectSourcePo,
  onPrintPo,
  onEditDraftPo,
  onReorderPo,
  onClonePo,
  onTransition,
  onOpenDispatch,
  onOpenLogistics,
  onOpenGrn,
  onOpenCancel,
  onOpenRecordPayment,
  onOpenPaymentDetail,
  onOpenAddExpense,
  onOpenAllocateExpenses,
  onOpenPayExpense,
  onReverseExpense,
}) => {
  const [reverseExpTarget, setReverseExpTarget] = useState<any | null>(null);
  const [reverseExpReason, setReverseExpReason] = useState('');
  const [reverseExpError, setReverseExpError] = useState<string | null>(null);

  if (!poDetail) {
    return (
      <div className="erp-card p-8 text-center text-xs text-slate-500">
        <ClipboardList size={30} className="mx-auto mb-2 text-slate-300" />
        Select a Purchase Order above to inspect overview, products, GRNs, vehicle logistics, expenses, landed cost, supplier payments &amp; audit history.
      </div>
    );
  }

  const normStatus = normalizePoStatusKey(poDetail.status);
  const isCancelledPo = normStatus === 'CANCELLED';
  const isDraftPo = normStatus === 'DRAFT';
  const missingPurchaseRates = isDraftPo && isFinancial
    ? (poDetail.items || []).filter((item: any) => {
        const rate = Number(item.ratePerPackagePaise ?? item.ratePaise ??
          Math.round(Number(item.ratePerPackage ?? item.rate ?? 0) * 100));
        return !Number.isSafeInteger(rate) || rate <= 0;
      })
    : [];

  const isConsignment = poDetail.purchaseType === 'consignment';
  const reconLabel = isCancelledPo ? 'Not Applicable' : (poDetail.reconciliationStatus || 'Pending');
  const reconTone = isCancelledPo
    ? 'slate'
    : reconLabel === 'Discrepancy'
      ? 'red'
      : reconLabel === 'Completed'
        ? 'green'
        : 'amber';

  const summary = poDetail.payableSummary;
  const activeExpenses = (poDetail.expenses || []).filter((e: any) => e.status !== 'REVERSED');
  const hasReceivedBatches = (poDetail.goodsReceipts || []).some(
    (gr: any) => gr.status !== 'REVERSED' && (gr.items || []).some((it: any) => Boolean(it.batchId))
  );
  const canPayThisPo =
    (canRecordPayment || canSubmitPayment) && !isCancelledPo && !isDraftPo && !isConsignment;

  const dueBadge = isFinancial
    ? formatPoDueStatusText({
        paymentStatus: summary?.paymentStatus ?? poDetail.paymentStatus,
        isOverdue: summary?.isOverdue ?? poDetail.isOverdue,
        overdueDays: summary?.overdueDays ?? poDetail.overdueDays,
        remainingPayablePaise: summary?.remainingPayablePaise ?? poDetail.balancePaise,
      })
    : null;

  const thirdPartyExpensesPaise =
    summary?.thirdPartyExpensesPaise ??
    activeExpenses
      .filter((e: any) => (e.payableParty || (e.paymentMethod === 'Paid by Supplier' ? 'SUPPLIER' : 'THIRD_PARTY')) !== 'SUPPLIER')
      .reduce((s: number, e: any) => s + Number(e.amountPaise ?? rupeesToPaise(e.amount || 0)), 0);

  const supplierReimbursablePaise =
    summary?.supplierReimbursableExpensePaise ?? poDetail.supplierReimbursableExpensePaise ?? 0;

  const productLandedBasePaise =
    (summary?.confirmedProductPayablePaise || 0) > 0
      ? summary.confirmedProductPayablePaise
      : Number(poDetail.confirmedPayablePaise ?? poDetail.totalReceivedAmountPaise ?? poDetail.totalExpectedAmountPaise ?? 0);

  const totalLandedCostPaise =
    summary?.totalLandedCostPaise ?? productLandedBasePaise + thirdPartyExpensesPaise + supplierReimbursablePaise;

  const displayedPayments: any[] = Array.isArray(payHistoryRows) ? payHistoryRows : (poDetail.payments || []);

  const docAttachments: Array<{ label: string; kind: string; url?: string }> = [];
  for (const inv of poDetail.supplierInvoices || []) {
    if (inv.attachmentUrl || inv.hasAttachment) {
      docAttachments.push({
        label: `Supplier Invoice ${inv.invoiceNumber || inv.submissionNumber}`,
        kind: 'SUPPLIER_INVOICE',
        url: inv.attachmentUrl,
      });
    }
  }
  for (const p of poDetail.payments || []) {
    if (p.proofUrl || p.proofName) {
      docAttachments.push({
        label: `${p.paymentNumber} (${p.proofType || 'PROOF'}${p.proofName ? ` · ${p.proofName}` : ''})`,
        kind: 'PAYMENT_PROOF',
        url: p.proofUrl,
      });
    }
  }

  return (
    <div className="erp-card p-5 space-y-6" data-testid="po-details-workspace">
      {/* ── SECTION 1: Purchase Order Overview ─────────────────────────────── */}
      <section className="border-b border-slate-200 pb-4 space-y-3" data-testid="po-section-overview">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <p className="text-[10px] font-bold uppercase tracking-wider text-blue-700 mb-1">
              1. Purchase Order Overview
            </p>
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-lg font-extrabold text-slate-900 font-mono">{poDetail.poNumber}</h3>
              <ErpStatusBadge status={poDetail.status} label={`Procurement: ${normStatus}`} />
              {isFinancial && dueBadge && !isCancelledPo && !isDraftPo && (
                <ErpStatusBadge
                  status={summary?.paymentStatus ?? poDetail.paymentStatus}
                  tone={dueBadge.tone}
                  label={`Payment: ${dueBadge.label}`}
                />
              )}
              <ErpStatusBadge status={poDetail.purchaseType || 'owned'} />
              <ErpStatusBadge status={reconLabel} tone={reconTone as any} label={`Recon: ${reconLabel}`} />
              {poDetail.sourcePoId && poDetail.sourcePoNumber && (
                <button
                  type="button"
                  onClick={() => onInspectSourcePo(poDetail.sourcePoId, poDetail.sourcePoNumber)}
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-blue-50 text-blue-800 border border-blue-200 hover:bg-blue-100 cursor-pointer"
                >
                  {poDetail.sourceAction === 'reorder' ? 'Reordered from' : 'Cloned from'} {poDetail.sourcePoNumber}
                </button>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-600 mt-1.5">
              <span>
                <strong>Supplier:</strong> {poDetail.supplierId?.name || poDetail.supplierName || '—'}
                {poDetail.supplierId?.code ? ` (${poDetail.supplierId.code})` : ''}
              </span>
              <span>
                <strong>Order Date:</strong> {formatDateDMY(poDetail.orderDate || poDetail.createdAt)}
              </span>
              <span>
                <strong>Supplier Invoice:</strong> {poDetail.supplierInvoiceNumber || (isCancelledPo ? 'Not Applicable' : 'Pending')}
              </span>
              {isFinancial && (summary?.paymentDueDate || poDetail.paymentDueDate) && (
                <span className="inline-flex items-center gap-1">
                  <CalendarClock size={12} className="text-slate-500" />
                  <strong>Due Date:</strong> {formatDateDMY(summary?.paymentDueDate || poDetail.paymentDueDate)}
                </span>
              )}
            </div>
          </div>

          <div className="flex items-center gap-1.5 flex-wrap">
            {canPayThisPo && (
              <button
                type="button"
                data-testid="po-record-supplier-payment-btn"
                onClick={onOpenRecordPayment}
                className="erp-btn-primary text-xs py-1.5 px-3 bg-emerald-700 hover:bg-emerald-800"
              >
                <Banknote size={14} />
                {canRecordPayment ? 'Record Supplier Payment' : 'Submit Supplier Payment'}
              </button>
            )}
            <button type="button" onClick={() => onPrintPo(poDetail._id)} className="erp-btn-secondary text-xs py-1 px-2">
              <Printer size={13} /> Print PO
            </button>
            {canCreate && normStatus === 'DRAFT' && (
              <button type="button" data-testid="edit-draft-po-btn" onClick={onEditDraftPo} className="erp-btn-secondary text-xs py-1 px-2.5">
                <Edit3 size={13} /> Edit Draft PO
              </button>
            )}
            {canCreate && isCancelledPo && (
              <button type="button" data-testid="reorder-po-btn" onClick={() => onReorderPo(poDetail._id)} className="erp-btn-primary text-xs py-1 px-2.5">
                <RotateCcw size={13} /> Reorder
              </button>
            )}
            {canCreate && isPoCloneableStatus(normStatus) && (
              <button type="button" data-testid="clone-po-btn" onClick={() => onClonePo(poDetail._id)} className="erp-btn-secondary text-xs py-1 px-2.5">
                <Copy size={13} /> Clone Order
              </button>
            )}
            {canCreate && normStatus === 'DRAFT' && isFinancial && (
              <button
                type="button"
                disabled={saving || missingPurchaseRates.length > 0}
                title={missingPurchaseRates.length ? 'Set missing purchase rates in Edit Draft PO before approval' : undefined}
                onClick={() =>
                  onTransition(
                    'approve',
                    `Approve PO ${poDetail.poNumber}`,
                    'Transition Purchase Order from DRAFT to APPROVED so stock inward can be authorized?'
                  )
                }
                className="erp-btn-primary text-xs py-1 px-2.5 disabled:opacity-45 disabled:cursor-not-allowed"
              >
                <CheckCircle2 size={13} /> Approve
              </button>
            )}
            {canCreate && normStatus === 'APPROVED' && (
              <button
                type="button"
                onClick={() =>
                  onTransition(
                    'order',
                    `Mark ${poDetail.poNumber} Ordered`,
                    'Confirm PO has been placed with the supplier?'
                  )
                }
                className="erp-btn-primary text-xs py-1 px-2.5"
              >
                Mark Ordered
              </button>
            )}
            {canCreate && ['APPROVED', 'ORDERED'].includes(normStatus) && (
              <button type="button" onClick={onOpenDispatch} className="erp-btn-secondary text-xs py-1 px-2">
                <Truck size={13} /> Dispatch Info
              </button>
            )}
            {canLogistics && (
              <button
                type="button"
                disabled={isCancelledPo}
                onClick={() => { if (!isCancelledPo) onOpenLogistics(); }}
                className="erp-btn-secondary text-xs py-1 px-2 disabled:opacity-45 disabled:cursor-not-allowed"
              >
                <Truck size={13} /> Vehicle / Logistics
              </button>
            )}
            {canReceive && (isCancelledPo || ['APPROVED', 'ORDERED', 'DISPATCHED', 'PARTIALLY_RECEIVED'].includes(normStatus)) && (
              <button
                type="button"
                disabled={isCancelledPo}
                onClick={() => { if (!isCancelledPo) onOpenGrn(); }}
                className="erp-btn-primary text-xs py-1 px-2.5 disabled:opacity-45 disabled:cursor-not-allowed"
              >
                <Layers size={13} /> Receive GRN
              </button>
            )}
            {canCreate && normStatus === 'RECEIVED' && (
              <button
                type="button"
                onClick={() =>
                  onTransition('close', `Close PO ${poDetail.poNumber}`, 'Close completed Purchase Order?')
                }
                className="erp-btn-secondary text-xs py-1 px-2"
              >
                Close PO
              </button>
            )}
            {canCreate && isPoCancellableStatus(normStatus) && (
              <button
                type="button"
                data-testid="cancel-po-btn"
                onClick={onOpenCancel}
                className="text-xs font-bold text-rose-700 hover:underline px-2 cursor-pointer"
              >
                Cancel
              </button>
            )}
          </div>
        </div>

        {missingPurchaseRates.length > 0 && (
          <div role="alert" className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
            <strong>Purchase rate required:</strong> {missingPurchaseRates.map((item: any) => item.productName || item.productCode || 'Product').join(', ')}.
            Open Edit Draft PO and save a rate, or set the Product Master purchase rate and save the draft again.
          </div>
        )}

        {isCancelledPo && (
          <div className="p-3.5 rounded-lg border border-rose-200 bg-rose-50/70 text-xs space-y-1.5" data-testid="po-cancellation-details">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h4 className="font-bold text-rose-900 flex items-center gap-1.5">
                <Ban size={14} className="text-rose-700" /> Cancellation Details
              </h4>
              <span className="text-[11px] font-semibold text-rose-800">
                Reconciliation: Not Applicable · Pending Qty: 0
              </span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 text-slate-800">
              <p><strong>Reason:</strong> {poDetail.cancellationReason || 'Reason not recorded'}</p>
              <p><strong>Cancelled By:</strong> {poDetail.cancelledByName || poDetail.cancelledBy || '—'}</p>
              <p><strong>Cancelled At:</strong> {poDetail.cancelledAt ? formatDateTimeIST(poDetail.cancelledAt) : '—'}</p>
              {poDetail.cancellationExplanation && (
                <p className="sm:col-span-2"><strong>Explanation:</strong> {poDetail.cancellationExplanation}</p>
              )}
            </div>
          </div>
        )}
      </section>

      {/* ── SECTION 2: Ordered and Received Products ───────────────────────── */}
      <section className="space-y-2" data-testid="po-section-products">
        <h4 className="text-xs font-bold uppercase tracking-wider text-slate-600">
          2. Ordered and Received Products ({(poDetail.items || []).length})
        </h4>
        <div className="overflow-x-auto border border-slate-200 rounded-lg">
          <table className="w-full text-left erp-table">
            <thead>
              <tr>
                <th>Product / Brand / Pack</th>
                <th className="text-right">Ord Pkgs</th>
                <th className="text-right">Recd</th>
                <th className="text-right">Pend</th>
                <th className="text-right">Free</th>
                {isFinancial && <th className="text-right">Agreed Rate/Pkg → Total</th>}
              </tr>
            </thead>
            <tbody>
              {(poDetail.items || []).map((it: any, idx: number) => {
                const ord = Number(it.orderedPackages ?? it.orderedQty ?? 0);
                const rec = Number(it.receivedPackages ?? it.receivedQty ?? 0);
                const pend = isCancelledPo ? 0 : Math.max(0, Math.round((ord - rec) * 1000) / 1000);
                return (
                  <tr key={idx}>
                    <td className="text-xs">
                      <p className="font-bold text-slate-900">{it.productName}</p>
                      <p className="text-[11px] text-slate-500">
                        {it.brandName || '—'} · {it.category || 'Product'} ·{' '}
                        <strong>{it.packageType || 'Bag'}</strong> ({it.packSize || 1} {it.measurementUnit || it.unit})
                      </p>
                    </td>
                    <td className="text-right font-mono">{ord}</td>
                    <td className="text-right font-mono font-bold">{rec}</td>
                    <td className="text-right font-mono text-amber-800">{pend}</td>
                    <td className="text-right text-emerald-700 font-mono">{it.freeQty || 0}</td>
                    {isFinancial && (
                      <td className="text-right text-xs font-mono">
                        {formatINRFromPair(it.ratePerPackagePaise ?? it.ratePaise, it.ratePerPackage ?? it.rate)} →{' '}
                        <strong>{formatINRFromPair(it.totalAmountPaise, it.totalAmount)}</strong>
                      </td>
                    )}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      {/* ── SECTION 3: Supplier Invoice and GRN Details ────────────────────── */}
      <section className="grid grid-cols-1 md:grid-cols-2 gap-4" data-testid="po-section-grns-invoices">
        <div className="space-y-2">
          <h4 className="text-xs font-bold uppercase tracking-wider text-slate-600">
            3A. Goods Receipts ({poDetail.goodsReceipts?.length || 0})
          </h4>
          {(poDetail.goodsReceipts || []).length === 0 ? (
            <p className="text-xs text-slate-500 p-3 rounded border border-slate-200 bg-slate-50">No GRNs recorded yet.</p>
          ) : (
            <div className="space-y-1.5">
              {(poDetail.goodsReceipts || []).map((gr: any) => (
                <div key={gr._id} className="p-2.5 rounded border border-slate-200 bg-slate-50 text-xs flex justify-between items-center gap-2">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-mono font-bold text-slate-900">{gr.receiptNumber}</span>
                      <ErpStatusBadge status={gr.status || 'POSTED'} />
                    </div>
                    <p className="text-[11px] text-slate-500 mt-0.5">
                      {formatDateDMY(gr.receiptDate || gr.createdAt)}
                      {gr.supplierInvoiceNumber ? ` · Supplier Inv: ${gr.supplierInvoiceNumber}` : ''}
                    </p>
                  </div>
                  {isFinancial && <span className="font-mono font-bold">{formatINRFromPair(gr.totalExpectedCostPaise)}</span>}
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="space-y-2">
          <h4 className="text-xs font-bold uppercase tracking-wider text-slate-600">
            3B. Supplier Invoice Reconciliation ({poDetail.supplierInvoices?.length || 0})
          </h4>
          {(poDetail.supplierInvoices || []).length === 0 ? (
            <p className="text-xs text-slate-500 p-3 rounded border border-slate-200 bg-slate-50">No linked supplier invoice submissions.</p>
          ) : (
            <div className="space-y-1.5">
              {(poDetail.supplierInvoices || []).map((inv: any) => (
                <div key={inv._id} className="p-2.5 rounded border border-slate-200 bg-slate-50 text-xs flex justify-between items-center gap-2">
                  <div>
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-mono font-bold text-slate-900">{inv.invoiceNumber || inv.submissionNumber}</span>
                      <ErpStatusBadge status={inv.reviewStatus} />
                    </div>
                    <p className="text-[11px] text-slate-500 mt-0.5">
                      {inv.submissionNumber} · {formatDateDMY(inv.invoiceDate || inv.createdAt)}
                      {inv.grnNumber ? ` · GRN ${inv.grnNumber}` : ''}
                    </p>
                  </div>
                  {isFinancial && (
                    <span className="font-mono font-bold">{formatINRFromPair(inv.actualInvoiceTotalPaise)}</span>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      </section>

      {/* ── SECTION 4: Vehicle and Logistics Details ───────────────────────── */}
      <section className="p-3.5 rounded-lg border border-blue-200 bg-blue-50/50 text-xs space-y-2" data-testid="po-section-logistics">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h4 className="font-bold text-blue-950 flex items-center gap-1.5 uppercase tracking-wider">
            <Truck size={14} className="text-blue-700" /> 4. Vehicle &amp; Logistics Details
          </h4>
          <ErpStatusBadge status={isCancelledPo ? 'cancelled' : (poLogistics?.logisticsStatus || poDetail.logisticsStatus || 'awaiting_loading')} />
        </div>
        {(poLogistics?.shipments || []).length > 0 ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2 text-[11px] text-slate-800">
            <p><strong>Vehicle:</strong> {poLogistics.shipments[0].vehicleNumber || '—'} ({poLogistics.shipments[0].ownership === 'own' ? 'Own' : 'Hired'} · {poLogistics.shipments[0].vehicleType})</p>
            <p><strong>Driver:</strong> {poLogistics.shipments[0].driverName || '—'} {poLogistics.shipments[0].driverPhone ? `(${poLogistics.shipments[0].driverPhone})` : ''}</p>
            <p><strong>Loading Location:</strong> {poLogistics.shipments[0].supplierLoadingLocation || '—'}</p>
            <p><strong>Unloading Location:</strong> {poLogistics.shipments[0].shopUnloadingLocation || '—'}</p>
          </div>
        ) : (
          <p className="text-[11px] text-slate-500">No vehicle/logistics record added yet. Inventory increases only upon GRN posting.</p>
        )}
        {(poLogistics?.shipments || []).filter((s: any) => s.staffCostReport).map((shipment: any) => {
          const report = shipment.staffCostReport;
          const entries = Object.entries(report.amountsPaise || {}).filter(([, value]) => Number(value) > 0);
          const total = entries.reduce((sum, [, value]) => sum + Number(value), 0);
          return <div key={shipment._id} className="rounded-lg border border-blue-200 bg-white p-3 space-y-2">
            <div className="flex flex-wrap justify-between items-center gap-2">
              <strong>Staff transport cost report · {shipment.shipmentNumber}</strong>
              <span className={`px-2 py-1 rounded font-semibold ${report.status === 'PENDING_REVIEW' ? 'bg-amber-100 text-amber-800' : report.status === 'RECORDED' ? 'bg-emerald-100 text-emerald-800' : 'bg-rose-100 text-rose-800'}`}>{report.status.replaceAll('_', ' ')}</span>
            </div>
            <div className="flex flex-wrap gap-x-4 gap-y-1 text-slate-700">{entries.map(([key, value]) => <span key={key}>{key.replaceAll('_', ' ')}: ₹{(Number(value) / 100).toLocaleString('en-IN', { minimumFractionDigits: 2 })}</span>)}</div>
            <div className="font-semibold">Total: ₹{(total / 100).toLocaleString('en-IN', { minimumFractionDigits: 2 })}</div>
            {report.notes && <p className="text-slate-600">{report.notes}</p>}
            {report.reviewReason && <p className="text-rose-700">Review reason: {report.reviewReason}</p>}
            {canExpenses && report.status === 'PENDING_REVIEW' && <div className="flex flex-wrap gap-2">
              {!isCancelledPo && <button type="button" disabled={saving} onClick={() => onReviewStaffCost(shipment, 'record')} className="px-3 py-2 rounded-lg bg-emerald-700 text-white font-semibold disabled:opacity-50">Record unpaid expenses</button>}
              <button type="button" disabled={saving} onClick={() => onReviewStaffCost(shipment, 'reject')} className="px-3 py-2 rounded-lg border border-rose-300 text-rose-700 font-semibold disabled:opacity-50">Reject report</button>
            </div>}
            {report.status === 'PENDING_REVIEW' && <p className="text-slate-500">Check against existing transport expenses before recording. This does not mark expenses paid.</p>}
          </div>;
        })}
      </section>

      {/* ── SECTION 5: Transport, Loading & Unloading Expenses (Independent Payments) ── */}
      <section className="border-t border-slate-200 pt-4 space-y-2.5" data-testid="po-section-expenses">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h4 className="text-xs font-bold uppercase tracking-wider text-slate-700">
            5. Transport, Loading &amp; Unloading Expenses ({(poDetail.expenses || []).length})
          </h4>
          {canExpenses && !isCancelledPo && (
            <div className="flex items-center gap-2 flex-wrap">
              <button type="button" data-testid="add-po-expense-btn" onClick={onOpenAddExpense} className="erp-btn-secondary text-xs py-1 px-2.5">
                <Plus size={12} /> Add Expense
              </button>
              {activeExpenses.some((e: any) => !e.allocatedToBatches) && (
                <button
                  type="button"
                  disabled={!hasReceivedBatches}
                  title={
                    hasReceivedBatches
                      ? 'Allocate unallocated PO expenses into received batch landed costs'
                      : 'Post a GRN with stock batches first before allocating expenses'
                  }
                  onClick={onOpenAllocateExpenses}
                  className="erp-btn-primary text-xs py-1 px-2.5 disabled:opacity-50"
                >
                  Allocate to Batches
                </button>
              )}
            </div>
          )}
        </div>

        {!isFinancial ? (
          <ErpRestrictedPanel title="Expenses Hidden" description="Transport, loading, and landed-cost expenses are restricted to Financial Admins." />
        ) : (poDetail.expenses || []).length === 0 ? (
          <p className="text-xs text-slate-500 p-3 rounded border border-slate-200 bg-slate-50">
            No transport, loading, or unloading expenses recorded on this PO.
          </p>
        ) : (
          <div className="space-y-2">
            {(poDetail.expenses || []).map((exp: any) => {
              const totalP = Number(exp.amountPaise ?? rupeesToPaise(exp.amount || 0));
              const paidP = Number(exp.paidAmountPaise ?? (exp.paymentStatus === 'paid' ? totalP : 0));
              const balP = Math.max(0, Number(exp.balancePaise ?? Math.max(0, totalP - paidP)));
              const party = exp.payableParty || (exp.paymentMethod === 'Paid by Supplier' ? 'SUPPLIER' : 'THIRD_PARTY');
              const isRev = exp.status === 'REVERSED';
              return (
                <div key={exp._id} className={`p-3 rounded-lg border text-xs space-y-2 ${isRev ? 'bg-slate-50 border-slate-200 opacity-75' : 'bg-white border-slate-200'}`}>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="space-y-0.5">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-bold uppercase text-slate-900">{exp.category}</span>
                        <ErpStatusBadge
                          status={party}
                          tone={party === 'SUPPLIER' ? 'amber' : 'slate'}
                          label={party === 'SUPPLIER' ? 'SUPPLIER REIMBURSABLE' : party === 'SELF' ? 'SELF / OWN' : 'THIRD-PARTY (Excl. from Supplier Payable)'}
                        />
                        <ErpStatusBadge status={isRev ? 'REVERSED' : exp.allocatedToBatches ? 'allocated' : 'pending'} label={isRev ? 'REVERSED' : exp.allocatedToBatches ? 'ALLOCATED' : 'UNALLOCATED'} />
                        {!isRev && <ErpStatusBadge status={exp.paymentStatus || (balP === 0 ? 'paid' : 'unpaid')} />}
                      </div>
                      <p className="text-[11px] text-slate-600">
                        {exp.vendorName ? `Vendor: ${exp.vendorName} · ` : ''}
                        {exp.notes || exp.referenceNumber || 'Procurement expense'}
                        {exp.vehicleDetails?.vehicleNumber ? ` · Vehicle ${exp.vehicleDetails.vehicleNumber}` : ''}
                      </p>
                      {isRev && exp.reversalReason && (
                        <p className="text-[11px] text-rose-700 font-semibold">Reversed: {exp.reversalReason}</p>
                      )}
                    </div>

                    <div className="flex items-center gap-3 flex-wrap">
                      <div className="text-right font-mono">
                        <p className="font-bold text-slate-900">{formatINRFromPair(totalP)}</p>
                        {!isRev && (
                          <p className="text-[11px] text-slate-600">
                            Paid {formatINRFromPair(paidP)} · Rem <strong className={balP > 0 ? 'text-rose-700' : 'text-emerald-700'}>{formatINRFromPair(balP)}</strong>
                          </p>
                        )}
                      </div>
                      {canExpenses && !isRev && !isCancelledPo && (
                        <div className="flex items-center gap-1.5">
                          {balP > 0 && (
                            <button
                              type="button"
                              data-testid={`pay-expense-btn-${exp._id}`}
                              onClick={() => onOpenPayExpense(exp)}
                              className="erp-btn-primary text-xs py-1 px-2.5"
                            >
                              Pay Expense
                            </button>
                          )}
                          {!exp.allocatedToBatches && (
                            <button
                              type="button"
                              onClick={() => {
                                setReverseExpTarget(exp);
                                setReverseExpReason('');
                                setReverseExpError(null);
                              }}
                              className="erp-btn-secondary text-xs py-1 px-2 text-rose-700"
                            >
                              Reverse
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                  </div>

                  {(exp.expensePayments || []).length > 0 && (
                    <div className="border-t border-slate-100 pt-1.5 flex flex-wrap gap-2 text-[11px] text-slate-600">
                      <span className="font-semibold text-slate-700">Payments:</span>
                      {exp.expensePayments.map((ep: any, i: number) => (
                        <span key={ep.paymentEntryId || i} className="px-2 py-0.5 rounded bg-slate-100 font-mono">
                          {formatDateDMY(ep.paidAt)} · {ep.method} {formatINRFromPair(ep.amountPaise, ep.amount)}
                          {ep.status === 'REVERSED' ? ' [REVERSED]' : ''}
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* ── SECTION 6: Landed Cost Summary (Independent from Supplier Payment Status) ── */}
      <section className="border-t border-slate-200 pt-4 space-y-2" data-testid="po-section-landed-cost">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h4 className="text-xs font-bold uppercase tracking-wider text-slate-700">
            6. Landed Cost Summary
          </h4>
          <span className="text-[11px] text-slate-500">
            Independent of supplier payment status · Third-party expenses excluded from supplier payable
          </span>
        </div>
        {!isFinancial ? (
          <ErpRestrictedPanel title="Landed Cost Restricted" description="Landed cost breakdown is visible to authorized Financial Admins only." />
        ) : (
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 text-xs">
            <div className="p-3 rounded-lg border border-slate-200 bg-slate-50">
              <p className="text-[10px] font-bold uppercase text-slate-500">Product Cost Basis (GRN / PO)</p>
              <p className="font-mono font-bold text-slate-900 text-sm mt-0.5">{formatINRFromPair(productLandedBasePaise)}</p>
            </div>
            <div className="p-3 rounded-lg border border-slate-200 bg-slate-50">
              <p className="text-[10px] font-bold uppercase text-slate-500">Third-Party Logistics Expenses</p>
              <p className="font-mono font-bold text-slate-900 text-sm mt-0.5">{formatINRFromPair(thirdPartyExpensesPaise)}</p>
              <p className="text-[10px] text-slate-500 mt-0.5">Payable to transporters/labour</p>
            </div>
            <div className="p-3 rounded-lg border border-slate-200 bg-slate-50">
              <p className="text-[10px] font-bold uppercase text-slate-500">Supplier-Reimbursable Exp</p>
              <p className="font-mono font-bold text-slate-900 text-sm mt-0.5">{formatINRFromPair(supplierReimbursablePaise)}</p>
            </div>
            <div className="p-3 rounded-lg border border-blue-200 bg-blue-50/70">
              <p className="text-[10px] font-bold uppercase text-blue-700">Total Landed Cost</p>
              <p className="font-mono font-extrabold text-blue-950 text-sm mt-0.5" data-testid="po-total-landed-cost">
                {formatINRFromPair(totalLandedCostPaise)}
              </p>
            </div>
          </div>
        )}
      </section>

      {/* ── SECTION 7: Supplier Payment Summary ────────────────────────────── */}
      <section className="border-t border-slate-200 pt-4 space-y-2.5" data-testid="po-section-payment-summary">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h4 className="text-xs font-bold uppercase tracking-wider text-slate-700">
            7. Supplier Payment Summary
          </h4>
          {canPayThisPo && (
            <button
              type="button"
              data-testid="section7-record-payment-btn"
              onClick={onOpenRecordPayment}
              className="erp-btn-primary text-xs py-1 px-3 bg-emerald-700 hover:bg-emerald-800"
            >
              <Banknote size={13} />
              {canRecordPayment ? 'Record Supplier Payment' : 'Submit Pending Payment'}
            </button>
          )}
        </div>

        {!isFinancial ? (
          canSubmitPayment ? (
            <div className="p-3 rounded-lg border border-amber-200 bg-amber-50 text-xs text-amber-950">
              You are authorized to submit pending supplier payment entries using the button above. Confirmed payables and balances remain confidential to Finance Admins.
            </div>
          ) : (
            <ErpRestrictedPanel title="Supplier Payables Restricted" description="Confirmed payables, credit notes, and supplier payment tracking are restricted to Financial Admins." />
          )
        ) : (
          <div className="grid grid-cols-2 lg:grid-cols-6 gap-2.5 text-xs">
            <div className="p-2.5 rounded-lg border border-slate-200 bg-slate-50">
              <p className="text-[10px] font-bold uppercase text-slate-500">Confirmed Invoice Payable</p>
              <p className="font-mono font-bold text-slate-900 text-sm mt-0.5">
                {formatINRFromPair(summary?.confirmedProductPayablePaise ?? poDetail.confirmedPayablePaise ?? 0)}
              </p>
            </div>
            <div className="p-2.5 rounded-lg border border-slate-200 bg-slate-50">
              <p className="text-[10px] font-bold uppercase text-slate-500">Credit Notes Adjusted</p>
              <p className="font-mono font-bold text-slate-900 text-sm mt-0.5">
                {formatINRFromPair(summary?.creditNoteAdjustedPaise ?? poDetail.creditNoteAdjustedPaise ?? 0)}
              </p>
            </div>
            <div className="p-2.5 rounded-lg border border-blue-200 bg-blue-50/70">
              <p className="text-[10px] font-bold uppercase text-blue-700">Total Supplier Payable</p>
              <p className="font-mono font-bold text-blue-950 text-sm mt-0.5" data-testid="po-total-supplier-payable">
                {formatINRFromPair(summary?.totalSupplierPayablePaise ?? 0)}
              </p>
            </div>
            <div className="p-2.5 rounded-lg border border-emerald-200 bg-emerald-50/70">
              <p className="text-[10px] font-bold uppercase text-emerald-700">Allocated Paid (This PO)</p>
              <p className="font-mono font-bold text-emerald-950 text-sm mt-0.5" data-testid="po-total-paid">
                {formatINRFromPair(summary?.paidAmountPaise ?? poDetail.paidAmountPaise ?? 0)}
              </p>
            </div>
            <div className="p-2.5 rounded-lg border border-amber-200 bg-amber-50/70">
              <p className="text-[10px] font-bold uppercase text-amber-700">Pending Verification</p>
              <p className="font-mono font-bold text-amber-950 text-sm mt-0.5">
                {formatINRFromPair(summary?.pendingVerificationAmountPaise ?? 0)}
              </p>
            </div>
            <div className="p-2.5 rounded-lg border border-rose-200 bg-rose-50/70">
              <p className="text-[10px] font-bold uppercase text-rose-700">Remaining Payable</p>
              <p className="font-mono font-extrabold text-rose-950 text-sm mt-0.5" data-testid="po-remaining-payable">
                {formatINRFromPair(summary?.remainingPayablePaise ?? poDetail.balancePaise ?? 0)}
              </p>
              {(summary?.paymentDueDate || poDetail.paymentDueDate) && (
                <p className="text-[10px] text-slate-700 mt-0.5">
                  Due {formatDateDMY(summary?.paymentDueDate || poDetail.paymentDueDate)}
                  {(summary?.isOverdue || poDetail.isOverdue) && (summary?.remainingPayablePaise ?? 0) > 0 && (
                    <span className="ml-1 font-bold text-rose-700">({summary?.overdueDays || poDetail.overdueDays}d Overdue)</span>
                  )}
                </p>
              )}
            </div>
          </div>
        )}
      </section>

      {/* ── SECTION 8: Supplier Payment History ────────────────────────────── */}
      <section className="border-t border-slate-200 pt-4 space-y-2.5" data-testid="po-section-payment-history">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h4 className="text-xs font-bold uppercase tracking-wider text-slate-700">
            8. Supplier Payment History ({displayedPayments.length})
          </h4>
          {isFinancial && (
            <div className="flex items-center gap-1.5 text-xs flex-wrap">
              <input type="date" aria-label="Payment history from" value={payHistFrom} onChange={(e) => onChangePayHistFrom(e.target.value)} className="erp-input w-auto py-1 text-xs" />
              <span className="text-slate-500">to</span>
              <input type="date" aria-label="Payment history to" value={payHistTo} onChange={(e) => onChangePayHistTo(e.target.value)} className="erp-input w-auto py-1 text-xs" />
              <button type="button" onClick={onFilterPayHistory} className="erp-btn-secondary py-1 px-2 text-xs">
                Filter Dates
              </button>
              {payHistoryRows !== null && (
                <button type="button" onClick={onClearPayHistory} className="text-xs text-blue-700 hover:underline font-semibold cursor-pointer px-1">
                  Reset
                </button>
              )}
            </div>
          )}
        </div>

        {!isFinancial ? (
          <ErpRestrictedPanel title="Payment History Restricted" description="Supplier payment transactions and allocation details are restricted to Financial Admins." />
        ) : displayedPayments.length === 0 ? (
          <p className="text-xs text-slate-500 p-3 rounded border border-slate-200 bg-slate-50">
            No supplier payments recorded against this PO{payHistoryRows !== null ? ' in selected date range' : ''}.
          </p>
        ) : (
          <div className="overflow-x-auto border border-slate-200 rounded-lg">
            <table className="w-full text-left erp-table">
              <thead>
                <tr>
                  <th>Payment Ref</th>
                  <th>Date</th>
                  <th>Method &amp; UTR</th>
                  <th className="text-right">Total TX</th>
                  <th className="text-right">Allocated to PO</th>
                  <th>Verification &amp; Audit</th>
                  <th>Proof</th>
                  <th>Transaction</th>
                </tr>
              </thead>
              <tbody>
                {displayedPayments.map((p: any) => {
                  const slice = resolvePaymentAllocatedToPoPaise(p, poDetail._id);
                  const vStatus = p.verificationStatus || 'VERIFIED';
                  return (
                    <tr key={p._id} className={vStatus === 'REVERSED' || vStatus === 'REJECTED' ? 'bg-rose-50/40' : ''}>
                      <td>
                        <button
                          type="button"
                          onClick={() => onOpenPaymentDetail(p._id)}
                          className="font-mono font-bold text-blue-800 hover:underline cursor-pointer"
                        >
                          {p.paymentNumber}
                        </button>
                        {slice.isMultiPo && (
                          <p className="text-[10px] font-semibold text-blue-700">Split across {slice.totalAllocationsCount} POs</p>
                        )}
                      </td>
                      <td className="text-xs">{formatDateDMY(p.paidAt || p.createdAt)}</td>
                      <td className="text-xs">
                        <p className="font-semibold text-slate-900">{p.method}</p>
                        <p className="text-[11px] font-mono text-slate-500">
                          {p.referenceNumber || (p.chequeNumber ? `CHQ ${p.chequeNumber}` : '—')}
                        </p>
                        {p.method === 'Cheque' && p.chequeClearanceStatus && (
                          <ErpStatusBadge status={p.chequeClearanceStatus} />
                        )}
                      </td>
                      <td className="text-right font-mono text-xs text-slate-700">
                        {formatINRFromPair(p.amountPaise, p.amount)}
                      </td>
                      <td className="text-right font-mono text-xs font-bold text-emerald-900" data-testid={`po-alloc-${p.paymentNumber}`}>
                        {formatINRFromPair(slice.allocatedPaise)}
                        {vStatus === 'REVERSED' && (
                          <p className="text-[10px] font-normal text-rose-700">Reversed</p>
                        )}
                      </td>
                      <td className="text-xs space-y-0.5">
                        <ErpStatusBadge status={vStatus} />
                        <p className="text-[10px] text-slate-600">
                          Rec: {p.createdByName || 'Admin'}
                          {p.verifiedByName ? ` · Ver: ${p.verifiedByName}` : ''}
                        </p>
                        {p.reversalReason && (
                          <p className="text-[10px] text-rose-700">Rev: {p.reversalReason}</p>
                        )}
                      </td>
                      <td className="text-xs">
                        {p.proofUrl ? (
                          <a href={p.proofUrl} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-blue-700 font-semibold hover:underline">
                            Proof <ExternalLink size={11} />
                          </a>
                        ) : p.proofName ? (
                          <span className="text-slate-600">{p.proofName}</span>
                        ) : (
                          <span className="text-slate-400">—</span>
                        )}
                      </td>
                      <td>
                        <button
                          type="button"
                          onClick={() => onOpenPaymentDetail(p._id)}
                          className="text-xs font-bold text-blue-700 hover:underline cursor-pointer"
                        >
                          View Complete TX
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* ── SECTION 9: Documents and Audit History ─────────────────────────── */}
      <section className="border-t border-slate-200 pt-4 grid grid-cols-1 md:grid-cols-2 gap-4" data-testid="po-section-docs-audit">
        <div className="space-y-2">
          <h4 className="text-xs font-bold uppercase tracking-wider text-slate-600 flex items-center gap-1.5">
            <FileText size={13} /> 9A. Documents &amp; Proofs ({docAttachments.length})
          </h4>
          {docAttachments.length === 0 ? (
            <p className="text-xs text-slate-500 p-3 rounded border border-slate-200 bg-slate-50">No uploaded documents or proofs linked yet.</p>
          ) : (
            <div className="space-y-1.5">
              {docAttachments.map((doc, idx) => (
                <div key={idx} className="p-2 rounded border border-slate-200 bg-slate-50 text-xs flex items-center justify-between gap-2">
                  <span>
                    <strong className="font-mono text-[10px] text-slate-500 mr-1.5">{doc.kind}</strong>
                    {doc.label}
                  </span>
                  {doc.url && (
                    <a href={doc.url} target="_blank" rel="noreferrer" className="text-blue-700 font-semibold hover:underline inline-flex items-center gap-1">
                      Open <ExternalLink size={11} />
                    </a>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="space-y-2" data-testid="po-audit-history">
          <h4 className="text-xs font-bold uppercase tracking-wider text-slate-600 flex items-center gap-1.5">
            <History size={13} /> 9B. PO Audit History ({(poDetail.auditHistory || []).length})
          </h4>
          {(poDetail.auditHistory || []).length === 0 ? (
            <p className="text-xs text-slate-500 p-3 rounded border border-slate-200 bg-slate-50">No audit events recorded.</p>
          ) : (
            <div className="space-y-1 max-h-44 overflow-y-auto pr-1">
              {poDetail.auditHistory.map((ev: any) => (
                <div key={ev._id} className="p-2 rounded bg-slate-50 border border-slate-200 text-[11px] flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <span className="font-mono font-bold text-slate-800">{ev.action}</span>
                    {ev.reason && <span className="ml-2 text-slate-700">— {ev.reason}</span>}
                  </div>
                  <span className="text-slate-500">
                    {ev.userName || ev.userId} · {formatDateTimeIST(ev.createdAt)}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </section>

      {/* Reverse Unallocated PO Expense Modal */}
      <ErpModal
        open={Boolean(reverseExpTarget)}
        onClose={() => { if (!saving) setReverseExpTarget(null); }}
        title={`Reverse PO Expense — ${reverseExpTarget?.category || ''}`}
        size="md"
      >
        <div className="space-y-3 text-xs">
          {reverseExpError && <ErpErrorBanner message={reverseExpError} onDismiss={() => setReverseExpError(null)} />}
          <div className="p-3 rounded bg-rose-50 border border-rose-200 text-rose-900 flex items-start gap-2">
            <ShieldAlert size={16} className="shrink-0 mt-0.5 text-rose-700" />
            <span>
              Reversing this expense preserves an immutable audit record and excludes it from PO totals and supplier reimbursables.
            </span>
          </div>
          <div>
            <label className="font-bold text-slate-700">Mandatory Reversal Reason *</label>
            <input
              value={reverseExpReason}
              onChange={(e) => setReverseExpReason(e.target.value)}
              placeholder="e.g. Incorrect charge / Duplicate entry / Waived by vendor"
              className="erp-input mt-1"
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setReverseExpTarget(null)} className="erp-btn-secondary">Cancel</button>
            <button
              type="button"
              disabled={saving || !reverseExpReason.trim()}
              onClick={async () => {
                if (!reverseExpTarget) return;
                setReverseExpError(null);
                try {
                  await onReverseExpense(reverseExpTarget._id, reverseExpReason.trim());
                  setReverseExpTarget(null);
                } catch (err: any) {
                  setReverseExpError(err?.message || 'Failed to reverse expense');
                }
              }}
              className="erp-btn-primary bg-rose-700 hover:bg-rose-800"
            >
              Confirm Expense Reversal
            </button>
          </div>
        </div>
      </ErpModal>
    </div>
  );
};
