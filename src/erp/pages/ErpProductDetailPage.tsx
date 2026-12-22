import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ArrowLeft, Printer } from 'lucide-react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { shopErpApi } from '../services/shopErpApi';
import { hasErpPermission, isFinancialRole } from '../rbac/erpPermissions';
import { formatDateDMY, formatErpError, formatINRFromPair } from '../utils/formatters';
import {
  ErpErrorBanner,
  ErpLoadingState,
  ErpModal,
  ErpPageHeader,
  ErpPrintLetterhead,
  ErpStatusBadge,
} from '../components/ErpUi';

export const ErpProductDetailPage: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const { user } = useAuth();
  const isFinancial = isFinancialRole(user?.role, user?.backendRole);
  const canApprovePrices = isFinancial && hasErpPermission(user?.role, 'products:pricing:manage', user?.backendRole, user?.permissions);
  const [approvalNotice, setApprovalNotice] = useState('');

  const [priceEditor, setPriceEditor] = useState<any>(null);
  const [priceHistory, setPriceHistory] = useState<any[]>([]);
  const [priceSaving, setPriceSaving] = useState(false);
  const priceHistorySequence = useRef(0);
  const openPriceEditor = useCallback(async (b: any) => {
    const seq = ++priceHistorySequence.current;
    setPriceEditor({ batch: b, cash: b.cashSellingRatePaise != null ? String(b.cashSellingRatePaise / 100) : '', credit: b.creditSellingRatePaise != null ? String(b.creditSellingRatePaise / 100) : '', reason: '', confirmBelowCost: false, error: '' });
    setPriceHistory([]);
    try { const history = await shopErpApi.getInventoryBatchHistory(b._id); if (seq === priceHistorySequence.current) setPriceHistory((history.logs || []).filter((l:any)=>l.action==='BATCH_SELLING_PRICE_UPDATE')); }
    catch { /* history is supplementary; pricing still requires version check */ }
  }, []);
  const [product, setProduct] = useState<any>(null);
  const [batches, setBatches] = useState<any[]>([]);
  const [movements, setMovements] = useState<any[]>([]);
  const [dosageSheet, setDosageSheet] = useState<any>(null);
  const [dosageOpen, setDosageOpen] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!id) return;
    setLoading(true);
    setError(null);
    try {
      const [p, b, m] = await Promise.all([
        shopErpApi.getProduct(id),
        shopErpApi.getProductBatches(id),
        shopErpApi.getProductMovements(id),
      ]);
      setProduct(p);
      setBatches(Array.isArray(b) ? b : []);
      setMovements(Array.isArray(m) ? m : []);
    } catch (err) {
      setError(formatErpError(err));
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    load();
  }, [load]);

  // Deep-link clicks always fetch fresh batch data, even if this product is already open.
  const requestedBatchId = searchParams.get('approveBatch');
  const loadedProductId = String(product?._id ?? '');
  useEffect(() => {
    if (!requestedBatchId || !id || loading || error || loadedProductId !== id) return;
    let cancelled = false;
    const resolveLink = async () => {
      setApprovalNotice('');
      if (!canApprovePrices) setApprovalNotice('You do not have permission to approve batch selling prices.');
      else {
        try {
          const fresh = await shopErpApi.getFreshProductBatches(id);
          if (cancelled) return;
          setBatches(fresh);
          const batch = fresh.find(b => String(b._id) === requestedBatchId);
          if (!batch) setApprovalNotice('The requested batch is no longer available on this product.');
          else if (batch.pricingStatus === 'approved') setApprovalNotice(`Batch ${batch.batchNumber} is already approved. No further action is required.`);
          else if (batch.status !== 'active' || Number(batch.availableQuantity ?? batch.quantity ?? 0) <= 0 ||
            (batch.expiryDate && new Date(batch.expiryDate).getTime() <= Date.now())) setApprovalNotice('This batch is no longer available for billing.');
          else void openPriceEditor(batch);
        } catch (err) {
          if (!cancelled) setApprovalNotice('Unable to open the requested batch: ' + formatErpError(err));
        }
      }
      if (cancelled) return;
      const next = new URLSearchParams(searchParams);
      next.delete('approveBatch');
      setSearchParams(next, { replace: true });
    };
    void resolveLink();
    return () => { cancelled = true; };
  }, [requestedBatchId, loading, error, loadedProductId, id, canApprovePrices, openPriceEditor, searchParams, setSearchParams]);

  const saveBatchPrice = async (e: React.FormEvent) => {
    e.preventDefault(); if (!priceEditor || priceSaving) return;
    setPriceSaving(true);
    try {
      await shopErpApi.updateBatchSellingPrice(priceEditor.batch._id, { cashRate: Number(priceEditor.cash), creditRate: Number(priceEditor.credit), reason: priceEditor.reason, confirmBelowCost: priceEditor.confirmBelowCost, expectedVersion: priceEditor.batch.salePrice?.version || null });
      setPriceEditor(null); setApprovalNotice("Batch selling prices approved successfully."); await load();
    } catch (err) { setPriceEditor((prev:any)=>({...prev,error:formatErpError(err)})); }
    finally { setPriceSaving(false); }
  };
  const openDosage = async () => {
    if (!id) return;
    try {
      const sheet = await shopErpApi.getProductDosageSheet(id);
      setDosageSheet(sheet);
      setDosageOpen(true);
    } catch (err) {
      setError(formatErpError(err));
    }
  };

  if (loading) return <ErpLoadingState />;
  if (error || !product) return <ErpErrorBanner message={error || 'Product not found'} onRetry={load} />;

  return (
    <div className="space-y-5">
      <ErpPageHeader
        title={`${product.code} — ${product.name}`}
        subtitle={`${product.company || 'Unassigned'} · ${product.category}${product.subcategory ? ` / ${product.subcategory}` : ''}`}
        badge={product.billingEligible ? 'BILLING ELIGIBLE' : 'REVIEW REQUIRED'}
        breadcrumbs={[{ label: 'Shop ERP' }, { label: 'Products' }, { label: product.code }]}
        actions={
          <div className="flex items-center gap-2">
            <button type="button" onClick={() => navigate('/erp/products')} className="erp-btn-secondary text-xs">
              <ArrowLeft size={14} /> Back
            </button>
            <button type="button" onClick={openDosage} className="erp-btn-primary text-xs">
              <Printer size={14} /> Printable Dosage Sheet
            </button>
          </div>
        }
      />

      {approvalNotice && <div role="status" className="rounded-xl border border-blue-200 bg-blue-50 p-3 text-sm text-blue-900">{approvalNotice}</div>}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        <div className="erp-card p-5 space-y-3">
          <h3 className="text-xs font-bold uppercase text-slate-500">Specifications & Pricing</h3>
          <dl className="grid grid-cols-2 gap-y-2 text-xs">
            <dt className="text-slate-500">Package &amp; Size:</dt>
            <dd className="font-bold">{product.packageType || 'Bag'} · {product.packSize || 1} {product.unit || product.baseStockUnit}</dd>
            <dt className="text-slate-500">Loose Sale Allowed:</dt>
            <dd className="font-semibold">{product.allowLooseSale ? 'Yes (kg / g / L / ml)' : 'No (Sealed Packages Only)'}</dd>
            <dt className="text-slate-500">Stock on Hand:</dt>
            <dd className="font-bold">
              {product.packagesInStock != null ? `${product.packagesInStock} ${product.packageType || 'Pkg'} · ` : ''}
              {product.stockQuantity ?? 0} {product.baseStockUnit}
            </dd>
            <dt className="text-slate-500">MRP / {product.packageType || 'Pkg'}:</dt>
            <dd className="font-bold">{formatINRFromPair(product.mrpPerPackagePaise ?? product.mrpPaise, product.mrp)}</dd>
            <dt className="text-slate-500">Cash Selling Rate:</dt>
            <dd className="font-bold text-emerald-800">
              {formatINRFromPair(product.cashSellingRatePerPackagePaise ?? product.sellingRatePerPackagePaise ?? product.approvedSellingRatePaise, product.cashSellingRate ?? product.approvedSellingRate)}
              <span className="text-[10px] font-normal text-slate-500 ml-1">({Number(product.cashSellingDiscountPercent ?? 0).toFixed(2)}% off · Incl. GST)</span>
            </dd>
            <dt className="text-slate-500">Credit Selling Rate:</dt>
            <dd className="font-bold text-blue-900">
              {formatINRFromPair(product.creditSellingRatePerPackagePaise ?? product.sellingRatePerPackagePaise ?? product.approvedSellingRatePaise, product.creditSellingRate ?? product.approvedSellingRate)}
              <span className="text-[10px] font-normal text-slate-500 ml-1">({Number(product.creditSellingDiscountPercent ?? 0).toFixed(2)}% off · Incl. GST)</span>
            </dd>
            <dt className="text-slate-500">GST / HSN:</dt>
            <dd className="font-semibold">{product.gstRate ?? 0}% · {product.hsnCode || 'Missing HSN'}</dd>
            <dt className="text-slate-500">Tax Verified:</dt>
            <dd><ErpStatusBadge status={product.taxVerified ? 'verified' : product.taxClassificationStatus || 'unverified'} /></dd>
            <dt className="text-slate-500">Returnable:</dt>
            <dd><ErpStatusBadge status={product.isReturnable !== false} label={product.isReturnable !== false ? 'RETURNABLE' : 'NON-RETURNABLE'} /></dd>
            {isFinancial && (
              <>
                <dt className="text-slate-500">Purchase Rate ({product.rateTaxBasis === 'exclusive' ? 'Excl.' : 'Incl.'} GST):</dt>
                <dd className="font-bold">{formatINRFromPair(product.purchaseRatePerPackagePaise ?? product.purchaseRatePaise, product.purchaseRate)}</dd>
                <dt className="text-slate-500">Purchase Incl. GST / Disc %:</dt>
                <dd className="font-semibold">
                  {formatINRFromPair(product.purchaseRateInclGstPerPackagePaise, product.purchaseRateInclGst)}
                  {product.purchaseDiscountPercent != null ? ` (${Number(product.purchaseDiscountPercent).toFixed(2)}% off MRP)` : ''}
                </dd>
                <dt className="text-slate-500">Cash Gross Profit &amp; Margin:</dt>
                <dd className={`font-bold ${(product.cashGrossProfitPaise ?? product.grossProfitPaise ?? 0) < 0 ? 'text-rose-700' : 'text-emerald-700'}`}>
                  {formatINRFromPair(product.cashGrossProfitPaise ?? product.grossProfitPaise)} ({product.cashGrossMarginPercent ?? product.profitMarginPercent ?? 0}%)
                </dd>
                <dt className="text-slate-500">Credit Gross Profit &amp; Margin:</dt>
                <dd className={`font-bold ${(product.creditGrossProfitPaise ?? product.grossProfitPaise ?? 0) < 0 ? 'text-rose-700' : 'text-blue-800'}`}>
                  {formatINRFromPair(product.creditGrossProfitPaise ?? product.grossProfitPaise)} ({product.creditGrossMarginPercent ?? product.profitMarginPercent ?? 0}%)
                </dd>
              </>
            )}
          </dl>

          {isFinancial && (
            <div className="mt-4 pt-3 border-t border-slate-200 space-y-2 text-xs">
              <p className="text-[11px] font-bold uppercase text-blue-800">Latest Synchronized Procurement Snapshot</p>
              <dl className="grid grid-cols-2 gap-y-1.5 gap-x-3">
                <dt className="text-slate-500">Latest Supplier:</dt>
                <dd className="font-semibold text-slate-900">
                  {product.latestSupplierName || '—'}
                  {Array.isArray(product.supplierIds) && product.supplierIds.length > 1
                    ? ` (+${product.supplierIds.length - 1} other supplier)`
                    : ''}
                </dd>
                <dt className="text-slate-500">Latest PO / GRN Ref:</dt>
                <dd className="font-mono font-semibold text-slate-800">{product.latestProcurementRef || '—'}</dd>
                <dt className="text-slate-500">Latest Purchase Date:</dt>
                <dd className="font-semibold">{product.latestPurchaseDate ? formatDateDMY(product.latestPurchaseDate) : '—'}</dd>
                <dt className="text-slate-500">Latest / Prev Rate:</dt>
                <dd className="font-semibold">
                  {product.latestPurchaseRatePaise != null ? formatINRFromPair(product.latestPurchaseRatePaise) : '—'}
                  {product.previousPurchaseRatePaise != null
                    ? ` (Prev ${formatINRFromPair(product.previousPurchaseRatePaise)})`
                    : ''}
                </dd>
                <dt className="text-slate-500">Received MRP (GRN):</dt>
                <dd className="font-semibold">{product.latestReceivedMrpPaise != null ? formatINRFromPair(product.latestReceivedMrpPaise) : '—'}</dd>
                <dt className="text-slate-500">Allocated Expense / Pkg:</dt>
                <dd className="font-semibold">{formatINRFromPair(product.latestAllocatedExpensePerPackagePaise ?? 0)}</dd>
                <dt className="text-slate-500">Latest Batch Landed Cost:</dt>
                <dd className="font-bold text-blue-900">
                  {product.latestBatchLandedCostPerPackagePaise != null
                    ? formatINRFromPair(product.latestBatchLandedCostPerPackagePaise)
                    : '—'}
                </dd>
              </dl>
            </div>
          )}
          {Array.isArray(product.adminReviewFlags) && product.adminReviewFlags.length > 0 && (
            <div className="p-2.5 rounded bg-amber-50 border border-amber-200 text-xs text-amber-900">
              <strong>Readiness Flags:</strong> {product.adminReviewFlags.join(', ')}
            </div>
          )}
        </div>

        <div className="erp-card p-5 lg:col-span-2 space-y-4">
          <h3 className="text-xs font-bold uppercase text-slate-500">Active & Historical Batches ({batches.length})</h3>
          <div className="overflow-x-auto border border-slate-200 rounded-lg">
            <table className="w-full text-left erp-table">
              <thead>
                <tr>
                  <th>Batch #</th>
                  <th>Ownership</th>
                  <th>Available / Total</th>
                  <th>Expiry Date</th>
                  {isFinancial && <th className="text-right">Landed Cost</th>}
                  <th>MRP / Cash / Credit (per package)</th><th>Status</th>
                </tr>
              </thead>
              <tbody>
                {batches.length === 0 ? (
                  <tr><td colSpan={isFinancial ? 7 : 6} className="text-center text-slate-500 py-4">No batches received yet.</td></tr>
                ) : (
                  batches.map((b) => (
                    <tr key={b._id}>
                      <td className="font-mono font-bold">
                        <div>{b.batchNumber}</div>
                        {b.manufacturerBatchNumber && b.manufacturerBatchNumber !== b.batchNumber && (
                          <div className="text-[10px] font-normal text-slate-500">Mfg: {b.manufacturerBatchNumber}</div>
                        )}
                      </td>
                      <td><ErpStatusBadge status={b.ownershipType || 'owned'} /></td>
                      <td>{b.availableQuantity ?? b.quantity} / {b.quantity} {product.baseStockUnit}</td>
                      <td>{formatDateDMY(b.expiryDate)}</td>
                      {isFinancial && (
                        <td className="text-right font-semibold">
                          <div>
                            {b.landedCostPerPackagePaise != null
                              ? `${formatINRFromPair(b.landedCostPerPackagePaise)} / ${product.packageType || 'Pkg'}`
                              : formatINRFromPair(b.landedCostPaise ?? b.unitCostPaise)}
                          </div>
                          {b.landedCostPerPackagePaise != null && (b.landedCostPaise ?? b.unitCostPaise) != null && (
                            <div className="text-[10px] font-normal text-slate-500">
                              {formatINRFromPair(b.landedCostPaise ?? b.unitCostPaise)} / {product.baseStockUnit || 'unit'}
                            </div>
                          )}
                        </td>
                      )}
                      <td>
                        <div>MRP: {formatINRFromPair(b.sellingMrpPaise ?? b.mrpPaise)}</div>
                        <div>Cash: {formatINRFromPair(b.cashSellingRatePaise)} {b.cashSellingDiscountPercent != null ? '('+b.cashSellingDiscountPercent+'% off)' : ''}</div>
                        <div>Credit: {formatINRFromPair(b.creditSellingRatePaise)} {b.creditSellingDiscountPercent != null ? '('+b.creditSellingDiscountPercent+'% off)' : ''}</div>
                        <div>Sales GST: {b.saleGstRate ?? 'Unverified'}%</div>
                        {isFinancial && <div className="text-xs text-slate-500">Receipt GST: {b.gstPercent ?? '—'}% | Purchase disc: {b.purchaseDiscountPercent ?? '—'}%</div>}
                        <div className="text-xs">{b.pricingStatus === 'approved' ? 'Approved' : 'Review required'}</div>
                        {canApprovePrices && <button type="button" className="erp-btn-secondary mt-2" onClick={()=>openPriceEditor(b)}>Approve / Change rates</button>}
                      </td>
                      <td><ErpStatusBadge status={b.status} /></td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          <h3 className="text-xs font-bold uppercase text-slate-500 pt-2">Stock Movements ({movements.length})</h3>
          <div className="overflow-x-auto border border-slate-200 rounded-lg max-h-60">
            <table className="w-full text-left erp-table">
              <thead>
                <tr>
                  <th>Date</th>
                  <th>Type / Reason</th>
                  <th className="text-right">Qty</th>
                  <th className="text-right">Balance After</th>
                  <th>Notes</th>
                </tr>
              </thead>
              <tbody>
                {movements.length === 0 ? (
                  <tr><td colSpan={5} className="text-center text-slate-500 py-4">No stock movements recorded yet.</td></tr>
                ) : (
                  movements.map((m) => (
                    <tr key={m._id}>
                      <td>{formatDateDMY(m.createdAt)}</td>
                      <td><ErpStatusBadge status={m.type} /> <span className="text-[11px] text-slate-500">{m.reason}</span></td>
                      <td className="text-right font-bold">{m.quantity}</td>
                      <td className="text-right">{m.balanceAfter ?? '—'}</td>
                      <td className="text-xs text-slate-600">{m.notes || '—'}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      <ErpModal open={dosageOpen} onClose={() => setDosageOpen(false)} title="Product Usage & Dosage Sheet" size="lg">
        {dosageSheet && (
          <ErpPrintLetterhead documentTitle="PRODUCT DOSAGE SHEET" documentNumber={dosageSheet.code} generatedAt={dosageSheet.generatedAt}>
            <div className="space-y-3 text-sm">
              <div className="grid grid-cols-2 gap-2 text-xs bg-slate-50 p-3 rounded border border-slate-200">
                <p><strong>Product:</strong> {dosageSheet.name}</p>
                <p><strong>Company:</strong> {dosageSheet.company}</p>
                <p><strong>Category:</strong> {dosageSheet.category}</p>
                <p><strong>Pack / Unit:</strong> {dosageSheet.packSize || 1} {dosageSheet.baseStockUnit}</p>
              </div>
              <div className="space-y-2 text-xs border border-slate-200 rounded p-4">
                <p><strong>Purpose:</strong> {dosageSheet.usageInstructions?.purpose || 'As recommended by aquaculture specialist'}</p>
                <p><strong>Dosage:</strong> {dosageSheet.usageInstructions?.dosage || 'Follow standard feeding/pond chart'}</p>
                <p><strong>Timing:</strong> {dosageSheet.usageInstructions?.timing || '—'}</p>
                <p><strong>Application Method:</strong> {dosageSheet.usageInstructions?.applicationMethod || '—'}</p>
                <p><strong>Precautions:</strong> {dosageSheet.usageInstructions?.precautions || 'Store in cool dry place away from direct sunlight.'}</p>
              </div>
            </div>
          </ErpPrintLetterhead>
        )}
      </ErpModal>
    {priceEditor && <ErpModal open={true} title={`Batch pricing — ${priceEditor.batch.batchNumber}`} onClose={()=>setPriceEditor(null)}>
        <form onSubmit={saveBatchPrice} className="space-y-4">
          <p className="text-sm text-slate-600">Prices include GST per package. This only affects future billing for this batch; posted invoices stay unchanged.</p>
          <p className="font-semibold">Printed MRP: {formatINRFromPair(priceEditor.batch.mrpPaise ?? (priceEditor.batch.mrp != null ? Math.round(Number(priceEditor.batch.mrp)*100) : null))}</p>
          {!(Number(priceEditor.batch.mrpPaise ?? Number(priceEditor.batch.mrp || 0)*100)>0) && <p className="rounded-lg bg-amber-50 text-amber-900 p-3 text-sm">Printed MRP is missing. Record it using Edit Batch in <button type="button" className="font-semibold underline" onClick={()=>navigate('/erp/inventory')}>Inventory & Batches</button> before approving.</p>}
          {priceEditor.error && <div className="text-red-600 text-sm">{priceEditor.error}</div>}
          <div className="grid grid-cols-2 gap-3">
            {['cash','credit'].map(key=><label key={key} className="text-sm capitalize">{key} selling rate (₹)
              <input className="erp-input mt-1" required type="number" min="0.01" step="0.01" value={priceEditor[key]} onChange={e=>setPriceEditor({...priceEditor,[key]:e.target.value})}/>
              <span className="text-xs text-slate-500">{priceEditor.batch.mrpPaise > 0 && priceEditor[key] ? ((1-Number(priceEditor[key])*100/priceEditor.batch.mrpPaise)*100).toFixed(2)+'% off MRP' : ''}</span></label>)}
          </div>
          <label className="block text-sm">Reason<input className="erp-input mt-1" required value={priceEditor.reason} onChange={e=>setPriceEditor({...priceEditor,reason:e.target.value})}/></label>
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={priceEditor.confirmBelowCost} onChange={e=>setPriceEditor({...priceEditor,confirmBelowCost:e.target.checked})}/> Explicitly allow below-cost selling if applicable</label>
          <button className="erp-btn-primary" disabled={priceSaving} type="submit">{priceSaving?'Saving…':'Approve batch prices'}</button>
          <h4 className="font-semibold">Price change history</h4>
          {priceHistory.length ? priceHistory.map(h=><div key={h._id} className="border rounded p-2 text-xs">{formatDateDMY(h.createdAt)} — {h.reason}<br/>Cash {formatINRFromPair(h.before?.cashSellingRatePaise)} → {formatINRFromPair(h.after?.cashSellingRatePaise)} | Credit {formatINRFromPair(h.before?.creditSellingRatePaise)} → {formatINRFromPair(h.after?.creditSellingRatePaise)}</div>) : <p className="text-sm text-slate-500">No recorded batch price revisions.</p>}
        </form>
      </ErpModal>}
    </div>
  );
};
