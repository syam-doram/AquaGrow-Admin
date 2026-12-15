/**
 * Formatting helpers for Kakatiya Aqua Needs ERP:
 * - Integer paise -> Rupees conversion without IEEE-754 drift
 * - Indian rupee (₹) and en-IN number grouping
 * - Strict DD-MM-YYYY date formatting anchored to Asia/Kolkata (IST)
 * - HTTP error formatting (401, 403, 409, 422)
 */

const IST_TIMEZONE = 'Asia/Kolkata';

export function paiseToRupees(paise?: number | null): number {
  if (paise == null || !Number.isFinite(Number(paise))) return 0;
  return Number(paise) / 100;
}

export function rupeesToPaise(rupees?: number | string | null): number {
  if (rupees == null || rupees === '') return 0;
  const n = typeof rupees === 'string' ? Number(rupees.trim()) : Number(rupees);
  if (!Number.isFinite(n)) return 0;
  return Math.round(n * 100);
}

/**
 * Formats an integer-paise field when preferred, falling back cleanly to rupee field.
 */
export function resolveAmountRupees(paiseValue?: number | null, rupeeFallback?: number | null): number {
  if (paiseValue != null && Number.isFinite(Number(paiseValue))) {
    return paiseToRupees(Number(paiseValue));
  }
  if (rupeeFallback != null && Number.isFinite(Number(rupeeFallback))) {
    return Number(rupeeFallback);
  }
  return 0;
}

export function formatINR(
  value?: number | null,
  options: { isPaise?: boolean; decimals?: number; emptyLabel?: string } = {}
): string {
  const { isPaise = false, decimals = 2, emptyLabel = '—' } = options;
  if (value == null || !Number.isFinite(Number(value))) return emptyLabel;
  const rupees = isPaise ? paiseToRupees(Number(value)) : Number(value);
  return `₹${rupees.toLocaleString('en-IN', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  })}`;
}

export function formatINRFromPair(
  paiseValue?: number | null,
  rupeeFallback?: number | null,
  decimals = 2
): string {
  if (paiseValue == null && rupeeFallback == null) return '—';
  return formatINR(resolveAmountRupees(paiseValue, rupeeFallback), { decimals });
}

export function formatIndianNumber(value?: number | null, maxDecimals = 2): string {
  if (value == null || !Number.isFinite(Number(value))) return '—';
  return Number(value).toLocaleString('en-IN', { maximumFractionDigits: maxDecimals });
}

/**
 * Formats dates strictly as DD-MM-YYYY in Asia/Kolkata business timezone.
 */
export function formatDateDMY(input?: string | Date | null, emptyLabel = '—'): string {
  if (!input) return emptyLabel;
  const date = input instanceof Date ? input : new Date(input);
  if (Number.isNaN(date.getTime())) return emptyLabel;

  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: IST_TIMEZONE,
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  }).formatToParts(date);

  const day = parts.find((p) => p.type === 'day')?.value ?? '';
  const month = parts.find((p) => p.type === 'month')?.value ?? '';
  const year = parts.find((p) => p.type === 'year')?.value ?? '';
  if (!day || !month || !year) return emptyLabel;
  return `${day}-${month}-${year}`;
}

/**
 * Formats timestamp as DD-MM-YYYY HH:mm IST.
 */
export function formatDateTimeIST(input?: string | Date | null, emptyLabel = '—'): string {
  if (!input) return emptyLabel;
  const date = input instanceof Date ? input : new Date(input);
  if (Number.isNaN(date.getTime())) return emptyLabel;

  const dmy = formatDateDMY(date, '');
  const timeStr = new Intl.DateTimeFormat('en-IN', {
    timeZone: IST_TIMEZONE,
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  }).format(date);

  return `${dmy} ${timeStr} IST`;
}

/**
 * Returns YYYY-MM-DD in Asia/Kolkata timezone for API query inputs.
 */
export function getIstDateKey(date: Date = new Date()): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: IST_TIMEZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(date);

  const y = parts.find((p) => p.type === 'year')?.value ?? '';
  const m = parts.find((p) => p.type === 'month')?.value ?? '';
  const d = parts.find((p) => p.type === 'day')?.value ?? '';
  return `${y}-${m}-${d}`;
}

/**
 * Maps backend HTTP errors (401, 403, 409, 422) into clear operational messages.
 */
export function formatErpError(err: unknown): string {
  const anyErr = err as { status?: number; code?: string; message?: string } | null;
  const status = anyErr?.status;
  const msg = anyErr?.message || 'Unexpected error occurred.';

  if (status === 401) {
    return `Session expired or unauthorized (401): Please sign in again. (${msg})`;
  }
  if (status === 403) {
    return `Access restricted (403): Your current role lacks permission or financial authorization for this action. (${msg})`;
  }
  if (status === 409) {
    return `Conflict / Duplicate Protection (409): ${msg}`;
  }
  if (status === 422) {
    return `Business Policy Validation (422): ${msg}`;
  }
  return msg;
}

export function generateIdempotencyKey(prefix = 'erp'): string {
  const rand = Math.random().toString(36).slice(2, 10);
  return `${prefix}-${Date.now()}-${rand}`;
}

export interface HarvestSettlementPreviewInput {
  weightKg: number | string;
  ratePerKg: number | string;
  shopAuthorized: boolean;
  harvestArrangementType?: 'KAKATIYA_ARRANGED' | 'FARMER_ARRANGED';
  commissionApplicable?: boolean;
  commissionPercent: number | string;
  paymentArrangement?: 'FULL_VIA_KAKATIYA' | 'CREDIT_RECOVERY_ONLY' | 'DIRECT_TO_FARMER';
  expenses: Array<{ amount: number | string }>;
  currentCreditRupees: number;
  creditDeducted: number | string;
}

export function computeHarvestSettlementPreview(input: HarvestSettlementPreviewInput) {
  const w = Math.max(0, Number(input.weightKg) || 0);
  const r = Math.max(0, Number(input.ratePerKg) || 0);
  const ratePaise = Math.round(r * 100);
  const grossPaise = Math.round(w * ratePaise);
  const gross = grossPaise / 100;

  const requestedPct = Math.max(0, Math.min(100, Number(input.commissionPercent) || 0));
  const commApplicable =
    input.commissionApplicable !== undefined ? Boolean(input.commissionApplicable) : requestedPct > 0;
  const commPct = commApplicable ? Math.round(requestedPct * 100) / 100 : 0;
  // Buyer pays commission additionally on top of gross harvest value; never deducted from farmer proceeds.
  const commPaise = commApplicable && commPct > 0 ? Math.round((grossPaise * commPct) / 100) : 0;
  const commAmt = commPaise / 100;

  const hasPaymentMode = Boolean(input.paymentArrangement);
  const allowExpenses = hasPaymentMode || input.shopAuthorized;
  const expPaise = allowExpenses
    ? input.expenses.reduce((s, e) => s + Math.max(0, Math.round((Number(e.amount) || 0) * 100)), 0)
    : 0;
  const expTotal = expPaise / 100;

  const netAfterChargesPaise = Math.max(0, grossPaise - expPaise);
  const netAfterCharges = netAfterChargesPaise / 100;
  const creditOutstandingPaise = Math.max(0, Math.round((Number(input.currentCreditRupees) || 0) * 100));

  const mode =
    input.paymentArrangement ||
    (input.harvestArrangementType === 'FARMER_ARRANGED'
      ? creditOutstandingPaise > 0
        ? 'CREDIT_RECOVERY_ONLY'
        : 'DIRECT_TO_FARMER'
      : 'FULL_VIA_KAKATIYA');

  const isDirectToFarmer = mode === 'DIRECT_TO_FARMER';
  const maxDeductiblePaise =
    isDirectToFarmer || (!hasPaymentMode && !input.shopAuthorized)
      ? 0
      : Math.min(netAfterChargesPaise, creditOutstandingPaise);
  const maxDeductible = maxDeductiblePaise / 100;

  const rawRecoveryPaise = Math.max(0, Math.round((Number(input.creditDeducted) || 0) * 100));
  const reqRecoveryPaise = !hasPaymentMode && !input.shopAuthorized ? 0 : isDirectToFarmer ? 0 : rawRecoveryPaise;
  const reqDeduction = reqRecoveryPaise / 100;

  const totalBuyerObligationPaise = grossPaise + commPaise;
  let expectedToKakatiyaPaise = 0;
  let expectedToFarmerPaise = 0;
  let expectedKakatiyaPayoutPaise = 0;

  if (mode === 'FULL_VIA_KAKATIYA') {
    expectedToKakatiyaPaise = grossPaise + commPaise;
    expectedToFarmerPaise = 0;
    expectedKakatiyaPayoutPaise = Math.max(0, netAfterChargesPaise - reqRecoveryPaise);
  } else if (mode === 'CREDIT_RECOVERY_ONLY') {
    expectedToKakatiyaPaise = reqRecoveryPaise + commPaise + expPaise;
    expectedToFarmerPaise = Math.max(0, netAfterChargesPaise - reqRecoveryPaise);
    expectedKakatiyaPayoutPaise = 0;
  } else {
    expectedToKakatiyaPaise = commPaise + expPaise;
    expectedToFarmerPaise = netAfterChargesPaise;
    expectedKakatiyaPayoutPaise = 0;
  }

  const netPayablePaise = Math.max(0, netAfterChargesPaise - reqRecoveryPaise);
  const remainingDebtPaise = Math.max(0, creditOutstandingPaise - reqRecoveryPaise);

  return {
    gross,
    grossValue: gross,
    commAmt,
    buyerCommission: commAmt,
    totalBuyerObligation: totalBuyerObligationPaise / 100,
    farmerCreditOutstanding: creditOutstandingPaise / 100,
    proposedCreditRecovery: reqDeduction,
    expectedBuyerPaymentToKakatiya: expectedToKakatiyaPaise / 100,
    expectedBuyerPaymentToFarmer: expectedToFarmerPaise / 100,
    expectedKakatiyaPayoutToFarmer: expectedKakatiyaPayoutPaise / 100,
    expTotal,
    netAfterCharges,
    maxDeductible,
    reqDeduction,
    netPayable: netPayablePaise / 100,
    remainingDebt: remainingDebtPaise / 100,
    overMax: !isDirectToFarmer && reqRecoveryPaise > maxDeductiblePaise,
    directPaymentConflict: isDirectToFarmer && rawRecoveryPaise > 0,
    chargesExceedGross: expPaise > grossPaise,
  };
}

export interface DayCloseCashPreviewInput {
  openingCash: number | string;
  cashSalesRupees: number;
  cashRecoveriesRupees: number;
  cashRefundsRupees: number;
  dailyExpenses: Array<{ amount: number | string; paidFromCash: boolean }>;
  actualCashBalance: number | string;
}

export function computeDayCloseCashPreview(input: DayCloseCashPreviewInput) {
  const open = Math.max(0, Number(input.openingCash) || 0);
  const cashExpenses = input.dailyExpenses
    .filter((e) => e.paidFromCash)
    .reduce((s, e) => s + Math.max(0, Number(e.amount) || 0), 0);
  const expected =
    Math.round(
      (open + input.cashSalesRupees + input.cashRecoveriesRupees - input.cashRefundsRupees - cashExpenses) * 100
    ) / 100;
  const actual = input.actualCashBalance === '' ? expected : Math.max(0, Number(input.actualCashBalance) || 0);
  const variance = Math.round((actual - expected) * 100) / 100;
  return { expected, actual, variance, cashExpenses };
}

export function downloadCsv(
  filename: string,
  headers: string[],
  rows: Array<Array<string | number | boolean | null | undefined>>
): void {
  const escapeCell = (val: string | number | boolean | null | undefined) => {
    const raw = val === null || val === undefined ? '' : String(val);
    const safe = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
    return `"${safe.replace(/"/g, '""')}"`;
  };
  const csv = [headers.map(escapeCell).join(','), ...rows.map((r) => r.map(escapeCell).join(','))].join('\r\n');
  const blob = new Blob([`\uFEFF${csv}`], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
