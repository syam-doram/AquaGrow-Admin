import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  Boxes,
  CheckCircle2,
  ClipboardCheck,
  Download,
  Edit3,
  Eye,
  History,
  Lock,
  Plus,
  Printer,
  RefreshCw,
  ShieldCheck,
  Sliders,
  MessageSquare,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { shopErpApi } from '../services/shopErpApi';
import { hasErpPermission, isFinancialRole } from '../rbac/erpPermissions';
import {
  downloadCsv,
  formatDateDMY,
  formatDateTimeIST,
  formatErpError,
  formatINRFromPair,
  formatIndianNumber,
  generateIdempotencyKey,
  getIstDateKey,
} from '../utils/formatters';
import {
  baseQtyToPackages,
  computeBaseUnitsPerPackage,
  formatPackageAndBaseDisplay,
  formatPackageDescriptor,
  normalizePackageType,
  pluralizePackageType,
  validateProductUnitConfig,
} from '../utils/packageConversion';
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

function toDateInputValue(raw?: string | Date | null): string {
  if (!raw) return '';
  const d = raw instanceof Date ? raw : new Date(raw);
  if (Number.isNaN(d.getTime())) return '';
  return d.toISOString().slice(0, 10);
}

export const ErpInventoryPage: React.FC = () => {
  const { user } = useAuth();
  const isFinancial = isFinancialRole(user?.role, user?.backendRole);
  const canOpeningStock = hasErpPermission(user?.role, 'products:create', user?.backendRole);
  const canAdjust =
    hasErpPermission(user?.role, 'products:edit', user?.backendRole) ||
    hasErpPermission(user?.role, 'dayclose:approve', user?.backendRole);
  const canEditBatch = hasErpPermission(user?.role, 'products:edit', user?.backendRole);
  const canManagePricing =
    isFinancial && hasErpPermission(user?.role, 'products:pricing:manage', user?.backendRole);
  const canReconcile = hasErpPermission(user?.role, 'dayclose:approve', user?.backendRole);
  const canQuarantineWriteOff =
    isFinancial && hasErpPermission(user?.role, 'inventory:quarantine:writeoff', user?.backendRole);

  const [tab, setTab] = useState<'batches' | 'alerts' | 'movements' | 'by-company' | 'quarantine' | 'daily-print'>('batches');
  const [ownershipFilter, setOwnershipFilter] = useState('');
  const [productFilter, setProductFilter] = useState('');
  const [expDays, setExpDays] = useState('30');
  const [previewOpen, setPreviewOpen] = useState(false);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [previewData, setPreviewData] = useState<any>(null);
  const [copiedPreview, setCopiedPreview] = useState(false);
  const [dailyDate, setDailyDate] = useState(() => getIstDateKey());
  const [dailyCompany, setDailyCompany] = useState('');
  const [dailyCategory, setDailyCategory] = useState('');
  const [dailyStockFilter, setDailyStockFilter] = useState<'all' | 'available' | 'out_of_stock' | 'moved_today'>('all');

  // Movements filters
  const [movFrom, setMovFrom] = useState('');
  const [movTo, setMovTo] = useState('');
  const [movCompany, setMovCompany] = useState('');
  const [movCategory, setMovCategory] = useState('');
  const [movBatchNum, setMovBatchNum] = useState('');
  const [movCategoryType, setMovCategoryType] = useState('');
  const [movSupplierId, setMovSupplierId] = useState('');
  const [movInvoiceNo, setMovInvoiceNo] = useState('');
  const [movSearchQ, setMovSearchQ] = useState('');

  const [products, setProducts] = useState<any[]>([]);
  const [suppliers, setSuppliers] = useState<any[]>([]);
  const [batches, setBatches] = useState<any[]>([]);
  const [alerts, setAlerts] = useState<any>(null);
  const [movements, setMovements] = useState<any[]>([]);
  const [movPage, setMovPage] = useState(1);
  const [movTotal, setMovTotal] = useState<number | null>(null);
  const [movTotalPages, setMovTotalPages] = useState(1);
  const [movLoading, setMovLoading] = useState(false);
  const [byCompany, setByCompany] = useState<any[]>([]);
  const [byCompanyCount, setByCompanyCount] = useState<number | null>(null);
  const [valuation, setValuation] = useState<any>(null);
  const [dailyReport, setDailyReport] = useState<any>(null);
  const [dailyLoading, setDailyLoading] = useState(false);
  const [physicalVerifications, setPhysicalVerifications] = useState<any[]>([]);
  const [physicalInputs, setPhysicalInputs] = useState<Record<string, { count: string; remarks: string }>>({});
  const [reviewNotesById, setReviewNotesById] = useState<Record<string, string>>({});
  const [reconciliation, setReconciliation] = useState<any>(null);
  const [quarantineItems, setQuarantineItems] = useState<any[]>([]);
  const [writeOffNotesById, setWriteOffNotesById] = useState<Record<string, string>>({});

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  // Opening Stock Modal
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
    gstPercent: '', purchaseDiscountPercent: '', taxBasis: 'inclusive',
    notes: '',
  });

  // Package-Based Stock Adjustment Modal
  const [adjModal, setAdjModal] = useState(false);
  const [adjConfirm, setAdjConfirm] = useState(false);
  const [adjKey, setAdjKey] = useState('');
  const [adjError, setAdjError] = useState<string | null>(null);
  const [adjForm, setAdjForm] = useState({
    productId: '',
    batchId: '',
    action: 'remove' as 'add' | 'remove',
    quantityPackages: '',
    reason: 'manual_adjustment',
    notes: '',
  });

  // Batch Details, Edit, Financial Correction & History Modals
  const [detailBatch, setDetailBatch] = useState<any>(null);
  const [detailModalOpen, setDetailModalOpen] = useState(false);

  const [editBatchTarget, setEditBatchTarget] = useState<any>(null);
  const [editBatchOpen, setEditBatchOpen] = useState(false);
  const [editBatchError, setEditBatchError] = useState<string | null>(null);
  const [editBatchForm, setEditBatchForm] = useState({
    batchNumber: '',
    manufactureDate: '',
    expiryDate: '',
    mrp: '',
    notes: '',
    reason: '',
  });

  const [finCorrOpen, setFinCorrOpen] = useState(false);
  const [finCorrError, setFinCorrError] = useState<string | null>(null);
  const [finCorrForm, setFinCorrForm] = useState({
    purchaseRatePerPackage: '',
    gstPercent: '0',
    taxBasis: 'inclusive' as 'inclusive' | 'exclusive',
    allocatedExpensePerPackage: '',
    landedCostPerPackage: '',
    reason: '',
  });

  const [historyBatch, setHistoryBatch] = useState<any>(null);
  const [historyLogs, setHistoryLogs] = useState<any[]>([]);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [historyLoading, setHistoryLoading] = useState(false);

  const loadCore = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [prodRes, batchRes, alertRes, valRes, mvCountRes, compRes, supRes] = await Promise.allSettled([
        shopErpApi.listProducts({ isActive: 'true' }),
        shopErpApi.listInventoryBatches({
          productId: productFilter || undefined,
          ownershipType: ownershipFilter || undefined,
        }),
        shopErpApi.getInventoryAlerts(Number(expDays || 30)),
        isFinancial ? shopErpApi.getInventoryValuation() : Promise.resolve(null),
        shopErpApi.listStockMovements({ productId: productFilter || undefined, paginate: true, page: 1, limit: 1 }),
        shopErpApi.getInventoryByCompany(),
        isFinancial ? shopErpApi.listSuppliers() : Promise.resolve(null),
      ]);

      if (prodRes.status === 'fulfilled') setProducts(Array.isArray(prodRes.value) ? prodRes.value : prodRes.value?.items || []);
      if (batchRes.status === 'fulfilled') setBatches(Array.isArray(batchRes.value) ? batchRes.value : []);
      if (alertRes.status === 'fulfilled') setAlerts(alertRes.value);
      if (valRes.status === 'fulfilled') setValuation(valRes.value);
      if (mvCountRes.status === 'fulfilled' && mvCountRes.value) {
        setMovTotal(mvCountRes.value?.total ?? null);
      }
      if (compRes.status === 'fulfilled' && compRes.value) {
        const list = compRes.value?.companies || [];
        setByCompany(list);
        setByCompanyCount(list.length);
      }
      if (supRes.status === 'fulfilled' && supRes.value) {
        setSuppliers(Array.isArray(supRes.value) ? supRes.value : supRes.value?.items || []);
      }
    } catch (err) {
      setError(formatErpError(err));
    } finally {
      setLoading(false);
    }
  }, [productFilter, ownershipFilter, expDays, isFinancial]);

  const loadTabSpecific = useCallback(async () => {
    try {
      if (tab === 'movements') {
        setMovLoading(true);
        const mv = await shopErpApi.listStockMovements({
          productId: productFilter || undefined,
          from: movFrom || undefined,
          to: movTo || undefined,
          company: movCompany || undefined,
          category: movCategory || undefined,
          batchNumber: movBatchNum.trim() || undefined,
          movementCategory: movCategoryType || undefined,
          supplierId: isFinancial && movSupplierId ? movSupplierId : undefined,
          invoiceNumber: movInvoiceNo.trim() || undefined,
          q: movSearchQ.trim() || undefined,
          paginate: true,
          page: movPage,
          limit: 25,
        });
        setMovements(Array.isArray(mv?.items) ? mv.items : []);
        setMovTotal(mv?.total ?? 0);
        setMovTotalPages(mv?.totalPages ?? 1);
      } else if (tab === 'by-company') {
        const comp = await shopErpApi.getInventoryByCompany();
        const list = comp?.companies || [];
        setByCompany(list);
        setByCompanyCount(list.length);
      } else if (tab === 'quarantine') {
        const qList = await shopErpApi.listInventoryQuarantine({
          productId: productFilter || undefined,
        });
        setQuarantineItems(Array.isArray(qList) ? qList : []);
      } else if (tab === 'daily-print') {
        setDailyLoading(true);
        const [dayRes, recRes, physRes] = await Promise.allSettled([
          shopErpApi.getDailyInventoryReport({
            date: dailyDate,
            company: dailyCompany || undefined,
            category: dailyCategory || undefined,
            productId: productFilter || undefined,
            stockFilter: dailyStockFilter,
          }),
          canReconcile ? shopErpApi.reconcileInventory() : Promise.resolve(null),
          shopErpApi.listPhysicalStockCounts({ date: dailyDate }),
        ]);
        if (dayRes.status === 'fulfilled') setDailyReport(dayRes.value);
        if (recRes.status === 'fulfilled') setReconciliation(recRes.value);
        if (physRes.status === 'fulfilled') {
          setPhysicalVerifications(Array.isArray(physRes.value?.items) ? physRes.value.items : []);
        }
      }
    } catch (err) {
      setError(formatErpError(err));
    } finally {
      setMovLoading(false);
      setDailyLoading(false);
    }
  }, [
    tab,
    productFilter,
    movFrom,
    movTo,
    movCompany,
    movCategory,
    movBatchNum,
    movCategoryType,
    isFinancial,
    movSupplierId,
    movInvoiceNo,
    movSearchQ,
    movPage,
    dailyDate,
    dailyCompany,
    dailyCategory,
    dailyStockFilter,
    canReconcile,
  ]);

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

  const openBatchDetails = async (batchRow: any) => {
    setDetailBatch(batchRow);
    setDetailModalOpen(true);
    try {
      const full = await shopErpApi.getInventoryBatchDetail(batchRow._id);
      setDetailBatch(full);
    } catch {
      // Keep row snapshot if detail refresh fails
    }
  };

  const openEditBatchModal = async (batchRow: any) => {
    setEditBatchError(null);
    setEditBatchTarget(batchRow);
    const initialForm = {
      batchNumber: batchRow.batchNumber || '',
      manufactureDate: toDateInputValue(batchRow.manufactureDate),
      expiryDate: toDateInputValue(batchRow.expiryDate),
      mrp:
        batchRow.mrpPerPackagePaise != null
          ? String(batchRow.mrpPerPackagePaise / 100)
          : batchRow.mrp != null
            ? String(batchRow.mrp)
            : batchRow.productId?.mrp != null
              ? String(batchRow.productId.mrp)
              : '',
      notes: batchRow.notes || '',
      reason: '',
    };
    setEditBatchForm(initialForm);
    setEditBatchOpen(true);
    try {
      const full = await shopErpApi.getInventoryBatchDetail(batchRow._id);
      setEditBatchTarget(full);
      setEditBatchForm((prev) => ({
        ...prev,
        batchNumber: prev.batchNumber === initialForm.batchNumber ? (full.batchNumber || prev.batchNumber) : prev.batchNumber,
        manufactureDate: prev.manufactureDate === initialForm.manufactureDate ? toDateInputValue(full.manufactureDate) : prev.manufactureDate,
        expiryDate: prev.expiryDate === initialForm.expiryDate ? toDateInputValue(full.expiryDate) : prev.expiryDate,
        mrp:
          prev.mrp === initialForm.mrp && full.mrpPerPackagePaise != null
            ? String(full.mrpPerPackagePaise / 100)
            : prev.mrp,
        notes: prev.notes === initialForm.notes ? (full.notes || '') : prev.notes,
      }));
    } catch {
      // Keep loaded row data
    }
  };

  const handleSaveBatchEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editBatchTarget || saving) return;
    if (!editBatchForm.reason.trim()) {
      setEditBatchError('Mandatory edit reason is required for audit history.');
      return;
    }
    setSaving(true);
    setEditBatchError(null);
    try {
      await shopErpApi.editInventoryBatch(editBatchTarget._id, {
        batchNumber: editBatchForm.batchNumber.trim(),
        manufactureDate: editBatchForm.manufactureDate || null,
        expiryDate: editBatchForm.expiryDate || null,
        mrp: editBatchForm.mrp !== '' ? Number(editBatchForm.mrp) : undefined,
        notes: editBatchForm.notes.trim(),
        reason: editBatchForm.reason.trim(),
      });
      setEditBatchOpen(false);
      setSuccess(`Batch ${editBatchForm.batchNumber} updated & logged to audit history.`);
      await loadAll();
    } catch (err) {
      setEditBatchError(formatErpError(err));
    } finally {
      setSaving(false);
    }
  };

  const openFinancialCorrection = (batchObj: any) => {
    const prod = batchObj.productId || {};
    const factor = computeBaseUnitsPerPackage(prod);
    const curPurchPkg =
      batchObj.purchaseRatePerPackagePaise != null
        ? batchObj.purchaseRatePerPackagePaise / 100
        : batchObj.purchaseRatePaise != null
          ? Math.round(batchObj.purchaseRatePaise * factor) / 100
          : '';
    const curLandedPkg =
      batchObj.landedCostPerPackagePaise != null
        ? batchObj.landedCostPerPackagePaise / 100
        : batchObj.landedCostPaise != null
          ? Math.round(batchObj.landedCostPaise * factor) / 100
          : '';
    setDetailBatch(batchObj);
    setFinCorrError(null);
    setFinCorrForm({
      purchaseRatePerPackage: curPurchPkg === '' ? '' : String(curPurchPkg),
      gstPercent: String(batchObj.gstPercent ?? prod.gstRate ?? 0),
      taxBasis: batchObj.taxBasis === 'exclusive' ? 'exclusive' : 'inclusive',
      allocatedExpensePerPackage: '',
      landedCostPerPackage: curLandedPkg === '' ? '' : String(curLandedPkg),
      reason: '',
    });
    setFinCorrOpen(true);
  };

  const handleSaveFinancialCorrection = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!detailBatch || saving) return;
    if (!finCorrForm.reason.trim()) {
      setFinCorrError('Mandatory audit explanation is required for financial cost corrections.');
      return;
    }
    setSaving(true);
    setFinCorrError(null);
    try {
      const res = await shopErpApi.correctBatchFinancials(detailBatch._id, {
        purchaseRatePerPackage: finCorrForm.purchaseRatePerPackage !== '' ? Number(finCorrForm.purchaseRatePerPackage) : undefined,
        gstPercent: Number(finCorrForm.gstPercent || 0),
        taxBasis: finCorrForm.taxBasis,
        allocatedExpensePerPackage:
          finCorrForm.allocatedExpensePerPackage !== '' ? Number(finCorrForm.allocatedExpensePerPackage) : undefined,
        landedCostPerPackage:
          finCorrForm.landedCostPerPackage !== '' ? Number(finCorrForm.landedCostPerPackage) : undefined,
        reason: finCorrForm.reason.trim(),
      });
      setFinCorrOpen(false);
      setDetailBatch(res.batch);
      setSuccess(`Financial cost correction saved for batch ${res.batch?.batchNumber}. Historical invoices remain unchanged.`);
      await loadAll();
    } catch (err) {
      setFinCorrError(formatErpError(err));
    } finally {
      setSaving(false);
    }
  };

  const openBatchHistoryModal = async (batchRow: any) => {
    setHistoryBatch(batchRow);
    setHistoryOpen(true);
    setHistoryLoading(true);
    try {
      const res = await shopErpApi.getInventoryBatchHistory(batchRow._id);
      setHistoryLogs(Array.isArray(res?.logs) ? res.logs : []);
    } catch (err) {
      setError(formatErpError(err));
      setHistoryLogs([]);
    } finally {
      setHistoryLoading(false);
    }
  };

  const openStockAdjustmentForBatch = (batchRow?: any) => {
    setAdjKey(generateIdempotencyKey('adj'));
    setAdjError(null);
    if (batchRow) {
      const pid = String(batchRow.productId?._id || batchRow.productId || '');
      setAdjForm({
        productId: pid,
        batchId: String(batchRow._id),
        action: 'remove',
        quantityPackages: '',
        reason: 'manual_adjustment',
        notes: '',
      });
    } else {
      const firstPid = products[0]?._id || '';
      const firstBatch = batches.find((b) => String(b.productId?._id || b.productId) === firstPid);
      setAdjForm({
        productId: firstPid,
        batchId: firstBatch ? String(firstBatch._id) : '',
        action: 'remove',
        quantityPackages: '',
        reason: 'manual_adjustment',
        notes: '',
      });
    }
    setAdjModal(true);
  };

  const adjSelectedProduct = products.find((p) => p._id === adjForm.productId) || batches.find((b) => String(b._id) === adjForm.batchId)?.productId || {};
  const adjProductBatches = batches.filter((b) => String(b.productId?._id || b.productId) === adjForm.productId);
  const adjSelectedBatch = adjProductBatches.find((b) => String(b._id) === adjForm.batchId) || null;
  const adjFactor = computeBaseUnitsPerPackage(adjSelectedProduct);
  const adjCurrentBase = adjSelectedBatch
    ? Number(adjSelectedBatch.availableQuantity ?? adjSelectedBatch.quantity ?? 0)
    : Number(adjSelectedProduct?.stockQuantity ?? 0);
  const adjCurrentPkgs = baseQtyToPackages(adjCurrentBase, adjFactor);
  const adjQtyPkgsNum = Number(adjForm.quantityPackages || 0);
  const adjDeltaPkgs = adjForm.action === 'remove' ? -adjQtyPkgsNum : adjQtyPkgsNum;
  const adjPreviewPkgs = Number.isFinite(adjDeltaPkgs) ? Math.round((adjCurrentPkgs + adjDeltaPkgs) * 1_000_000) / 1_000_000 : adjCurrentPkgs;
  const adjFractionalBlocked =
    !adjSelectedProduct?.allowLooseSale &&
    adjQtyPkgsNum > 0 &&
    Math.abs(adjQtyPkgsNum - Math.round(adjQtyPkgsNum)) > 1e-6;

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
          gstPercent: isFinancial && osForm.gstPercent !== "" ? Number(osForm.gstPercent) : undefined,
          purchaseDiscountPercent: isFinancial && osForm.purchaseDiscountPercent !== "" ? Number(osForm.purchaseDiscountPercent) : undefined,
          taxBasis: osForm.taxBasis,
          notes: osForm.notes || undefined,
        },
        openKey
      );
      setOpenConfirm(false);
      setOpenModal(false);
      setSuccess(`Opening stock batch ${osForm.batchNumber} recorded.`);
      setOsForm({ productId: '', batchNumber: '', quantity: '', unit: '', ownershipType: 'owned', manufactureDate: '', expiryDate: '', mrp: '', purchaseRate: '', gstPercent: '', purchaseDiscountPercent: '', taxBasis: 'inclusive', notes: '' });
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
    setAdjError(null);
    setError(null);
    try {
      await shopErpApi.createStockAdjustment(
        {
          productId: adjForm.productId,
          batchId: adjForm.batchId || undefined,
          action: adjForm.action,
          quantityPackages: Number(adjForm.quantityPackages),
          reason: adjForm.reason,
          notes: adjForm.notes.trim(),
        },
        adjKey
      );
      setAdjConfirm(false);
      setAdjModal(false);
      setSuccess(
        `Audited stock adjustment (${adjForm.action === 'remove' ? '-' : '+'}${adjForm.quantityPackages} ${pluralizePackageType(adjSelectedProduct?.packageType || 'Bag', Number(adjForm.quantityPackages))}) posted.`
      );
      setAdjForm({ productId: '', batchId: '', action: 'remove', quantityPackages: '', reason: 'manual_adjustment', notes: '' });
      await loadAll();
    } catch (err) {
      setAdjConfirm(false);
      setAdjError(formatErpError(err));
    } finally {
      setSaving(false);
    }
  };

  const handleSubmitPhysicalCounts = async () => {
    const entries = Object.entries(physicalInputs)
      .filter(([, val]) => val.count !== '')
      .map(([productId, val]) => ({
        productId,
        physicalPackages: Number(val.count),
        remarks: val.remarks.trim(),
      }));
    if (entries.length === 0) {
      setError('Enter Physical Stock Count for at least one product before submitting.');
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const res = await shopErpApi.submitPhysicalStockCount({
        dateKey: dailyDate,
        entries,
      });
      setSuccess(
        `Submitted physical count verification for ${res.count} product(s). Inventory remains unchanged until Admin approves any discrepancy adjustment.`
      );
      setPhysicalInputs({});
      await loadTabSpecific();
    } catch (err) {
      setError(formatErpError(err));
    } finally {
      setSaving(false);
    }
  };

  const handleReviewVerification = async (verificationId: string, action: 'approve_adjustment' | 'reject') => {
    const note = (reviewNotesById[verificationId] || '').trim();
    if (!note) {
      setError('Enter mandatory review remarks before approving or rejecting a physical count discrepancy.');
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await shopErpApi.reviewPhysicalStockCount(verificationId, {
        action,
        reviewNotes: note,
      });
      setSuccess(
        action === 'approve_adjustment'
          ? 'Discrepancy approved and audited stock adjustment posted.'
          : 'Physical count verification rejected without modifying stock.'
      );
      await loadAll();
    } catch (err) {
      setError(formatErpError(err));
    } finally {
      setSaving(false);
    }
  };

  const uniqueCompanies = Array.from(new Set(products.map((p) => p.company).filter(Boolean))).sort();
  const uniqueCategories = Array.from(new Set(products.map((p) => p.category).filter(Boolean))).sort();

  const handleExportMovementsCsv = async () => {
    try {
      const fullRes = await shopErpApi.listStockMovements({
        productId: productFilter || undefined,
        from: movFrom || undefined,
        to: movTo || undefined,
        company: movCompany || undefined,
        category: movCategory || undefined,
        batchNumber: movBatchNum.trim() || undefined,
        movementCategory: movCategoryType || undefined,
        supplierId: isFinancial && movSupplierId ? movSupplierId : undefined,
        invoiceNumber: movInvoiceNo.trim() || undefined,
        q: movSearchQ.trim() || undefined,
        paginate: true,
        page: 1,
        limit: 500,
      });
      const rows = Array.isArray(fullRes?.items) ? fullRes.items : movements;
      const headers = [
        'Date & Time (IST)',
        'Product Code',
        'Product Name',
        'Company / Brand',
        'Category',
        'Package Type & Size',
        'Manufacturer Batch #',
        'Internal Batch Ref',
        'Movement Type',
        'Opening (Pkgs)',
        'Inward (+Pkgs)',
        'Outward (-Pkgs)',
        'Closing (Pkgs)',
        'Secondary Base Qty',
        ...(isFinancial ? ['Unit Cost / Package (₹)', 'Supplier'] : []),
        'Transaction Ref',
        'Performed By',
        'Reason / Notes',
      ];
      downloadCsv(
        `stock-movements-${getIstDateKey()}.csv`,
        headers,
        rows.map((m: any) => [
          formatDateTimeIST(m.createdAt),
          m.productId?.code || '',
          m.productId?.name || '',
          m.productId?.company || '',
          m.productId?.category || '',
          formatPackageDescriptor(m.productId || { packageType: m.packageType, packSize: m.packSize, unit: m.baseUnitLabel }),
          m.manufacturerBatchNumber || m.batchId?.batchNumber || '—',
          m.internalBatchRef || '',
          m.movementTypeLabel || m.reason,
          m.openingPackages ?? '',
          m.inwardPackages || 0,
          m.outwardPackages || 0,
          m.closingPackages ?? '',
          `${m.closingBaseQty ?? ''} ${m.baseUnitLabel || ''}`,
          ...(isFinancial
            ? [
                m.unitCostPerPackagePaise != null ? (m.unitCostPerPackagePaise / 100).toFixed(2) : '',
                m.supplierName || '',
              ]
            : []),
          m.transactionReference || '',
          m.performedByName || m.performedBy || '',
          m.notes || '',
        ])
      );
    } catch (err) {
      setError(formatErpError(err));
    }
  };

  const handleExportDailyReportCsv = () => {
    const rows = dailyReport?.rows || [];
    const headers = [
      'S.No.',
      'SKU',
      'Product Name',
      'Company/Brand',
      'Package Type & Size',
      'Opening Stock (Pkgs)',
      'Purchase Inward (Pkgs)',
      'Cash Sales (Pkgs)',
      'Credit Sales (Pkgs)',
      'Customer Returns (Pkgs)',
      'Supplier Returns (Pkgs)',
      'Damaged/Expired Stock (Pkgs)',
      'Stock Adjustments (+/- Pkgs)',
      'Closing Stock (Pkgs)',
      'Physical Stock Count (Pkgs)',
      'Difference (Pkgs)',
      'Remarks',
    ];
    downloadCsv(
      `daily-stock-report-${dailyDate}.csv`,
      headers,
      rows.map((r: any) => [
        r.sNo,
        r.code,
        r.name,
        r.company,
        r.packageDescriptor,
        r.openingPackages,
        r.purchaseInwardPackages,
        r.cashSalesPackages,
        r.creditSalesPackages,
        r.customerReturnsPackages,
        r.supplierReturnsPackages,
        r.damagedExpiredPackages,
        r.stockAdjustmentsPackages,
        r.closingPackages,
        r.physicalCountPackages ?? '',
        r.differencePackages ?? '',
        r.remarks || '',
      ])
    );
  };

  const hideChromeOnReportTab = tab === 'daily-print' || tab === 'movements';

  return (
    <div className="space-y-5">
      <div className={hideChromeOnReportTab ? 'no-print' : ''}>
        <ErpPageHeader
          title="Inventory, Batches, Expiry & Ownership Split"
          subtitle="Track FEFO batches, package-normalized valuation, movement ledger & daily stock reconciliation"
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
                  onClick={() => openStockAdjustmentForBatch()}
                  className="erp-btn-secondary text-xs"
                >
                  <Sliders size={14} /> Stock Adjustment
                </button>
              )}
            </div>
          }
        />
      </div>

      {error && <div className="no-print"><ErpErrorBanner message={error} onRetry={loadAll} onDismiss={() => setError(null)} /></div>}
      {success && <div className="no-print"><ErpSuccessBanner message={success} onDismiss={() => setSuccess(null)} /></div>}

      {/* Valuation & Summary KPIs (hidden when printing Daily Stock / Movements reports) */}
      <div className="space-y-3 no-print">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <ErpKpiCard
            label="Active Batches"
            value={formatIndianNumber(batches.length, 0)}
            sublabel={`Low: ${alerts?.lowStockCount ?? 0} · Near Exp: ${alerts?.nearExpiryCount ?? 0} · Exp: ${alerts?.expiredWithStockCount ?? 0}`}
            icon={<Boxes size={18} />}
            tone="royal"
          />
          {isFinancial ? (
            <>
              <ErpKpiCard
                label="Owned / Consignment Cost"
                value={formatINRFromPair(valuation?.ownedCostPaise ?? 0)}
                sublabel={`Consignment: ${formatINRFromPair(valuation?.consignmentCostPaise ?? 0)} · Total: ${formatINRFromPair(valuation?.totalCostPaise ?? 0)}`}
                tone="emerald"
              />
              <ErpKpiCard
                label="Expected Cash Selling Value"
                value={formatINRFromPair(valuation?.expectedCashSellingValuePaise ?? valuation?.ownedRetailPaise ?? 0)}
                sublabel={
                  valuation
                    ? `Cash GP: ${formatINRFromPair(valuation.expectedCashGrossProfitPaise ?? 0)} (${valuation.expectedCashGrossMarginPercent ?? 0}%)`
                    : 'Sellable packages × Cash Rate'
                }
                tone="royal"
              />
              <ErpKpiCard
                label="Expected Credit Selling Value"
                value={formatINRFromPair(valuation?.expectedCreditSellingValuePaise ?? 0)}
                sublabel={
                  valuation
                    ? `Credit GP: ${formatINRFromPair(valuation.expectedCreditGrossProfitPaise ?? 0)} (${valuation.expectedCreditGrossMarginPercent ?? 0}%)`
                    : 'Sellable packages × Credit Rate'
                }
                tone="amber"
              />
            </>
          ) : (
            <div className="sm:col-span-3">
              <ErpRestrictedPanel
                title="Inventory Valuation & Margins Restricted"
                description="Owned cost, consignment cost, retail selling valuation, and expected gross profit are restricted to Owner and Finance Admin roles."
              />
            </div>
          )}
        </div>

        {isFinancial && valuation && (valuation.expiredQuarantinedCostPaise > 0 || valuation.missingCostBatchCount > 0) && (
          <div className="rounded-lg border border-amber-200 bg-amber-50/80 px-4 py-2.5 text-xs text-amber-950 flex flex-wrap items-center justify-between gap-2">
            <div className="space-y-0.5">
              {valuation.missingCostBatchCount > 0 && (
                <p>
                  <strong>Missing Batch Cost Flagged ({valuation.missingCostBatchCount}):</strong>{' '}
                  {(valuation.missingCostBatches || [])
                    .slice(0, 5)
                    .map((mb: any) => `${mb.batchNumber} (${mb.productCode || mb.productName})`)
                    .join(', ')}{' '}
                  — zero/missing purchase cost is excluded from GP calculation (not treated as 100% margin).
                </p>
              )}
              {valuation.expiredQuarantinedCostPaise > 0 && (
                <p>
                  <strong>Physical vs Sellable Split:</strong> Physical Cost{' '}
                  {formatINRFromPair(valuation.physicalCostPaise)} vs Sellable Cost{' '}
                  {formatINRFromPair(valuation.sellableCostPaise)} (excludes{' '}
                  {formatINRFromPair(valuation.expiredQuarantinedCostPaise)} expired/quarantined stock).
                </p>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Navigation & Primary Filter Bar */}
      <div className="erp-card p-3 flex flex-wrap items-center justify-between gap-3 no-print">
        <div className="flex items-center gap-1.5 flex-wrap">
          {[
            { id: 'batches', label: `Batches (${batches.length})` },
            {
              id: 'alerts',
              label: `Expiry & Low Stock Alerts (${(alerts?.lowStockCount ?? 0) + (alerts?.nearExpiryCount ?? 0) + (alerts?.expiredWithStockCount ?? 0)})`,
            },
            { id: 'movements', label: movTotal === null ? 'Movements (…)' : `Movements (${movTotal})` },
            { id: 'by-company', label: byCompanyCount === null ? 'Company-Wise (…)' : `Company-Wise (${byCompanyCount})` },
            { id: 'quarantine', label: `Return Quarantine (${quarantineItems.length})` },
            { id: 'daily-print', label: 'Daily Stock Print & Reconcile' },
          ].map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id as any)}
              className={`px-3 py-1.5 rounded-md text-xs font-bold cursor-pointer ${
                tab === item.id ? 'bg-blue-700 text-white' : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2 flex-wrap">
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
                    <th>Product &amp; Pack</th>
                    <th>Batch #</th>
                    <th>Ownership</th>
                    <th className="text-right">Available (Pkgs)</th>
                    <th className="text-right">Damaged / Ret</th>
                    <th>Expiry</th>
                    {isFinancial && <th className="text-right">Landed Cost / Pkg</th>}
                    <th>Status</th>
                    <th>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {batches.map((b) => {
                    const p = b.productId || {};
                    const availBase = Number(b.availableQuantity ?? b.quantity ?? 0);
                    const disp = formatPackageAndBaseDisplay(availBase, p);
                    const factor = b.baseUnitsPerPackage || disp.factor;
                    const unitCostBase = b.landedCostPaise ?? b.unitCostPaise ?? b.purchaseRatePaise ?? 0;
                    const costPerPkgPaise = b.landedCostPerPackagePaise ?? Math.round(unitCostBase * factor);
                    const uInfo = validateProductUnitConfig(p);
                    const hasZeroCost = isFinancial && unitCostBase <= 0;

                    return (
                      <tr key={b._id}>
                        <td className="font-semibold text-xs">
                          <div>{p.name || 'Product'}</div>
                          <div className="text-[10px] text-slate-500 font-normal">
                            {p.company || '—'} · {formatPackageDescriptor(p)}
                          </div>
                          {!uInfo.valid && (
                            <span
                              className="inline-block mt-0.5 px-1.5 py-0.5 rounded bg-amber-100 text-amber-900 border border-amber-300 text-[10px] font-semibold"
                              title={uInfo.reason || undefined}
                            >
                              {uInfo.reason}
                            </span>
                          )}
                        </td>
        <td className="font-mono font-bold text-xs">
          <div>{b.batchNumber}</div>
          {b.manufacturerBatchNumber && b.manufacturerBatchNumber !== b.batchNumber && (
            <div className="text-[10px] font-normal text-slate-500 font-sans">
              Mfg Batch: {b.manufacturerBatchNumber}
            </div>
          )}
          {hasZeroCost && (
                            <span className="inline-block mt-0.5 px-1.5 py-0.5 rounded bg-rose-50 text-rose-700 border border-rose-200 text-[10px] font-sans">
                              Cost Missing
                            </span>
                          )}
                        </td>
                        <td><ErpStatusBadge status={b.ownershipType || 'owned'} /></td>
                        <td className="text-right font-bold">
                          <div>{disp.packageLabel}</div>
                          <div className="text-[10px] font-normal text-slate-500">{disp.secondaryLabel}</div>
                        </td>
                        <td className="text-right text-xs">
                          {baseQtyToPackages(b.damagedQuantity || 0, factor)} / {baseQtyToPackages(b.returnedQuantity || 0, factor)}
                        </td>
                        <td>{formatDateDMY(b.expiryDate)}</td>
                        {isFinancial && (
                          <td className="text-right">
                            {hasZeroCost ? (
                              <span className="text-xs font-semibold text-rose-700">₹0.00 (Unset)</span>
                            ) : (
                              <>
                                <div className="font-semibold">
                                  {formatINRFromPair(costPerPkgPaise)} / {normalizePackageType(p.packageType, p.unit)}
                                </div>
                                <div className="text-[10px] text-slate-500">
                                  {formatINRFromPair(unitCostBase)} / {disp.baseUnitLabel}
                                </div>
                                {Number(b.allocatedExpensePerPackagePaise || 0) > 0 && (
                                  <div className="text-[10px] text-blue-700">
                                    Incl. {formatINRFromPair(b.allocatedExpensePerPackagePaise)} exp/pkg
                                  </div>
                                )}
                              </>
                            )}
                          </td>
                        )}
                        <td><ErpStatusBadge status={b.status} /></td>
                        <td>
                          <div className="flex items-center gap-1.5 flex-wrap text-[11px]">
                            <button
                              type="button"
                              onClick={() => void openBatchDetails(b)}
                              title="View Batch Details"
                              className="px-2 py-1 rounded border border-slate-200 bg-white hover:bg-slate-50 text-blue-800 font-semibold inline-flex items-center gap-1 cursor-pointer"
                            >
                              <Eye size={12} /> View
                            </button>
                            {canEditBatch && (
                              <button
                                type="button"
                                onClick={() => void openEditBatchModal(b)}
                                title="Edit Batch"
                                className="px-2 py-1 rounded border border-slate-200 bg-white hover:bg-slate-50 text-slate-800 font-semibold inline-flex items-center gap-1 cursor-pointer"
                              >
                                <Edit3 size={12} /> Edit
                              </button>
                            )}
                            {canAdjust && (
                              <button
                                type="button"
                                onClick={() => openStockAdjustmentForBatch(b)}
                                title="Package Stock Adjustment"
                                className="px-2 py-1 rounded border border-amber-200 bg-amber-50 hover:bg-amber-100 text-amber-900 font-semibold inline-flex items-center gap-1 cursor-pointer"
                              >
                                <Sliders size={12} /> Adjust
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => void openBatchHistoryModal(b)}
                              title="Batch Edit History"
                              className="px-2 py-1 rounded border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 font-semibold inline-flex items-center gap-1 cursor-pointer"
                            >
                              <History size={12} /> History
                            </button>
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
      ) : tab === 'alerts' ? (
        <div className="space-y-4">
          <div className="erp-card p-3 flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex items-center gap-2">
              <label className="font-bold text-slate-700">Expiry Window (Days):</label>
              <input type="number" min="1" value={expDays} onChange={(e) => setExpDays(e.target.value)} className="erp-input w-24 text-xs" />
            </div>
            <button
              type="button"
              data-testid="prepare-wa-expiry-preview-btn"
              onClick={async () => {
                setPreviewOpen(true);
                setPreviewLoading(true);
                setCopiedPreview(false);
                try {
                  const res = await shopErpApi.getInventoryAlertsPreview(Number(expDays || 30));
                  setPreviewData(res);
                } catch (e) {
                  setPreviewData({ error: formatErpError(e) });
                } finally {
                  setPreviewLoading(false);
                }
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white font-semibold cursor-pointer"
            >
              <MessageSquare size={13} /> Prepare Office WhatsApp Expiry Alert (Dry-Run)
            </button>
          </div>
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
            <div className="erp-card p-4 space-y-2">
              <h3 className="text-xs font-bold uppercase text-amber-800">Low Stock Products ({alerts?.lowStockCount ?? 0})</h3>
              {(alerts?.lowStock || []).map((p: any) => {
                const d = formatPackageAndBaseDisplay(p.stockQuantity ?? 0, p);
                return (
                  <div key={p._id} className="p-2 rounded border border-amber-200 bg-amber-50/50 text-xs flex justify-between">
                    <span>{p.code} — {p.name}</span>
                    <strong>{d.packageLabel} (Min {p.minStockAlert ?? 0})</strong>
                  </div>
                );
              })}
            </div>
            <div className="erp-card p-4 space-y-2">
              <h3 className="text-xs font-bold uppercase text-amber-800">Near Expiry Batches ≤{alerts?.daysWindow ?? (Number(expDays) || 30)}d ({alerts?.nearExpiryCount ?? 0})</h3>
              {(alerts?.nearExpiryBatches || []).map((b: any) => {
                const d = formatPackageAndBaseDisplay(b.availableQuantity ?? 0, b.productId || {});
                return (
                  <div key={b._id} className="p-2 rounded border border-amber-200 bg-amber-50/50 text-xs flex justify-between gap-2">
                    <div>
                      <p className="font-semibold text-slate-900">{b.productId?.name} ({b.manufacturerBatchNumber || b.batchNumber})</p>
                      <p className="text-[10px] text-slate-600">
                        Rem: {d.packageLabel} ({d.secondaryLabel})
                        {isFinancial && b.supplierId?.name ? ` · ${b.supplierId.name}` : ''}
                        {b.goodsReceiptId?.receiptNumber ? ` · ${b.goodsReceiptId.receiptNumber}` : ''}
                      </p>
                    </div>
                    <strong className="shrink-0">{formatDateDMY(b.expiryDate)}</strong>
                  </div>
                );
              })}
            </div>
            <div className="erp-card p-4 space-y-2">
              <h3 className="text-xs font-bold uppercase text-rose-800">Expired With Stock ({alerts?.expiredWithStockCount ?? 0})</h3>
              {(alerts?.expiredBatches || []).map((b: any) => {
                const d = formatPackageAndBaseDisplay(b.availableQuantity ?? 0, b.productId || {});
                return (
                  <div key={b._id} className="p-2 rounded border border-rose-200 bg-rose-50/60 text-xs flex justify-between gap-2">
                    <div>
                      <p className="font-semibold text-slate-900">{b.productId?.name} ({b.manufacturerBatchNumber || b.batchNumber})</p>
                      <p className="text-[10px] text-slate-600">
                        {d.packageLabel} ({d.secondaryLabel}) · Billing Blocked
                        {isFinancial && b.supplierId?.name ? ` · ${b.supplierId.name}` : ''}
                      </p>
                    </div>
                    <strong className="shrink-0 text-rose-800">Exp {formatDateDMY(b.expiryDate)}</strong>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      ) : tab === 'movements' ? (
        <div className="space-y-4">
          {/* Comprehensive Movements Filter Bar */}
          <div className="erp-card p-3.5 space-y-2.5 no-print">
            <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-6 gap-2 text-xs">
              <div>
                <label className="font-bold text-slate-600 block mb-1">From Date (IST)</label>
                <input type="date" value={movFrom} onChange={(e) => { setMovPage(1); setMovFrom(e.target.value); }} className="erp-input text-xs py-1" />
              </div>
              <div>
                <label className="font-bold text-slate-600 block mb-1">To Date (IST)</label>
                <input type="date" value={movTo} onChange={(e) => { setMovPage(1); setMovTo(e.target.value); }} className="erp-input text-xs py-1" />
              </div>
              <div>
                <label className="font-bold text-slate-600 block mb-1">Company / Brand</label>
                <select value={movCompany} onChange={(e) => { setMovPage(1); setMovCompany(e.target.value); }} className="erp-input text-xs py-1">
                  <option value="">All Companies</option>
                  {uniqueCompanies.map((c) => <option key={c} value={c}>{c}</option>)}
                </select>
              </div>
              <div>
                <label className="font-bold text-slate-600 block mb-1">Category</label>
                <select value={movCategory} onChange={(e) => { setMovPage(1); setMovCategory(e.target.value); }} className="erp-input text-xs py-1">
                  <option value="">All Categories</option>
                  {uniqueCategories.map((c) => <option key={c} value={c}>{c}</option>)}
                </select>
              </div>
              <div>
                <label className="font-bold text-slate-600 block mb-1">Movement Type</label>
                <select value={movCategoryType} onChange={(e) => { setMovPage(1); setMovCategoryType(e.target.value); }} className="erp-input text-xs py-1">
                  <option value="">All Movements</option>
                  <option value="opening_stock">Opening Stock</option>
                  <option value="purchase_grn">Purchase GRN</option>
                  <option value="consignment_receipt">Consignment Receipt</option>
                  <option value="cash_sale">Cash Sale</option>
                  <option value="credit_sale">Credit Sale</option>
                  <option value="customer_return">Customer Return</option>
                  <option value="sale_reversal">Sale Reversal</option>
                  <option value="supplier_return">Supplier Return</option>
                  <option value="consignment_return">Consignment Return</option>
                  <option value="damaged_stock">Damaged Stock</option>
                  <option value="expired_stock">Expired Stock</option>
                  <option value="stock_adjustment">Stock Adjustment</option>
                </select>
              </div>
              <div>
                <label className="font-bold text-slate-600 block mb-1">Batch #</label>
                <input value={movBatchNum} onChange={(e) => { setMovPage(1); setMovBatchNum(e.target.value); }} placeholder="Filter batch #" className="erp-input text-xs py-1 font-mono" />
              </div>
              {isFinancial && (
                <div>
                  <label className="font-bold text-slate-600 block mb-1">Supplier</label>
                  <select value={movSupplierId} onChange={(e) => { setMovPage(1); setMovSupplierId(e.target.value); }} className="erp-input text-xs py-1">
                    <option value="">All Suppliers</option>
                    {suppliers.map((s) => <option key={s._id} value={s._id}>{s.name}</option>)}
                  </select>
                </div>
              )}
              <div>
                <label className="font-bold text-slate-600 block mb-1">Invoice / GRN #</label>
                <input value={movInvoiceNo} onChange={(e) => { setMovPage(1); setMovInvoiceNo(e.target.value); }} placeholder="INV / GRN #" className="erp-input text-xs py-1 font-mono" />
              </div>
              <div className="sm:col-span-2">
                <label className="font-bold text-slate-600 block mb-1">Search Ledger</label>
                <input value={movSearchQ} onChange={(e) => { setMovPage(1); setMovSearchQ(e.target.value); }} placeholder="Product, batch, ref, user, notes..." className="erp-input text-xs py-1" />
              </div>
              <div className="flex items-end gap-2 sm:col-span-2">
                <button
                  type="button"
                  onClick={() => {
                    setMovFrom('');
                    setMovTo('');
                    setMovCompany('');
                    setMovCategory('');
                    setMovBatchNum('');
                    setMovCategoryType('');
                    setMovSupplierId('');
                    setMovInvoiceNo('');
                    setMovSearchQ('');
                    setMovPage(1);
                  }}
                  className="erp-btn-secondary text-xs py-1"
                >
                  Clear Filters
                </button>
                <button type="button" onClick={() => void handleExportMovementsCsv()} className="erp-btn-secondary text-xs py-1">
                  <Download size={13} /> CSV Export
                </button>
                <button type="button" onClick={() => window.print()} className="erp-btn-primary text-xs py-1">
                  <Printer size={13} /> Print Ledger
                </button>
              </div>
            </div>
          </div>

          <ErpPrintLetterhead
            documentTitle="STOCK MOVEMENT LEDGER REPORT (PACKAGE BASIS)"
            documentNumber={movFrom || movTo ? `${movFrom || 'Start'} to ${movTo || 'Today'}` : 'All History (IST)'}
          >
            <div className="erp-print-landscape">
              {movLoading ? (
                <ErpLoadingState message="Reconstructing package movement balances..." />
              ) : movements.length === 0 ? (
                <ErpEmptyState title="No Stock Movements Match Filters" description="Adjust dates, brand, category, batch number, or movement type filters." />
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left erp-table erp-print-compact-table">
                    <thead>
                      <tr>
                        <th>Date &amp; Time (IST)</th>
                        <th>Product / Brand / Cat</th>
                        <th>Package Type &amp; Size</th>
                        <th>Batch # / Ref</th>
                        <th>Movement Type</th>
                        <th className="text-right">Opening (Pkgs)</th>
                        <th className="text-right">Inward (+Pkgs)</th>
                        <th className="text-right">Outward (-Pkgs)</th>
                        <th className="text-right">Closing (Pkgs)</th>
                        {isFinancial && <th className="text-right">Unit Cost / Pkg</th>}
                        <th>Tx Ref</th>
                        <th>Performed By</th>
                        <th>Reason / Notes</th>
                      </tr>
                    </thead>
                    <tbody>
                      {movements.map((m) => {
                        const pkgType = m.packageType || m.productId?.packageType || 'Pkg';
                        const pkgPlural = pluralizePackageType(pkgType, Math.abs(m.closingPackages ?? 0));
                        return (
                          <tr key={m._id}>
                            <td className="text-[11px] whitespace-nowrap">{formatDateTimeIST(m.createdAt)}</td>
                            <td className="text-xs">
                              <strong>{m.productId?.name || 'Product'}</strong>
                              <div className="text-[10px] text-slate-500">
                                {m.productId?.company || '—'} · {m.productId?.category || 'General'} ({m.productId?.code})
                              </div>
                            </td>
                            <td className="text-xs">
                              {pkgType} ({m.packSize || 1} {m.baseUnitLabel || m.unit})
                            </td>
                            <td className="text-xs">
                              <div className="font-mono font-bold">{m.manufacturerBatchNumber || m.batchId?.batchNumber || '—'}</div>
                              {m.internalBatchRef && (
                                <div className="text-[10px] font-mono text-slate-500">Ref #{String(m.internalBatchRef).slice(-6)}</div>
                              )}
                            </td>
                            <td>
                              <ErpStatusBadge status={m.type} label={m.movementTypeLabel || m.reason} />
                            </td>
                            <td className="text-right text-xs">
                              {m.openingPackages} <span className="text-[10px] text-slate-500">{pkgType}</span>
                            </td>
                            <td className="text-right text-xs font-bold text-emerald-700">
                              {m.inwardPackages > 0 ? `+${m.inwardPackages}` : '—'}
                            </td>
                            <td className="text-right text-xs font-bold text-rose-700">
                              {m.outwardPackages > 0 ? `-${m.outwardPackages}` : '—'}
                            </td>
                            <td className="text-right text-xs font-bold">
                              <div>{m.closingPackages} {pkgPlural}</div>
                              <div className="text-[10px] font-normal text-slate-500">
                                {m.closingBaseQty} {m.baseUnitLabel}
                              </div>
                            </td>
                            {isFinancial && (
                              <td className="text-right text-xs">
                                {m.unitCostPerPackagePaise != null ? formatINRFromPair(m.unitCostPerPackagePaise) : '—'}
                                {m.supplierName && <div className="text-[10px] text-slate-500 truncate max-w-[110px]">{m.supplierName}</div>}
                              </td>
                            )}
                            <td className="text-xs font-mono">{m.transactionReference || '—'}</td>
                            <td className="text-xs">{m.performedByName || 'Staff'}</td>
                            <td className="text-xs text-slate-600 max-w-[180px]">{m.notes || '—'}</td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
              <div className="no-print">
                <ErpPaginationBar page={movPage} totalPages={movTotalPages} total={movTotal ?? 0} limit={25} onPageChange={setMovPage} />
              </div>
              <div className="print-only pt-4 mt-4 border-t border-slate-300 grid grid-cols-3 gap-6 text-[10px] text-slate-700">
                <div>Prepared By: __________________________</div>
                <div>Verified By: __________________________</div>
                <div className="text-right">Confidential Purchase Costs: {isFinancial ? 'Included (Authorized)' : 'Excluded'}</div>
              </div>
            </div>
          </ErpPrintLetterhead>
        </div>
      ) : tab === 'by-company' ? (
        <div className="erp-card overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left erp-table">
              <thead>
                <tr>
                  <th>Company</th>
                  <th className="text-right">SKUs</th>
                  <th className="text-right">Owned Stock</th>
                  <th className="text-right">Consignment Stock</th>
                  <th className="text-right">Total Stock</th>
                  {isFinancial && <th className="text-right">Cost / Cash Retail Value</th>}
                </tr>
              </thead>
              <tbody>
                {byCompany.map((c) => (
                  <tr key={c.company}>
                    <td className="font-bold">{c.company}</td>
                    <td className="text-right">{c.skuCount}</td>
                    <td className="text-right">{c.ownedPackages ?? c.ownedStockQty} Pkgs</td>
                    <td className="text-right text-blue-700 font-semibold">{c.consignmentPackages ?? c.consignmentStockQty} Pkgs</td>
                    <td className="text-right font-bold">{c.totalPackages ?? c.totalStockQty} Pkgs</td>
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
      ) : tab === 'quarantine' ? (
        <div className="erp-card overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-100 bg-slate-50/70">
            <h3 className="text-xs font-bold uppercase text-slate-700">
              Non-Saleable Return Quarantine ({quarantineItems.length})
            </h3>
            <p className="text-[11px] text-slate-500">
              Opened, Damaged, Expired &amp; Batch-Uncertain returns isolated from sellable FEFO inventory until Financial Admin disposal or supplier claim.
            </p>
          </div>
          {quarantineItems.length === 0 ? (
            <ErpEmptyState title="Quarantine is empty" description="Non-saleable approved customer returns appear here cleanly separated from sellable stock." />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left erp-table text-xs">
                <thead>
                  <tr>
                    <th>Quarantine #</th>
                    <th>Return / Invoice #</th>
                    <th>Product &amp; Batch</th>
                    <th>Grade</th>
                    <th className="text-right">Qty</th>
                    {isFinancial && <th className="text-right">Cost Loss</th>}
                    <th>Status</th>
                    {canQuarantineWriteOff && <th className="text-right">Disposition</th>}
                  </tr>
                </thead>
                <tbody>
                  {quarantineItems.map((q) => (
                    <tr key={q._id}>
                      <td className="font-mono font-bold text-rose-900">{q.quarantineCode}</td>
                      <td>
                        <div className="font-mono">{q.returnNumber || '—'}</div>
                        <div className="text-[10px] text-slate-500">{q.invoiceNumber || '—'}</div>
                      </td>
                      <td>
                        <div className="font-semibold">{q.productName}</div>
                        <div className="text-[10px] font-mono text-slate-500">
                          Batch: {q.batchNumber || 'Unknown'} {q.expiryDateSnapshot ? `· Exp: ${formatDateDMY(q.expiryDateSnapshot)}` : ''}
                        </div>
                      </td>
                      <td><ErpStatusBadge status={q.conditionGrade} tone="amber" /></td>
                      <td className="text-right font-mono">{q.quantity} {q.unit}</td>
                      {isFinancial && (
                        <td className="text-right font-mono text-rose-700">{formatINRFromPair(q.totalCostLossPaise)}</td>
                      )}
                      <td><ErpStatusBadge status={q.status} tone={q.status === 'QUARANTINED' ? 'amber' : 'green'} /></td>
                      {canQuarantineWriteOff && (
                        <td className="text-right">
                          {q.status === 'QUARANTINED' ? (
                            <div className="flex items-center justify-end gap-1">
                              <input
                                value={writeOffNotesById[q._id] || ''}
                                onChange={(e) => setWriteOffNotesById({ ...writeOffNotesById, [q._id]: e.target.value })}
                                placeholder="Disposal notes..."
                                className="erp-input text-[11px] py-1 w-36"
                              />
                              <button
                                type="button"
                                onClick={async () => {
                                  const note = (writeOffNotesById[q._id] || '').trim() || 'Authorized Admin quarantine write-off';
                                  try {
                                    await shopErpApi.writeOffQuarantinedItem(q._id, {
                                      disposalMethod: q.conditionGrade === 'EXPIRED' ? 'EXPIRED_DISPOSAL' : 'SPOILAGE_WRITEOFF',
                                      notes: note,
                                    });
                                    setSuccess(`Quarantine ${q.quarantineCode} disposed & audited.`);
                                    await loadAll();
                                  } catch (err) {
                                    setError(formatErpError(err));
                                  }
                                }}
                                className="px-2 py-1 rounded bg-rose-700 text-white text-[10px] font-bold hover:bg-rose-800"
                              >
                                Write-Off
                              </button>
                            </div>
                          ) : (
                            <span className="text-[10px] text-slate-500">{q.disposalMethod || q.status}</span>
                          )}
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      ) : (
        <div className="space-y-4">
          {/* Daily Report Controls (Hidden in Print) */}
          <div className="erp-card p-3.5 flex flex-wrap items-center justify-between gap-3 no-print">
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <div>
                <label className="font-bold text-slate-600 block mb-0.5">IST Date</label>
                <input type="date" value={dailyDate} onChange={(e) => setDailyDate(e.target.value)} className="erp-input w-auto text-xs py-1" />
              </div>
              <div>
                <label className="font-bold text-slate-600 block mb-0.5">Company / Brand</label>
                <select value={dailyCompany} onChange={(e) => setDailyCompany(e.target.value)} className="erp-input w-36 text-xs py-1">
                  <option value="">All Companies</option>
                  {uniqueCompanies.map((c) => <option key={c} value={c}>{c}</option>)}
                </select>
              </div>
              <div>
                <label className="font-bold text-slate-600 block mb-0.5">Category</label>
                <select value={dailyCategory} onChange={(e) => setDailyCategory(e.target.value)} className="erp-input w-32 text-xs py-1">
                  <option value="">All Categories</option>
                  {uniqueCategories.map((c) => <option key={c} value={c}>{c}</option>)}
                </select>
              </div>
              <div>
                <label className="font-bold text-slate-600 block mb-0.5">Stock Filter</label>
                <select value={dailyStockFilter} onChange={(e) => setDailyStockFilter(e.target.value as any)} className="erp-input w-36 text-xs py-1">
                  <option value="all">All Active SKUs</option>
                  <option value="available">Available Stock &gt; 0</option>
                  <option value="out_of_stock">Out of Stock (0)</option>
                  <option value="moved_today">Moved Today Only</option>
                </select>
              </div>
            </div>
            <div className="flex items-center gap-2 flex-wrap">
              <button
                type="button"
                disabled={saving}
                onClick={() => void handleSubmitPhysicalCounts()}
                className="erp-btn-secondary text-xs border-blue-300 text-blue-900"
              >
                <ClipboardCheck size={14} /> Submit Physical Counts
              </button>
              <button type="button" onClick={handleExportDailyReportCsv} className="erp-btn-secondary text-xs">
                <Download size={14} /> Export CSV
              </button>
              <button type="button" onClick={() => window.print()} className="erp-btn-primary text-xs">
                <Printer size={14} /> Print / Save PDF (A4 Landscape)
              </button>
            </div>
          </div>

          {/* Pending Physical Verification Discrepancy Approval Queue */}
          {physicalVerifications.filter((v) => v.status === 'pending_review').length > 0 && (
            <div className="erp-card p-4 border-amber-300 bg-amber-50/70 space-y-2 no-print">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-bold uppercase text-amber-950">
                  Pending Physical Stock Count Discrepancies ({physicalVerifications.filter((v) => v.status === 'pending_review').length})
                </h3>
                <span className="text-[11px] text-amber-800">Counts never alter system stock automatically — Admin review required.</span>
              </div>
              <div className="space-y-2">
                {physicalVerifications
                  .filter((v) => v.status === 'pending_review')
                  .map((v) => (
                    <div key={v._id} className="p-2.5 rounded bg-white border border-amber-200 flex flex-wrap items-center justify-between gap-2 text-xs">
                      <div>
                        <p className="font-bold text-slate-900">
                          {v.productId?.code || ''} {v.productId?.name || 'Product'} · Submitted by {v.submittedByName || v.submittedBy}
                        </p>
                        <p className="text-slate-600">
                          System: <strong>{v.systemPackages}</strong> vs Physical: <strong>{v.physicalPackages}</strong> ·{' '}
                          Difference: <strong className={v.differencePackages < 0 ? 'text-rose-700' : 'text-emerald-700'}>
                            {v.differencePackages > 0 ? `+${v.differencePackages}` : v.differencePackages} Pkgs
                          </strong>
                          {v.remarks ? ` · Remarks: "${v.remarks}"` : ''}
                        </p>
                      </div>
                      {canAdjust && (
                        <div className="flex items-center gap-2 flex-wrap">
                          <input
                            value={reviewNotesById[v._id] || ''}
                            onChange={(e) => setReviewNotesById((p) => ({ ...p, [v._id]: e.target.value }))}
                            placeholder="Review notes *"
                            className="erp-input text-xs py-1 w-44"
                          />
                          <button
                            type="button"
                            disabled={saving}
                            onClick={() => void handleReviewVerification(v._id, 'approve_adjustment')}
                            className="erp-btn-primary text-xs py-1 px-2.5"
                          >
                            <CheckCircle2 size={12} /> Approve &amp; Adjust
                          </button>
                          <button
                            type="button"
                            disabled={saving}
                            onClick={() => void handleReviewVerification(v._id, 'reject')}
                            className="erp-btn-secondary text-xs py-1 px-2.5 text-rose-700 border-rose-300"
                          >
                            Reject
                          </button>
                        </div>
                      )}
                    </div>
                  ))}
              </div>
            </div>
          )}

          {/* Dedicated A4 Landscape Printable Sheet */}
          <div className="erp-print-landscape">
            <ErpPrintLetterhead
              documentTitle="DAILY STOCK PRINT & RECONCILIATION REPORT (PACKAGE BASIS)"
              documentNumber={`IST Date: ${formatDateDMY(dailyDate)}`}
            >
              <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-600 border-b border-slate-200 pb-2">
                <div>
                  <strong>Scope:</strong> Brand: {dailyCompany || 'All'} · Category: {dailyCategory || 'All'} · Filter: {dailyStockFilter} · Total SKUs: {dailyReport?.totalProducts ?? 0}
                </div>
                <div>
                  {isFinancial && dailyReport?.totals?.closingCostValuePaise != null ? (
                    <span className="font-semibold text-blue-950">
                      Financial Authorized · Closing Inventory Cost: {formatINRFromPair(dailyReport.totals.closingCostValuePaise)}
                    </span>
                  ) : (
                    <span>Operational Stock Verification Sheet (Purchase Costs Excluded)</span>
                  )}
                </div>
              </div>

              {dailyLoading ? (
                <ErpLoadingState message="Computing IST historical opening/closing package buckets..." />
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left erp-table erp-print-compact-table border border-slate-300">
                    <thead>
                      <tr>
                        <th>S.No.</th>
                        <th>Product Name</th>
                        <th>Company / Brand</th>
                        <th>Package Type &amp; Size</th>
                        <th className="text-right">Opening</th>
                        <th className="text-right">Purchase Inward</th>
                        <th className="text-right">Cash Sales</th>
                        <th className="text-right">Credit Sales</th>
                        <th className="text-right">Cust. Ret</th>
                        <th className="text-right">Supp. Ret</th>
                        <th className="text-right">Dmg / Exp</th>
                        <th className="text-right">Adj (+/-)</th>
                        <th className="text-right">Closing Stock</th>
                        <th className="text-right">Physical Count</th>
                        <th className="text-right">Difference</th>
                        <th>Remarks</th>
                      </tr>
                    </thead>
                    <tbody>
                      {(dailyReport?.rows || []).map((r: any) => {
                        const inputState = physicalInputs[r.productId];
                        const enteredVal = inputState?.count ?? (r.physicalCountPackages != null ? String(r.physicalCountPackages) : '');
                        const enteredRemarks = inputState?.remarks ?? r.remarks ?? '';
                        const liveDiff =
                          enteredVal !== '' && Number.isFinite(Number(enteredVal))
                            ? Math.round((Number(enteredVal) - Number(r.closingPackages || 0)) * 1_000_000) / 1_000_000
                            : r.differencePackages;

                        return (
                          <tr key={r.productId}>
                            <td>{r.sNo}</td>
                            <td>
                              <strong>{r.name}</strong>
                              <div className="text-[9px] font-mono text-slate-500">{r.code}</div>
                            </td>
                            <td>{r.company}</td>
                            <td>{r.packageDescriptor}</td>
                            <td className="text-right">{r.openingPackages}</td>
                            <td className="text-right text-emerald-700 font-semibold">{r.purchaseInwardPackages}</td>
                            <td className="text-right">{r.cashSalesPackages}</td>
                            <td className="text-right">{r.creditSalesPackages}</td>
                            <td className="text-right">{r.customerReturnsPackages}</td>
                            <td className="text-right">{r.supplierReturnsPackages}</td>
                            <td className="text-right text-rose-700">{r.damagedExpiredPackages}</td>
                            <td className="text-right">{r.stockAdjustmentsPackages > 0 ? `+${r.stockAdjustmentsPackages}` : r.stockAdjustmentsPackages}</td>
                            <td className="text-right font-bold">{r.closingPackages}</td>
                            <td className="text-right">
                              <input
                                type="number"
                                step={r.allowLooseSale ? '0.01' : '1'}
                                min="0"
                                value={inputState?.count ?? ''}
                                placeholder={r.physicalCountPackages != null ? String(r.physicalCountPackages) : 'Count'}
                                onChange={(e) =>
                                  setPhysicalInputs((prev) => ({
                                    ...prev,
                                    [r.productId]: {
                                      count: e.target.value,
                                      remarks: prev[r.productId]?.remarks ?? r.remarks ?? '',
                                    },
                                  }))
                                }
                                className="erp-input w-16 text-right text-xs py-0.5 px-1 no-print"
                              />
                              <span className="print-only font-mono">
                                {enteredVal !== '' ? enteredVal : '________'}
                              </span>
                            </td>
                            <td className={`text-right font-semibold ${liveDiff != null && liveDiff !== 0 ? 'text-rose-700' : ''}`}>
                              {liveDiff != null ? (liveDiff > 0 ? `+${liveDiff}` : liveDiff) : '—'}
                            </td>
                            <td>
                              <input
                                value={inputState?.remarks ?? ''}
                                placeholder={r.remarks || 'Remarks...'}
                                onChange={(e) =>
                                  setPhysicalInputs((prev) => ({
                                    ...prev,
                                    [r.productId]: {
                                      count: prev[r.productId]?.count ?? '',
                                      remarks: e.target.value,
                                    },
                                  }))
                                }
                                className="erp-input w-28 text-xs py-0.5 px-1 no-print"
                              />
                              <span className="print-only text-[9px]">{enteredRemarks || ' '}</span>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                    {dailyReport?.totals && (
                      <tfoot>
                        <tr className="bg-slate-100 font-bold text-slate-900">
                          <td colSpan={4}>TOTAL (PACKAGES)</td>
                          <td className="text-right">{dailyReport.totals.openingPackages}</td>
                          <td className="text-right">{dailyReport.totals.purchaseInwardPackages}</td>
                          <td className="text-right">{dailyReport.totals.cashSalesPackages}</td>
                          <td className="text-right">{dailyReport.totals.creditSalesPackages}</td>
                          <td className="text-right">{dailyReport.totals.customerReturnsPackages}</td>
                          <td className="text-right">{dailyReport.totals.supplierReturnsPackages}</td>
                          <td className="text-right">{dailyReport.totals.damagedExpiredPackages}</td>
                          <td className="text-right">{dailyReport.totals.stockAdjustmentsPackages}</td>
                          <td className="text-right">{dailyReport.totals.closingPackages}</td>
                          <td colSpan={3} />
                        </tr>
                      </tfoot>
                    )}
                  </table>
                </div>
              )}

              {reconciliation && (
                <div className="p-2.5 rounded bg-slate-50 border border-slate-200 text-xs">
                  <strong>Product vs Batch vs Movement Reconciliation:</strong>{' '}
                  {reconciliation.discrepancyCount ?? 0} discrepancies across {reconciliation.totalProducts ?? products.length} SKUs.
                </div>
              )}

              <div className="pt-4 mt-4 border-t border-slate-300 grid grid-cols-3 gap-6 text-xs text-slate-800">
                <div>
                  <p className="font-bold">Prepared By</p>
                  <p className="mt-4 border-t border-slate-400 pt-1 text-[10px]">Staff Name &amp; Signature</p>
                </div>
                <div>
                  <p className="font-bold">Verified By</p>
                  <p className="mt-4 border-t border-slate-400 pt-1 text-[10px]">Supervisor / Auditor Signature</p>
                </div>
                <div>
                  <p className="font-bold">Admin Approval</p>
                  <p className="mt-4 border-t border-slate-400 pt-1 text-[10px]">Authorized Signatory</p>
                </div>
              </div>
            </ErpPrintLetterhead>
          </div>
        </div>
      )}

      {/* Batch Details Modal */}
      <ErpModal
        open={detailModalOpen}
        onClose={() => setDetailModalOpen(false)}
        title={`Batch Details — ${detailBatch?.batchNumber || ''}`}
        subtitle={detailBatch ? `${detailBatch.productId?.name || ''} · ${formatPackageDescriptor(detailBatch.productId || {})}` : ''}
        size="lg"
      >
        {detailBatch && (
          <div className="space-y-4 text-xs">
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 p-3 rounded-lg bg-slate-50 border border-slate-200">
              <div><span className="text-slate-500 block">Internal Batch ID (Immutable)</span><strong className="font-mono text-[11px]">{detailBatch._id}</strong></div>
              <div><span className="text-slate-500 block">Manufacturer Batch #</span><strong className="font-mono">{detailBatch.batchNumber}</strong></div>
              <div><span className="text-slate-500 block">Status &amp; Ownership</span><ErpStatusBadge status={detailBatch.status} /> <ErpStatusBadge status={detailBatch.ownershipType || 'owned'} /></div>
              <div><span className="text-slate-500 block">Product / Brand / Category</span><strong>{detailBatch.productId?.name} ({detailBatch.productId?.company} · {detailBatch.productId?.category})</strong></div>
              <div><span className="text-slate-500 block">Manufacturing Date</span><strong>{formatDateDMY(detailBatch.manufactureDate)}</strong></div>
              <div><span className="text-slate-500 block">Expiry Date</span><strong>{formatDateDMY(detailBatch.expiryDate)}</strong></div>
              <div><span className="text-slate-500 block">Received Qty</span><strong>{detailBatch.packagesReceived ?? baseQtyToPackages(detailBatch.receivedQuantity ?? 0, computeBaseUnitsPerPackage(detailBatch.productId || {}))} Pkgs</strong></div>
              <div><span className="text-slate-500 block">Sold Qty</span><strong>{detailBatch.packagesSold ?? baseQtyToPackages(detailBatch.soldQuantity ?? 0, computeBaseUnitsPerPackage(detailBatch.productId || {}))} Pkgs</strong></div>
              <div><span className="text-slate-500 block">Available Qty</span><strong className="text-emerald-700">{detailBatch.packagesAvailable ?? baseQtyToPackages(detailBatch.availableQuantity ?? 0, computeBaseUnitsPerPackage(detailBatch.productId || {}))} Pkgs</strong></div>
              <div><span className="text-slate-500 block">GRN / Received Date</span><strong>{detailBatch.goodsReceiptId?.receiptNumber || 'Opening / Manual'} · {formatDateDMY(detailBatch.goodsReceiptId?.receiptDate || detailBatch.receivedDate)}</strong></div>
              <div><span className="text-slate-500 block">PO / Supplier Invoice #</span><strong className="font-mono">{detailBatch.purchaseOrder?.poNumber || '—'} / {detailBatch.goodsReceiptId?.supplierInvoiceNumber || '—'}</strong></div>
              {isFinancial && (
                <div><span className="text-slate-500 block">Supplier Name</span><strong>{detailBatch.supplierId?.name || '—'}</strong></div>
              )}
            </div>

            {isFinancial ? (
              <div className="p-3 rounded-lg bg-blue-50/70 border border-blue-200 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-blue-950 flex items-center gap-1.5"><ShieldCheck size={14} /> Financial &amp; Landed Cost Snapshot (Confidential)</span>
                  {canManagePricing && (
                    <button type="button" onClick={() => openFinancialCorrection(detailBatch)} className="erp-btn-secondary text-[11px] py-1 px-2 border-blue-300 text-blue-900">
                      <Lock size={11} /> Authorized Cost Correction
                    </button>
                  )}
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  <div><span className="text-slate-600 block">MRP / Package</span><strong>{formatINRFromPair(detailBatch.mrpPerPackagePaise ?? detailBatch.mrpPaise)}</strong></div>
                  <div><span className="text-slate-600 block">Purchase Rate / Pkg</span><strong>{detailBatch.purchaseRatePerPackagePaise != null ? formatINRFromPair(detailBatch.purchaseRatePerPackagePaise) : 'Missing'}</strong></div>
                  <div><span className="text-slate-600 block">Landed Cost / Pkg</span><strong>{detailBatch.landedCostPerPackagePaise != null ? formatINRFromPair(detailBatch.landedCostPerPackagePaise) : 'Missing'}</strong></div>
                  <div><span className="text-slate-600 block">Tax / Allocated Exp</span><strong>{detailBatch.gstPercent ?? detailBatch.productId?.gstRate ?? 0}% ({detailBatch.taxBasis || 'inclusive'})</strong></div>
                </div>
              </div>
            ) : (
              <ErpRestrictedPanel
                title="Confidential Batch Costing Restricted"
                description="Supplier name, wholesale purchase rate, tax breakdown, and landed cost are hidden for non-financial users."
              />
            )}

            {detailBatch.notes && (
              <div className="p-2.5 rounded bg-slate-50 border border-slate-200">
                <strong>Batch Notes:</strong> {detailBatch.notes}
              </div>
            )}

            <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
              <button type="button" onClick={() => setDetailModalOpen(false)} className="erp-btn-secondary">Close</button>
            </div>
          </div>
        )}
      </ErpModal>

      {/* Edit Batch Modal (Non-Financial Metadata) */}
      <ErpModal
        open={editBatchOpen}
        onClose={() => { setEditBatchOpen(false); setEditBatchError(null); }}
        title={`Edit Batch — ${editBatchTarget?.batchNumber || ''}`}
        subtitle={`Internal ID ${String(editBatchTarget?._id || '')} & Stock Quantities are locked (use Stock Adjustment to change qty).`}
      >
        <form onSubmit={handleSaveBatchEdit} className="space-y-3 text-xs">
          {editBatchError && <ErpErrorBanner message={editBatchError} onDismiss={() => setEditBatchError(null)} />}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-2.5 rounded bg-slate-50 border border-slate-200">
            <div><span className="text-slate-500 block">Product</span><strong>{editBatchTarget?.productId?.name} ({formatPackageDescriptor(editBatchTarget?.productId || {})})</strong></div>
            <div>
              <span className="text-slate-500 block">Current Available Stock (Read-Only)</span>
              <strong>
                {editBatchTarget
                  ? formatPackageAndBaseDisplay(editBatchTarget.availableQuantity ?? editBatchTarget.quantity ?? 0, editBatchTarget.productId || {}).packageLabel
                  : '—'}
              </strong>
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="font-bold text-slate-700">Manufacturer Batch Number *</label>
              <input required value={editBatchForm.batchNumber} onChange={(e) => setEditBatchForm({ ...editBatchForm, batchNumber: e.target.value })} className="erp-input mt-1 font-mono" />
            </div>
            <div>
              <label className="font-bold text-slate-700">MRP per Package (₹)</label>
              <input type="number" step="0.01" min="0.01" value={editBatchForm.mrp} onChange={(e) => setEditBatchForm({ ...editBatchForm, mrp: e.target.value })} className="erp-input mt-1" />
            </div>
            <div>
              <label className="font-bold text-slate-700">Manufacturing Date</label>
              <input type="date" value={editBatchForm.manufactureDate} onChange={(e) => setEditBatchForm({ ...editBatchForm, manufactureDate: e.target.value })} className="erp-input mt-1" />
            </div>
            <div>
              <label className="font-bold text-slate-700">Expiry Date</label>
              <input type="date" value={editBatchForm.expiryDate} onChange={(e) => setEditBatchForm({ ...editBatchForm, expiryDate: e.target.value })} className="erp-input mt-1" />
            </div>
          </div>
          <div>
            <label className="font-bold text-slate-700">Notes</label>
            <input value={editBatchForm.notes} onChange={(e) => setEditBatchForm({ ...editBatchForm, notes: e.target.value })} className="erp-input mt-1" />
          </div>
          <div>
            <label className="font-bold text-slate-700">Mandatory Reason for Edit *</label>
            <input required value={editBatchForm.reason} onChange={(e) => setEditBatchForm({ ...editBatchForm, reason: e.target.value })} placeholder="e.g., Corrected manufacturer label typo / updated expiry date from pack" className="erp-input mt-1" />
          </div>
          <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
            <button type="button" onClick={() => setEditBatchOpen(false)} className="erp-btn-secondary">Cancel</button>
            <button type="submit" disabled={saving} className="erp-btn-primary">Save Batch Metadata</button>
          </div>
        </form>
      </ErpModal>

      {/* Authorized Batch Financial Cost Correction Modal */}
      <ErpModal
        open={finCorrOpen}
        onClose={() => { setFinCorrOpen(false); setFinCorrError(null); }}
        title={`Authorized Cost Correction — Batch ${detailBatch?.batchNumber || ''}`}
        subtitle="Preserves historical posted invoices & GRNs; logs complete before/after audit trail."
      >
        <form onSubmit={handleSaveFinancialCorrection} className="space-y-3 text-xs">
          {finCorrError && <ErpErrorBanner message={finCorrError} onDismiss={() => setFinCorrError(null)} />}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="font-bold text-blue-950">Purchase Rate per Package (₹) *</label>
              <input type="number" step="0.01" min="0" value={finCorrForm.purchaseRatePerPackage} onChange={(e) => setFinCorrForm({ ...finCorrForm, purchaseRatePerPackage: e.target.value })} className="erp-input mt-1" />
            </div>
            <div>
              <label className="font-bold text-blue-950">Tax Basis &amp; GST %</label>
              <div className="grid grid-cols-2 gap-2 mt-1">
                <select value={finCorrForm.taxBasis} onChange={(e) => setFinCorrForm({ ...finCorrForm, taxBasis: e.target.value as any })} className="erp-input">
                  <option value="inclusive">GST Inclusive</option>
                  <option value="exclusive">GST Exclusive</option>
                </select>
                <input type="number" step="0.01" min="0" max="28" value={finCorrForm.gstPercent} onChange={(e) => setFinCorrForm({ ...finCorrForm, gstPercent: e.target.value })} className="erp-input" />
              </div>
            </div>
            <div>
              <label className="font-bold text-blue-950">Allocated Freight / Expense per Pkg (₹)</label>
              <input type="number" step="0.01" min="0" value={finCorrForm.allocatedExpensePerPackage} onChange={(e) => setFinCorrForm({ ...finCorrForm, allocatedExpensePerPackage: e.target.value })} placeholder="Optional additional expense" className="erp-input mt-1" />
            </div>
            <div>
              <label className="font-bold text-blue-950">Override Landed Cost per Pkg (₹)</label>
              <input type="number" step="0.01" min="0" value={finCorrForm.landedCostPerPackage} onChange={(e) => setFinCorrForm({ ...finCorrForm, landedCostPerPackage: e.target.value })} placeholder="Auto if blank" className="erp-input mt-1" />
            </div>
          </div>
          <div>
            <label className="font-bold text-blue-950">Mandatory Financial Audit Explanation *</label>
            <input required value={finCorrForm.reason} onChange={(e) => setFinCorrForm({ ...finCorrForm, reason: e.target.value })} placeholder="e.g., Entered missing opening batch cost per supplier invoice" className="erp-input mt-1" />
          </div>
          <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
            <button type="button" onClick={() => setFinCorrOpen(false)} className="erp-btn-secondary">Cancel</button>
            <button type="submit" disabled={saving} className="erp-btn-primary">Apply Financial Correction</button>
          </div>
        </form>
      </ErpModal>

      {/* Batch Edit History Modal */}
      <ErpModal
        open={historyOpen}
        onClose={() => setHistoryOpen(false)}
        title={`Batch Edit & Adjustment History — ${historyBatch?.batchNumber || ''}`}
        size="lg"
      >
        {historyLoading ? (
          <ErpLoadingState message="Loading batch audit history..." />
        ) : historyLogs.length === 0 ? (
          <ErpEmptyState title="No Batch Edits Recorded" description="Every batch edit, cost correction, and stock adjustment appears here chronologically." />
        ) : (
          <div className="space-y-2.5 text-xs">
            {historyLogs.map((log) => (
              <div key={log._id} className="p-3 rounded-lg border border-slate-200 bg-slate-50/70 space-y-1">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <ErpStatusBadge status={log.action === 'BATCH_FINANCIAL_CORRECTION' ? 'pending' : 'approved'} label={log.action} />
                    <span className="font-semibold text-slate-800">{log.metadata?.editedByName || log.userId}</span>
                  </div>
                  <span className="text-slate-500">{formatDateTimeIST(log.createdAt)}</span>
                </div>
                {log.reason && <p className="text-slate-700"><strong>Reason:</strong> {log.reason}</p>}
                {log.restricted ? (
                  <p className="text-[11px] text-amber-800">Financial cost diff restricted to Finance/Owner Admin.</p>
                ) : Array.isArray(log.metadata?.changedFields) && log.metadata.changedFields.length > 0 ? (
                  <div className="pl-2 border-l-2 border-blue-300 space-y-0.5 text-[11px]">
                    {log.metadata.changedFields.map((cf: any, idx: number) => (
                      <div key={idx}>
                        <strong>{cf.field}:</strong>{' '}
                        <span className="line-through text-rose-700">{cf.oldValue == null || cf.oldValue === '' ? '—' : String(cf.oldValue)}</span>{' '}
                        → <span className="font-semibold text-emerald-800">{cf.newValue == null || cf.newValue === '' ? '—' : String(cf.newValue)}</span>
                      </div>
                    ))}
                  </div>
                ) : null}
              </div>
            ))}
          </div>
        )}
      </ErpModal>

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
                {products.map((p) => <option key={p._id} value={p._id}>{p.code} — {p.name} ({formatPackageDescriptor(p)})</option>)}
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
                  const uInfo = validateProductUnitConfig(selP || {});
                  const opts = selP?.allowLooseSale
                    ? Array.from(new Set([pkgU, uInfo.effectiveBaseUnit, 'kg', 'g', 'L', 'ml'].filter(Boolean) as string[]))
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
              <label className="text-xs font-bold text-slate-700">Manufacture Date</label>
              <input type="date" value={osForm.manufactureDate} onChange={e=>setOsForm({...osForm,manufactureDate:e.target.value})} className="erp-input mt-1"/>
            </div>
            <div>
              <label className="text-xs font-bold text-slate-700">Printed Batch MRP / Package (₹) *</label>
              <input type="number" min="0.01" step="0.01" value={osForm.mrp} onChange={e=>setOsForm({...osForm,mrp:e.target.value})} className="erp-input mt-1"/>
            </div>
            <div>
              <label className="text-xs font-bold text-slate-700">Expiry Date</label>
              <input type="date" value={osForm.expiryDate} onChange={(e) => setOsForm({ ...osForm, expiryDate: e.target.value })} className="erp-input mt-1" />
            </div>
            {isFinancial && (
              <div>
                <label className="text-xs font-bold text-blue-900">Purchase Rate per Package (₹)</label>
                <input type="number" min="0" step="0.01" value={osForm.purchaseRate} onChange={(e) => setOsForm({ ...osForm, purchaseRate: e.target.value })} className="erp-input mt-1" /><label className="block mt-2 text-xs font-bold">Purchase GST %</label><input type="number" min="0" max="28" step="0.01" value={osForm.gstPercent} onChange={e=>setOsForm({...osForm,gstPercent:e.target.value})} className="erp-input"/>
                <label className="block mt-2 text-xs font-bold">Purchase tax basis</label><select className="erp-input" value={osForm.taxBasis} onChange={e=>setOsForm({...osForm,taxBasis:e.target.value})}><option value="inclusive">GST inclusive</option><option value="exclusive">GST exclusive</option></select>
                <label className="block mt-2 text-xs font-bold">Purchase Discount % (as received)</label><input type="number" min="0" max="100" step="0.01" value={osForm.purchaseDiscountPercent} onChange={e=>setOsForm({...osForm,purchaseDiscountPercent:e.target.value})} className="erp-input"/>
              </div>
            )}
          </div>
          <div>
            <label className="text-xs font-bold text-slate-700">Notes</label>
            <input value={osForm.notes} onChange={(e) => setOsForm({ ...osForm, notes: e.target.value })} className="erp-input mt-1" />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setOpenModal(false)} className="erp-btn-secondary">Cancel</button>
            <button type="button" disabled={!osForm.productId || !osForm.batchNumber || Number(osForm.quantity) <= 0 || !(Number(osForm.mrp)>0)} onClick={() => setOpenConfirm(true)} className="erp-btn-primary">
              Review Opening Stock
            </button>
          </div>
        </div>
      </ErpModal>

      <ErpConfirmDialog
        open={openConfirm}
        title="Confirm Opening Stock Addition"
        description={`Add opening stock batch ${osForm.batchNumber} (${osForm.quantity} ${osForm.unit}, ${osForm.ownershipType})?`}
        confirmLabel="Post Opening Stock"
        loading={saving}
        onConfirm={executeOpeningStock}
        onCancel={() => setOpenConfirm(false)}
      />

      {/* Package-Based Stock Adjustment Modal */}
      <ErpModal
        open={adjModal}
        onClose={() => { setAdjModal(false); setAdjError(null); }}
        title="Package-Based Stock Adjustment"
        subtitle="Non-negative bounds & sealed-pack wholeness enforced on server."
        size="md"
      >
        <div className="space-y-3 text-xs">
          {adjError && <ErpErrorBanner message={adjError} onDismiss={() => setAdjError(null)} />}
          <div>
            <label className="font-bold text-slate-700">Product *</label>
            <select
              value={adjForm.productId}
              onChange={(e) => {
                const pid = e.target.value;
                const firstB = batches.find((b) => String(b.productId?._id || b.productId) === pid);
                setAdjForm({ ...adjForm, productId: pid, batchId: firstB ? String(firstB._id) : '' });
              }}
              className="erp-input mt-1"
            >
              {products.map((p) => {
                const disp = formatPackageAndBaseDisplay(p.stockQuantity ?? 0, p);
                return (
                  <option key={p._id} value={p._id}>
                    {p.code} — {p.name} ({disp.packageLabel})
                  </option>
                );
              })}
            </select>
          </div>

          <div className="grid grid-cols-2 gap-3 p-2.5 rounded bg-slate-50 border border-slate-200">
            <div><span className="text-slate-500 block">Company / Brand</span><strong>{adjSelectedProduct?.company || '—'}</strong></div>
            <div><span className="text-slate-500 block">Package Type &amp; Size</span><strong>{formatPackageDescriptor(adjSelectedProduct)}</strong></div>
            <div>
              <span className="text-slate-500 block">Current Stock (Packages)</span>
              <strong className="text-blue-900">
                {adjCurrentPkgs} {pluralizePackageType(adjSelectedProduct?.packageType || 'Bag', adjCurrentPkgs)} ({adjCurrentBase} {validateProductUnitConfig(adjSelectedProduct).effectiveBaseUnit || ''})
              </strong>
            </div>
            <div>
              <span className="text-slate-500 block">New Stock Preview</span>
              <strong className={adjPreviewPkgs < 0 ? 'text-rose-700' : 'text-emerald-700'}>
                {adjPreviewPkgs} {pluralizePackageType(adjSelectedProduct?.packageType || 'Bag', adjPreviewPkgs)}
              </strong>
            </div>
          </div>

          <div>
            <label className="font-bold text-slate-700">Target Batch *</label>
            <select value={adjForm.batchId} onChange={(e) => setAdjForm({ ...adjForm, batchId: e.target.value })} className="erp-input mt-1">
              <option value="">-- Select Target Batch --</option>
              {adjProductBatches.map((b) => {
                const d = formatPackageAndBaseDisplay(b.availableQuantity ?? 0, adjSelectedProduct);
                return (
                  <option key={b._id} value={b._id}>
                    {b.batchNumber} (Avail: {d.packageLabel} / {d.secondaryLabel})
                  </option>
                );
              })}
            </select>
          </div>

          <div className="grid grid-cols-3 gap-2">
            <div>
              <label className="font-bold text-slate-700">Add / Remove *</label>
              <select value={adjForm.action} onChange={(e) => setAdjForm({ ...adjForm, action: e.target.value as any })} className="erp-input mt-1">
                <option value="remove">Remove (-)</option>
                <option value="add">Add (+)</option>
              </select>
            </div>
            <div>
              <label className="font-bold text-slate-700">
                Qty ({pluralizePackageType(adjSelectedProduct?.packageType || 'Pkg', 2)}) *
              </label>
              <input
                type="number"
                min={adjSelectedProduct?.allowLooseSale ? '0.01' : '1'}
                step={adjSelectedProduct?.allowLooseSale ? '0.01' : '1'}
                value={adjForm.quantityPackages}
                onChange={(e) => setAdjForm({ ...adjForm, quantityPackages: e.target.value })}
                placeholder="e.g., 1"
                className="erp-input mt-1"
              />
            </div>
            <div>
              <label className="font-bold text-slate-700">Reason *</label>
              <select value={adjForm.reason} onChange={(e) => setAdjForm({ ...adjForm, reason: e.target.value })} className="erp-input mt-1">
                <option value="manual_adjustment">Manual Adjustment</option>
                <option value="expiry_writeoff">Expiry Write-off</option>
                <option value="damage_writeoff">Damage Write-off</option>
                <option value="audit_correction">Audit Correction</option>
              </select>
            </div>
          </div>

          {adjFractionalBlocked && (
            <p className="text-[11px] font-semibold text-rose-700">
              Sealed-pack product: enter a whole number of {pluralizePackageType(adjSelectedProduct?.packageType || 'Package', 2)} (fractional package adjustment blocked).
            </p>
          )}
          {adjPreviewPkgs < 0 && (
            <p className="text-[11px] font-semibold text-rose-700">
              Adjustment would drop available stock below zero ({adjPreviewPkgs}). Negative stock is blocked.
            </p>
          )}

          <div>
            <label className="font-bold text-slate-700">Mandatory Audit Explanation *</label>
            <input required value={adjForm.notes} onChange={(e) => setAdjForm({ ...adjForm, notes: e.target.value })} placeholder="Explain cause of physical discrepancy or write-off" className="erp-input mt-1" />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setAdjModal(false)} className="erp-btn-secondary">Cancel</button>
            <button
              type="button"
              disabled={
                !adjForm.productId ||
                !adjForm.quantityPackages ||
                adjQtyPkgsNum <= 0 ||
                adjFractionalBlocked ||
                adjPreviewPkgs < 0 ||
                !adjForm.notes.trim()
              }
              onClick={() => setAdjConfirm(true)}
              className="erp-btn-primary"
            >
              Review Adjustment
            </button>
          </div>
        </div>
      </ErpModal>

      <ErpConfirmDialog
        open={adjConfirm}
        title="Confirm Package Stock Adjustment"
        description={`${adjForm.action === 'remove' ? 'Remove' : 'Add'} ${adjForm.quantityPackages} ${pluralizePackageType(adjSelectedProduct?.packageType || 'Package', Number(adjForm.quantityPackages))} (${adjForm.reason})? New preview: ${adjPreviewPkgs}.`}
        confirmLabel="Post Adjustment"
        tone="danger"
        loading={saving}
        onConfirm={executeAdjustment}
        onCancel={() => setAdjConfirm(false)}
      />

      {/* Dry-Run Office WhatsApp Expiry Summary Modal (Zero Live Dispatch) */}
      <ErpModal
        open={previewOpen}
        onClose={() => setPreviewOpen(false)}
        title="Office WhatsApp Expiry Alert Preview (Dry-Run Only)"
        subtitle="Automatic sending stays disabled until owner activation; preview includes zero wholesale costs or margins."
        size="lg"
      >
        {previewLoading ? (
          <ErpLoadingState message="Preparing expiry alert summary..." />
        ) : previewData?.error ? (
          <ErpErrorBanner message={previewData.error} />
        ) : previewData ? (
          <div className="space-y-3 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2 p-2.5 rounded bg-blue-50 border border-blue-200 text-blue-900">
              <span>
                Window: <strong>{previewData.windowDays} days</strong> · Expired: <strong>{previewData.expiredCount}</strong> · Near Expiry: <strong>{previewData.nearExpiryCount}</strong>
              </span>
              <span className="px-2 py-0.5 rounded bg-slate-800 text-white font-bold text-[10px]">
                Auto-Send: {previewData.autoSendEnabled ? 'ENABLED' : 'DISABLED (Dry-Run Only)'}
              </span>
            </div>
            <pre className="p-3 rounded-lg bg-slate-950 text-emerald-100 font-mono text-[11px] whitespace-pre-wrap max-h-72 overflow-y-auto border border-slate-800">
              {previewData.previewText}
            </pre>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => {
                  void navigator.clipboard?.writeText(previewData.previewText || '');
                  setCopiedPreview(true);
                }}
                className="erp-btn-primary text-xs"
              >
                {copiedPreview ? 'Copied Summary!' : 'Copy Summary Text'}
              </button>
              <button type="button" onClick={() => setPreviewOpen(false)} className="erp-btn-secondary text-xs">
                Close
              </button>
            </div>
          </div>
        ) : null}
      </ErpModal>
    </div>
  );
};
