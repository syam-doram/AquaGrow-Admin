import React, { useCallback, useEffect, useState } from 'react';
import { CheckCircle2, FileText, PackageCheck, Plus, Printer, RefreshCw, RotateCcw } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import {
  ErpEmptyState,
  ErpErrorBanner,
  ErpKpiCard,
  ErpLoadingState,
  ErpModal,
  ErpPageHeader,
  ErpPrintLetterhead,
  ErpRestrictedPanel,
  ErpStatusBadge,
  ErpSuccessBanner,
} from '../components/ErpUi';
import { hasErpPermission, isFinancialRole } from '../rbac/erpPermissions';
import { shopErpApi } from '../services/shopErpApi';
import {
  formatDateDMY,
  formatErpError,
  formatIndianNumber,
  formatINRFromPair,
  generateIdempotencyKey,
} from '../utils/formatters';

export const ErpReturnsConsignmentPage: React.FC = () => {
  const { user } = useAuth();
  const isFinancial = isFinancialRole(user?.role, user?.backendRole);
  const canSaleReturn = hasErpPermission(user?.role, 'sales:return', user?.backendRole);
  const canPurchase = hasErpPermission(user?.role, 'purchases:view', user?.backendRole);
  const canCreateSupplierReturn = hasErpPermission(user?.role, 'purchases:create', user?.backendRole);
  const canApproveFinancialPurchase =
    isFinancial && hasErpPermission(user?.role, 'purchases:rates:view', user?.backendRole);

  const [tab, setTab] = useState<'sales' | 'supplier' | 'consignment'>('sales');
  const [saleReturns, setSaleReturns] = useState<any[]>([]);
  const [invoices, setInvoices] = useState<any[]>([]);
  const [supplierReturns, setSupplierReturns] = useState<any[]>([]);
  const [suppliers, setSuppliers] = useState<any[]>([]);
  const [consignmentSummary, setConsignmentSummary] = useState<any>({ totalConsignmentBatches: 0, batches: [] });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  // Farmer sale return modal
  const [saleRetOpen, setSaleRetOpen] = useState(false);
  const [saleRetKey, setSaleRetKey] = useState(() => generateIdempotencyKey('sret'));
  const [selectedInvoiceId, setSelectedInvoiceId] = useState('');
  const [selectedInvoiceDoc, setSelectedInvoiceDoc] = useState<any>(null);
  const [returnItemLines, setReturnItemLines] = useState<Array<{ productId: string; saleLineId?: string; productName: string; maxQty: number; qty: string; condition: 'resalable' | 'damaged' | 'expired' }>>([]);
  const [refundMethod, setRefundMethod] = useState<'Credit Adjustment' | 'Cash' | 'UPI' | 'Bank'>('Credit Adjustment');
  const [saleRetReason, setSaleRetReason] = useState('');

  // Print CN modal
  const [creditNoteDoc, setCreditNoteDoc] = useState<any>(null);

  // Supplier return modal
  const [supRetOpen, setSupRetOpen] = useState(false);
  const [supRetKey, setSupRetKey] = useState(() => generateIdempotencyKey('supret'));
  const [supId, setSupId] = useState('');
  const [supBatches, setSupBatches] = useState<any[]>([]);
  const [supBatchId, setSupBatchId] = useState('');
  const [supQty, setSupQty] = useState('');
  const [supReasonCategory, setSupReasonCategory] = useState<'unsold_returnable' | 'expired' | 'damaged' | 'unsold_consignment' | 'defective' | 'other'>('unsold_returnable');
  const [supCondition, setSupCondition] = useState<'unsold_good' | 'expired' | 'damaged' | 'consignment_unsold'>('unsold_good');
  const [supSettlementMode, setSupSettlementMode] = useState<'payable_adjustment' | 'cash_refund' | 'replacement' | 'consignment_closure'>('payable_adjustment');
  const [supReason, setSupReason] = useState('');

  // Approve supplier return
  const [approveSupRet, setApproveSupRet] = useState<any>(null);
  const [cnInput, setCnInput] = useState('');

  // Settle consignment modal
  const [settleBatchModal, setSettleBatchModal] = useState<any>(null);
  const [settleKey, setSettleKey] = useState(() => generateIdempotencyKey('cset'));
  const [settleQty, setSettleQty] = useState('');
  const [unitPayout, setUnitPayout] = useState('');
  const [recordImmediatePmt, setRecordImmediatePmt] = useState(false);
  const [pmtMethod, setPmtMethod] = useState<'Bank' | 'Cash' | 'UPI' | 'Cheque'>('Bank');
  const [pmtRef, setPmtRef] = useState('');

  const loadAll = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [srRes, invRes] = await Promise.all([
        shopErpApi.listSaleReturns(),
        shopErpApi.listSales({ paginate: true, limit: 100 }),
      ]);
      setSaleReturns(Array.isArray(srRes) ? srRes : []);
      setInvoices((invRes?.items || invRes || []).filter((i: any) => i.status !== 'cancelled'));

      if (canPurchase) {
        const [supRetRes, supListRes, consRes] = await Promise.all([
          shopErpApi.listSupplierReturns(),
          shopErpApi.listSuppliers({ limit: 200, paginate: true }),
          shopErpApi.getConsignmentSummary(),
        ]);
        setSupplierReturns(Array.isArray(supRetRes) ? supRetRes : []);
        setSuppliers(supListRes?.items || supListRes || []);
        setConsignmentSummary(consRes || { totalConsignmentBatches: 0, batches: [] });
      }
    } catch (e) {
      setError(formatErpError(e));
    } finally {
      setLoading(false);
    }
  }, [canPurchase]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const handleSelectInvoice = async (invId: string) => {
    setSelectedInvoiceId(invId);
    if (!invId) {
      setSelectedInvoiceDoc(null);
      setReturnItemLines([]);
      return;
    }
    try {
      const full = await shopErpApi.getSale(invId);
      setSelectedInvoiceDoc(full);
      if (full.customerType === 'walk_in') setRefundMethod('Cash');
      setReturnItemLines(
        (full.items || []).map((it: any) => ({
          productId: String(it.productId?._id || it.productId), saleLineId: it.saleLineId,
          productName: (it.productName || it.productId?.name || "Product") + (it.batchNumber ? " — Batch " + it.batchNumber : ""),
          maxQty: Number(it.quantity || 0),
          qty: '0',
          condition: 'resalable',
        }))
      );
    } catch (e) {
      setError(formatErpError(e));
    }
  };

  const handleCreateSaleReturn = async (e: React.FormEvent) => {
    e.preventDefault();
    const lines = returnItemLines.filter((l) => Number(l.qty) > 0);
    if (!selectedInvoiceId || lines.length === 0) return;
    setSaving(true);
    setError(null);
    setSuccess(null);
    try {
      const res = await shopErpApi.createSaleReturn(
        selectedInvoiceId,
        {
          items: lines.map((l) => ({ productId: l.productId, saleLineId: l.saleLineId, quantity: Number(l.qty), condition: l.condition })),
          refundMethod,
          reason: saleRetReason.trim() || 'Customer return',
        },
        saleRetKey
      );
      setSuccess(`Sales Return ${res.returnNumber} / Credit Note ${res.creditNoteNumber || ''} recorded.`);
      setSaleRetOpen(false);
      await loadAll();
    } catch (err) {
      setError(formatErpError(err));
    } finally {
      setSaving(false);
    }
  };

  const openSupplierBatches = async (supplierId: string) => {
    setSupId(supplierId);
    setSupBatchId('');
    if (!supplierId) {
      setSupBatches([]);
      return;
    }
    try {
      const batches = await shopErpApi.listInventoryBatches({ limit: 300 });
      setSupBatches(
        (batches || []).filter((b: any) => String(b.supplierId?._id || b.supplierId) === supplierId && (b.availableQuantity || 0) > 0)
      );
    } catch {
      setSupBatches([]);
    }
  };

  const handleCreateSupplierReturn = async (e: React.FormEvent) => {
    e.preventDefault();
    const chosenBatch = supBatches.find((b) => b._id === supBatchId);
    if (!supId || !chosenBatch || Number(supQty) <= 0) return;
    setSaving(true);
    setError(null);
    try {
      const created = await shopErpApi.createSupplierReturn(
        {
          supplierId: supId,
          reasonCategory: supReasonCategory,
          settlementMode: supSettlementMode,
          reason: supReason.trim() || 'Supplier stock return',
          items: [
            {
              productId: String(chosenBatch.productId?._id || chosenBatch.productId),
              batchId: chosenBatch._id,
              quantity: Number(supQty),
              condition: supCondition,
            },
          ],
        },
        supRetKey
      );
      setSuccess(`Supplier Return ${created.returnNumber || ''} created as draft.`);
      setSupRetOpen(false);
      await loadAll();
    } catch (err) {
      setError(formatErpError(err));
    } finally {
      setSaving(false);
    }
  };

  const handleApproveSupplierReturn = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!approveSupRet) return;
    setSaving(true);
    setError(null);
    try {
      const res = await shopErpApi.approveSupplierReturn(approveSupRet._id, {
        creditNoteNumber: cnInput.trim() || undefined,
      });
      setSuccess(`Supplier Return ${res.returnNumber} approved (Status: ${res.status}).`);
      setApproveSupRet(null);
      await loadAll();
    } catch (err) {
      setError(formatErpError(err));
    } finally {
      setSaving(false);
    }
  };

  const handleSettleConsignment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!settleBatchModal || Number(settleQty) <= 0) return;
    setSaving(true);
    setError(null);
    try {
      const res = await shopErpApi.settleConsignment(
        {
          supplierId: String(settleBatchModal.supplierId?._id || settleBatchModal.supplierId),
          items: [
            {
              batchId: settleBatchModal._id,
              settleQty: Number(settleQty),
              unitPayout: unitPayout ? Number(unitPayout) : undefined,
            },
          ],
          recordImmediatePayment: recordImmediatePmt,
          paymentMethod: pmtMethod,
          referenceNumber: pmtRef.trim() || undefined,
        },
        settleKey
      );
      setSuccess(`Consignment Settlement ${res.settlement?.settlementNumber || ''} posted.`);
      setSettleBatchModal(null);
      await loadAll();
    } catch (err) {
      setError(formatErpError(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-5">
      <ErpPageHeader
        title="Returns & Consignment Settlements"
        subtitle="Farmer sales returns (CN-* credit notes with damaged/expired quarantine), Supplier returns (SRET-*), and Consignment settlements"
        badge="RET / CN / SRET / CSET"
        breadcrumbs={[{ label: 'KAKATIYA AQUA NEEDS' }, { label: 'Returns & Consignment' }]}
        actions={
          <button type="button" onClick={() => void loadAll()} className="erp-btn-secondary">
            <RefreshCw size={15} /> Refresh
          </button>
        }
      />

      {error && <ErpErrorBanner message={error} onRetry={() => void loadAll()} onDismiss={() => setError(null)} />}
      {success && <ErpSuccessBanner message={success} onDismiss={() => setSuccess(null)} />}

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <ErpKpiCard label="Farmer Sales Returns" value={saleReturns.length} sublabel="Credit notes CN-* issued" tone="royal" icon={<RotateCcw size={18} />} />
        <ErpKpiCard label="Supplier Returns" value={supplierReturns.length} sublabel="SRET-* draft & settled" tone="amber" icon={<FileText size={18} />} />
        <ErpKpiCard label="Consignment Batches" value={consignmentSummary.totalConsignmentBatches || 0} sublabel="Zero payable until sold" tone="emerald" icon={<PackageCheck size={18} />} />
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 flex-wrap">
          <button type="button" onClick={() => setTab('sales')} className={tab === 'sales' ? 'erp-btn-primary py-1.5 text-xs' : 'erp-btn-secondary py-1.5 text-xs'}>
            Farmer Sales Returns ({saleReturns.length})
          </button>
          {canPurchase && (
            <>
              <button type="button" onClick={() => setTab('supplier')} className={tab === 'supplier' ? 'erp-btn-primary py-1.5 text-xs' : 'erp-btn-secondary py-1.5 text-xs'}>
                Supplier Returns ({supplierReturns.length})
              </button>
              <button type="button" onClick={() => setTab('consignment')} className={tab === 'consignment' ? 'erp-btn-primary py-1.5 text-xs' : 'erp-btn-secondary py-1.5 text-xs'}>
                Consignment Stock ({consignmentSummary.totalConsignmentBatches || 0})
              </button>
            </>
          )}
        </div>

        <div className="flex gap-2">
          {tab === 'sales' && canSaleReturn && (
            <button type="button" onClick={() => { setSaleRetKey(generateIdempotencyKey('sret')); setSaleRetOpen(true); }} className="erp-btn-primary py-1.5 text-xs">
              <Plus size={14} /> Record Farmer Return
            </button>
          )}
          {tab === 'supplier' && canCreateSupplierReturn && (
            <button type="button" onClick={() => { setSupRetKey(generateIdempotencyKey('supret')); setSupRetOpen(true); }} className="erp-btn-primary py-1.5 text-xs">
              <Plus size={14} /> New Supplier Return
            </button>
          )}
        </div>
      </div>

      {loading ? (
        <ErpLoadingState />
      ) : tab === 'sales' ? (
        saleReturns.length === 0 ? (
          <ErpEmptyState title="No farmer sales returns recorded" description="Sales returns restore resalable batches via FEFO or isolate damaged/expired items." />
        ) : (
          <div className="erp-card overflow-x-auto">
            <table className="erp-table">
              <thead>
                <tr>
                  <th>Return / Credit Note #</th>
                  <th>Date (IST)</th>
                  <th>Invoice #</th>
                  <th>Refund Method</th>
                  <th>Refund Amount</th>
                  <th>Status</th>
                  <th className="text-right no-print">Print</th>
                </tr>
              </thead>
              <tbody>
                {saleReturns.map((r) => (
                  <tr key={r._id}>
                    <td className="font-mono text-xs font-bold text-blue-900">
                      {r.returnNumber}
                      <div className="text-[11px] font-normal text-slate-600">{r.creditNoteNumber || `CN-${r.returnNumber}`}</div>
                    </td>
                    <td className="text-xs">{formatDateDMY(r.createdAt)}</td>
                    <td className="font-mono text-xs">{r.invoiceId?.invoiceNumber || '—'}</td>
                    <td className="text-xs">{r.refundMethod}</td>
                    <td className="font-semibold text-blue-900">{formatINRFromPair(r.totalRefundPaise, r.totalRefund)}</td>
                    <td><ErpStatusBadge status={r.refundStatus || 'processed'} /></td>
                    <td className="text-right no-print">
                      <button
                        type="button"
                        onClick={async () => {
                          try {
                            setCreditNoteDoc(await shopErpApi.getSaleReturnCreditNote(r._id));
                          } catch (err) {
                            setError(formatErpError(err));
                          }
                        }}
                        className="erp-btn-secondary py-1 px-2 text-xs"
                      >
                        <Printer size={13} /> Credit Note
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )
      ) : tab === 'supplier' ? (
        supplierReturns.length === 0 ? (
          <ErpEmptyState title="No supplier returns recorded" description="Create draft supplier return notes (SRET-*) for expired, damaged, or unsold returnable batches." />
        ) : (
          <div className="erp-card overflow-x-auto">
            <table className="erp-table">
              <thead>
                <tr>
                  <th>Return #</th>
                  <th>Supplier</th>
                  <th>Reason / Mode</th>
                  <th>Credit Note</th>
                  <th>{isFinancial ? 'Value' : 'Restricted Value'}</th>
                  <th>Status</th>
                  <th className="text-right">Action</th>
                </tr>
              </thead>
              <tbody>
                {supplierReturns.map((r) => (
                  <tr key={r._id}>
                    <td className="font-mono text-xs font-bold text-blue-900">{r.returnNumber}</td>
                    <td className="font-semibold">{r.supplierId?.name || 'Supplier'}</td>
                    <td className="text-xs">
                      <span className="capitalize">{String(r.reasonCategory || '').replace(/_/g, ' ')}</span>
                      <div className="text-slate-500">{r.settlementMode}</div>
                    </td>
                    <td className="text-xs font-mono">{r.creditNoteNumber || 'Pending'}</td>
                    <td className="text-xs font-semibold">
                      {isFinancial ? formatINRFromPair(r.totalCreditAmountPaise, r.totalCreditAmount) : 'Restricted'}
                    </td>
                    <td><ErpStatusBadge status={r.status} /></td>
                    <td className="text-right">
                      {r.status === 'DRAFT' && canApproveFinancialPurchase ? (
                        <button
                          type="button"
                          onClick={() => {
                            setApproveSupRet(r);
                            setCnInput(r.creditNoteNumber || '');
                          }}
                          className="erp-btn-primary py-1 px-2 text-xs"
                        >
                          <CheckCircle2 size={13} /> Approve
                        </button>
                      ) : (
                        <span className="text-xs text-slate-500">{r.status}</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )
      ) : (
        <div className="space-y-4">
          {!isFinancial && (
            <ErpRestrictedPanel
              title="Consignment Valuation & Settlement Action Restricted"
              description="Inventory staff can inspect consignment sold/unsettled quantities, while monetary payout settlement requires Owner or Finance Admin approval."
            />
          )}
          {(consignmentSummary.batches || []).length === 0 ? (
            <ErpEmptyState title="No consignment batches present" description="Consignment POs/GRNs appear here; supplier payables trigger only as units sell." />
          ) : (
            <div className="erp-card overflow-x-auto">
              <table className="erp-table">
                <thead>
                  <tr>
                    <th>Batch #</th>
                    <th>Product</th>
                    <th>Received</th>
                    <th>Available</th>
                    <th>Sold Qty</th>
                    <th>Settled Qty</th>
                    <th>Unsettled Sold</th>
                    <th className="text-right">Settle Action</th>
                  </tr>
                </thead>
                <tbody>
                  {(consignmentSummary.batches || []).map((b: any) => (
                    <tr key={b._id}>
                      <td className="font-mono text-xs font-bold">{b.batchNumber}</td>
                      <td>
                        <div className="font-semibold text-slate-900">{b.productId?.name || 'Product'}</div>
                        <div className="text-xs text-slate-500">{b.productId?.code}</div>
                      </td>
                      <td className="text-xs">{formatIndianNumber(b.initialQuantity ?? b.quantity)}</td>
                      <td className="text-xs">{formatIndianNumber(b.availableQuantity)}</td>
                      <td className="text-xs font-semibold">{formatIndianNumber(b.soldQuantity || 0)}</td>
                      <td className="text-xs">{formatIndianNumber(b.settledQuantity || 0)}</td>
                      <td className="font-bold text-blue-900">{formatIndianNumber(b.unsettledSoldQuantity || 0)}</td>
                      <td className="text-right">
                        {canApproveFinancialPurchase && (b.unsettledSoldQuantity || 0) > 0 ? (
                          <button
                            type="button"
                            onClick={() => {
                              setSettleKey(generateIdempotencyKey('cset'));
                              setSettleBatchModal(b);
                              setSettleQty(String(b.unsettledSoldQuantity));
                              setUnitPayout('');
                            }}
                            className="erp-btn-primary py-1 px-2.5 text-xs"
                          >
                            Settle Sold Units
                          </button>
                        ) : (
                          <span className="text-xs text-slate-400">
                            {(b.unsettledSoldQuantity || 0) > 0 ? 'Finance Only' : 'All Sold Units Settled'}
                          </span>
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

      {/* Create Farmer Sales Return Modal */}
      <ErpModal open={saleRetOpen} onClose={() => setSaleRetOpen(false)} title="Record Farmer Sales Return" subtitle="Generates CN-* Credit Note • Damaged/expired quarantined" size="lg">
        <form onSubmit={handleCreateSaleReturn} className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Invoice *</label>
              <select required value={selectedInvoiceId} onChange={(e) => void handleSelectInvoice(e.target.value)} className="erp-input">
                <option value="">Select active invoice...</option>
                {invoices.map((inv) => (
                  <option key={inv._id} value={inv._id}>
                    {inv.invoiceNumber} — {inv.customerType === 'walk_in' ? inv.walkInCustomer?.name || 'Walk-in' : 'Farmer'} ({formatDateDMY(inv.createdAt)})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Refund Method *</label>
              <select value={refundMethod} onChange={(e) => setRefundMethod(e.target.value as any)} className="erp-input">
                {selectedInvoiceDoc?.customerType !== 'walk_in' && <option value="Credit Adjustment">Credit Adjustment</option>}
                <option value="Cash">Cash</option>
                <option value="UPI">UPI</option>
                <option value="Bank">Bank</option>
              </select>
            </div>
          </div>

          {returnItemLines.length > 0 && (
            <div className="border border-slate-200 rounded-lg overflow-hidden">
              <table className="erp-table text-xs">
                <thead>
                  <tr>
                    <th>Product</th>
                    <th>Invoiced Qty</th>
                    <th>Return Qty</th>
                    <th>Condition Pool</th>
                  </tr>
                </thead>
                <tbody>
                  {returnItemLines.map((line, idx) => (
                    <tr key={line.saleLineId || line.productId + "-" + idx}>
                      <td className="font-semibold">{line.productName}</td>
                      <td>{line.maxQty}</td>
                      <td>
                        <input
                          type="number"
                          step="0.01"
                          min="0"
                          max={line.maxQty}
                          value={line.qty}
                          onChange={(e) =>
                            setReturnItemLines((prev) => prev.map((x, i) => (i === idx ? { ...x, qty: e.target.value } : x)))
                          }
                          className="erp-input w-24 text-xs"
                        />
                      </td>
                      <td>
                        <select
                          value={line.condition}
                          onChange={(e) =>
                            setReturnItemLines((prev) =>
                              prev.map((x, i) => (i === idx ? { ...x, condition: e.target.value as any } : x))
                            )
                          }
                          className="erp-input text-xs"
                        >
                          <option value="resalable">Resalable (Back to Sellable Batch)</option>
                          <option value="damaged">Damaged (Quarantine Pool Only)</option>
                          <option value="expired">Expired (Quarantine Pool Only)</option>
                        </select>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Return Reason *</label>
            <input required value={saleRetReason} onChange={(e) => setSaleRetReason(e.target.value)} className="erp-input" placeholder="e.g. Damaged packaging / unused stock return" />
          </div>

          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setSaleRetOpen(false)} className="erp-btn-secondary">Cancel</button>
            <button type="submit" disabled={saving || !selectedInvoiceId} className="erp-btn-primary">
              {saving ? 'Processing...' : 'Create Sales Return & Credit Note'}
            </button>
          </div>
        </form>
      </ErpModal>

      {/* Print Credit Note Modal */}
      <ErpModal open={Boolean(creditNoteDoc)} onClose={() => setCreditNoteDoc(null)} title="Sales Return Credit Note" size="lg">
        {creditNoteDoc && (
          <ErpPrintLetterhead
            documentTitle="SALES RETURN CREDIT NOTE"
            documentNumber={creditNoteDoc.creditNoteNumber}
            generatedAt={creditNoteDoc.generatedAt}
          >
            <div className="grid grid-cols-2 gap-3 text-xs border-b border-slate-200 pb-3">
              <div>
                <p>Return Number: <strong>{creditNoteDoc.returnNumber}</strong></p>
                <p>Original Invoice: <strong>{creditNoteDoc.invoiceNumber}</strong></p>
                <p>Refund Method: <strong>{creditNoteDoc.refundMethod}</strong></p>
              </div>
              <div className="text-right">
                <p>Taxable Adjustment: <strong>{formatINRFromPair(creditNoteDoc.subtotalRefundPaise)}</strong></p>
                <p>GST Adjustment: <strong>{formatINRFromPair(creditNoteDoc.gstAdjustmentPaise)}</strong></p>
                <p className="text-sm font-bold text-blue-950">Total Refund: {formatINRFromPair(creditNoteDoc.totalRefundPaise)}</p>
              </div>
            </div>
            <p className="text-xs text-slate-700">Reason: {creditNoteDoc.reason || '—'}</p>
          </ErpPrintLetterhead>
        )}
      </ErpModal>

      {/* Supplier Return Create Modal */}
      <ErpModal open={supRetOpen} onClose={() => setSupRetOpen(false)} title="Create Supplier Return (SRET-*)" size="md">
        <form onSubmit={handleCreateSupplierReturn} className="space-y-3">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Supplier *</label>
            <select required value={supId} onChange={(e) => void openSupplierBatches(e.target.value)} className="erp-input">
              <option value="">Select supplier...</option>
              {suppliers.map((s) => (
                <option key={s._id} value={s._id}>{s.name} ({s.code || s.supplierType})</option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Batch *</label>
            <select required value={supBatchId} onChange={(e) => setSupBatchId(e.target.value)} className="erp-input">
              <option value="">Select available batch...</option>
              {supBatches.map((b) => (
                <option key={b._id} value={b._id}>
                  {b.batchNumber} — {b.productId?.name || 'Product'} (Avail: {b.availableQuantity})
                </option>
              ))}
            </select>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Return Quantity *</label>
              <input type="number" step="0.01" min="0.01" required value={supQty} onChange={(e) => setSupQty(e.target.value)} className="erp-input" />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Reason Category</label>
              <select value={supReasonCategory} onChange={(e) => setSupReasonCategory(e.target.value as any)} className="erp-input">
                <option value="unsold_returnable">Unsold Returnable</option>
                <option value="expired">Expired</option>
                <option value="damaged">Damaged</option>
                <option value="unsold_consignment">Unsold Consignment</option>
                <option value="defective">Defective</option>
              </select>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Item Condition</label>
              <select value={supCondition} onChange={(e) => setSupCondition(e.target.value as any)} className="erp-input">
                <option value="unsold_good">Unsold Good</option>
                <option value="expired">Expired</option>
                <option value="damaged">Damaged</option>
                <option value="consignment_unsold">Consignment Unsold</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Settlement Mode</label>
              <select value={supSettlementMode} onChange={(e) => setSupSettlementMode(e.target.value as any)} className="erp-input">
                <option value="payable_adjustment">Payable Adjustment</option>
                <option value="cash_refund">Cash Refund</option>
                <option value="replacement">Replacement</option>
                <option value="consignment_closure">Consignment Closure</option>
              </select>
            </div>
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Reason Notes</label>
            <input value={supReason} onChange={(e) => setSupReason(e.target.value)} className="erp-input" />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setSupRetOpen(false)} className="erp-btn-secondary">Cancel</button>
            <button type="submit" disabled={saving} className="erp-btn-primary">{saving ? 'Saving...' : 'Create Return Draft'}</button>
          </div>
        </form>
      </ErpModal>

      {/* Approve Supplier Return Modal */}
      <ErpModal open={Boolean(approveSupRet)} onClose={() => setApproveSupRet(null)} title={`Approve ${approveSupRet?.returnNumber || ''}`} size="md">
        <form onSubmit={handleApproveSupplierReturn} className="space-y-4">
          <p className="text-xs text-slate-600">
            Approving deducts stock from the linked batches, posts a `SUPPLIER_RETURN_APPROVE` ledger credit note, and adjusts PO payable balances atomically.
          </p>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Supplier Credit Note # (Optional)</label>
            <input value={cnInput} onChange={(e) => setCnInput(e.target.value)} className="erp-input" placeholder="e.g. SUP-CN-001" />
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setApproveSupRet(null)} className="erp-btn-secondary">Cancel</button>
            <button type="submit" disabled={saving} className="erp-btn-primary">{saving ? 'Approving...' : 'Approve & Execute'}</button>
          </div>
        </form>
      </ErpModal>

      {/* Settle Consignment Sold Units Modal */}
      <ErpModal open={Boolean(settleBatchModal)} onClose={() => setSettleBatchModal(null)} title={`Settle Consignment Batch ${settleBatchModal?.batchNumber || ''}`} size="md">
        <form onSubmit={handleSettleConsignment} className="space-y-3">
          <p className="text-xs text-slate-600">
            Product: <strong>{settleBatchModal?.productId?.name}</strong> • Unsettled sold qty:{' '}
            <strong>{settleBatchModal?.unsettledSoldQuantity}</strong>
          </p>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Settle Quantity *</label>
              <input type="number" step="0.01" min="0.01" max={settleBatchModal?.unsettledSoldQuantity} required value={settleQty} onChange={(e) => setSettleQty(e.target.value)} className="erp-input" />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Unit Payout Rate (₹ Optional)</label>
              <input type="number" step="0.01" min="0" value={unitPayout} onChange={(e) => setUnitPayout(e.target.value)} className="erp-input" placeholder="Defaults to batch cost" />
            </div>
          </div>
          <label className="flex items-center gap-2 text-xs font-semibold cursor-pointer">
            <input type="checkbox" checked={recordImmediatePmt} onChange={(e) => setRecordImmediatePmt(e.target.checked)} />
            Record immediate payout to supplier
          </label>
          {recordImmediatePmt && (
            <div className="grid grid-cols-2 gap-3">
              <select value={pmtMethod} onChange={(e) => setPmtMethod(e.target.value as any)} className="erp-input text-xs">
                <option value="Bank">Bank</option>
                <option value="UPI">UPI</option>
                <option value="Cash">Cash</option>
                <option value="Cheque">Cheque</option>
              </select>
              <input value={pmtRef} onChange={(e) => setPmtRef(e.target.value)} className="erp-input text-xs" placeholder="Reference / UTR" />
            </div>
          )}
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setSettleBatchModal(null)} className="erp-btn-secondary">Cancel</button>
            <button type="submit" disabled={saving} className="erp-btn-primary">{saving ? 'Settling...' : 'Post Consignment Settlement'}</button>
          </div>
        </form>
      </ErpModal>
    </div>
  );
};
