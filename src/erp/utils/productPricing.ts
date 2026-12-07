/**
 * Shared integer-paise Product Pricing & Accounting Gross Profit helpers for Admin ERP UI.
 * All selling rates are derived from discount percentages on MRP (never markup on cost)
 * and are always GST-inclusive.
 */

const SCALE_TEN = 10n;

function parseScaled(value: number | string): { scaled: bigint; scalePow: number } | null {
  const rawStr = typeof value === 'number' ? (Number.isFinite(value) ? value.toString() : '') : String(value ?? '').trim();
  if (!rawStr || !/^[+-]?(\d+(\.\d*)?|\.\d+)$/.test(rawStr)) return null;
  const num = Number(rawStr);
  if (!Number.isFinite(num)) return null;
  const normalized =
    rawStr.includes('e') || rawStr.includes('E')
      ? num.toFixed(10).replace(/0+$/, '').replace(/\.$/, '')
      : rawStr;
  const neg = normalized.startsWith('-');
  const unsigned = normalized.replace(/^[+-]/, '');
  const [intPart = '0', fracPart = ''] = unsigned.split('.');
  const cleanFrac = fracPart.replace(/0+$/, '');
  const digits = `${intPart}${cleanFrac}` || '0';
  const mag = BigInt(digits);
  return { scaled: neg ? -mag : mag, scalePow: cleanFrac.length };
}

function divHalfAway(numerator: bigint, denominator: bigint): number {
  if (denominator <= 0n) return 0;
  const neg = numerator < 0n;
  const absNum = neg ? -numerator : numerator;
  const q = absNum / denominator;
  const r = absNum % denominator;
  const rounded = r * 2n >= denominator ? q + 1n : q;
  return Number(neg ? -rounded : rounded);
}

export function toOptionalPaiseUi(value: number | string | null | undefined): number | null {
  if (value === null || value === undefined || String(value).trim() === '') return null;
  const parsed = parseScaled(value);
  if (!parsed || parsed.scaled < 0n) return null;
  if (parsed.scalePow <= 2) {
    return Number(parsed.scaled * (SCALE_TEN ** BigInt(2 - parsed.scalePow)));
  }
  return divHalfAway(parsed.scaled, SCALE_TEN ** BigInt(parsed.scalePow - 2));
}

export function convertTaxBasisPaiseUi(
  amountPaise: number,
  gstPercent: number,
  fromBasis: 'inclusive' | 'exclusive',
  toBasis: 'inclusive' | 'exclusive'
): number {
  if (amountPaise <= 0 || fromBasis === toBasis || gstPercent <= 0) return amountPaise;
  const parsedGst = parseScaled(gstPercent);
  if (!parsedGst || parsedGst.scaled <= 0n) return amountPaise;
  const hundredScaled = 100n * (SCALE_TEN ** BigInt(parsedGst.scalePow));
  if (fromBasis === 'exclusive' && toBasis === 'inclusive') {
    return amountPaise + divHalfAway(BigInt(amountPaise) * parsedGst.scaled, hundredScaled);
  }
  return divHalfAway(BigInt(amountPaise) * hundredScaled, hundredScaled + parsedGst.scaled);
}

export function computeSellingRateFromMrpDiscPaiseUi(mrpPaise: number, discountPercent: number): number {
  if (mrpPaise <= 0) return 0;
  const parsed = parseScaled(discountPercent);
  if (!parsed || parsed.scaled < 0n) return mrpPaise;
  const clampedDisc = Number(discountPercent) > 100 ? 100 : discountPercent;
  const discParsed = parseScaled(clampedDisc)!;
  const divisor = 100n * (SCALE_TEN ** BigInt(discParsed.scalePow));
  const discPaise = Math.min(mrpPaise, Math.max(0, divHalfAway(BigInt(mrpPaise) * discParsed.scaled, divisor)));
  return mrpPaise - discPaise;
}

export interface ProductPricingPreviewInput {
  mrp: string | number;
  purchaseRate?: string | number;
  rateTaxBasis?: 'inclusive' | 'exclusive';
  gstRate: string | number;
  cashSellingDiscountPercent: string | number;
  creditSellingDiscountPercent: string | number;
  allocatedFreightPerPkgPaise?: number;
}

export interface ChannelProfitPreview {
  discountPercent: number;
  sellingRatePaise: number | null;
  outputGstPaise: number;
  netRevenuePaise: number | null;
  grossProfitPaise: number | null;
  grossMarginPercent: number | null;
  belowCost: boolean;
  exceedsMrp: boolean;
}

export interface ProductPricingPreviewResult {
  mrpPaise: number | null;
  gstPercent: number;
  invalidGst: boolean;
  invalidCashDiscount: boolean;
  invalidCreditDiscount: boolean;
  purchaseRatePaise: number | null;
  purchaseRateInclGstPaise: number | null;
  purchaseRateExclGstPaise: number | null;
  purchaseDiscountPercent: number | null;
  purchaseExceedsMrp: boolean;
  landedCostNetPaise: number | null;
  allocatedFreightPerPkgPaise: number;
  cash: ChannelProfitPreview;
  credit: ChannelProfitPreview;
  creditBelowCash: boolean;
  belowCostAny: boolean;
}

export function computeProductPricingPreview(input: ProductPricingPreviewInput): ProductPricingPreviewResult {
  const mrpPaise = toOptionalPaiseUi(input.mrp);
  const gstRaw = Number(input.gstRate === '' ? 0 : input.gstRate);
  const invalidGst = !Number.isFinite(gstRaw) || gstRaw < 0 || gstRaw > 28;
  const gstPercent = invalidGst ? 0 : gstRaw;

  const cashRaw = input.cashSellingDiscountPercent === '' ? 0 : Number(input.cashSellingDiscountPercent);
  const creditRaw = input.creditSellingDiscountPercent === '' ? 0 : Number(input.creditSellingDiscountPercent);
  const invalidCashDiscount = !Number.isFinite(cashRaw) || cashRaw < 0 || cashRaw > 100;
  const invalidCreditDiscount = !Number.isFinite(creditRaw) || creditRaw < 0 || creditRaw > 100;
  const cashDisc = invalidCashDiscount ? 0 : cashRaw;
  const creditDisc = invalidCreditDiscount ? 0 : creditRaw;

  const basis: 'inclusive' | 'exclusive' = input.rateTaxBasis === 'exclusive' ? 'exclusive' : 'inclusive';
  const purchaseRatePaise = toOptionalPaiseUi(input.purchaseRate);
  const purchaseRateInclGstPaise =
    purchaseRatePaise != null ? convertTaxBasisPaiseUi(purchaseRatePaise, gstPercent, basis, 'inclusive') : null;
  const purchaseRateExclGstPaise =
    purchaseRatePaise != null ? convertTaxBasisPaiseUi(purchaseRatePaise, gstPercent, basis, 'exclusive') : null;

  const purchaseDiscountPercent =
    mrpPaise != null && mrpPaise > 0 && purchaseRateInclGstPaise != null
      ? Math.round(((mrpPaise - purchaseRateInclGstPaise) / mrpPaise) * 10000) / 100
      : null;

  const purchaseExceedsMrp = Boolean(
    mrpPaise != null && mrpPaise > 0 && purchaseRateInclGstPaise != null && purchaseRateInclGstPaise > mrpPaise
  );

  const allocatedFreightPerPkgPaise = Math.max(0, Math.round(Number(input.allocatedFreightPerPkgPaise || 0)));
  const landedCostNetPaise =
    purchaseRateExclGstPaise != null
      ? purchaseRateExclGstPaise + allocatedFreightPerPkgPaise
      : null;

  const buildChannel = (discPct: number, invalid: boolean): ChannelProfitPreview => {
    if (mrpPaise == null || mrpPaise <= 0 || invalid) {
      return {
        discountPercent: discPct,
        sellingRatePaise: null,
        outputGstPaise: 0,
        netRevenuePaise: null,
        grossProfitPaise: null,
        grossMarginPercent: null,
        belowCost: false,
        exceedsMrp: false,
      };
    }
    const sellingRatePaise = computeSellingRateFromMrpDiscPaiseUi(mrpPaise, discPct);
    const netRevenuePaise = convertTaxBasisPaiseUi(sellingRatePaise, gstPercent, 'inclusive', 'exclusive');
    const outputGstPaise = Math.max(0, sellingRatePaise - netRevenuePaise);
    const exceedsMrp = sellingRatePaise > mrpPaise;
    let grossProfitPaise: number | null = null;
    let grossMarginPercent: number | null = null;
    let belowCost = false;
    if (landedCostNetPaise != null && landedCostNetPaise > 0) {
      grossProfitPaise = netRevenuePaise - landedCostNetPaise;
      grossMarginPercent =
        netRevenuePaise > 0 ? Math.round((grossProfitPaise / netRevenuePaise) * 10000) / 100 : 0;
      belowCost = grossProfitPaise < 0;
    }
    return {
      discountPercent: discPct,
      sellingRatePaise,
      outputGstPaise,
      netRevenuePaise,
      grossProfitPaise,
      grossMarginPercent,
      belowCost,
      exceedsMrp,
    };
  };

  const cash = buildChannel(cashDisc, invalidCashDiscount);
  const credit = buildChannel(creditDisc, invalidCreditDiscount);
  const creditBelowCash = Boolean(
    cash.sellingRatePaise != null && credit.sellingRatePaise != null && credit.sellingRatePaise < cash.sellingRatePaise
  );

  return {
    mrpPaise,
    gstPercent,
    invalidGst,
    invalidCashDiscount,
    invalidCreditDiscount,
    purchaseRatePaise,
    purchaseRateInclGstPaise,
    purchaseRateExclGstPaise,
    purchaseDiscountPercent,
    purchaseExceedsMrp,
    landedCostNetPaise,
    allocatedFreightPerPkgPaise,
    cash,
    credit,
    creditBelowCash,
    belowCostAny: cash.belowCost || credit.belowCost,
  };
}
