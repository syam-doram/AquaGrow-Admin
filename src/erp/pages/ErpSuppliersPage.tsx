import React, { useCallback, useEffect, useState } from 'react';
import { Banknote, Plus, RefreshCw, Search, Truck } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { shopErpApi } from '../services/shopErpApi';
import { hasErpPermission, isFinancialRole } from '../rbac/erpPermissions';
import { formatDateDMY, formatErpError, formatINRFromPair, generateIdempotencyKey } from '../utils/formatters';
import {
  ErpConfirmDialog,
  ErpEmptyState,
  ErpErrorBanner,
  ErpLoadingState,
  ErpModal,
  ErpPageHeader,
  ErpRestrictedPanel,
  ErpStatusBadge,
  ErpSuccessBanner,
} from '../components/ErpUi';

export const ErpSuppliersPage: React.FC = () => {
  const { user } = useAuth();
  const isFinancial = isFinancialRole(user?.role, user?.backendRole);
  const canCreate = hasErpPermission(user?.role, 'purchases:create', user?.backendRole);
  const canPay = isFinancial && hasErpPermission(user?.role, 'purchases:rates:view', user?.backendRole);

  const [q, setQ] = useState('');
  const [typeFilter, setTypeFilter] = useState('');
  const [suppliers, setSuppliers] = useState<any[]>([]);
  const [companies, setCompanies] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const [selected, setSelected] = useState<any>(null);
  const [supProducts, setSupProducts] = useState<any[]>([]);
  const [ledger, setLedger] = useState<any>(null);
  const [ledgerFrom, setLedgerFrom] = useState('');
  const [ledgerTo, setLedgerTo] = useState('');
  const [detailLoading, setDetailLoading] = useState(false);

  const [createOpen, setCreateOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [sForm, setSForm] = useState({
    name: '',
    code: '',
    supplierType: 'wholesaler',
    phoneNumber: '',
    city: '',
    state: 'Telangana',
    gstin: '',
    paymentTermsDays: '30',
    creditLimit: '0',
    companyIds: [] as string[],
  });

  const [payOpen, setPayOpen] = useState(false);
  const [payConfirmOpen, setPayConfirmOpen] = useState(false);
  const [payKey, setPayKey] = useState('');
  const [payForm, setPayForm] = useState({
    amount: '',
    method: 'Bank',
    referenceNumber: '',
    notes: '',
    mode: 'auto_fifo' as 'auto_fifo' | 'single_po',
    purchaseOrderId: '',
  });

  const loadSuppliers = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [supRes, compRes] = await Promise.all([
        shopErpApi.listSuppliers({ q, supplierType: typeFilter || undefined, isActive: 'all' }),
        shopErpApi.listCompanies({ isActive: 'true' }),
      ]);
      setSuppliers(Array.isArray(supRes) ? supRes : supRes?.items || []);
      setCompanies(Array.isArray(compRes) ? compRes : compRes?.items || []);
    } catch (err) {
      setError(formatErpError(err));
    } finally {
      setLoading(false);
    }
  }, [q, typeFilter]);

  useEffect(() => {
    loadSuppliers();
  }, [loadSuppliers]);

  const inspectSupplier = useCallback(async (sup: any, fDate = ledgerFrom, tDate = ledgerTo) => {
    setSelected(sup);
    setDetailLoading(true);
    try {
      const [pRes, lRes] = await Promise.allSettled([
        shopErpApi.getSupplierProducts(sup._id),
        isFinancial ? shopErpApi.getSupplierLedger(sup._id, { from: fDate || undefined, to: tDate || undefined }) : Promise.resolve(null),
      ]);
      setSupProducts(pRes.status === 'fulfilled' ? pRes.value?.products || [] : []);
      setLedger(lRes.status === 'fulfilled' ? lRes.value : null);
    } finally {
      setDetailLoading(false);
    }
  }, [isFinancial, ledgerFrom, ledgerTo]);

  const handleCreateSupplier = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving) return;
    setSaving(true);
    setError(null);
    try {
      const created = await shopErpApi.createSupplier({
        ...sForm,
        paymentTermsDays: Number(sForm.paymentTermsDays || 0),
        creditLimit: Number(sForm.creditLimit || 0),
      });
      setCreateOpen(false);
      setSuccess(`Supplier "${created.name}" created.`);
      setSForm({ name: '', code: '', supplierType: 'wholesaler', phoneNumber: '', city: '', state: 'Telangana', gstin: '', paymentTermsDays: '30', creditLimit: '0', companyIds: [] });
      await loadSuppliers();
    } catch (err) {
      setError(formatErpError(err));
    } finally {
      setSaving(false);
    }
  };

  const executeSupplierPayment = async () => {
    if (!selected || saving) return;
    setSaving(true);
    setError(null);
    try {
      await shopErpApi.recordSupplierPayment(
        selected._id,
        {
          amount: Number(payForm.amount),
          method: payForm.method,
          referenceNumber: payForm.referenceNumber || undefined,
          notes: payForm.notes || undefined,
          autoAllocateFifo: payForm.mode === 'auto_fifo',
          purchaseOrderId: payForm.mode === 'single_po' ? payForm.purchaseOrderId : undefined,
        },
        payKey
      );
      setPayConfirmOpen(false);
      setPayOpen(false);
      setSuccess(`Supplier payment of ₹${payForm.amount} recorded successfully.`);
      setPayForm({ amount: '', method: 'Bank', referenceNumber: '', notes: '', mode: 'auto_fifo', purchaseOrderId: '' });
      await loadSuppliers();
      await inspectSupplier(selected);
    } catch (err) {
      setError(formatErpError(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-5">
      <ErpPageHeader
        title="Suppliers, Payment Terms & Chronological Ledger"
        subtitle="Manage wholesale suppliers, mapped products, date-wise ledgers & FIFO/multi-PO settlements"
        breadcrumbs={[{ label: 'Shop ERP' }, { label: 'Suppliers' }]}
        actions={
          canCreate && (
            <button type="button" onClick={() => setCreateOpen(true)} className="erp-btn-primary text-xs">
              <Plus size={15} /> Add Supplier
            </button>
          )
        }
      />

      {error && <ErpErrorBanner message={error} onRetry={loadSuppliers} onDismiss={() => setError(null)} />}
      {success && <ErpSuccessBanner message={success} onDismiss={() => setSuccess(null)} />}

      <div className="erp-card p-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2 flex-wrap">
          <div className="relative">
            <Search size={14} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" />
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search supplier, city, phone..." className="erp-input pl-8 text-xs w-60" />
          </div>
          <select value={typeFilter} onChange={(e) => setTypeFilter(e.target.value)} aria-label="Filter supplier type" className="erp-input text-xs w-44">
            <option value="">All Supplier Types</option>
            <option value="manufacturer">Manufacturer</option>
            <option value="distributor">Distributor</option>
            <option value="wholesaler">Wholesaler</option>
            <option value="consignment_partner">Consignment Partner</option>
          </select>
        </div>
        <button type="button" onClick={loadSuppliers} className="erp-btn-secondary text-xs">
          <RefreshCw size={13} /> Refresh
        </button>
      </div>

      {loading ? (
        <ErpLoadingState />
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          {/* Suppliers Table */}
          <div className="erp-card overflow-hidden lg:col-span-5">
            {suppliers.length === 0 ? (
              <ErpEmptyState title="No suppliers found" description="Add distributors or manufacturers to track inward procurement and payables." />
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left erp-table">
                  <thead>
                    <tr>
                      <th>Supplier</th>
                      <th>Type</th>
                      {isFinancial && <th>Payable / Terms</th>}
                      <th>Action</th>
                    </tr>
                  </thead>
                  <tbody>
                    {suppliers.map((s) => (
                      <tr key={s._id} className={selected?._id === s._id ? 'bg-blue-50/70' : ''}>
                        <td>
                          <p className="font-bold text-slate-900">{s.name}</p>
                          <p className="text-[11px] text-slate-500">{s.phoneNumber || '—'} · {s.city || '—'}</p>
                        </td>
                        <td><ErpStatusBadge status={s.supplierType || 'wholesaler'} /></td>
                        {isFinancial && (
                          <td className="text-xs">
                            <p className="font-bold text-rose-700">{formatINRFromPair(s.outstandingPayablePaise)}</p>
                            <p className="text-[11px] text-slate-500">{s.paymentTermsDays ?? 0}d terms</p>
                          </td>
                        )}
                        <td>
                          <button type="button" onClick={() => inspectSupplier(s)} className="text-xs font-bold text-blue-700 hover:underline cursor-pointer">
                            View
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* Detail & Financial Ledger */}
          <div className="erp-card p-5 lg:col-span-7 space-y-4">
            {!selected ? (
              <div className="text-center py-14 text-xs text-slate-500">
                <Truck size={30} className="mx-auto mb-2 text-slate-300" />
                Select a supplier to inspect mapped SKUs{isFinancial ? ', date-wise financial ledger, and record PO/FIFO payments' : ' and product catalog mappings'}.
              </div>
            ) : detailLoading ? (
              <ErpLoadingState message="Loading supplier details & ledger..." />
            ) : (
              <>
                <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-200 pb-3">
                  <div>
                    <h3 className="text-base font-bold text-slate-900">{selected.name}</h3>
                    <p className="text-xs text-slate-500">{selected.code || 'SUP'} · {selected.phoneNumber || 'No phone'} · {selected.city || ''}</p>
                  </div>
                  {canPay && (
                    <button
                      type="button"
                      onClick={() => {
                        setPayKey(generateIdempotencyKey('spay'));
                        setPayOpen(true);
                      }}
                      className="erp-btn-primary text-xs"
                    >
                      <Banknote size={14} /> Record Payment
                    </button>
                  )}
                </div>

                {/* Mapped Products */}
                <div>
                  <h4 className="text-xs font-bold uppercase text-slate-500 mb-1.5">Mapped Products ({supProducts.length})</h4>
                  {supProducts.length === 0 ? (
                    <p className="text-xs text-slate-500">No products directly mapped yet.</p>
                  ) : (
                    <div className="flex flex-wrap gap-1.5">
                      {supProducts.map((p: any) => (
                        <span key={p._id} className="px-2 py-1 rounded bg-slate-100 text-xs font-medium text-slate-800 border border-slate-200">
                          {p.name} ({p.code})
                        </span>
                      ))}
                    </div>
                  )}
                </div>

                {/* Confidential Financial Ledger */}
                {isFinancial ? (
                  <div className="space-y-3 border-t border-slate-200 pt-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h4 className="text-xs font-bold uppercase text-slate-600">Chronological Financial Ledger</h4>
                      <div className="flex items-center gap-1.5 text-xs">
                        <input type="date" value={ledgerFrom} onChange={(e) => setLedgerFrom(e.target.value)} className="erp-input w-auto text-xs py-1" />
                        <span>to</span>
                        <input type="date" value={ledgerTo} onChange={(e) => setLedgerTo(e.target.value)} className="erp-input w-auto text-xs py-1" />
                        <button type="button" onClick={() => inspectSupplier(selected, ledgerFrom, ledgerTo)} className="erp-btn-secondary py-1 px-2 text-xs">
                          Apply
                        </button>
                      </div>
                    </div>

                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
                      <div className="p-2.5 rounded bg-slate-50 border border-slate-200">
                        <p className="text-[10px] font-bold text-slate-500">Total Purchased</p>
                        <p className="font-bold text-slate-900">{formatINRFromPair(ledger?.totalPurchasedPaise)}</p>
                      </div>
                      <div className="p-2.5 rounded bg-slate-50 border border-slate-200">
                        <p className="text-[10px] font-bold text-slate-500">Consignment Settled</p>
                        <p className="font-bold text-slate-900">{formatINRFromPair(ledger?.totalConsignmentSettledPaise)}</p>
                      </div>
                      <div className="p-2.5 rounded bg-emerald-50 border border-emerald-200">
                        <p className="text-[10px] font-bold text-emerald-700">Paid + Credit Notes</p>
                        <p className="font-bold text-emerald-950">{formatINRFromPair((ledger?.totalPaidPaise || 0) + (ledger?.totalReturnsCreditedPaise || 0))}</p>
                      </div>
                      <div className="p-2.5 rounded bg-rose-50 border border-rose-200">
                        <p className="text-[10px] font-bold text-rose-700">Outstanding Payable</p>
                        <p className="font-extrabold text-rose-900">{formatINRFromPair(ledger?.outstandingPaise)}</p>
                      </div>
                    </div>

                    <div className="overflow-x-auto max-h-72 border border-slate-200 rounded-lg">
                      <table className="w-full text-left erp-table">
                        <thead>
                          <tr>
                            <th>Date</th>
                            <th>Type</th>
                            <th>Reference</th>
                            <th className="text-right">Credit (+)</th>
                            <th className="text-right">Debit (-)</th>
                            <th className="text-right">Balance</th>
                          </tr>
                        </thead>
                        <tbody>
                          {(ledger?.entries || []).length === 0 ? (
                            <tr>
                              <td colSpan={6} className="text-center text-slate-500 py-4">No ledger movements in selected period.</td>
                            </tr>
                          ) : (
                            (ledger?.entries || []).map((row: any, idx: number) => (
                              <tr key={`${row.documentId}-${idx}`}>
                                <td>{formatDateDMY(row.date)}</td>
                                <td><ErpStatusBadge status={row.type} /></td>
                                <td className="font-mono text-xs">{row.reference}</td>
                                <td className="text-right text-slate-800">{row.creditPaise ? formatINRFromPair(row.creditPaise) : '—'}</td>
                                <td className="text-right text-emerald-700">{row.debitPaise ? formatINRFromPair(row.debitPaise) : '—'}</td>
                                <td className="text-right font-bold">{formatINRFromPair(row.balanceAfterPaise)}</td>
                              </tr>
                            ))
                          )}
                        </tbody>
                      </table>
                    </div>
                  </div>
                ) : (
                  <ErpRestrictedPanel description="Supplier GSTIN, credit limits, payment terms, financial ledgers, and payable settlements are accessible to Owner and Finance Admin only." />
                )}
              </>
            )}
          </div>
        </div>
      )}

      {/* Create Supplier Modal */}
      <ErpModal open={createOpen} onClose={() => setCreateOpen(false)} title="Register Wholesale Supplier">
        <form onSubmit={handleCreateSupplier} className="space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="text-xs font-bold text-slate-700">Supplier Name *</label>
              <input required value={sForm.name} onChange={(e) => setSForm({ ...sForm, name: e.target.value })} className="erp-input mt-1" />
            </div>
            <div>
              <label className="text-xs font-bold text-slate-700">Supplier Type</label>
              <select value={sForm.supplierType} onChange={(e) => setSForm({ ...sForm, supplierType: e.target.value })} className="erp-input mt-1">
                <option value="wholesaler">Wholesaler</option>
                <option value="distributor">Distributor</option>
                <option value="manufacturer">Manufacturer</option>
                <option value="consignment_partner">Consignment Partner</option>
              </select>
            </div>
            <div>
              <label className="text-xs font-bold text-slate-700">Phone</label>
              <input value={sForm.phoneNumber} onChange={(e) => setSForm({ ...sForm, phoneNumber: e.target.value })} className="erp-input mt-1" />
            </div>
            <div>
              <label className="text-xs font-bold text-slate-700">City</label>
              <input value={sForm.city} onChange={(e) => setSForm({ ...sForm, city: e.target.value })} className="erp-input mt-1" />
            </div>
            {isFinancial && (
              <>
                <div>
                  <label className="text-xs font-bold text-slate-700">GSTIN</label>
                  <input value={sForm.gstin} onChange={(e) => setSForm({ ...sForm, gstin: e.target.value })} className="erp-input mt-1 font-mono" />
                </div>
                <div>
                  <label className="text-xs font-bold text-slate-700">Payment Terms (Days)</label>
                  <input type="number" min="0" value={sForm.paymentTermsDays} onChange={(e) => setSForm({ ...sForm, paymentTermsDays: e.target.value })} className="erp-input mt-1" />
                </div>
              </>
            )}
          </div>
          <div>
            <label className="text-xs font-bold text-slate-700">Linked Companies / Brands</label>
            <div className="max-h-28 overflow-y-auto border border-slate-200 rounded p-2 mt-1 grid grid-cols-2 gap-1 text-xs">
              {companies.map((c) => {
                const checked = sForm.companyIds.includes(c._id);
                return (
                  <label key={c._id} className="flex items-center gap-1.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() =>
                        setSForm((p) => ({
                          ...p,
                          companyIds: checked ? p.companyIds.filter((x) => x !== c._id) : [...p.companyIds, c._id],
                        }))
                      }
                    />
                    <span className="truncate">{c.name}</span>
                  </label>
                );
              })}
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setCreateOpen(false)} className="erp-btn-secondary">Cancel</button>
            <button type="submit" disabled={saving} className="erp-btn-primary">Register Supplier</button>
          </div>
        </form>
      </ErpModal>

      {/* Supplier Payment Modal */}
      <ErpModal open={payOpen} onClose={() => setPayOpen(false)} title={`Record Supplier Payment — ${selected?.name || ''}`} size="md">
        <div className="space-y-3">
          <div className="p-3 rounded bg-blue-50 border border-blue-200 text-xs text-blue-900 flex justify-between">
            <span>Current Outstanding Payable:</span>
            <strong>{formatINRFromPair(ledger?.outstandingPaise ?? selected?.outstandingPayablePaise)}</strong>
          </div>
          <div>
            <label className="text-xs font-bold text-slate-700">Payment Amount (₹) *</label>
            <input type="number" min="0.01" step="0.01" required value={payForm.amount} onChange={(e) => setPayForm({ ...payForm, amount: e.target.value })} className="erp-input mt-1" />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-xs font-bold text-slate-700">Method</label>
              <select value={payForm.method} onChange={(e) => setPayForm({ ...payForm, method: e.target.value })} className="erp-input mt-1">
                <option value="Bank">Bank / NEFT / RTGS</option>
                <option value="UPI">UPI</option>
                <option value="Cash">Cash</option>
                <option value="Cheque">Cheque</option>
              </select>
            </div>
            <div>
              <label className="text-xs font-bold text-slate-700">Allocation Strategy</label>
              <select value={payForm.mode} onChange={(e) => setPayForm({ ...payForm, mode: e.target.value as any })} className="erp-input mt-1">
                <option value="auto_fifo">Auto-Allocate FIFO Across Open POs</option>
                <option value="single_po">Specific Purchase Order</option>
              </select>
            </div>
          </div>
          {payForm.mode === 'single_po' && (
            <div>
              <label className="text-xs font-bold text-slate-700">Target Purchase Order</label>
              <select value={payForm.purchaseOrderId} onChange={(e) => setPayForm({ ...payForm, purchaseOrderId: e.target.value })} className="erp-input mt-1">
                <option value="">-- Select PO --</option>
                {(ledger?.purchases || []).map((po: any) => (
                  <option key={po._id} value={po._id}>
                    {po.poNumber} (Bal: {formatINRFromPair((po.totalExpectedAmountPaise || 0) - (po.paidAmountPaise || 0))})
                  </option>
                ))}
              </select>
            </div>
          )}
          <div>
            <label className="text-xs font-bold text-slate-700">Reference / UTR Number</label>
            <input value={payForm.referenceNumber} onChange={(e) => setPayForm({ ...payForm, referenceNumber: e.target.value })} className="erp-input mt-1" />
          </div>
          <div>
            <label className="text-xs font-bold text-slate-700">Notes</label>
            <input value={payForm.notes} onChange={(e) => setPayForm({ ...payForm, notes: e.target.value })} className="erp-input mt-1" />
          </div>
          <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
            <button type="button" onClick={() => setPayOpen(false)} className="erp-btn-secondary">Cancel</button>
            <button
              type="button"
              disabled={!payForm.amount || Number(payForm.amount) <= 0 || (payForm.mode === 'single_po' && !payForm.purchaseOrderId)}
              onClick={() => setPayConfirmOpen(true)}
              className="erp-btn-primary"
            >
              Review & Post Payment
            </button>
          </div>
        </div>
      </ErpModal>

      <ErpConfirmDialog
        open={payConfirmOpen}
        title="Confirm Supplier Payment"
        description={`Post supplier payment of ₹${payForm.amount} via ${payForm.method} (${payForm.mode === 'auto_fifo' ? 'FIFO multi-PO allocation' : 'Selected PO'}) for ${selected?.name}? This creates an immutable SPAY record and updates payable balances.`}
        confirmLabel="Post Supplier Payment"
        loading={saving}
        onConfirm={executeSupplierPayment}
        onCancel={() => setPayConfirmOpen(false)}
      />
    </div>
  );
};
