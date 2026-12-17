import React, { useCallback, useEffect, useState } from 'react';
import { AlertTriangle, CheckCircle2, Eye, FileWarning, Plus, RefreshCw, Search } from 'lucide-react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { shopErpApi } from '../services/shopErpApi';
import { hasErpPermission, isFinancialRole } from '../rbac/erpPermissions';
import { formatDateDMY, formatErpError, formatINR, formatINRFromPair, generateIdempotencyKey } from '../utils/formatters';
import { computeProductPricingPreview } from '../utils/productPricing';
import {
  ALLOWED_BASE_STOCK_UNITS,
  baseQtyToPackages,
  computeBaseUnitsPerPackage,
  isValidStockUnit,
  normalizePackageType,
  pluralizePackageType,
  validateProductUnitConfig,
} from '../utils/packageConversion';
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
  const [editingProduct, setEditingProduct] = useState<any>(null);
  const [modalError, setModalError] = useState<string | null>(null);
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
    cashSellingDiscountPercent: '0',
    creditSellingDiscountPercent: '0',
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
    setEditingProduct(null);
    setModalError(null);
    setForm(blankForm);
    setIdempKey(generateIdempotencyKey('prod'));
    setModalOpen(true);
  };

  const openEdit = (p: any) => {
    setEditingId(p._id);
    setEditingProduct(p);
    setModalError(null);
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
      cashSellingDiscountPercent:
        p.cashSellingDiscountPercent != null
          ? String(p.cashSellingDiscountPercent)
          : p.sellingDiscountPercent != null
            ? String(p.sellingDiscountPercent)
            : '',
      creditSellingDiscountPercent:
        p.creditSellingDiscountPercent != null
          ? String(p.creditSellingDiscountPercent)
          : p.sellingDiscountPercent != null
            ? String(p.sellingDiscountPercent)
            : '',
      gstInclusive: p.gstInclusive !== undefined ? Boolean(p.gstInclusive) : true,
      pricingBasis: p.pricingBasis || 'per_package',
      purchaseRate: p.purchaseRate != null ? String(p.purchaseRate) : '',
      rateTaxBasis: p.rateTaxBasis || 'inclusive',
      discountPercentage: String(p.purchaseDiscountPercent ?? p.discountPercentage ?? 0),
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

  const allocatedFreightPerPkgPaise =
    editingProduct &&
    editingProduct.landedCostInclGstPerPackagePaise != null &&
    editingProduct.purchaseRateInclGstPerPackagePaise != null
      ? Math.max(0, Number(editingProduct.landedCostInclGstPerPackagePaise) - Number(editingProduct.purchaseRateInclGstPerPackagePaise))
      : 0;

  const livePricing = computeProductPricingPreview({
    mrp: form.mrp,
    purchaseRate: isFinancial ? form.purchaseRate : '',
    rateTaxBasis: form.rateTaxBasis as 'inclusive' | 'exclusive',
    gstRate: form.gstRate,
    cashSellingDiscountPercent: form.cashSellingDiscountPercent,
    creditSellingDiscountPercent: form.creditSellingDiscountPercent,
    allocatedFreightPerPkgPaise,
  });

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving) return;
    setModalError(null);
    setError(null);

    if (livePricing.invalidGst) {
      setModalError('GST Rate % must be a valid number between 0 and 28.');
      return;
    }
    if (livePricing.invalidCashDiscount || livePricing.invalidCreditDiscount) {
      setModalError('Cash Selling Disc % and Credit Selling Disc % must be valid numbers between 0 and 100.');
      return;
    }
    if (livePricing.cash.exceedsMrp || livePricing.credit.exceedsMrp) {
      setModalError('Calculated Cash and Credit Selling Rates cannot exceed MRP.');
      return;
    }

    setSaving(true);
    try {
      const resolvedCompany = form.company.trim() || companies.find((c) => c._id === form.companyId)?.name || 'Unassigned';
      const hasMrpInput = form.mrp !== '' && Number(form.mrp) > 0;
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
        ...(hasMrpInput
          ? {
              cashSellingDiscountPercent: Number(form.cashSellingDiscountPercent || 0),
              creditSellingDiscountPercent: Number(form.creditSellingDiscountPercent || 0),
            }
          : {}),
        gstInclusive: true,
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
        payload.discountAmount = Number(form.discountAmount || 0);
        if (form.preferredSupplierId) payload.preferredSupplierId = form.preferredSupplierId;
      }

      if (editingId) {
        const updated = await shopErpApi.updateProduct(editingId, payload);
        if (updated?.pendingPriceReview?.hasPending) {
          setSuccess(`Updated "${updated?.code || payload.code || ''} — ${payload.name}". New Cash/Credit pricing is queued for Admin Review; existing approved rates remain active for billing.`);
        } else {
          setSuccess(`Product "${updated?.code || payload.code || ''} — ${payload.name}" updated.`);
        }
      } else {
        const created = await shopErpApi.createProduct(payload, idempKey);
        if (created?.pendingPriceReview?.hasPending) {
          setSuccess(`Product "${created?.code || ''} — ${payload.name}" created with pricing queued for Admin Review.`);
        } else {
          setSuccess(`Product "${created?.code || ''} — ${payload.name}" created (0 initial stock; use PO -> Stock Inward GRN to add batches).`);
        }
      }
      setModalOpen(false);
      await loadData();
    } catch (err) {
      const msg = formatErpError(err);
      setModalError(msg);
      setError(msg);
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
                      <th>Company &amp; Pack</th>
                      <th className="text-right">MRP</th>
                      {isFinancial && <th className="text-right">Purchase Rate</th>}
                      <th className="text-right">GST %</th>
                      {isFinancial && <th className="text-right">Purchase Incl. GST</th>}
                      {isFinancial && <th className="text-right">Purchase Disc %</th>}
                      {isFinancial && <th className="text-right">Landed Cost &amp; Latest Sync</th>}
                      <th className="text-right">Cash Disc %</th>
                      <th className="text-right">Cash Selling Rate</th>
                      <th className="text-right">Credit Disc %</th>
                      <th className="text-right">Credit Selling Rate</th>
                      <th>Readiness</th>
                      <th>Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {products.map((p) => {
                      const exceedsMrp = Array.isArray(p.adminReviewFlags) && p.adminReviewFlags.includes('SELLING_RATE_EXCEEDS_MRP');
                      const hasPendingReview = Boolean(p.pendingPriceReview?.hasPending);
                      const pkgName = p.packageType || 'Bag';
                      const cashRateP = p.cashSellingRatePerPackagePaise ?? p.sellingRatePerPackagePaise ?? p.approvedSellingRatePaise;
                      const creditRateP = p.creditSellingRatePerPackagePaise ?? p.sellingRatePerPackagePaise ?? p.approvedSellingRatePaise;
                      return (
                        <tr key={p._id} className={exceedsMrp ? 'bg-rose-50/70' : hasPendingReview ? 'bg-amber-50/40' : ''}>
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
                            <p className="font-semibold">{p.company || '—'} · <span className="text-slate-500 font-normal">{p.category}</span></p>
                            <p className="text-[11px] text-slate-600">
                              {(() => {
                                const uInfo = validateProductUnitConfig(p);
                                const factor = computeBaseUnitsPerPackage(p);
                                const pkgs = baseQtyToPackages(p.stockQuantity ?? 0, factor);
                                const sellablePkgs = baseQtyToPackages(p.sellableStockQuantity ?? p.stockQuantity ?? 0, factor);
                                const effUnit = uInfo.effectiveBaseUnit || p.baseStockUnit || p.unit || '';
                                return (
                                  <>
                                    <span className="font-bold">
                                      Avail: {sellablePkgs} / Curr: {pkgs} {pluralizePackageType(pkgName, pkgs)}
                                    </span>{' '}
                                    ({p.stockQuantity ?? 0} {effUnit}) · {pkgName} ({p.packSize || 1} {uInfo.effectivePackUnit || effUnit})
                                    {p.allowLooseSale ? ' · Loose OK' : ''}
                                  </>
                                );
                              })()}
                            </p>
                          </td>
                          <td className="text-right font-semibold text-xs">
                            {formatINRFromPair(p.mrpPerPackagePaise ?? p.mrpPaise, p.mrp)}
                            <p className="text-[10px] font-normal text-slate-500">/ {pkgName}</p>
                            {isFinancial && p.latestReceivedMrpPaise != null && p.latestReceivedMrpPaise !== (p.mrpPerPackagePaise ?? p.mrpPaise) && (
                              <p className="text-[10px] font-semibold text-amber-700">
                                Recd: {formatINRFromPair(p.latestReceivedMrpPaise)}
                              </p>
                            )}
                          </td>
                          {isFinancial && (
                            <td className="text-right text-xs">
                              {p.purchaseRate != null || p.purchaseRatePaise != null || p.latestPurchaseRatePaise != null ? (
                                <>
                                  <span className="font-semibold">
                                    {formatINRFromPair(p.latestPurchaseRatePaise ?? p.purchaseRatePerPackagePaise ?? p.purchaseRatePaise, p.purchaseRate)}
                                  </span>
                                  <p className="text-[10px] text-slate-500">
                                    {(p.latestPurchaseRateTaxBasis || p.rateTaxBasis) === 'exclusive' ? 'Excl. GST' : 'Incl. GST'}
                                  </p>
                                  {p.previousPurchaseRatePaise != null && (
                                    <p className="text-[10px] text-slate-500">
                                      Prev: {formatINRFromPair(p.previousPurchaseRatePaise)}
                                    </p>
                                  )}
                                </>
                              ) : 'Unset'}
                            </td>
                          )}
                          <td className="text-right text-xs">
                            <p className="font-semibold">{p.gstRate ?? 0}%</p>
                            <p className="text-[10px] text-slate-500 font-mono">{p.hsnCode || 'No HSN'}</p>
                          </td>
                          {isFinancial && (
                            <td className="text-right text-xs font-semibold text-slate-800">
                              {p.purchaseRateInclGstPerPackagePaise != null
                                ? formatINRFromPair(p.purchaseRateInclGstPerPackagePaise, p.purchaseRateInclGst)
                                : '—'}
                            </td>
                          )}
                          {isFinancial && (
                            <td className="text-right text-xs font-semibold">
                              {p.purchaseDiscountPercent != null ? (
                                <span className={p.purchaseDiscountPercent < 0 ? 'text-rose-700' : 'text-slate-800'}>
                                  {Number(p.purchaseDiscountPercent).toFixed(2)}%
                                </span>
                              ) : '—'}
                            </td>
                          )}
                          {isFinancial && (
                            <td className="text-right text-xs">
                              <span className="font-bold text-blue-900">
                                {p.latestBatchLandedCostPerPackagePaise != null
                                  ? formatINRFromPair(p.latestBatchLandedCostPerPackagePaise)
                                  : p.landedCostInclGstPerPackagePaise != null
                                    ? formatINRFromPair(p.landedCostInclGstPerPackagePaise)
                                    : '—'}
                              </span>
                              {p.latestSupplierName && (
                                <p className="text-[10px] text-slate-700 font-semibold truncate max-w-[140px] ml-auto" title={p.latestSupplierName}>
                                  {p.latestSupplierName}
                                </p>
                              )}
                              {p.latestPurchaseDate && (
                                <p className="text-[10px] text-slate-500">
                                  {formatDateDMY(p.latestPurchaseDate)}
                                </p>
                              )}
                              {p.latestProcurementRef && (
                                <p className="text-[10px] font-mono text-slate-500">
                                  {p.latestProcurementRef}
                                </p>
                              )}
                            </td>
                          )}
                          <td className="text-right text-xs font-semibold text-emerald-800">
                            {p.cashSellingDiscountPercent != null
                              ? `${Number(p.cashSellingDiscountPercent).toFixed(2)}%`
                              : cashRateP != null && p.mrpPerPackagePaise
                                ? `${(((p.mrpPerPackagePaise - cashRateP) / p.mrpPerPackagePaise) * 100).toFixed(2)}%`
                                : '—'}
                          </td>
                          <td className="text-right text-xs">
                            <span className={`font-bold ${exceedsMrp ? 'text-rose-700' : 'text-emerald-800'}`}>
                              {cashRateP != null ? formatINRFromPair(cashRateP, p.cashSellingRate ?? p.approvedSellingRate) : 'Unset'}
                            </span>
                            {cashRateP != null && (
                              <p className="text-[10px] text-slate-500">
                                {p.sellingTaxBasis === 'exclusive' || (p.cashSellingRatePaise == null && p.gstInclusive === false) ? 'Excl. GST' : 'Incl. GST'}
                              </p>
                            )}
                            {p.allowLooseSale && p.cashSellingRatePerBaseUnitPaise != null && (
                              <p className="text-[10px] text-sky-700">{formatINRFromPair(p.cashSellingRatePerBaseUnitPaise)}/{p.baseStockUnit}</p>
                            )}
                            {isFinancial && p.cashGrossProfitPaise != null && (
                              <p className={`text-[10px] font-semibold ${p.cashGrossProfitPaise < 0 ? 'text-rose-700' : 'text-emerald-700'}`}>
                                GP {formatINRFromPair(p.cashGrossProfitPaise)} ({p.cashGrossMarginPercent}%)
                              </p>
                            )}
                          </td>
                          <td className="text-right text-xs font-semibold text-blue-900">
                            {p.creditSellingDiscountPercent != null
                              ? `${Number(p.creditSellingDiscountPercent).toFixed(2)}%`
                              : creditRateP != null && p.mrpPerPackagePaise
                                ? `${(((p.mrpPerPackagePaise - creditRateP) / p.mrpPerPackagePaise) * 100).toFixed(2)}%`
                                : '—'}
                          </td>
                          <td className="text-right text-xs">
                            <span className={`font-bold ${exceedsMrp ? 'text-rose-700' : 'text-blue-900'}`}>
                              {creditRateP != null ? formatINRFromPair(creditRateP, p.creditSellingRate ?? p.approvedSellingRate) : 'Unset'}
                            </span>
                            {creditRateP != null && (
                              <p className="text-[10px] text-slate-500">
                                {p.sellingTaxBasis === 'exclusive' || (p.creditSellingRatePaise == null && p.gstInclusive === false) ? 'Excl. GST' : 'Incl. GST'}
                              </p>
                            )}
                            {p.allowLooseSale && p.creditSellingRatePerBaseUnitPaise != null && (
                              <p className="text-[10px] text-sky-700">{formatINRFromPair(p.creditSellingRatePerBaseUnitPaise)}/{p.baseStockUnit}</p>
                            )}
                            {isFinancial && p.creditGrossProfitPaise != null && (
                              <p className={`text-[10px] font-semibold ${p.creditGrossProfitPaise < 0 ? 'text-rose-700' : 'text-blue-800'}`}>
                                GP {formatINRFromPair(p.creditGrossProfitPaise)} ({p.creditGrossMarginPercent}%)
                              </p>
                            )}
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
                            {hasPendingReview && (
                              <Link to="/erp/products/review" className="block mt-0.5 text-[10px] font-bold text-amber-800 underline">
                                Pending Review: Cash {formatINRFromPair(p.pendingPriceReview.cashSellingRatePaise)} / Credit {formatINRFromPair(p.pendingPriceReview.creditSellingRatePaise)}
                              </Link>
                            )}
                            {Array.isArray(p.adminReviewFlags) && p.adminReviewFlags.length > 0 && (
                              <p
                                className="text-[10px] text-amber-800 max-w-[190px] truncate"
                                title={p.primaryErrorMessage || p.unitConfigReason || p.adminReviewFlags.join(', ')}
                              >
                                {p.unitConfigReason || p.primaryErrorMessage || p.adminReviewFlags.join(', ')}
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
        onClose={() => { setModalOpen(false); setModalError(null); }}
        title={editingId ? `Edit Product — ${form.code}` : 'Create New Shop Product'}
        subtitle="Initial stock always starts at 0; add stock exclusively via Purchase GRN or Opening Stock."
        size="xl"
      >
        <form onSubmit={handleSave} className="space-y-4">
          {modalError && <ErpErrorBanner message={modalError} onDismiss={() => setModalError(null)} />}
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
              <select
                required
                value={form.baseStockUnit}
                onChange={(e) => setForm({ ...form, baseStockUnit: e.target.value })}
                className={`erp-input mt-1 ${!isValidStockUnit(form.baseStockUnit) ? 'border-rose-500 bg-rose-50 text-rose-900 font-bold' : ''}`}
              >
                {!isValidStockUnit(form.baseStockUnit) && (
                  <option value={form.baseStockUnit}>
                    Invalid current: &quot;{form.baseStockUnit || 'empty'}&quot; (Select valid unit below)
                  </option>
                )}
                {ALLOWED_BASE_STOCK_UNITS.map((u) => (
                  <option key={u} value={u}>{u}</option>
                ))}
              </select>
              {!isValidStockUnit(form.baseStockUnit) && (
                <div className="mt-1 flex items-center justify-between gap-2 text-[11px] text-rose-700 font-semibold">
                  <span>Legacy invalid unit (&quot;{form.baseStockUnit}&quot;) blocks billing.</span>
                  <button
                    type="button"
                    onClick={() =>
                      setForm({
                        ...form,
                        baseStockUnit: validateProductUnitConfig(form).suggestedBaseStockUnit || 'kg',
                      })
                    }
                    className="underline text-blue-700 cursor-pointer"
                  >
                    Use {validateProductUnitConfig(form).suggestedBaseStockUnit || 'kg'}
                  </button>
                </div>
              )}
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

          {/* Pricing, Tax & Profit Section (MRP Discount-Based, GST-Inclusive) */}
          <div className="p-3.5 rounded-lg bg-slate-50 border border-slate-200 space-y-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h4 className="text-xs font-bold uppercase text-slate-700">
                1. Purchase &amp; MRP Pricing ({form.packageType || 'Package'} Basis)
              </h4>
              <span className="text-[11px] font-semibold text-blue-900 bg-blue-50 border border-blue-200 px-2 py-0.5 rounded">
                Selling Rates are GST-Inclusive Discounts on MRP (Never Cost Markup)
              </span>
            </div>

            {editingProduct && (editingProduct.cashSellingRatePerPackagePaise != null || editingProduct.approvedSellingRatePaise != null) && (
              <div className="p-2.5 rounded bg-blue-50 border border-blue-200 text-xs text-blue-950 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <strong>Current Approved Live Rates:</strong> MRP {formatINRFromPair(editingProduct.mrpPerPackagePaise ?? editingProduct.mrpPaise, editingProduct.mrp)} · Cash{' '}
                  {formatINRFromPair(editingProduct.cashSellingRatePerPackagePaise ?? editingProduct.approvedSellingRatePaise, editingProduct.cashSellingRate ?? editingProduct.approvedSellingRate)} ({Number(editingProduct.cashSellingDiscountPercent ?? 0).toFixed(2)}% off) · Credit{' '}
                  {formatINRFromPair(editingProduct.creditSellingRatePerPackagePaise ?? editingProduct.approvedSellingRatePaise, editingProduct.creditSellingRate ?? editingProduct.approvedSellingRate)} ({Number(editingProduct.creditSellingDiscountPercent ?? 0).toFixed(2)}% off)
                </div>
                <span className="text-[11px] font-semibold text-blue-800">
                  Preserved for billing until new rates are approved in Admin Pricing Review.
                </span>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-3 lg:grid-cols-6 gap-3">
              <div>
                <label className="text-xs font-bold text-slate-700">MRP / {form.packageType || 'Package'} (₹)</label>
                <input type="number" step="0.01" min="0" value={form.mrp} onChange={(e) => setForm({ ...form, mrp: e.target.value })} placeholder="e.g., 1500" className="erp-input mt-1" />
              </div>

              {isFinancial && (
                <>
                  <div>
                    <label className="text-xs font-bold text-blue-900">Purchase Rate / {form.packageType || 'Package'} (₹)</label>
                    <input type="number" step="0.01" min="0" value={form.purchaseRate} onChange={(e) => setForm({ ...form, purchaseRate: e.target.value })} placeholder="e.g., 1000" className="erp-input mt-1" />
                  </div>
                  <div>
                    <label className="text-xs font-bold text-blue-900">Purchase GST Basis</label>
                    <select value={form.rateTaxBasis} onChange={(e) => setForm({ ...form, rateTaxBasis: e.target.value })} className="erp-input mt-1">
                      <option value="inclusive">GST Inclusive</option>
                      <option value="exclusive">GST Exclusive</option>
                    </select>
                  </div>
                </>
              )}

              <div>
                <label className="text-xs font-bold text-slate-700">GST Rate %</label>
                <input type="number" min="0" max="28" step="0.5" value={form.gstRate} onChange={(e) => setForm({ ...form, gstRate: e.target.value })} className="erp-input mt-1" />
              </div>

              {isFinancial && (
                <>
                  <div>
                    <label className="text-xs font-bold text-blue-900">Purchase Rate Incl. GST</label>
                    <input
                      readOnly
                      value={livePricing.purchaseRateInclGstPaise != null ? formatINR(livePricing.purchaseRateInclGstPaise, { isPaise: true }) : '—'}
                      className="erp-input mt-1 bg-slate-100 font-semibold text-slate-800 cursor-not-allowed"
                    />
                  </div>
                  <div>
                    <label className="text-xs font-bold text-blue-900">Purchase Disc %</label>
                    <input
                      readOnly
                      value={livePricing.purchaseDiscountPercent != null ? `${livePricing.purchaseDiscountPercent.toFixed(2)}%` : '—'}
                      className={`erp-input mt-1 bg-slate-100 font-semibold cursor-not-allowed ${livePricing.purchaseExceedsMrp ? 'text-rose-700 border-rose-300' : 'text-slate-800'}`}
                    />
                  </div>
                </>
              )}
            </div>

            {/* 2. Separate Cash & Credit Discount-on-MRP Selling Section */}
            <div className="pt-2 border-t border-slate-200 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h4 className="text-xs font-bold uppercase text-slate-700">
                  2. Farmer Selling Pricing (Discount % on MRP — Auto-Calculated &amp; GST-Inclusive)
                </h4>
                <span className="text-[11px] text-slate-500">
                  Selling Rate = MRP × (1 − Disc % / 100) · No extra GST added at billing
                </span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                <div>
                  <label className="text-xs font-bold text-emerald-900">Cash Selling Disc % *</label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    max="100"
                    value={form.cashSellingDiscountPercent}
                    onChange={(e) => setForm({ ...form, cashSellingDiscountPercent: e.target.value })}
                    className={`erp-input mt-1 ${livePricing.invalidCashDiscount ? 'border-rose-500' : ''}`}
                  />
                </div>
                <div>
                  <label className="text-xs font-bold text-emerald-900">Calculated Cash Selling Rate (GST Incl.)</label>
                  <div className="erp-input mt-1 bg-emerald-50 border-emerald-200 font-extrabold text-emerald-900 flex items-center justify-between">
                    <span>{livePricing.cash.sellingRatePaise != null ? formatINR(livePricing.cash.sellingRatePaise, { isPaise: true }) : 'Enter MRP'}</span>
                    <span className="text-[10px] font-semibold text-emerald-700">/ {form.packageType || 'Pkg'}</span>
                  </div>
                </div>
                <div>
                  <label className="text-xs font-bold text-blue-900">Credit Selling Disc % *</label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    max="100"
                    value={form.creditSellingDiscountPercent}
                    onChange={(e) => setForm({ ...form, creditSellingDiscountPercent: e.target.value })}
                    className={`erp-input mt-1 ${livePricing.invalidCreditDiscount ? 'border-rose-500' : ''}`}
                  />
                </div>
                <div>
                  <label className="text-xs font-bold text-blue-900">Calculated Credit Selling Rate (GST Incl.)</label>
                  <div className="erp-input mt-1 bg-blue-50 border-blue-200 font-extrabold text-blue-900 flex items-center justify-between">
                    <span>{livePricing.credit.sellingRatePaise != null ? formatINR(livePricing.credit.sellingRatePaise, { isPaise: true }) : 'Enter MRP'}</span>
                    <span className="text-[10px] font-semibold text-blue-700">/ {form.packageType || 'Pkg'}</span>
                  </div>
                </div>
              </div>

              {/* Warnings */}
              {(livePricing.purchaseExceedsMrp || livePricing.belowCostAny || livePricing.creditBelowCash || livePricing.invalidCashDiscount || livePricing.invalidCreditDiscount) && (
                <div className="space-y-1.5">
                  {(livePricing.invalidCashDiscount || livePricing.invalidCreditDiscount) && (
                    <div className="p-2 rounded bg-rose-50 border border-rose-300 text-xs font-bold text-rose-800">
                      Discount Validation Error: Selling discount percentages must stay between 0% and 100% (MRP limit).
                    </div>
                  )}
                  {livePricing.purchaseExceedsMrp && (
                    <div className="p-2 rounded bg-rose-50 border border-rose-300 text-xs font-semibold text-rose-800">
                      Warning: GST-inclusive Purchase Rate exceeds MRP (negative purchase discount).
                    </div>
                  )}
                  {isFinancial && livePricing.belowCostAny && (
                    <div className="p-2 rounded bg-rose-50 border border-rose-300 text-xs font-bold text-rose-800">
                      Below-Cost Selling Warning: Net revenue (excl. GST) for {livePricing.cash.belowCost && livePricing.credit.belowCost ? 'Cash & Credit' : livePricing.cash.belowCost ? 'Cash' : 'Credit'} is lower than landed inventory cost ({formatINR(livePricing.landedCostNetPaise, { isPaise: true })}).
                    </div>
                  )}
                  {livePricing.creditBelowCash && (
                    <div className="p-2 rounded bg-amber-50 border border-amber-300 text-xs text-amber-900">
                      Notice: Credit Selling Rate is lower than Cash Selling Rate (Credit discount is higher than Cash discount).
                    </div>
                  )}
                </div>
              )}

              {/* 3. Live Accounting Gross Profit & Gross Margin (Cash vs Credit, Net Revenue vs Net Landed Cost) */}
              {isFinancial && (livePricing.cash.sellingRatePaise != null || livePricing.credit.sellingRatePaise != null) && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                  <div className={`p-3 rounded-lg border text-xs ${livePricing.cash.belowCost ? 'bg-rose-50 border-rose-300' : 'bg-white border-emerald-200'}`}>
                    <div className="flex justify-between font-bold text-emerald-950 mb-1">
                      <span>Cash Profit &amp; Margin ({form.cashSellingDiscountPercent || 0}% off MRP)</span>
                      <span>{livePricing.cash.grossMarginPercent != null ? `${livePricing.cash.grossMarginPercent}% Margin` : '—'}</span>
                    </div>
                    <div className="grid grid-cols-2 gap-x-2 gap-y-0.5 text-[11px] text-slate-600">
                      <span>Net Revenue (excl. {livePricing.gstPercent}% GST):</span>
                      <span className="text-right font-semibold text-slate-900">{formatINR(livePricing.cash.netRevenuePaise, { isPaise: true })}</span>
                      <span>Landed Cost (net of ITC{livePricing.allocatedFreightPerPkgPaise > 0 ? ' + freight' : ''}):</span>
                      <span className="text-right font-semibold text-slate-900">{livePricing.landedCostNetPaise != null ? formatINR(livePricing.landedCostNetPaise, { isPaise: true }) : 'Set Purchase Rate'}</span>
                      <span className="font-bold text-slate-800">Actual Cash Gross Profit:</span>
                      <span className={`text-right font-extrabold ${(livePricing.cash.grossProfitPaise ?? 0) < 0 ? 'text-rose-700' : 'text-emerald-700'}`}>
                        {livePricing.cash.grossProfitPaise != null ? formatINR(livePricing.cash.grossProfitPaise, { isPaise: true }) : '—'}
                      </span>
                    </div>
                  </div>
                  <div className={`p-3 rounded-lg border text-xs ${livePricing.credit.belowCost ? 'bg-rose-50 border-rose-300' : 'bg-white border-blue-200'}`}>
                    <div className="flex justify-between font-bold text-blue-950 mb-1">
                      <span>Credit Profit &amp; Margin ({form.creditSellingDiscountPercent || 0}% off MRP)</span>
                      <span>{livePricing.credit.grossMarginPercent != null ? `${livePricing.credit.grossMarginPercent}% Margin` : '—'}</span>
                    </div>
                    <div className="grid grid-cols-2 gap-x-2 gap-y-0.5 text-[11px] text-slate-600">
                      <span>Net Revenue (excl. {livePricing.gstPercent}% GST):</span>
                      <span className="text-right font-semibold text-slate-900">{formatINR(livePricing.credit.netRevenuePaise, { isPaise: true })}</span>
                      <span>Landed Cost (net of ITC{livePricing.allocatedFreightPerPkgPaise > 0 ? ' + freight' : ''}):</span>
                      <span className="text-right font-semibold text-slate-900">{livePricing.landedCostNetPaise != null ? formatINR(livePricing.landedCostNetPaise, { isPaise: true }) : 'Set Purchase Rate'}</span>
                      <span className="font-bold text-slate-800">Actual Credit Gross Profit:</span>
                      <span className={`text-right font-extrabold ${(livePricing.credit.grossProfitPaise ?? 0) < 0 ? 'text-rose-700' : 'text-blue-800'}`}>
                        {livePricing.credit.grossProfitPaise != null ? formatINR(livePricing.credit.grossProfitPaise, { isPaise: true }) : '—'}
                      </span>
                    </div>
                  </div>
                </div>
              )}
            </div>

            {/* Catalog Tax & Supplier Governance Fields */}
            <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 pt-2 border-t border-slate-200">
              <div>
                <label className="text-xs font-bold text-slate-700">HSN Code</label>
                <input value={form.hsnCode} onChange={(e) => setForm({ ...form, hsnCode: e.target.value })} placeholder="e.g., 230990" className="erp-input mt-1 font-mono" />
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
              <div>
                <label className="text-xs font-bold text-slate-700">Min Stock Alert</label>
                <input type="number" min="0" value={form.minStockAlert} onChange={(e) => setForm({ ...form, minStockAlert: e.target.value })} className="erp-input mt-1" />
              </div>
              {isFinancial && (
                <div>
                  <label className="text-xs font-bold text-blue-900">Preferred Supplier</label>
                  <select value={form.preferredSupplierId} onChange={(e) => setForm({ ...form, preferredSupplierId: e.target.value })} className="erp-input mt-1">
                    <option value="">-- Optional --</option>
                    {suppliers.map((s) => <option key={s._id} value={s._id}>{s.name}</option>)}
                  </select>
                </div>
              )}
              <div className="flex items-end pb-2 sm:col-span-2">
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
