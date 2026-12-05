import React, { useCallback, useEffect, useState } from 'react';
import { AlertTriangle, Boxes, Plus, Printer, RefreshCw, Sliders } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { shopErpApi } from '../services/shopErpApi';
import { hasErpPermission, isFinancialRole } from '../rbac/erpPermissions';
import { formatDateDMY, formatErpError, formatINRFromPair, formatIndianNumber, generateIdempotencyKey, getIstDateKey } from '../utils/formatters';
import {
  ErpConfirmDialog,
  ErpEmptyState,
  ErpErrorBanner,
  ErpKpiCard,
  ErpLoadingState,
  ErpModal,
  ErpPageHeader,
  ErpPaginationBar,
  ErpPrintLetterhead,
  ErpRestrictedPanel,
  ErpStatusBadge,
  ErpSuccessBanner,
} from '../components/ErpUi';

export const ErpInventoryPage: React.FC = () => {
  const { user } = useAuth();
  const isFinancial = isFinancialRole(user?.role, user?.backendRole);
  const canOpeningStock = hasErpPermission(user?.role, 'products:create', user?.backendRole);
  const canAdjust = hasErpPermission(user?.role, 'products:edit', user?.backendRole) || hasErpPermission(user?.role, 'dayclose:approve', user?.backendRole);
  const canReconcile = hasErpPermission(user?.role, 'dayclose:approve', user?.backendRole);

  const [tab, setTab] = useState<'batches' | 'alerts' | 'movements' | 'by-company' | 'daily-print'>('batches');
  const [ownershipFilter, setOwnershipFilter] = useState('');
  const [productFilter, setProductFilter] = useState('');
  const [expDays, setExpDays] = useState('60');
  const [dailyDate, setDailyDate] = useState(() => getIstDateKey());

  const [products, setProducts] = useState<any[]>([]);
  const [batches, setBatches] = useState<any[]>([]);
  const [alerts, setAlerts] = useState<any>(null);
  const [movements, setMovements] = useState<any[]>([]);
  const [movPage, setMovPage] = useState(1);
  const [movTotal, setMovTotal] = useState(0);
  const [movTotalPages, setMovTotalPages] = useState(1);
  const [byCompany, setByCompany] = useState<any[]>([]);
  const [valuation, setValuation] = useState<any>(null);
  const [dailyReport, setDailyReport] = useState<any>(null);
  const [reconciliation, setReconciliation] = useState<any>(null);

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  // Opening Stock Modal (strictly manual, never automatic)
  const [openModal, setOpenModal] = useState(false);
  const [openConfirm, setOpenConfirm] = useState(false);
  const [openKey, setOpenKey] = useState('');
  const [osForm, setOsForm] = useState({
    productId: '',
    batchNumber: '',
    quantity: '',
    unit: '',
    ownershipType: 'owned',
    manufactureDate: '',
    expiryDate: '',
    mrp: '',
    purchaseRate: '',
    notes: '',
  });

  // Adjustment Modal
  const [adjModal, setAdjModal] = useState(false);
  const [adjConfirm, setAdjConfirm] = useState(false);
  const [adjKey, setAdjKey] = useState('');
  const [adjForm, setAdjForm] = useState({
    productId: '',
    batchId: '',
    deltaQuantity: '',
    reason: 'manual_adjustment',
    notes: '',
  });

  const loadCore = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [prodRes, batchRes, alertRes, valRes] = await Promise.allSettled([
        shopErpApi.listProducts({ isActive: 'true' }),
        shopErpApi.listInventoryBatches({
          productId: productFilter || undefined,
          ownershipType: ownershipFilter || undefined,
        }),
        shopErpApi.getInventoryAlerts(Number(expDays || 60)),
        isFinancial ? shopErpApi.getInventoryValuation() : Promise.resolve(null),
      ]);

      if (prodRes.status === 'fulfilled') setProducts(Array.isArray(prodRes.value) ? prodRes.value : prodRes.value?.items || []);
      if (batchRes.status === 'fulfilled') setBatches(Array.isArray(batchRes.value) ? batchRes.value : []);
      if (alertRes.status === 'fulfilled') setAlerts(alertRes.value);
      if (valRes.status === 'fulfilled') setValuation(valRes.value);
    } catch (err) {
      setError(formatErpError(err));
    } finally {
      setLoading(false);
    }
  }, [productFilter, ownershipFilter, expDays, isFinancial]);

  const loadTabSpecific = useCallback(async () => {
    try {
      if (tab === 'movements') {
        const mv = await shopErpApi.listStockMovements({
          productId: productFilter || undefined,
          paginate: true,
          page: movPage,
          limit: 25,
        });
        setMovements(Array.isArray(mv?.items) ? mv.items : []);
        setMovTotal(mv?.total ?? 0);
        setMovTotalPages(mv?.totalPages ?? 1);
      } else if (tab === 'by-company') {
        const comp = await shopErpApi.getInventoryByCompany();
        setByCompany(comp?.companies || []);
      } else if (tab === 'daily-print') {
        const [dayRes, recRes] = await Promise.allSettled([
          shopErpApi.getDailyInventoryReport(dailyDate),
          canReconcile ? shopErpApi.reconcileInventory() : Promise.resolve(null),
        ]);
        if (dayRes.status === 'fulfilled') setDailyReport(dayRes.value);
        if (recRes.status === 'fulfilled') setReconciliation(recRes.value);
      }
    } catch (err) {
      setError(formatErpError(err));
    }
  }, [tab, productFilter, movPage, dailyDate, canReconcile]);

  const loadAll = useCallback(async () => {
    await loadCore();
    await loadTabSpecific();
  }, [loadCore, loadTabSpecific]);

  useEffect(() => {
    void loadCore();
  }, [loadCore]);

  useEffect(() => {
    if (tab !== 'batches' && tab !== 'alerts') {
      void loadTabSpecific();
    }
  }, [tab, loadTabSpecific]);

  const executeOpeningStock = async () => {
    if (saving) return;
    setSaving(true);
    setError(null);
    try {
      await shopErpApi.addOpeningStock(
        {
          productId: osForm.productId,
          batchNumber: osForm.batchNumber.trim(),
          quantity: Number(osForm.quantity),
          unit: osForm.unit || undefined,
          ownershipType: osForm.ownershipType,
          manufactureDate: osForm.manufactureDate || undefined,
          expiryDate: osForm.expiryDate || undefined,
          mrp: osForm.mrp ? Number(osForm.mrp) : undefined,
          purchaseRate: isFinancial && osForm.purchaseRate ? Number(osForm.purchaseRate) : undefined,
          notes: osForm.notes || undefined,
        },
        openKey
      );
      setOpenConfirm(false);
      setOpenModal(false);
      setSuccess(`Opening stock batch ${osForm.batchNumber} recorded.`);
      setOsForm({ productId: '', batchNumber: '', quantity: '', unit: '', ownershipType: 'owned', manufactureDate: '', expiryDate: '', mrp: '', purchaseRate: '', notes: '' });
      await loadAll();
    } catch (err) {
      setError(formatErpError(err));
    } finally {
      setSaving(false);
    }
  };

  const executeAdjustment = async () => {
    if (saving) return;
    setSaving(true);
    setError(null);
    try {
      await shopErpApi.createStockAdjustment(
        {
          productId: adjForm.productId,
          batchId: adjForm.batchId || undefined,
          deltaQuantity: Number(adjForm.deltaQuantity),
          reason: adjForm.reason,
          notes: adjForm.notes.trim(),
        },
        adjKey
      );
      setAdjConfirm(false);
      setAdjModal(false);
      setSuccess(`Audited stock adjustment (${adjForm.deltaQuantity}) posted.`);
      setAdjForm({ productId: '', batchId: '', deltaQuantity: '', reason: 'manual_adjustment', notes: '' });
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
        title="Inventory, Batches, Expiry & Ownership Split"
        subtitle="Track FEFO batches, owned vs consignment stock, audited adjustments, daily stock print & non-negative reconciliation"
        breadcrumbs={[{ label: 'Shop ERP' }, { label: 'Inventory' }]}
        actions={
          <div className="flex items-center gap-2 flex-wrap">
            {canOpeningStock && (
              <button
                type="button"
                onClick={() => {
                  const firstP = products[0];
                  setOpenKey(generateIdempotencyKey('openstock'));
                  setOsForm((p) => ({
                    ...p,
                    productId: firstP?._id || '',
                    unit: firstP?.packageType || firstP?.baseStockUnit || 'Bag',
                  }));
                  setOpenModal(true);
                }}
                className="erp-btn-primary text-xs"
              >
                <Plus size={14} /> Manual Opening Stock
              </button>
            )}
            {canAdjust && (
              <button
                type="button"
                onClick={() => {
                  setAdjKey(generateIdempotencyKey('adj'));
                  setAdjForm((p) => ({ ...p, productId: products[0]?._id || '' }));
                  setAdjModal(true);
                }}
                className="erp-btn-secondary text-xs"
              >
                <Sliders size={14} /> Stock Adjustment
              </button>
            )}
          </div>
        }
      />

      {error && <ErpErrorBanner message={error} onRetry={loadAll} onDismiss={() => setError(null)} />}
      {success && <ErpSuccessBanner message={success} onDismiss={() => setSuccess(null)} />}

      {/* Summary & Valuation Row */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <ErpKpiCard label="Active Batches" value={formatIndianNumber(batches.length, 0)} sublabel="Filtered FEFO order" icon={<Boxes size={18} />} tone="royal" />
        <ErpKpiCard label="Low-Stock Alerts" value={alerts?.lowStockCount ?? 0} sublabel={`Near expiry: ${alerts?.nearExpiryCount ?? 0} · Expired: ${alerts?.expiredWithStockCount ?? 0}`} icon={<AlertTriangle size={18} />} tone="amber" />
        {isFinancial ? (
          <>
            <ErpKpiCard label="Owned Inventory (Cost)" value={formatINRFromPair(valuation?.ownedCostPaise ?? 0)} sublabel={`Retail ${formatINRFromPair(valuation?.ownedRetailPaise ?? 0)}`} tone="emerald" />
            <ErpKpiCard label="Consignment Inventory (Cost)" value={formatINRFromPair(valuation?.consignmentCostPaise ?? 0)} sublabel={`Retail ${formatINRFromPair(valuation?.consignmentRetailPaise ?? 0)}`} tone="royal" />
          </>
        ) : (
          <div className="sm:col-span-2">
            <ErpRestrictedPanel title="Inventory Valuation Restricted" description="Cost and retail batch valuations are visible to Owner and Finance Admin roles only." />
          </div>
        )}
      </div>

      {/* Navigation & Filter Bar */}
      <div className="erp-card p-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1.5 flex-wrap">
          {[
            { id: 'batches', label: `Batches (${batches.length})` },
            { id: 'alerts', label: `Expiry & Low Stock Alerts (${(alerts?.lowStockCount ?? 0) + (alerts?.nearExpiryCount ?? 0) + (alerts?.expiredWithStockCount ?? 0)})` },
            { id: 'movements', label: `Movements (${movTotal})` },
            { id: 'by-company', label: `Company-Wise (${byCompany.length})` },
            { id: 'daily-print', label: 'Daily Stock Print & Reconcile' },
          ].map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id as any)}
              className={`px-3 py-1.5 rounded-md text-xs font-bold cursor-pointer ${tab === item.id ? 'bg-blue-700 text-white' : 'bg-slate-100 text-slate-700'}`}
            >
              {item.label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2">
          <select value={productFilter} onChange={(e) => { setMovPage(1); setProductFilter(e.target.value); }} className="erp-input text-xs w-44">
            <option value="">All Products</option>
            {products.map((p) => <option key={p._id} value={p._id}>{p.code} — {p.name}</option>)}
          </select>
          <select value={ownershipFilter} onChange={(e) => setOwnershipFilter(e.target.value)} className="erp-input text-xs w-36">
            <option value="">All Ownership</option>
            <option value="owned">Owned Only</option>
            <option value="consignment">Consignment Only</option>
          </select>
          <button type="button" onClick={loadAll} className="erp-btn-secondary text-xs">
            <RefreshCw size={13} /> Refresh
          </button>
        </div>
      </div>

      {loading ? (
        <ErpLoadingState />
      ) : tab === 'batches' ? (
        <div className="erp-card overflow-hidden">
          {batches.length === 0 ? (
            <ErpEmptyState title="No Batches Found" description="Batches are created strictly upon approved Purchase GRNs or Admin Opening Stock entry." />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left erp-table">
                <thead>
                  <tr>
                    <th>Product</th>
                    <th>Batch #</th>
                    <th>Ownership</th>
                    <th className="text-right">Available</th>
                    <th className="text-right">Damaged / Ret</th>
                    <th>Expiry</th>
                    {isFinancial && <th className="text-right">Landed Cost</th>}
                    <th>Status</th>
                  </tr>
                </thead>
                <tbody>
                  {batches.map((b) => {
                    const p = b.productId || {};
                    const availBase = Number(b.availableQuantity ?? b.quantity ?? 0);
                    const unitCostBase = b.landedCostPaise ?? b.unitCostPaise ?? 0;
                    const factor =
                      Number(p.packSize || 1) > 0 && p.unit && p.baseStockUnit
                        ? (p.unit.toLowerCase() === 'g' && p.baseStockUnit.toLowerCase() === 'kg') ||
                          (p.unit.toLowerCase() === 'ml' && p.baseStockUnit.toLowerCase() === 'l')
                          ? Number(p.packSize) * 0.001
                          : (p.unit.toLowerCase() === 'kg' && p.baseStockUnit.toLowerCase() === 'g') ||
                            (p.unit.toLowerCase() === 'l' && p.baseStockUnit.toLowerCase() === 'ml')
                            ? Number(p.packSize) * 1000
                            : ['kg', 'g', 'l', 'ml'].includes(String(p.baseStockUnit).toLowerCase())
                              ? Number(p.packSize)
                              : 1
                        : 1;
                    const pkgsAvail = factor > 0 ? Math.round((availBase / factor) * 100) / 100 : availBase;
                    return (
                      <tr key={b._id}>
                        <td className="font-semibold text-xs">
                          {p.name || 'Product'}
                          {p.packageType && <div className="text-[10px] text-slate-500">{p.packageType} · {p.packSize || 1} {p.unit || p.baseStockUnit}</div>}
                        </td>
                        <td className="font-mono font-bold text-xs">{b.batchNumber}</td>
                        <td><ErpStatusBadge status={b.ownershipType || 'owned'} /></td>
                        <td className="text-right font-bold">
                          {p.packageType ? `${pkgsAvail} ${p.packageType}` : `${availBase} ${p.baseStockUnit || ''}`}
                          <div className="text-[10px] font-normal text-slate-500">{availBase} {p.baseStockUnit || ''}</div>
                        </td>
                        <td className="text-right text-xs">{b.damagedQuantity || 0} / {b.returnedQuantity || 0}</td>
                        <td>{formatDateDMY(b.expiryDate)}</td>
                        {isFinancial && (
                          <td className="text-right">
                            <div>{formatINRFromPair(Math.round(unitCostBase * factor))} / {p.packageType || 'Pkg'}</div>
                            <div className="text-[10px] text-slate-500">{formatINRFromPair(unitCostBase)} / {p.baseStockUnit || 'unit'}</div>
                          </td>
                        )}
                        <td><ErpStatusBadge status={b.status} /></td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      ) : tab === 'alerts' ? (
        <div className="space-y-4">
          <div className="erp-card p-3 flex items-center gap-2 text-xs">
            <label className="font-bold text-slate-700">Expiry Window (Days):</label>
            <input type="number" min="1" value={expDays} onChange={(e) => setExpDays(e.target.value)} className="erp-input w-24 text-xs" />
          </div>
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
            <div className="erp-card p-4 space-y-2">
              <h3 className="text-xs font-bold uppercase text-amber-800">Low Stock Products ({alerts?.lowStockCount ?? 0})</h3>
              {(alerts?.lowStock || []).map((p: any) => (
                <div key={p._id} className="p-2 rounded border border-amber-200 bg-amber-50/50 text-xs flex justify-between">
                  <span>{p.code} — {p.name}</span>
                  <strong>{p.stockQuantity ?? 0} / Min {p.minStockAlert ?? 0}</strong>
                </div>
              ))}
            </div>
            <div className="erp-card p-4 space-y-2">
              <h3 className="text-xs font-bold uppercase text-amber-800">Near Expiry Batches ({alerts?.nearExpiryCount ?? 0})</h3>
              {(alerts?.nearExpiryBatches || []).map((b: any) => (
                <div key={b._id} className="p-2 rounded border border-amber-200 bg-amber-50/50 text-xs flex justify-between">
                  <span>{b.productId?.name} ({b.batchNumber})</span>
                  <strong>{formatDateDMY(b.expiryDate)}</strong>
                </div>
              ))}
            </div>
            <div className="erp-card p-4 space-y-2">
              <h3 className="text-xs font-bold uppercase text-rose-800">Expired With Stock ({alerts?.expiredWithStockCount ?? 0})</h3>
              {(alerts?.expiredBatches || []).map((b: any) => (
                <div key={b._id} className="p-2 rounded border border-rose-200 bg-rose-50/60 text-xs flex justify-between">
                  <span>{b.productId?.name} ({b.batchNumber})</span>
                  <strong>{b.availableQuantity} exp {formatDateDMY(b.expiryDate)}</strong>
                </div>
              ))}
            </div>
          </div>
        </div>
      ) : tab === 'movements' ? (
        <div className="erp-card overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left erp-table">
              <thead>
                <tr>
                  <th>Date</th>
                  <th>Product / Batch</th>
                  <th>Type & Reason</th>
                  <th className="text-right">Qty</th>
                  <th className="text-right">Balance After</th>
                  {isFinancial && <th className="text-right">Unit Cost</th>}
                  <th>Notes</th>
                </tr>
              </thead>
              <tbody>
                {movements.map((m) => (
                  <tr key={m._id}>
                    <td>{formatDateDMY(m.createdAt)}</td>
                    <td className="text-xs">
                      <strong>{m.productId?.name || 'Product'}</strong>
                      {m.batchId?.batchNumber && <p className="font-mono text-[11px] text-slate-500">Batch {m.batchId.batchNumber}</p>}
                    </td>
                    <td><ErpStatusBadge status={m.type} /> <span className="text-xs text-slate-600">{m.reason}</span></td>
                    <td className="text-right font-bold">{m.quantity}</td>
                    <td className="text-right">{m.balanceAfter ?? '—'}</td>
                    {isFinancial && <td className="text-right">{m.unitCostPaise != null ? formatINRFromPair(m.unitCostPaise) : '—'}</td>}
                    <td className="text-xs text-slate-600">{m.notes || '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <ErpPaginationBar page={movPage} totalPages={movTotalPages} total={movTotal} limit={25} onPageChange={setMovPage} />
        </div>
      ) : tab === 'by-company' ? (
        <div className="erp-card overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left erp-table">
              <thead>
                <tr>
                  <th>Company</th>
                  <th className="text-right">SKUs</th>
                  <th className="text-right">Owned Qty</th>
                  <th className="text-right">Consignment Qty</th>
                  <th className="text-right">Total Stock</th>
                  {isFinancial && <th className="text-right">Purchase / Retail Value</th>}
                </tr>
              </thead>
              <tbody>
                {byCompany.map((c) => (
                  <tr key={c.company}>
                    <td className="font-bold">{c.company}</td>
                    <td className="text-right">{c.skuCount}</td>
                    <td className="text-right">{c.ownedStockQty}</td>
                    <td className="text-right text-blue-700 font-semibold">{c.consignmentStockQty}</td>
                    <td className="text-right font-bold">{c.totalStockQty}</td>
                    {isFinancial && (
                      <td className="text-right text-xs">
                        {formatINRFromPair(c.purchaseValuationPaise)} / <strong>{formatINRFromPair(c.retailValuationPaise)}</strong>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        <div className="space-y-4">
          <div className="erp-card p-3 flex items-center justify-between no-print">
            <div className="flex items-center gap-2 text-xs">
              <label className="font-bold">Report Date:</label>
              <input type="date" value={dailyDate} onChange={(e) => setDailyDate(e.target.value)} className="erp-input w-auto text-xs" />
            </div>
            <button type="button" onClick={() => window.print()} className="erp-btn-primary text-xs">
              <Printer size={14} /> Print Daily Stock Sheet
            </button>
          </div>
          <ErpPrintLetterhead documentTitle="DAILY STOCK REPORT" documentNumber={formatDateDMY(dailyDate)}>
            <table className="w-full text-left erp-table border border-slate-200">
              <thead>
                <tr>
                  <th>SKU / Product</th>
                  <th>Company</th>
                  <th className="text-right">Inward</th>
                  <th className="text-right">Sales</th>
                  <th className="text-right">Returns In</th>
                  <th className="text-right">Closing Stock</th>
                </tr>
              </thead>
              <tbody>
                {(dailyReport?.rows || []).map((r: any) => (
                  <tr key={r.productId}>
                    <td><strong>{r.code}</strong> — {r.name}</td>
                    <td>{r.company}</td>
                    <td className="text-right">{r.inward}</td>
                    <td className="text-right">{r.sales}</td>
                    <td className="text-right">{r.returnsIn}</td>
                    <td className="text-right font-bold">{r.closingStock} {r.unit}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {reconciliation && (
              <div className="p-3 rounded bg-slate-50 border border-slate-200 text-xs">
                <strong>Non-Mutating Product vs Batch vs Movement Check:</strong> {reconciliation.mismatchedCount ?? 0} discrepancies across {reconciliation.totalProducts ?? products.length} SKUs.
              </div>
            )}
          </ErpPrintLetterhead>
        </div>
      )}

      {/* Manual Opening Stock Modal */}
      <ErpModal open={openModal} onClose={() => setOpenModal(false)} title="Admin Manual Opening Stock Entry" subtitle="Never fabricated automatically — requires explicit batch #, qty & Admin approval.">
        <div className="space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="text-xs font-bold text-slate-700">Product *</label>
              <select
                value={osForm.productId}
                onChange={(e) => {
                  const selP = products.find((p) => p._id === e.target.value);
                  setOsForm({ ...osForm, productId: e.target.value, unit: selP?.packageType || selP?.baseStockUnit || 'Bag' });
                }}
                className="erp-input mt-1"
              >
                {products.map((p) => <option key={p._id} value={p._id}>{p.code} — {p.name} ({p.packageType || 'Bag'} · {p.packSize || 1} {p.unit || p.baseStockUnit})</option>)}
              </select>
            </div>
            <div>
              <label className="text-xs font-bold text-slate-700">Batch Number *</label>
              <input value={osForm.batchNumber} onChange={(e) => setOsForm({ ...osForm, batchNumber: e.target.value })} className="erp-input mt-1 font-mono" />
            </div>
            <div>
              <label className="text-xs font-bold text-slate-700">Quantity &amp; Unit (Default: Package) *</label>
              <div className="grid grid-cols-2 gap-2 mt-1">
                <input type="number" min="0.01" step="0.01" value={osForm.quantity} onChange={(e) => setOsForm({ ...osForm, quantity: e.target.value })} className="erp-input" />
                {(() => {
                  const selP = products.find((p) => p._id === osForm.productId);
                  const pkgU = selP?.packageType || 'Bag';
                  const opts = selP?.allowLooseSale
                    ? Array.from(new Set([pkgU, selP.baseStockUnit, 'kg', 'g', 'L', 'ml'].filter(Boolean)))
                    : [pkgU];
                  return (
                    <select value={osForm.unit || pkgU} onChange={(e) => setOsForm({ ...osForm, unit: e.target.value })} className="erp-input">
                      {opts.map((u) => <option key={u} value={u}>{u}</option>)}
                    </select>
                  );
                })()}
              </div>
            </div>
            <div>
              <label className="text-xs font-bold text-slate-700">Ownership</label>
              <select value={osForm.ownershipType} onChange={(e) => setOsForm({ ...osForm, ownershipType: e.target.value })} className="erp-input mt-1">
                <option value="owned">Owned</option>
                <option value="consignment">Consignment</option>
              </select>
            </div>
            <div>
              <label className="text-xs font-bold text-slate-700">Expiry Date</label>
              <input type="date" value={osForm.expiryDate} onChange={(e) => setOsForm({ ...osForm, expiryDate: e.target.value })} className="erp-input mt-1" />
            </div>
            {isFinancial && (
              <div>
                <label className="text-xs font-bold text-blue-900">Purchase Rate per Package / Selected Unit (₹)</label>
                <input type="number" min="0" step="0.01" value={osForm.purchaseRate} onChange={(e) => setOsForm({ ...osForm, purchaseRate: e.target.value })} className="erp-input mt-1" />
              </div>
            )}
          </div>
          <div>
            <label className="text-xs font-bold text-slate-700">Notes</label>
            <input value={osForm.notes} onChange={(e) => setOsForm({ ...osForm, notes: e.target.value })} className="erp-input mt-1" />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setOpenModal(false)} className="erp-btn-secondary">Cancel</button>
            <button type="button" disabled={!osForm.productId || !osForm.batchNumber || Number(osForm.quantity) <= 0} onClick={() => setOpenConfirm(true)} className="erp-btn-primary">
              Review Opening Stock
            </button>
          </div>
        </div>
      </ErpModal>

      <ErpConfirmDialog
        open={openConfirm}
        title="Confirm Opening Stock Addition"
        description={`Add opening stock batch ${osForm.batchNumber} (${osForm.quantity} units, ${osForm.ownershipType})? This logs an immutable OpeningStock movement and AuditLog.`}
        confirmLabel="Post Opening Stock"
        loading={saving}
        onConfirm={executeOpeningStock}
        onCancel={() => setOpenConfirm(false)}
      />

      {/* Audited Adjustment Modal */}
      <ErpModal open={adjModal} onClose={() => setAdjModal(false)} title="Audited Stock Adjustment" size="md">
        <div className="space-y-3">
          <div>
            <label className="text-xs font-bold text-slate-700">Product *</label>
            <select value={adjForm.productId} onChange={(e) => setAdjForm({ ...adjForm, productId: e.target.value })} className="erp-input mt-1">
              {products.map((p) => <option key={p._id} value={p._id}>{p.code} — {p.name} (Stock: {p.stockQuantity ?? 0})</option>)}
            </select>
          </div>
          <div>
            <label className="text-xs font-bold text-slate-700">Target Batch (Optional)</label>
            <select value={adjForm.batchId} onChange={(e) => setAdjForm({ ...adjForm, batchId: e.target.value })} className="erp-input mt-1">
              <option value="">-- Automatic / Product Level --</option>
              {batches.filter((b) => String(b.productId?._id || b.productId) === adjForm.productId).map((b) => (
                <option key={b._id} value={b._id}>{b.batchNumber} (Avail: {b.availableQuantity})</option>
              ))}
            </select>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-xs font-bold text-slate-700">Delta Quantity (+ / -) *</label>
              <input type="number" step="0.01" value={adjForm.deltaQuantity} onChange={(e) => setAdjForm({ ...adjForm, deltaQuantity: e.target.value })} placeholder="-5 or +2" className="erp-input mt-1" />
            </div>
            <div>
              <label className="text-xs font-bold text-slate-700">Reason *</label>
              <select value={adjForm.reason} onChange={(e) => setAdjForm({ ...adjForm, reason: e.target.value })} className="erp-input mt-1">
                <option value="manual_adjustment">Manual Adjustment</option>
                <option value="expiry_writeoff">Expiry Write-off</option>
                <option value="damage_writeoff">Damage Write-off</option>
                <option value="audit_correction">Audit Correction</option>
              </select>
            </div>
          </div>
          <div>
            <label className="text-xs font-bold text-slate-700">Mandatory Audit Explanation *</label>
            <input required value={adjForm.notes} onChange={(e) => setAdjForm({ ...adjForm, notes: e.target.value })} className="erp-input mt-1" />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setAdjModal(false)} className="erp-btn-secondary">Cancel</button>
            <button type="button" disabled={!adjForm.productId || !adjForm.deltaQuantity || !adjForm.notes.trim()} onClick={() => setAdjConfirm(true)} className="erp-btn-primary">
              Review Adjustment
            </button>
          </div>
        </div>
      </ErpModal>

      <ErpConfirmDialog
        open={adjConfirm}
        title="Confirm Stock Adjustment"
        description={`Apply stock delta of ${adjForm.deltaQuantity} (${adjForm.reason})? Non-negative bounds are strictly enforced by the server.`}
        confirmLabel="Post Adjustment"
        tone="danger"
        loading={saving}
        onConfirm={executeAdjustment}
        onCancel={() => setAdjConfirm(false)}
      />
    </div>
  );
};
