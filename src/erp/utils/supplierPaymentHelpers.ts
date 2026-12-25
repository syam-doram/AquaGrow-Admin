import { rupeesToPaise } from './formatters';

export type SupplierPaymentMethod = 'Cash' | 'UPI' | 'Bank' | 'Cheque';
// Values mirror the canonical supplier payment API. NONE is a UI-only selection.
export const SUPPLIER_PAYMENT_PROOF_OPTIONS = [
  { value: 'NONE', label: 'None' },
  { value: 'UTR', label: 'UTR / Bank Advice' },
  { value: 'SCREENSHOT', label: 'UPI / Payment Screenshot' },
  { value: 'UPI_RECEIPT', label: 'UPI Receipt' },
  { value: 'BANK_STATEMENT', label: 'Bank Statement' },
  { value: 'CASH_RECEIPT', label: 'Cash Receipt' },
  { value: 'CHEQUE_COPY', label: 'Cheque Copy' },
  { value: 'CLEARED_CHEQUE', label: 'Cleared Cheque Evidence' },
  { value: 'OTHER', label: 'Other Document' },
] as const;

export type PaymentProofType = (typeof SUPPLIER_PAYMENT_PROOF_OPTIONS)[number]['value'];

export function supplierPaymentProofForRequest(type: PaymentProofType): Exclude<PaymentProofType, 'NONE'> | undefined {
  return type === 'NONE' ? undefined : type;
}

export function supplierPaymentProofLabel(type?: string | null): string | undefined {
  if (!type || type === 'NONE') return undefined;
  const canonical = type === 'UPI_SCREENSHOT' ? 'SCREENSHOT' : type === 'RECEIPT' ? 'CASH_RECEIPT' : type;
  return SUPPLIER_PAYMENT_PROOF_OPTIONS.find((option) => option.value === canonical)?.label ?? type;
}

export interface PoPaymentPreviewInput {
  remainingPayablePaise: number;
  enteredRupees: string | number;
  allowAdvanceOnExcess: boolean;
  isFinancialUser: boolean;
  isAdvanceOnly?: boolean;
}

export interface PoPaymentPreviewResult {
  enteredPaise: number;
  allocatedToPoPreviewPaise: number;
  excessAdvancePreviewPaise: number;
  remainingAfterPaise: number;
  exceedsRemainingWithoutAdvance: boolean;
  error: string | null;
}

/**
 * Display preview for PO-level supplier payment entry.
 * Server remains the authoritative source of truth for balances and allocations.
 */
export function computePoPaymentPreview(input: PoPaymentPreviewInput): PoPaymentPreviewResult {
  const enteredPaise = rupeesToPaise(input.enteredRupees);
  const rem = Math.max(0, Math.round(Number(input.remainingPayablePaise || 0)));

  if (!input.isFinancialUser) {
    return {
      enteredPaise,
      allocatedToPoPreviewPaise: 0,
      excessAdvancePreviewPaise: 0,
      remainingAfterPaise: 0,
      exceedsRemainingWithoutAdvance: false,
      error: enteredPaise <= 0 ? 'Enter a valid positive payment amount.' : null,
    };
  }

  if (enteredPaise <= 0) {
    return {
      enteredPaise: 0,
      allocatedToPoPreviewPaise: 0,
      excessAdvancePreviewPaise: 0,
      remainingAfterPaise: rem,
      exceedsRemainingWithoutAdvance: false,
      error: 'Enter a valid positive payment amount.',
    };
  }

  if (input.isAdvanceOnly) {
    return {
      enteredPaise,
      allocatedToPoPreviewPaise: 0,
      excessAdvancePreviewPaise: enteredPaise,
      remainingAfterPaise: rem,
      exceedsRemainingWithoutAdvance: false,
      error: null,
    };
  }

  if (rem === 0 && !input.allowAdvanceOnExcess) {
    return {
      enteredPaise,
      allocatedToPoPreviewPaise: 0,
      excessAdvancePreviewPaise: 0,
      remainingAfterPaise: 0,
      exceedsRemainingWithoutAdvance: true,
      error: 'This PO has ₹0.00 remaining booked payable. Enable explicit supplier advance to record an advance payment.',
    };
  }

  if (enteredPaise > rem && !input.allowAdvanceOnExcess) {
    return {
      enteredPaise,
      allocatedToPoPreviewPaise: rem,
      excessAdvancePreviewPaise: 0,
      remainingAfterPaise: 0,
      exceedsRemainingWithoutAdvance: true,
      error: 'Payment exceeds remaining PO payable. Reduce amount or explicitly opt in to park the excess as a supplier advance.',
    };
  }

  const allocatedToPoPreviewPaise = Math.min(enteredPaise, rem);
  const excessAdvancePreviewPaise = Math.max(0, enteredPaise - allocatedToPoPreviewPaise);
  const remainingAfterPaise = Math.max(0, rem - allocatedToPoPreviewPaise);

  return {
    enteredPaise,
    allocatedToPoPreviewPaise,
    excessAdvancePreviewPaise,
    remainingAfterPaise,
    exceedsRemainingWithoutAdvance: false,
    error: null,
  };
}

/**
 * Extracts only the amount allocated to the given PO from a payment transaction,
 * avoiding double counting when one transaction spans multiple POs.
 */
export function resolvePaymentAllocatedToPoPaise(payment: any, poId: string): {
  allocatedPaise: number;
  activeAllocatedPaise: number;
  isMultiPo: boolean;
  totalAllocationsCount: number;
} {
  if (!payment || !poId) {
    return { allocatedPaise: 0, activeAllocatedPaise: 0, isMultiPo: false, totalAllocationsCount: 0 };
  }
  const target = String(poId);
  const allocs: any[] = Array.isArray(payment.poAllocations) ? payment.poAllocations : [];
  const reqAllocs: any[] = Array.isArray(payment.requestedAllocations) ? payment.requestedAllocations : [];

  const activeForPo = allocs
    .filter((a) => String(a.purchaseOrderId?._id || a.purchaseOrderId) === target && a.status !== 'REVERSED')
    .reduce((s, a) => s + Math.max(0, Number(a.allocatedAmountPaise || 0)), 0);

  const anyForPo = allocs
    .filter((a) => String(a.purchaseOrderId?._id || a.purchaseOrderId) === target)
    .reduce((s, a) => s + Math.max(0, Number(a.allocatedAmountPaise || 0)), 0);

  const reqForPo = reqAllocs
    .filter((a) => String(a.purchaseOrderId?._id || a.purchaseOrderId) === target)
    .reduce((s, a) => s + Math.max(0, Number(a.allocatedAmountPaise || 0)), 0);

  const count = allocs.length || reqAllocs.length;
  const allocatedPaise =
    payment.allocatedToCurrentPoPaise != null
      ? Number(payment.allocatedToCurrentPoPaise)
      : activeForPo > 0
        ? activeForPo
        : anyForPo > 0
          ? anyForPo
          : reqForPo > 0
            ? reqForPo
            : count === 0 && String(payment.purchaseOrderId?._id || payment.purchaseOrderId) === target
              ? Number(payment.amountPaise || 0)
              : 0;

  return {
    allocatedPaise,
    activeAllocatedPaise:
      payment.activeAllocatedToCurrentPoPaise != null ? Number(payment.activeAllocatedToCurrentPoPaise) : activeForPo,
    isMultiPo: count > 1,
    totalAllocationsCount: count,
  };
}

export function validateSupplierPaymentSubmission(input: {
  amount: string | number;
  paidAt: string;
  method: SupplierPaymentMethod;
  chequeNumber?: string;
  previewError?: string | null;
}): string | null {
  const amtP = rupeesToPaise(input.amount);
  if (amtP <= 0) return 'Enter a positive payment amount.';
  if (!String(input.paidAt || '').trim()) return 'Payment date is required.';
  if (input.method === 'Cheque' && !String(input.chequeNumber || '').trim()) {
    return 'Cheque number is required for Cheque payments.';
  }
  if (input.previewError) return input.previewError;
  return null;
}

export function formatPoDueStatusText(po: {
  paymentStatus?: string;
  isOverdue?: boolean;
  overdueDays?: number;
  balancePaise?: number;
  remainingPayablePaise?: number;
}): { label: string; tone: 'green' | 'amber' | 'red' | 'slate' } {
  const status = String(po.paymentStatus || 'unpaid').toLowerCase();
  const rem = Number(po.remainingPayablePaise ?? po.balancePaise ?? 0);
  if (po.isOverdue && rem > 0) {
    return {
      label: po.overdueDays ? `Overdue ${po.overdueDays}d` : 'Overdue',
      tone: 'red',
    };
  }
  if (status === 'paid') return { label: 'PAID', tone: 'green' };
  if (status === 'partial') return { label: 'PARTIAL', tone: 'amber' };
  return { label: 'UNPAID', tone: 'slate' };
}

export const SUPPLIER_PAYMENT_UPDATED_EVENT = 'erp:supplier-payments-updated';

export function emitSupplierPaymentsUpdated(detail?: { supplierId?: string; purchaseOrderId?: string }) {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(SUPPLIER_PAYMENT_UPDATED_EVENT, { detail }));
  }
}
