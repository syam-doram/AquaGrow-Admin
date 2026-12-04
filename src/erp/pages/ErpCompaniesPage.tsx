import React, { useCallback, useEffect, useState } from 'react';
import { Building2, Link2, Plus, RefreshCw, Search, Tag } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { shopErpApi } from '../services/shopErpApi';
import { hasErpPermission, isFinancialRole, isSuperAdminRole } from '../rbac/erpPermissions';
import { formatDateDMY, formatErpError, formatINRFromPair, generateIdempotencyKey } from '../utils/formatters';
import {
  ErpEmptyState,
  ErpErrorBanner,
  ErpLoadingState,
  ErpModal,
  ErpPageHeader,
  ErpRestrictedPanel,
  ErpStatusBadge,
  ErpSuccessBanner,
} from '../components/ErpUi';

export const ErpCompaniesPage: React.FC = () => {
  const { user } = useAuth();
  const isFinancial = isFinancialRole(user?.role, user?.backendRole);
  const canManageRoles = isSuperAdminRole(user?.role, user?.backendRole);
  const canEditSuppliers = hasErpPermission(user?.role, 'purchases:create', user?.backendRole);

  const [tab, setTab] = useState<'companies' | 'deals'>('companies');
  const [q, setQ] = useState('');
  const [recordTypeFilter, setRecordTypeFilter] = useState('');
  const [companies, setCompanies] = useState<any[]>([]);
  const [deals, setDeals] = useState<any[]>([]);
  const [suppliers, setSuppliers] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const [selectedCompany, setSelectedCompany] = useState<any>(null);
  const [companyProducts, setCompanyProducts] = useState<any[]>([]);
  const [companyPurchases, setCompanyPurchases] = useState<any>(null);
  const [detailLoading, setDetailLoading] = useState(false);

  const [companyModalOpen, setCompanyModalOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [submitKey, setSubmitKey] = useState('');
  const [cForm, setCForm] = useState({
    recordType: 'manufacturer',
    code: '',
    name: '',
    legalName: '',
    gstin: '',
    paymentTermsDays: '30',
    phoneNumber: '',
    email: '',
    address: '',
    notes: '',
  });

  const [linkModalOpen, setLinkModalOpen] = useState(false);
  const [linkedSupplierIds, setLinkedSupplierIds] = useState<string[]>([]);

  const [dealModalOpen, setDealModalOpen] = useState(false);
  const [dForm, setDForm] = useState({
    title: '',
    code: '',
    dealType: 'promotional_scheme',
    companyId: '',
    supplierId: '',
    buyQty: '',
    freeQty: '',
    discountPercent: '',
    consignmentCommissionPercent: '',
    notes: '',
  });

  const loadAll = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [compRes, dealsRes, supRes] = await Promise.allSettled([
        shopErpApi.listCompanies({ q, recordType: recordTypeFilter || undefined, isActive: 'all' }),
        shopErpApi.listCompanyDeals({ status: 'all' }),
        hasErpPermission(user?.role, 'purchases:view', user?.backendRole)
          ? shopErpApi.listSuppliers({ isActive: 'true' })
          : Promise.resolve([]),
      ]);
      if (compRes.status === 'fulfilled') {
        setCompanies(Array.isArray(compRes.value) ? compRes.value : compRes.value?.items || []);
      } else {
        setError(formatErpError(compRes.reason));
      }
      if (dealsRes.status === 'fulfilled') setDeals(Array.isArray(dealsRes.value) ? dealsRes.value : []);
      if (supRes.status === 'fulfilled') {
        setSuppliers(Array.isArray(supRes.value) ? supRes.value : supRes.value?.items || []);
      }
    } catch (err) {
      setError(formatErpError(err));
    } finally {
      setLoading(false);
    }
  }, [q, recordTypeFilter, user?.role, user?.backendRole]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const inspectCompany = async (comp: any) => {
    setSelectedCompany(comp);
    setDetailLoading(true);
    try {
      const [prodRes, purchRes] = await Promise.allSettled([
        shopErpApi.getCompanyProducts(comp._id, { isActive: 'all' }),
        isFinancial ? shopErpApi.getCompanyPurchases(comp._id) : Promise.resolve(null),
      ]);
      setCompanyProducts(prodRes.status === 'fulfilled' ? prodRes.value?.products || [] : []);
      setCompanyPurchases(purchRes.status === 'fulfilled' ? purchRes.value : null);
    } finally {
      setDetailLoading(false);
    }
  };

  const handleSaveCompany = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving) return;
    setSaving(true);
    setError(null);
    try {
      await shopErpApi.createCompany(
        {
          ...cForm,
          paymentTermsDays: Number(cForm.paymentTermsDays || 0),
        },
        submitKey
      );
      setCompanyModalOpen(false);
      setSuccess(`Company/Brand "${cForm.name}" created.`);
      setCForm({ recordType: 'manufacturer', code: '', name: '', legalName: '', gstin: '', paymentTermsDays: '30', phoneNumber: '', email: '', address: '', notes: '' });
      await loadAll();
    } catch (err) {
      setError(formatErpError(err));
    } finally {
      setSaving(false);
    }
  };

  const handleLinkSuppliers = async () => {
    if (!selectedCompany || saving) return;
    setSaving(true);
    setError(null);
    try {
      const updated = await shopErpApi.linkCompanySuppliers(selectedCompany._id, linkedSupplierIds);
      setSelectedCompany(updated);
      setLinkModalOpen(false);
      setSuccess(`Updated supplier mappings for "${updated.name}".`);
      await loadAll();
    } catch (err) {
      setError(formatErpError(err));
    } finally {
      setSaving(false);
    }
  };

  const handleCreateDeal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving) return;
    setSaving(true);
    setError(null);
    try {
      const rules: Record<string, any> = {};
      if (dForm.buyQty) rules.buyQty = Number(dForm.buyQty);
      if (dForm.freeQty) rules.freeQty = Number(dForm.freeQty);
      if (isFinancial && dForm.discountPercent) rules.discountPercent = Number(dForm.discountPercent);
      if (isFinancial && dForm.consignmentCommissionPercent) {
        rules.consignmentCommissionPercent = Number(dForm.consignmentCommissionPercent);
      }
      await shopErpApi.createCompanyDeal({
        title: dForm.title,
        code: dForm.code || undefined,
        dealType: dForm.dealType,
        companyId: dForm.companyId || undefined,
        supplierId: dForm.supplierId || undefined,
        rules,
        notes: isFinancial ? dForm.notes : undefined,
      });
      setDealModalOpen(false);
      setSuccess(`Deal "${dForm.title}" created.`);
      setDForm({ title: '', code: '', dealType: 'promotional_scheme', companyId: '', supplierId: '', buyQty: '', freeQty: '', discountPercent: '', consignmentCommissionPercent: '', notes: '' });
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
        title="Companies, Brands & Promotional Deals"
        subtitle="Manage manufacturers, brands, distributors, supplier mappings, company deals & purchase history"
        breadcrumbs={[{ label: 'Shop ERP' }, { label: 'Companies & Brands' }]}
        actions={
          <div className="flex items-center gap-2">
            {canManageRoles && (
              <button
                type="button"
                onClick={() => {
                  setSubmitKey(generateIdempotencyKey('comp'));
                  setCompanyModalOpen(true);
                }}
                className="erp-btn-primary text-xs"
              >
                <Plus size={15} /> Add Company / Brand
              </button>
            )}
            {canEditSuppliers && (
              <button type="button" onClick={() => setDealModalOpen(true)} className="erp-btn-secondary text-xs">
                <Tag size={14} /> New Offer / Deal
              </button>
            )}
          </div>
        }
      />

      {error && <ErpErrorBanner message={error} onRetry={loadAll} onDismiss={() => setError(null)} />}
      {success && <ErpSuccessBanner message={success} onDismiss={() => setSuccess(null)} />}

      {/* Tabs + Filter */}
      <div className="erp-card p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setTab('companies')}
            className={`px-3 py-1.5 rounded-md text-xs font-bold cursor-pointer ${tab === 'companies' ? 'bg-blue-700 text-white' : 'bg-slate-100 text-slate-700 hover:bg-slate-200'}`}
          >
            Companies & Brands ({companies.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('deals')}
            className={`px-3 py-1.5 rounded-md text-xs font-bold cursor-pointer ${tab === 'deals' ? 'bg-blue-700 text-white' : 'bg-slate-100 text-slate-700 hover:bg-slate-200'}`}
          >
            Offers, Schemes & Consignment Terms ({deals.length})
          </button>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          {tab === 'companies' && (
            <>
              <div className="relative">
                <Search size={14} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  value={q}
                  onChange={(e) => setQ(e.target.value)}
                  placeholder="Search company, brand, code..."
                  className="erp-input pl-8 text-xs w-56"
                />
              </div>
              <select
                value={recordTypeFilter}
                onChange={(e) => setRecordTypeFilter(e.target.value)}
                aria-label="Filter by record type"
                className="erp-input text-xs w-40"
              >
                <option value="">All Types</option>
                <option value="shop_entity">Shop Entity</option>
                <option value="manufacturer">Manufacturer</option>
                <option value="brand">Brand</option>
                <option value="distributor">Distributor</option>
              </select>
            </>
          )}
          <button type="button" onClick={loadAll} className="erp-btn-secondary text-xs">
            <RefreshCw size={13} /> Refresh
          </button>
        </div>
      </div>

      {loading ? (
        <ErpLoadingState />
      ) : tab === 'companies' ? (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
          <div className="erp-card overflow-hidden lg:col-span-2">
            {companies.length === 0 ? (
              <ErpEmptyState title="No Company / Brand Masters Yet" description="Create manufacturer, brand, or shop entity records to organize SKUs and wholesale deals." />
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left erp-table">
                  <thead>
                    <tr>
                      <th>Name & Legal</th>
                      <th>Code</th>
                      <th>Type</th>
                      {isFinancial && <th>Terms / GSTIN</th>}
                      <th>Status</th>
                      <th>Action</th>
                    </tr>
                  </thead>
                  <tbody>
                    {companies.map((c) => (
                      <tr key={c._id} className={selectedCompany?._id === c._id ? 'bg-blue-50/70' : ''}>
                        <td>
                          <p className="font-bold text-slate-900">{c.name}</p>
                          {c.legalName && <p className="text-[11px] text-slate-500">{c.legalName}</p>}
                        </td>
                        <td className="font-mono text-xs">{c.code || '—'}</td>
                        <td><ErpStatusBadge status={c.recordType} /></td>
                        {isFinancial && (
                          <td className="text-xs">
                            <p>{c.paymentTermsDays ?? 0}d terms</p>
                            {c.gstin && <p className="font-mono text-[11px] text-slate-500">{c.gstin}</p>}
                          </td>
                        )}
                        <td><ErpStatusBadge status={c.isActive !== false} /></td>
                        <td>
                          <button type="button" onClick={() => inspectCompany(c)} className="text-xs font-bold text-blue-700 hover:underline cursor-pointer">
                            Inspect
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* Inspector Drawer Card */}
          <div className="erp-card p-5 space-y-4">
            {!selectedCompany ? (
              <div className="text-center py-10 text-slate-500 text-xs">
                <Building2 size={28} className="mx-auto mb-2 text-slate-300" />
                Select a company or brand to view mapped products, linked suppliers, and purchase history.
              </div>
            ) : detailLoading ? (
              <ErpLoadingState message="Loading company mappings..." />
            ) : (
              <>
                <div className="flex items-start justify-between gap-2 border-b border-slate-200 pb-3">
                  <div>
                    <h3 className="text-base font-bold text-slate-900">{selectedCompany.name}</h3>
                    <p className="text-xs text-slate-500">{selectedCompany.recordType} · {selectedCompany.code || 'No code'}</p>
                  </div>
                  {canEditSuppliers && (
                    <button
                      type="button"
                      onClick={() => {
                        setLinkedSupplierIds((selectedCompany.supplierIds || []).map(String));
                        setLinkModalOpen(true);
                      }}
                      className="erp-btn-secondary text-xs py-1 px-2"
                    >
                      <Link2 size={13} /> Map Suppliers
                    </button>
                  )}
                </div>

                <div>
                  <h4 className="text-xs font-bold uppercase text-slate-500 mb-2">Mapped Products ({companyProducts.length})</h4>
                  {companyProducts.length === 0 ? (
                    <p className="text-xs text-slate-500">No products mapped to this company/brand yet.</p>
                  ) : (
                    <div className="space-y-1.5 max-h-48 overflow-y-auto">
                      {companyProducts.map((p: any) => (
                        <div key={p._id} className="p-2 rounded border border-slate-200 text-xs flex justify-between gap-2">
                          <div>
                            <p className="font-semibold text-slate-900">{p.name}</p>
                            <p className="text-[11px] text-slate-500">{p.code} · {p.category}</p>
                          </div>
                          <div className="text-right">
                            <p className="font-semibold">{p.stockQuantity ?? 0} {p.baseStockUnit}</p>
                            <ErpStatusBadge status={Boolean(p.billingEligible)} label={p.billingEligible ? 'READY' : 'REVIEW'} />
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {isFinancial ? (
                  <div className="border-t border-slate-200 pt-3">
                    <h4 className="text-xs font-bold uppercase text-slate-500 mb-2">
                      Company-Wise Purchase History ({companyPurchases?.totalPOs ?? 0} POs)
                    </h4>
                    <div className="grid grid-cols-2 gap-2 text-xs mb-2">
                      <div className="p-2 rounded bg-blue-50 border border-blue-100">
                        <p className="text-[10px] text-blue-700 font-bold">Total Ordered</p>
                        <p className="font-bold text-blue-950">{formatINRFromPair(companyPurchases?.totalOrderedPaise)}</p>
                      </div>
                      <div className="p-2 rounded bg-emerald-50 border border-emerald-100">
                        <p className="text-[10px] text-emerald-700 font-bold">Total Received</p>
                        <p className="font-bold text-emerald-950">{formatINRFromPair(companyPurchases?.totalReceivedPaise)}</p>
                      </div>
                    </div>
                    <div className="space-y-1 max-h-36 overflow-y-auto">
                      {(companyPurchases?.purchases || []).map((po: any) => (
                        <div key={po._id} className="flex justify-between text-xs py-1 border-b border-slate-100">
                          <span className="font-mono">{po.poNumber} ({formatDateDMY(po.orderDate)})</span>
                          <span className="font-bold">{formatINRFromPair(po.totalExpectedAmountPaise, po.totalExpectedAmount)}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                ) : (
                  <ErpRestrictedPanel title="Purchase Financials Hidden" description="Company-wise PO amounts & supplier link terms are visible to Owner and Finance Admin only." />
                )}
              </>
            )}
          </div>
        </div>
      ) : (
        <div className="erp-card overflow-hidden">
          {deals.length === 0 ? (
            <ErpEmptyState title="No Company Deals Configured" description="Add promotional free schemes, volume rebates, or consignment terms." />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left erp-table">
                <thead>
                  <tr>
                    <th>Title / Code</th>
                    <th>Deal Type</th>
                    <th>Company / Supplier</th>
                    <th>Scheme Rules</th>
                    <th>Status</th>
                  </tr>
                </thead>
                <tbody>
                  {deals.map((d) => (
                    <tr key={d._id}>
                      <td>
                        <p className="font-bold text-slate-900">{d.title}</p>
                        {d.code && <p className="text-[11px] font-mono text-slate-500">{d.code}</p>}
                      </td>
                      <td><ErpStatusBadge status={d.dealType} /></td>
                      <td className="text-xs">
                        <p>{d.companyId?.name || 'All Companies'}</p>
                        {d.supplierId?.name && <p className="text-slate-500">Supplier: {d.supplierId.name}</p>}
                      </td>
                      <td className="text-xs">
                        {d.rules?.buyQty ? `Buy ${d.rules.buyQty} + ${d.rules.freeQty || 0} Free` : 'Custom Terms'}
                        {isFinancial && d.rules?.discountPercent ? ` · Disc ${d.rules.discountPercent}%` : ''}
                        {isFinancial && d.rules?.consignmentCommissionPercent ? ` · Comm ${d.rules.consignmentCommissionPercent}%` : ''}
                      </td>
                      <td><ErpStatusBadge status={d.status || 'active'} /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* Create Company Modal */}
      <ErpModal open={companyModalOpen} onClose={() => setCompanyModalOpen(false)} title="Create Company / Brand Master">
        <form onSubmit={handleSaveCompany} className="space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="text-xs font-bold text-slate-700">Record Type *</label>
              <select value={cForm.recordType} onChange={(e) => setCForm({ ...cForm, recordType: e.target.value })} className="erp-input mt-1">
                <option value="manufacturer">Manufacturer</option>
                <option value="brand">Brand</option>
                <option value="distributor">Distributor</option>
                <option value="shop_entity">Shop Entity</option>
              </select>
            </div>
            <div>
              <label className="text-xs font-bold text-slate-700">Code</label>
              <input value={cForm.code} onChange={(e) => setCForm({ ...cForm, code: e.target.value })} placeholder="e.g., AVANTI" className="erp-input mt-1" />
            </div>
            <div>
              <label className="text-xs font-bold text-slate-700">Company / Brand Name *</label>
              <input required value={cForm.name} onChange={(e) => setCForm({ ...cForm, name: e.target.value })} className="erp-input mt-1" />
            </div>
            <div>
              <label className="text-xs font-bold text-slate-700">Legal Name</label>
              <input value={cForm.legalName} onChange={(e) => setCForm({ ...cForm, legalName: e.target.value })} className="erp-input mt-1" />
            </div>
            <div>
              <label className="text-xs font-bold text-slate-700">GSTIN</label>
              <input value={cForm.gstin} onChange={(e) => setCForm({ ...cForm, gstin: e.target.value })} className="erp-input mt-1 font-mono" />
            </div>
            <div>
              <label className="text-xs font-bold text-slate-700">Payment Terms (Days)</label>
              <input type="number" min="0" value={cForm.paymentTermsDays} onChange={(e) => setCForm({ ...cForm, paymentTermsDays: e.target.value })} className="erp-input mt-1" />
            </div>
            <div>
              <label className="text-xs font-bold text-slate-700">Phone</label>
              <input value={cForm.phoneNumber} onChange={(e) => setCForm({ ...cForm, phoneNumber: e.target.value })} className="erp-input mt-1" />
            </div>
            <div>
              <label className="text-xs font-bold text-slate-700">Email</label>
              <input type="email" value={cForm.email} onChange={(e) => setCForm({ ...cForm, email: e.target.value })} className="erp-input mt-1" />
            </div>
          </div>
          <div>
            <label className="text-xs font-bold text-slate-700">Notes</label>
            <textarea rows={2} value={cForm.notes} onChange={(e) => setCForm({ ...cForm, notes: e.target.value })} className="erp-input mt-1" />
          </div>
          <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
            <button type="button" onClick={() => setCompanyModalOpen(false)} className="erp-btn-secondary">Cancel</button>
            <button type="submit" disabled={saving} className="erp-btn-primary">{saving ? 'Saving...' : 'Create Company'}</button>
          </div>
        </form>
      </ErpModal>

      {/* Link Suppliers Modal */}
      <ErpModal open={linkModalOpen} onClose={() => setLinkModalOpen(false)} title={`Link Suppliers — ${selectedCompany?.name || ''}`} size="md">
        <div className="space-y-3">
          <p className="text-xs text-slate-600">Select distributors/wholesalers authorized to supply products for this company:</p>
          <div className="max-h-64 overflow-y-auto space-y-1.5 border border-slate-200 rounded-lg p-3">
            {suppliers.map((s) => {
              const checked = linkedSupplierIds.includes(String(s._id));
              return (
                <label key={s._id} className="flex items-center gap-2 text-xs p-1.5 rounded hover:bg-slate-50 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={() =>
                      setLinkedSupplierIds((prev) =>
                        checked ? prev.filter((x) => x !== String(s._id)) : [...prev, String(s._id)]
                      )
                    }
                  />
                  <span className="font-semibold text-slate-900">{s.name}</span>
                  <span className="text-slate-500">({s.supplierType || 'wholesaler'})</span>
                </label>
              );
            })}
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setLinkModalOpen(false)} className="erp-btn-secondary">Cancel</button>
            <button type="button" disabled={saving} onClick={handleLinkSuppliers} className="erp-btn-primary">Save Mappings</button>
          </div>
        </div>
      </ErpModal>

      {/* Create Deal Modal */}
      <ErpModal open={dealModalOpen} onClose={() => setDealModalOpen(false)} title="Create Company Offer / Deal">
        <form onSubmit={handleCreateDeal} className="space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="text-xs font-bold text-slate-700">Deal Title *</label>
              <input required value={dForm.title} onChange={(e) => setDForm({ ...dForm, title: e.target.value })} className="erp-input mt-1" />
            </div>
            <div>
              <label className="text-xs font-bold text-slate-700">Deal Type *</label>
              <select value={dForm.dealType} onChange={(e) => setDForm({ ...dForm, dealType: e.target.value })} className="erp-input mt-1">
                <option value="promotional_scheme">Promotional Scheme (Free Qty)</option>
                <option value="consignment">Consignment Terms</option>
                <option value="volume_rebate">Volume Rebate</option>
                <option value="price_support">Price Support</option>
              </select>
            </div>
            <div>
              <label className="text-xs font-bold text-slate-700">Company</label>
              <select value={dForm.companyId} onChange={(e) => setDForm({ ...dForm, companyId: e.target.value })} className="erp-input mt-1">
                <option value="">-- Optional --</option>
                {companies.map((c) => <option key={c._id} value={c._id}>{c.name}</option>)}
              </select>
            </div>
            <div>
              <label className="text-xs font-bold text-slate-700">Supplier</label>
              <select value={dForm.supplierId} onChange={(e) => setDForm({ ...dForm, supplierId: e.target.value })} className="erp-input mt-1">
                <option value="">-- Optional --</option>
                {suppliers.map((s) => <option key={s._id} value={s._id}>{s.name}</option>)}
              </select>
            </div>
            <div>
              <label className="text-xs font-bold text-slate-700">Buy Qty</label>
              <input type="number" min="0" value={dForm.buyQty} onChange={(e) => setDForm({ ...dForm, buyQty: e.target.value })} className="erp-input mt-1" />
            </div>
            <div>
              <label className="text-xs font-bold text-slate-700">Free Qty</label>
              <input type="number" min="0" value={dForm.freeQty} onChange={(e) => setDForm({ ...dForm, freeQty: e.target.value })} className="erp-input mt-1" />
            </div>
            {isFinancial && (
              <>
                <div>
                  <label className="text-xs font-bold text-slate-700">Trade Discount %</label>
                  <input type="number" min="0" max="100" step="0.1" value={dForm.discountPercent} onChange={(e) => setDForm({ ...dForm, discountPercent: e.target.value })} className="erp-input mt-1" />
                </div>
                <div>
                  <label className="text-xs font-bold text-slate-700">Consignment Commission %</label>
                  <input type="number" min="0" max="100" step="0.1" value={dForm.consignmentCommissionPercent} onChange={(e) => setDForm({ ...dForm, consignmentCommissionPercent: e.target.value })} className="erp-input mt-1" />
                </div>
              </>
            )}
          </div>
          <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
            <button type="button" onClick={() => setDealModalOpen(false)} className="erp-btn-secondary">Cancel</button>
            <button type="submit" disabled={saving} className="erp-btn-primary">Save Deal</button>
          </div>
        </form>
      </ErpModal>
    </div>
  );
};
