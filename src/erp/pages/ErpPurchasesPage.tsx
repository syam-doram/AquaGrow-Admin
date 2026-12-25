import React, { useCallback, useEffect, useState } from 'react';
import { Ban, CalendarRange, Plus, RefreshCw, Trash2 } from 'lucide-react';
import { Link, useSearchParams } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { shopErpApi } from '../services/shopErpApi';
import { hasErpPermission, isFinancialRole } from '../rbac/erpPermissions';
import { formatDateDMY, formatDateTimeIST, formatErpError, formatINR, formatINRFromPair, generateIdempotencyKey, getIstDateKey } from '../utils/formatters';
import {
  buildDraftFormFromCopyPrefill,
  buildDraftFormFromPoDetail,
  normalizePoStatusKey,
  PO_CANCELLATION_REASONS,
  resolveMasterPackageRateInfo,
  resolveDraftPoRate,
  hasExplicitPoRate,
  estimateDraftPoLinePaise,
  resolvePoPrintSummary,
  validatePoCancelInput,
  type PoDraftFormState,
} from '../utils/poLifecycleHelpers';
import { SupplierInvoiceReconcilePanel } from '../components/SupplierInvoiceReconcilePanel';
import { SupplierPaymentModal } from '../components/SupplierPaymentModal';
import { SupplierPaymentDetailModal } from '../components/SupplierPaymentDetailModal';
import { PoExpensePaymentModal } from '../components/PoExpensePaymentModal';
import { PurchaseOrderDetailWorkspace } from '../components/PurchaseOrderDetailWorkspace';
import { formatPoDueStatusText, SUPPLIER_PAYMENT_UPDATED_EVENT } from '../utils/supplierPaymentHelpers';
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
  const canCreate = hasErpPermission(user?.role, 'purchases:create', user?.backendRole, user?.permissions);
  const canReceive = hasErpPermission(user?.role, 'purchases:receive', user?.backendRole, user?.permissions);
  const canLogistics = hasErpPermission(user?.role, 'purchases:logistics:manage', user?.backendRole, user?.permissions);
  const canExpenses = isFinancial && hasErpPermission(user?.role, 'purchases:expenses', user?.backendRole, user?.permissions);
  const canRecordPayment =
    isFinancial &&
    (hasErpPermission(user?.role, 'purchases:payments:verify', user?.backendRole, user?.permissions) ||
      hasErpPermission(user?.role, 'purchases:rates:view', user?.backendRole, user?.permissions));
  const canSubmitPayment = hasErpPermission(user?.role, 'purchases:payments:submit', user?.backendRole, user?.permissions);

  const [tab, setTab] = useState<'pos' | 'invoices' | 'receipts'>('pos');
  const [statusFilter, setStatusFilter] = useState('');
  const [paymentStatusFilter, setPaymentStatusFilter] = useState('');
  const [poFromDate, setPoFromDate] = useState('');
  const [poToDate, setPoToDate] = useState('');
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

  // Create / Edit / Reorder / Clone Draft PO modal
  const [poModalOpen, setPoModalOpen] = useState(false);
  const [poModalMode, setPoModalMode] = useState<'create' | 'edit' | 'reorder' | 'clone'>('create');
  const [editingPoId, setEditingPoId] = useState<string | null>(null);
  const [sourcePoContext, setSourcePoContext] = useState<{ sourcePoId: string; sourcePoNumber: string; sourceAction: 'reorder' | 'clone' } | null>(null);
  const [poModalError, setPoModalError] = useState<string | null>(null);
  const [poKey, setPoKey] = useState('');
  const [poForm, setPoForm] = useState<PoDraftFormState>({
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
        taxBasis: 'exclusive',
        previousRate: null,
        previousTaxBasis: 'exclusive',
        previousGstPercent: 0,
        masterPurchaseRate: null,
        masterRateTaxBasis: 'inclusive',
        masterGstPercent: 0,
      },
    ],
  });

  // Cancel PO confirmation modal (mandatory reason)
  const [cancelModalOpen, setCancelModalOpen] = useState(false);
  const [cancelReason, setCancelReason] = useState('');
  const [cancelExplanation, setCancelExplanation] = useState('');
  const [cancelModalError, setCancelModalError] = useState<string | null>(null);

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
    payableParty: 'THIRD_PARTY' as 'THIRD_PARTY' | 'SUPPLIER' | 'SELF',
    vendorName: '',
    amount: '',
    paymentStatus: 'unpaid' as 'unpaid' | 'paid',
    paymentMethod: 'Cash',
    referenceNumber: '',
    vehicleNumber: '',
    driverName: '',
    notes: '',
  });
  const [allocConfirmOpen, setAllocConfirmOpen] = useState(false);
  const [allocError, setAllocError] = useState<string | null>(null);
  const [allocMethod, setAllocMethod] = useState<'by_value' | 'by_quantity'>('by_value');

  // Phase 2: Supplier Payment Modal, Complete TX Detail Modal, Expense Payment Modal & History date filter
  const [poPayOpen, setPoPayOpen] = useState(false);
  const [detailTxId, setDetailTxId] = useState<string | null>(null);
  const [expPayTarget, setExpPayTarget] = useState<any | null>(null);
  const [payHistFrom, setPayHistFrom] = useState('');
  const [payHistTo, setPayHistTo] = useState('');
  const [payHistoryRows, setPayHistoryRows] = useState<any[] | null>(null);

  // Costing modal for direct receipts
  const [costReceipt, setCostReceipt] = useState<any>(null);
  const [costAmount, setCostAmount] = useState('');

  const [confirmState, setConfirmState] = useState<{ open: boolean; title: string; description: string; tone?: 'royal' | 'danger'; onRun: () => Promise<void> } | null>(null);

  const loadAll = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [poRes, recRes, supRes, compRes, dealRes, prodRes, invRes] = await Promise.allSettled([
        shopErpApi.listPurchaseOrders({
          status: statusFilter || undefined,
          paymentStatus: isFinancial && paymentStatusFilter ? paymentStatusFilter : undefined,
          from: poFromDate || undefined,
          to: poToDate || undefined,
        }),
        isFinancial && tab === 'receipts' ? shopErpApi.listPendingCostingReceipts() : Promise.resolve([]),
        shopErpApi.listSuppliers({ isActive: 'true' }),
        shopErpApi.listCompanies({ isActive: 'true' }),
        shopErpApi.listCompanyDeals({ status: 'active' }),
        shopErpApi.listProducts({ isActive: 'true', limit: 500 }),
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
  }, [statusFilter, paymentStatusFilter, poFromDate, poToDate, tab, isFinancial]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const [searchParams, setSearchParams] = useSearchParams();
  const [handledSearchSig, setHandledSearchSig] = useState('');

  const inspectPo = useCallback(async (po: any) => {
    setSelectedPo(po);
    setPayHistoryRows(null);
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

  useEffect(() => {
    if (loading) return;
    const poIdParam = searchParams.get('poId');
    const actionParam = searchParams.get('action');
    const supplierIdParam = searchParams.get('supplierId');
    const sig = `${poIdParam || ''}|${actionParam || ''}|${supplierIdParam || ''}`;
    if (!sig || sig === '||' || sig === handledSearchSig) return;

    if (poIdParam) {
      setHandledSearchSig(sig);
      const match = pos.find((p) => String(p._id) === String(poIdParam));
      void inspectPo(match || { _id: poIdParam, poNumber: 'PO' });
      return;
    }

    if (actionParam === 'create' && canCreate) {
      setHandledSearchSig(sig);
      setPoModalMode('create');
      setEditingPoId(null);
      setSourcePoContext(null);
      setPoModalError(null);
      setPoKey(generateIdempotencyKey('po'));
      const firstLine = makeDefaultLine();
      firstLine.orderedPackages = '10';
      setPoForm({
        companyId: '',
        supplierId: supplierIdParam || suppliers[0]?._id || '',
        companyDealId: '',
        purchaseType: 'owned',
        paymentType: 'credit',
        paymentTermsDays: '30',
        orderDiscountPercent: '0',
        orderDate: getIstDateKey(),
        expectedDeliveryDate: '',
        notes: '',
        items: [firstLine],
      });
      setPoModalOpen(true);
      setSearchParams({}, { replace: true });
    }
  }, [loading, searchParams, handledSearchSig, pos, suppliers, canCreate, inspectPo, setSearchParams]);

  useEffect(() => {
    const onPaymentUpdated = () => {
      void loadAll();
      if (selectedPo?._id) void inspectPo(selectedPo);
    };
    window.addEventListener(SUPPLIER_PAYMENT_UPDATED_EVENT, onPaymentUpdated);
    return () => window.removeEventListener(SUPPLIER_PAYMENT_UPDATED_EVENT, onPaymentUpdated);
  }, [loadAll, inspectPo, selectedPo]);

  const makeDefaultLine = (overrideCompanyId = '', blankSelection = false): PoDraftFormState['items'][number] => {
    const firstProd = blankSelection ? null : (products[0] || null);
    const master = resolveMasterPackageRateInfo(firstProd);
    return {
      companyId: overrideCompanyId || '',
      category: '',
      productId: firstProd?._id || '',
      orderedPackages: '1',
      freeQty: '0',
      rate: '',
      gstPercent: isFinancial && firstProd ? String(firstProd?.gstRate ?? 0) : '0',
      discountPercent: '0',
      taxBasis: master.taxBasis,
      previousRate: null,
      previousTaxBasis: 'exclusive',
      previousGstPercent: 0,
      masterPurchaseRate: isFinancial && firstProd ? master.rate : null,
      masterRateTaxBasis: master.taxBasis,
      masterGstPercent: master.gstPercent,
    };
  };

  const openCreateDraftModal = () => {
    setPoModalMode('create');
    setEditingPoId(null);
    setSourcePoContext(null);
    setPoModalError(null);
    setPoKey(generateIdempotencyKey('po'));
    const firstLine = makeDefaultLine();
    firstLine.orderedPackages = '10';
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
      items: [firstLine],
    });
    setPoModalOpen(true);
  };

  const openEditDraftModal = () => {
    if (!poDetail) return;
    setPoModalMode('edit');
    setEditingPoId(poDetail._id);
    setSourcePoContext(
      poDetail.sourcePoId && poDetail.sourcePoNumber
        ? {
            sourcePoId: String(poDetail.sourcePoId),
            sourcePoNumber: poDetail.sourcePoNumber,
            sourceAction: poDetail.sourceAction || 'clone',
          }
        : null
    );
    setPoModalError(null);
    setPoForm(buildDraftFormFromPoDetail(poDetail, products, isFinancial));
    setPoModalOpen(true);
  };

  const openCopyDraftModal = async (poId: string, mode: 'reorder' | 'clone') => {
    setError(null);
    setPoModalError(null);
    try {
      const prefill = await shopErpApi.getPurchaseOrderCopyDraft(poId, mode);
      setPoModalMode(mode);
      setEditingPoId(null);
      setSourcePoContext({
        sourcePoId: prefill.sourcePoId,
        sourcePoNumber: prefill.sourcePoNumber,
        sourceAction: mode,
      });
      setPoKey(generateIdempotencyKey(mode));
      setPoForm(buildDraftFormFromCopyPrefill(prefill, products, isFinancial));
      setPoModalOpen(true);
    } catch (err) {
      setError(formatErpError(err));
    }
  };

  const handleSavePo = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving) return;
    setPoModalError(null);
    setError(null);

    if (!poForm.supplierId) {
      setPoModalError('Select a supplier before saving.');
      return;
    }

    const cleanItems = poForm.items
      .filter((it) => it.productId && Number(it.orderedPackages) > 0)
      .map((it) => ({
        companyId: it.companyId || poForm.companyId || undefined,
        category: it.category || undefined,
        productId: it.productId,
        orderedPackages: Number(it.orderedPackages),
        orderedQty: Number(it.orderedPackages),
        freeQty: Number(it.freeQty || 0),
        ...(isFinancial
          ? {
              ...(hasExplicitPoRate(it.rate) ? {
                ratePerPackage: Number(it.rate),
                gstPercent: Number(it.gstPercent || 0),
                taxBasis: it.taxBasis,
              } : {}),
              discountPercent: Number(it.discountPercent || 0),
            }
          : {}),
      }));

    if (!cleanItems.length) {
      setPoModalError('Add at least one valid product line with positive ordered packages.');
      return;
    }

    setSaving(true);
    try {
      if (poModalMode === 'edit' && editingPoId) {
        const updated = await shopErpApi.updatePurchaseOrder(editingPoId, {
          supplierId: poForm.supplierId,
          companyId: poForm.companyId || null,
          companyDealId: isFinancial ? poForm.companyDealId || null : undefined,
          purchaseType: poForm.purchaseType,
          paymentType: poForm.paymentType,
          paymentTermsDays: isFinancial ? Number(poForm.paymentTermsDays || 0) : undefined,
          orderDiscountPercent: isFinancial ? Number(poForm.orderDiscountPercent || 0) : undefined,
          orderDate: poForm.orderDate || undefined,
          expectedDeliveryDate: poForm.expectedDeliveryDate || null,
          notes: poForm.notes,
          items: cleanItems,
        });
        setSuccess(`Draft Purchase Order ${updated.poNumber} updated.`);
        setPoModalOpen(false);
        await loadAll();
        await inspectPo(updated);
      } else {
        const created = await shopErpApi.createPurchaseOrder(
          {
            companyId: poForm.companyId || undefined,
            supplierId: poForm.supplierId,
            companyDealId: isFinancial ? poForm.companyDealId || undefined : undefined,
            purchaseType: poForm.purchaseType,
            paymentType: poForm.paymentType,
            paymentTermsDays: isFinancial ? Number(poForm.paymentTermsDays || 0) : undefined,
            orderDiscountPercent: isFinancial ? Number(poForm.orderDiscountPercent || 0) : 0,
            orderDate: poForm.orderDate || undefined,
            expectedDeliveryDate: poForm.expectedDeliveryDate || undefined,
            notes: poForm.notes,
            ...(sourcePoContext
              ? {
                  sourcePoId: sourcePoContext.sourcePoId,
                  sourceAction: sourcePoContext.sourceAction,
                }
              : {}),
            items: cleanItems,
          },
          poKey
        );
        const modeLabel =
          poModalMode === 'reorder'
            ? `Reordered Draft Purchase Order ${created.poNumber} created from ${sourcePoContext?.sourcePoNumber || 'cancelled PO'}.`
            : poModalMode === 'clone'
              ? `Cloned Draft Purchase Order ${created.poNumber} created from ${sourcePoContext?.sourcePoNumber || 'source PO'}.`
              : `Draft Purchase Order ${created.poNumber} created.`;
        setSuccess(modeLabel);
        setPoModalOpen(false);
        await loadAll();
        await inspectPo(created);
      }
    } catch (err) {
      const msg = formatErpError(err);
      setPoModalError(msg);
      setError(msg);
    } finally {
      setSaving(false);
    }
  };

  const runTransition = async (action: 'approve' | 'order' | 'close') => {
    if (!selectedPo || saving) return;
    setSaving(true);
    setError(null);
    try {
      await shopErpApi.transitionPO(selectedPo._id, action);
      setSuccess(`PO ${selectedPo.poNumber} transitioned via ${action.toUpperCase()}.`);
      setConfirmState(null);
      await loadAll();
      await inspectPo(selectedPo);
    } catch (err) {
      setError(formatErpError(err));
    } finally {
      setSaving(false);
    }
  };

  const handleConfirmCancelPo = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedPo || saving) return;
    setCancelModalError(null);
    const valErr = validatePoCancelInput(cancelReason, cancelExplanation);
    if (valErr) {
      setCancelModalError(valErr);
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await shopErpApi.cancelPO(selectedPo._id, {
        cancellationReason: cancelReason,
        cancellationExplanation: cancelExplanation.trim() || undefined,
      });
      setCancelModalOpen(false);
      setCancelReason('');
      setCancelExplanation('');
      setSuccess(`Purchase Order ${selectedPo.poNumber} cancelled (${cancelReason}).`);
      await loadAll();
      await inspectPo(selectedPo);
    } catch (err) {
      const msg = formatErpError(err);
      setCancelModalError(msg);
      setError(msg);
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
          payableParty: expForm.payableParty,
          vendorName: expForm.vendorName || undefined,
          amount: Number(expForm.amount),
          paymentStatus: expForm.paymentStatus,
          paymentMethod: expForm.payableParty === 'SUPPLIER' ? 'Paid by Supplier' : expForm.paymentMethod,
          referenceNumber: expForm.referenceNumber || undefined,
          notes: expForm.notes || undefined,
          vehicleDetails: expForm.vehicleNumber || expForm.driverName
            ? { vehicleNumber: expForm.vehicleNumber || undefined, driverName: expForm.driverName || undefined }
            : undefined,
        },
        expKey
      );
      setExpOpen(false);
      setSuccess(`Added ₹${expForm.amount} ${expForm.category} expense (${expForm.payableParty}) to ${selectedPo.poNumber}.`);
      setExpForm({
        category: 'transport',
        payableParty: 'THIRD_PARTY',
        vendorName: '',
        amount: '',
        paymentStatus: 'unpaid',
        paymentMethod: 'Cash',
        referenceNumber: '',
        vehicleNumber: '',
        driverName: '',
        notes: '',
      });
      await Promise.all([loadAll(), inspectPo(selectedPo)]);
    } catch (err) {
      setError(formatErpError(err));
    } finally {
      setSaving(false);
    }
  };

  const handleReverseExpense = async (expId: string, reason: string) => {
    if (!selectedPo) return;
    await shopErpApi.reversePOExpense(selectedPo._id, expId, reason);
    setSuccess(`Procurement expense reversed cleanly with audit trail.`);
    await Promise.all([loadAll(), inspectPo(selectedPo)]);
  };

  const handleFilterPoPayHistory = async () => {
    if (!poDetail?._id) return;
    try {
      const res = await shopErpApi.getPOPayments(poDetail._id, {
        from: payHistFrom || undefined,
        to: payHistTo || undefined,
      });
      setPayHistoryRows(res.payments || []);
    } catch (err) {
      setError(formatErpError(err));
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
      <div className={printOpen ? 'space-y-5 no-print' : 'space-y-5'}>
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
                data-testid="create-draft-po-btn"
                onClick={openCreateDraftModal}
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

        <div className="flex items-center gap-2 flex-wrap">
          {tab === 'pos' && (
            <>
              <select
                aria-label="Procurement Status Filter"
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                style={{ width: '160px' }}
                className="erp-input text-xs py-1.5"
              >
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
              {isFinancial && (
                <select
                  aria-label="Payment Status Filter"
                  value={paymentStatusFilter}
                  onChange={(e) => setPaymentStatusFilter(e.target.value)}
                  style={{ width: '170px' }}
                  className="erp-input text-xs py-1.5"
                  data-testid="po-payment-status-filter"
                >
                  <option value="">All Payment Statuses</option>
                  <option value="unpaid">Unpaid</option>
                  <option value="partial">Partially Paid</option>
                  <option value="paid">Paid</option>
                  <option value="overdue">Overdue Only</option>
                </select>
              )}
              <input type="date" aria-label="PO From Date" value={poFromDate} onChange={(e) => setPoFromDate(e.target.value)} style={{ width: '140px' }} className="erp-input text-xs py-1.5" />
              <span className="text-xs text-slate-500">to</span>
              <input type="date" aria-label="PO To Date" value={poToDate} onChange={(e) => setPoToDate(e.target.value)} style={{ width: '140px' }} className="erp-input text-xs py-1.5" />
              {(statusFilter || paymentStatusFilter || poFromDate || poToDate) && (
                <button
                  type="button"
                  onClick={() => {
                    setStatusFilter('');
                    setPaymentStatusFilter('');
                    setPoFromDate('');
                    setPoToDate('');
                  }}
                  className="text-xs font-semibold text-blue-700 hover:underline px-1 cursor-pointer"
                >
                  Clear
                </button>
              )}
            </>
          )}
          <button type="button" onClick={loadAll} className="erp-btn-secondary text-xs py-1.5">
            <RefreshCw size={13} /> Refresh
          </button>
        </div>
      </div>

      {loading ? (
        <ErpLoadingState />
      ) : tab === 'pos' ? (
        <div className="space-y-5">
          {/* Purchase Order List (Full Width with Independent Procurement & Payment Statuses) */}
          <div className="erp-card overflow-hidden">
            {pos.length === 0 ? (
              <ErpEmptyState title="No Purchase Orders" description="Adjust filters or create a Draft Purchase Order to begin procurement." />
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left erp-table text-xs" data-testid="po-list-table">
                  <thead>
                    <tr>
                      <th className="whitespace-nowrap">PO # &amp; Date</th>
                      <th>Supplier</th>
                      <th className="whitespace-nowrap">Procurement</th>
                      {isFinancial && (
                        <>
                          <th className="text-right whitespace-nowrap">Confirmed Payable</th>
                          <th className="text-right whitespace-nowrap">Paid</th>
                          <th className="text-right whitespace-nowrap">Remaining</th>
                          <th className="whitespace-nowrap">Due Date</th>
                          <th className="whitespace-nowrap">Payment / Overdue</th>
                        </>
                      )}
                    </tr>
                  </thead>
                  <tbody>
                    {pos.map((po) => {
                      const dueInfo = isFinancial ? formatPoDueStatusText(po) : null;
                      const isCanc = normalizePoStatusKey(po.status) === 'CANCELLED';
                      return (
                        <tr
                          key={po._id}
                          onClick={() => inspectPo(po)}
                          data-testid={`po-row-${po.poNumber}`}
                          className={`cursor-pointer ${selectedPo?._id === po._id ? 'bg-blue-50/80' : 'hover:bg-slate-50/80'}`}
                        >
                          <td>
                            <p className="font-mono font-bold text-blue-900">{po.poNumber}</p>
                            <p className="text-[11px] text-slate-500">{formatDateDMY(po.orderDate || po.createdAt)}</p>
                            {po.sourcePoNumber && (
                              <p className="text-[10px] text-blue-700 font-semibold">
                                {po.sourceAction === 'reorder' ? 'Reorder' : 'Clone'} ← {po.sourcePoNumber}
                              </p>
                            )}
                          </td>
                          <td className="text-xs">
                            <p className="font-semibold text-slate-900">{po.supplierId?.name || po.supplierName || 'Supplier'}</p>
                            <ErpStatusBadge status={po.purchaseType || 'owned'} />
                          </td>
                          <td>
                            <ErpStatusBadge status={po.status} />
                          </td>
                          {isFinancial && (
                            <>
                              <td className="text-right font-mono text-xs">
                                <p className="font-bold text-slate-900">
                                  {formatINRFromPair(po.confirmedPayablePaise ?? po.totalReceivedAmountPaise ?? 0)}
                                </p>
                                {(po.committedAmountPaise || 0) > 0 && (
                                  <p className="text-[10px] text-slate-500">
                                    PO Commit {formatINRFromPair(po.committedAmountPaise)}
                                  </p>
                                )}
                              </td>
                              <td className="text-right font-mono text-xs text-emerald-700 font-semibold">
                                {formatINRFromPair(po.paidAmountPaise ?? 0)}
                              </td>
                              <td className="text-right font-mono text-xs font-extrabold text-rose-900">
                                {isCanc ? '₹0.00' : formatINRFromPair(po.remainingPayablePaise ?? po.balancePaise ?? 0)}
                              </td>
                              <td className="text-xs">
                                {isCanc ? '—' : formatDateDMY(po.paymentDueDate)}
                              </td>
                              <td>
                                {isCanc ? (
                                  <ErpStatusBadge status="Not Applicable" tone="slate" label="N/A" />
                                ) : (
                                  <div className="flex items-center gap-1.5 flex-wrap">
                                    <ErpStatusBadge
                                      status={po.paymentStatus || 'unpaid'}
                                      tone={po.paymentStatus === 'paid' ? 'green' : po.paymentStatus === 'partial' ? 'amber' : 'slate'}
                                      label={String(po.paymentStatus || 'unpaid').toUpperCase()}
                                    />
                                    {po.isOverdue && dueInfo && (
                                      <span className="px-1.5 py-0.5 rounded bg-rose-100 text-rose-800 border border-rose-200 text-[10px] font-bold">
                                        {dueInfo.label}
                                      </span>
                                    )}
                                  </div>
                                )}
                              </td>
                            </>
                          )}
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* 9-Section Purchase Order Details Workspace */}
          <PurchaseOrderDetailWorkspace
            poDetail={poDetail}
            poLogistics={poLogistics}
            isFinancial={isFinancial}
            canCreate={canCreate}
            canReceive={canReceive}
            canLogistics={canLogistics}
            canExpenses={canExpenses}
            onReviewStaffCost={async (shipment, action) => {
              if (!poDetail?._id || !canExpenses || saving) return;
              const po = poDetail;
              const reason = action === 'reject' ? window.prompt('Reason for rejecting this cost report?') : undefined;
              if (action === 'reject' && !reason?.trim()) return;
              if (action === 'record' && !window.confirm('Confirm these costs are not already recorded. Create unpaid expenses for this shipment?')) return;
              setSaving(true); setError(null); setSuccess(null);
              try {
                await shopErpApi.reviewStaffPoCost(po._id, shipment._id, { revision: shipment.staffCostReport.revision, action, reason: reason || undefined });
                setSuccess(action === 'record' ? 'Staff costs recorded as unpaid expenses.' : 'Staff cost report rejected.');
                await Promise.all([loadAll(), inspectPo(po)]);
              } catch (err) { setError(formatErpError(err)); }
              finally { setSaving(false); }
            }}
            canRecordPayment={canRecordPayment}
            canSubmitPayment={canSubmitPayment}
            saving={saving}
            payHistFrom={payHistFrom}
            payHistTo={payHistTo}
            payHistoryRows={payHistoryRows}
            onChangePayHistFrom={setPayHistFrom}
            onChangePayHistTo={setPayHistTo}
            onFilterPayHistory={handleFilterPoPayHistory}
            onClearPayHistory={() => {
              setPayHistFrom('');
              setPayHistTo('');
              setPayHistoryRows(null);
            }}
            onInspectSourcePo={(sourcePoId, sourcePoNumber) => void inspectPo({ _id: sourcePoId, poNumber: sourcePoNumber })}
            onPrintPo={(id) => void openPrintPo(id)}
            onEditDraftPo={openEditDraftModal}
            onReorderPo={(id) => void openCopyDraftModal(id, 'reorder')}
            onClonePo={(id) => void openCopyDraftModal(id, 'clone')}
            onTransition={(action, title, description) =>
              setConfirmState({ open: true, title, description, onRun: () => runTransition(action) })
            }
            onOpenDispatch={() => setDispatchOpen(true)}
            onOpenLogistics={() => {
              if (!selectedPo) return;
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
            onOpenGrn={openGrnModal}
            onOpenCancel={() => {
              setCancelReason('');
              setCancelExplanation('');
              setCancelModalError(null);
              setCancelModalOpen(true);
            }}
            onOpenRecordPayment={() => setPoPayOpen(true)}
            onOpenPaymentDetail={(paymentId) => setDetailTxId(paymentId)}
            onOpenAddExpense={() => {
              setExpKey(generateIdempotencyKey('exp'));
              setExpOpen(true);
            }}
            onOpenAllocateExpenses={() => {
              setAllocError(null);
              setAllocConfirmOpen(true);
            }}
            onOpenPayExpense={(exp) => setExpPayTarget(exp)}
            onReverseExpense={handleReverseExpense}
          />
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
      </div>

      {/* Create / Edit / Reorder / Clone Draft PO Modal */}
      <ErpModal
        open={poModalOpen}
        onClose={() => { setPoModalOpen(false); setPoModalError(null); }}
        title={
          poModalMode === 'edit'
            ? `Edit Draft Purchase Order — ${poDetail?.poNumber || ''}`
            : poModalMode === 'reorder'
              ? `Reorder Cancelled PO — from ${sourcePoContext?.sourcePoNumber || ''}`
              : poModalMode === 'clone'
                ? `Clone Purchase Order — from ${sourcePoContext?.sourcePoNumber || ''}`
                : 'Create Draft Purchase Order'
        }
        size="xl"
      >
        <form onSubmit={handleSavePo} className="space-y-4">
          {poModalError && <ErpErrorBanner message={poModalError} onDismiss={() => setPoModalError(null)} />}

          {sourcePoContext && (
            <div className="p-2.5 rounded-lg border border-blue-200 bg-blue-50 text-xs text-blue-950 flex flex-wrap items-center justify-between gap-2">
              <span>
                {poModalMode === 'reorder'
                  ? `Reordering cancelled PO ${sourcePoContext.sourcePoNumber}: original cancelled PO remains unchanged and this saves as a new DRAFT PO with a unique PO number.`
                  : `Cloning PO ${sourcePoContext.sourcePoNumber} into a fresh DRAFT PO (zero received qty, zero payments, no batches/invoices/shipments copied).`}
              </span>
              {poModalMode === 'clone' && isFinancial && (
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() =>
                      setPoForm((p) => ({
                        ...p,
                        items: p.items.map((it) => ({
                          ...it,
                          rate: it.previousRate != null ? String(it.previousRate) : it.rate,
                          taxBasis: it.previousTaxBasis || it.taxBasis,
                          gstPercent: String(it.previousGstPercent ?? it.gstPercent),
                        })),
                      }))
                    }
                    className="px-2 py-1 rounded bg-white border border-blue-300 text-blue-900 font-semibold hover:bg-blue-100 cursor-pointer"
                  >
                    Use All Prev Rates
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setPoForm((p) => ({
                        ...p,
                        items: p.items.map((it) => ({
                          ...it,
                          rate: it.masterPurchaseRate != null ? '' : it.rate,
                          taxBasis: it.masterPurchaseRate != null ? it.masterRateTaxBasis : it.taxBasis,
                          gstPercent: it.masterPurchaseRate != null ? String(it.masterGstPercent) : it.gstPercent,
                        })),
                      }))
                    }
                    className="px-2 py-1 rounded bg-white border border-emerald-300 text-emerald-900 font-semibold hover:bg-emerald-50 cursor-pointer"
                  >
                    Use All Master Rates
                  </button>
                </div>
              )}
            </div>
          )}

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
            {isFinancial && (
              <div>
                <label className="text-xs font-bold text-slate-700">Promotional Deal / Consignment</label>
                <select value={poForm.companyDealId} onChange={(e) => setPoForm({ ...poForm, companyDealId: e.target.value })} className="erp-input mt-1">
                  <option value="">-- Optional --</option>
                  {deals.map((d) => <option key={d._id} value={d._id}>{d.title}</option>)}
                </select>
              </div>
            )}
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
            {isFinancial && (
              <>
                <div>
                  <label className="text-xs font-bold text-slate-700">Payment Terms (Days)</label>
                  <input type="number" min="0" value={poForm.paymentTermsDays} onChange={(e) => setPoForm({ ...poForm, paymentTermsDays: e.target.value })} className="erp-input mt-1" />
                </div>
                <div>
                  <label className="text-xs font-bold text-slate-700">Order Discount %</label>
                  <input type="number" min="0" max="100" step="0.1" value={poForm.orderDiscountPercent} onChange={(e) => setPoForm({ ...poForm, orderDiscountPercent: e.target.value })} className="erp-input mt-1" />
                </div>
              </>
            )}
            <div className="sm:col-span-3">
              <label className="text-xs font-bold text-slate-700">PO Notes</label>
              <input value={poForm.notes} onChange={(e) => setPoForm({ ...poForm, notes: e.target.value })} placeholder="Optional supplier/delivery notes..." className="erp-input mt-1" />
            </div>
          </div>

          <div className="space-y-2 border border-slate-200 rounded-lg p-3 bg-slate-50">
            {isFinancial && <p className="text-xs text-slate-600">Leave Rate/Pkg empty to use the Product Master purchase rate and GST. Enter a rate to override it. Free Pkgs are bonus packages; missing rates can be saved as drafts only.</p>}
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold uppercase text-slate-700">
                PO Products (Package Quantities{isFinancial ? ' & Agreed Rate / Package' : ''})
              </span>
              <button
                type="button"
                onClick={() =>
                  setPoForm((p) => ({
                    ...p,
                    items: [...p.items, makeDefaultLine(p.companyId || '', true)],
                  }))
                }
                className="text-xs font-bold text-blue-700 hover:underline cursor-pointer"
              >
                + Add Product Line
              </button>
            </div>
            {poForm.items.map((line, idx) => {
              const filteredProds = products.filter((p) => {
                if (String(p._id) === line.productId) return true;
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
              const masterRate = line.masterPurchaseRate;
              const masterBasis = line.masterRateTaxBasis;
              const masterGst = line.masterGstPercent;
              const effectiveRate = resolveDraftPoRate(line);
              const estLineTotal = estimateDraftPoLinePaise(line) / 100;
              return (
                <div key={idx} className="space-y-2 bg-white p-2.5 rounded border border-slate-200">
                  <div className="grid grid-cols-1 sm:grid-cols-7 gap-2 items-center">
                    <select
                      value={line.companyId}
                      onChange={(e) => {
                        const next = [...poForm.items];
                        next[idx].companyId = e.target.value;
                        next[idx] = { ...next[idx], productId: '', rate: '', discountPercent: '0', previousRate: null, masterPurchaseRate: null, gstPercent: '0', masterGstPercent: 0 };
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
                        next[idx] = { ...next[idx], productId: '', rate: '', discountPercent: '0', previousRate: null, masterPurchaseRate: null, gstPercent: '0', masterGstPercent: 0 };
                        setPoForm({ ...poForm, items: next });
                      }}
                      className="erp-input text-xs"
                    >
                      <option value="">All Categories</option>
                      {['Feed', 'Medicine', 'Mineral', 'Minerals', 'Probiotic', 'Disinfectant', 'Chemical', 'Equipment', 'IoT', 'Packaging', 'Other'].map((c) => (
                        <option key={c} value={c}>{c}</option>
                      ))}
                    </select>
                    <select
                      required
                      value={line.productId}
                      onChange={(e) => {
                        const prod = products.find((p) => p._id === e.target.value);
                        const master = resolveMasterPackageRateInfo(prod);
                        const next = [...poForm.items];
                        next[idx] = { ...next[idx], productId: e.target.value, rate: '', discountPercent: '0', previousRate: null, masterPurchaseRate: null, gstPercent: '0', masterGstPercent: 0 };
                        if (prod) {
                          next[idx].category = prod.category || next[idx].category;
                          next[idx].companyId = prod.companyId ? String(prod.companyId) : next[idx].companyId;
                          if (isFinancial) {
                            next[idx].gstPercent = String(prod.gstRate ?? 0);
                            next[idx].taxBasis = master.taxBasis;
                            next[idx].masterPurchaseRate = master.rate;
                            next[idx].masterRateTaxBasis = master.taxBasis;
                            next[idx].masterGstPercent = master.gstPercent;
                          }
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
                    <div className="flex justify-end">
                      <button
                        type="button"
                        disabled={poForm.items.length <= 1}
                        onClick={() => {
                          if (poForm.items.length <= 1) return;
                          setPoForm((p) => ({
                            ...p,
                            items: p.items.filter((_, i) => i !== idx),
                          }));
                        }}
                        title={poForm.items.length <= 1 ? 'At least one line item is required' : 'Remove line'}
                        className="inline-flex items-center gap-1 text-xs font-semibold text-rose-700 hover:underline disabled:opacity-35 disabled:cursor-not-allowed cursor-pointer"
                      >
                        <Trash2 size={13} /> Remove
                      </button>
                    </div>
                  </div>
                  <div className={`grid grid-cols-2 ${isFinancial ? 'sm:grid-cols-7' : 'sm:grid-cols-2'} gap-2 items-end`}>
                    <div>
                      <label className="block text-[10px] font-semibold text-slate-500">Ordered Pkgs *</label>
                      <input
                        required
                        type="number"
                        min="0.01"
                        step="0.01"
                        value={line.orderedPackages}
                        onChange={(e) => {
                          const next = [...poForm.items];
                          next[idx].orderedPackages = e.target.value;
                          setPoForm({ ...poForm, items: next });
                        }}
                        className="erp-input text-xs mt-0.5"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] font-semibold text-slate-500">Free Pkgs</label>
                      <input
                        type="number"
                        min="0"
                        value={line.freeQty}
                        onChange={(e) => {
                          const next = [...poForm.items];
                          next[idx].freeQty = e.target.value;
                          setPoForm({ ...poForm, items: next });
                        }}
                        className="erp-input text-xs mt-0.5"
                      />
                    </div>
                    {isFinancial && (
                      <>
                        <div>
                          <label className="block text-[10px] font-semibold text-slate-500">Rate/Pkg (₹)</label>
                          <input
                            type="number"
                            min="0"
                            step="0.01"
                            placeholder={masterRate != null ? `Auto ₹${masterRate.toFixed(2)}` : "Enter rate"}
                            value={line.rate}
                            onChange={(e) => {
                              const next = [...poForm.items];
                              if (!hasExplicitPoRate(line.rate) && hasExplicitPoRate(e.target.value)) {
                                next[idx].taxBasis = masterBasis;
                                next[idx].gstPercent = String(masterGst);
                              }
                              next[idx].rate = e.target.value;
                              setPoForm({ ...poForm, items: next });
                            }}
                            className="erp-input text-xs mt-0.5"
                          />
                        </div>
                        <div>
                          <label className="block text-[10px] font-semibold text-slate-500">Tax Basis</label>
                          <select
                            disabled={!effectiveRate.manual}
                            value={effectiveRate.taxBasis}
                            onChange={(e) => {
                              const next = [...poForm.items];
                              next[idx].taxBasis = e.target.value as 'inclusive' | 'exclusive';
                              setPoForm({ ...poForm, items: next });
                            }}
                            className="erp-input text-xs mt-0.5"
                          >
                            <option value="exclusive">Excl GST</option>
                            <option value="inclusive">Incl GST</option>
                          </select>
                        </div>
                        <div>
                          <label className="block text-[10px] font-semibold text-slate-500">GST %</label>
                          <input
                            type="number"
                            min="0"
                            max="100"
                            step="0.01"
                            disabled={!effectiveRate.manual}
                            value={effectiveRate.gstPercent}
                            onChange={(e) => {
                              const next = [...poForm.items];
                              next[idx].gstPercent = e.target.value;
                              setPoForm({ ...poForm, items: next });
                            }}
                            className="erp-input text-xs mt-0.5"
                          />
                        </div>
                        <div>
                          <label className="block text-[10px] font-semibold text-slate-500">Disc %</label>
                          <input
                            type="number"
                            min="0"
                            max="100"
                            step="0.1"
                            value={line.discountPercent}
                            onChange={(e) => {
                              const next = [...poForm.items];
                              next[idx].discountPercent = e.target.value;
                              setPoForm({ ...poForm, items: next });
                            }}
                            className="erp-input text-xs mt-0.5"
                          />
                        </div>
                        <div className="text-right font-mono text-xs font-bold text-slate-800 pb-1.5">
                          {formatINR(estLineTotal)}
                        </div>
                      </>
                    )}
                  </div>
                  {isFinancial && line.productId && (
                    <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-slate-100 text-[11px] text-slate-600">
                      <div className="flex flex-wrap items-center gap-3">
                        <span className={effectiveRate.rate == null ? 'font-bold text-amber-700' : 'font-semibold text-emerald-800'}>
                          {effectiveRate.manual ? 'Entered / saved rate' : effectiveRate.rate != null ? `Auto from master: ${formatINR(effectiveRate.rate)}` : 'Purchase rate missing — draft only; approval blocked'}
                        </span>
                        {line.previousRate != null && (
                          <span>
                            Prev Agreed Rate: <strong className="text-slate-900">{formatINR(line.previousRate)}</strong> ({line.previousTaxBasis === 'inclusive' ? 'Incl' : 'Excl'} · {line.previousGstPercent}% GST)
                          </span>
                        )}
                        <span>
                          Product Master Rate:{' '}
                          <strong className={masterRate != null ? 'text-emerald-800' : 'text-slate-400'}>
                            {masterRate != null ? `${formatINR(masterRate)} (${masterBasis === 'inclusive' ? 'Incl' : 'Excl'} · ${masterGst}% GST)` : 'Not set'}
                          </strong>
                        </span>
                      </div>
                      <div className="flex items-center gap-1.5">
                        {line.previousRate != null && (
                          <button
                            type="button"
                            onClick={() => {
                              const next = [...poForm.items];
                              next[idx].rate = String(line.previousRate);
                              next[idx].taxBasis = line.previousTaxBasis || 'exclusive';
                              next[idx].gstPercent = String(line.previousGstPercent ?? 0);
                              setPoForm({ ...poForm, items: next });
                            }}
                            className="px-2 py-0.5 rounded bg-blue-50 border border-blue-200 text-blue-900 font-semibold hover:bg-blue-100 cursor-pointer"
                          >
                            Use Prev Rate
                          </button>
                        )}
                        {masterRate != null && (
                          <button
                            type="button"
                            onClick={() => {
                              const next = [...poForm.items];
                              next[idx].rate = '';
                              next[idx].taxBasis = masterBasis;
                              next[idx].gstPercent = String(masterGst);
                              setPoForm({ ...poForm, items: next });
                            }}
                            className="px-2 py-0.5 rounded bg-emerald-50 border border-emerald-200 text-emerald-900 font-semibold hover:bg-emerald-100 cursor-pointer"
                          >
                            Use Master Rate
                          </button>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
            {isFinancial && (
              <div className="flex justify-end text-xs font-bold text-blue-950 pt-1">
                Estimated Order Total:{' '}
                {formatINR(
                  (() => {
                    const gross = poForm.items.reduce((sum, line) => sum + estimateDraftPoLinePaise(line), 0);
                    return Math.max(0, gross - Math.round(gross * Number(poForm.orderDiscountPercent || 0) / 100)) / 100;
                  })()
                )}
              </div>
            )}
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => { setPoModalOpen(false); setPoModalError(null); }} className="erp-btn-secondary">Cancel</button>
            <button type="submit" disabled={saving} data-testid="save-po-submit-btn" className="erp-btn-primary">
              {saving
                ? 'Saving...'
                : poModalMode === 'edit'
                  ? 'Save Draft Changes'
                  : poModalMode === 'reorder'
                    ? 'Save Reordered Draft PO'
                    : poModalMode === 'clone'
                      ? 'Save Cloned Draft PO'
                      : 'Create Draft PO'}
            </button>
          </div>
        </form>
      </ErpModal>

      {/* Mandatory PO Cancellation Reason Modal */}
      <ErpModal
        open={cancelModalOpen}
        onClose={() => { if (!saving) { setCancelModalOpen(false); setCancelModalError(null); } }}
        title={`Cancel Purchase Order — ${selectedPo?.poNumber || ''}`}
        size="md"
      >
        <form onSubmit={handleConfirmCancelPo} className="space-y-3.5 text-xs">
          {cancelModalError && <ErpErrorBanner message={cancelModalError} onDismiss={() => setCancelModalError(null)} />}
          <div className="p-2.5 rounded border border-rose-200 bg-rose-50 text-rose-900">
            Cancelling <strong>{selectedPo?.poNumber}</strong> records an immutable audit trail and excludes it from Staff Stock Inward and active pending quantities. Orders with posted GRNs or unreversed payments/expenses cannot be directly cancelled.
          </div>
          <div>
            <label className="block font-bold text-slate-700 mb-1" htmlFor="po-cancel-reason">
              Cancellation Reason *
            </label>
            <select
              id="po-cancel-reason"
              data-testid="po-cancel-reason-select"
              required
              value={cancelReason}
              onChange={(e) => {
                setCancelReason(e.target.value);
                setCancelModalError(null);
              }}
              className="erp-input"
            >
              <option value="">-- Select Mandatory Cancellation Reason --</option>
              {PO_CANCELLATION_REASONS.map((r) => (
                <option key={r} value={r}>{r}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="block font-bold text-slate-700 mb-1" htmlFor="po-cancel-explanation">
              Additional Explanation {cancelReason === 'Other' ? '*' : '(Optional)'}
            </label>
            <textarea
              id="po-cancel-explanation"
              data-testid="po-cancel-explanation-input"
              rows={3}
              required={cancelReason === 'Other'}
              value={cancelExplanation}
              onChange={(e) => {
                setCancelExplanation(e.target.value);
                setCancelModalError(null);
              }}
              placeholder={
                cancelReason === 'Other'
                  ? 'Provide the exact reason for cancelling this Purchase Order...'
                  : 'Optional context for audit trail...'
              }
              className="erp-input"
            />
          </div>
          <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
            <button
              type="button"
              disabled={saving}
              onClick={() => { setCancelModalOpen(false); setCancelModalError(null); }}
              className="erp-btn-secondary"
            >
              Keep PO
            </button>
            <button
              type="submit"
              disabled={saving}
              data-testid="confirm-po-cancel-btn"
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-bold bg-rose-700 text-white hover:bg-rose-800 disabled:opacity-50 cursor-pointer"
            >
              <Ban size={13} /> {saving ? 'Cancelling...' : 'Confirm Cancellation'}
            </button>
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
                <option value="freight">Freight</option>
                <option value="truck_rent">Truck Rent</option>
                <option value="own_vehicle_fuel">Own Vehicle Fuel</option>
                <option value="loading">Loading</option>
                <option value="unloading">Unloading</option>
                <option value="labour">Labour</option>
                <option value="other">Other</option>
              </select>
            </div>
            <div>
              <label className="text-xs font-bold text-slate-700">Payable Party *</label>
              <select value={expForm.payableParty} onChange={(e) => setExpForm({ ...expForm, payableParty: e.target.value as any })} className="erp-input mt-1">
                <option value="THIRD_PARTY">Third-Party Transporter / Labour (Excl. from Supplier Payable)</option>
                <option value="SUPPLIER">Supplier-Reimbursable (Included in Supplier Payable)</option>
                <option value="SELF">Self / Own Vehicle</option>
              </select>
            </div>
            <div>
              <label className="text-xs font-bold text-slate-700">Amount (₹) *</label>
              <input required type="number" min="0.01" step="0.01" value={expForm.amount} onChange={(e) => setExpForm({ ...expForm, amount: e.target.value })} className="erp-input mt-1 font-mono" />
            </div>
            <div>
              <label className="text-xs font-bold text-slate-700">Initial Payment Status</label>
              <select value={expForm.paymentStatus} onChange={(e) => setExpForm({ ...expForm, paymentStatus: e.target.value as any })} className="erp-input mt-1">
                <option value="unpaid">Unpaid (Pay Later / Partial)</option>
                <option value="paid">Paid Immediately</option>
              </select>
            </div>
            <div>
              <label className="text-xs font-bold text-slate-700">Transporter / Vendor Name</label>
              <input value={expForm.vendorName} onChange={(e) => setExpForm({ ...expForm, vendorName: e.target.value })} className="erp-input mt-1" placeholder="e.g. Sri Sai Logistics" />
            </div>
            <div>
              <label className="text-xs font-bold text-slate-700">Vehicle #</label>
              <input value={expForm.vehicleNumber} onChange={(e) => setExpForm({ ...expForm, vehicleNumber: e.target.value })} className="erp-input mt-1 font-mono" />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-xs font-bold text-slate-700">Driver Name</label>
              <input value={expForm.driverName} onChange={(e) => setExpForm({ ...expForm, driverName: e.target.value })} className="erp-input mt-1" />
            </div>
            <div>
              <label className="text-xs font-bold text-slate-700">Notes</label>
              <input value={expForm.notes} onChange={(e) => setExpForm({ ...expForm, notes: e.target.value })} className="erp-input mt-1" />
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setExpOpen(false)} className="erp-btn-secondary">Cancel</button>
            <button type="submit" disabled={saving} className="erp-btn-primary">Save Expense</button>
          </div>
        </form>
      </ErpModal>

      {/* Printable PO Modal */}
      <ErpModal open={printOpen} onClose={() => setPrintOpen(false)} title="Printable Purchase Order" size="xl" printable>
        {printPayload && (() => {
          const matchingPoFallback =
            poDetail && String(poDetail._id) === String(printPayload.purchaseOrder?._id)
              ? poDetail
              : null;
          const summary = resolvePoPrintSummary(
            printPayload,
            isFinancial,
            matchingPoFallback,
            matchingPoFallback ? poLogistics : null
          );
          const pPo = summary.po;
          const vDetails = summary.logistics.vehicleDetails;
          const hasLogisticsInfo = Boolean(
            vDetails ||
              summary.logistics.shipmentNumber ||
              summary.logistics.supplierLoadingLocation ||
              summary.logistics.shopUnloadingLocation ||
              summary.logistics.dispatchedAt ||
              summary.logistics.arrivedAt ||
              summary.logistics.unloadedAt ||
              summary.logistics.grnCompletedAt
          );
          return (
            <ErpPrintLetterhead
              documentTitle="PURCHASE ORDER"
              documentNumber={pPo?.poNumber}
              generatedAt={printPayload.printedAt}
            >
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs bg-slate-50 p-3.5 rounded border border-slate-200" data-testid="print-po-header-meta">
                <div className="space-y-0.5">
                  <p className="font-bold text-slate-700 uppercase">Supplier &amp; Invoice</p>
                  <p className="font-bold text-slate-900 text-sm">{printPayload.supplier?.name || pPo?.supplierName || 'Supplier'}</p>
                  {printPayload.supplier?.phoneNumber && <p>Phone: {printPayload.supplier.phoneNumber}</p>}
                  {printPayload.supplier?.address && <p className="text-slate-600">{printPayload.supplier.address}</p>}
                  {isFinancial && printPayload.supplier?.gstin && (
                    <p>GSTIN: <strong className="font-mono">{printPayload.supplier.gstin}</strong></p>
                  )}
                  <p>
                    Supplier Invoice #:{' '}
                    <strong>{summary.supplierInvoiceNumber || (summary.isCancelled ? 'Not Applicable' : 'Pending')}</strong>
                  </p>
                  <p>
                    Supplier Invoice Date:{' '}
                    <strong>{summary.supplierInvoiceDate ? formatDateDMY(summary.supplierInvoiceDate) : '—'}</strong>
                  </p>
                </div>
                <div className="space-y-0.5">
                  <p className="font-bold text-slate-700 uppercase">Order Dates &amp; Info</p>
                  {pPo?.companyName && (
                    <p>Brand / Company: <strong>{pPo.companyName}</strong></p>
                  )}
                  <p data-testid="print-po-order-date">
                    Order Date: <strong>{summary.orderDate ? formatDateDMY(summary.orderDate) : '—'}</strong>
                  </p>
                  <p data-testid="print-po-expected-date">
                    Expected Delivery: <strong>{summary.expectedDeliveryDate ? formatDateDMY(summary.expectedDeliveryDate) : '—'}</strong>
                  </p>
                  <p data-testid="print-po-received-date">
                    Received Date:{' '}
                    <strong>
                      {summary.receivedDate
                        ? formatDateDMY(summary.receivedDate)
                        : summary.isCancelled
                          ? 'Not Applicable'
                          : 'Pending Receipt'}
                    </strong>
                  </p>
                  <p>
                    Status: <strong>{pPo?.status}</strong> · Type: <strong>{pPo?.purchaseType || 'owned'}</strong>
                  </p>
                  <p>
                    Payment: <strong>{pPo?.paymentType || 'credit'}</strong>
                    {isFinancial && pPo?.paymentTermsDays ? ` (${pPo.paymentTermsDays} days)` : ''} · Reconciliation:{' '}
                    <strong>{summary.isCancelled ? 'Not Applicable' : (pPo?.reconciliationStatus || 'Pending')}</strong>
                  </p>
                  {pPo?.sourcePoNumber && (
                    <p>
                      Source Ref:{' '}
                      <strong>{pPo.sourceAction === 'reorder' ? 'Reordered' : 'Cloned'} from {pPo.sourcePoNumber}</strong>
                    </p>
                  )}
                </div>
              </div>

              {/* Vehicle & Logistics Details */}
              <div className="p-3 rounded border border-blue-200 bg-blue-50/40 text-xs space-y-1.5" data-testid="print-po-vehicle-section">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="font-bold text-blue-950 uppercase">Vehicle &amp; Delivery Logistics</p>
                  <span className="text-[11px] font-semibold text-blue-900">
                    {summary.logistics.shipmentNumber ? `${summary.logistics.shipmentNumber} · ` : ''}
                    Stage: <strong>{summary.isCancelled ? 'cancelled' : summary.logistics.logisticsStatus}</strong>
                  </span>
                </div>
                {hasLogisticsInfo ? (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 text-slate-800">
                    <p>
                      <strong>Vehicle:</strong> {vDetails?.vehicleNumber || '—'}{' '}
                      {vDetails?.ownership
                        ? `(${vDetails.ownership === 'own' ? 'Own Vehicle' : 'Hired Vehicle'}${vDetails.vehicleType ? ` · ${vDetails.vehicleType}` : ''})`
                        : vDetails?.vehicleType
                          ? `(${vDetails.vehicleType})`
                          : ''}
                    </p>
                    <p>
                      <strong>Driver:</strong> {vDetails?.driverName || '—'}{' '}
                      {vDetails?.driverPhone ? `(${vDetails.driverPhone})` : ''}
                    </p>
                    <p><strong>Loading Location:</strong> {summary.logistics.supplierLoadingLocation || '—'}</p>
                    <p><strong>Unloading Location:</strong> {summary.logistics.shopUnloadingLocation || '—'}</p>
                    {summary.logistics.dispatchedAt && (
                      <p><strong>Dispatched At:</strong> {formatDateTimeIST(summary.logistics.dispatchedAt)}</p>
                    )}
                    {summary.logistics.arrivedAt && (
                      <p><strong>Arrived At:</strong> {formatDateTimeIST(summary.logistics.arrivedAt)}</p>
                    )}
                    {summary.logistics.unloadedAt && (
                      <p><strong>Unloaded At:</strong> {formatDateTimeIST(summary.logistics.unloadedAt)}</p>
                    )}
                    {summary.logistics.grnCompletedAt && (
                      <p><strong>GRN Completed At:</strong> {formatDateTimeIST(summary.logistics.grnCompletedAt)}</p>
                    )}
                  </div>
                ) : (
                  <p className="text-slate-500">No vehicle or logistics details recorded yet.</p>
                )}
              </div>

              {summary.isCancelled && (
                <div className="p-3 rounded border border-rose-200 bg-rose-50 text-xs text-rose-900 space-y-1">
                  <p><strong>Cancellation Reason:</strong> {pPo?.cancellationReason || 'Reason not recorded'}</p>
                  {pPo?.cancellationExplanation && (
                    <p><strong>Explanation:</strong> {pPo.cancellationExplanation}</p>
                  )}
                  {pPo?.cancelledAt && (
                    <p><strong>Cancelled At:</strong> {formatDateTimeIST(pPo.cancelledAt)}</p>
                  )}
                </div>
              )}

              <table className="w-full text-left erp-table border border-slate-200">
                <thead>
                  <tr>
                    <th>Product</th>
                    <th className="text-right">Ord Pkgs</th>
                    <th className="text-right">Recd</th>
                    <th className="text-right">Free</th>
                    {isFinancial && <th className="text-right">Rate / Pkg</th>}
                    {isFinancial && <th className="text-right">GST</th>}
                    {isFinancial && <th className="text-right">Line Total</th>}
                  </tr>
                </thead>
                <tbody>
                  {(pPo?.items || []).map((it: any, idx: number) => {
                    const ord = it.orderedPackages ?? it.orderedQty ?? 0;
                    const rec = it.receivedPackages ?? it.receivedQty ?? 0;
                    return (
                      <tr key={idx}>
                        <td>
                          <p className="font-semibold text-slate-900">{it.productName}</p>
                          {(it.brandName || it.packageType || it.packSize) && (
                            <p className="text-[11px] text-slate-500">
                              {it.brandName ? `${it.brandName} · ` : ''}
                              {it.packageType || 'Bag'}
                              {it.packSize ? ` (${it.packSize} ${it.measurementUnit || it.unit || ''})` : ''}
                            </p>
                          )}
                        </td>
                        <td className="text-right font-mono">{ord}</td>
                        <td className="text-right font-mono font-bold">{rec}</td>
                        <td className="text-right font-mono">{it.freeQty || 0}</td>
                        {isFinancial && (
                          <td className="text-right font-mono">
                            {formatINRFromPair(it.ratePerPackagePaise ?? it.ratePaise, it.ratePerPackage ?? it.rate)}
                          </td>
                        )}
                        {isFinancial && <td className="text-right font-mono">{it.gstPercent ?? 0}%</td>}
                        {isFinancial && (
                          <td className="text-right font-mono font-bold">
                            {formatINRFromPair(it.totalAmountPaise, it.totalAmount)}
                          </td>
                        )}
                      </tr>
                    );
                  })}
                </tbody>
              </table>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs pt-1">
                <div className="space-y-2">
                  {summary.goodsReceipts.length > 0 && (
                    <div className="p-3 rounded border border-slate-200 bg-slate-50 space-y-1">
                      <p className="font-bold uppercase text-slate-700">Goods Receipts ({summary.goodsReceipts.length})</p>
                      {summary.goodsReceipts.map((gr: any) => (
                        <div key={gr._id || gr.receiptNumber} className="flex justify-between gap-2">
                          <span>
                            <strong className="font-mono">{gr.receiptNumber}</strong> · {formatDateDMY(gr.receiptDate || gr.createdAt)}
                            {gr.supplierInvoiceNumber ? ` · Inv ${gr.supplierInvoiceNumber}` : ''}
                          </span>
                          {isFinancial && gr.totalExpectedCostPaise != null && (
                            <strong className="font-mono">{formatINRFromPair(gr.totalExpectedCostPaise)}</strong>
                          )}
                        </div>
                      ))}
                    </div>
                  )}

                  {isFinancial && summary.expenses.length > 0 && (
                    <div className="p-3 rounded border border-slate-200 bg-slate-50 space-y-1">
                      <p className="font-bold uppercase text-slate-700">Procurement Expenses ({summary.expenses.length})</p>
                      {summary.expenses.map((exp: any) => (
                        <div key={exp._id || `${exp.category}-${exp.amountPaise}`} className="flex justify-between gap-2">
                          <span>
                            <strong className="uppercase">{exp.category}</strong>
                            {exp.notes ? ` · ${exp.notes}` : ''}
                          </span>
                          <strong className="font-mono">{formatINRFromPair(exp.amountPaise, exp.amount)}</strong>
                        </div>
                      ))}
                    </div>
                  )}

                  {pPo?.notes && (
                    <div className="p-2.5 rounded border border-slate-200 bg-white">
                      <p className="font-bold uppercase text-slate-600 mb-0.5">Order Notes</p>
                      <p className="text-slate-700">{pPo.notes}</p>
                    </div>
                  )}
                </div>

                {isFinancial && summary.totals && (
                  <div className="p-3.5 rounded border border-blue-200 bg-blue-50/40 space-y-1.5" data-testid="print-po-totals-section">
                    <p className="font-bold uppercase text-blue-950 border-b border-blue-200 pb-1">Order Financial Summary</p>
                    <div className="flex justify-between">
                      <span className="text-slate-600">Taxable / Subtotal</span>
                      <span className="font-mono font-semibold">{formatINRFromPair(summary.totals.subtotalPaise)}</span>
                    </div>
                    {summary.totals.itemDiscountTotalPaise > 0 && (
                      <div className="flex justify-between text-emerald-800">
                        <span>Item Discounts</span>
                        <span className="font-mono">-{formatINRFromPair(summary.totals.itemDiscountTotalPaise)}</span>
                      </div>
                    )}
                    {summary.totals.orderDiscountPaise > 0 && (
                      <div className="flex justify-between text-emerald-800">
                        <span>Order Discount ({summary.totals.orderDiscountPercent}%)</span>
                        <span className="font-mono">-{formatINRFromPair(summary.totals.orderDiscountPaise)}</span>
                      </div>
                    )}
                    <div className="flex justify-between">
                      <span className="text-slate-600">GST Total</span>
                      <span className="font-mono font-semibold">{formatINRFromPair(summary.totals.gstTotalPaise)}</span>
                    </div>
                    <div className="flex justify-between text-sm font-extrabold text-blue-950 border-t border-blue-200 pt-1.5" data-testid="print-po-total-amount">
                      <span>Total PO Amount</span>
                      <span className="font-mono">{formatINRFromPair(summary.totals.totalExpectedAmountPaise)}</span>
                    </div>
                    {summary.totals.totalReceivedAmountPaise > 0 && (
                      <div className="flex justify-between">
                        <span className="text-slate-700">Total Received (GRN)</span>
                        <span className="font-mono font-bold">{formatINRFromPair(summary.totals.totalReceivedAmountPaise)}</span>
                      </div>
                    )}
                    {summary.totals.totalExpensesPaise > 0 && (
                      <>
                        <div className="flex justify-between">
                          <span className="text-slate-700">Transport &amp; Procurement Expenses</span>
                          <span className="font-mono font-semibold">{formatINRFromPair(summary.totals.totalExpensesPaise)}</span>
                        </div>
                        <div className="flex justify-between font-bold text-slate-900 border-t border-slate-200 pt-1">
                          <span>Total Landed Cost</span>
                          <span className="font-mono">{formatINRFromPair(summary.totals.totalLandedCostPaise)}</span>
                        </div>
                      </>
                    )}
                    <div className="flex justify-between border-t border-slate-200 pt-1">
                      <span className="text-slate-600">Paid Amount</span>
                      <span className="font-mono text-emerald-800 font-semibold">{formatINRFromPair(summary.totals.paidAmountPaise)}</span>
                    </div>
                    <div className="flex justify-between font-bold text-slate-900">
                      <span>Balance Payable ({summary.totals.paymentStatus})</span>
                      <span className="font-mono">{formatINRFromPair(summary.totals.balancePaise)}</span>
                    </div>
                  </div>
                )}
              </div>
            </ErpPrintLetterhead>
          );
        })()}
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

      {/* Shared PO-Level Supplier Payment Modal */}
      <SupplierPaymentModal
        open={poPayOpen}
        onClose={() => setPoPayOpen(false)}
        poContext={
          poDetail
            ? {
                purchaseOrderId: poDetail._id,
                poNumber: poDetail.poNumber,
                supplierId: String(poDetail.supplierId?._id || poDetail.supplierId || ''),
                supplierName: poDetail.supplierId?.name || poDetail.supplierName || 'Supplier',
                supplierCode: poDetail.supplierId?.code,
                confirmedPayablePaise:
                  poDetail.payableSummary?.totalSupplierPayablePaise ?? poDetail.confirmedPayablePaise ?? poDetail.totalReceivedAmountPaise ?? 0,
                verifiedPaidPaise: poDetail.payableSummary?.paidAmountPaise ?? poDetail.paidAmountPaise ?? 0,
                remainingPayablePaise: poDetail.payableSummary?.remainingPayablePaise ?? poDetail.balancePaise ?? 0,
                pendingVerificationAmountPaise: poDetail.payableSummary?.pendingVerificationAmountPaise ?? 0,
                paymentDueDate: poDetail.payableSummary?.paymentDueDate ?? poDetail.paymentDueDate,
                isOverdue: poDetail.payableSummary?.isOverdue ?? poDetail.isOverdue,
                overdueDays: poDetail.payableSummary?.overdueDays ?? poDetail.overdueDays,
              }
            : null
        }
        onSuccess={async (res) => {
          const sp = res?.supplierPayment;
          setSuccess(
            sp?.verificationStatus === 'PENDING_VERIFICATION'
              ? `Payment ${sp.paymentNumber} submitted as PENDING_VERIFICATION.`
              : `Payment ${sp?.paymentNumber || ''} posted & synchronized cleanly across PO and Supplier ledgers.`
          );
          await Promise.all([loadAll(), poDetail?._id ? inspectPo(poDetail) : Promise.resolve()]);
        }}
      />

      {/* Complete Payment Transaction & Verification Modal */}
      <SupplierPaymentDetailModal
        open={Boolean(detailTxId)}
        paymentId={detailTxId}
        onClose={() => setDetailTxId(null)}
        onUpdated={async () => {
          await Promise.all([loadAll(), poDetail?._id ? inspectPo(poDetail) : Promise.resolve()]);
        }}
        onSelectPoId={(poId) => {
          const match = pos.find((p) => String(p._id) === String(poId));
          void inspectPo(match || { _id: poId, poNumber: 'PO' });
        }}
      />

      {/* Procurement Expense Partial / Full Payment Modal */}
      <PoExpensePaymentModal
        open={Boolean(expPayTarget)}
        purchaseOrderId={poDetail?._id || ''}
        poNumber={poDetail?.poNumber || ''}
        expense={expPayTarget}
        onClose={() => setExpPayTarget(null)}
        onSuccess={async () => {
          setSuccess(`Expense payment recorded cleanly for ${poDetail?.poNumber || 'PO'}.`);
          await Promise.all([loadAll(), poDetail?._id ? inspectPo(poDetail) : Promise.resolve()]);
        }}
      />
    </div>
  );
};
