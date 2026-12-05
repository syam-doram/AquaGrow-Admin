import React, { useCallback, useEffect, useState } from 'react';
import { AlertTriangle, CheckCircle2, Eye, FileWarning, Plus, RefreshCw, Search } from 'lucide-react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { shopErpApi } from '../services/shopErpApi';
import { hasErpPermission, isFinancialRole } from '../rbac/erpPermissions';
import { formatErpError, formatINRFromPair, generateIdempotencyKey } from '../utils/formatters';
import {
  ErpEmptyState,
  ErpErrorBanner,
  ErpLoadingState,
  ErpModal,
  ErpPageHeader,
  ErpPaginationBar,
  ErpStatusBadge,
  ErpSuccessBanner,
} from '../components/ErpUi';

const CATEGORIES = ['Feed', 'Medicine', 'Minerals', 'Mineral', 'Probiotic', 'Disinfectant', 'Chemical', 'Equipment', 'IoT', 'Packaging', 'Other'];

export const ErpProductsPage: React.FC = () => {
  const { user } = useAuth();
  const navigate = useNavigate();
  const isFinancial = isFinancialRole(user?.role, user?.backendRole);
  const canCreate = hasErpPermission(user?.role, 'products:create', user?.backendRole);
  const canEdit = hasErpPermission(user?.role, 'products:edit', user?.backendRole);

  const [q, setQ] = useState('');
  const [category, setCategory] = useState('');
  const [billingEligible, setBillingEligible] = useState('');
  const [page, setPage] = useState(1);
  const [limit] = useState(25);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(1);

  const [products, setProducts] = useState<any[]>([]);
  const [companies, setCompanies] = useState<any[]>([]);
  const [suppliers, setSuppliers] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [idempKey, setIdempKey] = useState('');

  const PACKAGE_TYPES = ['Bag', 'Bottle', 'Packet', 'Box', 'Can', 'Piece'] as const;

  const blankForm = {
    name: '',
    code: '',
    company: '',
    companyId: '',
    brandId: '',
    subcategory: '',
    category: 'Medicine',
    packageType: 'Bag' as string,
    packSize: '1',
    unit: 'kg',
    baseStockUnit: 'kg',
    allowLooseSale: false,
    minStockAlert: '10',
    mrp: '',
    approvedSellingRate: '',
    sellingDiscountPercent: '0',
    gstInclusive: true,
    pricingBasis: 'per_package',
    purchaseRate: '',
    rateTaxBasis: 'inclusive',
    discountPercentage: '0',
    discountAmount: '0',
    gstRate: '0',
    hsnCode: '',
    taxClassificationStatus: 'unverified',
    taxVerified: false,
    preferredSupplierId: '',
    isReturnable: true,
    returnPolicyNotes: '',
    image: '',
    usagePurpose: '',
    usageDosage: '',
    usageTiming: '',
    usageMethod: '',
    usagePrecautions: '',
    unitConversions: [] as Array<{ unit: string; factorToBase: string }>,
  };
  const [form, setForm] = useState(blankForm);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [prodRes, compRes, supRes] = await Promise.allSettled([
        shopErpApi.listProducts({
          q: q || undefined,
          category: category || undefined,
          billingEligible: billingEligible || undefined,
          paginate: true,
          page,
          limit,
        }),
        shopErpApi.listCompanies({ isActive: 'true' }),
        hasErpPermission(user?.role, 'purchases:view', user?.backendRole)
          ? shopErpApi.listSuppliers({ isActive: 'true' })
          : Promise.resolve([]),
      ]);

      if (prodRes.status === 'fulfilled') {
        const val = prodRes.value;
        const items = Array.isArray(val) ? val : val?.items || [];
        setProducts(items);
        setTotal(val?.pagination?.total ?? val?.total ?? items.length);
        setTotalPages(val?.pagination?.totalPages ?? val?.totalPages ?? 1);
      } else {
        setError(formatErpError(prodRes.reason));
      }

      if (compRes.status === 'fulfilled') {
        setCompanies(Array.isArray(compRes.value) ? compRes.value : compRes.value?.items || []);
      }
      if (supRes.status === 'fulfilled') {
        setSuppliers(Array.isArray(supRes.value) ? supRes.value : supRes.value?.items || []);
      }
    } catch (err) {
      setError(formatErpError(err));
    } finally {
      setLoading(false);
    }
  }, [q, category, billingEligible, page, limit, user?.role, user?.backendRole]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const openCreate = () => {
    setEditingId(null);
    setForm(blankForm);
    setIdempKey(generateIdempotencyKey('prod'));
    setModalOpen(true);
  };

  const openEdit = (p: any) => {
    setEditingId(p._id);
    setForm({
      name: p.name || '',
      code: p.code || '',
      company: p.company || '',
      companyId: p.companyId ? String(p.companyId) : '',
      brandId: p.brandId ? String(p.brandId) : '',
      subcategory: p.subcategory || p.productType || '',
      category: p.category || 'Medicine',
      packageType: p.packageType || 'Bag',
      packSize: p.packSize != null ? String(p.packSize) : '1',
      unit: p.unit || p.baseStockUnit || 'kg',
      baseStockUnit: p.baseStockUnit || 'kg',
      allowLooseSale: Boolean(p.allowLooseSale),
      minStockAlert: p.minStockAlert != null ? String(p.minStockAlert) : '10',
      mrp: p.mrp != null ? String(p.mrp) : '',
      approvedSellingRate: p.approvedSellingRate != null ? String(p.approvedSellingRate) : '',
      sellingDiscountPercent: String(p.sellingDiscountPercent ?? 0),
      gstInclusive: p.gstInclusive !== false,
      pricingBasis: p.pricingBasis || 'per_package',
      purchaseRate: p.purchaseRate != null ? String(p.purchaseRate) : '',
      rateTaxBasis: p.rateTaxBasis || 'inclusive',
      discountPercentage: String(p.discountPercentage ?? 0),
      discountAmount: String(p.discountAmount ?? 0),
      gstRate: String(p.gstRate ?? 0),
      hsnCode: p.hsnCode || '',
      taxClassificationStatus: p.taxClassificationStatus || 'unverified',
      taxVerified: Boolean(p.taxVerified),
      preferredSupplierId: p.preferredSupplierId ? String(p.preferredSupplierId) : '',
      isReturnable: p.isReturnable !== false,
      returnPolicyNotes: p.returnPolicyNotes || '',
      image: p.image || '',
      usagePurpose: p.usageInstructions?.purpose || '',
      usageDosage: p.usageInstructions?.dosage || '',
      usageTiming: p.usageInstructions?.timing || '',
      usageMethod: p.usageInstructions?.applicationMethod || '',
      usagePrecautions: p.usageInstructions?.precautions || '',
      unitConversions: Array.isArray(p.unitConversions)
        ? p.unitConversions.map((u: any) => ({ unit: u.unit || '', factorToBase: String(u.factorToBase || '') }))
        : [],
    });
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving) return;
    setSaving(true);
    setError(null);
    try {
      const resolvedCompany = form.company.trim() || companies.find((c) => c._id === form.companyId)?.name || 'Unassigned';
      const payload: Record<string, any> = {
        name: form.name.trim(),
        code: form.code.trim() ? form.code.trim().toUpperCase() : undefined,
        company: resolvedCompany,
        companyId: form.companyId || undefined,
        brandId: form.brandId || undefined,
        subcategory: form.subcategory || undefined,
        category: form.category,
        packageType: form.packageType || 'Bag',
        packSize: form.packSize ? Number(form.packSize) : undefined,
        unit: form.unit || form.baseStockUnit,
        baseStockUnit: form.baseStockUnit || form.unit || 'kg',
        allowLooseSale: Boolean(form.allowLooseSale),
        minStockAlert: Number(form.minStockAlert || 0),
        mrp: form.mrp !== '' ? Number(form.mrp) : undefined,
        approvedSellingRate: form.approvedSellingRate !== '' ? Number(form.approvedSellingRate) : undefined,
        sellingDiscountPercent: Number(form.sellingDiscountPercent || 0),
        gstInclusive: Boolean(form.gstInclusive),
        pricingBasis: form.pricingBasis || 'per_package',
        gstRate: Number(form.gstRate || 0),
        hsnCode: form.hsnCode.trim() || undefined,
        taxClassificationStatus: form.taxClassificationStatus,
        taxVerified: Boolean(form.taxVerified),
        isReturnable: Boolean(form.isReturnable),
        returnPolicyNotes: form.returnPolicyNotes || undefined,
        image: form.image || undefined,
        unitConversions: form.unitConversions
          .filter((u) => u.unit.trim() && Number(u.factorToBase) > 0)
          .map((u) => ({ unit: u.unit.trim(), factorToBase: Number(u.factorToBase) })),
        usageInstructions: {
          purpose: form.usagePurpose || undefined,
          dosage: form.usageDosage || undefined,
          timing: form.usageTiming || undefined,
          applicationMethod: form.usageMethod || undefined,
          precautions: form.usagePrecautions || undefined,
        },
      };

      if (isFinancial) {
        if (form.purchaseRate !== '') payload.purchaseRate = Number(form.purchaseRate);
        payload.rateTaxBasis = form.rateTaxBasis;
        payload.discountPercentage = Number(form.discountPercentage || 0);
        payload.discountAmount = Number(form.discountAmount || 0);
        if (form.preferredSupplierId) payload.preferredSupplierId = form.preferredSupplierId;
      }

      if (editingId) {
        const updated = await shopErpApi.updateProduct(editingId, payload);
        setSuccess(`Product "${updated?.code || payload.code || ''} — ${payload.name}" updated.`);
      } else {
        const created = await shopErpApi.createProduct(payload, idempKey);
        setSuccess(`Product "${created?.code || ''} — ${payload.name}" created (0 initial stock; use PO -> Stock Inward GRN to add batches).`);
      }
      setModalOpen(false);
      await loadData();
    } catch (err) {
      setError(formatErpError(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-5">
      <ErpPageHeader
        title="Product Catalog & Master Readiness"
        subtitle="Manage SKU masters, GST/HSN classification, unit conversions, dosage sheets, and billing readiness"
        breadcrumbs={[{ label: 'Shop ERP' }, { label: 'Products' }]}
        actions={
          <div className="flex items-center gap-2">
            <Link to="/erp/products/review" className="erp-btn-secondary text-xs">
              <FileWarning size={14} className="text-amber-600" /> Admin Pricing & Tax Review
            </Link>
            {canCreate && (
              <button type="button" onClick={openCreate} className="erp-btn-primary text-xs">
                <Plus size={15} /> Add Product
              </button>
            )}
          </div>
        }
      />

      {error && <ErpErrorBanner message={error} onRetry={loadData} onDismiss={() => setError(null)} />}
      {success && <ErpSuccessBanner message={success} onDismiss={() => setSuccess(null)} />}

      <div className="erp-card p-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2 flex-wrap">
          <div className="relative">
            <Search size={14} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              value={q}
              onChange={(e) => { setPage(1); setQ(e.target.value); }}
              placeholder="Search product, SKU, company..."
              className="erp-input pl-8 text-xs w-60"
            />
          </div>
          <select value={category} onChange={(e) => { setPage(1); setCategory(e.target.value); }} className="erp-input text-xs w-40">
            <option value="">All Categories</option>
            {CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
          </select>
          <select value={billingEligible} onChange={(e) => { setPage(1); setBillingEligible(e.target.value); }} className="erp-input text-xs w-44">
            <option value="">All Readiness States</option>
            <option value="true">Billing Eligible</option>
            <option value="false">Blocked / Needs Review</option>
          </select>
        </div>
        <button type="button" onClick={loadData} className="erp-btn-secondary text-xs">
          <RefreshCw size={13} /> Refresh
        </button>
      </div>

      {loading ? (
        <ErpLoadingState />
      ) : (
        <div className="erp-card overflow-hidden">
          {products.length === 0 ? (
            <ErpEmptyState title="No products matched filters" />
          ) : (
            <>
              <div className="overflow-x-auto">
                <table className="w-full text-left erp-table">
                  <thead>
                    <tr>
                      <th>SKU / Product</th>
                      <th>Company & Category</th>
                      <th>Pack / Stock</th>
                      <th className="text-right">MRP</th>
                      <th className="text-right">Selling Rate</th>
                      {isFinancial && <th className="text-right">Purchase & Margin</th>}
                      <th>GST / HSN</th>
                      <th>Readiness</th>
                      <th>Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {products.map((p) => {
                      const exceedsMrp = Array.isArray(p.adminReviewFlags) && p.adminReviewFlags.includes('SELLING_RATE_EXCEEDS_MRP');
                      const pkgName = p.packageType || 'Bag';
                      return (
                        <tr key={p._id} className={exceedsMrp ? 'bg-rose-50/70' : ''}>
                          <td>
                            <div className="flex items-center gap-2">
                              {p.image && <img src={p.image} alt={p.name} className="w-8 h-8 rounded object-cover border border-slate-200" />}
                              <div>
                                <p className="font-bold text-slate-900">{p.name}</p>
                                <p className="text-[11px] font-mono text-slate-500">{p.code}</p>
                              </div>
                            </div>
                          </td>
                          <td className="text-xs">
                            <p className="font-semibold">{p.company || '—'}</p>
                            <p className="text-slate-500">{p.category}{p.subcategory ? ` · ${p.subcategory}` : ''}</p>
                          </td>
                          <td className="text-xs">
                            <p className="font-bold">{p.stockQuantity ?? 0} {p.baseStockUnit}</p>
                            <p className="text-[11px] text-slate-500">
                              <span className="font-semibold text-blue-900">{pkgName}</span> · {p.packSize || 1} {p.unit || p.baseStockUnit}
                              {p.allowLooseSale ? ' · Loose OK' : ''}
                            </p>
                          </td>
                          <td className="text-right font-semibold">
                            {formatINRFromPair(p.mrpPerPackagePaise ?? p.mrpPaise, p.mrp)}
                            <p className="text-[10px] font-normal text-slate-500">/ {pkgName}</p>
                          </td>
                          <td className="text-right">
                            <span className={`font-bold ${exceedsMrp ? 'text-rose-700' : 'text-blue-900'}`}>
                              {p.approvedSellingRate != null || p.approvedSellingRatePaise != null
                                ? formatINRFromPair(p.sellingRatePerPackagePaise ?? p.approvedSellingRatePaise, p.approvedSellingRate)
                                : 'Unset'}
                            </span>
                            <p className="text-[10px] text-slate-500">
                              / {pkgName} ({p.gstInclusive !== false ? 'Incl.' : 'Excl.'})
                              {p.sellingDiscountPercent ? ` · Disc ${p.sellingDiscountPercent}%` : ''}
                            </p>
                          </td>
                          {isFinancial && (
                            <td className="text-right text-xs">
                              <p>
                                {p.purchaseRate != null || p.purchaseRatePaise != null
                                  ? `${formatINRFromPair(p.purchaseRatePerPackagePaise ?? p.purchaseRatePaise, p.purchaseRate)} / ${pkgName}`
                                  : 'Unset'}
                              </p>
                              {p.grossProfitPaise != null && (
                                <p className={`text-[10px] font-semibold ${p.grossProfitPaise < 0 ? 'text-rose-700' : 'text-emerald-700'}`}>
                                  GP {formatINRFromPair(p.grossProfitPaise)} ({p.profitMarginPercent}% margin)
                                </p>
                              )}
                            </td>
                          )}
                          <td className="text-xs">
                            <p>{p.gstRate ?? 0}% GST ({p.hsnCode || 'No HSN'})</p>
                            <ErpStatusBadge status={p.taxVerified ? 'verified' : p.taxClassificationStatus || 'unverified'} />
                          </td>
                          <td>
                            {p.billingEligible ? (
                              <span className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-700">
                                <CheckCircle2 size={13} /> Eligible
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 text-[11px] font-bold text-rose-700">
                                <AlertTriangle size={13} /> Blocked
                              </span>
                            )}
                            {Array.isArray(p.adminReviewFlags) && p.adminReviewFlags.length > 0 && (
                              <p className="text-[10px] text-amber-800 max-w-[160px] truncate" title={p.adminReviewFlags.join(', ')}>
                                {p.adminReviewFlags.join(', ')}
                              </p>
                            )}
                          </td>
                          <td>
                            <div className="flex items-center gap-2 text-xs">
                              <button type="button" onClick={() => navigate(`/erp/products/${p._id}`)} className="text-blue-700 font-bold hover:underline flex items-center gap-0.5 cursor-pointer">
                                <Eye size={13} /> Detail
                              </button>
                              {canEdit && (
                                <button type="button" onClick={() => openEdit(p)} className="text-slate-700 font-semibold hover:underline cursor-pointer">
                                  Edit
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
              <ErpPaginationBar page={page} totalPages={totalPages} total={total} limit={limit} onPageChange={setPage} />
            </>
          )}
        </div>
      )}

      {/* Create / Edit Modal */}
      <ErpModal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editingId ? `Edit Product — ${form.code}` : 'Create New Shop Product'}
        subtitle="Initial stock always starts at 0; add stock exclusively via Purchase GRN or Opening Stock."
        size="xl"
      >
        <form onSubmit={handleSave} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="text-xs font-bold text-slate-700">Company / Brand (Master) *</label>
              <select
                value={form.companyId}
                onChange={(e) => {
                  const sel = companies.find((c) => c._id === e.target.value);
                  setForm({ ...form, companyId: e.target.value, company: sel?.name || form.company });
                }}
                className="erp-input mt-1"
              >
                <option value="">-- Select Company / Enter Label --</option>
                {companies.map((c) => <option key={c._id} value={c._id}>{c.name} ({c.recordType})</option>)}
              </select>
            </div>
            <div>
              <label className="text-xs font-bold text-slate-700">Company / Brand Label *</label>
              <input required value={form.company} onChange={(e) => setForm({ ...form, company: e.target.value })} className="erp-input mt-1" />
            </div>
            <div>
              <label className="text-xs font-bold text-slate-700">Category *</label>
              <select value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })} className="erp-input mt-1">
                {CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
              </select>
            </div>
            <div>
              <label className="text-xs font-bold text-slate-700">SKU Code (Optional — Auto if blank)</label>
              <input disabled={Boolean(editingId)} value={form.code} onChange={(e) => setForm({ ...form, code: e.target.value })} placeholder="Auto-generated if empty" className="erp-input mt-1 font-mono" />
            </div>
            <div className="sm:col-span-2">
              <label className="text-xs font-bold text-slate-700">Product Name *</label>
              <input required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} className="erp-input mt-1" />
            </div>
            <div>
              <label className="text-xs font-bold text-slate-700">Package Type *</label>
              <select
                required
                value={form.packageType}
                onChange={(e) => setForm({ ...form, packageType: e.target.value })}
                className="erp-input mt-1"
              >
                {PACKAGE_TYPES.map((pt) => <option key={pt} value={pt}>{pt}</option>)}
              </select>
            </div>
            <div>
              <label className="text-xs font-bold text-slate-700">Pack Size &amp; Measurement Unit *</label>
              <div className="grid grid-cols-2 gap-2 mt-1">
                <input required type="number" step="0.01" min="0.01" value={form.packSize} onChange={(e) => setForm({ ...form, packSize: e.target.value })} placeholder="e.g., 25" className="erp-input" />
                <select value={form.unit} onChange={(e) => setForm({ ...form, unit: e.target.value })} className="erp-input">
                  <option value="kg">kg</option>
                  <option value="g">g</option>
                  <option value="L">L</option>
                  <option value="ml">ml</option>
                  <option value="pcs">pcs</option>
                  <option value="bag">bag</option>
                  <option value="bottle">bottle</option>
                  <option value="packet">packet</option>
                  <option value="box">box</option>
                  <option value="can">can</option>
                </select>
              </div>
            </div>
            <div>
              <label className="text-xs font-bold text-slate-700">Base Stock Unit *</label>
              <input required value={form.baseStockUnit} onChange={(e) => setForm({ ...form, baseStockUnit: e.target.value })} placeholder="kg / g / L / ml / pcs / bag" className="erp-input mt-1" />
            </div>
            <div>
              <label className="text-xs font-bold text-slate-700">Subcategory</label>
              <input value={form.subcategory} onChange={(e) => setForm({ ...form, subcategory: e.target.value })} className="erp-input mt-1" />
            </div>
            <div className="flex items-end pb-2 sm:col-span-2">
              <label className="flex items-center gap-2 text-xs font-bold text-slate-800 cursor-pointer">
                <input
                  type="checkbox"
                  checked={form.allowLooseSale}
                  onChange={(e) => setForm({ ...form, allowLooseSale: e.target.checked })}
                />
                Allow Loose Sale (split {form.packageType || 'Package'} during billing)
              </label>
            </div>
          </div>

          {/* Pricing & Tax (Optional at Master Creation) */}
          <div className="p-3 rounded-lg bg-slate-50 border border-slate-200 space-y-3">
            <h4 className="text-xs font-bold uppercase text-slate-700">
              Pricing, GST &amp; HSN Governance (Optional at Master Creation — Required Before Billing)
            </h4>
            <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
              <div>
                <label className="text-xs font-bold text-slate-700">MRP / {form.packageType || 'Package'} (₹)</label>
                <input type="number" step="0.01" min="0" value={form.mrp} onChange={(e) => setForm({ ...form, mrp: e.target.value })} className="erp-input mt-1" />
              </div>
              <div>
                <label className="text-xs font-bold text-slate-700">Selling Rate / {form.packageType || 'Package'} (₹)</label>
                <input type="number" step="0.01" min="0" value={form.approvedSellingRate} onChange={(e) => setForm({ ...form, approvedSellingRate: e.target.value })} className="erp-input mt-1" />
              </div>
              <div>
                <label className="text-xs font-bold text-slate-700">Selling Tax Basis</label>
                <select value={form.gstInclusive ? 'inclusive' : 'exclusive'} onChange={(e) => setForm({ ...form, gstInclusive: e.target.value === 'inclusive' })} className="erp-input mt-1">
                  <option value="inclusive">GST Inclusive</option>
                  <option value="exclusive">GST Exclusive</option>
                </select>
              </div>
              <div>
                <label className="text-xs font-bold text-slate-700">Farmer Selling Disc %</label>
                <input type="number" step="0.1" min="0" max="100" value={form.sellingDiscountPercent} onChange={(e) => setForm({ ...form, sellingDiscountPercent: e.target.value })} className="erp-input mt-1" />
              </div>
              <div>
                <label className="text-xs font-bold text-slate-700">Min Stock Alert</label>
                <input type="number" min="0" value={form.minStockAlert} onChange={(e) => setForm({ ...form, minStockAlert: e.target.value })} className="erp-input mt-1" />
              </div>

              {isFinancial && (
                <>
                  <div>
                    <label className="text-xs font-bold text-blue-900">Purchase Rate / {form.packageType || 'Package'} (₹)</label>
                    <input type="number" step="0.01" min="0" value={form.purchaseRate} onChange={(e) => setForm({ ...form, purchaseRate: e.target.value })} className="erp-input mt-1" />
                  </div>
                  <div>
                    <label className="text-xs font-bold text-blue-900">Rate Tax Basis</label>
                    <select value={form.rateTaxBasis} onChange={(e) => setForm({ ...form, rateTaxBasis: e.target.value })} className="erp-input mt-1">
                      <option value="inclusive">GST Inclusive</option>
                      <option value="exclusive">GST Exclusive</option>
                    </select>
                  </div>
                  <div>
                    <label className="text-xs font-bold text-blue-900">Purchase Disc %</label>
                    <input type="number" step="0.1" min="0" max="100" value={form.discountPercentage} onChange={(e) => setForm({ ...form, discountPercentage: e.target.value })} className="erp-input mt-1" />
                  </div>
                  <div>
                    <label className="text-xs font-bold text-blue-900">Preferred Supplier</label>
                    <select value={form.preferredSupplierId} onChange={(e) => setForm({ ...form, preferredSupplierId: e.target.value })} className="erp-input mt-1">
                      <option value="">-- Optional --</option>
                      {suppliers.map((s) => <option key={s._id} value={s._id}>{s.name}</option>)}
                    </select>
                  </div>
                </>
              )}

              <div>
                <label className="text-xs font-bold text-slate-700">HSN Code</label>
                <input value={form.hsnCode} onChange={(e) => setForm({ ...form, hsnCode: e.target.value })} placeholder="e.g., 230990" className="erp-input mt-1 font-mono" />
              </div>
              <div>
                <label className="text-xs font-bold text-slate-700">GST Rate %</label>
                <input type="number" min="0" max="100" step="0.5" value={form.gstRate} onChange={(e) => setForm({ ...form, gstRate: e.target.value })} className="erp-input mt-1" />
              </div>
              <div>
                <label className="text-xs font-bold text-slate-700">Tax Classification</label>
                <select value={form.taxClassificationStatus} onChange={(e) => setForm({ ...form, taxClassificationStatus: e.target.value })} className="erp-input mt-1">
                  <option value="unverified">Unverified</option>
                  <option value="taxable">Taxable</option>
                  <option value="exempt">Exempt (0%)</option>
                  <option value="nil_rated">Nil Rated (0%)</option>
                  <option value="zero_rated">Zero Rated (0%)</option>
                </select>
              </div>
              <div className="flex items-end pb-2">
                <label className="flex items-center gap-2 text-xs font-bold text-slate-800 cursor-pointer">
                  <input type="checkbox" checked={form.taxVerified} onChange={(e) => setForm({ ...form, taxVerified: e.target.checked })} />
                  Tax Classification Verified
                </label>
              </div>
            </div>
          </div>

          {/* Usage, Dosage & Returns */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="text-xs font-bold text-slate-700">Dosage Instructions</label>
              <input value={form.usageDosage} onChange={(e) => setForm({ ...form, usageDosage: e.target.value })} placeholder="e.g., 500 g per acre" className="erp-input mt-1" />
            </div>
            <div>
              <label className="text-xs font-bold text-slate-700">Application Method & Timing</label>
              <input value={form.usageTiming} onChange={(e) => setForm({ ...form, usageTiming: e.target.value })} placeholder="Morning with feed / broadcast" className="erp-input mt-1" />
            </div>
            <div>
              <label className="text-xs font-bold text-slate-700">Product Image URL</label>
              <input value={form.image} onChange={(e) => setForm({ ...form, image: e.target.value })} placeholder="https://..." className="erp-input mt-1" />
            </div>
            <div className="flex items-center gap-4 pt-4">
              <label className="flex items-center gap-2 text-xs font-bold text-slate-800 cursor-pointer">
                <input type="checkbox" checked={form.isReturnable} onChange={(e) => setForm({ ...form, isReturnable: e.target.checked })} />
                Product is Returnable
              </label>
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
            <button type="button" onClick={() => setModalOpen(false)} className="erp-btn-secondary">Cancel</button>
            <button type="submit" disabled={saving} className="erp-btn-primary">{saving ? 'Saving...' : editingId ? 'Update Product' : 'Create Product'}</button>
          </div>
        </form>
      </ErpModal>
    </div>
  );
};
