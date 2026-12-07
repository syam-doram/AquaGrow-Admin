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
  const rawPaise =
    prod.purchaseRatePerPackagePaise != null
      ? Number(prod.purchaseRatePerPackagePaise)
      : prod.purchaseRatePaise != null
        ? Number(prod.purchaseRatePaise)
        : null;
  const rawRupees =
    rawPaise != null
      ? rawPaise / 100
      : prod.purchaseRate != null && Number.isFinite(Number(prod.purchaseRate))
        ? Number(prod.purchaseRate)
        : null;
  return {
    rate: rawRupees != null && rawRupees >= 0 ? Math.round(rawRupees * 100) / 100 : null,
    taxBasis: prod.rateTaxBasis === 'exclusive' ? 'exclusive' : 'inclusive',
    gstPercent: Number(prod.gstRate ?? 0),
  };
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
      isFinancial && it.currentMasterPurchaseRate != null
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
      rate: isFinancial && prevRate != null ? String(prevRate) : '',
      gstPercent: isFinancial ? String(it.gstPercent ?? prod?.gstRate ?? 0) : '0',
      discountPercent: isFinancial ? String(it.discountPercent ?? 0) : '0',
      taxBasis: (it.taxBasis || prod?.rateTaxBasis || 'exclusive') as 'inclusive' | 'exclusive',
      previousRate: prevRate,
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
      rate: isFinancial && existingRate != null ? String(existingRate) : '',
      gstPercent: isFinancial ? String(it.gstPercent ?? prod?.gstRate ?? 0) : '0',
      discountPercent: isFinancial ? String(it.discountPercent ?? 0) : '0',
      taxBasis: (it.taxBasis || prod?.rateTaxBasis || 'exclusive') as 'inclusive' | 'exclusive',
      previousRate: existingRate,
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
