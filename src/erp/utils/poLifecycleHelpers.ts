import { getIstDateKey } from './formatters';

export const PO_CANCELLATION_REASONS = [
  'Incorrect Product / Quantity',
  'Incorrect Purchase Rates',
  'Supplier Stock Unavailable',
  'Supplier Delivery Delay',
  'Duplicate Order',
  'Order No Longer Required',
  'Other',
] as const;

export type PoCancellationReason = (typeof PO_CANCELLATION_REASONS)[number];

export type CanonicalPoStatusKey =
  | 'DRAFT'
  | 'APPROVED'
  | 'ORDERED'
  | 'DISPATCHED'
  | 'PARTIALLY_RECEIVED'
  | 'RECEIVED'
  | 'CLOSED'
  | 'CANCELLED';

export interface PoDraftLineForm {
  companyId: string;
  category: string;
  productId: string;
  orderedPackages: string;
  freeQty: string;
  rate: string;
  gstPercent: string;
  discountPercent: string;
  taxBasis: 'exclusive' | 'inclusive';
  previousRate: number | null;
  previousTaxBasis: 'exclusive' | 'inclusive';
  previousGstPercent: number;
  masterPurchaseRate: number | null;
  masterRateTaxBasis: 'exclusive' | 'inclusive';
  masterGstPercent: number;
}

export interface PoDraftFormState {
  companyId: string;
  supplierId: string;
  companyDealId: string;
  purchaseType: string;
  paymentType: string;
  paymentTermsDays: string;
  orderDiscountPercent: string;
  orderDate: string;
  expectedDeliveryDate: string;
  notes: string;
  items: PoDraftLineForm[];
}

export function normalizePoStatusKey(status?: string | null): CanonicalPoStatusKey {
  const raw = String(status || 'DRAFT').trim().toUpperCase();
  if (raw === 'SENT') return 'ORDERED';
  if (
    raw === 'DRAFT' ||
    raw === 'APPROVED' ||
    raw === 'ORDERED' ||
    raw === 'DISPATCHED' ||
    raw === 'PARTIALLY_RECEIVED' ||
    raw === 'RECEIVED' ||
    raw === 'CLOSED' ||
    raw === 'CANCELLED'
  ) {
    return raw;
  }
  return 'DRAFT';
}

export function isPoCloneableStatus(status?: string | null): boolean {
  const k = normalizePoStatusKey(status);
  return (
    k === 'APPROVED' ||
    k === 'ORDERED' ||
    k === 'DISPATCHED' ||
    k === 'PARTIALLY_RECEIVED' ||
    k === 'RECEIVED' ||
    k === 'CLOSED'
  );
}

export function isPoCancellableStatus(status?: string | null): boolean {
  const k = normalizePoStatusKey(status);
  return k === 'DRAFT' || k === 'APPROVED' || k === 'ORDERED' || k === 'DISPATCHED';
}

export function validatePoCancelInput(
  cancellationReason: string,
  cancellationExplanation: string
): string | null {
  const r = String(cancellationReason || '').trim();
  if (!PO_CANCELLATION_REASONS.includes(r as PoCancellationReason)) {
    return 'Please select a mandatory cancellation reason.';
  }
  if (r === 'Other' && !String(cancellationExplanation || '').trim()) {
    return 'Additional explanation is mandatory when "Other" is selected.';
  }
  return null;
}

export function extractRefId(val: any): string {
  if (!val) return '';
  if (typeof val === 'object' && val._id) return String(val._id);
  return String(val);
}

export function resolveMasterPackageRateInfo(prod: any): {
  rate: number | null;
  taxBasis: 'inclusive' | 'exclusive';
  gstPercent: number;
} {
  if (!prod) return { rate: null, taxBasis: 'inclusive', gstPercent: 0 };
  const normalized = prod.purchaseRatePerPackagePaise;
  const rawPaise = prod.purchaseRatePaise != null
    ? Number(prod.purchaseRatePaise)
    : prod.purchaseRate != null ? Math.round(Number(prod.purchaseRate) * 100) : null;
  const factor = prod.pricingBasis === 'per_base_unit' ? Number(prod.baseUnitsPerPackage) : 1;
  const paise = normalized != null ? Number(normalized)
    : rawPaise != null && Number.isFinite(factor) && factor > 0 ? Math.round(rawPaise * factor) : null;
  return {
    rate: paise != null && Number.isSafeInteger(paise) && paise > 0 ? paise / 100 : null,
    taxBasis: prod.rateTaxBasis === 'exclusive' ? 'exclusive' : 'inclusive',
    gstPercent: Number(prod.gstRate ?? 0),
  };
}

export function hasExplicitPoRate(rate: string): boolean {
  return rate.trim() !== '' && Number.isFinite(Number(rate)) && Math.round(Number(rate) * 100) > 0;
}

/** Blank/zero rate uses the master purchase price and its matched GST settings. */
export function resolveDraftPoRate(line: PoDraftLineForm) {
  const manual = hasExplicitPoRate(line.rate);
  const rate = manual ? Number(line.rate) : line.masterPurchaseRate;
  return {
    rate,
    manual,
    taxBasis: manual ? line.taxBasis : line.masterRateTaxBasis,
    gstPercent: manual ? Number(line.gstPercent || 0) : line.masterGstPercent,
  };
}

export function estimateDraftPoLinePaise(line: PoDraftLineForm): number {
  const { rate, taxBasis, gstPercent } = resolveDraftPoRate(line);
  const gross = Math.round(Math.round((rate ?? 0) * 100) * Number(line.orderedPackages || 0));
  const net = gross - Math.round(gross * Number(line.discountPercent || 0) / 100);
  return taxBasis === 'inclusive' ? net : net + Math.round(net * gstPercent / 100);
}

export function buildDraftFormFromCopyPrefill(prefill: any, products: any[], isFinancial: boolean): PoDraftFormState {
  const prodById = new Map<string, any>();
  for (const p of products || []) prodById.set(String(p._id), p);

  const items: PoDraftLineForm[] = (prefill?.items || []).map((it: any) => {
    const pid = extractRefId(it.productId);
    const prod = prodById.get(pid);
    const masterInfo = resolveMasterPackageRateInfo(prod);
    const prevRate =
      isFinancial && it.previousRatePerPackage != null
        ? Number(it.previousRatePerPackage)
        : isFinancial && it.rate != null
          ? Number(it.rate)
          : null;
    const masterRate =
      isFinancial && it.currentMasterPurchaseRate != null && Number(it.currentMasterPurchaseRate) > 0
        ? Number(it.currentMasterPurchaseRate)
        : isFinancial
          ? masterInfo.rate
          : null;
    return {
      companyId: extractRefId(it.companyId) || (prod?.companyId ? String(prod.companyId) : ''),
      category: it.category || prod?.category || '',
      productId: pid,
      orderedPackages: String(it.orderedPackages ?? it.orderedQty ?? 1),
      freeQty: String(it.freeQty ?? 0),
      rate: isFinancial && prevRate != null && prevRate > 0 ? String(prevRate) : '',
      gstPercent: isFinancial ? String(it.gstPercent ?? prod?.gstRate ?? 0) : '0',
      discountPercent: isFinancial ? String(it.discountPercent ?? 0) : '0',
      taxBasis: (it.taxBasis || prod?.rateTaxBasis || 'exclusive') as 'inclusive' | 'exclusive',
      previousRate: prevRate != null && prevRate > 0 ? prevRate : null,
      previousTaxBasis: (it.previousTaxBasis || it.taxBasis || 'exclusive') as 'inclusive' | 'exclusive',
      previousGstPercent: Number(it.previousGstPercent ?? it.gstPercent ?? 0),
      masterPurchaseRate: masterRate,
      masterRateTaxBasis: (it.currentMasterRateTaxBasis || masterInfo.taxBasis || 'inclusive') as 'inclusive' | 'exclusive',
      masterGstPercent: Number(it.currentMasterGstPercent ?? masterInfo.gstPercent ?? 0),
    };
  });

  return {
    companyId: extractRefId(prefill?.companyId),
    supplierId: extractRefId(prefill?.supplierId),
    companyDealId: isFinancial ? extractRefId(prefill?.companyDealId) : '',
    purchaseType: prefill?.purchaseType || 'owned',
    paymentType: prefill?.paymentType || 'credit',
    paymentTermsDays: isFinancial ? String(prefill?.paymentTermsDays ?? 30) : '30',
    orderDiscountPercent: isFinancial ? String(prefill?.orderDiscountPercent ?? 0) : '0',
    orderDate: prefill?.orderDate ? String(prefill.orderDate).slice(0, 10) : getIstDateKey(),
    expectedDeliveryDate: '',
    notes: '',
    items,
  };
}

export function buildDraftFormFromPoDetail(po: any, products: any[], isFinancial: boolean): PoDraftFormState {
  const prodById = new Map<string, any>();
  for (const p of products || []) prodById.set(String(p._id), p);

  const items: PoDraftLineForm[] = (po?.items || []).map((it: any) => {
    const pid = extractRefId(it.productId);
    const prod = prodById.get(pid);
    const masterInfo = resolveMasterPackageRateInfo(prod);
    const existingRate =
      it.ratePerPackage != null
        ? Number(it.ratePerPackage)
        : it.rate != null
          ? Number(it.rate)
          : it.ratePerPackagePaise != null
            ? Number(it.ratePerPackagePaise) / 100
            : it.ratePaise != null
              ? Number(it.ratePaise) / 100
              : null;
    return {
      companyId: extractRefId(it.companyId) || (prod?.companyId ? String(prod.companyId) : ''),
      category: it.category || prod?.category || '',
      productId: pid,
      orderedPackages: String(it.orderedPackages ?? it.orderedQty ?? 1),
      freeQty: String(it.freeQty ?? 0),
      rate: isFinancial && existingRate != null && existingRate > 0 ? String(existingRate) : '',
      gstPercent: isFinancial ? String(it.gstPercent ?? prod?.gstRate ?? 0) : '0',
      discountPercent: isFinancial ? String(it.discountPercent ?? 0) : '0',
      taxBasis: (it.taxBasis || prod?.rateTaxBasis || 'exclusive') as 'inclusive' | 'exclusive',
      previousRate: existingRate != null && existingRate > 0 ? existingRate : null,
      previousTaxBasis: (it.taxBasis || 'exclusive') as 'inclusive' | 'exclusive',
      previousGstPercent: Number(it.gstPercent ?? 0),
      masterPurchaseRate: isFinancial ? masterInfo.rate : null,
      masterRateTaxBasis: masterInfo.taxBasis,
      masterGstPercent: masterInfo.gstPercent,
    };
  });

  return {
    companyId: extractRefId(po?.companyId),
    supplierId: extractRefId(po?.supplierId),
    companyDealId: isFinancial ? extractRefId(po?.companyDealId) : '',
    purchaseType: po?.purchaseType || 'owned',
    paymentType: po?.paymentType || 'credit',
    paymentTermsDays: isFinancial ? String(po?.paymentTermsDays ?? 30) : '30',
    orderDiscountPercent: isFinancial ? String(po?.orderDiscountPercent ?? 0) : '0',
    orderDate: po?.orderDate ? getIstDateKey(new Date(po.orderDate)) : getIstDateKey(),
    expectedDeliveryDate: po?.expectedDeliveryDate ? getIstDateKey(new Date(po.expectedDeliveryDate)) : '',
    notes: po?.notes || '',
    items,
  };
}

export interface ResolvedPoVehicleDetails {
  ownership: string | null;
  vehicleType: string | null;
  vehicleNumber: string | null;
  driverName: string | null;
  driverPhone: string | null;
}

export interface ResolvedPoPrintSummary {
  po: any;
  isCancelled: boolean;
  orderDate: string | Date | null;
  expectedDeliveryDate: string | Date | null;
  receivedDate: string | Date | null;
  supplierInvoiceNumber: string | null;
  supplierInvoiceDate: string | Date | null;
  goodsReceipts: any[];
  shipments: any[];
  expenses: any[];
  logistics: {
    shipmentNumber: string | null;
    logisticsStatus: string;
    supplierLoadingLocation: string | null;
    shopUnloadingLocation: string | null;
    loadingAt: string | Date | null;
    dispatchedAt: string | Date | null;
    arrivedAt: string | Date | null;
    unloadedAt: string | Date | null;
    grnCompletedAt: string | Date | null;
    notes: string | null;
    vehicleDetails: ResolvedPoVehicleDetails | null;
  };
  totals: {
    subtotalPaise: number;
    itemDiscountTotalPaise: number;
    orderDiscountPercent: number;
    orderDiscountPaise: number;
    gstTotalPaise: number;
    totalExpectedAmountPaise: number;
    totalReceivedAmountPaise: number;
    totalExpensesPaise: number;
    allocatedExpenseTotalPaise: number;
    totalLandedCostPaise: number;
    paidAmountPaise: number;
    creditNoteAdjustedPaise: number;
    balancePaise: number;
    paymentStatus: string;
  } | null;
}

function toPaiseSafe(rupees: any): number {
  const n = Number(rupees);
  if (!Number.isFinite(n)) return 0;
  return Math.round(n * 100);
}

export function resolvePoPrintSummary(
  printPayload: any,
  isFinancial: boolean,
  fallbackPoDetail?: any,
  fallbackLogistics?: any
): ResolvedPoPrintSummary {
  const po = printPayload?.purchaseOrder || fallbackPoDetail || {};
  const isCancelled = normalizePoStatusKey(po?.status) === 'CANCELLED';

  const goodsReceipts: any[] =
    Array.isArray(printPayload?.goodsReceipts) && printPayload.goodsReceipts.length > 0
      ? printPayload.goodsReceipts
      : Array.isArray(fallbackPoDetail?.goodsReceipts)
        ? fallbackPoDetail.goodsReceipts
        : [];

  const shipments: any[] =
    Array.isArray(printPayload?.shipments) && printPayload.shipments.length > 0
      ? printPayload.shipments
      : Array.isArray(fallbackLogistics?.shipments)
        ? fallbackLogistics.shipments
        : [];

  const expenses: any[] =
    !isFinancial
      ? []
      : Array.isArray(printPayload?.expenses) && printPayload.expenses.length > 0
        ? printPayload.expenses
        : Array.isArray(fallbackPoDetail?.expenses)
          ? fallbackPoDetail.expenses
          : [];

  const orderDate = po?.orderDate || fallbackPoDetail?.orderDate || po?.createdAt || null;
  const expectedDeliveryDate =
    po?.expectedDeliveryDate || fallbackPoDetail?.expectedDeliveryDate || null;
  const receivedDate =
    po?.receivedDate ||
    fallbackPoDetail?.receivedDate ||
    po?.grnCompletedAt ||
    fallbackPoDetail?.grnCompletedAt ||
    goodsReceipts[0]?.receiptDate ||
    goodsReceipts[0]?.createdAt ||
    null;

  const supplierInvoiceNumber =
    po?.supplierInvoiceNumber ||
    fallbackPoDetail?.supplierInvoiceNumber ||
    goodsReceipts[0]?.supplierInvoiceNumber ||
    null;
  const supplierInvoiceDate =
    po?.supplierInvoiceDate ||
    fallbackPoDetail?.supplierInvoiceDate ||
    goodsReceipts[0]?.supplierInvoiceDate ||
    null;

  const latestShipment = shipments[0] || null;
  const apiLog = printPayload?.logistics || {};
  const expVehicle = (
    Array.isArray(printPayload?.expenses)
      ? printPayload.expenses
      : Array.isArray(fallbackPoDetail?.expenses)
        ? fallbackPoDetail.expenses
        : []
  ).find(
    (e: any) =>
      e?.vehicleDetails &&
      (e.vehicleDetails.vehicleNumber ||
        e.vehicleDetails.driverName ||
        e.vehicleDetails.driverPhone ||
        e.vehicleDetails.ownership ||
        e.vehicleDetails.vehicleType ||
        e.vehicleDetails.from ||
        e.vehicleDetails.to)
  )?.vehicleDetails;

  const vSource =
    apiLog.vehicleDetails ||
    (latestShipment &&
    (latestShipment.vehicleNumber || latestShipment.driverName || latestShipment.ownership || latestShipment.vehicleType)
      ? latestShipment
      : null) ||
    fallbackLogistics?.vehicleDetails ||
    po?.vehicleDetails ||
    fallbackPoDetail?.vehicleDetails ||
    expVehicle ||
    null;

  const vehicleDetails: ResolvedPoVehicleDetails | null = vSource
    ? {
        ownership: vSource.ownership || null,
        vehicleType: vSource.vehicleType || null,
        vehicleNumber: vSource.vehicleNumber || null,
        driverName: vSource.driverName || null,
        driverPhone: vSource.driverPhone || null,
      }
    : null;
  const hasVehicle = vehicleDetails && Object.values(vehicleDetails).some(Boolean);

  const logistics = {
    shipmentNumber: apiLog.shipmentNumber || latestShipment?.shipmentNumber || null,
    logisticsStatus:
      apiLog.logisticsStatus ||
      latestShipment?.logisticsStatus ||
      fallbackLogistics?.logisticsStatus ||
      po?.logisticsStatus ||
      'awaiting_loading',
    supplierLoadingLocation:
      apiLog.supplierLoadingLocation ||
      latestShipment?.supplierLoadingLocation ||
      fallbackLogistics?.supplierLoadingLocation ||
      po?.supplierLoadingLocation ||
      expVehicle?.from ||
      null,
    shopUnloadingLocation:
      apiLog.shopUnloadingLocation ||
      latestShipment?.shopUnloadingLocation ||
      fallbackLogistics?.shopUnloadingLocation ||
      po?.shopUnloadingLocation ||
      expVehicle?.to ||
      null,
    loadingAt: apiLog.loadingAt || latestShipment?.loadingAt || po?.loadedAt || null,
    dispatchedAt: apiLog.dispatchedAt || latestShipment?.dispatchedAt || po?.dispatchedAt || null,
    arrivedAt: apiLog.arrivedAt || latestShipment?.arrivedAt || fallbackLogistics?.arrivedAt || po?.arrivedAt || null,
    unloadedAt: apiLog.unloadedAt || latestShipment?.unloadedAt || fallbackLogistics?.unloadedAt || po?.unloadedAt || null,
    grnCompletedAt:
      apiLog.grnCompletedAt ||
      latestShipment?.grnCompletedAt ||
      fallbackLogistics?.grnCompletedAt ||
      po?.grnCompletedAt ||
      null,
    notes: apiLog.notes || latestShipment?.notes || null,
    vehicleDetails: hasVehicle ? vehicleDetails : null,
  };

  if (!isFinancial) {
    return {
      po,
      isCancelled,
      orderDate,
      expectedDeliveryDate,
      receivedDate,
      supplierInvoiceNumber,
      supplierInvoiceDate,
      goodsReceipts,
      shipments,
      expenses: [],
      logistics,
      totals: null,
    };
  }

  const t = printPayload?.totals;
  const items = Array.isArray(po?.items) ? po.items : [];
  const itemsTotalFallbackPaise = items.reduce(
    (s: number, it: any) => s + Number(it.totalAmountPaise ?? toPaiseSafe(it.totalAmount || 0)),
    0
  );
  const itemsGstFallbackPaise = items.reduce((s: number, it: any) => s + Number(it.gstAmountPaise ?? 0), 0);
  const itemsSubtotalFallbackPaise = items.reduce((s: number, it: any) => {
    const tax = Number(it.taxableAmountPaise ?? 0);
    if (tax > 0) return s + tax;
    const tot = Number(it.totalAmountPaise ?? toPaiseSafe(it.totalAmount || 0));
    const gst = Number(it.gstAmountPaise ?? 0);
    return s + Math.max(0, tot - gst);
  }, 0);

  const subtotalPaise =
    t?.subtotalPaise != null
      ? Number(t.subtotalPaise)
      : Number(po?.subtotalPaise ?? 0) > 0
        ? Number(po.subtotalPaise)
        : itemsSubtotalFallbackPaise;
  const itemDiscountTotalPaise = Number(t?.itemDiscountTotalPaise ?? po?.itemDiscountTotalPaise ?? 0);
  const orderDiscountPercent = Number(t?.orderDiscountPercent ?? po?.orderDiscountPercent ?? 0);
  const orderDiscountPaise = Number(t?.orderDiscountPaise ?? po?.orderDiscountPaise ?? 0);
  const gstTotalPaise =
    t?.gstTotalPaise != null
      ? Number(t.gstTotalPaise)
      : po?.gstTotalPaise != null
        ? Number(po.gstTotalPaise)
        : itemsGstFallbackPaise;
  const totalExpectedAmountPaise = Number(
    t?.totalExpectedAmountPaise ??
      po?.totalExpectedAmountPaise ??
      (po?.totalExpectedAmount != null ? toPaiseSafe(po.totalExpectedAmount) : itemsTotalFallbackPaise)
  );
  const grTotalFallbackPaise = goodsReceipts.reduce(
    (s: number, g: any) => s + Number(g.totalExpectedCostPaise ?? 0),
    0
  );
  const totalReceivedAmountPaise = Number(
    t?.totalReceivedAmountPaise ??
      po?.totalReceivedAmountPaise ??
      (po?.totalReceivedAmount != null ? toPaiseSafe(po.totalReceivedAmount) : grTotalFallbackPaise)
  );
  const expensesSumPaise = expenses.reduce(
    (s: number, e: any) => s + Number(e.amountPaise ?? toPaiseSafe(e.amount || 0)),
    0
  );
  const allocatedFallbackPaise = Number(po?.allocatedExpenseTotalPaise ?? 0);
  const totalExpensesPaise = Number(
    t?.totalExpensesPaise ?? (expensesSumPaise > 0 ? expensesSumPaise : allocatedFallbackPaise)
  );
  const allocatedExpenseTotalPaise = Number(t?.allocatedExpenseTotalPaise ?? allocatedFallbackPaise);
  const totalLandedCostPaise = Number(
    t?.totalLandedCostPaise ??
      po?.totalLandedCostPaise ??
      ((totalReceivedAmountPaise > 0 ? totalReceivedAmountPaise : totalExpectedAmountPaise) + totalExpensesPaise)
  );
  const paidAmountPaise = Number(t?.paidAmountPaise ?? po?.paidAmountPaise ?? toPaiseSafe(po?.paidAmount || 0));
  const creditNoteAdjustedPaise = Number(t?.creditNoteAdjustedPaise ?? po?.creditNoteAdjustedPaise ?? 0);
  const balancePaise = isCancelled
    ? 0
    : Number(
        t?.balancePaise ??
          po?.balancePaise ??
          Math.max(
            0,
            (totalReceivedAmountPaise > 0 ? totalReceivedAmountPaise : totalExpectedAmountPaise) -
              paidAmountPaise -
              creditNoteAdjustedPaise
          )
      );

  return {
    po,
    isCancelled,
    orderDate,
    expectedDeliveryDate,
    receivedDate,
    supplierInvoiceNumber,
    supplierInvoiceDate,
    goodsReceipts,
    shipments,
    expenses,
    logistics,
    totals: {
      subtotalPaise,
      itemDiscountTotalPaise,
      orderDiscountPercent,
      orderDiscountPaise,
      gstTotalPaise,
      totalExpectedAmountPaise,
      totalReceivedAmountPaise,
      totalExpensesPaise,
      allocatedExpenseTotalPaise,
      totalLandedCostPaise,
      paidAmountPaise,
      creditNoteAdjustedPaise,
      balancePaise,
      paymentStatus: t?.paymentStatus || po?.paymentStatus || 'unpaid',
    },
  };
}
