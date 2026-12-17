import React, { useEffect, useState } from 'react';
import { Building2, Save } from 'lucide-react';
import { shopErpApi } from '../services/shopErpApi';
import { formatErpError, generateIdempotencyKey } from '../utils/formatters';
import { ErpErrorBanner, ErpModal } from './ErpUi';

interface SupplierEditModalProps {
  open: boolean;
  onClose: () => void;
  supplier: any | null; // null => create mode; populated => edit mode
  companies: any[];
  isFinancial: boolean;
  onSaved: (saved: any, isNew: boolean) => Promise<void> | void;
}

export const SupplierEditModal: React.FC<SupplierEditModalProps> = ({
  open,
  onClose,
  supplier,
  companies,
  isFinancial,
  onSaved,
}) => {
  const isEdit = Boolean(supplier?._id);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [idempKey, setIdempKey] = useState('');

  const [form, setForm] = useState({
    name: '',
    code: '',
    supplierType: 'wholesaler',
    phoneNumber: '',
    email: '',
    city: '',
    state: 'Andhra Pradesh',
    address: '',
    pincode: '',
    gstin: '',
    paymentTermsDays: '30',
    creditLimit: '0',
    accountName: '',
    bankName: '',
    accountNumber: '',
    ifsc: '',
    upiId: '',
    notes: '',
    isActive: true,
    companyIds: [] as string[],
  });

  useEffect(() => {
    if (!open) return;
    setError(null);
    setIdempKey(generateIdempotencyKey('sup'));
    if (supplier) {
      const cids = Array.isArray(supplier.companyIds)
        ? supplier.companyIds.map((c: any) => String(c?._id || c || '')).filter(Boolean)
        : [];
      setForm({
        name: supplier.name || '',
        code: supplier.code || '',
        supplierType: supplier.supplierType || 'wholesaler',
        phoneNumber: supplier.phoneNumber || '',
        email: supplier.email || '',
        city: supplier.city || '',
        state: supplier.state || 'Andhra Pradesh',
        address: supplier.address || '',
        pincode: supplier.pincode || '',
        gstin: supplier.gstin || '',
        paymentTermsDays: supplier.paymentTermsDays != null ? String(supplier.paymentTermsDays) : '30',
        creditLimit:
          supplier.creditLimitPaise != null ? String(Math.round(Number(supplier.creditLimitPaise) / 100)) : '0',
        accountName: supplier.bankDetails?.accountName || '',
        bankName: supplier.bankDetails?.bankName || '',
        accountNumber: supplier.bankDetails?.accountNumber || '',
        ifsc: supplier.bankDetails?.ifsc || '',
        upiId: supplier.bankDetails?.upiId || '',
        notes: supplier.notes || '',
        isActive: supplier.isActive !== false,
        companyIds: cids,
      });
    } else {
      setForm({
        name: '',
        code: '',
        supplierType: 'wholesaler',
        phoneNumber: '',
        email: '',
        city: '',
        state: 'Andhra Pradesh',
        address: '',
        pincode: '',
        gstin: '',
        paymentTermsDays: '30',
        creditLimit: '0',
        accountName: '',
        bankName: '',
        accountNumber: '',
        ifsc: '',
        upiId: '',
        notes: '',
        isActive: true,
        companyIds: [],
      });
    }
  }, [open, supplier]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving) return;
    if (!form.name.trim()) {
      setError('Supplier name is required.');
      return;
    }

    setSaving(true);
    setError(null);
    try {
      const payload: any = {
        name: form.name.trim(),
        code: form.code.trim() || undefined,
        supplierType: form.supplierType,
        phoneNumber: form.phoneNumber.trim() || undefined,
        city: form.city.trim() || undefined,
        state: form.state.trim() || undefined,
        address: form.address.trim() || undefined,
        pincode: form.pincode.trim() || undefined,
        companyIds: form.companyIds,
        isActive: form.isActive,
      };

      if (isFinancial) {
        payload.email = form.email.trim() || undefined;
        payload.gstin = form.gstin.trim() ? form.gstin.trim().toUpperCase() : undefined;
        payload.paymentTermsDays = Math.max(0, Number(form.paymentTermsDays || 0));
        payload.creditLimit = Math.max(0, Number(form.creditLimit || 0));
        payload.notes = form.notes.trim() || undefined;
        if (
          form.accountName.trim() ||
          form.bankName.trim() ||
          form.accountNumber.trim() ||
          form.ifsc.trim() ||
          form.upiId.trim()
        ) {
          payload.bankDetails = {
            accountName: form.accountName.trim() || undefined,
            bankName: form.bankName.trim() || undefined,
            accountNumber: form.accountNumber.trim() || undefined,
            ifsc: form.ifsc.trim() ? form.ifsc.trim().toUpperCase() : undefined,
            upiId: form.upiId.trim() || undefined,
          };
        }
      }

      const saved = isEdit
        ? await shopErpApi.updateSupplier(supplier._id, payload)
        : await shopErpApi.createSupplier(payload, idempKey);

      onClose();
      await onSaved(saved, !isEdit);
    } catch (err) {
      setError(formatErpError(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <ErpModal
      open={open}
      onClose={onClose}
      title={isEdit ? `Edit Supplier · ${supplier?.code || supplier?.name || ''}` : 'Register Wholesale Supplier'}
      size="lg"
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        {error && <ErpErrorBanner message={error} onDismiss={() => setError(null)} />}

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
          <div>
            <label className="font-bold text-slate-700">Supplier Name *</label>
            <input
              required
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
              className="erp-input mt-1"
              placeholder="e.g. Sri Rajasekar Aqua Agency"
            />
          </div>
          <div>
            <label className="font-bold text-slate-700">Supplier Code (optional auto-gen)</label>
            <input
              value={form.code}
              onChange={(e) => setForm({ ...form, code: e.target.value.toUpperCase() })}
              className="erp-input mt-1 font-mono uppercase"
              placeholder="Auto or SUP-XXXX"
            />
          </div>
          <div>
            <label className="font-bold text-slate-700">Supplier Type</label>
            <select
              value={form.supplierType}
              onChange={(e) => setForm({ ...form, supplierType: e.target.value })}
              className="erp-input mt-1"
            >
              <option value="wholesaler">Wholesaler</option>
              <option value="distributor">Distributor</option>
              <option value="manufacturer">Manufacturer</option>
              <option value="dealer">Dealer</option>
              <option value="other">Other</option>
            </select>
          </div>
          <div>
            <label className="font-bold text-slate-700">Mobile Number</label>
            <input
              value={form.phoneNumber}
              onChange={(e) => setForm({ ...form, phoneNumber: e.target.value })}
              className="erp-input mt-1 font-mono"
              placeholder="10-digit mobile"
            />
          </div>
          <div>
            <label className="font-bold text-slate-700">City / Town</label>
            <input
              value={form.city}
              onChange={(e) => setForm({ ...form, city: e.target.value })}
              className="erp-input mt-1"
            />
          </div>
          <div>
            <label className="font-bold text-slate-700">State</label>
            <input
              value={form.state}
              onChange={(e) => setForm({ ...form, state: e.target.value })}
              className="erp-input mt-1"
            />
          </div>
          <div className="sm:col-span-2">
            <label className="font-bold text-slate-700">Address</label>
            <input
              value={form.address}
              onChange={(e) => setForm({ ...form, address: e.target.value })}
              className="erp-input mt-1"
              placeholder="Street / Godown / Market Yard address"
            />
          </div>

          {isEdit && (
            <div className="sm:col-span-2">
              <label className="inline-flex items-center gap-2 cursor-pointer font-bold text-slate-700">
                <input
                  type="checkbox"
                  checked={form.isActive}
                  onChange={(e) => setForm({ ...form, isActive: e.target.checked })}
                />
                Supplier Active for Procurement
              </label>
            </div>
          )}

          {isFinancial && (
            <>
              <div>
                <label className="font-bold text-slate-700">GSTIN</label>
                <input
                  value={form.gstin}
                  onChange={(e) => setForm({ ...form, gstin: e.target.value.toUpperCase() })}
                  className="erp-input mt-1 font-mono uppercase"
                  placeholder="37XXXXX0000X1Z5"
                />
              </div>
              <div>
                <label className="font-bold text-slate-700">Payment Terms (Days)</label>
                <input
                  type="number"
                  min="0"
                  value={form.paymentTermsDays}
                  onChange={(e) => setForm({ ...form, paymentTermsDays: e.target.value })}
                  className="erp-input mt-1"
                />
              </div>
              <div>
                <label className="font-bold text-slate-700">Credit Limit (₹)</label>
                <input
                  type="number"
                  min="0"
                  value={form.creditLimit}
                  onChange={(e) => setForm({ ...form, creditLimit: e.target.value })}
                  className="erp-input mt-1"
                />
              </div>
              <div>
                <label className="font-bold text-slate-700">Email</label>
                <input
                  type="email"
                  value={form.email}
                  onChange={(e) => setForm({ ...form, email: e.target.value })}
                  className="erp-input mt-1"
                />
              </div>

              <div className="sm:col-span-2 border-t border-slate-200 pt-2">
                <p className="font-bold text-slate-700 uppercase text-[11px] mb-2">
                  Confidential Bank &amp; Settlement Details
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  <input
                    value={form.accountName}
                    onChange={(e) => setForm({ ...form, accountName: e.target.value })}
                    className="erp-input"
                    placeholder="Account Holder Name"
                  />
                  <input
                    value={form.bankName}
                    onChange={(e) => setForm({ ...form, bankName: e.target.value })}
                    className="erp-input"
                    placeholder="Bank Name"
                  />
                  <input
                    value={form.accountNumber}
                    onChange={(e) => setForm({ ...form, accountNumber: e.target.value })}
                    className="erp-input font-mono"
                    placeholder="Account Number"
                  />
                  <input
                    value={form.ifsc}
                    onChange={(e) => setForm({ ...form, ifsc: e.target.value.toUpperCase() })}
                    className="erp-input font-mono uppercase"
                    placeholder="IFSC Code"
                  />
                  <input
                    value={form.upiId}
                    onChange={(e) => setForm({ ...form, upiId: e.target.value })}
                    className="erp-input sm:col-span-2"
                    placeholder="UPI ID (if applicable)"
                  />
                </div>
              </div>
              <div className="sm:col-span-2">
                <label className="font-bold text-slate-700">Internal Financial Notes</label>
                <textarea
                  rows={2}
                  value={form.notes}
                  onChange={(e) => setForm({ ...form, notes: e.target.value })}
                  className="erp-input mt-1"
                />
              </div>
            </>
          )}
        </div>

        <div>
          <label className="text-xs font-bold text-slate-700 flex items-center gap-1.5">
            <Building2 size={13} className="text-blue-700" /> Associated Companies / Brands
          </label>
          <div className="max-h-28 overflow-y-auto border border-slate-200 rounded-lg p-2.5 mt-1 grid grid-cols-2 sm:grid-cols-3 gap-1.5 text-xs bg-slate-50/50">
            {companies.length === 0 ? (
              <span className="text-slate-400 col-span-3">No active brands available.</span>
            ) : (
              companies.map((c) => {
                const checked = form.companyIds.includes(String(c._id));
                return (
                  <label key={c._id} className="flex items-center gap-1.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() =>
                        setForm((p) => ({
                          ...p,
                          companyIds: checked
                            ? p.companyIds.filter((x) => x !== String(c._id))
                            : [...p.companyIds, String(c._id)],
                        }))
                      }
                    />
                    <span className="truncate">{c.name}</span>
                  </label>
                );
              })
            )}
          </div>
        </div>

        <div className="flex justify-end gap-2 pt-2 border-t border-slate-200">
          <button type="button" onClick={onClose} className="erp-btn-secondary text-xs">
            Cancel
          </button>
          <button type="submit" disabled={saving} className="erp-btn-primary text-xs">
            <Save size={14} /> {saving ? 'Saving...' : isEdit ? 'Save Changes' : 'Register Supplier'}
          </button>
        </div>
      </form>
    </ErpModal>
  );
};
