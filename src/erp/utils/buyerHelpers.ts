/**
 * Client-side validation & formatting helpers for Phase 1 Buyer Master.
 * Mirrors backend validation in `buyerService.ts`.
 */

const GSTIN_REGEX = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1}$/;
const IFSC_REGEX = /^[A-Z]{4}0[A-Z0-9]{6}$/;

export interface BuyerFormFields {
  buyerName: string;
  companyName: string;
  mobileNumber: string;
  alternateMobileNumber: string;
  contactPerson: string;
  location: string;
  officeAddress: string;
  factoryAddress: string;
  gstin: string;
  defaultCommissionPercent: string;
  paymentDueDays: string;
  accountHolderName: string;
  bankName: string;
  accountNumber: string;
  ifscCode: string;
  agreementTitle?: string;
  agreementNumber?: string;
  notes: string;
}

export function normalizeIndianPhoneDigits(raw: string): string {
  const digits = String(raw || '').replace(/\D+/g, '');
  if (!digits) return '';
  return digits.length >= 10 ? digits.slice(-10) : digits;
}

export function isValidIndianMobile(raw: string): boolean {
  const digits = String(raw || '').replace(/\D+/g, '');
  return digits.length >= 10 && digits.length <= 13 && /^[6-9]\d{9}$/.test(digits.slice(-10));
}

export function validateBuyerFormInput(
  form: BuyerFormFields,
  options: { includeFinance: boolean }
): string | null {
  if (!form.buyerName.trim()) {
    return 'Buyer name is required.';
  }
  if (!form.mobileNumber.trim()) {
    return 'Primary mobile number is required.';
  }
  if (!isValidIndianMobile(form.mobileNumber)) {
    return 'Primary mobile number must be a valid 10-digit Indian mobile number (starts with 6-9).';
  }
  if (form.alternateMobileNumber.trim()) {
    if (!isValidIndianMobile(form.alternateMobileNumber)) {
      return 'Alternate mobile number must be a valid 10-digit Indian mobile number.';
    }
    if (
      normalizeIndianPhoneDigits(form.alternateMobileNumber) ===
      normalizeIndianPhoneDigits(form.mobileNumber)
    ) {
      return 'Alternate mobile number must differ from primary mobile number.';
    }
  }

  const gstinTrim = form.gstin.trim().toUpperCase();
  if (gstinTrim && !GSTIN_REGEX.test(gstinTrim)) {
    return 'GSTIN must be a valid 15-character Indian GST registration number (e.g. 36ABCDE1234F1Z5).';
  }

  if (options.includeFinance) {
    if (form.defaultCommissionPercent.trim() !== '') {
      const comm = Number(form.defaultCommissionPercent);
      if (!Number.isFinite(comm) || comm < 0 || comm > 100) {
        return 'Default commission percentage must be between 0% and 100%.';
      }
    }
    if (form.paymentDueDays.trim() !== '') {
      const due = Number(form.paymentDueDays);
      if (!Number.isFinite(due) || !Number.isInteger(due) || due < 0 || due > 3650) {
        return 'Payment due days must be a whole number between 0 and 3650.';
      }
    }
    const acct = form.accountNumber.replace(/\s+/g, '');
    if (acct && !/^\d{9,18}$/.test(acct)) {
      return 'Bank account number must contain 9 to 18 digits.';
    }
    const ifsc = form.ifscCode.trim().toUpperCase();
    if (ifsc && !IFSC_REGEX.test(ifsc)) {
      return 'IFSC code must be 11 characters (e.g. SBIN0001234).';
    }
  }

  return null;
}
