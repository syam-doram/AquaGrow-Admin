/**
 * Deterministic integer-paise billing, discount & GST preview helpers for Admin Billing UI.
 * Matches backend `billingPricingEngine.ts` rounding (half-away-from-zero BigInt).
 */

export type AdditionalDiscountMode = 'none' | 'percent' | 'amount';

export interface AdminBillingLineInput {
  productId: string;
  product: any;
  unit?: string;
  quantity: number;
  baseQuantity: number;
  discountMode?: AdditionalDiscountMode;
  discountPercent?: number;
  discountAmount?: number;
}

export interface AdminOverallDiscountInput {
  mode: AdditionalDiscountMode;
  value: number;
}

function divideBigIntHalfAway(numerator: bigint, denominator: bigint): number {
  if (denominator <= 0n) return 0;
  const negative = numerator < 0n;
  const absNum = negative ? -numerator : numerator;
  const q = absNum / denominator;
  const r = absNum % denominator;
  const rounded = r * 2n >= denominator ? q + 1n : q;
  return Number(negative ? -rounded : rounded);
}

export function toPaiseSafe(val: string | number | null | undefined): number {
  const n = Number(val);
  if (!Number.isFinite(n)) return 0;
  return Math.round(n * 100);
}

export function convertTaxBasisPaise(
  amountPaise: number,
  gstPercent: number,
  fromBasis: 'inclusive' | 'exclusive',
  toBasis: 'inclusive' | 'exclusive'
): number {
  const safeAmt = Math.round(amountPaise || 0);
  if (!Number.isFinite(safeAmt) || safeAmt === 0 || gstPercent <= 0 || fromBasis === toBasis) {
    return safeAmt;
  }
  const scaled = BigInt(Math.round(gstPercent * 100));
  if (fromBasis === 'inclusive' && toBasis === 'exclusive') {
    return divideBigIntHalfAway(BigInt(safeAmt) * 10000n, 10000n + scaled);
  }
  return divideBigIntHalfAway(BigInt(safeAmt) * (10000n + scaled), 10000n);
}

function computeLinePricingPaise(params: {
  ratePaise: number;
  quantity: number;
  discountPercent: number;
  gstPercent: number;
  gstInclusive: boolean;
}) {
  const qtyScaled = BigInt(Math.max(0, Math.round(params.quantity * 1_000_000)));
  const grossPaise = divideBigIntHalfAway(BigInt(params.ratePaise) * qtyScaled, 1_000_000n);
  const discScaled = BigInt(Math.round(Math.max(0, Math.min(100, params.discountPercent)) * 100));
  const discountPaise = divideBigIntHalfAway(BigInt(grossPaise) * discScaled, 10000n);
  const netEnteredPaise = Math.max(0, grossPaise - discountPaise);

  if (params.gstPercent <= 0) {
    return {
      grossPaise,
      discountPaise,
      taxablePaise: netEnteredPaise,
      gstPaise: 0,
      totalPaise: netEnteredPaise,
    };
  }
  if (params.gstInclusive) {
    const taxablePaise = convertTaxBasisPaise(netEnteredPaise, params.gstPercent, 'inclusive', 'exclusive');
    return {
      grossPaise,
      discountPaise,
      taxablePaise,
      gstPaise: netEnteredPaise - taxablePaise,
      totalPaise: netEnteredPaise,
    };
  }
  const gstScaled = BigInt(Math.round(params.gstPercent * 100));
  const gstPaise = divideBigIntHalfAway(BigInt(netEnteredPaise) * gstScaled, 10000n);
  return {
    grossPaise,
    discountPaise,
    taxablePaise: netEnteredPaise,
    gstPaise,
    totalPaise: netEnteredPaise + gstPaise,
  };
}

function allocateProRataPaise(totalToAllocate: number, weights: number[]): number[] {
  if (weights.length === 0) return [];
  const totalWeight = weights.reduce((s, w) => s + Math.max(0, w), 0);
  if (totalWeight <= 0 || totalToAllocate <= 0) return weights.map(() => 0);

  const allocs = weights.map((w) =>
    Math.floor((totalToAllocate * Math.max(0, w)) / totalWeight)
  );
  let remainder = totalToAllocate - allocs.reduce((s, a) => s + a, 0);
  let idx = 0;
  while (remainder > 0 && weights.length > 0) {
    if (weights[idx % weights.length] > 0) {
      allocs[idx % weights.length] += 1;
      remainder -= 1;
    }
    idx += 1;
    if (idx > weights.length * 3 && remainder > 0) break;
  }
  return allocs;
}

export function computeAdminCartPreview(params: {
  billingMode: 'cash' | 'credit';
  items: AdminBillingLineInput[];
  overallDiscount?: AdminOverallDiscountInput;
}) {
  const { billingMode, items, overallDiscount } = params;
  const stage = items.map((item) => {
    const p = item.product || {};
    const gstPercent = Number(p.gstRate ?? 0);
    const isBase = p.pricingBasis === 'per_base_unit';
    const baseUnitsPerPkg = Number(p.baseUnitsPerPackage ?? (p.packSize && Number(p.packSize) > 0 ? Number(p.packSize) : 1)) || 1;
    const ratePaise = isBase
      ? billingMode === 'credit'
        ? Number(p.creditSellingRatePerBaseUnitPaise ?? p.sellingRatePerBaseUnitPaise ?? p.approvedSellingRatePaise ?? 0)
        : Number(p.cashSellingRatePerBaseUnitPaise ?? p.sellingRatePerBaseUnitPaise ?? p.approvedSellingRatePaise ?? 0)
      : billingMode === 'credit'
        ? Number(p.creditSellingRatePerPackagePaise ?? p.sellingRatePerPackagePaise ?? p.approvedSellingRatePaise ?? 0)
        : Number(p.cashSellingRatePerPackagePaise ?? p.sellingRatePerPackagePaise ?? p.approvedSellingRatePaise ?? 0);
    const pricingQty = isBase
      ? item.baseQuantity
      : baseUnitsPerPkg > 0
        ? Math.round((item.baseQuantity / baseUnitsPerPkg) * 1_000_000) / 1_000_000
        : item.quantity;

    const usesDual =
      billingMode === 'credit'
        ? p.creditSellingRatePaise != null || p.creditSellingRate != null
        : p.cashSellingRatePaise != null || p.cashSellingRate != null;
    const gstInclusive = usesDual ? true : p.gstInclusive !== false;

    const orig = computeLinePricingPaise({
      ratePaise,
      quantity: pricingQty,
      discountPercent: 0,
      gstPercent,
      gstInclusive,
    });

    let postProd = orig;
    let prodDiscPaise = 0;
    const mode = item.discountMode || 'none';
    if (mode === 'percent' && (item.discountPercent || 0) > 0) {
      postProd = computeLinePricingPaise({
        ratePaise,
        quantity: pricingQty,
        discountPercent: Math.min(100, Math.max(0, Number(item.discountPercent || 0))),
        gstPercent,
        gstInclusive,
      });
      prodDiscPaise = Math.max(0, orig.totalPaise - postProd.totalPaise);
    } else if (mode === 'amount' && (item.discountAmount || 0) > 0) {
      const reqAmtPaise = Math.min(orig.totalPaise, Math.max(0, toPaiseSafe(item.discountAmount)));
      const targetIncl = Math.max(0, orig.totalPaise - reqAmtPaise);
      const taxablePaise = gstPercent > 0 ? convertTaxBasisPaise(targetIncl, gstPercent, 'inclusive', 'exclusive') : targetIncl;
      postProd = {
        grossPaise: orig.grossPaise,
        discountPaise: reqAmtPaise,
        taxablePaise,
        gstPaise: targetIncl - taxablePaise,
        totalPaise: targetIncl,
      };
      prodDiscPaise = reqAmtPaise;
    }

    return {
      productId: item.productId,
      product: p,
      quantity: item.quantity,
      unit: item.unit || p.packageType || p.baseStockUnit || 'unit',
      gstPercent,
      gstInclusive,
      ratePaise,
      orig,
      postProd,
      prodDiscPaise,
    };
  });

  const postProdSubtotalPaise = stage.reduce((s, l) => s + l.postProd.totalPaise, 0);
  let overallDiscPaise = 0;
  if (overallDiscount?.mode === 'percent' && overallDiscount.value > 0) {
    overallDiscPaise = divideBigIntHalfAway(
      BigInt(postProdSubtotalPaise) * BigInt(Math.round(Math.min(100, overallDiscount.value) * 100)),
      10000n
    );
  } else if (overallDiscount?.mode === 'amount' && overallDiscount.value > 0) {
    overallDiscPaise = Math.min(postProdSubtotalPaise, Math.max(0, toPaiseSafe(overallDiscount.value)));
  }

  const billAllocs = allocateProRataPaise(
    overallDiscPaise,
    stage.map((l) => l.postProd.totalPaise)
  );

  const lines = stage.map((l, idx) => {
    const billShare = billAllocs[idx] || 0;
    const finalTotal = Math.max(0, l.postProd.totalPaise - billShare);
    const taxablePaise =
      l.gstPercent > 0 ? convertTaxBasisPaise(finalTotal, l.gstPercent, 'inclusive', 'exclusive') : finalTotal;
    const gstPaise = finalTotal - taxablePaise;
    const totalDisc = l.prodDiscPaise + billShare;
    const effPct =
      l.orig.totalPaise > 0 ? Math.round((totalDisc / l.orig.totalPaise) * 10000) / 100 : 0;
    return {
      productId: l.productId,
      unit: l.unit,
      quantity: l.quantity,
      gstPercent: l.gstPercent,
      gstInclusive: l.gstInclusive,
      approvedRatePaise: l.ratePaise,
      originalTaxablePaise: l.orig.taxablePaise,
      originalGstPaise: l.orig.gstPaise,
      originalTotalPaise: l.orig.totalPaise,
      productDiscountPaise: l.prodDiscPaise,
      allocatedBillDiscountPaise: billShare,
      totalDiscountPaise: totalDisc,
      effectiveDiscountPercent: effPct,
      finalUnitPricePaise:
        l.quantity > 0 ? divideBigIntHalfAway(BigInt(finalTotal) * 1_000_000n, BigInt(Math.round(l.quantity * 1_000_000))) : l.ratePaise,
      taxableAmountPaise: taxablePaise,
      gstAmountPaise: gstPaise,
      totalPaise: finalTotal,
    };
  });

  const originalSubtotalPaise = lines.reduce((s, l) => s + l.originalTotalPaise, 0);
  const productDiscountTotalPaise = lines.reduce((s, l) => s + l.productDiscountPaise, 0);
  const discountTotalPaise = productDiscountTotalPaise + overallDiscPaise;
  const subtotalPaise = lines.reduce((s, l) => s + l.taxableAmountPaise, 0);
  const gstTotalPaise = lines.reduce((s, l) => s + l.gstAmountPaise, 0);
  const totalAmountPaise = lines.reduce((s, l) => s + l.totalPaise, 0);

  return {
    billingMode,
    lines,
    originalSubtotalPaise,
    productDiscountTotalPaise,
    overallDiscountPaise: overallDiscPaise,
    discountTotalPaise,
    additionalDiscountPercent:
      originalSubtotalPaise > 0 ? Math.round((discountTotalPaise / originalSubtotalPaise) * 10000) / 100 : 0,
    subtotalPaise,
    gstTotalPaise,
    totalAmountPaise,
  };
}

/** Customer-facing discount only; missing historical snapshots stay blank. */
export function formatMrpRateDiscountPercent(value: unknown): string {
  if (value == null) return '—';
  const n = Number(value);
  return Number.isFinite(n) && n >= 0 && n <= 100 ? `${n}%` : '—';
}

export interface ReceiptDisplayLine {
  item: any;
  mrpRateDiscountPercent?: number | null;
  productDiscPaise: number;
  billAllocPaise: number;
  displayTotalPaise: number;
  displayTaxablePaise: number;
  displayGstPaise: number;
}

export interface ReceiptDisplaySummary {
  lines: ReceiptDisplayLine[];
  hasAnyProductDiscount: boolean;
  itemsSubtotalPaise: number;
  billDiscountPaise: number;
  grandTotalPaise: number;
}

export function computeReceiptDisplaySummary(invoice: any, discountSummary?: any): ReceiptDisplaySummary {
  const items: any[] = Array.isArray(invoice?.items) ? invoice.items : [];
  const dSum = discountSummary || {};
  const totalDiscPaise = Math.max(0, Math.round(Number(invoice?.discountTotalPaise ?? dSum.discountTotalPaise ?? 0)));
  const explicitProdTotal = invoice?.productDiscountTotalPaise ?? dSum.productDiscountTotalPaise;
  const explicitOverall = invoice?.overallDiscountPaise ?? dSum.overallDiscountPaise;

  const productDiscTotal = explicitProdTotal != null ? Math.max(0, Math.round(Number(explicitProdTotal))) : 0;
  const overallDisc =
    explicitOverall != null
      ? Math.max(0, Math.round(Number(explicitOverall)))
      : productDiscTotal === 0 && totalDiscPaise > 0
        ? totalDiscPaise
        : 0;

  const lines: ReceiptDisplayLine[] = items.map((it) => {
    const rawLineDisc = Math.max(0, Math.round(Number(it?.discountAmountPaise ?? 0)));
    const rawLineTotal = Math.max(
      0,
      Math.round(Number(it?.totalPaise ?? Math.round(Number(it?.total ?? 0) * 100)))
    );

    let productDiscPaise = 0;
    let billAllocPaise = 0;

    if (it?.productDiscountPaise != null || it?.allocatedBillDiscountPaise != null) {
      productDiscPaise = Math.max(0, Math.round(Number(it?.productDiscountPaise ?? 0)));
      billAllocPaise = Math.max(0, Math.round(Number(it?.allocatedBillDiscountPaise ?? 0)));
      if (it?.productDiscountPaise == null && it?.allocatedBillDiscountPaise != null) {
        productDiscPaise = Math.max(0, rawLineDisc - billAllocPaise);
      } else if (it?.allocatedBillDiscountPaise == null && it?.productDiscountPaise != null) {
        billAllocPaise = Math.max(0, rawLineDisc - productDiscPaise);
      }
    } else if (productDiscTotal === 0 && overallDisc > 0) {
      productDiscPaise = 0;
      billAllocPaise = rawLineDisc;
    } else if (overallDisc === 0) {
      productDiscPaise = rawLineDisc;
      billAllocPaise = 0;
    } else {
      const gstPct = Math.max(0, Number(it?.gstPercent ?? 0));
      if (it?.discountMode === 'amount' && Number(it?.discountAmount || 0) > 0) {
        const enteredPaise = Math.round(Number(it.discountAmount) * 100);
        const isExclusive = it?.sellingTaxBasis === 'exclusive' || it?.gstInclusive === false;
        const inclReduction =
          isExclusive && gstPct > 0
            ? convertTaxBasisPaise(enteredPaise, gstPct, 'exclusive', 'inclusive')
            : enteredPaise;
        productDiscPaise = Math.min(rawLineDisc, inclReduction);
      } else if (
        it?.discountMode === 'percent' &&
        Number(it?.discountPercent || 0) > 0 &&
        it?.originalTotalPaise != null
      ) {
        const origPaise = Math.max(0, Math.round(Number(it.originalTotalPaise)));
        const discScaled = BigInt(Math.round(Number(it.discountPercent) * 100));
        productDiscPaise = Math.min(rawLineDisc, divideBigIntHalfAway(BigInt(origPaise) * discScaled, 10000n));
      } else {
        productDiscPaise = 0;
      }
      billAllocPaise = Math.max(0, rawLineDisc - productDiscPaise);
    }

    const displayTotalPaise =
      it?.originalTotalPaise != null && productDiscPaise === 0
        ? Math.max(0, Math.round(Number(it.originalTotalPaise)))
        : rawLineTotal + billAllocPaise;

    let displayTaxablePaise = displayTotalPaise;
    let displayGstPaise = 0;
    const gstPct = Math.max(0, Number(it?.gstPercent ?? 0));

    if (billAllocPaise === 0 && it?.taxableAmountPaise != null && it?.gstAmountPaise != null) {
      displayTaxablePaise = Math.max(0, Math.round(Number(it.taxableAmountPaise)));
      displayGstPaise = Math.max(0, Math.round(Number(it.gstAmountPaise)));
    } else if (productDiscPaise === 0 && it?.originalTaxablePaise != null && it?.originalGstPaise != null) {
      displayTaxablePaise = Math.max(0, Math.round(Number(it.originalTaxablePaise)));
      displayGstPaise = Math.max(0, Math.round(Number(it.originalGstPaise)));
    } else if (gstPct > 0 && displayTotalPaise > 0) {
      displayTaxablePaise = convertTaxBasisPaise(displayTotalPaise, gstPct, 'inclusive', 'exclusive');
      displayGstPaise = displayTotalPaise - displayTaxablePaise;
    }

    return {
      item: it,
      mrpRateDiscountPercent: it.mrpRateDiscountPercent ?? null,
      productDiscPaise,
      billAllocPaise,
      displayTotalPaise,
      displayTaxablePaise,
      displayGstPaise,
    };
  });

  const hasAnyProductDiscount = lines.some((l) => l.productDiscPaise > 0);
  const itemsSubtotalPaise = lines.reduce((sum, l) => sum + l.displayTotalPaise, 0);
  const grandTotalPaise =
    invoice?.totalAmountPaise != null
      ? Math.max(0, Math.round(Number(invoice.totalAmountPaise)))
      : Math.max(0, Math.round(Number(invoice?.totalAmount || 0) * 100));
  const billDiscountPaise = overallDisc > 0 ? overallDisc : Math.max(0, itemsSubtotalPaise - grandTotalPaise);

  return {
    lines,
    hasAnyProductDiscount,
    itemsSubtotalPaise,
    billDiscountPaise,
    grandTotalPaise,
  };
}
