import React, { useCallback, useEffect, useState } from 'react';
import { AlertTriangle, CheckCircle2, Edit3, RefreshCw, ShieldAlert } from 'lucide-react';
import { Link } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { shopErpApi } from '../services/shopErpApi';
import { hasErpPermission } from '../rbac/erpPermissions';
import { formatErpError, formatINRFromPair } from '../utils/formatters';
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

  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const [editItem, setEditItem] = useState<any>(null);
  const [saving, setSaving] = useState(false);
  const [pForm, setPForm] = useState({
    mrp: '',
    approvedSellingRate: '',
    sellingDiscountPercent: '0',
    gstInclusive: true,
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
    setEditItem(item);
    setPForm({
      mrp: item.mrp != null ? String(item.mrp) : '',
      approvedSellingRate: item.approvedSellingRate != null ? String(item.approvedSellingRate) : '',
      sellingDiscountPercent: String(item.sellingDiscountPercent ?? 0),
      gstInclusive: item.gstInclusive !== false,
      hsnCode: item.hsnCode || '',
      gstRate: String(item.gstRate ?? 0),
      taxClassificationStatus: item.taxClassificationStatus || 'unverified',
      taxVerified: Boolean(item.taxVerified),
    });
  };

  const handleSavePricing = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editItem || saving) return;
    setSaving(true);
    setError(null);
    try {
      await shopErpApi.updateProductSellingPrice(editItem._id, {
        mrp: Number(pForm.mrp),
        approvedSellingRate: Number(pForm.approvedSellingRate),
        sellingDiscountPercent: Number(pForm.sellingDiscountPercent || 0),
        gstInclusive: Boolean(pForm.gstInclusive),
        pricingBasis: editItem.pricingBasis || 'per_package',
        hsnCode: pForm.hsnCode.trim() || undefined,
        gstRate: Number(pForm.gstRate || 0),
        taxClassificationStatus: pForm.taxClassificationStatus,
        taxVerified: Boolean(pForm.taxVerified),
      });
      setSuccess(`Updated pricing & tax classification for ${editItem.code} (${editItem.name}).`);
      setEditItem(null);
      await loadReview();
    } catch (err) {
      setError(formatErpError(err));
    } finally {
      setSaving(false);
    }
  };

  const items: any[] = data?.items || [];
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
          <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
            <ErpKpiCard label="Total Active SKUs" value={data?.totalProducts ?? 0} tone="royal" />
            <ErpKpiCard label="Billing Eligible" value={data?.billingEligibleCount ?? 0} tone="emerald" />
            <ErpKpiCard label="Billing Blocked" value={data?.billingBlockedCount ?? 0} tone="rose" />
            <ErpKpiCard label="Needs Pricing / Tax Review" value={data?.reviewRequiredCount ?? 0} tone="amber" />
          </div>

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
                    <th className="text-right">Selling Rate / Pkg</th>
                    <th>GST / HSN</th>
                    <th>Flags & Billing Errors</th>
                    <th>Action</th>
                  </tr>
                </thead>
                <tbody>
                  {items.map((item) => {
                    const flags: string[] = item.adminReviewFlags || [];
                    const errs: string[] = item.billingErrors || [];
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
                        </td>
                        <td className={`text-right font-bold ${isDiscrepancy ? 'text-rose-700' : ''}`}>
                          {item.approvedSellingRate != null ? (
                            <>
                              {formatINRFromPair(item.sellingRatePerPackagePaise ?? item.approvedSellingRatePaise, item.approvedSellingRate)}
                              <div className="text-[10px] font-normal text-slate-500">
                                / {pkgLabel} ({item.gstInclusive !== false ? 'GST Incl.' : 'GST Excl.'})
                              </div>
                            </>
                          ) : 'Missing'}
                        </td>
                        <td className="text-xs">
                          <p>{item.gstRate ?? 0}% · {item.hsnCode || 'Missing HSN'}</p>
                          <ErpStatusBadge status={item.taxVerified ? 'verified' : item.taxClassificationStatus || 'unverified'} />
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
                            {[...flags, ...errs].filter(Boolean).slice(0, 4).join(' · ') || 'Complete'}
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
        onClose={() => setEditItem(null)}
        title={`Approve Selling Rate & Tax — ${editItem?.code || ''}`}
        subtitle={editItem?.name}
        size="md"
      >
        <form onSubmit={handleSavePricing} className="space-y-3">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-xs font-bold text-slate-700">MRP / {editItem?.packageType || 'Package'} (₹) *</label>
              <input type="number" required step="0.01" min="0.01" value={pForm.mrp} onChange={(e) => setPForm({ ...pForm, mrp: e.target.value })} className="erp-input mt-1" />
            </div>
            <div>
              <label className="text-xs font-bold text-slate-700">Selling Rate / {editItem?.packageType || 'Package'} (₹) *</label>
              <input type="number" required step="0.01" min="0.01" value={pForm.approvedSellingRate} onChange={(e) => setPForm({ ...pForm, approvedSellingRate: e.target.value })} className="erp-input mt-1" />
            </div>
            <div>
              <label className="text-xs font-bold text-slate-700">Selling Tax Basis</label>
              <select value={pForm.gstInclusive ? 'inclusive' : 'exclusive'} onChange={(e) => setPForm({ ...pForm, gstInclusive: e.target.value === 'inclusive' })} className="erp-input mt-1">
                <option value="inclusive">GST Inclusive (Matches MRP)</option>
                <option value="exclusive">GST Exclusive (+ GST added at bill)</option>
              </select>
            </div>
            <div>
              <label className="text-xs font-bold text-slate-700">Max Farmer Disc %</label>
              <input type="number" step="0.1" min="0" max="100" value={pForm.sellingDiscountPercent} onChange={(e) => setPForm({ ...pForm, sellingDiscountPercent: e.target.value })} className="erp-input mt-1" />
            </div>
            <div>
              <label className="text-xs font-bold text-slate-700">HSN Code</label>
              <input value={pForm.hsnCode} onChange={(e) => setPForm({ ...pForm, hsnCode: e.target.value })} className="erp-input mt-1 font-mono" />
            </div>
            <div>
              <label className="text-xs font-bold text-slate-700">GST Rate %</label>
              <input type="number" step="0.5" min="0" max="100" value={pForm.gstRate} onChange={(e) => setPForm({ ...pForm, gstRate: e.target.value })} className="erp-input mt-1" />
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
