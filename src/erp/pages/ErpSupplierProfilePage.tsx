import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRightLeft,
  Banknote,
  Building2,
  CheckCircle2,
  ExternalLink,
  FileText,
  Landmark,
  Package,
  Pencil,
  Plus,
  Printer,
  RefreshCw,
  RotateCcw,
  Search,
  ShoppingBag,
  TrendingDown,
  TrendingUp,
} from 'lucide-react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { clearErpApiCache, shopErpApi } from '../services/shopErpApi';
import { hasErpPermission, isFinancialRole } from '../rbac/erpPermissions';
import {
  formatDateDMY,
  formatErpError,
  formatINRFromPair,
  generateIdempotencyKey,
} from '../utils/formatters';
import {
  formatPoDueStatusText,
  SUPPLIER_PAYMENT_UPDATED_EVENT,
} from '../utils/supplierPaymentHelpers';
import { SupplierEditModal } from '../components/SupplierEditModal';
import { SupplierPaymentModal } from '../components/SupplierPaymentModal';
import { SupplierPaymentDetailModal } from '../components/SupplierPaymentDetailModal';
import { SupplierAdvanceAllocateModal } from '../components/SupplierAdvanceAllocateModal';
import {
  ErpEmptyState,
  ErpErrorBanner,
  ErpKpiCard,
  ErpLoadingState,
  ErpModal,
  ErpPageHeader,
  ErpPaginationBar,
  ErpRestrictedPanel,
  ErpStatusBadge,
  ErpSuccessBanner,
} from '../components/ErpUi';

type SupplierTabKey =
  | 'overview'
  | 'purchases'
  | 'products'
  | 'payments'
  | 'ledger'
  | 'returns'
  | 'documents';

function maskAccountNumber(acc?: string): string {
  const s = String(acc || '').trim();
  if (!s) return '—';
  if (s.length <= 4) return s;
  return `•••• ${s.slice(-4)}`;
}

function ledgerTypeLabel(type: string): string {
  const labels: Record<string, string> = {
    GoodsReceiptPayable: 'Booked GRN',
    GoodsReceiptReversal: 'GRN Reversal',
    SupplierReimbursableExpense: 'Supplier Expense',
    SupplierExpenseReversal: 'Expense Reversal',
    ConsignmentSettlement: 'Consignment Settle',
    SupplierPayment: 'Payment',
    SupplierAdvance: 'Advance Parked',
    AdvanceAllocation: 'Advance Applied',
    SupplierPaymentReversed: 'Payment (Reversed)',
    SupplierPaymentReversal: 'Payment Reversal',
    SupplierReturnCreditNote: 'Credit Note',
  };
  return labels[type] || type;
}

export const ErpSupplierProfilePage: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { user } = useAuth();

  const isFinancial = isFinancialRole(user?.role, user?.backendRole);
  const canCreate = hasErpPermission(user?.role, 'purchases:create', user?.backendRole, user?.permissions);
  const canPay =
    (isFinancial &&
      (hasErpPermission(user?.role, 'purchases:rates:view', user?.backendRole, user?.permissions) ||
        hasErpPermission(user?.role, 'purchases:payments:verify', user?.backendRole, user?.permissions))) ||
    hasErpPermission(user?.role, 'purchases:payments:submit', user?.backendRole, user?.permissions);
  const canVerifyOrAllocate =
    isFinancial &&
    (hasErpPermission(user?.role, 'purchases:payments:verify', user?.backendRole, user?.permissions) ||
      hasErpPermission(user?.role, 'purchases:rates:view', user?.backendRole, user?.permissions));

  const [activeTab, setActiveTab] = useState<SupplierTabKey>('overview');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const [supplier, setSupplier] = useState<any>(null);
  const [companies, setCompanies] = useState<any[]>([]);
  const [purchaseOrders, setPurchaseOrders] = useState<any[]>([]);
  const [orphanGrns, setOrphanGrns] = useState<any[]>([]);
  const [products, setProducts] = useState<any[]>([]);
  const [payments, setPayments] = useState<any[]>([]);
  const [ledger, setLedger] = useState<any>(null);
  const [returnsList, setReturnsList] = useState<any[]>([]);
  const [documents, setDocuments] = useState<any[]>([]);

  // Filters
  const [poStatusFilter, setPoStatusFilter] = useState('');
  const [poFrom, setPoFrom] = useState('');
  const [poTo, setPoTo] = useState('');
  const [prodQ, setProdQ] = useState('');
  const [payStatusFilter, setPayStatusFilter] = useState('ALL');
  const [advOnlyFilter, setAdvOnlyFilter] = useState(false);
  const [ledgerFrom, setLedgerFrom] = useState('');
  const [ledgerTo, setLedgerTo] = useState('');
  const [ledgerPage, setLedgerPage] = useState(1);
  const ledgerLimit = 50;
  const [docTypeFilter, setDocTypeFilter] = useState('ALL');

  // Modals
  const [editOpen, setEditOpen] = useState(false);
  const [payOpen, setPayOpen] = useState(false);
  const [poPayContext, setPoPayContext] = useState<any | null>(null);
  const [detailPayId, setDetailPayId] = useState<string | null>(null);
  const [allocAdvPayment, setAllocAdvPayment] = useState<any | null>(null);
  const [printingPdf, setPrintingPdf] = useState(false);

  // Product date-wise rate history modal
  const [historyOpen, setHistoryOpen] = useState(false);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [historyData, setHistoryData] = useState<any>(null);

  // Supplier Return create / approve modals
  const [retCreateOpen, setRetCreateOpen] = useState(false);
  const [retKey, setRetKey] = useState('');
  const [retBatches, setRetBatches] = useState<any[]>([]);
  const [retBatchId, setRetBatchId] = useState('');
  const [retQty, setRetQty] = useState('1');
  const [retCategory, setRetCategory] = useState<'damaged' | 'expired' | 'short_supply' | 'quality_issue' | 'other'>('damaged');
  const [retMode, setRetMode] = useState<'credit_note' | 'replacement' | 'cash_refund'>('credit_note');
  const [retReason, setRetReason] = useState('');
  const [approveRetTarget, setApproveRetTarget] = useState<any | null>(null);
  const [approveCreditNoteNo, setApproveCreditNoteNo] = useState('');

  // Document upload modal
  const [docModalOpen, setDocModalOpen] = useState(false);
  const [docForm, setDocForm] = useState({ title: '', documentType: 'agreement', url: '', notes: '' });
  const [saving, setSaving] = useState(false);

  const loadAll = useCallback(async () => {
    if (!id) return;
    setLoading(true);
    setError(null);
    try {
      const [supRes, compRes, purRes, prodRes, payRes, ledRes, retRes, docRes] = await Promise.allSettled([
        shopErpApi.getSupplier(id),
        shopErpApi.listCompanies({ isActive: 'true' }),
        shopErpApi.getSupplierPurchases(id, {
          status: poStatusFilter || undefined,
          from: poFrom || undefined,
          to: poTo || undefined,
          enriched: true,
        }),
        shopErpApi.getSupplierProducts(id),
        canPay || isFinancial ? shopErpApi.listSupplierPayments({ supplierId: id, limit: 200 }) : Promise.resolve([]),
        isFinancial
          ? shopErpApi.getSupplierLedger(id, {
              from: ledgerFrom || undefined,
              to: ledgerTo || undefined,
              page: ledgerPage,
              limit: ledgerLimit,
            })
          : Promise.resolve(null),
        shopErpApi.listSupplierReturns({ supplierId: id }),
        shopErpApi.getSupplierDocuments(id),
      ]);

      if (supRes.status === 'fulfilled') setSupplier(supRes.value);
      else setError(formatErpError(supRes.reason));

      if (compRes.status === 'fulfilled') {
        setCompanies(Array.isArray(compRes.value) ? compRes.value : compRes.value?.items || []);
      }
      if (purRes.status === 'fulfilled' && purRes.value) {
        if (Array.isArray(purRes.value)) {
          setPurchaseOrders(purRes.value);
          setOrphanGrns([]);
        } else {
          setPurchaseOrders(Array.isArray(purRes.value.purchaseOrders) ? purRes.value.purchaseOrders : []);
          setOrphanGrns(Array.isArray(purRes.value.orphanGrns) ? purRes.value.orphanGrns : []);
        }
      }
      if (prodRes.status === 'fulfilled') {
        setProducts(Array.isArray(prodRes.value?.products) ? prodRes.value.products : []);
      }
      if (payRes.status === 'fulfilled') {
        setPayments(Array.isArray(payRes.value) ? payRes.value : []);
      }
      if (ledRes.status === 'fulfilled') {
        setLedger(ledRes.value);
      }
      if (retRes.status === 'fulfilled') {
        setReturnsList(Array.isArray(retRes.value) ? retRes.value : []);
      }
      if (docRes.status === 'fulfilled') {
        setDocuments(Array.isArray(docRes.value?.documents) ? docRes.value.documents : []);
      }
    } catch (err) {
      setError(formatErpError(err));
    } finally {
      setLoading(false);
    }
  }, [id, isFinancial, canPay, poStatusFilter, poFrom, poTo, ledgerFrom, ledgerTo, ledgerPage]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  useEffect(() => {
    const onPaymentUpdated = () => {
      clearErpApiCache();
      void loadAll();
    };
    window.addEventListener(SUPPLIER_PAYMENT_UPDATED_EVENT, onPaymentUpdated);
    return () => window.removeEventListener(SUPPLIER_PAYMENT_UPDATED_EVENT, onPaymentUpdated);
  }, [loadAll]);

  const handlePrintStatement = async () => {
    if (!id || printingPdf) return;
    setPrintingPdf(true);
    setError(null);
    try {
      const blob = await shopErpApi.getSupplierStatementPdfBlob(id, {
        from: ledgerFrom || undefined,
        to: ledgerTo || undefined,
      });
      const blobUrl = URL.createObjectURL(blob);
      const win = window.open(blobUrl, '_blank', 'noopener,noreferrer');
      if (!win) {
        const a = document.createElement('a');
        a.href = blobUrl;
        a.download = `supplier-statement-${supplier?.code || id}.pdf`;
        a.click();
      }
      setTimeout(() => URL.revokeObjectURL(blobUrl), 60_000);
    } catch (err) {
      setError(formatErpError(err));
    } finally {
      setPrintingPdf(false);
    }
  };

  const openProductHistory = async (prod: any) => {
    if (!id) return;
    setHistoryOpen(true);
    setHistoryLoading(true);
    setHistoryData(null);
    try {
      const data = await shopErpApi.getSupplierProductHistory(id, prod._id);
      setHistoryData({ ...data, sku: prod.sku });
    } catch (err) {
      setError(formatErpError(err));
      setHistoryOpen(false);
    } finally {
      setHistoryLoading(false);
    }
  };

  const openCreateReturnModal = async () => {
    if (!id) return;
    setRetKey(generateIdempotencyKey('supret'));
    setRetCreateOpen(true);
    try {
      const batches = await shopErpApi.listInventoryBatches({ status: 'active' });
      const matching = (Array.isArray(batches) ? batches : []).filter(
        (b: any) => String(b.supplierId?._id || b.supplierId || '') === String(id) && Number(b.availableQuantity || 0) > 0
      );
      setRetBatches(matching);
      setRetBatchId(matching[0]?._id || '');
    } catch {
      setRetBatches([]);
    }
  };

  const handleCreateReturn = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!id || saving) return;
    const chosen = retBatches.find((b) => String(b._id) === String(retBatchId));
    if (!chosen || Number(retQty) <= 0) {
      setError('Select an active batch from this supplier and enter a positive return quantity.');
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const created = await shopErpApi.createSupplierReturn(
        {
          supplierId: id,
          reasonCategory: retCategory,
          settlementMode: retMode,
          reason: retReason.trim() || 'Supplier stock return',
          items: [
            {
              productId: String(chosen.productId?._id || chosen.productId),
              batchId: chosen._id,
              quantity: Number(retQty),
              condition: retCategory === 'expired' ? 'expired' : 'damaged',
            },
          ],
        },
        retKey
      );
      setRetCreateOpen(false);
      setRetReason('');
      setSuccess(`Supplier Return ${created?.returnNumber || ''} created cleanly.`);
      clearErpApiCache();
      await loadAll();
    } catch (err) {
      setError(formatErpError(err));
    } finally {
      setSaving(false);
    }
  };

  const handleApproveReturn = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!approveRetTarget || saving) return;
    setSaving(true);
    setError(null);
    try {
      const res = await shopErpApi.approveSupplierReturn(approveRetTarget._id, {
        creditNoteNumber: approveCreditNoteNo.trim() || undefined,
      });
      setApproveRetTarget(null);
      setApproveCreditNoteNo('');
      setSuccess(`Return ${res?.returnNumber || ''} approved cleanly & posted to supplier ledger.`);
      clearErpApiCache();
      await loadAll();
    } catch (err) {
      setError(formatErpError(err));
    } finally {
      setSaving(false);
    }
  };

  const handleAddDocument = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!id || saving) return;
    if (!docForm.title.trim()) {
      setError('Document title is required.');
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await shopErpApi.addSupplierDocument(id, {
        title: docForm.title.trim(),
        documentType: docForm.documentType,
        url: docForm.url.trim() || undefined,
        notes: docForm.notes.trim() || undefined,
      });
      setDocModalOpen(false);
      setDocForm({ title: '', documentType: 'agreement', url: '', notes: '' });
      setSuccess('Supplier document reference recorded.');
      clearErpApiCache();
      await loadAll();
    } catch (err) {
      setError(formatErpError(err));
    } finally {
      setSaving(false);
    }
  };

  if (loading && !supplier) return <ErpLoadingState message="Loading supplier profile & canonical ledger..." />;
  if (error && !supplier) return <ErpErrorBanner message={error} onRetry={loadAll} />;
  if (!supplier) return <ErpErrorBanner message="Supplier not found" onRetry={loadAll} />;

  const filteredProducts = products.filter((p) => {
    const q = prodQ.trim().toLowerCase();
    if (!q) return true;
    return [p.name, p.sku, p.category, p.companyName]
      .filter(Boolean)
      .some((v) => String(v).toLowerCase().includes(q));
  });

  const filteredPayments = payments.filter((sp) => {
    if (payStatusFilter !== 'ALL' && sp.verificationStatus !== payStatusFilter) return false;
    if (advOnlyFilter && Number(sp.unallocatedAmountPaise || 0) <= 0) return false;
    return true;
  });

  const filteredDocs = documents.filter((d) => docTypeFilter === 'ALL' || d.sourceType === docTypeFilter || d.documentType === docTypeFilter);

  const TABS: Array<{ key: SupplierTabKey; label: string; badge?: number }> = [
    { key: 'overview', label: '1. Overview' },
    { key: 'purchases', label: '2. Purchase Orders', badge: purchaseOrders.length + orphanGrns.length },
    { key: 'products', label: '3. Products & Purchase Rate History', badge: products.length },
    { key: 'payments', label: '4. Payments & Advances', badge: payments.length },
    { key: 'ledger', label: '5. Chronological Ledger' },
    { key: 'returns', label: '6. Returns & Credit Notes', badge: returnsList.length },
    { key: 'documents', label: '7. Documents', badge: documents.length },
  ];

  const companyNames = Array.isArray(supplier.companyNames) && supplier.companyNames.length > 0
    ? supplier.companyNames.join(', ')
    : '';
  const locationLine = [supplier.city, supplier.state].filter(Boolean).join(', ');
  const termsLabel = isFinancial
    ? Number(supplier.paymentTermsDays || 0) > 0
      ? `Net ${supplier.paymentTermsDays} Days`
      : 'Due on Receipt'
    : '';

  return (
    <div className="space-y-5">
      {/* Persistent Supplier Header */}
      <ErpPageHeader
        title={`${supplier.code || 'SUP'} — ${supplier.name}`}
        subtitle={[
          String(supplier.supplierType || 'wholesaler').toUpperCase(),
          supplier.phoneNumber || 'No Phone',
          locationLine || 'No Location',
          companyNames ? `Brands: ${companyNames}` : null,
          termsLabel || null,
        ]
          .filter(Boolean)
          .join(' · ')}
        badge={supplier.isActive === false ? 'INACTIVE' : isFinancial ? supplier.paymentStatus || 'ACTIVE' : 'ACTIVE'}
        breadcrumbs={[
          { label: 'KAKATIYA AQUA NEEDS' },
          { label: 'Supplier Management', to: '/erp/suppliers' },
          { label: supplier.name },
        ]}
        actions={
          <div className="flex items-center gap-2 flex-wrap">
            <button type="button" onClick={() => navigate('/erp/suppliers')} className="erp-btn-secondary text-xs">
              <ArrowLeft size={14} /> Directory
            </button>
            <button
              type="button"
              onClick={() => {
                clearErpApiCache();
                void loadAll();
              }}
              className="erp-btn-secondary text-xs"
            >
              <RefreshCw size={13} /> Refresh
            </button>
            {canCreate && (
              <>
                <button
                  type="button"
                  data-testid="edit-supplier-profile-btn"
                  onClick={() => setEditOpen(true)}
                  className="erp-btn-secondary text-xs border-blue-300 text-blue-900"
                >
                  <Pencil size={13} /> Edit Supplier
                </button>
                <button
                  type="button"
                  data-testid="create-po-from-supplier-btn"
                  onClick={() => navigate(`/erp/purchases?action=create&supplierId=${supplier._id}`)}
                  className="erp-btn-secondary text-xs text-emerald-900 border-emerald-300"
                >
                  <ShoppingBag size={13} /> Create Purchase Order
                </button>
              </>
            )}
            {canPay && (
              <button
                type="button"
                data-testid="record-supplier-payment-btn"
                onClick={() => {
                  setPoPayContext(null);
                  setPayOpen(true);
                }}
                className="erp-btn-primary text-xs"
              >
                <Banknote size={14} /> Record Supplier Payment
              </button>
            )}
            {isFinancial && (
              <button
                type="button"
                data-testid="print-supplier-statement-btn"
                disabled={printingPdf}
                onClick={handlePrintStatement}
                className="erp-btn-secondary text-xs"
              >
                <Printer size={14} /> {printingPdf ? 'Generating PDF...' : 'Print Statement PDF'}
              </button>
            )}
          </div>
        }
      />

      {error && <ErpErrorBanner message={error} onRetry={loadAll} onDismiss={() => setError(null)} />}
      {success && <ErpSuccessBanner message={success} onDismiss={() => setSuccess(null)} />}

      {/* Persistent Canonical Summary KPIs */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
        {isFinancial ? (
          <>
            <ErpKpiCard
              label="Total Booked Purchases"
              value={formatINRFromPair(supplier.totalBookedPurchasesPaise ?? ledger?.totalPurchasedPaise)}
              sublabel={`${supplier.totalPurchaseOrders ?? purchaseOrders.length} PO(s)${
                orphanGrns.length > 0 ? ` · ${orphanGrns.length} orphan GRN` : ''
              }`}
              icon={<ShoppingBag size={18} />}
              tone="royal"
            />
            <ErpKpiCard
              label="Total Verified Payments"
              value={formatINRFromPair(supplier.totalVerifiedPaymentsPaise ?? ledger?.totalConfirmedPaidOverallPaise)}
              sublabel={`Allocated: ${formatINRFromPair(
                supplier.totalConfirmedAllocatedPaidPaise ?? ledger?.totalPaidPaise
              )} · Credits: ${formatINRFromPair(supplier.totalReturnsCreditedPaise ?? ledger?.totalReturnsCreditedPaise)}`}
              icon={<CheckCircle2 size={18} />}
              tone="emerald"
            />
            <ErpKpiCard
              label="Outstanding Payable"
              value={formatINRFromPair(supplier.outstandingPayablePaise ?? ledger?.outstandingPaise)}
              sublabel={
                Number(supplier.overduePayablePaise || 0) > 0
                  ? `Overdue: ${formatINRFromPair(supplier.overduePayablePaise)}`
                  : 'Within payment schedule'
              }
              icon={<AlertTriangle size={18} />}
              tone={
                Number(supplier.overduePayablePaise || 0) > 0
                  ? 'rose'
                  : Number(supplier.outstandingPayablePaise || 0) > 0
                    ? 'amber'
                    : 'emerald'
              }
            />
            <ErpKpiCard
              label="Unallocated Advances"
              value={formatINRFromPair(supplier.unallocatedAdvancePaise ?? ledger?.unallocatedAdvancePaise)}
              sublabel={`Open PO Commitment: ${formatINRFromPair(
                supplier.openPoCommitmentPaise ?? ledger?.openPoCommitmentPaise
              )}`}
              icon={<Landmark size={18} />}
              tone="royal"
            />
          </>
        ) : (
          <>
            <ErpKpiCard
              label="Total Purchase Orders"
              value={supplier.totalPurchaseOrders ?? purchaseOrders.length}
              sublabel="Historical procurement orders"
              icon={<ShoppingBag size={18} />}
              tone="royal"
            />
            <ErpKpiCard
              label="Mapped Catalog SKUs"
              value={products.length}
              sublabel="Linked active products"
              icon={<Package size={18} />}
              tone="emerald"
            />
            <ErpKpiCard
              label="Last Purchase Date"
              value={supplier.lastPurchaseDate ? formatDateDMY(supplier.lastPurchaseDate) : '—'}
              sublabel="Latest PO date"
              tone="slate"
            />
            <ErpKpiCard
              label="Supplier Status"
              value={supplier.isActive === false ? 'INACTIVE' : 'ACTIVE'}
              sublabel={String(supplier.supplierType || 'wholesaler').toUpperCase()}
              tone={supplier.isActive === false ? 'rose' : 'emerald'}
            />
          </>
        )}
      </div>

      {/* 7-Tab Navigation Bar */}
      <div className="flex flex-wrap gap-1.5 border-b border-slate-200 pb-2">
        {TABS.map((t) => (
          <button
            key={t.key}
            type="button"
            data-testid={`supplier-tab-${t.key}`}
            onClick={() => setActiveTab(t.key)}
            className={activeTab === t.key ? 'erp-btn-primary py-1.5 px-3 text-xs' : 'erp-btn-secondary py-1.5 px-3 text-xs'}
          >
            {t.label}
            {t.badge !== undefined && (
              <span
                className={`ml-1 px-1.5 py-0.2 rounded-full text-[10px] ${
                  activeTab === t.key ? 'bg-blue-700 text-white' : 'bg-slate-200 text-slate-700'
                }`}
              >
                {t.badge}
              </span>
            )}
          </button>
        ))}
      </div>

      {/* TAB 1: OVERVIEW */}
      {activeTab === 'overview' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
          {/* Contact & Address */}
          <div className="erp-card p-5 space-y-3 text-xs">
            <h3 className="text-xs font-bold uppercase text-slate-600 flex items-center gap-1.5">
              <Building2 size={14} className="text-blue-700" /> Contact, Address &amp; Brands
            </h3>
            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <span className="text-slate-500 block">Supplier Code</span>
                <strong className="font-mono text-blue-900">{supplier.code || '—'}</strong>
              </div>
              <div>
                <span className="text-slate-500 block">Supplier Type</span>
                <ErpStatusBadge status={supplier.supplierType || 'wholesaler'} />
              </div>
              <div>
                <span className="text-slate-500 block">Mobile Number</span>
                <strong className="font-mono">{supplier.phoneNumber || '—'}</strong>
              </div>
              <div>
                <span className="text-slate-500 block">City / State</span>
                <strong>{locationLine || '—'}</strong>
              </div>
              <div className="col-span-2">
                <span className="text-slate-500 block">Full Address</span>
                <span className="text-slate-800">
                  {[supplier.address, supplier.city, supplier.state, supplier.pincode].filter(Boolean).join(', ') || '—'}
                </span>
              </div>
              <div className="col-span-2">
                <span className="text-slate-500 block">Associated Companies / Brands</span>
                <span className="text-slate-900 font-semibold">{companyNames || 'None mapped'}</span>
              </div>
            </div>
            <div className="pt-2 border-t border-slate-100 flex items-center justify-between text-[11px] text-slate-500">
              <span>{products.length} catalog SKUs mapped</span>
              <button
                type="button"
                onClick={() => setActiveTab('products')}
                className="text-blue-700 font-semibold hover:underline cursor-pointer"
              >
                View Products &amp; Rate History →
              </button>
            </div>
          </div>

          {/* Financial Terms, GSTIN & Confidential Bank */}
          {isFinancial ? (
            <div className="erp-card p-5 space-y-3 text-xs">
              <h3 className="text-xs font-bold uppercase text-slate-600 flex items-center gap-1.5">
                <Landmark size={14} className="text-emerald-700" /> Financial Terms &amp; Settlement Profile
              </h3>
              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <span className="text-slate-500 block">GSTIN</span>
                  <strong className="font-mono text-slate-900">{supplier.gstin || 'Not Recorded'}</strong>
                </div>
                <div>
                  <span className="text-slate-500 block">Payment Terms</span>
                  <strong>{termsLabel}</strong>
                </div>
                <div>
                  <span className="text-slate-500 block">Credit Limit</span>
                  <strong>{formatINRFromPair(supplier.creditLimitPaise)}</strong>
                </div>
                <div>
                  <span className="text-slate-500 block">Pending Verification</span>
                  <strong className="text-amber-700">
                    {formatINRFromPair(supplier.pendingVerificationPaymentsPaise)}
                  </strong>
                </div>
                <div className="col-span-2 pt-2 border-t border-slate-100">
                  <span className="text-slate-500 block mb-1">Bank Settlement Details</span>
                  {supplier.bankDetails?.bankName || supplier.bankDetails?.accountNumber ? (
                    <div className="p-2.5 rounded bg-slate-50 border border-slate-200 space-y-0.5 text-[11px]">
                      <p className="font-bold text-slate-800">
                        {supplier.bankDetails.accountName || supplier.name} · {supplier.bankDetails.bankName || 'Bank'}
                      </p>
                      <p className="font-mono text-slate-600">
                        A/C: {maskAccountNumber(supplier.bankDetails.accountNumber)}
                        {supplier.bankDetails.ifsc ? ` · IFSC: ${supplier.bankDetails.ifsc}` : ''}
                      </p>
                      {supplier.bankDetails.upiId && (
                        <p className="font-mono text-slate-600">UPI: {supplier.bankDetails.upiId}</p>
                      )}
                    </div>
                  ) : (
                    <span className="text-slate-400">No bank settlement account saved.</span>
                  )}
                </div>
              </div>
              {supplier.notes && (
                <div className="pt-1 text-[11px] text-slate-600">
                  <span className="font-semibold text-slate-700">Notes:</span> {supplier.notes}
                </div>
              )}
            </div>
          ) : (
            <ErpRestrictedPanel
              title="GSTIN, Payment Terms & Bank Details Restricted"
              description="Confidential supplier tax, bank account, and payment settlement figures require Owner or Finance Admin authorization."
            />
          )}

          {/* Recent Activity Snapshots */}
          <div className="erp-card p-5 space-y-4 text-xs">
            <div>
              <div className="flex items-center justify-between mb-2">
                <h3 className="text-xs font-bold uppercase text-slate-600">Recent Purchase Orders</h3>
                <button
                  type="button"
                  onClick={() => setActiveTab('purchases')}
                  className="text-blue-700 font-semibold hover:underline cursor-pointer"
                >
                  View All ({purchaseOrders.length}) →
                </button>
              </div>
              {purchaseOrders.length === 0 ? (
                <p className="text-slate-400 py-2">No purchase orders recorded yet.</p>
              ) : (
                <div className="space-y-1.5">
                  {purchaseOrders.slice(0, 4).map((po) => (
                    <div
                      key={po._id}
                      className="p-2 rounded border border-slate-200 bg-slate-50/70 flex items-center justify-between gap-2"
                    >
                      <div>
                        <Link
                          to={`/erp/purchases?poId=${po._id}`}
                          className="font-mono font-bold text-blue-800 hover:underline"
                        >
                          {po.poNumber}
                        </Link>
                        <p className="text-[11px] text-slate-500">{formatDateDMY(po.orderDate)}</p>
                      </div>
                      <div className="text-right">
                        {isFinancial && (
                          <p className="font-bold text-slate-900">
                            {formatINRFromPair(po.confirmedSupplierInvoiceAmountPaise)}
                          </p>
                        )}
                        <ErpStatusBadge status={po.status} />
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {isFinancial && (
              <div className="pt-2 border-t border-slate-200">
                <div className="flex items-center justify-between mb-2">
                  <h3 className="text-xs font-bold uppercase text-slate-600">Recent Payments &amp; Advances</h3>
                  <button
                    type="button"
                    onClick={() => setActiveTab('payments')}
                    className="text-blue-700 font-semibold hover:underline cursor-pointer"
                  >
                    View All ({payments.length}) →
                  </button>
                </div>
                {payments.length === 0 ? (
                  <p className="text-slate-400 py-2">No supplier payments recorded yet.</p>
                ) : (
                  <div className="space-y-1.5">
                    {payments.slice(0, 4).map((sp) => (
                      <button
                        key={sp._id}
                        type="button"
                        onClick={() => setDetailPayId(sp._id)}
                        className="w-full text-left p-2 rounded border border-slate-200 hover:bg-blue-50/50 transition flex items-center justify-between gap-2 cursor-pointer"
                      >
                        <div>
                          <p className="font-mono font-bold text-slate-800">{sp.paymentNumber}</p>
                          <p className="text-[11px] text-slate-500">
                            {formatDateDMY(sp.paidAt)} · {sp.method}
                          </p>
                        </div>
                        <div className="text-right">
                          <p className="font-bold text-emerald-700">{formatINRFromPair(sp.amountPaise)}</p>
                          <ErpStatusBadge status={sp.verificationStatus || 'VERIFIED'} />
                        </div>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 2: PURCHASE ORDERS & UNRESOLVED ORPHAN GRNS */}
      {activeTab === 'purchases' && (
        <div className="space-y-4">
          <div className="erp-card p-3 flex flex-wrap items-center justify-between gap-2.5 text-xs">
            <div className="flex flex-wrap items-center gap-2">
              <select
                value={poStatusFilter}
                onChange={(e) => setPoStatusFilter(e.target.value)}
                aria-label="Filter PO status"
                className="erp-input text-xs"
                style={{ width: '170px' }}
              >
                <option value="">All Procurement Statuses</option>
                <option value="DRAFT">Draft</option>
                <option value="APPROVED">Approved</option>
                <option value="DISPATCHED">Dispatched</option>
                <option value="PARTIALLY_RECEIVED">Partially Received</option>
                <option value="RECEIVED_COMPLETE">Received Complete</option>
                <option value="CLOSED">Closed</option>
                <option value="CANCELLED">Cancelled</option>
              </select>
              <input
                type="date"
                value={poFrom}
                onChange={(e) => setPoFrom(e.target.value)}
                aria-label="PO from date"
                className="erp-input text-xs"
                style={{ width: '145px' }}
              />
              <span className="text-slate-400">to</span>
              <input
                type="date"
                value={poTo}
                onChange={(e) => setPoTo(e.target.value)}
                aria-label="PO to date"
                className="erp-input text-xs"
                style={{ width: '145px' }}
              />
            </div>
            {(poStatusFilter || poFrom || poTo) && (
              <button
                type="button"
                onClick={() => {
                  setPoStatusFilter('');
                  setPoFrom('');
                  setPoTo('');
                }}
                className="erp-btn-secondary text-xs py-1"
              >
                Reset Dates
              </button>
            )}
          </div>

          <div className="erp-card overflow-hidden">
            {purchaseOrders.length === 0 ? (
              <ErpEmptyState
                title="No Purchase Orders Found"
                description="No purchase orders match the selected filters for this supplier."
              />
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left erp-table text-[11px] [&>thead>tr>th]:px-1.5 [&>thead>tr>th]:py-2 [&>tbody>tr>td]:px-1.5 [&>tbody>tr>td]:py-2">
                  <thead>
                    <tr>
                      <th className="whitespace-nowrap">PO # / Date</th>
                      <th>Status</th>
                      <th className="text-center whitespace-nowrap">Ord / Recd</th>
                      {isFinancial && (
                        <>
                          <th className="text-right whitespace-nowrap">Confirmed Inv</th>
                          <th className="text-right whitespace-nowrap">Expenses</th>
                          <th className="text-right whitespace-nowrap">Landed Cost</th>
                          <th className="text-right whitespace-nowrap">Paid</th>
                          <th className="text-right whitespace-nowrap">Remaining</th>
                          <th className="whitespace-nowrap">Due Date</th>
                          <th className="whitespace-nowrap">Pay Status</th>
                        </>
                      )}
                      <th className="text-right sticky right-0 bg-slate-50 shadow-[-4px_0_6px_-4px_rgba(0,0,0,0.08)]">Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {purchaseOrders.map((po) => {
                      const canPayThisPo =
                        canPay &&
                        isFinancial &&
                        Number(po.remainingPayablePaise || 0) > 0 &&
                        !['CANCELLED', 'cancelled', 'DRAFT', 'draft'].includes(String(po.status || ''));

                      return (
                        <tr key={po._id}>
                          <td>
                            <Link
                              to={`/erp/purchases?poId=${po._id}`}
                              className="font-mono font-bold text-blue-800 hover:underline inline-flex items-center gap-1"
                            >
                              {po.poNumber} <ExternalLink size={11} />
                            </Link>
                            <p className="text-[11px] text-slate-500">{formatDateDMY(po.orderDate)}</p>
                          </td>
                          <td>
                            <ErpStatusBadge status={po.status} />
                          </td>
                          <td className="text-center font-semibold">
                            {po.orderedPackages ?? 0} / {po.receivedPackages ?? 0}
                          </td>

                          {isFinancial && (
                            <>
                              <td className="text-right font-semibold text-slate-900">
                                {formatINRFromPair(po.confirmedSupplierInvoiceAmountPaise)}
                              </td>
                              <td className="text-right text-slate-600">
                                {formatINRFromPair(po.expensesTotalPaise)}
                              </td>
                              <td className="text-right font-semibold text-indigo-900">
                                {formatINRFromPair(po.landedCostPaise)}
                              </td>
                              <td className="text-right font-semibold text-emerald-700">
                                {formatINRFromPair(po.paidAmountPaise)}
                              </td>
                              <td
                                className={`text-right font-extrabold ${
                                  Number(po.remainingPayablePaise || 0) > 0
                                    ? po.isOverdue
                                      ? 'text-rose-700'
                                      : 'text-amber-800'
                                    : 'text-emerald-700'
                                }`}
                              >
                                {formatINRFromPair(po.remainingPayablePaise)}
                              </td>
                              <td className="whitespace-nowrap">
                                <span className={po.isOverdue ? 'text-rose-700 font-bold' : 'text-slate-600'}>
                                  {po.paymentDueDate ? formatDateDMY(po.paymentDueDate) : '—'}
                                </span>
                              </td>
                              <td>
                                {(() => {
                                  const badge = formatPoDueStatusText(po);
                                  return <ErpStatusBadge status={po.paymentStatus} label={badge.label} tone={badge.tone} />;
                                })()}
                              </td>
                            </>
                          )}

                          <td className="text-right whitespace-nowrap sticky right-0 bg-white shadow-[-4px_0_6px_-4px_rgba(0,0,0,0.06)]">
                            <div className="inline-flex items-center gap-1">
                              <Link
                                to={`/erp/purchases?poId=${po._id}`}
                                className="erp-btn-secondary py-1 px-1.5 text-[11px]"
                              >
                                Inspect
                              </Link>
                              {canPayThisPo && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setPoPayContext({
                                      purchaseOrderId: po._id,
                                      poNumber: po.poNumber,
                                      supplierId: supplier._id,
                                      supplierName: supplier.name,
                                      confirmedPayablePaise: po.totalSupplierPayablePaise,
                                      paidAmountPaise: po.paidAmountPaise,
                                      remainingPayablePaise: po.remainingPayablePaise,
                                    });
                                    setPayOpen(true);
                                  }}
                                  className="erp-btn-primary py-1 px-1.5 text-[11px]"
                                >
                                  Pay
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
            )}
          </div>

          {/* Explicit Option B Visibility: Unresolved Orphan GRNs */}
          {orphanGrns.length > 0 && (
            <div className="erp-card border-amber-300 bg-amber-50/50 p-4 space-y-3" data-testid="orphan-grns-section">
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-start gap-2">
                  <AlertTriangle size={18} className="text-amber-700 shrink-0 mt-0.5" />
                  <div>
                    <h4 className="text-xs font-extrabold uppercase text-amber-900">
                      Unresolved Orphan GRNs · Reconciliation Required ({orphanGrns.length})
                    </h4>
                    <p className="text-[11px] text-amber-800 mt-0.5">
                      These posted Goods Receipts reference missing or deleted Purchase Order headers. Physical stock &amp; financial liability are intentionally preserved per Owner Option B policy until Phase 6 reconciliation — never silently excluded or duplicated.
                    </p>
                  </div>
                </div>
                <span className="px-2 py-0.5 rounded-full bg-amber-200 text-amber-950 text-[10px] font-bold whitespace-nowrap">
                  RECONCILIATION REQUIRED
                </span>
              </div>

              <div className="overflow-x-auto bg-white rounded-lg border border-amber-200">
                <table className="w-full text-left erp-table text-xs">
                  <thead>
                    <tr>
                      <th>Receipt #</th>
                      <th>Receipt Date</th>
                      <th>Missing PO Ref</th>
                      <th>Supplier Invoice #</th>
                      {isFinancial && <th className="text-right">Booked Payable Liability</th>}
                      <th>Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {orphanGrns.map((gr) => (
                      <tr key={gr._id}>
                        <td className="font-mono font-bold text-slate-900">{gr.receiptNumber}</td>
                        <td>{formatDateDMY(gr.receiptDate)}</td>
                        <td className="font-mono text-slate-500">{String(gr.purchaseOrderId || 'MISSING')}</td>
                        <td>{gr.supplierInvoiceNumber || '—'}</td>
                        {isFinancial && (
                          <td className="text-right font-bold text-amber-900">
                            {formatINRFromPair(gr.totalExpectedCostPaise)}
                          </td>
                        )}
                        <td>
                          <ErpStatusBadge status="pending" label="RECONCILIATION REQUIRED" tone="amber" />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}

      {/* TAB 3: PRODUCTS & PURCHASE RATE HISTORY */}
      {activeTab === 'products' && (
        <div className="space-y-4">
          <div className="erp-card p-3 flex flex-wrap items-center justify-between gap-3">
            <div className="relative" style={{ width: '320px' }}>
              <Search size={14} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                value={prodQ}
                onChange={(e) => setProdQ(e.target.value)}
                placeholder="Search supplier products by name, SKU, brand..."
                className="erp-input text-xs"
                style={{ paddingLeft: '2.1rem' }}
              />
            </div>
            <span className="text-[11px] text-slate-500">
              Click any product row to view date-wise GRN, Batch, GST &amp; allocated expense rate history. (Read-only — Product Master costs preserved)
            </span>
          </div>

          {!isFinancial && (
            <ErpRestrictedPanel
              title="Wholesale Purchase Rates & Landed Cost Hidden"
              description="Product catalog associations and purchased package quantities are visible below. Supplier invoice rates, MRP margins, and batch landed costs require Owner or Finance Admin authorization."
            />
          )}

          <div className="erp-card overflow-hidden">
            {filteredProducts.length === 0 ? (
              <ErpEmptyState
                title="No Supplier Products Found"
                description="No catalog products matched your filter or linked brands/procurement history for this supplier."
              />
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left erp-table text-[11px] [&>thead>tr>th]:px-1.5 [&>thead>tr>th]:py-2 [&>tbody>tr>td]:px-1.5 [&>tbody>tr>td]:py-2">
                  <thead>
                    <tr>
                      <th>Product &amp; SKU</th>
                      <th>Brand / Cat</th>
                      <th>Pack Size</th>
                      {isFinancial && (
                        <>
                          <th className="text-right whitespace-nowrap">Latest Rate</th>
                          <th className="text-right whitespace-nowrap">Prev Rate</th>
                          <th className="text-right whitespace-nowrap">Diff (₹ / %)</th>
                          <th className="text-right whitespace-nowrap">Latest MRP</th>
                          <th className="text-right whitespace-nowrap">Disc %</th>
                          <th className="text-right whitespace-nowrap">Landed</th>
                        </>
                      )}
                      <th className="whitespace-nowrap">Last Purch</th>
                      <th className="text-right whitespace-nowrap">Total Qty</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredProducts.map((p) => {
                      const diff = p.rateDiffPaise;
                      const diffPct = p.rateDiffPercent;
                      return (
                        <tr
                          key={p._id}
                          data-testid={`supplier-product-row-${p.sku || p._id}`}
                          onClick={() => void openProductHistory(p)}
                          className="cursor-pointer hover:bg-blue-50/60 transition"
                        >
                          <td>
                            <p className="font-bold text-blue-900">{p.name}</p>
                            <p className="font-mono text-[11px] text-slate-500">{p.sku}</p>
                          </td>
                          <td>
                            <p className="text-slate-800">{p.companyName || '—'}</p>
                            <span className="text-[11px] uppercase text-slate-500">{p.category || '—'}</span>
                          </td>
                          <td className="whitespace-nowrap">{p.packSizeLabel || '—'}</td>

                          {isFinancial && (
                            <>
                              <td className="text-right font-bold text-slate-900 whitespace-nowrap">
                                {p.latestPurchaseRatePaise != null ? formatINRFromPair(p.latestPurchaseRatePaise) : '—'}
                              </td>
                              <td className="text-right text-slate-600 whitespace-nowrap">
                                {p.previousPurchaseRatePaise != null
                                  ? formatINRFromPair(p.previousPurchaseRatePaise)
                                  : '—'}
                              </td>
                              <td className="text-right whitespace-nowrap">
                                {diff != null ? (
                                  <span
                                    className={`inline-flex items-center gap-0.5 font-semibold ${
                                      diff > 0 ? 'text-rose-700' : diff < 0 ? 'text-emerald-700' : 'text-slate-600'
                                    }`}
                                  >
                                    {diff > 0 ? <TrendingUp size={12} /> : diff < 0 ? <TrendingDown size={12} /> : null}
                                    {diff > 0 ? '+' : ''}
                                    {formatINRFromPair(diff)}
                                    {diffPct != null ? ` (${diff > 0 ? '+' : ''}${diffPct}%)` : ''}
                                  </span>
                                ) : (
                                  '—'
                                )}
                              </td>
                              <td className="text-right whitespace-nowrap">
                                {p.latestMrpPaise != null ? formatINRFromPair(p.latestMrpPaise) : '—'}
                              </td>
                              <td className="text-right">
                                {p.purchaseDiscountPercent != null ? `${p.purchaseDiscountPercent}%` : '—'}
                              </td>
                              <td className="text-right font-bold text-indigo-900 whitespace-nowrap">
                                {p.latestBatchLandedCostPaise != null
                                  ? formatINRFromPair(p.latestBatchLandedCostPaise)
                                  : '—'}
                              </td>
                            </>
                          )}

                          <td className="whitespace-nowrap text-slate-600">
                            {p.lastPurchaseDate ? formatDateDMY(p.lastPurchaseDate) : '—'}
                          </td>
                          <td className="text-right font-semibold whitespace-nowrap">
                            {p.totalPurchasedPackages > 0 ? (
                              <>
                                <span>{p.totalPurchasedPackages} {p.packageType || 'Pkg'}(s)</span>
                                <span className="block text-[10px] text-slate-500">
                                  ({p.totalPurchasedBaseQty} {p.baseStockUnit || 'unit'})
                                </span>
                              </>
                            ) : (
                              '0'
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 4: PAYMENTS & ADVANCES */}
      {activeTab === 'payments' && (
        <div className="space-y-4">
          {!isFinancial && !canPay ? (
            <ErpRestrictedPanel />
          ) : (
            <>
              <div className="erp-card p-3 flex flex-wrap items-center justify-between gap-3 text-xs">
                <div className="flex flex-wrap items-center gap-3">
                  <select
                    value={payStatusFilter}
                    onChange={(e) => setPayStatusFilter(e.target.value)}
                    aria-label="Filter payment verification status"
                    className="erp-input text-xs"
                    style={{ width: '190px' }}
                  >
                    <option value="ALL">All Verification Statuses</option>
                    <option value="VERIFIED">Verified Payments</option>
                    <option value="PENDING_VERIFICATION">Pending Verification</option>
                    <option value="REJECTED">Rejected / Bounced</option>
                    <option value="REVERSED">Reversed</option>
                  </select>
                  <label className="inline-flex items-center gap-1.5 cursor-pointer font-semibold text-slate-700">
                    <input
                      type="checkbox"
                      checked={advOnlyFilter}
                      onChange={(e) => setAdvOnlyFilter(e.target.checked)}
                    />
                    Has Unallocated Advance Only
                  </label>
                </div>

                {canPay && (
                  <button
                    type="button"
                    onClick={() => {
                      setPoPayContext(null);
                      setPayOpen(true);
                    }}
                    className="erp-btn-primary text-xs"
                  >
                    <Plus size={14} /> Record Payment / Advance
                  </button>
                )}
              </div>

              <div className="erp-card overflow-hidden">
                {filteredPayments.length === 0 ? (
                  <ErpEmptyState
                    title="No Supplier Payments Found"
                    description="Record single-PO, multi-PO, FIFO, or advance supplier settlements using the shared payment workflow."
                  />
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left erp-table text-[11px] [&>thead>tr>th]:px-2 [&>tbody>tr>td]:px-2">
                      <thead>
                        <tr>
                          <th>Payment # &amp; Date</th>
                          <th>Method &amp; UTR / Chq</th>
                          <th className="text-right whitespace-nowrap">Tx Amount</th>
                          <th className="text-right whitespace-nowrap">Allocated</th>
                          <th className="text-right whitespace-nowrap">Unallocated</th>
                          <th className="whitespace-nowrap">Status</th>
                          <th className="text-right sticky right-0 bg-slate-50 shadow-[-4px_0_6px_-4px_rgba(0,0,0,0.08)]">Actions</th>
                        </tr>
                      </thead>
                      <tbody>
                        {filteredPayments.map((sp) => {
                          const canAllocAdv =
                            canVerifyOrAllocate &&
                            sp.verificationStatus === 'VERIFIED' &&
                            Number(sp.unallocatedAmountPaise || 0) > 0;

                          return (
                            <tr key={sp._id}>
                              <td>
                                <p className="font-mono font-bold text-slate-900">{sp.paymentNumber}</p>
                                <p className="text-[11px] text-slate-500">{formatDateDMY(sp.paidAt)}</p>
                              </td>
                              <td>
                                <span className="font-semibold text-slate-800">{sp.method}</span>
                                {sp.referenceNumber && (
                                  <p className="font-mono text-[11px] text-slate-500">Ref: {sp.referenceNumber}</p>
                                )}
                                {sp.method === 'Cheque' && (
                                  <p className="text-[11px] text-slate-600">
                                    Chq #{sp.chequeNumber || '—'} ·{' '}
                                    <strong>{sp.chequeClearanceStatus || 'PENDING_CLEARANCE'}</strong>
                                  </p>
                                )}
                              </td>
                              <td className="text-right font-bold text-slate-900">
                                {formatINRFromPair(sp.amountPaise)}
                              </td>
                              <td className="text-right text-emerald-700 font-semibold">
                                {formatINRFromPair(
                                  sp.allocatedAmountPaise ??
                                    Math.max(0, Number(sp.amountPaise || 0) - Number(sp.unallocatedAmountPaise || 0))
                                )}
                              </td>
                              <td className="text-right font-bold text-sky-700">
                                {Number(sp.unallocatedAmountPaise || 0) > 0
                                  ? formatINRFromPair(sp.unallocatedAmountPaise)
                                  : '—'}
                              </td>
                              <td>
                                <ErpStatusBadge status={sp.verificationStatus || 'VERIFIED'} />
                              </td>
                              <td className="text-right whitespace-nowrap">
                                <div className="inline-flex items-center gap-1.5">
                                  <button
                                    type="button"
                                    onClick={() => setDetailPayId(sp._id)}
                                    className="erp-btn-secondary py-1 px-2 text-[11px]"
                                  >
                                    Inspect / Action
                                  </button>
                                  {canAllocAdv && (
                                    <button
                                      type="button"
                                      data-testid={`allocate-advance-${sp.paymentNumber || sp._id}`}
                                      onClick={() => setAllocAdvPayment(sp)}
                                      className="erp-btn-primary py-1 px-2 text-[11px]"
                                    >
                                      <ArrowRightLeft size={11} /> Allocate Advance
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
                )}
              </div>
            </>
          )}
        </div>
      )}

      {/* TAB 5: CHRONOLOGICAL LEDGER */}
      {activeTab === 'ledger' && (
        <div className="space-y-4">
          {!isFinancial ? (
            <ErpRestrictedPanel
              title="Confidential Financial Ledger Restricted"
              description="The chronological supplier financial ledger and printable A4 statements are accessible to Owner and Finance Admin roles only."
            />
          ) : (
            <>
              <div className="erp-card p-3 flex flex-wrap items-center justify-between gap-3 text-xs">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-semibold text-slate-600">Statement Date Range:</span>
                  <input
                    type="date"
                    value={ledgerFrom}
                    onChange={(e) => {
                      setLedgerFrom(e.target.value);
                      setLedgerPage(1);
                    }}
                    aria-label="Ledger from date"
                    className="erp-input text-xs"
                    style={{ width: '145px' }}
                  />
                  <span className="text-slate-400">to</span>
                  <input
                    type="date"
                    value={ledgerTo}
                    onChange={(e) => {
                      setLedgerTo(e.target.value);
                      setLedgerPage(1);
                    }}
                    aria-label="Ledger to date"
                    className="erp-input text-xs"
                    style={{ width: '145px' }}
                  />
                  {(ledgerFrom || ledgerTo) && (
                    <button
                      type="button"
                      onClick={() => {
                        setLedgerFrom('');
                        setLedgerTo('');
                        setLedgerPage(1);
                      }}
                      className="erp-btn-secondary py-1 px-2 text-xs"
                    >
                      Clear Dates
                    </button>
                  )}
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={handlePrintStatement}
                    disabled={printingPdf}
                    className="erp-btn-primary text-xs"
                  >
                    <Printer size={14} /> {printingPdf ? 'Generating A4 PDF...' : 'Download / Print Statement PDF'}
                  </button>
                </div>
              </div>

              {/* True Period Opening -> Credits -> Debits -> Closing + Advances */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
                <div className="erp-card p-3 text-xs">
                  <p className="text-[11px] font-bold uppercase text-slate-500">Opening Balance</p>
                  <p className="text-base font-extrabold text-slate-900 mt-1">
                    {formatINRFromPair(ledger?.openingBalancePaise)}
                  </p>
                </div>
                <div className="erp-card p-3 text-xs">
                  <p className="text-[11px] font-bold uppercase text-amber-700">Payable Increases (+)</p>
                  <p className="text-base font-extrabold text-amber-900 mt-1">
                    {formatINRFromPair(ledger?.periodCreditsPaise)}
                  </p>
                </div>
                <div className="erp-card p-3 text-xs">
                  <p className="text-[11px] font-bold uppercase text-emerald-700">Payable Reductions (-)</p>
                  <p className="text-base font-extrabold text-emerald-800 mt-1">
                    {formatINRFromPair(ledger?.periodDebitsPaise)}
                  </p>
                </div>
                <div className="erp-card p-3 text-xs border-l-4 border-l-blue-700">
                  <p className="text-[11px] font-bold uppercase text-blue-800">Closing Balance</p>
                  <p className="text-base font-extrabold text-blue-950 mt-1">
                    {formatINRFromPair(ledger?.closingBalancePaise)}
                  </p>
                </div>
                <div className="erp-card p-3 text-xs bg-sky-50/60 border-sky-200">
                  <p className="text-[11px] font-bold uppercase text-sky-800">Unallocated Advances</p>
                  <p className="text-base font-extrabold text-sky-950 mt-1">
                    {formatINRFromPair(ledger?.unallocatedAdvancePaise)}
                  </p>
                  {Number(ledger?.periodAdvancesPaise || 0) > 0 && (
                    <p className="text-[10px] text-sky-700 mt-0.5">
                      Parked in period: {formatINRFromPair(ledger?.periodAdvancesPaise)}
                    </p>
                  )}
                </div>
              </div>

              <div className="erp-card overflow-hidden">
                {(ledger?.entries || []).length === 0 ? (
                  <ErpEmptyState
                    title="No Ledger Movements in Period"
                    description="No posted GRNs, payments, advances, or credit notes fall within this date window."
                  />
                ) : (
                  <>
                    <div className="overflow-x-auto">
                      <table className="w-full text-left erp-table text-xs">
                        <thead>
                          <tr>
                            <th>Transaction Date</th>
                            <th>Type</th>
                            <th>Reference</th>
                            <th>Description</th>
                            <th className="text-right">Payable Increase (+)</th>
                            <th className="text-right">Payable Reduction (-)</th>
                            <th className="text-right">Running Balance</th>
                          </tr>
                        </thead>
                        <tbody>
                          {(ledger?.entries || []).map((row: any, idx: number) => (
                            <tr
                              key={`${row.documentId || row.reference}-${idx}`}
                              className={row.isOrphanGrn ? 'bg-amber-50/70' : ''}
                            >
                              <td className="whitespace-nowrap">{formatDateDMY(row.date)}</td>
                              <td>
                                <ErpStatusBadge status={row.type} label={ledgerTypeLabel(row.type)} />
                              </td>
                              <td className="font-mono font-semibold text-slate-900 whitespace-nowrap">
                                {row.reference}
                              </td>
                              <td className="text-slate-700 max-w-md">
                                <span>{row.description || '—'}</span>
                                {row.isOrphanGrn && (
                                  <span className="ml-1.5 px-1.5 py-0.5 rounded bg-amber-200 text-amber-950 text-[10px] font-bold">
                                    ORPHAN GRN
                                  </span>
                                )}
                                {Number(row.advanceParkedPaise || 0) > 0 && (
                                  <span className="block text-[10px] text-sky-700 font-semibold">
                                    Unallocated Advance Parked: {formatINRFromPair(row.advanceParkedPaise)}
                                  </span>
                                )}
                              </td>
                              <td className="text-right font-semibold text-amber-800 whitespace-nowrap">
                                {row.creditPaise > 0 ? formatINRFromPair(row.creditPaise) : '—'}
                              </td>
                              <td className="text-right font-semibold text-emerald-700 whitespace-nowrap">
                                {row.debitPaise > 0 ? formatINRFromPair(row.debitPaise) : '—'}
                              </td>
                              <td className="text-right font-extrabold text-slate-900 whitespace-nowrap">
                                {formatINRFromPair(row.runningBalancePaise ?? row.balanceAfterPaise)}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>

                    {ledger?.pagination && (
                      <ErpPaginationBar
                        page={ledger.pagination.page}
                        totalPages={ledger.pagination.totalPages}
                        total={ledger.pagination.total}
                        limit={ledger.pagination.limit}
                        onPageChange={setLedgerPage}
                      />
                    )}
                  </>
                )}
              </div>
            </>
          )}
        </div>
      )}

      {/* TAB 6: RETURNS & CREDIT NOTES */}
      {activeTab === 'returns' && (
        <div className="space-y-4">
          <div className="erp-card p-3 flex items-center justify-between gap-2 text-xs">
            <span className="text-slate-600">
              Supplier stock returns &amp; credit notes deducted cleanly from supplier payable upon approval.
            </span>
            {canCreate && (
              <button type="button" onClick={() => void openCreateReturnModal()} className="erp-btn-primary text-xs">
                <RotateCcw size={13} /> Record Supplier Return
              </button>
            )}
          </div>

          <div className="erp-card overflow-hidden">
            {returnsList.length === 0 ? (
              <ErpEmptyState
                title="No Supplier Returns or Credit Notes"
                description="No return requests or credit notes have been logged for this supplier yet."
              />
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left erp-table text-xs">
                  <thead>
                    <tr>
                      <th>Return # &amp; Date</th>
                      <th>Reason &amp; Category</th>
                      <th>Settlement Mode</th>
                      {isFinancial && <th className="text-right">Credit Note Amount</th>}
                      <th>Credit Note #</th>
                      <th>Status</th>
                      <th className="text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody>
                    {returnsList.map((sr) => (
                      <tr key={sr._id}>
                        <td>
                          <p className="font-mono font-bold text-slate-900">{sr.returnNumber}</p>
                          <p className="text-[11px] text-slate-500">{formatDateDMY(sr.createdAt)}</p>
                        </td>
                        <td>
                          <span className="uppercase font-semibold text-slate-700">
                            {String(sr.reasonCategory || 'other').replace(/_/g, ' ')}
                          </span>
                          <p className="text-[11px] text-slate-500">{sr.reason || '—'}</p>
                        </td>
                        <td>
                          <ErpStatusBadge status={sr.settlementMode || 'credit_note'} />
                        </td>
                        {isFinancial && (
                          <td className="text-right font-bold text-emerald-700">
                            {formatINRFromPair(sr.adjustedPayablePaise ?? sr.totalReturnValuePaise)}
                          </td>
                        )}
                        <td className="font-mono">{sr.creditNoteNumber || '—'}</td>
                        <td>
                          <ErpStatusBadge status={sr.status || 'DRAFT'} />
                        </td>
                        <td className="text-right">
                          {isFinancial && (sr.status === 'DRAFT' || sr.status === 'PENDING_APPROVAL') ? (
                            <button
                              type="button"
                              onClick={() => {
                                setApproveRetTarget(sr);
                                setApproveCreditNoteNo(sr.creditNoteNumber || '');
                              }}
                              className="erp-btn-primary py-1 px-2 text-[11px]"
                            >
                              Approve Credit Note
                            </button>
                          ) : (
                            <span className="text-slate-400">—</span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 7: DOCUMENTS */}
      {activeTab === 'documents' && (
        <div className="space-y-4">
          <div className="erp-card p-3 flex flex-wrap items-center justify-between gap-3 text-xs">
            <div className="flex items-center gap-2">
              <select
                value={docTypeFilter}
                onChange={(e) => setDocTypeFilter(e.target.value)}
                aria-label="Filter supplier documents"
                className="erp-input text-xs"
                style={{ width: '210px' }}
              >
                <option value="ALL">All Document Categories</option>
                <option value="SUPPLIER_AGREEMENT">Agreements &amp; Contracts</option>
                <option value="SUPPLIER_INVOICE">PO / Supplier Invoices</option>
                <option value="PAYMENT_PROOF">Payment Proofs &amp; Receipts</option>
              </select>
            </div>
            <div className="flex items-center gap-2">
              {isFinancial && (
                <button type="button" onClick={handlePrintStatement} disabled={printingPdf} className="erp-btn-secondary text-xs">
                  <Printer size={13} /> Download Statement PDF
                </button>
              )}
              {canCreate && (
                <button type="button" onClick={() => setDocModalOpen(true)} className="erp-btn-primary text-xs">
                  <Plus size={13} /> Add Agreement / Document
                </button>
              )}
            </div>
          </div>

          <div className="erp-card overflow-hidden">
            {filteredDocs.length === 0 ? (
              <ErpEmptyState
                title="No Supplier Documents Recorded"
                description="Store rate agreements, supplier contracts, or inspect linked PO invoice and payment proof references here."
              />
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left erp-table text-xs">
                  <thead>
                    <tr>
                      <th>Document Title &amp; Source</th>
                      <th>Type</th>
                      <th>Date</th>
                      <th>Notes</th>
                      <th className="text-right">Reference / Link</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredDocs.map((d: any) => (
                      <tr key={d._id}>
                        <td className="font-semibold text-slate-900 flex items-center gap-1.5">
                          <FileText size={14} className="text-blue-700 shrink-0" />
                          <span>{d.title}</span>
                        </td>
                        <td>
                          <ErpStatusBadge status={d.sourceType || d.documentType || 'agreement'} />
                        </td>
                        <td className="whitespace-nowrap">{formatDateDMY(d.date)}</td>
                        <td className="text-slate-600">{d.notes || '—'}</td>
                        <td className="text-right">
                          {d.url ? (
                            <a
                              href={d.url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="text-blue-700 font-semibold hover:underline inline-flex items-center gap-1"
                            >
                              Open <ExternalLink size={11} />
                            </a>
                          ) : (
                            <span className="text-slate-400">Logged Record</span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Product Date-Wise Purchase Rate History Modal */}
      <ErpModal
        open={historyOpen}
        onClose={() => setHistoryOpen(false)}
        title={`Purchase Rate History · ${historyData?.productName || ''} ${historyData?.sku ? `(${historyData.sku})` : ''}`}
        subtitle={`Supplier: ${supplier.name} · Read-only historical procurement records`}
        size="xl"
      >
        {historyLoading ? (
          <ErpLoadingState message="Loading PO, GRN & Batch cost history..." />
        ) : !historyData || (historyData.history || []).length === 0 ? (
          <ErpEmptyState
            title="No Posted Receipts Yet"
            description="No posted Goods Receipts exist for this product under this supplier yet. Product Master prices are not fabricated."
          />
        ) : (
          <div className="space-y-3">
            <div className="overflow-x-auto border border-slate-200 rounded-lg">
              <table className="w-full text-left erp-table text-[11px] [&>thead>tr>th]:px-2 [&>thead>tr>th]:py-2 [&>tbody>tr>td]:px-2 [&>tbody>tr>td]:py-2">
                <thead>
                  <tr>
                    <th className="whitespace-nowrap">Date</th>
                    <th>PO # / GRN #</th>
                    <th>Invoice #</th>
                    <th>Batch &amp; Mfg / Exp</th>
                    <th className="text-center whitespace-nowrap">Pkgs (+Free)</th>
                    {isFinancial && (
                      <>
                        <th className="text-right whitespace-nowrap">Rate/Pkg</th>
                        <th>GST / Basis</th>
                        <th className="text-right whitespace-nowrap">MRP</th>
                        <th className="text-right whitespace-nowrap">Exp Share</th>
                        <th className="text-right whitespace-nowrap">Landed/Pkg</th>
                      </>
                    )}
                  </tr>
                </thead>
                <tbody>
                  {historyData.history.map((h: any, idx: number) => (
                    <tr key={`${h.goodsReceiptId}-${idx}`}>
                      <td className="whitespace-nowrap">{formatDateDMY(h.date)}</td>
                      <td>
                        {h.poNumber ? (
                          <Link
                            to={`/erp/purchases?poId=${h.purchaseOrderId}`}
                            className="font-mono font-bold text-blue-800 hover:underline block"
                          >
                            {h.poNumber}
                          </Link>
                        ) : (
                          <span className="text-amber-800 font-bold block">ORPHAN GRN</span>
                        )}
                        <span className="font-mono text-[11px] text-slate-500">{h.receiptNumber}</span>
                      </td>
                      <td className="font-mono">{h.supplierInvoiceNumber || '—'}</td>
                      <td>
                        <p className="font-mono font-semibold text-slate-800">{h.batchNumber || '—'}</p>
                        <p className="text-[10px] text-slate-500">
                          Mfg: {h.manufactureDate ? formatDateDMY(h.manufactureDate) : '—'} · Exp:{' '}
                          {h.expiryDate ? formatDateDMY(h.expiryDate) : '—'}
                        </p>
                      </td>
                      <td className="text-center font-semibold">
                        {h.acceptedPackages}
                        {Number(h.freeAcceptedPackages || 0) > 0 ? ` (+${h.freeAcceptedPackages})` : ''}
                      </td>
                      {isFinancial && (
                        <>
                          <td className="text-right font-bold text-slate-900">
                            {h.actualRatePerPkgPaise != null ? formatINRFromPair(h.actualRatePerPkgPaise) : '—'}
                          </td>
                          <td className="whitespace-nowrap">
                            {h.gstPercent != null ? `${h.gstPercent}%` : '—'}
                            {h.taxBasis ? ` (${h.taxBasis})` : ''}
                          </td>
                          <td className="text-right">
                            {h.mrpPaise != null ? formatINRFromPair(h.mrpPaise) : '—'}
                          </td>
                          <td className="text-right text-slate-600">
                            {h.allocatedExpenseSharePaise != null
                              ? formatINRFromPair(h.allocatedExpenseSharePaise)
                              : '—'}
                          </td>
                          <td className="text-right font-bold text-indigo-900">
                            {h.landedCostPerPkgPaise != null ? formatINRFromPair(h.landedCostPerPkgPaise) : '—'}
                          </td>
                        </>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="text-[11px] text-slate-500">
              Historical rates shown strictly from posted procurement records. Product Master and historical batch costs remain unchanged in Phase 3.
            </p>
          </div>
        )}
      </ErpModal>

      {/* Edit Supplier Modal */}
      <SupplierEditModal
        open={editOpen}
        onClose={() => setEditOpen(false)}
        supplier={supplier}
        companies={companies}
        isFinancial={isFinancial}
        onSaved={async () => {
          setSuccess(`Supplier "${supplier.name}" profile updated.`);
          clearErpApiCache();
          await loadAll();
        }}
      />

      {/* Shared Phase 2 Payment Modal (supports both Supplier-level Multi-PO/FIFO/Advance & PO-specific pay) */}
      <SupplierPaymentModal
        open={payOpen}
        onClose={() => {
          setPayOpen(false);
          setPoPayContext(null);
        }}
        poContext={poPayContext}
        supplierContext={
          !poPayContext
            ? {
                supplierId: supplier._id,
                supplierName: supplier.name,
                supplierCode: supplier.code,
                outstandingPayablePaise: supplier.outstandingPayablePaise ?? ledger?.outstandingPaise ?? 0,
                unallocatedAdvancePaise: supplier.unallocatedAdvancePaise ?? ledger?.unallocatedAdvancePaise ?? 0,
                purchaseOrders: ledger?.purchases || purchaseOrders,
              }
            : null
        }
        onSuccess={async (res: any) => {
          const sp = res?.supplierPayment;
          setSuccess(
            sp?.verificationStatus === 'PENDING_VERIFICATION'
              ? `Payment ${sp.paymentNumber} submitted as PENDING_VERIFICATION.`
              : `Payment ${sp?.paymentNumber || ''} posted and synchronized across POs & Supplier Ledger.`
          );
          clearErpApiCache();
          await loadAll();
        }}
      />

      {/* Shared Phase 2 Payment Detail / Verify / Cheque / Reversal Modal */}
      <SupplierPaymentDetailModal
        open={Boolean(detailPayId)}
        onClose={() => setDetailPayId(null)}
        paymentId={detailPayId}
        onSelectPoId={(poId) => navigate(`/erp/purchases?poId=${poId}`)}
        onUpdated={async () => {
          setSuccess('Supplier payment status updated cleanly.');
          clearErpApiCache();
          await loadAll();
        }}
      />

      {/* Existing Advance Allocation Modal (Zero duplicate cash outflow) */}
      <SupplierAdvanceAllocateModal
        open={Boolean(allocAdvPayment)}
        onClose={() => setAllocAdvPayment(null)}
        supplierId={supplier._id}
        supplierName={supplier.name}
        payment={allocAdvPayment}
        eligiblePos={ledger?.purchases || purchaseOrders}
        onAllocated={async (res) => {
          const count = Array.isArray(res?.newlyAllocated) ? res.newlyAllocated.length : 0;
          setSuccess(`Advance allocated across ${count} PO(s) cleanly with zero duplicate cash outflow.`);
          clearErpApiCache();
          await loadAll();
        }}
      />

      {/* Record Supplier Return Modal */}
      <ErpModal
        open={retCreateOpen}
        onClose={() => setRetCreateOpen(false)}
        title={`Record Supplier Return · ${supplier.name}`}
        size="md"
      >
        <form onSubmit={handleCreateReturn} className="space-y-3 text-xs">
          <div>
            <label className="font-bold text-slate-700">Active Batch (Available for Return) *</label>
            <select
              required
              value={retBatchId}
              onChange={(e) => setRetBatchId(e.target.value)}
              className="erp-input mt-1"
            >
              <option value="">Select supplier batch...</option>
              {retBatches.map((b) => (
                <option key={b._id} value={b._id}>
                  {b.productId?.name || 'SKU'} · Batch {b.batchNumber} (Avail: {b.availableQuantity})
                </option>
              ))}
            </select>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="font-bold text-slate-700">Return Quantity *</label>
              <input
                type="number"
                min="0.01"
                step="0.01"
                required
                value={retQty}
                onChange={(e) => setRetQty(e.target.value)}
                className="erp-input mt-1"
              />
            </div>
            <div>
              <label className="font-bold text-slate-700">Reason Category</label>
              <select
                value={retCategory}
                onChange={(e) => setRetCategory(e.target.value as any)}
                className="erp-input mt-1"
              >
                <option value="damaged">Damaged</option>
                <option value="expired">Expired</option>
                <option value="short_supply">Short Supply</option>
                <option value="quality_issue">Quality Issue</option>
                <option value="other">Other</option>
              </select>
            </div>
          </div>
          <div>
            <label className="font-bold text-slate-700">Settlement Mode</label>
            <select
              value={retMode}
              onChange={(e) => setRetMode(e.target.value as any)}
              className="erp-input mt-1"
            >
              <option value="credit_note">Credit Note (Adjust Supplier Payable)</option>
              <option value="replacement">Replacement Stock</option>
              <option value="cash_refund">Cash Refund</option>
            </select>
          </div>
          <div>
            <label className="font-bold text-slate-700">Explanation / Notes *</label>
            <textarea
              required
              rows={2}
              value={retReason}
              onChange={(e) => setRetReason(e.target.value)}
              className="erp-input mt-1"
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setRetCreateOpen(false)} className="erp-btn-secondary text-xs">
              Cancel
            </button>
            <button type="submit" disabled={saving || !retBatchId} className="erp-btn-primary text-xs">
              Create Return Draft
            </button>
          </div>
        </form>
      </ErpModal>

      {/* Approve Return Credit Note Modal */}
      <ErpModal
        open={Boolean(approveRetTarget)}
        onClose={() => setApproveRetTarget(null)}
        title={`Approve Supplier Return · ${approveRetTarget?.returnNumber || ''}`}
        size="md"
      >
        <form onSubmit={handleApproveReturn} className="space-y-3 text-xs">
          <p className="text-slate-600">
            Approving posts the credit note to the supplier ledger and adjusts remaining PO/supplier payable atomically.
          </p>
          <div>
            <label className="font-bold text-slate-700">Supplier Credit Note # (Optional)</label>
            <input
              value={approveCreditNoteNo}
              onChange={(e) => setApproveCreditNoteNo(e.target.value)}
              className="erp-input mt-1 font-mono"
              placeholder="e.g. SUP-CN-2026-01"
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setApproveRetTarget(null)} className="erp-btn-secondary text-xs">
              Cancel
            </button>
            <button type="submit" disabled={saving} className="erp-btn-primary text-xs">
              Confirm Approval &amp; Post Credit Note
            </button>
          </div>
        </form>
      </ErpModal>

      {/* Add Agreement / Document Modal */}
      <ErpModal
        open={docModalOpen}
        onClose={() => setDocModalOpen(false)}
        title={`Add Supplier Document · ${supplier.name}`}
        size="md"
      >
        <form onSubmit={handleAddDocument} className="space-y-3 text-xs">
          <div>
            <label className="font-bold text-slate-700">Document Title *</label>
            <input
              required
              value={docForm.title}
              onChange={(e) => setDocForm({ ...docForm, title: e.target.value })}
              className="erp-input mt-1"
              placeholder="e.g. 2026 Annual Dealership Rate Agreement"
            />
          </div>
          <div>
            <label className="font-bold text-slate-700">Document Type</label>
            <select
              value={docForm.documentType}
              onChange={(e) => setDocForm({ ...docForm, documentType: e.target.value })}
              className="erp-input mt-1"
            >
              <option value="agreement">Rate / Dealership Agreement</option>
              <option value="gst_certificate">GST / Compliance Certificate</option>
              <option value="bank_mandate">Cancelled Cheque / Bank Mandate</option>
              <option value="other">Other Document</option>
            </select>
          </div>
          <div>
            <label className="font-bold text-slate-700">Document URL / Storage Link (Optional)</label>
            <input
              type="url"
              value={docForm.url}
              onChange={(e) => setDocForm({ ...docForm, url: e.target.value })}
              className="erp-input mt-1"
              placeholder="https://..."
            />
          </div>
          <div>
            <label className="font-bold text-slate-700">Notes (Optional)</label>
            <textarea
              rows={2}
              value={docForm.notes}
              onChange={(e) => setDocForm({ ...docForm, notes: e.target.value })}
              className="erp-input mt-1"
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setDocModalOpen(false)} className="erp-btn-secondary text-xs">
              Cancel
            </button>
            <button type="submit" disabled={saving} className="erp-btn-primary text-xs">
              Save Document
            </button>
          </div>
        </form>
      </ErpModal>
    </div>
  );
};
