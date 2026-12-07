import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ClipboardCheck,
  ExternalLink,
  FileWarning,
  Layers,
  RefreshCw,
  ShieldAlert,
  XCircle,
} from 'lucide-react';
import { shopErpApi } from '../services/shopErpApi';
import { formatDateDMY, formatErpError, formatINRFromPair } from '../utils/formatters';
import {
  ErpEmptyState,
  ErpErrorBanner,
  ErpLoadingState,
  ErpModal,
  ErpRestrictedPanel,
  ErpStatusBadge,
  ErpSuccessBanner,
} from './ErpUi';

interface Props {
  isFinancial: boolean;
  canReceive: boolean;
  selectedPoIdFilter?: string;
  onInvoiceUpdated?: () => void;
}

const RECON_BADGE_MAP: Record<string, string> = {
  Pending: 'pending',
  'Partially Received': 'partial',
  Matched: 'approved',
  Discrepancy: 'rejected',
  Completed: 'received',
  'Not Applicable': 'slate',
};

export const SupplierInvoiceReconcilePanel: React.FC<Props> = ({
  isFinancial,
  canReceive,
  selectedPoIdFilter,
  onInvoiceUpdated,
}) => {
  const [invoices, setInvoices] = useState<any[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [detail, setDetail] = useState<any>(null);
  const [reviewFilter, setReviewFilter] = useState('');
  const [reconFilter, setReconFilter] = useState('');
  const [onlySelectedPo, setOnlySelectedPo] = useState(false);

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  // Resolution state
  const [resolveOpen, setResolveOpen] = useState(false);
  const [adminResolutionNotes, setAdminResolutionNotes] = useState('');
  const [lineResolutions, setLineResolutions] = useState<Record<string, {
    resolutionAction: string;
    approvedPackages: string;
    approvedFreePackages: string;
    approvedRatePerPackage: string;
    updateProductMasterMrp: boolean;
    resolutionNote: string;
  }>>({});

  // Reject state
  const [rejectOpen, setRejectOpen] = useState(false);
  const [rejectReason, setRejectReason] = useState('');

  const loadInvoices = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const list = await shopErpApi.listSupplierInvoices({
        reviewStatus: reviewFilter || undefined,
        reconciliationStatus: reconFilter || undefined,
        purchaseOrderId: onlySelectedPo && selectedPoIdFilter ? selectedPoIdFilter : undefined,
      });
      const rows = Array.isArray(list) ? list : [];
      setInvoices(rows);
      if (rows.length > 0) {
        const nextId = selectedId && rows.some((r) => r._id === selectedId) ? selectedId : rows[0]._id;
        setSelectedId(nextId);
        const d = await shopErpApi.getSupplierInvoice(nextId);
        setDetail(d);
      } else {
        setSelectedId(null);
        setDetail(null);
      }
    } catch (err) {
      setError(formatErpError(err));
    } finally {
      setLoading(false);
    }
  }, [reviewFilter, reconFilter, onlySelectedPo, selectedPoIdFilter, selectedId]);

  useEffect(() => {
    void loadInvoices();
  }, [loadInvoices]);

  const selectInvoice = async (inv: any) => {
    setSelectedId(inv._id);
    setError(null);
    try {
      const d = await shopErpApi.getSupplierInvoice(inv._id);
      setDetail(d);
    } catch (err) {
      setError(formatErpError(err));
    }
  };

  const openResolveModal = () => {
    if (!detail) return;
    const init: typeof lineResolutions = {};
    for (const it of detail.items || []) {
      const defaultAction = it.isUnexpectedProduct
        ? 'ADD_TO_GRN'
        : it.discrepancyFlags?.includes('EXCESS_RECEIPT')
          ? 'ACCEPT_UP_TO_PO'
          : it.lineStatus === 'Discrepancy'
            ? 'ACCEPT_AS_BILLED'
            : 'NONE';
      init[it._id] = {
        resolutionAction: it.resolutionAction && it.resolutionAction !== 'NONE' ? it.resolutionAction : defaultAction,
        approvedPackages: String(
          it.resolutionAction && it.resolutionAction !== 'NONE' && it.approvedPackages != null
            ? it.approvedPackages
            : it.receivedPackages ?? 0
        ),
        approvedFreePackages: String(it.approvedFreePackages ?? it.freeQtyPackages ?? 0),
        approvedRatePerPackage: String(
          it.approvedRatePerPackagePaise != null
            ? (it.approvedRatePerPackagePaise / 100).toFixed(2)
            : it.wholesaleRatePerPackage ?? 0
        ),
        updateProductMasterMrp: Boolean(it.updateProductMasterMrp),
        resolutionNote: it.resolutionNote || '',
      };
    }
    setLineResolutions(init);
    setAdminResolutionNotes(detail.adminResolutionNotes || '');
    setResolveOpen(true);
  };

  const handleSaveResolution = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!detail || saving) return;
    setSaving(true);
    setError(null);
    try {
      const resolutions = Object.entries(lineResolutions)
        .filter(([, v]) => v.resolutionAction && v.resolutionAction !== 'NONE')
        .map(([lineId, v]) => ({
          lineId,
          resolutionAction: v.resolutionAction,
          approvedPackages: Number(v.approvedPackages || 0),
          approvedFreePackages: Number(v.approvedFreePackages || 0),
          approvedRatePerPackage: Number(v.approvedRatePerPackage || 0),
          updateProductMasterMrp: v.updateProductMasterMrp,
          resolutionNote: v.resolutionNote.trim() || adminResolutionNotes.trim(),
        }));
      const updated = await shopErpApi.resolveSupplierInvoice(detail._id, {
        resolutions,
        adminResolutionNotes: adminResolutionNotes.trim(),
      });
      setDetail(updated);
      setResolveOpen(false);
      setSuccess(`Discrepancies on invoice ${updated.invoiceNumber} resolved and ready for GRN posting.`);
      await loadInvoices();
      onInvoiceUpdated?.();
    } catch (err) {
      setError(formatErpError(err));
    } finally {
      setSaving(false);
    }
  };

  const handlePostGrn = async () => {
    if (!detail || saving) return;
    setSaving(true);
    setError(null);
    try {
      const res = await shopErpApi.postSupplierInvoiceGrn(
        detail._id,
        `Approved & posted GRN from ${detail.submissionNumber}`
      );
      setDetail(res.invoice);
      setSuccess(
        `Posted GRN ${res.goodsReceipt?.receiptNumber || ''} for Invoice ${detail.invoiceNumber}. Inventory updated atomically.`
      );
      await loadInvoices();
      onInvoiceUpdated?.();
    } catch (err) {
      setError(formatErpError(err));
    } finally {
      setSaving(false);
    }
  };

  const handleReject = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!detail || saving) return;
    setSaving(true);
    setError(null);
    try {
      const updated = await shopErpApi.rejectSupplierInvoice(detail._id, rejectReason.trim());
      setDetail(updated);
      setRejectOpen(false);
      setRejectReason('');
      setSuccess(`Supplier invoice ${updated.invoiceNumber} rejected (zero inventory posted).`);
      await loadInvoices();
      onInvoiceUpdated?.();
    } catch (err) {
      setError(formatErpError(err));
    } finally {
      setSaving(false);
    }
  };

  const canPostGrnNow =
    canReceive &&
    detail &&
    detail.reviewStatus !== 'GRN_POSTED' &&
    detail.reviewStatus !== 'REJECTED' &&
    (detail.reviewStatus === 'RESOLVED_READY_TO_POST' ||
      (detail.reviewStatus === 'PENDING_REVIEW' && detail.reconciliationStatus !== 'Discrepancy'));

  return (
    <div className="space-y-4">
      {error && <ErpErrorBanner message={error} onRetry={() => void loadInvoices()} onDismiss={() => setError(null)} />}
      {success && <ErpSuccessBanner message={success} onDismiss={() => setSuccess(null)} />}

      <div className="erp-card p-3 flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="flex flex-wrap items-center gap-2">
          <select value={reviewFilter} onChange={(e) => setReviewFilter(e.target.value)} className="erp-input text-xs w-48">
            <option value="">All Review States</option>
            <option value="PENDING_REVIEW">Pending Review</option>
            <option value="DISCREPANCY_REVIEW">Discrepancy Review Required</option>
            <option value="RESOLVED_READY_TO_POST">Resolved — Ready to Post GRN</option>
            <option value="GRN_POSTED">GRN Posted (Inventory Added)</option>
            <option value="REJECTED">Rejected</option>
          </select>
          <select value={reconFilter} onChange={(e) => setReconFilter(e.target.value)} className="erp-input text-xs w-44">
            <option value="">All Reconciliation States</option>
            <option value="Matched">Matched</option>
            <option value="Partially Received">Partially Received</option>
            <option value="Discrepancy">Discrepancy</option>
            <option value="Completed">Completed</option>
          </select>
          {selectedPoIdFilter && (
            <label className="flex items-center gap-1.5 font-semibold text-slate-700 cursor-pointer ml-1">
              <input
                type="checkbox"
                checked={onlySelectedPo}
                onChange={(e) => setOnlySelectedPo(e.target.checked)}
              />
              Filter to selected PO only
            </label>
          )}
        </div>
        <button type="button" onClick={() => void loadInvoices()} className="erp-btn-secondary text-xs py-1 px-2.5">
          <RefreshCw size={13} /> Refresh Queue
        </button>
      </div>

      {loading ? (
        <ErpLoadingState />
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          {/* Left Queue */}
          <div className="erp-card overflow-hidden lg:col-span-4">
            {invoices.length === 0 ? (
              <ErpEmptyState
                title="No Supplier Invoices Found"
                description="Staff stock inward submissions for POs appear here for Admin reconciliation & GRN approval."
              />
            ) : (
              <div className="divide-y divide-slate-200 max-h-[680px] overflow-y-auto">
                {invoices.map((inv) => (
                  <button
                    key={inv._id}
                    type="button"
                    onClick={() => void selectInvoice(inv)}
                    className={`w-full text-left p-3.5 transition-colors cursor-pointer ${
                      detail?._id === inv._id ? 'bg-blue-50/90 border-l-4 border-l-blue-700' : 'hover:bg-slate-50'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="font-mono font-bold text-xs text-blue-950">Inv: {inv.invoiceNumber}</p>
                        <p className="text-[11px] text-slate-500">
                          PO: <strong className="font-mono">{inv.poNumber}</strong> · {formatDateDMY(inv.invoiceDate)}
                        </p>
                      </div>
                      <ErpStatusBadge
                        status={RECON_BADGE_MAP[inv.reconciliationStatus] || 'pending'}
                        label={inv.reconciliationStatus}
                      />
                    </div>
                    <div className="flex items-center justify-between mt-2 text-[11px]">
                      <span className="font-semibold text-slate-700">{inv.supplierName}</span>
                      <span className="text-slate-500">{inv.items?.length || 0} line(s)</span>
                    </div>
                    <div className="flex items-center justify-between mt-1.5">
                      <ErpStatusBadge status={inv.reviewStatus?.toLowerCase()} label={inv.reviewStatus} />
                      {isFinancial && inv.actualInvoiceTotalPaise != null && (
                        <span className="font-bold text-xs text-slate-900">
                          {formatINRFromPair(inv.actualInvoiceTotalPaise)}
                        </span>
                      )}
                    </div>
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Right Automatic Reconciliation Comparison */}
          <div className="erp-card p-5 lg:col-span-8 space-y-4">
            {!detail ? (
              <div className="text-center py-14 text-xs text-slate-500">
                <ClipboardCheck size={32} className="mx-auto mb-2 text-slate-300" />
                Select a submitted supplier invoice to inspect automatic PO vs Invoice reconciliation and approve GRN posting.
              </div>
            ) : (
              <>
                <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-200 pb-3">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="text-base font-bold text-slate-900 font-mono">
                        {detail.submissionNumber} · Inv {detail.invoiceNumber}
                      </h3>
                      <ErpStatusBadge
                        status={RECON_BADGE_MAP[detail.reconciliationStatus] || 'pending'}
                        label={detail.reconciliationStatus}
                      />
                      <ErpStatusBadge status={detail.reviewStatus?.toLowerCase()} label={detail.reviewStatus} />
                    </div>
                    <p className="text-xs text-slate-600 mt-1">
                      Supplier: <strong>{detail.supplierName}</strong> · PO:{' '}
                      <strong className="font-mono">{detail.poNumber}</strong> · Invoice Date:{' '}
                      {formatDateDMY(detail.invoiceDate)} · Received: {formatDateDMY(detail.receivedDate)}
                    </p>
                    {isFinancial &&
                      detail.attachmentUrl &&
                      /^(https?:\/\/|data:(application\/pdf|image\/(jpeg|jpg|png|webp));base64,)/i.test(
                        String(detail.attachmentUrl).trim()
                      ) && (
                        <a
                          href={detail.attachmentUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 text-xs text-blue-700 font-semibold hover:underline mt-1"
                        >
                          <ExternalLink size={12} /> {detail.attachmentName || 'View Attached Invoice PDF / Photo'}
                        </a>
                      )}
                    {!isFinancial && detail.hasAttachment && (
                      <p className="text-[11px] text-slate-500 mt-1">
                        Attachment on file ({detail.attachmentName || 'Confidential supplier bill'}) — Financial Admin access required
                      </p>
                    )}
                    {detail.grnNumber && (
                      <p className="text-xs text-emerald-700 font-bold mt-1">
                        GRN Posted: <span className="font-mono">{detail.grnNumber}</span> ({formatDateDMY(detail.grnPostedAt)})
                      </p>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {detail.reviewStatus === 'DISCREPANCY_REVIEW' && isFinancial && (
                      <button
                        type="button"
                        onClick={openResolveModal}
                        className="erp-btn-secondary text-xs py-1.5 px-3 border-amber-400 text-amber-900 bg-amber-50 hover:bg-amber-100"
                      >
                        <ShieldAlert size={14} /> Resolve Discrepancies
                      </button>
                    )}
                    {canPostGrnNow && (
                      <button
                        type="button"
                        disabled={saving}
                        onClick={() => void handlePostGrn()}
                        className="erp-btn-primary text-xs py-1.5 px-3"
                      >
                        <Layers size={14} /> Approve &amp; Post GRN to Stock
                      </button>
                    )}
                    {canReceive &&
                      detail.reviewStatus !== 'GRN_POSTED' &&
                      detail.reviewStatus !== 'REJECTED' && (
                        <button
                          type="button"
                          onClick={() => setRejectOpen(true)}
                          className="text-xs font-bold text-rose-700 hover:underline px-2 cursor-pointer"
                        >
                          <XCircle size={13} className="inline mr-0.5" /> Reject
                        </button>
                      )}
                  </div>
                </div>

                {/* Financial Reconciliation Summary Cards (Financial Roles Only) */}
                {isFinancial ? (
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                    <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200">
                      <p className="text-slate-500">Expected Comparable PO Value</p>
                      <p className="font-bold text-sm text-slate-900">{formatINRFromPair(detail.expectedComparableTotalPaise)}</p>
                    </div>
                    <div className="p-2.5 rounded-lg bg-blue-50 border border-blue-200">
                      <p className="text-slate-600">Actual Supplier Invoice Total</p>
                      <p className="font-bold text-sm text-blue-950">{formatINRFromPair(detail.actualInvoiceTotalPaise)}</p>
                    </div>
                    <div
                      className={`p-2.5 rounded-lg border ${
                        Number(detail.totalVariancePaise || 0) === 0
                          ? 'bg-emerald-50 border-emerald-200'
                          : 'bg-amber-50 border-amber-300'
                      }`}
                    >
                      <p className="text-slate-600">Value Variance (Actual − PO)</p>
                      <p className="font-bold text-sm text-slate-900">
                        {Number(detail.totalVariancePaise || 0) > 0 ? '+' : ''}
                        {formatINRFromPair(detail.totalVariancePaise)}
                      </p>
                    </div>
                    <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200">
                      <p className="text-slate-500">Invoice GST / Discount</p>
                      <p className="font-semibold text-slate-800">
                        GST {formatINRFromPair(detail.actualGstTotalPaise)} · Disc {formatINRFromPair(detail.actualDiscountTotalPaise)}
                      </p>
                    </div>
                  </div>
                ) : (
                  <ErpRestrictedPanel
                    title="Wholesale Rate & Financial Variance Hidden"
                    description="Quantity reconciliation & discrepancy flags are shown below; wholesale agreed prices, invoice financial totals & variances require Financial Admin access."
                  />
                )}

                {/* Discrepancy Summary Box */}
                {Array.isArray(detail.discrepancySummary) && detail.discrepancySummary.length > 0 && (
                  <div className="p-3 rounded-lg bg-amber-50 border border-amber-300 text-xs space-y-1">
                    <p className="font-bold text-amber-950 flex items-center gap-1.5">
                      <FileWarning size={14} className="text-amber-700" /> Discrepancies Detected ({detail.discrepancySummary.length}) — Original PO Unmodified
                    </p>
                    <ul className="list-disc pl-5 text-amber-900 space-y-0.5">
                      {detail.discrepancySummary.map((msg: string, idx: number) => (
                        <li key={idx}>{msg}</li>
                      ))}
                    </ul>
                    {detail.adminResolutionNotes && (
                      <p className="text-emerald-800 font-semibold pt-1 border-t border-amber-200">
                        Admin Resolution Note: {detail.adminResolutionNotes}
                      </p>
                    )}
                  </div>
                )}

                {/* Missing / Pending PO Products Box */}
                {Array.isArray(detail.missingProductsSummary) && detail.missingProductsSummary.length > 0 && (
                  <div className="p-3 rounded-lg bg-blue-50/70 border border-blue-200 text-xs">
                    <p className="font-bold text-blue-950 mb-1">
                      Remaining Pending PO Items (PO stays open until fulfilled or resolved):
                    </p>
                    <div className="flex flex-wrap gap-2">
                      {detail.missingProductsSummary.map((m: any, idx: number) => (
                        <span key={idx} className="px-2 py-0.5 rounded bg-white border border-blue-200 font-semibold text-blue-900">
                          {m.productName}: {m.remainingPackages} {m.packageType} pending (of {m.orderedPackages})
                        </span>
                      ))}
                    </div>
                  </div>
                )}

                {/* Line-level Automatic Comparison Table */}
                <div className="overflow-x-auto border border-slate-200 rounded-lg">
                  <table className="w-full text-left erp-table text-xs">
                    <thead>
                      <tr>
                        <th>Product / Package / Batch</th>
                        <th className="text-right">Ord</th>
                        <th className="text-right">Prev</th>
                        <th className="text-right">Inv Recd</th>
                        <th className="text-right">Pend / Exc</th>
                        <th className="text-right">MRP (Mst → Inv)</th>
                        {isFinancial && (
                          <>
                            <th className="text-right">Agreed Rate</th>
                            <th className="text-right">Inv Rate</th>
                            <th className="text-right">GST / Disc Var</th>
                            <th className="text-right">Line Total (Diff)</th>
                          </>
                        )}
                        <th>Status / Resolution</th>
                      </tr>
                    </thead>
                    <tbody>
                      {(detail.items || []).map((it: any) => (
                        <tr key={it._id} className={it.lineStatus === 'Discrepancy' ? 'bg-amber-50/40' : ''}>
                          <td>
                            <p className="font-bold text-slate-900">
                              {it.productName}{' '}
                              {it.isUnexpectedProduct && (
                                <span className="ml-1 px-1.5 py-0.5 text-[10px] font-bold bg-rose-100 text-rose-800 rounded">
                                  UNEXPECTED
                                </span>
                              )}
                            </p>
                            <p className="text-[11px] text-slate-500">
                              {it.packageType} ({it.packSize} {it.measurementUnit}) · Batch{' '}
                              <strong className="font-mono">{it.batchNumber}</strong>
                              {it.expiryDate ? ` · Exp ${formatDateDMY(it.expiryDate)}` : ''}
                            </p>
                            {it.remarks && <p className="text-[11px] italic text-slate-500">{it.remarks}</p>}
                          </td>
                          <td className="text-right font-mono">{it.orderedPackages}</td>
                          <td className="text-right font-mono">{it.previouslyReceivedPackages}</td>
                          <td className="text-right font-mono font-bold">
                            {it.receivedPackages}
                            {(it.freeQtyPackages > 0 || it.damagedQtyPackages > 0 || it.rejectedQtyPackages > 0) && (
                              <div className="text-[10px] font-normal text-slate-500">
                                {it.freeQtyPackages > 0 ? `+${it.freeQtyPackages} free ` : ''}
                                {it.damagedQtyPackages > 0 ? `· ${it.damagedQtyPackages} dmg ` : ''}
                                {it.rejectedQtyPackages > 0 ? `· ${it.rejectedQtyPackages} rej` : ''}
                              </div>
                            )}
                          </td>
                          <td className="text-right font-mono">
                            <span>{it.pendingPackagesAfter}</span>
                            {it.excessPackages > 0 && (
                              <span className="block text-[10px] font-bold text-rose-700">+{it.excessPackages} EXCESS</span>
                            )}
                          </td>
                          <td className="text-right font-mono">
                            {it.masterMrpPerPackagePaise ? formatINRFromPair(it.masterMrpPerPackagePaise) : '—'} →{' '}
                            <strong>{formatINRFromPair(it.printedMrpPerPackagePaise, it.printedMrpPerPackage)}</strong>
                          </td>
                          {isFinancial && (
                            <>
                              <td className="text-right font-mono">
                                {it.isUnexpectedProduct ? 'N/A' : formatINRFromPair(it.agreedRatePerPackagePaise)}
                              </td>
                              <td className="text-right font-mono font-bold">
                                {formatINRFromPair(it.wholesaleRatePerPackagePaise, it.wholesaleRatePerPackage)}
                                {it.rateVariancePerPackagePaise != null && it.rateVariancePerPackagePaise !== 0 && (
                                  <span className="block text-[10px] text-amber-800">
                                    {it.rateVariancePerPackagePaise > 0 ? '+' : ''}
                                    {formatINRFromPair(it.rateVariancePerPackagePaise)}
                                  </span>
                                )}
                              </td>
                              <td className="text-right font-mono text-[11px]">
                                <div>
                                  GST {it.gstPercent}% ({it.taxBasis})
                                  {it.gstVariancePaise != null && Math.abs(it.gstVariancePaise) > 2 && (
                                    <span className="text-amber-800 block">ΔGST {formatINRFromPair(it.gstVariancePaise)}</span>
                                  )}
                                </div>
                                {it.discountVariancePaise != null && Math.abs(it.discountVariancePaise) > 2 && (
                                  <span className="text-amber-800 block">ΔDisc {formatINRFromPair(it.discountVariancePaise)}</span>
                                )}
                              </td>
                              <td className="text-right font-mono font-bold">
                                {formatINRFromPair(it.lineTotalAmountPaise)}
                                {it.lineTotalVariancePaise != null && it.lineTotalVariancePaise !== 0 && (
                                  <span className="block text-[10px] text-amber-800">
                                    Δ {formatINRFromPair(it.lineTotalVariancePaise)}
                                  </span>
                                )}
                              </td>
                            </>
                          )}
                          <td>
                            <ErpStatusBadge
                              status={RECON_BADGE_MAP[it.lineStatus] || 'pending'}
                              label={it.lineStatus}
                            />
                            {Array.isArray(it.discrepancyFlags) && it.discrepancyFlags.length > 0 && (
                              <div className="flex flex-wrap gap-1 mt-1">
                                {it.discrepancyFlags.map((flag: string) => (
                                  <span
                                    key={flag}
                                    className="px-1 py-0.5 rounded bg-amber-100 text-amber-900 text-[9px] font-bold"
                                  >
                                    {flag}
                                  </span>
                                ))}
                              </div>
                            )}
                            {it.resolutionAction && it.resolutionAction !== 'NONE' && (
                              <div className="mt-1 text-[10px] text-emerald-800 font-semibold">
                                <CheckCircle2 size={10} className="inline mr-0.5" />
                                {it.resolutionAction} ({it.approvedPackages} pkg)
                              </div>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </>
            )}
          </div>
        </div>
      )}

      {/* Admin Discrepancy Resolution Modal */}
      <ErpModal
        open={resolveOpen}
        onClose={() => setResolveOpen(false)}
        title={`Resolve Reconciliation Discrepancies — ${detail?.invoiceNumber || ''}`}
        subtitle="Original PO quantities and rates remain unmodified for auditability."
        size="xl"
      >
        <form onSubmit={handleSaveResolution} className="space-y-4 text-xs">
          <div className="space-y-2 max-h-[420px] overflow-y-auto pr-1">
            {(detail?.items || []).map((it: any) => {
              const val = lineResolutions[it._id];
              if (!val) return null;
              return (
                <div
                  key={it._id}
                  className={`p-3 rounded-lg border space-y-2 ${
                    it.lineStatus === 'Discrepancy' ? 'border-amber-300 bg-amber-50/40' : 'border-slate-200 bg-slate-50'
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <span className="font-bold text-slate-900">{it.productName}</span> · Batch{' '}
                      <span className="font-mono">{it.batchNumber}</span> ({it.receivedPackages} {it.packageType} submitted)
                    </div>
                    <ErpStatusBadge
                      status={RECON_BADGE_MAP[it.lineStatus] || 'pending'}
                      label={it.lineStatus}
                    />
                  </div>
                  {it.discrepancyFlags?.length > 0 && (
                    <p className="text-[11px] font-semibold text-amber-900">
                      <AlertTriangle size={12} className="inline mr-1" />
                      Flags: {it.discrepancyFlags.join(', ')}
                    </p>
                  )}
                  <div className="grid grid-cols-1 sm:grid-cols-5 gap-2">
                    <div>
                      <label className="font-bold text-slate-700">Resolution Action</label>
                      <select
                        value={val.resolutionAction}
                        onChange={(e) =>
                          setLineResolutions((p) => ({
                            ...p,
                            [it._id]: { ...p[it._id], resolutionAction: e.target.value },
                          }))
                        }
                        className="erp-input mt-1 text-xs"
                      >
                        <option value="NONE">No Action Needed</option>
                        <option value="ACCEPT_AS_BILLED">Accept As Billed</option>
                        <option value="ACCEPT_UP_TO_PO">Accept Up To PO Qty</option>
                        <option value="ADD_TO_GRN">Approve Unexpected Item in GRN</option>
                        <option value="CREDIT_NOTE_PENDING">Accept Qty + Supplier Credit Note</option>
                        <option value="RETURN_EXCESS">Return Excess to Supplier</option>
                        <option value="REJECT_LINE">Reject Line</option>
                      </select>
                    </div>
                    <div>
                      <label className="font-bold text-slate-700">Approved Pkgs</label>
                      <input
                        type="number"
                        step="0.01"
                        min="0"
                        value={val.approvedPackages}
                        onChange={(e) =>
                          setLineResolutions((p) => ({
                            ...p,
                            [it._id]: { ...p[it._id], approvedPackages: e.target.value },
                          }))
                        }
                        className="erp-input mt-1 text-xs"
                      />
                    </div>
                    <div>
                      <label className="font-bold text-slate-700">Approved Rate / Pkg (₹)</label>
                      <input
                        type="number"
                        step="0.01"
                        min="0"
                        value={val.approvedRatePerPackage}
                        onChange={(e) =>
                          setLineResolutions((p) => ({
                            ...p,
                            [it._id]: { ...p[it._id], approvedRatePerPackage: e.target.value },
                          }))
                        }
                        className="erp-input mt-1 text-xs"
                      />
                    </div>
                    <div className="sm:col-span-2">
                      <label className="font-bold text-slate-700">Line Resolution Reason *</label>
                      <input
                        value={val.resolutionNote}
                        onChange={(e) =>
                          setLineResolutions((p) => ({
                            ...p,
                            [it._id]: { ...p[it._id], resolutionNote: e.target.value },
                          }))
                        }
                        placeholder="e.g., Supplier revised rate approved / excess accepted"
                        className="erp-input mt-1 text-xs"
                      />
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          <div>
            <label className="font-bold text-slate-700">Overall Admin Resolution Notes *</label>
            <input
              required
              value={adminResolutionNotes}
              onChange={(e) => setAdminResolutionNotes(e.target.value)}
              placeholder="Document authorization for variances, unexpected products, or excess quantities"
              className="erp-input mt-1"
            />
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setResolveOpen(false)} className="erp-btn-secondary">
              Cancel
            </button>
            <button type="submit" disabled={saving} className="erp-btn-primary">
              Save Documented Resolution
            </button>
          </div>
        </form>
      </ErpModal>

      {/* Reject Invoice Modal */}
      <ErpModal
        open={rejectOpen}
        onClose={() => setRejectOpen(false)}
        title={`Reject Supplier Invoice — ${detail?.invoiceNumber || ''}`}
        size="md"
      >
        <form onSubmit={handleReject} className="space-y-3 text-xs">
          <div>
            <label className="font-bold text-slate-700">Rejection Reason *</label>
            <textarea
              required
              rows={3}
              value={rejectReason}
              onChange={(e) => setRejectReason(e.target.value)}
              placeholder="Explain why this invoice submission is rejected (zero stock will be posted)"
              className="erp-input mt-1"
            />
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setRejectOpen(false)} className="erp-btn-secondary">
              Cancel
            </button>
            <button type="submit" disabled={saving} className="erp-btn-danger">
              Reject Submission
            </button>
          </div>
        </form>
      </ErpModal>
    </div>
  );
};
