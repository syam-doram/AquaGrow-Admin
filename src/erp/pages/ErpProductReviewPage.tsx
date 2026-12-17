import React, { useCallback, useEffect, useState } from 'react';
import { AlertTriangle, CheckCircle2, Edit3, RefreshCw, ShieldAlert } from 'lucide-react';
import { Link } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { shopErpApi } from '../services/shopErpApi';
import { hasErpPermission, isFinancialRole } from '../rbac/erpPermissions';
import { formatErpError, formatINR, formatINRFromPair } from '../utils/formatters';
import { computeProductPricingPreview } from '../utils/productPricing';
import {
  ErpErrorBanner,
  ErpKpiCard,
  ErpLoadingState,
  ErpModal,
  ErpPageHeader,
  ErpStatusBadge,
  ErpSuccessBanner,
} from '../components/ErpUi';

export const ErpProductReviewPage: React.FC = () => {
  const { user } = useAuth();
  const canManagePricing = hasErpPermission(user?.role, 'products:pricing:manage', user?.backendRole);
  const isFinancial = isFinancialRole(user?.role, user?.backendRole);

  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const [editItem, setEditItem] = useState<any>(null);
  const [modalError, setModalError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [pForm, setPForm] = useState({
    mrp: '',
    cashSellingDiscountPercent: '0',
    creditSellingDiscountPercent: '0',
    hsnCode: '',
    gstRate: '0',
    taxClassificationStatus: 'taxable',
    taxVerified: false,
  });

  const loadReview = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await shopErpApi.getProductAdminReview();
      setData(res);
    } catch (err) {
      setError(formatErpError(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadReview();
  }, [loadReview]);

  const openApproveModal = (item: any) => {
    const pend = item.pendingPriceReview?.hasPending ? item.pendingPriceReview : null;
    setEditItem(item);
    setModalError(null);
    const prefillMrp = pend?.mrp ?? item.mrp ?? item.latestReceivedMrp;
    const prefillGst = pend?.gstRate ?? ((Number(item.gstRate || 0) === 0 && item.latestPurchaseGstPercent != null) ? item.latestPurchaseGstPercent : item.gstRate) ?? 0;
    setPForm({
      mrp: prefillMrp != null ? String(prefillMrp) : '',
      cashSellingDiscountPercent: String(pend?.cashSellingDiscountPercent ?? item.cashSellingDiscountPercent ?? item.sellingDiscountPercent ?? 0),
      creditSellingDiscountPercent: String(pend?.creditSellingDiscountPercent ?? item.creditSellingDiscountPercent ?? item.sellingDiscountPercent ?? 0),
      hsnCode: item.hsnCode || '',
      gstRate: String(prefillGst),
      taxClassificationStatus: item.taxClassificationStatus || 'unverified',
      taxVerified: Boolean(item.taxVerified),
    });
  };

  const modalPreview = computeProductPricingPreview({
    mrp: pForm.mrp,
    gstRate: pForm.gstRate,
    cashSellingDiscountPercent: pForm.cashSellingDiscountPercent,
    creditSellingDiscountPercent: pForm.creditSellingDiscountPercent,
  });

  const handleQuickApprovePending = async (item: any) => {
    if (saving) return;
    setSaving(true);
    setError(null);
    try {
      await shopErpApi.updateProductSellingPrice(item._id, { approvePending: true });
      setSuccess(`Approved pending Cash & Credit rates for ${item.code} (${item.name}).`);
      await loadReview();
    } catch (err) {
      setError(formatErpError(err));
    } finally {
      setSaving(false);
    }
  };

  const handleRejectPending = async (item: any) => {
    if (saving) return;
    setSaving(true);
    setError(null);
    try {
      await shopErpApi.rejectPendingProductPricing(item._id);
      setSuccess(`Discarded pending pricing revision for ${item.code}; approved rates remain active.`);
      await loadReview();
    } catch (err) {
      setError(formatErpError(err));
    } finally {
      setSaving(false);
    }
  };

  const handleSavePricing = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editItem || saving) return;
    setModalError(null);
    setError(null);

    if (modalPreview.invalidCashDiscount || modalPreview.invalidCreditDiscount) {
      setModalError('Cash Selling Disc % and Credit Selling Disc % must be between 0 and 100.');
      return;
    }
    if (!modalPreview.mrpPaise || modalPreview.mrpPaise <= 0) {
      setModalError('Positive MRP is required before approving selling rates.');
      return;
    }
    if (modalPreview.cash.exceedsMrp || modalPreview.credit.exceedsMrp) {
      setModalError('Cash and Credit Selling Rates cannot exceed MRP.');
      return;
    }

    setSaving(true);
    try {
      await shopErpApi.updateProductSellingPrice(editItem._id, {
        approvePending: true,
        mrp: Number(pForm.mrp),
        cashSellingDiscountPercent: Number(pForm.cashSellingDiscountPercent || 0),
        creditSellingDiscountPercent: Number(pForm.creditSellingDiscountPercent || 0),
        gstInclusive: true,
        pricingBasis: editItem.pricingBasis || 'per_package',
        hsnCode: pForm.hsnCode.trim() || undefined,
        gstRate: Number(pForm.gstRate || 0),
        taxClassificationStatus: pForm.taxClassificationStatus,
        taxVerified: Boolean(pForm.taxVerified),
      });
      setSuccess(`Approved Cash & Credit pricing and tax classification for ${editItem.code} (${editItem.name}).`);
      setEditItem(null);
      await loadReview();
    } catch (err) {
      const msg = formatErpError(err);
      setModalError(msg);
      setError(msg);
    } finally {
      setSaving(false);
    }
  };

  const items: any[] = data?.items || [];
  const pendingApprovalItems = items.filter((i) => i.pendingPriceReview?.hasPending);
  const exceedingMrpItems = items.filter((i) =>
    (i.adminReviewFlags || []).includes('SELLING_RATE_EXCEEDS_MRP')
  );

  return (
    <div className="space-y-5">
      <ErpPageHeader
        title="Admin Pricing & Tax Readiness Review"
        subtitle="Audit incomplete catalog SKUs, verify HSN & GST slabs, and resolve billing blockers (zero fabricated rates)"
        breadcrumbs={[{ label: 'Shop ERP' }, { label: 'Products', to: '/erp/products' }, { label: 'Admin Review' }]}
        actions={
          <button type="button" onClick={loadReview} className="erp-btn-secondary text-xs">
            <RefreshCw size={13} /> Refresh Audit
          </button>
        }
      />

      {error && <ErpErrorBanner message={error} onRetry={loadReview} onDismiss={() => setError(null)} />}
      {success && <ErpSuccessBanner message={success} onDismiss={() => setSuccess(null)} />}

      {loading ? (
        <ErpLoadingState />
      ) : (
        <>
          <div className="grid grid-cols-1 sm:grid-cols-5 gap-4">
            <ErpKpiCard label="Total Active SKUs" value={data?.totalProducts ?? 0} tone="royal" />
            <ErpKpiCard label="Billing Eligible" value={data?.billingEligibleCount ?? 0} tone="emerald" />
            <ErpKpiCard label="Billing Blocked" value={data?.billingBlockedCount ?? 0} tone="rose" />
            <ErpKpiCard label="Needs Pricing / Tax Review" value={data?.reviewRequiredCount ?? 0} tone="amber" />
            <ErpKpiCard label="Missing GST / HSN" value={data?.missingGstOrHsnCount ?? 0} tone="amber" />
          </div>

          {pendingApprovalItems.length > 0 && (
            <div className="space-y-2">
              {pendingApprovalItems.map((pendItem) => {
                const pend = pendItem.pendingPriceReview;
                return (
                  <div key={`pend-${pendItem._id}`} className="rounded-lg border-2 border-amber-300 bg-amber-50 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="space-y-1">
                      <h3 className="text-sm font-extrabold text-amber-950">
                        Pending Price Approval: {pendItem.code} — {pendItem.name}
                      </h3>
                      <p className="text-xs text-amber-900">
                        Current Approved (Preserved): MRP {formatINRFromPair(pendItem.mrpPerPackagePaise ?? pendItem.mrpPaise)} · Cash {formatINRFromPair(pendItem.cashSellingRatePerPackagePaise ?? pendItem.approvedSellingRatePaise)} ({Number(pendItem.cashSellingDiscountPercent ?? 0).toFixed(2)}%) · Credit {formatINRFromPair(pendItem.creditSellingRatePerPackagePaise ?? pendItem.approvedSellingRatePaise)} ({Number(pendItem.creditSellingDiscountPercent ?? 0).toFixed(2)}%)
                      </p>
                      <p className="text-xs font-bold text-blue-950">
                        Proposed Revision: MRP {formatINRFromPair(pend.mrpPaise, pend.mrp)} · Cash {formatINRFromPair(pend.cashSellingRatePaise, pend.cashSellingRate)} ({Number(pend.cashSellingDiscountPercent ?? 0).toFixed(2)}%) · Credit {formatINRFromPair(pend.creditSellingRatePaise, pend.creditSellingRate)} ({Number(pend.creditSellingDiscountPercent ?? 0).toFixed(2)}%)
                      </p>
                      {isFinancial && Array.isArray(pend.warnings) && pend.warnings.length > 0 && (
                        <p className="text-xs font-semibold text-rose-800">
                          Warnings: {pend.warnings.join(' | ')}
                        </p>
                      )}
                    </div>
                    {canManagePricing && (
                      <div className="flex items-center gap-2 shrink-0">
                        <button type="button" onClick={() => openApproveModal(pendItem)} className="erp-btn-secondary text-xs">
                          Review Details
                        </button>
                        <button type="button" disabled={saving} onClick={() => handleQuickApprovePending(pendItem)} className="erp-btn-primary text-xs">
                          Approve New Rates
                        </button>
                        <button type="button" disabled={saving} onClick={() => handleRejectPending(pendItem)} className="text-xs font-semibold text-rose-700 hover:underline px-2">
                          Discard
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}

          {exceedingMrpItems.length > 0 && (
            <div className="space-y-2">
              {exceedingMrpItems.map((flaggedItem) => (
                <div key={flaggedItem._id} className="rounded-lg border-2 border-rose-300 bg-rose-50 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="flex items-start gap-3">
                    <ShieldAlert className="w-6 h-6 text-rose-700 shrink-0 mt-0.5" />
                    <div>
                      <h3 className="text-sm font-extrabold text-rose-950">
                        MRP Discrepancy Flagged: {flaggedItem.code} — {flaggedItem.name}
                      </h3>
                      <p className="text-xs text-rose-800 mt-0.5">
                        Tax-inclusive package selling rate ({formatINRFromPair(flaggedItem.sellingRateInclGstPerPackagePaise ?? flaggedItem.approvedSellingRatePaise, flaggedItem.approvedSellingRate)} / {flaggedItem.packageType || 'Pkg'}) exceeds package MRP ({formatINRFromPair(flaggedItem.mrpPerPackagePaise ?? flaggedItem.mrpPaise, flaggedItem.mrp)}). Billing is dynamically blocked (<code>422 SELLING_RATE_EXCEEDS_MRP</code>) until MRP or Selling Rate is corrected.
                      </p>
                    </div>
                  </div>
                  {canManagePricing && (
                    <button type="button" onClick={() => openApproveModal(flaggedItem)} className="erp-btn-primary text-xs shrink-0">
                      Resolve {flaggedItem.code}
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}

          <div className="erp-card overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left erp-table">
                <thead>
                  <tr>
                    <th>SKU / Product &amp; Pack</th>
                    <th>Company</th>
                    <th className="text-right">MRP / Pkg</th>
                    {isFinancial && <th className="text-right">Procurement Cost / Discount / Landed</th>}
                    <th className="text-right">Cash Rate (Disc %)</th>
                    <th className="text-right">Credit Rate (Disc %)</th>
                    {isFinancial && <th className="text-right">Expected Profit &amp; Margin</th>}
                    <th>GST / HSN</th>
                    <th>Flags & Billing Errors</th>
                    <th>Action</th>
                  </tr>
                </thead>
                <tbody>
                  {items.map((item) => {
                    const flags: string[] = item.adminReviewFlags || [];
                    const errs: string[] = Array.isArray(item.billingErrors)
                      ? item.billingErrors
                          .map((e: any) => (typeof e === 'string' ? e : e?.message || e?.code || ''))
                          .filter(Boolean)
                      : [];
                    const summaryBadges = Array.from(new Set([...flags, ...errs]));
                    const isDiscrepancy = flags.includes('SELLING_RATE_EXCEEDS_MRP');
                    const pkgLabel = item.packageType || 'Bag';
                    return (
                      <tr key={item._id} className={isDiscrepancy ? 'bg-rose-50/80' : ''}>
                        <td>
                          <Link to={`/erp/products/${item._id}`} className="font-bold text-blue-900 hover:underline">
                            {item.code} — {item.name}
                          </Link>
                          <div className="text-[11px] text-slate-500">
                            {pkgLabel} ({item.packSize || 1} {item.unit || item.baseStockUnit})
                          </div>
                        </td>
                        <td className="text-xs">{item.company || '—'}</td>
                        <td className="text-right font-semibold">
                          {formatINRFromPair(item.mrpPerPackagePaise ?? item.mrpPaise, item.mrp)}
                          <div className="text-[10px] text-slate-500">/ {pkgLabel}</div>
                          {isFinancial && item.latestReceivedMrpPaise != null && item.latestReceivedMrpPaise !== (item.mrpPerPackagePaise ?? item.mrpPaise) && (
                            <div className="text-[10px] font-semibold text-amber-700">
                              Recd MRP: {formatINRFromPair(item.latestReceivedMrpPaise)}
                            </div>
                          )}
                        </td>
                        {isFinancial && (
                          <td className="text-right text-xs">
                            <div className="font-semibold text-slate-900">
                              Rate: {item.purchaseRatePerPackagePaise != null || item.latestPurchaseRatePaise != null
                                ? formatINRFromPair(item.latestPurchaseRatePaise ?? item.purchaseRatePerPackagePaise)
                                : '—'}
                            </div>
                            <div className="text-[10px] text-slate-500">
                              Disc: {item.purchaseDiscountPercent != null ? `${Number(item.purchaseDiscountPercent).toFixed(2)}%` : '—'}
                              {item.purchaseDiscountAmountPaise != null ? ` (${formatINRFromPair(item.purchaseDiscountAmountPaise)})` : ''}
                            </div>
                            <div className="text-[10px] text-slate-500">
                              Exp: {formatINRFromPair(item.latestAllocatedExpensePerPackagePaise ?? 0)}
                            </div>
                            <div className="text-[10px] font-bold text-blue-900">
                              Landed: {formatINRFromPair(item.latestBatchLandedCostPerPackagePaise ?? item.landedCostInclGstPerPackagePaise)}
                            </div>
                          </td>
                        )}
                        <td className={`text-right font-bold ${isDiscrepancy ? 'text-rose-700' : 'text-emerald-800'}`}>
                          {item.cashSellingRatePerPackagePaise != null || item.approvedSellingRate != null ? (
                            <>
                              {formatINRFromPair(item.cashSellingRatePerPackagePaise ?? item.approvedSellingRatePaise, item.approvedSellingRate)}
                              <div className="text-[10px] font-normal text-slate-500">
                                {Number(item.cashSellingDiscountPercent ?? 0).toFixed(2)}% off MRP · Incl. GST
                              </div>
                            </>
                          ) : 'Missing'}
                        </td>
                        <td className={`text-right font-bold ${isDiscrepancy ? 'text-rose-700' : 'text-blue-900'}`}>
                          {item.creditSellingRatePerPackagePaise != null || item.approvedSellingRate != null ? (
                            <>
                              {formatINRFromPair(item.creditSellingRatePerPackagePaise ?? item.approvedSellingRatePaise, item.approvedSellingRate)}
                              <div className="text-[10px] font-normal text-slate-500">
                                {Number(item.creditSellingDiscountPercent ?? 0).toFixed(2)}% off MRP · Incl. GST
                              </div>
                            </>
                          ) : 'Missing'}
                        </td>
                        {isFinancial && (
                          <td className="text-right text-[11px]">
                            <div className={`font-bold ${(item.cashGrossProfitPaise ?? 0) < 0 ? 'text-rose-700' : 'text-emerald-800'}`}>
                              Cash: {item.cashGrossProfitPaise != null ? `${formatINRFromPair(item.cashGrossProfitPaise)} (${Number(item.cashGrossMarginPercent ?? 0).toFixed(1)}% GM)` : '—'}
                            </div>
                            <div className={`font-semibold ${(item.creditGrossProfitPaise ?? 0) < 0 ? 'text-rose-700' : 'text-blue-800'}`}>
                              Credit: {item.creditGrossProfitPaise != null ? `${formatINRFromPair(item.creditGrossProfitPaise)} (${Number(item.creditGrossMarginPercent ?? 0).toFixed(1)}% GM)` : '—'}
                            </div>
                            {item.cashMarkupPercent != null && (
                              <div className="text-[10px] text-slate-500">
                                Markup: {Number(item.cashMarkupPercent).toFixed(1)}%
                              </div>
                            )}
                          </td>
                        )}
                        <td className="text-xs">
                          <p>{item.gstRate ?? 0}% · {item.hsnCode || 'Missing HSN'}</p>
                          <ErpStatusBadge status={item.taxVerified ? 'verified' : item.taxClassificationStatus || 'unverified'} />
                          {!item.taxVerified && (!item.hsnCode || Number(item.gstRate || 0) === 0) && (
                            <div className="text-[10px] text-rose-700 font-semibold mt-0.5">
                              Unconfirmed (Billing Blocked)
                            </div>
                          )}
                        </td>
                        <td className="text-xs">
                          {item.billingEligible ? (
                            <span className="inline-flex items-center gap-1 text-emerald-700 font-bold">
                              <CheckCircle2 size={13} /> Eligible
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 text-rose-700 font-bold">
                              <AlertTriangle size={13} /> Blocked
                            </span>
                          )}
                          <div className="text-[11px] text-slate-600 mt-0.5">
                            {summaryBadges.slice(0, 4).join(' · ') || 'Complete'}
                          </div>
                        </td>
                        <td>
                          {canManagePricing ? (
                            <button type="button" onClick={() => openApproveModal(item)} className="text-xs font-bold text-blue-700 hover:underline inline-flex items-center gap-1 cursor-pointer">
                              <Edit3 size={13} /> Review
                            </button>
                          ) : (
                            <span className="text-[11px] text-slate-400">Read-only</span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}

      <ErpModal
        open={Boolean(editItem)}
        onClose={() => { setEditItem(null); setModalError(null); }}
        title={`Review & Approve Cash/Credit Selling Rates — ${editItem?.code || ''}`}
        subtitle={editItem?.name}
        size="md"
      >
        <form onSubmit={handleSavePricing} className="space-y-3">
          {modalError && <ErpErrorBanner message={modalError} onDismiss={() => setModalError(null)} />}
          {editItem?.pendingPriceReview?.hasPending && (
            <div className="p-2.5 rounded bg-amber-50 border border-amber-200 text-xs text-amber-900">
              Pending submission prefilled below. Previously approved prices remain live until you click Approve Pricing.
            </div>
          )}
          {isFinancial && editItem && (
            <div className="p-3 rounded-lg bg-slate-50 border border-slate-200 text-xs space-y-1.5">
              <div className="font-bold text-slate-800">
                Synchronized Procurement Summary {editItem.latestSupplierName ? `· ${editItem.latestSupplierName}` : ''}
                {editItem.latestProcurementRef ? ` (${editItem.latestProcurementRef})` : ''}
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 text-[11px]">
                <div>Wholesale Rate: <strong>{formatINRFromPair(editItem.latestPurchaseRatePaise ?? editItem.purchaseRatePerPackagePaise)}</strong></div>
                <div>Purchase Disc: <strong>{editItem.purchaseDiscountPercent != null ? `${Number(editItem.purchaseDiscountPercent).toFixed(2)}%` : '—'}</strong> ({formatINRFromPair(editItem.purchaseDiscountAmountPaise)})</div>
                <div>Alloc Expense/Pkg: <strong>{formatINRFromPair(editItem.latestAllocatedExpensePerPackagePaise ?? 0)}</strong></div>
                <div>Landed Cost/Pkg: <strong className="text-blue-900">{formatINRFromPair(editItem.latestBatchLandedCostPerPackagePaise ?? editItem.landedCostInclGstPerPackagePaise)}</strong></div>
                <div>Cash GP &amp; GM: <strong className="text-emerald-800">{formatINRFromPair(editItem.cashGrossProfitPaise)} ({editItem.cashGrossMarginPercent ?? 0}% GM / {editItem.cashMarkupPercent ?? 0}% Markup)</strong></div>
                <div>Credit GP &amp; GM: <strong className="text-blue-900">{formatINRFromPair(editItem.creditGrossProfitPaise)} ({editItem.creditGrossMarginPercent ?? 0}% GM / {editItem.creditMarkupPercent ?? 0}% Markup)</strong></div>
              </div>
            </div>
          )}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-xs font-bold text-slate-700">MRP / {editItem?.packageType || 'Package'} (₹) *</label>
              <input type="number" required step="0.01" min="0.01" value={pForm.mrp} onChange={(e) => setPForm({ ...pForm, mrp: e.target.value })} className="erp-input mt-1" />
            </div>
            <div>
              <label className="text-xs font-bold text-slate-700">GST Rate %</label>
              <input type="number" step="0.5" min="0" max="28" value={pForm.gstRate} onChange={(e) => setPForm({ ...pForm, gstRate: e.target.value })} className="erp-input mt-1" />
            </div>
            <div>
              <label className="text-xs font-bold text-emerald-900">Cash Selling Disc % *</label>
              <input type="number" required step="0.01" min="0" max="100" value={pForm.cashSellingDiscountPercent} onChange={(e) => setPForm({ ...pForm, cashSellingDiscountPercent: e.target.value })} className="erp-input mt-1" />
              <p className="text-[11px] font-bold text-emerald-800 mt-1">
                Cash Rate (GST Incl.): {modalPreview.cash.sellingRatePaise != null ? formatINR(modalPreview.cash.sellingRatePaise, { isPaise: true }) : '—'}
              </p>
            </div>
            <div>
              <label className="text-xs font-bold text-blue-900">Credit Selling Disc % *</label>
              <input type="number" required step="0.01" min="0" max="100" value={pForm.creditSellingDiscountPercent} onChange={(e) => setPForm({ ...pForm, creditSellingDiscountPercent: e.target.value })} className="erp-input mt-1" />
              <p className="text-[11px] font-bold text-blue-800 mt-1">
                Credit Rate (GST Incl.): {modalPreview.credit.sellingRatePaise != null ? formatINR(modalPreview.credit.sellingRatePaise, { isPaise: true }) : '—'}
              </p>
            </div>
            <div>
              <label className="text-xs font-bold text-slate-700">HSN Code</label>
              <input value={pForm.hsnCode} onChange={(e) => setPForm({ ...pForm, hsnCode: e.target.value })} className="erp-input mt-1 font-mono" />
            </div>
            <div>
              <label className="text-xs font-bold text-slate-700">Tax Classification</label>
              <select value={pForm.taxClassificationStatus} onChange={(e) => setPForm({ ...pForm, taxClassificationStatus: e.target.value })} className="erp-input mt-1">
                <option value="unverified">Unverified</option>
                <option value="taxable">Taxable</option>
                <option value="exempt">Exempt</option>
                <option value="nil_rated">Nil Rated</option>
                <option value="zero_rated">Zero Rated</option>
              </select>
            </div>
          </div>
          <label className="flex items-center gap-2 text-xs font-bold text-slate-800 cursor-pointer pt-1">
            <input type="checkbox" checked={pForm.taxVerified} onChange={(e) => setPForm({ ...pForm, taxVerified: e.target.checked })} />
            Mark Tax Classification as Admin-Verified
          </label>
          <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
            <button type="button" onClick={() => setEditItem(null)} className="erp-btn-secondary">Cancel</button>
            <button type="submit" disabled={saving} className="erp-btn-primary">{saving ? 'Saving...' : 'Approve Pricing'}</button>
          </div>
        </form>
      </ErpModal>
    </div>
  );
};
