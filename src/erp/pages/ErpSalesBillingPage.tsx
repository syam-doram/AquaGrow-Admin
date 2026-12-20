import React, { useCallback, useEffect, useState } from 'react';
import { Banknote, CheckSquare, Download, MessageSquare, Plus, Printer, ReceiptText, RefreshCw, XCircle } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { shopErpApi } from '../services/shopErpApi';
import { hasErpPermission, isFinancialRole } from '../rbac/erpPermissions';
import { SaleReturnWorkflowSection } from '../components/SaleReturnWorkflowSection';
import { computeReceiptDisplaySummary } from '../utils/billingPreview';
import { formatDateDMY, formatDateTimeIST, formatErpError, formatINR, formatINRFromPair, generateIdempotencyKey } from '../utils/formatters';
import {
  ErpConfirmDialog,
  ErpEmptyState,
  ErpErrorBanner,
  ErpLoadingState,
  ErpModal,
  ErpPageHeader,
  ErpPaginationBar,
  ErpPrintLetterhead,
  ErpStatusBadge,
  ErpSuccessBanner,
} from '../components/ErpUi';

export const ErpSalesBillingPage: React.FC = () => {
  const { user } = useAuth();
  const isFinancial = isFinancialRole(user?.role, user?.backendRole);
  const canCreate = hasErpPermission(user?.role, 'sales:create', user?.backendRole);
  const canCancel = hasErpPermission(user?.role, 'sales:cancel', user?.backendRole);
  const canOverrideDisc = hasErpPermission(user?.role, 'sales:discount:override', user?.backendRole);

  const [customerTypeFilter, setCustomerTypeFilter] = useState('');
  const [paymentModeFilter, setPaymentModeFilter] = useState('');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [page, setPage] = useState(1);
  const [salesViewTab, setSalesViewTab] = useState<'invoices' | 'returns'>('invoices');
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(1);

  const [sales, setSales] = useState<any[]>([]);
  const [farmers, setFarmers] = useState<any[]>([]);
  const [cultures, setCultures] = useState<any[]>([]);
  const [products, setProducts] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const [selectedSale, setSelectedSale] = useState<any>(null);
  const [printData, setPrintData] = useState<any>(null);
  const [printOpen, setPrintOpen] = useState(false);
  const [downloadingPdf, setDownloadingPdf] = useState(false);
  const [msgPreview, setMsgPreview] = useState<any>(null);
  const [msgOpen, setMsgOpen] = useState(false);

  // Create Sale Modal
  const [createOpen, setCreateOpen] = useState(false);
  const [saleKey, setSaleKey] = useState('');
  const [saleForm, setSaleForm] = useState({
    customerType: 'shop_farmer' as 'shop_farmer' | 'walk_in',
    farmerId: '',
    walkInName: '',
    walkInPhone: '',
    walkInVillage: '',
    cultureId: '',
    pondId: '',
    paymentMethod: 'Cash' as 'Cash' | 'UPI' | 'Bank' | 'Credit' | 'Mixed',
    paidCash: '',
    paidUpi: '',
    paidBank: '',
    ackChecked: true,
    ackRef: '',
    overallDiscountMode: 'none' as 'none' | 'percent' | 'amount',
    overallDiscountValue: '',
    discountReason: '',
    items: [{ productId: '', unit: '', quantity: '1', discountMode: 'none' as 'none' | 'percent' | 'amount', discountValue: '' }],
  });
  const [serverPreview, setServerPreview] = useState<any>(null);

  // Additional Payment Modal
  const [payOpen, setPayOpen] = useState(false);
  const [payKey, setPayKey] = useState('');
  const [payAmount, setPayAmount] = useState('');
  const [payMethod, setPayMethod] = useState('Cash');

  const [cancelOpen, setCancelOpen] = useState(false);
  const [cancelReason, setCancelReason] = useState('');

  const loadAll = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [sRes, fRes, cRes, pRes] = await Promise.all([
        shopErpApi.listSales({
          customerType: customerTypeFilter || undefined,
          paymentMode: paymentModeFilter || undefined,
          from: fromDate || undefined,
          to: toDate || undefined,
          paginate: true,
          page,
          limit: 25,
        }),
        shopErpApi.listShopFarmers({ isActive: 'true', limit: 500 }),
        shopErpApi.listCultures({ status: 'active' }),
        shopErpApi.listProducts({ isActive: 'true' }),
      ]);
      const items = Array.isArray(sRes) ? sRes : sRes?.items || [];
      setSales(items);
      setTotal(sRes?.total ?? items.length);
      setTotalPages(sRes?.totalPages ?? 1);
      setFarmers(Array.isArray(fRes) ? fRes : fRes?.items || []);
      setCultures(Array.isArray(cRes) ? cRes : cRes?.items || []);
      setProducts(Array.isArray(pRes) ? pRes : pRes?.items || []);
    } catch (err) {
      setError(formatErpError(err));
    } finally {
      setLoading(false);
    }
  }, [customerTypeFilter, paymentModeFilter, fromDate, toDate, page]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const inspectSale = async (id: string) => {
    try {
      const d = await shopErpApi.getSale(id);
      setSelectedSale(d);
    } catch (err) {
      setError(formatErpError(err));
    }
  };

  const openPrint = async (id: string) => {
    try {
      const d = await shopErpApi.getSalePrint(id);
      setPrintData(d);
      setPrintOpen(true);
    } catch (err) {
      setError(formatErpError(err));
    }
  };

  const handleDownloadPdf = async (id: string, invoiceNumber?: string) => {
    setDownloadingPdf(true);
    setError(null);
    try {
      const blob = await shopErpApi.getSalePdfBlob(id);
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${(invoiceNumber || id).replace(/[^a-zA-Z0-9._-]/g, '_')}.pdf`;
      a.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      setError(formatErpError(err));
    } finally {
      setDownloadingPdf(false);
    }
  };

  const openPrepMsg = async (id: string, kind: 'invoice' | 'thank_you') => {
    try {
      const res = kind === 'invoice'
        ? await shopErpApi.prepareInvoiceMessage(id)
        : await shopErpApi.prepareThankYouMessage({ invoiceId: id });
      setMsgPreview(res);
      setMsgOpen(true);
    } catch (err) {
      setError(formatErpError(err));
    }
  };

  const handleCreateSale = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving) return;
    setSaving(true);
    setError(null);
    try {
      const items = saleForm.items
        .filter((i) => i.productId && Number(i.quantity) > 0)
        .map((i) => {
          const matchedProd = products.find((p) => p._id === i.productId);
          const dVal = Number(i.discountValue || 0);
          const discPayload =
            canOverrideDisc && dVal > 0 && i.discountMode !== 'none'
              ? i.discountMode === 'amount'
                ? { discountMode: 'amount' as const, discountAmount: dVal }
                : { discountMode: 'percent' as const, discountPercent: dVal }
              : {};
          return {
            productId: i.productId,
            unit: i.unit || matchedProd?.packageType || matchedProd?.baseStockUnit || undefined,
            quantity: Number(i.quantity),
            ...discPayload,
          };
        });

      let paymentPayload: any;
      if (saleForm.paymentMethod === 'Credit') {
        paymentPayload = { method: 'Credit', amount: 0 };
      } else if (saleForm.paymentMethod === 'Mixed') {
        const allocations = [
          { method: 'Cash', amount: Number(saleForm.paidCash || 0) },
          { method: 'UPI', amount: Number(saleForm.paidUpi || 0) },
          { method: 'Bank', amount: Number(saleForm.paidBank || 0) },
        ].filter((a) => a.amount > 0);
        paymentPayload = { method: 'Mixed', allocations };
      } else {
        const amt =
          saleForm.paymentMethod === 'Cash'
            ? Number(saleForm.paidCash || 0)
            : saleForm.paymentMethod === 'UPI'
              ? Number(saleForm.paidUpi || 0)
              : Number(saleForm.paidBank || 0);
        paymentPayload = { method: saleForm.paymentMethod, amount: amt || undefined };
      }

      const resolvedBillingMode =
        saleForm.paymentMethod === 'Credit' || saleForm.paymentMethod === 'Mixed' ? 'credit' : 'cash';
      const overallVal = Number(saleForm.overallDiscountValue || 0);
      const overallDiscount =
        canOverrideDisc && saleForm.overallDiscountMode !== 'none' && overallVal > 0
          ? { mode: saleForm.overallDiscountMode, value: overallVal }
          : undefined;

      const created = await shopErpApi.createSale(
        {
          customerType: saleForm.customerType,
          billingMode: resolvedBillingMode,
          farmerId: saleForm.customerType === 'shop_farmer' ? saleForm.farmerId : undefined,
          walkInCustomer: saleForm.customerType === 'walk_in'
            ? { name: saleForm.walkInName || 'Walk-in Guest', phoneNumber: saleForm.walkInPhone || undefined, village: saleForm.walkInVillage || undefined }
            : undefined,
          cultureId: saleForm.customerType === 'shop_farmer' && saleForm.cultureId ? saleForm.cultureId : undefined,
          pondId: saleForm.pondId.trim() || undefined,
          customerAcknowledgement: {
            acknowledged: saleForm.ackChecked,
            reference: saleForm.ackRef || undefined,
          },
          items,
          overallDiscount,
          discountReason: saleForm.discountReason.trim() || undefined,
          payment: paymentPayload,
        },
        saleKey
      );
      setCreateOpen(false);
      setSuccess(`Invoice ${created.invoiceNumber || created._id} posted cleanly via FEFO stock allocation.`);
      await loadAll();
      await inspectSale(created._id);
    } catch (err) {
      setError(formatErpError(err));
    } finally {
      setSaving(false);
    }
  };

  const handleRecordPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedSale || saving) return;
    setSaving(true);
    try {
      await shopErpApi.recordInvoicePayment(
        selectedSale._id,
        { amount: Number(payAmount), method: payMethod },
        payKey
      );
      setPayOpen(false);
      setPayAmount('');
      setSuccess(`Payment of ₹${payAmount} (${payMethod}) applied to invoice ${selectedSale.invoiceNumber}.`);
      await loadAll();
      await inspectSale(selectedSale._id);
    } catch (err) {
      setError(formatErpError(err));
    } finally {
      setSaving(false);
    }
  };

  const handleCancelInvoice = async () => {
    if (!selectedSale || saving) return;
    setSaving(true);
    try {
      await shopErpApi.cancelSale(selectedSale._id, cancelReason || 'Cancelled by Admin');
      setCancelOpen(false);
      setCancelReason('');
      setSuccess(`Invoice ${selectedSale.invoiceNumber} cancelled; batch stock & farmer credit reversed.`);
      await loadAll();
      await inspectSale(selectedSale._id);
    } catch (err) {
      setError(formatErpError(err));
    } finally {
      setSaving(false);
    }
  };

  const eligibleProducts = products.filter((p) => p.billingEligible);

  return (
    <div className="space-y-5">
      <ErpPageHeader
        title="Sales, Walk-In Cash Billing & Posted Invoices"
        subtitle="Atomic FEFO stock deduction, concurrent credit limit locking, HSN GST summaries & immutable posted transactions"
        breadcrumbs={[{ label: 'Shop ERP' }, { label: 'Sales & Billing' }]}
        actions={
          canCreate && (
            <button
              type="button"
              onClick={() => {
                setSaleKey(generateIdempotencyKey('sale'));
                setSaleForm({
                  customerType: 'shop_farmer',
                  farmerId: farmers[0]?._id || '',
                  walkInName: '',
                  walkInPhone: '',
                  walkInVillage: '',
                  cultureId: '',
                  pondId: '',
                  paymentMethod: 'Cash',
                  paidCash: '',
                  paidUpi: '',
                  paidBank: '',
                  ackChecked: true,
                  ackRef: '',
                  overallDiscountMode: 'none',
                  overallDiscountValue: '',
                  discountReason: '',
                  items: [{ productId: eligibleProducts[0]?._id || products[0]?._id || '', unit: (eligibleProducts[0] || products[0])?.packageType || 'Bag', quantity: '1', discountMode: 'none', discountValue: '' }],
                });
                setServerPreview(null);
                setCreateOpen(true);
              }}
              className="erp-btn-primary text-xs"
            >
              <Plus size={15} /> Create Sale Invoice
            </button>
          )
        }
      />

      {error && <ErpErrorBanner message={error} onRetry={loadAll} onDismiss={() => setError(null)} />}
      {success && <ErpSuccessBanner message={success} onDismiss={() => setSuccess(null)} />}

      <div className="flex flex-wrap gap-2 border-b border-slate-200 pb-2">
        <button
          type="button"
          onClick={() => setSalesViewTab('invoices')}
          className={salesViewTab === 'invoices' ? 'erp-btn-primary text-xs py-1.5 px-3' : 'erp-btn-secondary text-xs py-1.5 px-3'}
        >
          Posted Invoices
        </button>
        <button
          type="button"
          onClick={() => setSalesViewTab('returns')}
          className={salesViewTab === 'returns' ? 'erp-btn-primary text-xs py-1.5 px-3' : 'erp-btn-secondary text-xs py-1.5 px-3'}
        >
          Product Returns &amp; Approvals
        </button>
      </div>

      {salesViewTab === 'returns' ? (
        <SaleReturnWorkflowSection onChanged={loadAll} />
      ) : (
        <>
          <div className="erp-card p-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2 flex-wrap">
          <select value={customerTypeFilter} onChange={(e) => { setPage(1); setCustomerTypeFilter(e.target.value); }} className="erp-input text-xs w-40">
            <option value="">All Customers</option>
            <option value="shop_farmer">Registered Farmers</option>
            <option value="walk_in">Walk-In Cash</option>
          </select>
          <select value={paymentModeFilter} onChange={(e) => { setPage(1); setPaymentModeFilter(e.target.value); }} className="erp-input text-xs w-36">
            <option value="">All Modes</option>
            <option value="Cash">Cash</option>
            <option value="UPI">UPI</option>
            <option value="Bank">Bank</option>
            <option value="Credit">Credit</option>
            <option value="Mixed">Mixed</option>
          </select>
          <input type="date" value={fromDate} onChange={(e) => { setPage(1); setFromDate(e.target.value); }} className="erp-input w-auto text-xs" />
          <span className="text-xs text-slate-500">to</span>
          <input type="date" value={toDate} onChange={(e) => { setPage(1); setToDate(e.target.value); }} className="erp-input w-auto text-xs" />
        </div>
        <button type="button" onClick={loadAll} className="erp-btn-secondary text-xs">
          <RefreshCw size={13} /> Refresh
        </button>
      </div>

      {loading ? (
        <ErpLoadingState />
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <div className="erp-card overflow-hidden lg:col-span-6">
            {sales.length === 0 ? (
              <ErpEmptyState title="No Posted Invoices" description="Invoices created for walk-in or registered farmers appear here." />
            ) : (
              <>
                <div className="overflow-x-auto">
                  <table className="w-full text-left erp-table">
                    <thead>
                      <tr>
                        <th>Invoice # / Date</th>
                        <th>Customer Type</th>
                        <th>Mode</th>
                        <th className="text-right">Total / Credit</th>
                        <th>Status</th>
                      </tr>
                    </thead>
                    <tbody>
                      {sales.map((inv) => (
                        <tr key={inv._id} onClick={() => inspectSale(inv._id)} className={`cursor-pointer ${selectedSale?._id === inv._id ? 'bg-blue-50/80' : ''}`}>
                          <td>
                            <p className="font-mono font-bold text-blue-950">{inv.invoiceNumber}</p>
                            <p className="text-[11px] text-slate-500">{formatDateDMY(inv.createdAt)}</p>
                          </td>
                          <td className="text-xs">
                            <ErpStatusBadge status={inv.customerType || 'shop_farmer'} />
                            {inv.walkInCustomer?.name && <p className="text-[11px] text-slate-600">{inv.walkInCustomer.name}</p>}
                          </td>
                          <td className="text-xs font-semibold">{inv.paymentMode || 'Cash'}</td>
                          <td className="text-right text-xs">
                            <p className="font-bold">{formatINRFromPair(inv.totalAmountPaise, inv.totalAmount)}</p>
                            {(inv.creditAmountPaise || 0) > 0 && <p className="text-rose-700">Due {formatINRFromPair(inv.creditAmountPaise, inv.creditAmount)}</p>}
                          </td>
                          <td><ErpStatusBadge status={inv.status} /></td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <ErpPaginationBar page={page} totalPages={totalPages} total={total} limit={25} onPageChange={setPage} />
              </>
            )}
          </div>

          <div className="erp-card p-5 lg:col-span-6 space-y-4">
            {!selectedSale ? (
              <div className="text-center py-14 text-xs text-slate-500">
                <ReceiptText size={30} className="mx-auto mb-2 text-slate-300" />
                Select an invoice to view FEFO batch allocations, print GST invoice, collect payment, or preview safe messaging. Posted financial bills cannot be silently edited or deleted.
              </div>
            ) : (
              <>
                <div className="flex flex-wrap items-start justify-between gap-2 border-b border-slate-200 pb-3">
                  <div>
                    <div className="flex items-center gap-2">
                      <h3 className="text-base font-bold font-mono">{selectedSale.invoiceNumber}</h3>
                      <ErpStatusBadge status={selectedSale.status} />
                      <ErpStatusBadge status={selectedSale.paymentStatus} />
                    </div>
                    <p className="text-xs text-slate-500 mt-0.5">{formatDateTimeIST(selectedSale.createdAt)}</p>
                  </div>
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <button type="button" onClick={() => openPrint(selectedSale._id)} className="erp-btn-primary text-xs py-1 px-2.5">
                      <Printer size={13} /> Print Bill
                    </button>
                    <button
                      type="button"
                      disabled={downloadingPdf}
                      onClick={() => handleDownloadPdf(selectedSale._id, selectedSale.invoiceNumber)}
                      className="erp-btn-secondary text-xs py-1 px-2"
                    >
                      <Download size={13} /> {downloadingPdf ? 'Generating...' : 'Download PDF'}
                    </button>
                    <button type="button" onClick={() => openPrepMsg(selectedSale._id, 'invoice')} className="erp-btn-secondary text-xs py-1 px-2">
                      <MessageSquare size={13} /> Prepare WA/SMS
                    </button>
                    {canCreate && selectedSale.status !== 'cancelled' && (selectedSale.creditAmountPaise || 0) > 0 && (
                      <button
                        type="button"
                        onClick={() => {
                          setPayKey(generateIdempotencyKey('invpay'));
                          setPayAmount(String((selectedSale.creditAmountPaise || 0) / 100));
                          setPayOpen(true);
                        }}
                        className="erp-btn-secondary text-xs py-1 px-2"
                      >
                        <Banknote size={13} /> Collect Payment
                      </button>
                    )}
                    {canCancel && selectedSale.status !== 'cancelled' && (
                      <button type="button" onClick={() => setCancelOpen(true)} className="text-xs font-bold text-rose-700 hover:underline inline-flex items-center gap-1 cursor-pointer">
                        <XCircle size={13} /> Cancel Bill
                      </button>
                    )}
                    {selectedSale.status !== 'cancelled' && (
                      <button type="button" onClick={() => setSalesViewTab('returns')} className="erp-btn-secondary text-xs py-1 px-2">
                        Return Products
                      </button>
                    )}
                  </div>
                </div>

                {/* Items */}
                <div className="overflow-x-auto border border-slate-200 rounded-lg">
                  <table className="w-full text-left erp-table">
                    <thead>
                      <tr>
                        <th>Product / HSN</th>
                        <th>Qty</th>
                        <th>Batch(es)</th>
                        <th className="text-right">Total</th>
                      </tr>
                    </thead>
                    <tbody>
                      {(selectedSale.items || []).map((it: any, idx: number) => (
                        <tr key={idx}>
                          <td className="text-xs">
                            <strong>{it.productName}</strong>
                            <p className="text-[11px] text-slate-500">HSN {it.hsnCode || '—'} · GST {it.gstPercent || 0}%</p>
                          </td>
                          <td className="text-xs">{it.quantity} {it.unit || ''}</td>
                          <td className="text-[11px] font-mono">
                            {(it.batchAllocations || []).map((a: any) => `${a.batchNumber}(${a.quantity})`).join(', ') || it.batchNumber || '—'}
                          </td>
                          <td className="text-right font-bold">{formatINRFromPair(it.totalPaise, it.total)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                <div className="grid grid-cols-3 gap-2 text-xs">
                  <div className="p-2.5 rounded bg-slate-50 border border-slate-200">
                    <p className="text-[10px] font-bold text-slate-500">Bill Total</p>
                    <p className="font-bold">{formatINRFromPair(selectedSale.totalAmountPaise, selectedSale.totalAmount)}</p>
                  </div>
                  <div className="p-2.5 rounded bg-emerald-50 border border-emerald-200">
                    <p className="text-[10px] font-bold text-emerald-700">Paid</p>
                    <p className="font-bold text-emerald-900">{formatINRFromPair(selectedSale.paidAmountPaise, selectedSale.paidAmount)}</p>
                  </div>
                  <div className="p-2.5 rounded bg-rose-50 border border-rose-200">
                    <p className="text-[10px] font-bold text-rose-700">Credit Remaining</p>
                    <p className="font-bold text-rose-900">{formatINRFromPair(selectedSale.creditAmountPaise, selectedSale.creditAmount)}</p>
                  </div>
                </div>

                {isFinancial && selectedSale.grossProfitPaise != null && (
                  <div className="p-2.5 rounded bg-blue-50 border border-blue-200 text-xs flex justify-between">
                    <span>COGS: <strong>{formatINRFromPair(selectedSale.costOfGoodsPaise)}</strong></span>
                    <span>Gross Profit: <strong className="text-emerald-800">{formatINRFromPair(selectedSale.grossProfitPaise)}</strong></span>
                  </div>
                )}

                {selectedSale.customerAcknowledgement && (
                  <div className="p-2.5 rounded bg-slate-50 border border-slate-200 text-xs flex items-center gap-2">
                    <CheckSquare size={14} className="text-emerald-700" />
                    <span>
                      Acknowledgement: <strong>{selectedSale.customerAcknowledgement.acknowledged ? 'Signed' : 'Pending'}</strong>
                      {selectedSale.customerAcknowledgement.reference ? ` · Ref: ${selectedSale.customerAcknowledgement.reference}` : ''}
                    </span>
                  </div>
                )}
              </>
            )}
          </div>
        </div>
      )}
        </>
      )}

      {/* Create Sale Invoice Modal */}
      <ErpModal open={createOpen} onClose={() => setCreateOpen(false)} title="Create Sales Invoice" subtitle="Strict FEFO stock allocation, integer-paise GST, & atomic credit limit guard." size="xl">
        <form onSubmit={handleCreateSale} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="text-xs font-bold text-slate-700">Customer Mode *</label>
              <select
                value={saleForm.customerType}
                onChange={(e) => {
                  const nextType = e.target.value as 'shop_farmer' | 'walk_in';
                  setSaleForm((p) => ({
                    ...p,
                    customerType: nextType,
                    paymentMethod: nextType === 'walk_in' && p.paymentMethod === 'Credit' ? 'Cash' : p.paymentMethod,
                  }));
                }}
                className="erp-input mt-1"
              >
                <option value="shop_farmer">Registered Shop Farmer</option>
                <option value="walk_in">Walk-In Customer (No Credit Allowed)</option>
              </select>
            </div>

            {saleForm.customerType === 'shop_farmer' ? (
              <>
                <div>
                  <label className="text-xs font-bold text-slate-700">Select Farmer *</label>
                  <select required value={saleForm.farmerId} onChange={(e) => setSaleForm({ ...saleForm, farmerId: e.target.value, cultureId: '' })} className="erp-input mt-1">
                    <option value="">-- Select Farmer --</option>
                    {farmers.map((f) => <option key={f._id} value={f._id}>{f.name} ({f.creditStatus})</option>)}
                  </select>
                </div>
                <div>
                  <label className="text-xs font-bold text-slate-700">Culture Cycle (Optional)</label>
                  <select value={saleForm.cultureId} onChange={(e) => setSaleForm({ ...saleForm, cultureId: e.target.value })} className="erp-input mt-1">
                    <option value="">-- Optional / No Culture --</option>
                    {cultures.filter((c) => String(c.farmerId?._id || c.farmerId) === saleForm.farmerId).map((c) => (
                      <option key={c._id} value={c._id}>{c.cultureId} — {c.cropType}</option>
                    ))}
                  </select>
                </div>
              </>
            ) : (
              <>
                <div>
                  <label className="text-xs font-bold text-slate-700">Walk-In Name</label>
                  <input value={saleForm.walkInName} onChange={(e) => setSaleForm({ ...saleForm, walkInName: e.target.value })} placeholder="Guest name" className="erp-input mt-1" />
                </div>
                <div>
                  <label className="text-xs font-bold text-slate-700">Walk-In Phone</label>
                  <input value={saleForm.walkInPhone} onChange={(e) => setSaleForm({ ...saleForm, walkInPhone: e.target.value })} className="erp-input mt-1" />
                </div>
              </>
            )}
          </div>

          <div className="p-3 rounded-lg bg-slate-50 border border-slate-200 space-y-2">
            <div className="flex justify-between items-center">
              <span className="text-xs font-bold uppercase text-slate-700">Line Items (Billing-Eligible Products: {eligibleProducts.length})</span>
              <button
                type="button"
                onClick={() => setSaleForm((p) => ({ ...p, items: [...p.items, { productId: eligibleProducts[0]?._id || '', unit: eligibleProducts[0]?.packageType || 'Bag', quantity: '1', discountMode: 'none', discountValue: '' }] }))}
                className="text-xs font-bold text-blue-700 hover:underline cursor-pointer"
              >
                + Add Product
              </button>
            </div>
            {saleForm.items.map((line, idx) => {
              const selProd = products.find((pr) => pr._id === line.productId);
              const pkgUnit = selProd?.packageType || 'Bag';
              const baseL = String(selProd?.baseStockUnit || '').toLowerCase();
              const unitList = selProd?.allowLooseSale
                ? ['kg', 'g'].includes(baseL)
                  ? Array.from(new Set([pkgUnit, 'kg', 'g']))
                  : ['l', 'ml'].includes(baseL)
                    ? Array.from(new Set([pkgUnit, 'L', 'ml']))
                    : Array.from(new Set([pkgUnit, selProd.baseStockUnit].filter(Boolean)))
                : [pkgUnit];
              return (
              <div key={idx} className="grid grid-cols-1 sm:grid-cols-6 gap-2 bg-white p-2 rounded border border-slate-200">
                <select
                  value={line.productId}
                  onChange={(e) => {
                    const np = products.find((pr) => pr._id === e.target.value);
                    const next = [...saleForm.items];
                    next[idx].productId = e.target.value;
                    next[idx].unit = np?.packageType || 'Bag';
                    setSaleForm({ ...saleForm, items: next });
                  }}
                  className="erp-input text-xs sm:col-span-2"
                >
                  <option value="">-- Select Product --</option>
                  {products.map((p) => {
                    const useCreditRate = saleForm.paymentMethod === 'Credit' || saleForm.paymentMethod === 'Mixed';
                    const activeRatePaise = useCreditRate
                      ? (p.creditSellingRatePerPackagePaise ?? p.sellingRatePerPackagePaise ?? p.approvedSellingRatePaise)
                      : (p.cashSellingRatePerPackagePaise ?? p.sellingRatePerPackagePaise ?? p.approvedSellingRatePaise);
                    return (
                      <option key={p._id} value={p._id} disabled={!p.billingEligible}>
                        {p.code} — {p.name} ({p.billingEligible ? `${formatINRFromPair(activeRatePaise, p.approvedSellingRate)}/${p.packageType || 'Pkg'} (${useCreditRate ? 'Credit' : 'Cash'} · ${p.sellingTaxBasis === 'exclusive' || (p.cashSellingRatePaise == null && p.gstInclusive === false) ? 'Excl' : 'Incl'} GST), Stock ${p.stockQuantity} ${p.baseStockUnit}` : 'BLOCKED'})
                      </option>
                    );
                  })}
                </select>
                <select
                  value={line.unit || pkgUnit}
                  onChange={(e) => {
                    const next = [...saleForm.items];
                    next[idx].unit = e.target.value;
                    setSaleForm({ ...saleForm, items: next });
                  }}
                  className="erp-input text-xs"
                >
                  {unitList.map((u) => <option key={u} value={u}>{u}</option>)}
                </select>
                <input
                  type="number"
                  min={selProd?.allowLooseSale ? '0.01' : '1'}
                  step={selProd?.allowLooseSale ? 'any' : '1'}
                  value={line.quantity}
                  onChange={(e) => {
                    const next = [...saleForm.items];
                    next[idx].quantity = e.target.value;
                    setSaleForm({ ...saleForm, items: next });
                  }}
                  placeholder="Qty"
                  className="erp-input text-xs"
                />
                {canOverrideDisc && (
                  <div className="sm:col-span-2 flex gap-1">
                    <select
                      value={line.discountMode}
                      onChange={(e) => {
                        const next = [...saleForm.items];
                        next[idx].discountMode = e.target.value as any;
                        if (e.target.value === 'none') next[idx].discountValue = '';
                        setSaleForm({ ...saleForm, items: next });
                      }}
                      className="erp-input text-xs w-24"
                    >
                      <option value="none">No Disc</option>
                      <option value="percent">Disc %</option>
                      <option value="amount">Disc ₹</option>
                    </select>
                    <input
                      type="number"
                      min="0"
                      max={line.discountMode === 'percent' ? '100' : undefined}
                      step="0.01"
                      disabled={line.discountMode === 'none'}
                      value={line.discountValue}
                      onChange={(e) => {
                        const next = [...saleForm.items];
                        next[idx].discountValue = e.target.value;
                        setSaleForm({ ...saleForm, items: next });
                      }}
                      placeholder={line.discountMode === 'amount' ? '₹' : '%'}
                      className="erp-input text-xs flex-1"
                    />
                  </div>
                )}
              </div>
              );
            })}
          </div>

          {canOverrideDisc && (
            <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 bg-amber-50/60 border border-amber-200 rounded-lg p-3">
              <div>
                <label className="text-xs font-bold text-slate-700">Overall Bill Discount Mode</label>
                <select
                  value={saleForm.overallDiscountMode}
                  onChange={(e) =>
                    setSaleForm({
                      ...saleForm,
                      overallDiscountMode: e.target.value as any,
                      overallDiscountValue: e.target.value === 'none' ? '' : saleForm.overallDiscountValue,
                    })
                  }
                  className="erp-input mt-1 text-xs"
                >
                  <option value="none">None</option>
                  <option value="percent">Bill Discount %</option>
                  <option value="amount">Bill Discount ₹</option>
                </select>
              </div>
              <div>
                <label className="text-xs font-bold text-slate-700">
                  {saleForm.overallDiscountMode === 'amount' ? 'Overall Discount (₹)' : 'Overall Discount (%)'}
                </label>
                <input
                  type="number"
                  min="0"
                  max={saleForm.overallDiscountMode === 'percent' ? '100' : undefined}
                  step="0.01"
                  disabled={saleForm.overallDiscountMode === 'none'}
                  value={saleForm.overallDiscountValue}
                  onChange={(e) => setSaleForm({ ...saleForm, overallDiscountValue: e.target.value })}
                  placeholder="0"
                  className="erp-input mt-1 text-xs"
                />
              </div>
              <div>
                <label className="text-xs font-bold text-slate-700">Discount Reason</label>
                <input
                  value={saleForm.discountReason}
                  onChange={(e) => setSaleForm({ ...saleForm, discountReason: e.target.value })}
                  placeholder="Required when discount > 0"
                  className="erp-input mt-1 text-xs"
                />
              </div>
              <div className="flex items-end">
                <button
                  type="button"
                  onClick={async () => {
                    try {
                      const prevItems = saleForm.items
                        .filter((i) => i.productId && Number(i.quantity) > 0)
                        .map((i) => {
                          const dVal = Number(i.discountValue || 0);
                          return {
                            productId: i.productId,
                            unit: i.unit || undefined,
                            quantity: Number(i.quantity),
                            ...(i.discountMode === 'amount' && dVal > 0
                              ? { discountMode: 'amount' as const, discountAmount: dVal }
                              : i.discountMode === 'percent' && dVal > 0
                                ? { discountMode: 'percent' as const, discountPercent: dVal }
                                : {}),
                          };
                        });
                      const ovVal = Number(saleForm.overallDiscountValue || 0);
                      const prevRes = await shopErpApi.previewSale({
                        billingMode:
                          saleForm.paymentMethod === 'Credit' || saleForm.paymentMethod === 'Mixed' ? 'credit' : 'cash',
                        customerType: saleForm.customerType,
                        farmerId: saleForm.customerType === 'shop_farmer' ? saleForm.farmerId : undefined,
                        items: prevItems,
                        overallDiscount:
                          saleForm.overallDiscountMode !== 'none' && ovVal > 0
                            ? { mode: saleForm.overallDiscountMode, value: ovVal }
                            : undefined,
                        discountReason: saleForm.discountReason.trim() || undefined,
                      });
                      setServerPreview(prevRes);
                    } catch (err) {
                      setError(formatErpError(err));
                    }
                  }}
                  className="erp-btn-secondary text-xs w-full justify-center"
                >
                  Calculate Live Preview
                </button>
              </div>
            </div>
          )}

          {serverPreview && (
            <div className="p-3 rounded-lg border border-blue-200 bg-blue-50/70 text-xs grid grid-cols-2 sm:grid-cols-5 gap-2">
              <div>
                <p className="text-[10px] text-slate-600">Original Total</p>
                <p className="font-bold">{formatINRFromPair(serverPreview.originalSubtotalPaise)}</p>
              </div>
              <div>
                <p className="text-[10px] text-amber-800">Total Discount</p>
                <p className="font-bold text-amber-900">-{formatINRFromPair(serverPreview.discountTotalPaise)} ({serverPreview.additionalDiscountPercent}%)</p>
              </div>
              <div>
                <p className="text-[10px] text-slate-600">Taxable / GST</p>
                <p className="font-semibold">{formatINRFromPair(serverPreview.subtotalPaise)} / {formatINRFromPair(serverPreview.gstTotalPaise)}</p>
              </div>
              <div>
                <p className="text-[10px] text-blue-800">Final Payable</p>
                <p className="font-extrabold text-blue-950">{formatINRFromPair(serverPreview.totalAmountPaise)}</p>
              </div>
              {isFinancial && serverPreview.discountGovernance?.postDiscountProfitPaise != null && (
                <div>
                  <p className="text-[10px] text-emerald-800">Est. Gross Profit</p>
                  <p className={`font-bold ${serverPreview.discountGovernance.belowCost ? 'text-rose-700' : 'text-emerald-800'}`}>
                    {formatINRFromPair(serverPreview.discountGovernance.postDiscountProfitPaise)} ({serverPreview.discountGovernance.postDiscountMarginPercent}%)
                  </p>
                </div>
              )}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
            <div>
              <label className="text-xs font-bold text-slate-700">Payment Mode</label>
              <select value={saleForm.paymentMethod} onChange={(e) => setSaleForm({ ...saleForm, paymentMethod: e.target.value as any })} className="erp-input mt-1">
                <option value="Cash">Cash</option>
                <option value="UPI">UPI</option>
                <option value="Bank">Bank</option>
                {saleForm.customerType === 'shop_farmer' && <option value="Credit">Full Credit</option>}
                <option value="Mixed">Mixed Split</option>
              </select>
            </div>
            {(saleForm.paymentMethod === 'Cash' || saleForm.paymentMethod === 'Mixed') && (
              <div>
                <label className="text-xs font-bold text-slate-700">Cash Paid (₹)</label>
                <input type="number" min="0" step="0.01" value={saleForm.paidCash} onChange={(e) => setSaleForm({ ...saleForm, paidCash: e.target.value })} placeholder="Auto full if blank" className="erp-input mt-1" />
              </div>
            )}
            {(saleForm.paymentMethod === 'UPI' || saleForm.paymentMethod === 'Mixed') && (
              <div>
                <label className="text-xs font-bold text-slate-700">UPI Paid (₹)</label>
                <input type="number" min="0" step="0.01" value={saleForm.paidUpi} onChange={(e) => setSaleForm({ ...saleForm, paidUpi: e.target.value })} className="erp-input mt-1" />
              </div>
            )}
            {(saleForm.paymentMethod === 'Bank' || saleForm.paymentMethod === 'Mixed') && (
              <div>
                <label className="text-xs font-bold text-slate-700">Bank Paid (₹)</label>
                <input type="number" min="0" step="0.01" value={saleForm.paidBank} onChange={(e) => setSaleForm({ ...saleForm, paidBank: e.target.value })} className="erp-input mt-1" />
              </div>
            )}
          </div>

          <div className="flex items-center gap-3 text-xs">
            <label className="flex items-center gap-1.5 font-semibold cursor-pointer">
              <input type="checkbox" checked={saleForm.ackChecked} onChange={(e) => setSaleForm({ ...saleForm, ackChecked: e.target.checked })} />
              Customer Acknowledged Receipt
            </label>
            <input value={saleForm.ackRef} onChange={(e) => setSaleForm({ ...saleForm, ackRef: e.target.value })} placeholder="Slip / Ack Ref (Optional)" className="erp-input text-xs w-48" />
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setCreateOpen(false)} className="erp-btn-secondary">Cancel</button>
            <button type="submit" disabled={saving} className="erp-btn-primary">Post Invoice</button>
          </div>
        </form>
      </ErpModal>

      {/* Collect Payment Modal */}
      <ErpModal open={payOpen} onClose={() => setPayOpen(false)} title={`Collect Payment — ${selectedSale?.invoiceNumber || ''}`} size="md">
        <form onSubmit={handleRecordPayment} className="space-y-3">
          <div>
            <label className="text-xs font-bold text-slate-700">Amount Received (₹) *</label>
            <input required type="number" min="0.01" step="0.01" value={payAmount} onChange={(e) => setPayAmount(e.target.value)} className="erp-input mt-1" />
          </div>
          <div>
            <label className="text-xs font-bold text-slate-700">Method *</label>
            <select value={payMethod} onChange={(e) => setPayMethod(e.target.value)} className="erp-input mt-1">
              <option value="Cash">Cash</option>
              <option value="UPI">UPI</option>
              <option value="Bank">Bank</option>
            </select>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setPayOpen(false)} className="erp-btn-secondary">Cancel</button>
            <button type="submit" disabled={saving} className="erp-btn-primary">Post Collection</button>
          </div>
        </form>
      </ErpModal>

      <ErpConfirmDialog
        open={cancelOpen}
        title={`Cancel Invoice ${selectedSale?.invoiceNumber || ''}`}
        description="Cancelling reverses FEFO batch quantities, reverts farmer credit balance, and records an immutable BILL_CANCEL audit entry."
        confirmLabel="Cancel & Reverse Stock"
        tone="danger"
        loading={saving}
        onConfirm={handleCancelInvoice}
        onCancel={() => setCancelOpen(false)}
      />

      {/* Print Bill Modal */}
      <ErpModal
        open={printOpen}
        onClose={() => setPrintOpen(false)}
        title={printData?.documentTitle || 'Printable Invoice'}
        subtitle="A4 / Thermal Print Preview — Strict Tax Registration & Discount Audit Compliance"
        size="xl"
        printable
      >
        {printData && (() => {
          const inv = printData.invoice || {};
          const docTitle =
            printData.documentTitle ||
            (printData.company?.gstin && (inv.gstTotalPaise || 0) > 0
              ? 'TAX INVOICE'
              : printData.company?.gstin
                ? 'BILL OF SUPPLY'
                : 'RETAIL INVOICE');
          const dSum = printData.discountSummary || {};
          const receiptSummary = printData.receiptSummary || computeReceiptDisplaySummary(inv, dSum);
          const hasGst = Number(inv.gstTotalPaise || 0) > 0;
          return (
            <ErpPrintLetterhead documentTitle={docTitle} documentNumber={inv.invoiceNumber} generatedAt={printData.generatedAt}>
              <div className="flex justify-end gap-2 no-print">
                <button
                  type="button"
                  disabled={downloadingPdf}
                  onClick={() => inv._id && handleDownloadPdf(inv._id, inv.invoiceNumber)}
                  className="erp-btn-secondary text-xs py-1.5 px-3"
                >
                  <Download size={14} /> {downloadingPdf ? 'Downloading...' : 'Download PDF'}
                </button>
                <button type="button" onClick={() => window.print()} className="erp-btn-primary text-xs py-1.5 px-3">
                  <Printer size={14} /> Print / Save PDF
                </button>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs bg-slate-50 p-3 rounded border border-slate-200">
                <div className="space-y-0.5">
                  <p className="font-bold uppercase text-slate-500">Customer Details</p>
                  <p className="font-bold text-slate-900">{printData.customer?.name || 'Customer'}</p>
                  <p>
                    {printData.customer?.phoneNumber || '—'}
                    {printData.customer?.village ? ` · ${printData.customer.village}` : ''}
                    {printData.customer?.address ? ` · ${printData.customer.address}` : ''}
                  </p>
                  {printData.company?.gstin ? (
                    <p className="text-[11px] font-mono text-emerald-800">Shop GSTIN: {printData.company.gstin}</p>
                  ) : (
                    <p className="text-[11px] text-amber-800">GSTIN not registered — printed as {docTitle}</p>
                  )}
                </div>
                <div className="sm:text-right space-y-0.5">
                  <p>Date: <strong>{formatDateTimeIST(inv.createdAt)}</strong></p>
                  <p>Billing / Payment Mode: <strong>{(inv.billingMode || 'cash').toUpperCase()} / {inv.paymentMode || 'Cash'}</strong></p>
                  {printData.culture && <p>Culture: <strong className="font-mono">{printData.culture.cultureId}</strong></p>}
                  {(inv.paidAmountPaise || 0) > 0 && <p className="text-emerald-800">Paid: <strong>{formatINR(inv.paidAmountPaise, { isPaise: true })}</strong></p>}
                  {(inv.creditAmountPaise || 0) > 0 && <p className="text-rose-800">Credit Due: <strong>{formatINR(inv.creditAmountPaise, { isPaise: true })}</strong></p>}
                </div>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left erp-table border border-slate-200 text-xs">
                  <thead>
                    <tr>
                      <th>#</th>
                      <th>Product / Batch</th>
                      <th>HSN</th>
                      <th className="text-right">Qty</th>
                      <th className="text-right">Approved Rate</th>
                      {receiptSummary.hasAnyProductDiscount && (
                        <th className="text-right">Addl Disc</th>
                      )}
                      <th className="text-right">Total</th>
                    </tr>
                  </thead>
                  <tbody>
                    {receiptSummary.lines.map(({ item: it, productDiscPaise, displayTotalPaise }: any, idx: number) => (
                      <tr key={idx}>
                        <td>{idx + 1}</td>
                        <td>
                          <strong>{it.productName}</strong>
                          {(it.productCode || it.batchNumber || (it.batchAllocations || []).length > 0) && (
                            <p className="text-[10px] font-mono text-slate-500">
                              {[
                                it.productCode || '',
                                (it.batchNumber || (it.batchAllocations || []).map((a: any) => a.batchNumber).join(', '))
                                  ? `Batch ${it.batchNumber || (it.batchAllocations || []).map((a: any) => a.batchNumber).join(', ')}`
                                  : '',
                              ]
                                .filter(Boolean)
                                .join(' · ')}
                            </p>
                          )}
                        </td>
                        <td className="font-mono text-[11px]">{it.hsnCode || '—'}</td>
                        <td className="text-right">{it.quantity} {it.unit || 'unit'}</td>
                        <td className="text-right">
                          <div>{formatINRFromPair(it.approvedRatePaise ?? it.unitPricePaise, it.unitPrice)}</div>
                          <p className="text-[10px] text-slate-500">
                            {it.gstPercent ?? 0}% {it.sellingTaxBasis === 'exclusive' || it.gstInclusive === false ? 'Excl. GST' : 'Incl. GST'}
                          </p>
                        </td>
                        {receiptSummary.hasAnyProductDiscount && (
                          <td className="text-right text-amber-800">
                            {productDiscPaise > 0 ? `-${formatINR(productDiscPaise, { isPaise: true })}` : '—'}
                          </td>
                        )}
                        <td className="text-right font-bold">{formatINR(displayTotalPaise, { isPaise: true })}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-start">
                <div>
                  {(printData.dosageSummary || []).length > 0 && (
                    <div className="text-xs border border-blue-200 rounded p-3 bg-blue-50/40 space-y-1">
                      <p className="font-bold uppercase text-blue-900">Dosage &amp; Usage Advisory</p>
                      {(printData.dosageSummary || []).map((d: any, idx: number) => (
                        <p key={idx} className="text-[11px]">
                          <strong>{d.productName}:</strong> {[d.dosage, d.timing, d.applicationMethod, d.precautions].filter(Boolean).join(' · ')}
                        </p>
                      ))}
                    </div>
                  )}
                </div>
                <div className="border border-slate-200 rounded p-3 bg-slate-50 text-xs space-y-1.5">
                  {receiptSummary.billDiscountPaise > 0 ? (
                    <>
                      <div className="flex justify-between">
                        <span>Subtotal:</span>
                        <span>{formatINR(receiptSummary.itemsSubtotalPaise, { isPaise: true })}</span>
                      </div>
                      <div className="flex justify-between text-amber-800">
                        <span>Discount:</span>
                        <span>-{formatINR(receiptSummary.billDiscountPaise, { isPaise: true })}</span>
                      </div>
                      <div className="flex justify-between text-sm font-extrabold text-blue-950 border-t border-slate-300 pt-1.5">
                        <span>Grand Total Payable:</span>
                        <span>{formatINR(receiptSummary.grandTotalPaise, { isPaise: true })}</span>
                      </div>
                      {hasGst && (
                        <p className="text-[11px] text-slate-500 text-right pt-0.5">
                          Taxable: {formatINR(inv.subtotalPaise, { isPaise: true })} · GST: {formatINR(inv.gstTotalPaise, { isPaise: true })}
                        </p>
                      )}
                    </>
                  ) : (
                    <>
                      <div className="flex justify-between">
                        <span>Taxable Value:</span>
                        <span>{formatINR(inv.subtotalPaise, { isPaise: true })}</span>
                      </div>
                      <div className="flex justify-between">
                        <span>GST Total:</span>
                        <span>{formatINR(inv.gstTotalPaise, { isPaise: true })}</span>
                      </div>
                      <div className="flex justify-between text-sm font-extrabold text-blue-950 border-t border-slate-300 pt-1.5">
                        <span>Grand Total Payable:</span>
                        <span>{formatINR(receiptSummary.grandTotalPaise, { isPaise: true })}</span>
                      </div>
                    </>
                  )}
                  {inv.discountReason && (
                    <p className="text-[11px] text-slate-600 pt-1">Discount Reason: {inv.discountReason}</p>
                  )}
                </div>
              </div>
              <div className="flex justify-between items-end pt-6 text-[11px] text-slate-500 border-t border-slate-200">
                <span>Thank you for choosing KAKATIYA AQUA NEEDS!</span>
                <span>Authorized Signatory</span>
              </div>
            </ErpPrintLetterhead>
          );
        })()}
      </ErpModal>

      {/* Non-Sending Message Preview Modal */}
      <ErpModal open={msgOpen} onClose={() => setMsgOpen(false)} title="Message Preview (Safe Non-Sending)" subtitle="dispatchMode: PREPARED_NO_SEND — Zero real WhatsApp or SMS messages sent." size="md">
        {msgPreview && (
          <div className="space-y-3 text-xs">
            <div className="p-2.5 rounded bg-emerald-50 border border-emerald-200 text-emerald-900 font-semibold">
              Safe Dispatch Mode: {msgPreview.dispatchMode} · Recipient: {msgPreview.recipient?.farmerName} ({msgPreview.recipient?.phoneNumber || 'No phone'})
            </div>
            <pre className="p-3 rounded bg-slate-900 text-slate-100 whitespace-pre-wrap font-mono text-[11px]">
              {msgPreview.messageText || msgPreview.whatsappText || msgPreview.smsText}
            </pre>
          </div>
        )}
      </ErpModal>
    </div>
  );
};
