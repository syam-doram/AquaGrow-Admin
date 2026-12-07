import React, { useCallback, useEffect, useState } from 'react';
import { CalendarRange, CheckCircle2, ClipboardList, Layers, Plus, Printer, RefreshCw, Truck } from 'lucide-react';
import { Link } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { shopErpApi } from '../services/shopErpApi';
import { hasErpPermission, isFinancialRole } from '../rbac/erpPermissions';
import { formatDateDMY, formatErpError, formatINR, formatINRFromPair, generateIdempotencyKey, getIstDateKey } from '../utils/formatters';
import { SupplierInvoiceReconcilePanel } from '../components/SupplierInvoiceReconcilePanel';
import {
  ErpConfirmDialog,
  ErpEmptyState,
  ErpErrorBanner,
  ErpLoadingState,
  ErpModal,
  ErpPageHeader,
  ErpPrintLetterhead,
  ErpRestrictedPanel,
  ErpStatusBadge,
  ErpSuccessBanner,
} from '../components/ErpUi';

export const ErpPurchasesPage: React.FC = () => {
  const { user } = useAuth();
  const isFinancial = isFinancialRole(user?.role, user?.backendRole);
  const canCreate = hasErpPermission(user?.role, 'purchases:create', user?.backendRole);
  const canReceive = hasErpPermission(user?.role, 'purchases:receive', user?.backendRole);
  const canLogistics = hasErpPermission(user?.role, 'purchases:logistics:manage', user?.backendRole);
  const canExpenses = isFinancial && hasErpPermission(user?.role, 'purchases:expenses', user?.backendRole);

  const [tab, setTab] = useState<'pos' | 'invoices' | 'receipts'>('pos');
  const [statusFilter, setStatusFilter] = useState('');
  const [pos, setPos] = useState<any[]>([]);
  const [pendingReceipts, setPendingReceipts] = useState<any[]>([]);
  const [openInvoicesCount, setOpenInvoicesCount] = useState(0);
  const [suppliers, setSuppliers] = useState<any[]>([]);
  const [companies, setCompanies] = useState<any[]>([]);
  const [deals, setDeals] = useState<any[]>([]);
  const [products, setProducts] = useState<any[]>([]);

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const [selectedPo, setSelectedPo] = useState<any>(null);
  const [poDetail, setPoDetail] = useState<any>(null);
  const [poLogistics, setPoLogistics] = useState<any>(null);
  const [logisticsOpen, setLogisticsOpen] = useState(false);
  const [logisticsError, setLogisticsError] = useState<string | null>(null);
  const [logKey, setLogKey] = useState('');
  const [logForm, setLogForm] = useState({
    ownership: 'hired' as 'own' | 'hired',
    vehicleType: 'lorry',
    vehicleNumber: '',
    driverName: '',
    driverPhone: '',
    supplierLoadingLocation: '',
    shopUnloadingLocation: 'Kakatiya Aqua Needs Main Godown',
    logisticsStatus: 'dispatched',
    freightCost: '',
    fuelCost: '',
    loadingCost: '',
    unloadingCost: '',
    paymentMethod: 'Cash',
    notes: '',
  });
  const [printPayload, setPrintPayload] = useState<any>(null);
  const [printOpen, setPrintOpen] = useState(false);

  // Create / Edit PO modal
  const [poModalOpen, setPoModalOpen] = useState(false);
  const [editingPoId, setEditingPoId] = useState<string | null>(null);
  const [poKey, setPoKey] = useState('');
  const [poForm, setPoForm] = useState({
    companyId: '',
    supplierId: '',
    companyDealId: '',
    purchaseType: 'owned',
    paymentType: 'credit',
    paymentTermsDays: '30',
    orderDiscountPercent: '0',
    orderDate: getIstDateKey(),
    expectedDeliveryDate: '',
    notes: '',
    items: [
      {
        companyId: '',
        category: '',
        productId: '',
        orderedPackages: '10',
        freeQty: '0',
        rate: '',
        gstPercent: '0',
        discountPercent: '0',
        taxBasis: 'exclusive' as 'exclusive' | 'inclusive',
      },
    ],
  });

  // Dispatch modal
  const [dispatchOpen, setDispatchOpen] = useState(false);
  const [dispForm, setDispForm] = useState({ supplierInvoiceNumber: '', supplierInvoiceDate: '', reason: '' });

  // GRN modal
  const [grnOpen, setGrnOpen] = useState(false);
  const [grnKey, setGrnKey] = useState('');
  const [grnInvoiceNo, setGrnInvoiceNo] = useState('');
  const [grnInvoiceDate, setGrnInvoiceDate] = useState('');
  const [grnNotes, setGrnNotes] = useState('');
  const [grnLines, setGrnLines] = useState<any[]>([]);

  // Expense modal
  const [expOpen, setExpOpen] = useState(false);
  const [expKey, setExpKey] = useState('');
  const [expForm, setExpForm] = useState({
    category: 'transport',
    amount: '',
    paymentMethod: 'Cash',
    referenceNumber: '',
    vehicleNumber: '',
    driverName: '',
    notes: '',
  });
  const [allocConfirmOpen, setAllocConfirmOpen] = useState(false);
  const [allocError, setAllocError] = useState<string | null>(null);
  const [allocMethod, setAllocMethod] = useState<'by_value' | 'by_quantity'>('by_value');

  // Costing modal for direct receipts
  const [costReceipt, setCostReceipt] = useState<any>(null);
  const [costAmount, setCostAmount] = useState('');

  const [confirmState, setConfirmState] = useState<{ open: boolean; title: string; description: string; tone?: 'royal' | 'danger'; onRun: () => Promise<void> } | null>(null);

  const loadAll = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [poRes, recRes, supRes, compRes, dealRes, prodRes, invRes] = await Promise.allSettled([
        shopErpApi.listPurchaseOrders({ status: statusFilter || undefined }),
        isFinancial && tab === 'receipts' ? shopErpApi.listPendingCostingReceipts() : Promise.resolve([]),
        shopErpApi.listSuppliers({ isActive: 'true' }),
        shopErpApi.listCompanies({ isActive: 'true' }),
        shopErpApi.listCompanyDeals({ status: 'active' }),
        shopErpApi.listProducts({ isActive: 'true' }),
        shopErpApi.listSupplierInvoices(),
      ]);
      if (poRes.status === 'fulfilled') setPos(Array.isArray(poRes.value) ? poRes.value : []);
      else setError(formatErpError(poRes.reason));

      if (recRes.status === 'fulfilled') setPendingReceipts(Array.isArray(recRes.value) ? recRes.value : []);
      if (supRes.status === 'fulfilled') setSuppliers(Array.isArray(supRes.value) ? supRes.value : supRes.value?.items || []);
      if (compRes.status === 'fulfilled') setCompanies(Array.isArray(compRes.value) ? compRes.value : compRes.value?.items || []);
      if (dealRes.status === 'fulfilled') setDeals(Array.isArray(dealRes.value) ? dealRes.value : []);
      if (prodRes.status === 'fulfilled') setProducts(Array.isArray(prodRes.value) ? prodRes.value : prodRes.value?.items || []);
      if (invRes.status === 'fulfilled' && Array.isArray(invRes.value)) {
        setOpenInvoicesCount(
          invRes.value.filter((iv: any) =>
            ['PENDING_REVIEW', 'DISCREPANCY_REVIEW', 'RESOLVED_READY_TO_POST'].includes(iv.reviewStatus)
          ).length
        );
      }
    } catch (err) {
      setError(formatErpError(err));
    } finally {
      setLoading(false);
    }
  }, [statusFilter, tab, isFinancial]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const inspectPo = useCallback(async (po: any) => {
    setSelectedPo(po);
    try {
      const [d, logRes] = await Promise.all([
        shopErpApi.getPurchaseOrder(po._id),
        shopErpApi.getPurchaseLogistics(po._id).catch(() => null),
      ]);
      setPoDetail(d);
      setPoLogistics(logRes);
    } catch (err) {
      setError(formatErpError(err));
    }
  }, []);

  const handleSavePo = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving) return;
    setSaving(true);
    setError(null);
    try {
      if (editingPoId) {
        const updated = await shopErpApi.updatePurchaseOrder(editingPoId, {
          expectedDeliveryDate: poForm.expectedDeliveryDate || undefined,
          paymentTermsDays: Number(poForm.paymentTermsDays || 0),
          notes: poForm.notes,
        });
        setSuccess(`Updated PO ${updated.poNumber}.`);
        await inspectPo(updated);
      } else {
        const cleanItems = poForm.items
          .filter((it) => it.productId && Number(it.orderedPackages) > 0)
          .map((it) => ({
            companyId: it.companyId || poForm.companyId || undefined,
            category: it.category || undefined,
            productId: it.productId,
            orderedPackages: Number(it.orderedPackages),
            orderedQty: Number(it.orderedPackages),
            freeQty: Number(it.freeQty || 0),
            ratePerPackage: isFinancial && it.rate !== '' ? Number(it.rate) : undefined,
            rate: isFinancial && it.rate !== '' ? Number(it.rate) : undefined,
            gstPercent: isFinancial ? Number(it.gstPercent || 0) : 0,
            discountPercent: isFinancial ? Number(it.discountPercent || 0) : 0,
            taxBasis: it.taxBasis || 'exclusive',
          }));
        if (!cleanItems.length) {
          setError('Add at least one valid product line with positive ordered packages.');
          setSaving(false);
          return;
        }
        const created = await shopErpApi.createPurchaseOrder(
          {
            companyId: poForm.companyId || undefined,
            supplierId: poForm.supplierId,
            companyDealId: poForm.companyDealId || undefined,
            purchaseType: poForm.purchaseType,
            paymentType: poForm.paymentType,
            paymentTermsDays: Number(poForm.paymentTermsDays || 0),
            orderDiscountPercent: isFinancial ? Number(poForm.orderDiscountPercent || 0) : 0,
            orderDate: poForm.orderDate || undefined,
            expectedDeliveryDate: poForm.expectedDeliveryDate || undefined,
            notes: poForm.notes,
            items: cleanItems,
          },
          poKey
        );
        setSuccess(`Draft Purchase Order ${created.poNumber} created.`);
        await inspectPo(created);
      }
      setPoModalOpen(false);
      await loadAll();
    } catch (err) {
      setError(formatErpError(err));
    } finally {
      setSaving(false);
    }
  };

  const runTransition = async (action: 'approve' | 'order' | 'close' | 'cancel') => {
    if (!selectedPo || saving) return;
    setSaving(true);
    setError(null);
    try {
      if (action === 'cancel') {
        await shopErpApi.cancelPO(selectedPo._id, 'Cancelled from Admin ERP');
        setSuccess(`PO ${selectedPo.poNumber} cancelled.`);
      } else {
        await shopErpApi.transitionPO(selectedPo._id, action);
        setSuccess(`PO ${selectedPo.poNumber} transitioned via ${action.toUpperCase()}.`);
      }
      setConfirmState(null);
      await loadAll();
      await inspectPo(selectedPo);
    } catch (err) {
      setError(formatErpError(err));
    } finally {
      setSaving(false);
    }
  };

  const handleDispatch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedPo || saving) return;
    setSaving(true);
    setError(null);
    try {
      await shopErpApi.transitionPO(selectedPo._id, 'dispatch', dispForm);
      setDispatchOpen(false);
      setSuccess(`PO ${selectedPo.poNumber} marked DISPATCHED.`);
      await loadAll();
      await inspectPo(selectedPo);
    } catch (err) {
      setError(formatErpError(err));
    } finally {
      setSaving(false);
    }
  };

  const handleSaveLogistics = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedPo || saving) return;
    setSaving(true);
    setError(null);
    setLogisticsError(null);
    try {
      const hasExisting = (poLogistics?.shipments || []).length > 0;
      const body: Record<string, any> = {
        ...(hasExisting ? { shipmentId: poLogistics.shipments[0]._id } : {}),
        ownership: logForm.ownership,
        vehicleType: logForm.vehicleType,
        vehicleNumber: logForm.vehicleNumber.trim(),
        driverName: logForm.driverName.trim(),
        driverPhone: logForm.driverPhone.trim(),
        supplierLoadingLocation: logForm.supplierLoadingLocation.trim(),
        shopUnloadingLocation: logForm.shopUnloadingLocation.trim(),
        logisticsStatus: logForm.logisticsStatus,
        notes: logForm.notes.trim() || undefined,
        ...(logKey ? { idempotencyKey: logKey } : {}),
      };
      if (isFinancial) {
        if (Number(logForm.freightCost) > 0) body.freightCost = Number(logForm.freightCost);
        if (Number(logForm.fuelCost) > 0) body.fuelCost = Number(logForm.fuelCost);
        if (Number(logForm.loadingCost) > 0) body.loadingCost = Number(logForm.loadingCost);
        if (Number(logForm.unloadingCost) > 0) body.unloadingCost = Number(logForm.unloadingCost);
        body.paymentMethod = logForm.paymentMethod;
      }
      const logRes: any = await shopErpApi.savePurchaseLogistics(selectedPo._id, body, hasExisting);
      if (logRes?.shipment) {
        const sh = logRes.shipment;
        setPoLogistics((prev: any) => ({
          ...(prev || {}),
          logisticsStatus: sh.logisticsStatus,
          vehicleDetails: {
            ...(prev?.vehicleDetails || {}),
            ownership: sh.ownership,
            vehicleType: sh.vehicleType,
            vehicleNumber: sh.vehicleNumber,
            driverName: sh.driverName,
            driverPhone: sh.driverPhone,
          },
          shipments: [
            sh,
            ...((prev?.shipments || []).filter((s: any) => String(s._id) !== String(sh._id))),
          ],
        }));
      }
      setLogisticsError(null);
      setLogisticsOpen(false);
      setSuccess(`Logistics stage (${logForm.logisticsStatus}) saved cleanly. Stock updates ONLY on accepted GRN.`);
      await Promise.all([loadAll(), inspectPo(selectedPo)]);
    } catch (err) {
      const msg = formatErpError(err);
      setLogisticsError(msg);
      setError(msg);
      shopErpApi.getPurchaseLogistics(selectedPo._id).then((fresh) => {
        if (fresh) setPoLogistics(fresh);
      }).catch(() => null);
    } finally {
      setSaving(false);
    }
  };

  const openGrnModal = () => {
    if (!poDetail) return;
    setGrnKey(generateIdempotencyKey('grn'));
    setGrnInvoiceNo(poDetail.supplierInvoiceNumber || '');
    setGrnInvoiceDate(poDetail.supplierInvoiceDate ? String(poDetail.supplierInvoiceDate).slice(0, 10) : '');
    setGrnNotes('');
    setGrnLines(
      (poDetail.items || [])
        .map((it: any) => {
          const remaining = Math.max(0, Number(it.orderedQty || 0) - Number(it.receivedQty || 0));
          return {
            productId: String(it.productId?._id || it.productId),
            productName: it.productName || 'Product',
            remaining,
            acceptedQty: String(remaining),
            freeAcceptedQty: '0',
            damagedQty: '0',
            rejectedQty: '0',
            batchNumber: `${poDetail.poNumber?.slice(-4) || 'B'}-${String(it.productId).slice(-4)}`,
            manufactureDate: '',
            expiryDate: '',
            mrp: it.mrp ? String(it.mrp) : '',
          };
        })
        .filter((l: any) => l.remaining > 0)
    );
    setGrnOpen(true);
  };

  const handleReceiveGrn = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedPo || saving) return;
    setSaving(true);
    setError(null);
    try {
      const payloadLines = grnLines
        .filter((l) => Number(l.acceptedQty) > 0 || Number(l.freeAcceptedQty) > 0 || Number(l.damagedQty) > 0 || Number(l.rejectedQty) > 0)
        .map((l) => ({
          productId: l.productId,
          acceptedQty: Number(l.acceptedQty || 0),
          freeAcceptedQty: Number(l.freeAcceptedQty || 0),
          damagedQty: Number(l.damagedQty || 0),
          rejectedQty: Number(l.rejectedQty || 0),
          batchNumber: l.batchNumber.trim(),
          manufactureDate: l.manufactureDate || undefined,
          expiryDate: l.expiryDate || undefined,
          mrp: l.mrp ? Number(l.mrp) : undefined,
        }));
      await shopErpApi.receivePurchaseOrder(
        selectedPo._id,
        {
          items: payloadLines,
          supplierInvoiceNumber: grnInvoiceNo || undefined,
          supplierInvoiceDate: grnInvoiceDate || undefined,
          notes: grnNotes || undefined,
        },
        grnKey
      );
      setGrnOpen(false);
      setSuccess(`Goods receipt posted for ${selectedPo.poNumber} and active batches updated.`);
      await loadAll();
      await inspectPo(selectedPo);
    } catch (err) {
      setError(formatErpError(err));
    } finally {
      setSaving(false);
    }
  };

  const handleAddExpense = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedPo || saving) return;
    setSaving(true);
    setError(null);
    try {
      await shopErpApi.addPOExpense(
        selectedPo._id,
        {
          category: expForm.category,
          amount: Number(expForm.amount),
          paymentMethod: expForm.paymentMethod,
          referenceNumber: expForm.referenceNumber || undefined,
          notes: expForm.notes || undefined,
          vehicleDetails: expForm.vehicleNumber || expForm.driverName
            ? { vehicleNumber: expForm.vehicleNumber || undefined, driverName: expForm.driverName || undefined }
            : undefined,
        },
        expKey
      );
      setExpOpen(false);
      setSuccess(`Added ₹${expForm.amount} ${expForm.category} expense to ${selectedPo.poNumber}.`);
      setExpForm({ category: 'transport', amount: '', paymentMethod: 'Cash', referenceNumber: '', vehicleNumber: '', driverName: '', notes: '' });
      await inspectPo(selectedPo);
    } catch (err) {
      setError(formatErpError(err));
    } finally {
      setSaving(false);
    }
  };

  const handleAllocateExpenses = async () => {
    if (!selectedPo || saving) return;
    setSaving(true);
    setError(null);
    setAllocError(null);
    try {
      await shopErpApi.allocatePOExpenses(selectedPo._id, { allocationMethod: allocMethod }, generateIdempotencyKey('alloc'));
      setAllocError(null);
      setAllocConfirmOpen(false);
      setSuccess(`Allocated unallocated expenses pro-rata (${allocMethod}) across PO batches.`);
      await inspectPo(selectedPo);
    } catch (err) {
      const msg = formatErpError(err);
      setAllocError(msg);
      setError(msg);
    } finally {
      setSaving(false);
    }
  };

  const openPrintPo = async (id: string) => {
    try {
      const p = await shopErpApi.getPurchaseOrderPrint(id);
      setPrintPayload(p);
      setPrintOpen(true);
    } catch (err) {
      setError(formatErpError(err));
    }
  };

  const handleSaveReceiptCosting = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!costReceipt || saving) return;
    setSaving(true);
    try {
      await shopErpApi.submitReceiptCosting(costReceipt._id, { totalEffectiveCost: Number(costAmount) });
      setCostReceipt(null);
      setCostAmount('');
      setSuccess('Direct receipt costing updated.');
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
        title="Procurement, Purchase Orders, GRNs & Landed Cost"
        subtitle="Create multi-product POs, manage approvals & dispatch, record partial GRNs into FEFO batches & allocate freight expenses"
        breadcrumbs={[{ label: 'Shop ERP' }, { label: 'Purchases & GRN' }]}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Link to="/erp/purchase-calendar" className="erp-btn-secondary text-xs">
              <CalendarRange size={14} /> PO Calendar
            </Link>
            {canCreate && (
              <button
                type="button"
                onClick={() => {
                  setEditingPoId(null);
                  setPoKey(generateIdempotencyKey('po'));
                  setPoForm({
                    companyId: '',
                    supplierId: suppliers[0]?._id || '',
                    companyDealId: '',
                    purchaseType: 'owned',
                    paymentType: 'credit',
                    paymentTermsDays: '30',
                    orderDiscountPercent: '0',
                    orderDate: getIstDateKey(),
                    expectedDeliveryDate: '',
                    notes: '',
                    items: [
                      {
                        companyId: products[0]?.companyId ? String(products[0].companyId) : '',
                        category: products[0]?.category || '',
                        productId: products[0]?._id || '',
                        orderedPackages: '10',
                        freeQty: '0',
                        rate: '',
                        gstPercent: String(products[0]?.gstRate ?? 0),
                        discountPercent: '0',
                        taxBasis: (products[0]?.rateTaxBasis as 'exclusive' | 'inclusive') || 'exclusive',
                      },
                    ],
                  });
                  setPoModalOpen(true);
                }}
                className="erp-btn-primary text-xs"
              >
                <Plus size={15} /> Create Draft PO
              </button>
            )}
          </div>
        }
      />

      {error && <ErpErrorBanner message={error} onRetry={loadAll} onDismiss={() => setError(null)} />}
      {success && <ErpSuccessBanner message={success} onDismiss={() => setSuccess(null)} />}

      <div className="erp-card p-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2 flex-wrap">
          <button type="button" onClick={() => setTab('pos')} className={`px-3 py-1.5 rounded-md text-xs font-bold cursor-pointer ${tab === 'pos' ? 'bg-blue-700 text-white' : 'bg-slate-100 text-slate-700'}`}>
            Purchase Orders ({pos.length})
          </button>
          <button type="button" onClick={() => setTab('invoices')} className={`px-3 py-1.5 rounded-md text-xs font-bold cursor-pointer ${tab === 'invoices' ? 'bg-blue-700 text-white' : 'bg-amber-50 text-amber-900 border border-amber-200'}`}>
            Supplier Invoices &amp; Reconciliation ({openInvoicesCount} Pending Review)
          </button>
          <button type="button" onClick={() => setTab('receipts')} className={`px-3 py-1.5 rounded-md text-xs font-bold cursor-pointer ${tab === 'receipts' ? 'bg-blue-700 text-white' : 'bg-slate-100 text-slate-700'}`}>
            Direct Receipts Pending Costing ({pendingReceipts.length})
          </button>
        </div>

        <div className="flex items-center gap-2">
          {tab === 'pos' && (
            <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className="erp-input text-xs w-44">
              <option value="">All PO Statuses</option>
              <option value="DRAFT">DRAFT</option>
              <option value="APPROVED">APPROVED</option>
              <option value="ORDERED">ORDERED</option>
              <option value="DISPATCHED">DISPATCHED</option>
              <option value="PARTIALLY_RECEIVED">PARTIALLY RECEIVED</option>
              <option value="RECEIVED">RECEIVED</option>
              <option value="CLOSED">CLOSED</option>
              <option value="CANCELLED">CANCELLED</option>
            </select>
          )}
          <button type="button" onClick={loadAll} className="erp-btn-secondary text-xs">
            <RefreshCw size={13} /> Refresh
          </button>
        </div>
      </div>

      {loading ? (
        <ErpLoadingState />
      ) : tab === 'pos' ? (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <div className="erp-card overflow-hidden lg:col-span-5">
            {pos.length === 0 ? (
              <ErpEmptyState title="No Purchase Orders" description="Create a Draft Purchase Order to begin procurement." />
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left erp-table">
                  <thead>
                    <tr>
                      <th>PO # / Date</th>
                      <th>Supplier & Type</th>
                      {isFinancial && <th className="text-right">Expected / Paid</th>}
                      <th>Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {pos.map((po) => (
                      <tr
                        key={po._id}
                        onClick={() => inspectPo(po)}
                        className={`cursor-pointer ${selectedPo?._id === po._id ? 'bg-blue-50/80' : ''}`}
                      >
                        <td>
                          <p className="font-mono font-bold text-blue-900">{po.poNumber}</p>
                          <p className="text-[11px] text-slate-500">{formatDateDMY(po.orderDate || po.createdAt)}</p>
                        </td>
                        <td className="text-xs">
                          <p className="font-semibold">{po.supplierId?.name || po.supplierName || 'Supplier'}</p>
                          <ErpStatusBadge status={po.purchaseType || 'owned'} />
                        </td>
                        {isFinancial && (
                          <td className="text-right text-xs">
                            <p className="font-bold">{formatINRFromPair(po.totalExpectedAmountPaise, po.totalExpectedAmount)}</p>
                            <p className="text-[11px] text-emerald-700">Paid {formatINRFromPair(po.paidAmountPaise, po.paidAmount)}</p>
                          </td>
                        )}
                        <td><ErpStatusBadge status={po.status} /></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* PO Workflow & GRN Workspace */}
          <div className="erp-card p-5 lg:col-span-7 space-y-4">
            {!poDetail ? (
              <div className="text-center py-14 text-xs text-slate-500">
                <ClipboardList size={30} className="mx-auto mb-2 text-slate-300" />
                Select a Purchase Order to view line items, state actions, GRNs, printable view & freight allocation.
              </div>
            ) : (
              <>
                <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-200 pb-3">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="text-base font-bold text-slate-900 font-mono">{poDetail.poNumber}</h3>
                      <ErpStatusBadge status={poDetail.status} />
                      <ErpStatusBadge status={poDetail.purchaseType || 'owned'} />
                      {poDetail.reconciliationStatus && (
                        <ErpStatusBadge
                          status={poDetail.reconciliationStatus === 'Discrepancy' ? 'rejected' : poDetail.reconciliationStatus === 'Completed' ? 'received' : 'partial'}
                          label={`Recon: ${poDetail.reconciliationStatus}`}
                        />
                      )}
                    </div>
                    <p className="text-xs text-slate-500 mt-0.5">
                      Supplier: {poDetail.supplierId?.name || poDetail.supplierName} · Invoice: {poDetail.supplierInvoiceNumber || 'Pending'}
                    </p>
                  </div>
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <button type="button" onClick={() => openPrintPo(poDetail._id)} className="erp-btn-secondary text-xs py-1 px-2">
                      <Printer size={13} /> Print PO
                    </button>
                    {canCreate && ['DRAFT', 'draft'].includes(poDetail.status) && isFinancial && (
                      <button
                        type="button"
                        onClick={() => setConfirmState({
                          open: true,
                          title: `Approve PO ${poDetail.poNumber}`,
                          description: 'Transition Purchase Order from DRAFT to APPROVED so stock inward can be authorized?',
                          onRun: () => runTransition('approve'),
                        })}
                        className="erp-btn-primary text-xs py-1 px-2.5"
                      >
                        <CheckCircle2 size={13} /> Approve
                      </button>
                    )}
                    {canCreate && poDetail.status === 'APPROVED' && (
                      <button
                        type="button"
                        onClick={() => setConfirmState({
                          open: true,
                          title: `Mark ${poDetail.poNumber} Ordered`,
                          description: 'Confirm PO has been placed with the supplier?',
                          onRun: () => runTransition('order'),
                        })}
                        className="erp-btn-primary text-xs py-1 px-2.5"
                      >
                        Mark Ordered
                      </button>
                    )}
                    {canCreate && ['APPROVED', 'ORDERED'].includes(poDetail.status) && (
                      <button type="button" onClick={() => setDispatchOpen(true)} className="erp-btn-secondary text-xs py-1 px-2">
                        <Truck size={13} /> Dispatch Info
                      </button>
                    )}
                    {canLogistics && (
                      <button
                        type="button"
                        onClick={() => {
                          const s = poLogistics?.shipments?.[0];
                          setLogForm({
                            ownership: (s?.ownership || 'hired') as any,
                            vehicleType: s?.vehicleType || 'lorry',
                            vehicleNumber: s?.vehicleNumber || '',
                            driverName: s?.driverName || '',
                            driverPhone: s?.driverPhone || '',
                            supplierLoadingLocation: s?.supplierLoadingLocation || poLogistics?.supplierLoadingLocation || '',
                            shopUnloadingLocation: s?.shopUnloadingLocation || poLogistics?.shopUnloadingLocation || 'Kakatiya Aqua Needs Main Godown',
                            logisticsStatus: s?.logisticsStatus && s.logisticsStatus !== 'grn_completed' ? s.logisticsStatus : 'dispatched',
                            freightCost: '',
                            fuelCost: '',
                            loadingCost: '',
                            unloadingCost: '',
                            paymentMethod: 'Cash',
                            notes: s?.notes || '',
                          });
                          setLogisticsError(null);
                          setLogKey(generateIdempotencyKey('log'));
                          setLogisticsOpen(true);
                        }}
                        className="erp-btn-secondary text-xs py-1 px-2"
                      >
                        <Truck size={13} /> Vehicle / Logistics
                      </button>
                    )}
                    {canReceive && ['APPROVED', 'ORDERED', 'DISPATCHED', 'PARTIALLY_RECEIVED', 'sent', 'partially_received'].includes(poDetail.status) && (
                      <button type="button" onClick={openGrnModal} className="erp-btn-primary text-xs py-1 px-2.5">
                        <Layers size={13} /> Receive GRN
                      </button>
                    )}
                    {canCreate && poDetail.status === 'RECEIVED' && (
                      <button
                        type="button"
                        onClick={() => setConfirmState({
                          open: true,
                          title: `Close PO ${poDetail.poNumber}`,
                          description: 'Close completed Purchase Order?',
                          onRun: () => runTransition('close'),
                        })}
                        className="erp-btn-secondary text-xs py-1 px-2"
                      >
                        Close PO
                      </button>
                    )}
                    {canCreate && ['DRAFT', 'APPROVED', 'ORDERED'].includes(poDetail.status) && (
                      <button
                        type="button"
                        onClick={() => setConfirmState({
                          open: true,
                          title: `Cancel PO ${poDetail.poNumber}`,
                          description: 'Soft-cancel this Purchase Order? No stock will be altered.',
                          tone: 'danger',
                          onRun: () => runTransition('cancel'),
                        })}
                        className="text-xs font-bold text-rose-700 hover:underline px-2 cursor-pointer"
                      >
                        Cancel
                      </button>
                    )}
                  </div>
                </div>

                {/* Line Items */}
                <div className="overflow-x-auto border border-slate-200 rounded-lg">
                  <table className="w-full text-left erp-table">
                    <thead>
                      <tr>
                        <th>Product / Brand / Pack</th>
                        <th className="text-right">Ord Pkgs</th>
                        <th className="text-right">Recd</th>
                        <th className="text-right">Pend</th>
                        <th className="text-right">Free</th>
                        {isFinancial && <th className="text-right">Agreed Rate/Pkg → Total</th>}
                      </tr>
                    </thead>
                    <tbody>
                      {(poDetail.items || []).map((it: any, idx: number) => {
                        const ord = Number(it.orderedPackages ?? it.orderedQty ?? 0);
                        const rec = Number(it.receivedPackages ?? it.receivedQty ?? 0);
                        const pend = Math.max(0, Math.round((ord - rec) * 1000) / 1000);
                        return (
                          <tr key={idx}>
                            <td className="text-xs">
                              <p className="font-bold text-slate-900">{it.productName}</p>
                              <p className="text-[11px] text-slate-500">
                                {it.brandName || '—'} · {it.category || 'Product'} ·{' '}
                                <strong>{it.packageType || 'Bag'}</strong> ({it.packSize || 1} {it.measurementUnit || it.unit})
                              </p>
                            </td>
                            <td className="text-right font-mono">{ord}</td>
                            <td className="text-right font-mono font-bold">{rec}</td>
                            <td className="text-right font-mono text-amber-800">{pend}</td>
                            <td className="text-right text-emerald-700 font-mono">{it.freeQty || 0}</td>
                            {isFinancial && (
                              <td className="text-right text-xs font-mono">
                                {formatINRFromPair(it.ratePerPackagePaise ?? it.ratePaise, it.ratePerPackage ?? it.rate)} →{' '}
                                <strong>{formatINRFromPair(it.totalAmountPaise, it.totalAmount)}</strong>
                              </td>
                            )}
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>

                {/* Vehicle & Logistics Status */}
                <div className="p-3 rounded-lg border border-blue-200 bg-blue-50/50 text-xs space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h4 className="font-bold text-blue-950 flex items-center gap-1.5">
                      <Truck size={14} className="text-blue-700" /> Vehicle &amp; Delivery Logistics
                    </h4>
                    <ErpStatusBadge status={poLogistics?.logisticsStatus || poDetail.logisticsStatus || 'awaiting_loading'} />
                  </div>
                  {(poLogistics?.shipments || []).length > 0 ? (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 text-[11px] text-slate-700">
                      <p><strong>Vehicle:</strong> {poLogistics.shipments[0].vehicleNumber || '—'} ({poLogistics.shipments[0].ownership === 'own' ? 'Own Vehicle' : 'Hired Vehicle'} · {poLogistics.shipments[0].vehicleType})</p>
                      <p><strong>Driver:</strong> {poLogistics.shipments[0].driverName || '—'} {poLogistics.shipments[0].driverPhone ? `(${poLogistics.shipments[0].driverPhone})` : ''}</p>
                      <p><strong>Loading Loc:</strong> {poLogistics.shipments[0].supplierLoadingLocation || '—'}</p>
                      <p><strong>Unloading Loc:</strong> {poLogistics.shipments[0].shopUnloadingLocation || '—'}</p>
                    </div>
                  ) : (
                    <p className="text-[11px] text-slate-500">No vehicle/logistics record added yet. Stock updates ONLY after accepted GRN below.</p>
                  )}
                </div>

                {/* GRNs List */}
                <div>
                  <h4 className="text-xs font-bold uppercase text-slate-500 mb-1.5">Goods Receipts ({poDetail.goodsReceipts?.length || 0})</h4>
                  {(poDetail.goodsReceipts || []).length === 0 ? (
                    <p className="text-xs text-slate-500">No GRNs recorded yet.</p>
                  ) : (
                    <div className="space-y-1.5">
                      {(poDetail.goodsReceipts || []).map((gr: any) => (
                        <div key={gr._id} className="p-2.5 rounded border border-slate-200 bg-slate-50 text-xs flex justify-between">
                          <div>
                            <span className="font-mono font-bold">{gr.receiptNumber}</span> · {formatDateDMY(gr.receiptDate || gr.createdAt)}
                            {gr.supplierInvoiceNumber && <span className="ml-2 text-slate-500">Inv: {gr.supplierInvoiceNumber}</span>}
                          </div>
                          {isFinancial && <span className="font-bold">{formatINRFromPair(gr.totalExpectedCostPaise)}</span>}
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* Expenses & Allocation (Financial Only) */}
                {isFinancial ? (
                  <div className="border-t border-slate-200 pt-3 space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h4 className="text-xs font-bold uppercase text-slate-600">
                        Transport, Loading & Labour Expenses ({poDetail.expenses?.length || 0})
                      </h4>
                      {canExpenses && (
                        <div className="flex items-center gap-2">
                          <button type="button" onClick={() => { setExpKey(generateIdempotencyKey('exp')); setExpOpen(true); }} className="erp-btn-secondary text-xs py-1 px-2">
                            <Plus size={12} /> Add Expense
                          </button>
                          {(poDetail.expenses || []).some((e: any) => !e.allocatedToBatches) && (() => {
                            const hasReceivedBatches = (poDetail.goodsReceipts || []).some((gr: any) =>
                              (gr.items || []).some((it: any) => Boolean(it.batchId))
                            );
                            return (
                              <button
                                type="button"
                                disabled={!hasReceivedBatches}
                                title={
                                  hasReceivedBatches
                                    ? 'Allocate unallocated PO expenses into received batch landed costs'
                                    : 'Post a Goods Receipt (GRN) with received stock batches before allocating expenses'
                                }
                                onClick={() => {
                                  setAllocError(null);
                                  setAllocConfirmOpen(true);
                                }}
                                className="erp-btn-primary text-xs py-1 px-2 disabled:opacity-50 disabled:cursor-not-allowed"
                              >
                                Allocate to Batches
                              </button>
                            );
                          })()}
                        </div>
                      )}
                    </div>
                    {(poDetail.expenses || []).some((e: any) => !e.allocatedToBatches) &&
                      !(poDetail.goodsReceipts || []).some((gr: any) =>
                        (gr.items || []).some((it: any) => Boolean(it.batchId))
                      ) && (
                        <div className="p-2 rounded bg-amber-50 border border-amber-200 text-xs text-amber-900">
                          Awaiting Goods Receipt (GRN) stock batches: Approve/Order this PO and complete Stock Inward GRN first before allocating transport/freight costs into batch landed cost.
                        </div>
                      )}
                    {(poDetail.expenses || []).map((exp: any) => (
                      <div key={exp._id} className="p-2 rounded border border-slate-200 text-xs flex justify-between items-center">
                        <div>
                          <span className="font-bold uppercase">{exp.category}</span> · {exp.notes || exp.referenceNumber || 'Expense'}
                          {exp.vehicleDetails?.vehicleNumber && <span className="ml-1 text-slate-500">({exp.vehicleDetails.vehicleNumber})</span>}
                        </div>
                        <div className="flex items-center gap-2">
                          <span className="font-bold">{formatINRFromPair(exp.amountPaise, exp.amount)}</span>
                          <ErpStatusBadge status={exp.allocatedToBatches ? 'allocated' : 'pending'} label={exp.allocatedToBatches ? 'ALLOCATED' : 'UNALLOCATED'} />
                        </div>
                      </div>
                    ))}
                  </div>
                ) : (
                  <ErpRestrictedPanel title="Expenses & Landed Cost Hidden" description="Purchase rates, transport/loading expenses, and batch landed cost allocation are restricted to Financial Admins." />
                )}
              </>
            )}
          </div>
        </div>
      ) : tab === 'invoices' ? (
        <SupplierInvoiceReconcilePanel
          isFinancial={isFinancial}
          canReceive={canReceive}
          selectedPoIdFilter={selectedPo?._id}
          onInvoiceUpdated={() => {
            void loadAll();
            if (selectedPo) void inspectPo(selectedPo);
          }}
        />
      ) : (
        <div className="erp-card overflow-hidden">
          {!isFinancial ? (
            <div className="p-5">
              <ErpRestrictedPanel title="Receipt Costing Restricted" description="Only Owner and Finance Admin can finalize purchase costs on direct stock receipts." />
            </div>
          ) : pendingReceipts.length === 0 ? (
            <ErpEmptyState title="No Direct Receipts Pending Costing" description="All direct receipts have completed financial costing." />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left erp-table">
                <thead>
                  <tr>
                    <th>Receipt / Invoice #</th>
                    <th>Supplier</th>
                    <th>Date</th>
                    <th>Items</th>
                    <th>Action</th>
                  </tr>
                </thead>
                <tbody>
                  {pendingReceipts.map((r) => (
                    <tr key={r._id}>
                      <td className="font-mono font-bold">{r.invoiceNumber}</td>
                      <td>{r.supplier}</td>
                      <td>{formatDateDMY(r.receiptDate || r.createdAt)}</td>
                      <td>{r.items?.length || 0} items</td>
                      <td>
                        <button type="button" onClick={() => setCostReceipt(r)} className="text-xs font-bold text-blue-700 hover:underline cursor-pointer">
                          Enter Effective Cost
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* Create Draft PO Modal */}
      <ErpModal open={poModalOpen} onClose={() => setPoModalOpen(false)} title="Create Draft Purchase Order" size="xl">
        <form onSubmit={handleSavePo} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="text-xs font-bold text-slate-700">Supplier *</label>
              <select required value={poForm.supplierId} onChange={(e) => setPoForm({ ...poForm, supplierId: e.target.value })} className="erp-input mt-1">
                <option value="">-- Select Supplier --</option>
                {suppliers.map((s) => <option key={s._id} value={s._id}>{s.name}</option>)}
              </select>
            </div>
            <div>
              <label className="text-xs font-bold text-slate-700">Company Master</label>
              <select value={poForm.companyId} onChange={(e) => setPoForm({ ...poForm, companyId: e.target.value })} className="erp-input mt-1">
                <option value="">-- Optional --</option>
                {companies.map((c) => <option key={c._id} value={c._id}>{c.name}</option>)}
              </select>
            </div>
            <div>
              <label className="text-xs font-bold text-slate-700">Promotional Deal / Consignment</label>
              <select value={poForm.companyDealId} onChange={(e) => setPoForm({ ...poForm, companyDealId: e.target.value })} className="erp-input mt-1">
                <option value="">-- Optional --</option>
                {deals.map((d) => <option key={d._id} value={d._id}>{d.title}</option>)}
              </select>
            </div>
            <div>
              <label className="text-xs font-bold text-slate-700">Ownership Type *</label>
              <select value={poForm.purchaseType} onChange={(e) => setPoForm({ ...poForm, purchaseType: e.target.value })} className="erp-input mt-1">
                <option value="owned">Owned Purchase</option>
                <option value="consignment">Company Consignment (Pay as Sold)</option>
              </select>
            </div>
            <div>
              <label className="text-xs font-bold text-slate-700">Payment Type</label>
              <select value={poForm.paymentType} onChange={(e) => setPoForm({ ...poForm, paymentType: e.target.value })} className="erp-input mt-1">
                <option value="credit">Credit</option>
                <option value="cash">Cash / Immediate</option>
              </select>
            </div>
            <div>
              <label className="text-xs font-bold text-slate-700">Order Date *</label>
              <input type="date" required value={poForm.orderDate} onChange={(e) => setPoForm({ ...poForm, orderDate: e.target.value })} className="erp-input mt-1" />
            </div>
            <div>
              <label className="text-xs font-bold text-slate-700">Expected Delivery Date</label>
              <input type="date" value={poForm.expectedDeliveryDate} onChange={(e) => setPoForm({ ...poForm, expectedDeliveryDate: e.target.value })} className="erp-input mt-1" />
            </div>
          </div>

          <div className="space-y-2 border border-slate-200 rounded-lg p-3 bg-slate-50">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold uppercase text-slate-700">PO Products (Package Quantities &amp; Agreed Rate / Package)</span>
              <button
                type="button"
                onClick={() =>
                  setPoForm((p) => ({
                    ...p,
                    items: [
                      ...p.items,
                      {
                        companyId: p.companyId || '',
                        category: '',
                        productId: products[0]?._id || '',
                        orderedPackages: '1',
                        freeQty: '0',
                        rate: '',
                        gstPercent: String(products[0]?.gstRate ?? 0),
                        discountPercent: '0',
                        taxBasis: (products[0]?.rateTaxBasis as 'exclusive' | 'inclusive') || 'exclusive',
                      },
                    ],
                  }))
                }
                className="text-xs font-bold text-blue-700 hover:underline cursor-pointer"
              >
                + Add Product Line
              </button>
            </div>
            {poForm.items.map((line, idx) => {
              const filteredProds = products.filter((p) => {
                if (line.companyId) {
                  const selComp = companies.find((c) => c._id === line.companyId);
                  const matchesComp =
                    String(p.companyId || '') === line.companyId ||
                    String(p.brandId || '') === line.companyId ||
                    (selComp?.name && String(p.company || '').toLowerCase() === selComp.name.toLowerCase());
                  if (!matchesComp) return false;
                }
                if (line.category && p.category !== line.category) return false;
                return true;
              });
              const selProd = products.find((p) => p._id === line.productId);
              const qtyNum = Number(line.orderedPackages || 0);
              const rateNum = Number(line.rate || 0);
              const discNum = Number(line.discountPercent || 0);
              const gstNum = Number(line.gstPercent || 0);
              const netRate = rateNum * (1 - discNum / 100);
              const estLineTotal =
                line.taxBasis === 'inclusive'
                  ? qtyNum * netRate
                  : qtyNum * netRate * (1 + gstNum / 100);
              return (
                <div key={idx} className="space-y-2 bg-white p-2.5 rounded border border-slate-200">
                  <div className="grid grid-cols-1 sm:grid-cols-6 gap-2 items-center">
                    <select
                      value={line.companyId}
                      onChange={(e) => {
                        const next = [...poForm.items];
                        next[idx].companyId = e.target.value;
                        next[idx].productId = '';
                        setPoForm({ ...poForm, items: next });
                      }}
                      className="erp-input text-xs"
                    >
                      <option value="">All Brands</option>
                      {companies.map((c) => <option key={c._id} value={c._id}>{c.name}</option>)}
                    </select>
                    <select
                      value={line.category}
                      onChange={(e) => {
                        const next = [...poForm.items];
                        next[idx].category = e.target.value;
                        next[idx].productId = '';
                        setPoForm({ ...poForm, items: next });
                      }}
                      className="erp-input text-xs"
                    >
                      <option value="">All Categories</option>
                      {['Feed', 'Medicine', 'Mineral', 'Probiotic', 'Disinfectant', 'Chemical', 'Equipment', 'IoT', 'Packaging', 'Other'].map((c) => (
                        <option key={c} value={c}>{c}</option>
                      ))}
                    </select>
                    <select
                      required
                      value={line.productId}
                      onChange={(e) => {
                        const prod = products.find((p) => p._id === e.target.value);
                        const next = [...poForm.items];
                        next[idx].productId = e.target.value;
                        if (prod) {
                          next[idx].category = prod.category || next[idx].category;
                          next[idx].gstPercent = String(prod.gstRate ?? 0);
                          next[idx].taxBasis = (prod.rateTaxBasis as 'exclusive' | 'inclusive') || 'exclusive';
                        }
                        setPoForm({ ...poForm, items: next });
                      }}
                      className="erp-input text-xs sm:col-span-3"
                    >
                      <option value="">-- Select Product --</option>
                      {filteredProds.map((p) => (
                        <option key={p._id} value={p._id}>
                          {p.code} — {p.name} ({p.packageType || 'Bag'} · {p.packSize || 1} {p.unit || p.baseStockUnit})
                        </option>
                      ))}
                    </select>
                    <div className="text-[11px] font-semibold text-blue-900 bg-blue-50 px-2 py-1 rounded text-center">
                      {selProd ? `${selProd.packageType || 'Bag'} (${selProd.packSize || 1} ${selProd.unit || selProd.baseStockUnit})` : 'Package'}
                    </div>
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-6 gap-2 items-center">
                    <input
                      required
                      type="number"
                      min="0.01"
                      step="0.01"
                      placeholder="Ord Pkgs *"
                      value={line.orderedPackages}
                      onChange={(e) => {
                        const next = [...poForm.items];
                        next[idx].orderedPackages = e.target.value;
                        setPoForm({ ...poForm, items: next });
                      }}
                      className="erp-input text-xs"
                    />
                    <input
                      type="number"
                      min="0"
                      placeholder="Free Pkgs"
                      value={line.freeQty}
                      onChange={(e) => {
                        const next = [...poForm.items];
                        next[idx].freeQty = e.target.value;
                        setPoForm({ ...poForm, items: next });
                      }}
                      className="erp-input text-xs"
                    />
                    {isFinancial && (
                      <>
                        <input
                          type="number"
                          min="0"
                          step="0.01"
                          placeholder="Rate/Pkg ₹"
                          value={line.rate}
                          onChange={(e) => {
                            const next = [...poForm.items];
                            next[idx].rate = e.target.value;
                            setPoForm({ ...poForm, items: next });
                          }}
                          className="erp-input text-xs"
                        />
                        <input
                          type="number"
                          min="0"
                          max="100"
                          step="0.5"
                          placeholder="GST %"
                          value={line.gstPercent}
                          onChange={(e) => {
                            const next = [...poForm.items];
                            next[idx].gstPercent = e.target.value;
                            setPoForm({ ...poForm, items: next });
                          }}
                          className="erp-input text-xs"
                        />
                        <input
                          type="number"
                          min="0"
                          max="100"
                          step="0.1"
                          placeholder="Disc %"
                          value={line.discountPercent}
                          onChange={(e) => {
                            const next = [...poForm.items];
                            next[idx].discountPercent = e.target.value;
                            setPoForm({ ...poForm, items: next });
                          }}
                          className="erp-input text-xs"
                        />
                        <div className="text-right font-mono text-xs font-bold text-slate-800">
                          {formatINR(estLineTotal)}
                        </div>
                      </>
                    )}
                  </div>
                </div>
              );
            })}
            {isFinancial && (
              <div className="flex justify-end text-xs font-bold text-blue-950 pt-1">
                Estimated Order Total:{' '}
                {formatINR(
                  poForm.items.reduce((sum, line) => {
                    const q = Number(line.orderedPackages || 0);
                    const r = Number(line.rate || 0) * (1 - Number(line.discountPercent || 0) / 100);
                    const g = Number(line.gstPercent || 0);
                    return sum + (line.taxBasis === 'inclusive' ? q * r : q * r * (1 + g / 100));
                  }, 0)
                )}
              </div>
            )}
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setPoModalOpen(false)} className="erp-btn-secondary">Cancel</button>
            <button type="submit" disabled={saving} className="erp-btn-primary">Create Draft PO</button>
          </div>
        </form>
      </ErpModal>

      {/* Dispatch Modal */}
      <ErpModal open={dispatchOpen} onClose={() => setDispatchOpen(false)} title={`Dispatch Tracking — ${selectedPo?.poNumber || ''}`} size="md">
        <form onSubmit={handleDispatch} className="space-y-3">
          <div>
            <label className="text-xs font-bold text-slate-700">Supplier Invoice Number</label>
            <input value={dispForm.supplierInvoiceNumber} onChange={(e) => setDispForm({ ...dispForm, supplierInvoiceNumber: e.target.value })} className="erp-input mt-1" />
          </div>
          <div>
            <label className="text-xs font-bold text-slate-700">Supplier Invoice Date</label>
            <input type="date" value={dispForm.supplierInvoiceDate} onChange={(e) => setDispForm({ ...dispForm, supplierInvoiceDate: e.target.value })} className="erp-input mt-1" />
          </div>
          <div>
            <label className="text-xs font-bold text-slate-700">Dispatch / Vehicle Remarks</label>
            <input value={dispForm.reason} onChange={(e) => setDispForm({ ...dispForm, reason: e.target.value })} className="erp-input mt-1" />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setDispatchOpen(false)} className="erp-btn-secondary">Cancel</button>
            <button type="submit" disabled={saving} className="erp-btn-primary">Confirm Dispatch</button>
          </div>
        </form>
      </ErpModal>

      {/* Receive GRN Modal */}
      <ErpModal open={grnOpen} onClose={() => setGrnOpen(false)} title={`Record Partial / Full GRN — ${selectedPo?.poNumber || ''}`} size="xl">
        <form onSubmit={handleReceiveGrn} className="space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="text-xs font-bold text-slate-700">Supplier Invoice #</label>
              <input value={grnInvoiceNo} onChange={(e) => setGrnInvoiceNo(e.target.value)} className="erp-input mt-1" />
            </div>
            <div>
              <label className="text-xs font-bold text-slate-700">Supplier Invoice Date</label>
              <input type="date" value={grnInvoiceDate} onChange={(e) => setGrnInvoiceDate(e.target.value)} className="erp-input mt-1" />
            </div>
            <div>
              <label className="text-xs font-bold text-slate-700">GRN Notes</label>
              <input value={grnNotes} onChange={(e) => setGrnNotes(e.target.value)} className="erp-input mt-1" />
            </div>
          </div>

          {grnLines.length === 0 ? (
            <p className="text-xs text-slate-500">All items on this PO are already fully received.</p>
          ) : (
            <div className="overflow-x-auto border border-slate-200 rounded-lg">
              <table className="w-full text-left erp-table">
                <thead>
                  <tr>
                    <th>Product</th>
                    <th>Rem</th>
                    <th>Accepted</th>
                    <th>Free Acc</th>
                    <th>Damaged</th>
                    <th>Rejected</th>
                    <th>Batch # *</th>
                    <th>Expiry Date</th>
                  </tr>
                </thead>
                <tbody>
                  {grnLines.map((l, idx) => (
                    <tr key={l.productId}>
                      <td className="text-xs font-semibold">{l.productName}</td>
                      <td className="font-bold">{l.remaining}</td>
                      <td><input type="number" min="0" step="0.01" value={l.acceptedQty} onChange={(e) => { const n = [...grnLines]; n[idx].acceptedQty = e.target.value; setGrnLines(n); }} className="erp-input text-xs w-20" /></td>
                      <td><input type="number" min="0" step="0.01" value={l.freeAcceptedQty} onChange={(e) => { const n = [...grnLines]; n[idx].freeAcceptedQty = e.target.value; setGrnLines(n); }} className="erp-input text-xs w-20" /></td>
                      <td><input type="number" min="0" step="0.01" value={l.damagedQty} onChange={(e) => { const n = [...grnLines]; n[idx].damagedQty = e.target.value; setGrnLines(n); }} className="erp-input text-xs w-20" /></td>
                      <td><input type="number" min="0" step="0.01" value={l.rejectedQty} onChange={(e) => { const n = [...grnLines]; n[idx].rejectedQty = e.target.value; setGrnLines(n); }} className="erp-input text-xs w-20" /></td>
                      <td><input required value={l.batchNumber} onChange={(e) => { const n = [...grnLines]; n[idx].batchNumber = e.target.value; setGrnLines(n); }} className="erp-input text-xs w-28 font-mono" /></td>
                      <td><input type="date" value={l.expiryDate} onChange={(e) => { const n = [...grnLines]; n[idx].expiryDate = e.target.value; setGrnLines(n); }} className="erp-input text-xs w-36" /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setGrnOpen(false)} className="erp-btn-secondary">Cancel</button>
            <button type="submit" disabled={saving || grnLines.length === 0} className="erp-btn-primary">Post Goods Receipt</button>
          </div>
        </form>
      </ErpModal>

      {/* Expense Modal */}
      <ErpModal open={expOpen} onClose={() => setExpOpen(false)} title={`Add PO Procurement Expense — ${selectedPo?.poNumber || ''}`} size="md">
        <form onSubmit={handleAddExpense} className="space-y-3">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-xs font-bold text-slate-700">Expense Category *</label>
              <select value={expForm.category} onChange={(e) => setExpForm({ ...expForm, category: e.target.value })} className="erp-input mt-1">
                <option value="transport">Transport</option>
                <option value="truck_rent">Truck Rent</option>
                <option value="own_vehicle_fuel">Own Vehicle Fuel</option>
                <option value="loading">Loading</option>
                <option value="unloading">Unloading</option>
                <option value="labour">Labour</option>
                <option value="other">Other</option>
              </select>
            </div>
            <div>
              <label className="text-xs font-bold text-slate-700">Amount (₹) *</label>
              <input required type="number" min="0" step="0.01" value={expForm.amount} onChange={(e) => setExpForm({ ...expForm, amount: e.target.value })} className="erp-input mt-1" />
            </div>
            <div>
              <label className="text-xs font-bold text-slate-700">Vehicle #</label>
              <input value={expForm.vehicleNumber} onChange={(e) => setExpForm({ ...expForm, vehicleNumber: e.target.value })} className="erp-input mt-1 font-mono" />
            </div>
            <div>
              <label className="text-xs font-bold text-slate-700">Driver Name</label>
              <input value={expForm.driverName} onChange={(e) => setExpForm({ ...expForm, driverName: e.target.value })} className="erp-input mt-1" />
            </div>
          </div>
          <div>
            <label className="text-xs font-bold text-slate-700">Notes</label>
            <input value={expForm.notes} onChange={(e) => setExpForm({ ...expForm, notes: e.target.value })} className="erp-input mt-1" />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setExpOpen(false)} className="erp-btn-secondary">Cancel</button>
            <button type="submit" disabled={saving} className="erp-btn-primary">Save Expense</button>
          </div>
        </form>
      </ErpModal>

      {/* Printable PO Modal */}
      <ErpModal open={printOpen} onClose={() => setPrintOpen(false)} title="Printable Purchase Order" size="xl">
        {printPayload && (
          <ErpPrintLetterhead documentTitle="PURCHASE ORDER" documentNumber={printPayload.purchaseOrder?.poNumber} generatedAt={printPayload.printedAt}>
            <div className="grid grid-cols-2 gap-4 text-xs bg-slate-50 p-3 rounded border border-slate-200">
              <div>
                <p className="font-bold text-slate-700 uppercase">Supplier</p>
                <p className="font-bold text-slate-900">{printPayload.supplier?.name || 'Supplier'}</p>
                <p>{printPayload.supplier?.phoneNumber || ''}</p>
              </div>
              <div>
                <p className="font-bold text-slate-700 uppercase">Order Info</p>
                <p>Status: <strong>{printPayload.purchaseOrder?.status}</strong></p>
                <p>Type: <strong>{printPayload.purchaseOrder?.purchaseType || 'owned'}</strong></p>
              </div>
            </div>
            <table className="w-full text-left erp-table border border-slate-200">
              <thead>
                <tr>
                  <th>Product</th>
                  <th className="text-right">Ordered Qty</th>
                  <th className="text-right">Free Qty</th>
                  {isFinancial && <th className="text-right">Total</th>}
                </tr>
              </thead>
              <tbody>
                {(printPayload.purchaseOrder?.items || []).map((it: any, idx: number) => (
                  <tr key={idx}>
                    <td>{it.productName}</td>
                    <td className="text-right">{it.orderedQty}</td>
                    <td className="text-right">{it.freeQty || 0}</td>
                    {isFinancial && <td className="text-right font-bold">{formatINRFromPair(it.totalAmountPaise, it.totalAmount)}</td>}
                  </tr>
                ))}
              </tbody>
            </table>
          </ErpPrintLetterhead>
        )}
      </ErpModal>

      {/* Allocate Expenses Confirm */}
      <ErpModal open={allocConfirmOpen} onClose={() => { setAllocConfirmOpen(false); setAllocError(null); }} title="Allocate Expenses to Batches" size="md">
        <div className="space-y-3">
          {allocError && <ErpErrorBanner message={allocError} onDismiss={() => setAllocError(null)} />}
          <p className="text-xs text-slate-600">Distribute unallocated PO transport, loading & labour charges into received batch landed costs:</p>
          <select value={allocMethod} onChange={(e) => setAllocMethod(e.target.value as any)} className="erp-input text-xs">
            <option value="by_value">Pro-Rata by Line Value (Recommended)</option>
            <option value="by_quantity">Pro-Rata by Base Quantity</option>
          </select>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => { setAllocConfirmOpen(false); setAllocError(null); }} className="erp-btn-secondary">Cancel</button>
            <button type="button" disabled={saving} onClick={handleAllocateExpenses} className="erp-btn-primary">Confirm Allocation</button>
          </div>
        </div>
      </ErpModal>

      {/* Direct Receipt Costing */}
      <ErpModal open={Boolean(costReceipt)} onClose={() => setCostReceipt(null)} title={`Finalize Costing — ${costReceipt?.invoiceNumber || ''}`} size="md">
        <form onSubmit={handleSaveReceiptCosting} className="space-y-3">
          <div>
            <label className="text-xs font-bold text-slate-700">Total Effective Landed Cost (₹) *</label>
            <input required type="number" min="0" step="0.01" value={costAmount} onChange={(e) => setCostAmount(e.target.value)} className="erp-input mt-1" />
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setCostReceipt(null)} className="erp-btn-secondary">Cancel</button>
            <button type="submit" disabled={saving} className="erp-btn-primary">Save Costing</button>
          </div>
        </form>
      </ErpModal>

      {confirmState && (
        <ErpConfirmDialog
          open={confirmState.open}
          title={confirmState.title}
          description={confirmState.description}
          tone={confirmState.tone}
          loading={saving}
          onConfirm={confirmState.onRun}
          onCancel={() => setConfirmState(null)}
        />
      )}

      {/* Vehicle & Purchase Logistics Modal */}
      <ErpModal open={logisticsOpen} onClose={() => { setLogisticsOpen(false); setLogisticsError(null); }} title={`Vehicle & Logistics — ${poDetail?.poNumber || ''}`} size="lg">
        <form onSubmit={handleSaveLogistics} className="space-y-3 text-xs">
          {logisticsError && <ErpErrorBanner message={logisticsError} onDismiss={() => setLogisticsError(null)} />}
          <div className="p-2.5 rounded bg-blue-50 border border-blue-200 text-blue-900">
            Arrival &amp; unloading updates logistics status only — batch stock increases strictly when an accepted GRN is recorded.
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block font-semibold mb-1">Ownership *</label>
              <select value={logForm.ownership} onChange={(e) => setLogForm({ ...logForm, ownership: e.target.value as any })} className="erp-input">
                <option value="hired">Hired Vehicle</option>
                <option value="own">Own Vehicle</option>
              </select>
            </div>
            <div>
              <label className="block font-semibold mb-1">Vehicle Type</label>
              <select value={logForm.vehicleType} onChange={(e) => setLogForm({ ...logForm, vehicleType: e.target.value })} className="erp-input">
                <option value="lorry">Lorry</option>
                <option value="mini_lorry">Mini Lorry</option>
                <option value="truck">Truck</option>
                <option value="pickup">Pickup</option>
                <option value="auto">Auto</option>
                <option value="other">Other</option>
              </select>
            </div>
            <div>
              <label className="block font-semibold mb-1">Vehicle Number</label>
              <input value={logForm.vehicleNumber} onChange={(e) => setLogForm({ ...logForm, vehicleNumber: e.target.value })} placeholder="AP39..." className="erp-input" />
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block font-semibold mb-1">Driver Name</label>
              <input value={logForm.driverName} onChange={(e) => setLogForm({ ...logForm, driverName: e.target.value })} className="erp-input" />
            </div>
            <div>
              <label className="block font-semibold mb-1">Driver Phone</label>
              <input value={logForm.driverPhone} onChange={(e) => setLogForm({ ...logForm, driverPhone: e.target.value })} className="erp-input" />
            </div>
            <div>
              <label className="block font-semibold mb-1">Logistics Stage *</label>
              <select value={logForm.logisticsStatus} onChange={(e) => setLogForm({ ...logForm, logisticsStatus: e.target.value })} className="erp-input">
                <option value="awaiting_loading">Awaiting Loading</option>
                <option value="loaded_at_supplier">Loaded at Supplier</option>
                <option value="dispatched">Dispatched</option>
                <option value="arrived_at_shop">Arrived at Shop</option>
                <option value="unloaded">Unloaded (Awaiting GRN)</option>
              </select>
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block font-semibold mb-1">Supplier Loading Location</label>
              <input value={logForm.supplierLoadingLocation} onChange={(e) => setLogForm({ ...logForm, supplierLoadingLocation: e.target.value })} className="erp-input" />
            </div>
            <div>
              <label className="block font-semibold mb-1">Shop Unloading Location</label>
              <input value={logForm.shopUnloadingLocation} onChange={(e) => setLogForm({ ...logForm, shopUnloadingLocation: e.target.value })} className="erp-input" />
            </div>
          </div>
          {isFinancial && (
            <div className="p-3 rounded border bg-slate-50 space-y-2">
              <p className="font-bold text-slate-700">Optional Transport Charges (Financial Only → PO Expenses):</p>
              <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
                <div><label className="block mb-1">Freight (₹)</label><input type="number" min="0" value={logForm.freightCost} onChange={(e) => setLogForm({ ...logForm, freightCost: e.target.value })} className="erp-input" /></div>
                <div><label className="block mb-1">Fuel (₹)</label><input type="number" min="0" value={logForm.fuelCost} onChange={(e) => setLogForm({ ...logForm, fuelCost: e.target.value })} className="erp-input" /></div>
                <div><label className="block mb-1">Loading (₹)</label><input type="number" min="0" value={logForm.loadingCost} onChange={(e) => setLogForm({ ...logForm, loadingCost: e.target.value })} className="erp-input" /></div>
                <div><label className="block mb-1">Unloading (₹)</label><input type="number" min="0" value={logForm.unloadingCost} onChange={(e) => setLogForm({ ...logForm, unloadingCost: e.target.value })} className="erp-input" /></div>
                <div><label className="block mb-1">Method</label><select value={logForm.paymentMethod} onChange={(e) => setLogForm({ ...logForm, paymentMethod: e.target.value })} className="erp-input"><option value="Cash">Cash</option><option value="UPI">UPI</option><option value="Bank">Bank</option></select></div>
              </div>
            </div>
          )}
          <div>
            <label className="block font-semibold mb-1">Logistics Notes</label>
            <input value={logForm.notes} onChange={(e) => setLogForm({ ...logForm, notes: e.target.value })} className="erp-input" />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setLogisticsOpen(false)} className="erp-btn-secondary">Cancel</button>
            <button type="submit" disabled={saving} className="erp-btn-primary">{saving ? 'Saving...' : 'Save Logistics'}</button>
          </div>
        </form>
      </ErpModal>
    </div>
  );
};
