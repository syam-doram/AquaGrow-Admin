import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  Building2,
  CheckCircle2,
  History,
  Percent,
  Plus,
  RefreshCw,
  ShieldAlert,
  Trash2,
  XCircle,
} from 'lucide-react';
import { useSearchParams } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { shopErpApi } from '../services/shopErpApi';
import { hasErpPermission, isFinancialRole } from '../rbac/erpPermissions';
import {
  formatDateTimeIST,
  formatErpError,
  formatINRFromPair,
  paiseToRupees,
  rupeesToPaise,
} from '../utils/formatters';
import {
  ErpEmptyState,
  ErpErrorBanner,
  ErpKpiCard,
  ErpLoadingState,
  ErpModal,
  ErpPageHeader,
  ErpRestrictedPanel,
  ErpStatusBadge,
  ErpSuccessBanner,
} from '../components/ErpUi';

const PRODUCT_CATEGORIES = ['Feed', 'Medicine', 'Minerals', 'Mineral', 'Probiotic', 'Disinfectant', 'Chemical', 'Equipment', 'IoT', 'Packaging', 'Other'];

const EXCEED_REASON_LABELS: Record<string, string> = {
  STAFF_DISCOUNT_DISABLED: 'Staff Discount Disabled',
  RESTRICTED_PRODUCT_OR_CATEGORY: 'Restricted Product/Category',
  CASH_PERCENT_LIMIT_EXCEEDED: 'Cash Limit % Exceeded',
  CREDIT_PERCENT_LIMIT_EXCEEDED: 'Credit Limit % Exceeded',
  INVOICE_CAP_500_EXCEEDED: 'Invoice Cap (₹ Limit) Exceeded',
  MISSING_BATCH_COST_REQUIRES_APPROVAL: 'Missing Batch Cost (Financial Approval)',
  BELOW_COST_DISCOUNT_NOT_ALLOWED: 'Below Landed Cost (Financial Approval)',
  BELOW_MIN_PROFIT_MARGIN: 'Below Min Profit Margin %',
};

export const ErpDiscountSettingsPage: React.FC = () => {
  const { user } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const isFinancial = isFinancialRole(user?.role, user?.backendRole);
  const canEditSettings = isFinancial && (hasErpPermission(user?.role, 'sales:discount:override', user?.backendRole) || hasErpPermission(user?.role, 'products:pricing:manage', user?.backendRole) || hasErpPermission(user?.role, 'roles:manage', user?.backendRole));
  const canReviewApprovals = hasErpPermission(user?.role, 'sales:discount:override', user?.backendRole) || isFinancial;

  const [tab, setTab] = useState<'approvals' | 'settings' | 'gst_profile' | 'audit'>(() => {
    const qTab = searchParams.get('tab');
    if (qTab === 'settings' || qTab === 'gst_profile' || qTab === 'audit' || qTab === 'approvals') return qTab;
    return 'approvals';
  });

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const [statusFilter, setStatusFilter] = useState<string>('PENDING');
  const [approvals, setApprovals] = useState<any[]>([]);
  const [products, setProducts] = useState<any[]>([]);
  const [staffUsers, setStaffUsers] = useState<any[]>([]);
  const [auditLogs, setAuditLogs] = useState<any[]>([]);

  const [settingsForm, setSettingsForm] = useState({
    enableStaffAdditionalDiscount: true,
    cashDiscountLimitPercent: '3',
    creditDiscountLimitPercent: '1',
    maxDiscountAmountPerInvoiceRupees: '500',
    requireAdminApprovalAboveLimit: true,
    preventUnauthorizedBelowCost: true,
    mandatoryDiscountReason: true,
    minProfitMarginPercent: '',
    restrictedProductIds: [] as string[],
    restrictedCategories: [] as string[],
    staffOverrides: [] as Array<{
      userId: string;
      staffName?: string;
      discountEnabled: boolean;
      cashDiscountLimitPercent: string;
      creditDiscountLimitPercent: string;
      maxDiscountAmountPerInvoiceRupees: string;
      notes?: string;
    }>,
  });

  const [newStaffPick, setNewStaffPick] = useState('');
  const [shopProfile, setShopProfile] = useState({
    name: 'KAKATIYA AQUA NEEDS',
    legalName: '',
    gstin: '',
    stateCode: '',
    phoneNumber: '',
    email: '',
    line1: '',
    city: '',
    state: 'Telangana',
    pincode: '',
  });

  // Approval / Rejection Dialog State
  const [decisionTarget, setDecisionTarget] = useState<{ item: any; action: 'approve' | 'reject' } | null>(null);
  const [decisionNote, setDecisionNote] = useState('');

  const switchTab = (next: 'approvals' | 'settings' | 'gst_profile' | 'audit') => {
    setTab(next);
    setSearchParams({ tab: next });
  };

  const loadAll = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [approvalsRes, settingsRes, prodsRes, taxRes, usersRes, auditRes] = await Promise.allSettled([
        shopErpApi.listDiscountApprovals({ status: statusFilter, limit: 150 }),
        shopErpApi.getDiscountSettings(),
        shopErpApi.listProducts({ limit: 500 }),
        shopErpApi.getShopTaxProfile(),
        canEditSettings ? shopErpApi.listAssignableRoleUsers() : Promise.resolve({ users: [] }),
        shopErpApi.getDiscountSettingsAudit(),
      ]);

      if (approvalsRes.status === 'fulfilled') {
        setApprovals(Array.isArray(approvalsRes.value) ? approvalsRes.value : []);
      } else {
        setError(formatErpError(approvalsRes.reason));
      }

      if (settingsRes.status === 'fulfilled' && settingsRes.value) {
        const s = settingsRes.value;
        setSettingsForm({
          enableStaffAdditionalDiscount: s.enableStaffAdditionalDiscount !== false,
          cashDiscountLimitPercent: String(s.cashDiscountLimitPercent ?? 3),
          creditDiscountLimitPercent: String(s.creditDiscountLimitPercent ?? 1),
          maxDiscountAmountPerInvoiceRupees: String(paiseToRupees(s.maxDiscountAmountPerInvoicePaise ?? 50000)),
          requireAdminApprovalAboveLimit: s.requireAdminApprovalAboveLimit !== false,
          preventUnauthorizedBelowCost: s.preventUnauthorizedBelowCost !== false,
          mandatoryDiscountReason: s.mandatoryDiscountReason !== false,
          minProfitMarginPercent: s.minProfitMarginPercent != null ? String(s.minProfitMarginPercent) : '',
          restrictedProductIds: Array.isArray(s.restrictedProductIds) ? s.restrictedProductIds.map((x: any) => String(x)) : [],
          restrictedCategories: Array.isArray(s.restrictedCategories) ? s.restrictedCategories.map((x: any) => String(x)) : [],
          staffOverrides: Array.isArray(s.staffOverrides)
            ? s.staffOverrides.map((ov: any) => ({
                userId: String(ov.userId),
                staffName: ov.staffName || ov.userId,
                discountEnabled: ov.discountEnabled !== false,
                cashDiscountLimitPercent: ov.cashDiscountLimitPercent != null ? String(ov.cashDiscountLimitPercent) : '',
                creditDiscountLimitPercent: ov.creditDiscountLimitPercent != null ? String(ov.creditDiscountLimitPercent) : '',
                maxDiscountAmountPerInvoiceRupees:
                  ov.maxDiscountAmountPerInvoicePaise != null ? String(paiseToRupees(ov.maxDiscountAmountPerInvoicePaise)) : '',
                notes: ov.notes || '',
              }))
            : [],
        });
      }

      if (prodsRes.status === 'fulfilled') {
        const list = Array.isArray(prodsRes.value) ? prodsRes.value : prodsRes.value?.items || [];
        setProducts(list);
      }

      if (taxRes.status === 'fulfilled' && taxRes.value) {
        const p = taxRes.value;
        const addrObj = p.address && typeof p.address === 'object' ? p.address : null;
        const addrStr = typeof p.address === 'string' ? p.address.trim() : '';
        setShopProfile({
          name: p.name || 'KAKATIYA AQUA NEEDS',
          legalName: p.legalName || '',
          gstin: p.gstin || '',
          stateCode: p.stateCode || '',
          phoneNumber: p.phoneNumber || '',
          email: p.email || '',
          line1: addrObj ? addrObj.line1 || '' : addrStr === 'Telangana' ? '' : addrStr,
          city: addrObj ? addrObj.city || '' : '',
          state: addrObj ? addrObj.state || 'Telangana' : addrStr && addrStr !== 'Telangana' ? '' : 'Telangana',
          pincode: addrObj ? addrObj.pincode || '' : '',
        });
      }

      if (usersRes.status === 'fulfilled') {
        setStaffUsers(usersRes.value?.users || []);
      }

      if (auditRes.status === 'fulfilled') {
        setAuditLogs(Array.isArray(auditRes.value) ? auditRes.value : []);
      }
    } catch (err) {
      setError(formatErpError(err));
    } finally {
      setLoading(false);
    }
  }, [statusFilter, canEditSettings]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canEditSettings || saving) return;
    setSaving(true);
    setError(null);
    setSuccess(null);
    try {
      const payload = {
        enableStaffAdditionalDiscount: settingsForm.enableStaffAdditionalDiscount,
        cashDiscountLimitPercent: Number(settingsForm.cashDiscountLimitPercent || 0),
        creditDiscountLimitPercent: Number(settingsForm.creditDiscountLimitPercent || 0),
        maxDiscountAmountPerInvoicePaise: rupeesToPaise(settingsForm.maxDiscountAmountPerInvoiceRupees || 0),
        requireAdminApprovalAboveLimit: settingsForm.requireAdminApprovalAboveLimit,
        preventUnauthorizedBelowCost: settingsForm.preventUnauthorizedBelowCost,
        mandatoryDiscountReason: settingsForm.mandatoryDiscountReason,
        minProfitMarginPercent:
          settingsForm.minProfitMarginPercent.trim() !== '' ? Number(settingsForm.minProfitMarginPercent) : null,
        restrictedProductIds: settingsForm.restrictedProductIds,
        restrictedCategories: settingsForm.restrictedCategories,
        staffOverrides: settingsForm.staffOverrides.map((ov) => ({
          userId: ov.userId,
          staffName: ov.staffName,
          discountEnabled: ov.discountEnabled,
          cashDiscountLimitPercent: ov.cashDiscountLimitPercent !== '' ? Number(ov.cashDiscountLimitPercent) : undefined,
          creditDiscountLimitPercent: ov.creditDiscountLimitPercent !== '' ? Number(ov.creditDiscountLimitPercent) : undefined,
          maxDiscountAmountPerInvoicePaise:
            ov.maxDiscountAmountPerInvoiceRupees !== '' ? rupeesToPaise(ov.maxDiscountAmountPerInvoiceRupees) : undefined,
          notes: ov.notes || undefined,
        })),
      };
      await shopErpApi.updateDiscountSettings(payload);
      setSuccess('Discount limits, staff overrides, and profit guardrails updated and audited.');
      await loadAll();
    } catch (err) {
      setError(formatErpError(err));
    } finally {
      setSaving(false);
    }
  };

  const handleSaveTaxProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canEditSettings || saving) return;
    setSaving(true);
    setError(null);
    setSuccess(null);
    try {
      const formattedAddress = [
        shopProfile.line1.trim(),
        shopProfile.city.trim(),
        shopProfile.state.trim(),
        shopProfile.pincode.trim(),
      ]
        .filter(Boolean)
        .join(', ');
      await shopErpApi.updateShopTaxProfile({
        name: shopProfile.name,
        legalName: shopProfile.legalName,
        gstin: shopProfile.gstin.trim().toUpperCase(),
        stateCode: shopProfile.stateCode.trim(),
        phoneNumber: shopProfile.phoneNumber.trim(),
        email: shopProfile.email.trim(),
        address: formattedAddress,
      });
      setSuccess('Shop legal header & GSTIN configuration updated cleanly.');
      await loadAll();
    } catch (err) {
      setError(formatErpError(err));
    } finally {
      setSaving(false);
    }
  };

  const submitDecision = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!decisionTarget || saving) return;
    setSaving(true);
    setError(null);
    setSuccess(null);
    try {
      if (decisionTarget.action === 'approve') {
        await shopErpApi.approveDiscountRequest(decisionTarget.item._id, decisionNote.trim() || undefined);
        setSuccess(`Approved request ${decisionTarget.item.requestNumber}. Staff can now complete billing.`);
      } else {
        if (!decisionNote.trim()) {
          setError('Rejection reason is mandatory.');
          setSaving(false);
          return;
        }
        await shopErpApi.rejectDiscountRequest(decisionTarget.item._id, decisionNote.trim());
        setSuccess(`Rejected request ${decisionTarget.item.requestNumber}.`);
      }
      setDecisionTarget(null);
      setDecisionNote('');
      await loadAll();
    } catch (err) {
      setError(formatErpError(err));
    } finally {
      setSaving(false);
    }
  };

  const addStaffOverride = () => {
    if (!newStaffPick) return;
    if (settingsForm.staffOverrides.some((ov) => ov.userId === newStaffPick)) return;
    const picked = staffUsers.find((u) => String(u._id || u.id) === newStaffPick);
    setSettingsForm((prev) => ({
      ...prev,
      staffOverrides: [
        ...prev.staffOverrides,
        {
          userId: newStaffPick,
          staffName: picked?.name || picked?.email || newStaffPick,
          discountEnabled: true,
          cashDiscountLimitPercent: prev.cashDiscountLimitPercent,
          creditDiscountLimitPercent: prev.creditDiscountLimitPercent,
          maxDiscountAmountPerInvoiceRupees: prev.maxDiscountAmountPerInvoiceRupees,
          notes: '',
        },
      ],
    }));
    setNewStaffPick('');
  };

  const pendingCount = approvals.filter((a) => a.status === 'PENDING').length;

  return (
    <div className="space-y-5">
      <ErpPageHeader
        title="Discount Governance, Approval Queue & GST Print Profile"
        subtitle="Configure Cash/Credit additional discount caps, staff overrides, profit protection rules, and review staff approval requests"
        breadcrumbs={[{ label: 'Shop ERP' }, { label: 'Discount Governance' }]}
        actions={
          <button type="button" onClick={loadAll} className="erp-btn-secondary text-xs">
            <RefreshCw size={13} /> Refresh
          </button>
        }
      />

      {error && <ErpErrorBanner message={error} onRetry={loadAll} onDismiss={() => setError(null)} />}
      {success && <ErpSuccessBanner message={success} onDismiss={() => setSuccess(null)} />}

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <ErpKpiCard
          label="Cash Limit / Cap"
          value={`${settingsForm.cashDiscountLimitPercent}% / ₹${settingsForm.maxDiscountAmountPerInvoiceRupees}`}
          sublabel={settingsForm.enableStaffAdditionalDiscount ? 'Staff additional discount ON' : 'Staff additional discount OFF'}
          icon={<Percent size={18} />}
          tone="royal"
        />
        <ErpKpiCard
          label="Credit Limit / Cap"
          value={`${settingsForm.creditDiscountLimitPercent}% / ₹${settingsForm.maxDiscountAmountPerInvoiceRupees}`}
          sublabel={settingsForm.mandatoryDiscountReason ? 'Discount reason mandatory' : 'Reason optional'}
          icon={<ShieldAlert size={18} />}
          tone="amber"
        />
        <ErpKpiCard
          label="Approval Queue"
          value={pendingCount}
          sublabel={`${approvals.length} total loaded (${statusFilter})`}
          icon={<AlertTriangle size={18} />}
          tone={pendingCount > 0 ? 'rose' : 'emerald'}
          onClick={() => switchTab('approvals')}
        />
        <ErpKpiCard
          label="Shop Print Document"
          value={shopProfile.gstin ? 'TAX INVOICE' : 'RETAIL INVOICE'}
          sublabel={shopProfile.gstin ? `GSTIN: ${shopProfile.gstin}` : 'No GSTIN configured'}
          icon={<Building2 size={18} />}
          tone={shopProfile.gstin ? 'emerald' : 'slate'}
          onClick={() => switchTab('gst_profile')}
        />
      </div>

      {/* Navigation Tabs */}
      <div className="flex flex-wrap gap-2 border-b border-slate-200 pb-2">
        {[
          { key: 'approvals', label: `Approval Queue (${pendingCount})`, icon: ShieldAlert },
          { key: 'settings', label: 'Discount Rules & Staff Overrides', icon: Percent },
          { key: 'gst_profile', label: 'Shop GSTIN & Invoice Header', icon: Building2 },
          { key: 'audit', label: `Settings Audit (${auditLogs.length})`, icon: History },
        ].map((tItem) => {
          const Icon = tItem.icon;
          const active = tab === tItem.key;
          return (
            <button
              key={tItem.key}
              type="button"
              onClick={() => switchTab(tItem.key as any)}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-bold transition cursor-pointer ${
                active
                  ? 'bg-blue-900 text-white shadow-sm'
                  : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-50'
              }`}
            >
              <Icon size={14} /> {tItem.label}
            </button>
          );
        })}
      </div>

      {loading ? (
        <ErpLoadingState />
      ) : tab === 'approvals' ? (
        <div className="space-y-4">
          <div className="erp-card p-3 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <span className="text-xs font-bold text-slate-600">Status Filter:</span>
              {['PENDING', 'APPROVED', 'CONSUMED', 'REJECTED', 'all'].map((st) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => setStatusFilter(st)}
                  className={`px-2.5 py-1 rounded text-xs font-bold cursor-pointer ${
                    statusFilter === st ? 'bg-blue-800 text-white' : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                  }`}
                >
                  {st === 'all' ? 'All Requests' : st}
                </button>
              ))}
            </div>
            {!isFinancial && (
              <span className="text-[11px] font-semibold text-amber-800 bg-amber-50 border border-amber-200 px-2.5 py-1 rounded">
                Confidential profit &amp; below-cost override requests require Owner / Finance Admin sign-off.
              </span>
            )}
          </div>

          {approvals.length === 0 ? (
            <ErpEmptyState
              title="No Discount Approval Requests"
              description={`No ${statusFilter === 'all' ? '' : statusFilter.toLowerCase()} discount requests found.`}
            />
          ) : (
            <div className="space-y-3">
              {approvals.map((req) => {
                const finLocked = Boolean(req.requiresFinancialAdminApproval) && !isFinancial;
                return (
                  <div key={req._id} className="erp-card p-4 space-y-3">
                    <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 pb-3">
                      <div>
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="font-mono text-sm font-bold text-blue-950">{req.requestNumber}</span>
                          <ErpStatusBadge status={req.status} />
                          <span className="px-2 py-0.5 rounded text-[11px] font-bold uppercase bg-slate-100 text-slate-800">
                            {req.billingMode}
                          </span>
                          {req.requiresFinancialAdminApproval && (
                            <span className="px-2 py-0.5 rounded text-[11px] font-bold bg-rose-100 text-rose-800 border border-rose-200">
                              Financial Admin Required
                            </span>
                          )}
                        </div>
                        <p className="text-xs text-slate-600 mt-1">
                          Requested by <strong>{req.staffName || req.staffId}</strong> · Customer:{' '}
                          <strong>{req.customerName || req.customerType}</strong> · {formatDateTimeIST(req.createdAt)}
                        </p>
                      </div>

                      {req.status === 'PENDING' && canReviewApprovals && (
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            disabled={finLocked}
                            title={finLocked ? 'Financial Admin required to approve below-cost or missing-cost request' : 'Approve discount request'}
                            onClick={() => {
                              setDecisionTarget({ item: req, action: 'approve' });
                              setDecisionNote('');
                            }}
                            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-bold bg-emerald-700 text-white hover:bg-emerald-800 disabled:opacity-40 cursor-pointer"
                          >
                            <CheckCircle2 size={14} /> Approve Discount
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setDecisionTarget({ item: req, action: 'reject' });
                              setDecisionNote('');
                            }}
                            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-bold bg-rose-700 text-white hover:bg-rose-800 cursor-pointer"
                          >
                            <XCircle size={14} /> Reject
                          </button>
                        </div>
                      )}
                    </div>

                    {/* Financial & Discount Summary Strip */}
                    <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-6 gap-2 text-xs">
                      <div className="p-2 rounded bg-slate-50 border border-slate-200">
                        <p className="text-[10px] font-bold text-slate-500">Original Total</p>
                        <p className="font-bold">{formatINRFromPair(req.originalSubtotalPaise)}</p>
                      </div>
                      <div className="p-2 rounded bg-amber-50 border border-amber-200">
                        <p className="text-[10px] font-bold text-amber-800">Product + Bill Disc</p>
                        <p className="font-bold text-amber-950">
                          {formatINRFromPair(req.totalAdditionalDiscountPaise)} ({req.additionalDiscountPercent ?? 0}%)
                        </p>
                      </div>
                      <div className="p-2 rounded bg-blue-50 border border-blue-200">
                        <p className="text-[10px] font-bold text-blue-700">Final Payable</p>
                        <p className="font-bold text-blue-950">{formatINRFromPair(req.finalPayablePaise)}</p>
                      </div>
                      <div className="p-2 rounded bg-slate-50 border border-slate-200">
                        <p className="text-[10px] font-bold text-slate-500">Taxable / GST</p>
                        <p className="font-semibold">
                          {formatINRFromPair(req.finalTaxablePaise)} / {formatINRFromPair(req.finalGstPaise)}
                        </p>
                      </div>
                      {isFinancial && (
                        <>
                          <div className="p-2 rounded bg-emerald-50 border border-emerald-200">
                            <p className="text-[10px] font-bold text-emerald-700">Pre -&gt; Post Profit</p>
                            <p className={`font-bold ${(req.expectedProfitAfterDiscountPaise ?? 0) < 0 ? 'text-rose-700' : 'text-emerald-900'}`}>
                              {formatINRFromPair(req.expectedProfitBeforeDiscountPaise)} -&gt; {formatINRFromPair(req.expectedProfitAfterDiscountPaise)}
                            </p>
                          </div>
                          <div className="p-2 rounded bg-slate-50 border border-slate-200">
                            <p className="text-[10px] font-bold text-slate-500">Post-Disc Margin %</p>
                            <p className={`font-bold ${(req.expectedMarginAfterDiscountPercent ?? 0) < 0 ? 'text-rose-700' : 'text-slate-900'}`}>
                              {req.hasMissingBatchCost ? 'Missing Batch Cost' : `${req.expectedMarginAfterDiscountPercent ?? 0}%`}
                            </p>
                          </div>
                        </>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      <span className="font-bold text-slate-700">Staff Reason:</span>
                      <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-900">{req.discountReason}</span>
                      {(req.exceededReasons || []).map((code: string) => (
                        <span key={code} className="px-2 py-0.5 rounded bg-amber-100 text-amber-900 font-semibold text-[11px]">
                          {EXCEED_REASON_LABELS[code] || code}
                        </span>
                      ))}
                    </div>

                    {/* Line Items Preview */}
                    <div className="overflow-x-auto border border-slate-200 rounded-lg">
                      <table className="w-full text-left erp-table text-xs">
                        <thead>
                          <tr>
                            <th>Product</th>
                            <th>Qty / Unit</th>
                            <th className="text-right">Approved Rate</th>
                            <th className="text-right">Addl Disc</th>
                            <th className="text-right">GST %</th>
                            <th className="text-right">Net Total</th>
                          </tr>
                        </thead>
                        <tbody>
                          {(req.items || []).map((it: any, idx: number) => (
                            <tr key={idx}>
                              <td className="font-semibold">
                                {it.productName} <span className="font-mono text-[10px] text-slate-500">{it.productCode}</span>
                              </td>
                              <td>{it.quantity} {it.unit}</td>
                              <td className="text-right">{formatINRFromPair(it.approvedRatePaise)}</td>
                              <td className="text-right text-amber-800 font-semibold">
                                {formatINRFromPair((it.productDiscountPaise || 0) + (it.allocatedBillDiscountPaise || 0))}
                              </td>
                              <td className="text-right">{it.gstPercent ?? 0}%</td>
                              <td className="text-right font-bold">{formatINRFromPair(it.finalLineTotalPaise)}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>

                    {req.reviewedAt && (
                      <p className="text-[11px] text-slate-500">
                        Reviewed by <strong>{req.reviewedByName || req.reviewedBy}</strong> at {formatDateTimeIST(req.reviewedAt)}
                        {req.reviewNotes ? ` · Notes: ${req.reviewNotes}` : ''}
                        {req.rejectionReason ? ` · Rejection: ${req.rejectionReason}` : ''}
                        {req.consumedAt ? ` · Consumed at ${formatDateTimeIST(req.consumedAt)}` : ''}
                      </p>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      ) : tab === 'settings' ? (
        !isFinancial ? (
          <ErpRestrictedPanel />
        ) : (
          <form onSubmit={handleSaveSettings} className="space-y-5">
            <div className="erp-card p-5 space-y-4">
              <div className="flex items-center justify-between flex-wrap gap-2 border-b border-slate-200 pb-3">
                <div>
                  <h3 className="text-sm font-bold text-slate-900">Global Additional Discount Limits &amp; Guardrails</h3>
                  <p className="text-xs text-slate-500">Controls combined product-wise + overall bill additional discounts without altering Product Master.</p>
                </div>
                <label className="flex items-center gap-2 text-xs font-bold text-blue-950 cursor-pointer bg-blue-50 px-3 py-1.5 rounded-lg border border-blue-200">
                  <input
                    type="checkbox"
                    disabled={!canEditSettings}
                    checked={settingsForm.enableStaffAdditionalDiscount}
                    onChange={(e) => setSettingsForm({ ...settingsForm, enableStaffAdditionalDiscount: e.target.checked })}
                  />
                  Enable Staff Additional Discount
                </label>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                <div>
                  <label className="text-xs font-bold text-slate-700">Cash Discount Limit %</label>
                  <input
                    type="number"
                    min="0"
                    max="100"
                    step="0.1"
                    disabled={!canEditSettings}
                    value={settingsForm.cashDiscountLimitPercent}
                    onChange={(e) => setSettingsForm({ ...settingsForm, cashDiscountLimitPercent: e.target.value })}
                    className="erp-input mt-1"
                  />
                </div>
                <div>
                  <label className="text-xs font-bold text-slate-700">Credit Discount Limit %</label>
                  <input
                    type="number"
                    min="0"
                    max="100"
                    step="0.1"
                    disabled={!canEditSettings}
                    value={settingsForm.creditDiscountLimitPercent}
                    onChange={(e) => setSettingsForm({ ...settingsForm, creditDiscountLimitPercent: e.target.value })}
                    className="erp-input mt-1"
                  />
                </div>
                <div>
                  <label className="text-xs font-bold text-slate-700">Max Discount per Invoice (₹)</label>
                  <input
                    type="number"
                    min="0"
                    step="1"
                    disabled={!canEditSettings}
                    value={settingsForm.maxDiscountAmountPerInvoiceRupees}
                    onChange={(e) => setSettingsForm({ ...settingsForm, maxDiscountAmountPerInvoiceRupees: e.target.value })}
                    className="erp-input mt-1"
                  />
                </div>
                <div>
                  <label className="text-xs font-bold text-slate-700">Minimum Profit Margin % (Optional)</label>
                  <input
                    type="number"
                    min="0"
                    max="99"
                    step="0.5"
                    placeholder="Optional e.g. 5"
                    disabled={!canEditSettings}
                    value={settingsForm.minProfitMarginPercent}
                    onChange={(e) => setSettingsForm({ ...settingsForm, minProfitMarginPercent: e.target.value })}
                    className="erp-input mt-1"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2">
                <label className="flex items-center gap-2 p-2.5 rounded-lg border border-slate-200 text-xs font-semibold cursor-pointer">
                  <input
                    type="checkbox"
                    disabled={!canEditSettings}
                    checked={settingsForm.requireAdminApprovalAboveLimit}
                    onChange={(e) => setSettingsForm({ ...settingsForm, requireAdminApprovalAboveLimit: e.target.checked })}
                  />
                  Require Admin Approval Above Limit
                </label>
                <label className="flex items-center gap-2 p-2.5 rounded-lg border border-slate-200 text-xs font-semibold cursor-pointer">
                  <input
                    type="checkbox"
                    disabled={!canEditSettings}
                    checked={settingsForm.preventUnauthorizedBelowCost}
                    onChange={(e) => setSettingsForm({ ...settingsForm, preventUnauthorizedBelowCost: e.target.checked })}
                  />
                  Prevent Unauthorized Below-Cost Sales
                </label>
                <label className="flex items-center gap-2 p-2.5 rounded-lg border border-slate-200 text-xs font-semibold cursor-pointer">
                  <input
                    type="checkbox"
                    disabled={!canEditSettings}
                    checked={settingsForm.mandatoryDiscountReason}
                    onChange={(e) => setSettingsForm({ ...settingsForm, mandatoryDiscountReason: e.target.checked })}
                  />
                  Mandatory Discount Reason
                </label>
              </div>
            </div>

            {/* Staff-wise Overrides */}
            <div className="erp-card p-5 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-bold text-slate-900">Staff-Wise Discount Overrides</h3>
                  <p className="text-xs text-slate-500">Grant custom Cash %, Credit %, or per-invoice ₹ caps (or disable discounts) per staff user.</p>
                </div>
                {canEditSettings && (
                  <div className="flex items-center gap-2">
                    <select value={newStaffPick} onChange={(e) => setNewStaffPick(e.target.value)} className="erp-input text-xs w-56">
                      <option value="">-- Select Staff User --</option>
                      {staffUsers
                        .filter((u) => !settingsForm.staffOverrides.some((ov) => ov.userId === String(u._id || u.id)))
                        .map((u) => (
                          <option key={u._id || u.id} value={u._id || u.id}>
                            {u.name} ({u.role})
                          </option>
                        ))}
                    </select>
                    <button type="button" onClick={addStaffOverride} disabled={!newStaffPick} className="erp-btn-secondary text-xs">
                      <Plus size={13} /> Add Override
                    </button>
                  </div>
                )}
              </div>

              {settingsForm.staffOverrides.length === 0 ? (
                <p className="text-xs text-slate-500">No per-staff overrides configured; all staff inherit global defaults above.</p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="erp-table text-xs">
                    <thead>
                      <tr>
                        <th>Staff Member</th>
                        <th>Enabled</th>
                        <th>Cash Limit %</th>
                        <th>Credit Limit %</th>
                        <th>Max ₹ / Invoice</th>
                        <th>Remove</th>
                      </tr>
                    </thead>
                    <tbody>
                      {settingsForm.staffOverrides.map((ov, idx) => (
                        <tr key={ov.userId}>
                          <td className="font-semibold">{ov.staffName || ov.userId}</td>
                          <td>
                            <input
                              type="checkbox"
                              checked={ov.discountEnabled}
                              disabled={!canEditSettings}
                              onChange={(e) => {
                                const next = [...settingsForm.staffOverrides];
                                next[idx].discountEnabled = e.target.checked;
                                setSettingsForm({ ...settingsForm, staffOverrides: next });
                              }}
                            />
                          </td>
                          <td>
                            <input
                              type="number"
                              min="0"
                              max="100"
                              step="0.1"
                              disabled={!canEditSettings}
                              value={ov.cashDiscountLimitPercent}
                              onChange={(e) => {
                                const next = [...settingsForm.staffOverrides];
                                next[idx].cashDiscountLimitPercent = e.target.value;
                                setSettingsForm({ ...settingsForm, staffOverrides: next });
                              }}
                              className="erp-input w-24 text-xs"
                            />
                          </td>
                          <td>
                            <input
                              type="number"
                              min="0"
                              max="100"
                              step="0.1"
                              disabled={!canEditSettings}
                              value={ov.creditDiscountLimitPercent}
                              onChange={(e) => {
                                const next = [...settingsForm.staffOverrides];
                                next[idx].creditDiscountLimitPercent = e.target.value;
                                setSettingsForm({ ...settingsForm, staffOverrides: next });
                              }}
                              className="erp-input w-24 text-xs"
                            />
                          </td>
                          <td>
                            <input
                              type="number"
                              min="0"
                              step="1"
                              disabled={!canEditSettings}
                              value={ov.maxDiscountAmountPerInvoiceRupees}
                              onChange={(e) => {
                                const next = [...settingsForm.staffOverrides];
                                next[idx].maxDiscountAmountPerInvoiceRupees = e.target.value;
                                setSettingsForm({ ...settingsForm, staffOverrides: next });
                              }}
                              className="erp-input w-28 text-xs"
                            />
                          </td>
                          <td>
                            {canEditSettings && (
                              <button
                                type="button"
                                onClick={() =>
                                  setSettingsForm({
                                    ...settingsForm,
                                    staffOverrides: settingsForm.staffOverrides.filter((_, i) => i !== idx),
                                  })
                                }
                                className="text-rose-700 hover:underline p-1 cursor-pointer"
                              >
                                <Trash2 size={14} />
                              </button>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>

            {/* Restrictions */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              <div className="erp-card p-4 space-y-2">
                <h4 className="text-xs font-bold uppercase text-slate-700">Restricted Categories (Approval Always Required)</h4>
                <div className="flex flex-wrap gap-2">
                  {PRODUCT_CATEGORIES.map((cat) => {
                    const checked = settingsForm.restrictedCategories.includes(cat);
                    return (
                      <label key={cat} className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded border border-slate-200 text-xs cursor-pointer">
                        <input
                          type="checkbox"
                          checked={checked}
                          disabled={!canEditSettings}
                          onChange={(e) => {
                            setSettingsForm((p) => ({
                              ...p,
                              restrictedCategories: e.target.checked
                                ? [...p.restrictedCategories, cat]
                                : p.restrictedCategories.filter((c) => c !== cat),
                            }));
                          }}
                        />
                        {cat}
                      </label>
                    );
                  })}
                </div>
              </div>

              <div className="erp-card p-4 space-y-2">
                <h4 className="text-xs font-bold uppercase text-slate-700">Restricted Products ({settingsForm.restrictedProductIds.length} selected)</h4>
                <div className="max-h-40 overflow-y-auto border border-slate-200 rounded p-2 space-y-1">
                  {products.map((p) => {
                    const checked = settingsForm.restrictedProductIds.includes(String(p._id));
                    return (
                      <label key={p._id} className="flex items-center gap-2 text-xs cursor-pointer hover:bg-slate-50 px-1 py-0.5 rounded">
                        <input
                          type="checkbox"
                          checked={checked}
                          disabled={!canEditSettings}
                          onChange={(e) => {
                            setSettingsForm((prev) => ({
                              ...prev,
                              restrictedProductIds: e.target.checked
                                ? [...prev.restrictedProductIds, String(p._id)]
                                : prev.restrictedProductIds.filter((id) => id !== String(p._id)),
                            }));
                          }}
                        />
                        <span className="font-mono text-[11px] text-slate-500">{p.code}</span>
                        <span className="font-semibold">{p.name}</span>
                      </label>
                    );
                  })}
                </div>
              </div>
            </div>

            {canEditSettings && (
              <div className="flex justify-end">
                <button type="submit" disabled={saving} className="erp-btn-primary">
                  {saving ? 'Saving Discount Settings...' : 'Save Discount Governance Settings'}
                </button>
              </div>
            )}
          </form>
        )
      ) : tab === 'gst_profile' ? (
        !isFinancial ? (
          <ErpRestrictedPanel />
        ) : (
          <form onSubmit={handleSaveTaxProfile} className="erp-card p-5 space-y-4">
            <div className="border-b border-slate-200 pb-3">
              <h3 className="text-sm font-bold text-slate-900">Shop GSTIN &amp; Legal Invoice Print Header</h3>
              <p className="text-xs text-slate-500">
                Invoices print <strong>TAX INVOICE</strong> only when a verified 15-character Shop GSTIN is configured and GST &gt; ₹0. Leave GSTIN blank to print safely as <strong>RETAIL INVOICE / BILL OF SUPPLY</strong> without fabricating any GSTIN.
              </p>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              <div>
                <label className="text-xs font-bold text-slate-700">Shop Display Name *</label>
                <input required value={shopProfile.name} onChange={(e) => setShopProfile({ ...shopProfile, name: e.target.value })} className="erp-input mt-1" />
              </div>
              <div>
                <label className="text-xs font-bold text-slate-700">Registered Legal Entity Name</label>
                <input value={shopProfile.legalName} onChange={(e) => setShopProfile({ ...shopProfile, legalName: e.target.value })} className="erp-input mt-1" />
              </div>
              <div>
                <label className="text-xs font-bold text-slate-700">Shop GSTIN (15-char, Optional)</label>
                <input
                  value={shopProfile.gstin}
                  onChange={(e) => setShopProfile({ ...shopProfile, gstin: e.target.value.toUpperCase() })}
                  placeholder="Leave blank if unregistered"
                  className="erp-input mt-1 font-mono"
                />
              </div>
              <div>
                <label className="text-xs font-bold text-slate-700">State Code</label>
                <input value={shopProfile.stateCode} onChange={(e) => setShopProfile({ ...shopProfile, stateCode: e.target.value })} placeholder="e.g. 36" className="erp-input mt-1" />
              </div>
              <div>
                <label className="text-xs font-bold text-slate-700">Shop Phone</label>
                <input value={shopProfile.phoneNumber} onChange={(e) => setShopProfile({ ...shopProfile, phoneNumber: e.target.value })} className="erp-input mt-1" />
              </div>
              <div>
                <label className="text-xs font-bold text-slate-700">Shop Email</label>
                <input value={shopProfile.email} onChange={(e) => setShopProfile({ ...shopProfile, email: e.target.value })} className="erp-input mt-1" />
              </div>
              <div className="sm:col-span-2">
                <label className="text-xs font-bold text-slate-700">Address Line</label>
                <input value={shopProfile.line1} onChange={(e) => setShopProfile({ ...shopProfile, line1: e.target.value })} className="erp-input mt-1" />
              </div>
              <div>
                <label className="text-xs font-bold text-slate-700">City / State / Pincode</label>
                <div className="grid grid-cols-3 gap-1.5 mt-1">
                  <input value={shopProfile.city} onChange={(e) => setShopProfile({ ...shopProfile, city: e.target.value })} placeholder="City" className="erp-input text-xs" />
                  <input value={shopProfile.state} onChange={(e) => setShopProfile({ ...shopProfile, state: e.target.value })} placeholder="State" className="erp-input text-xs" />
                  <input value={shopProfile.pincode} onChange={(e) => setShopProfile({ ...shopProfile, pincode: e.target.value })} placeholder="PIN" className="erp-input text-xs" />
                </div>
              </div>
            </div>
            {canEditSettings && (
              <div className="flex justify-end pt-2">
                <button type="submit" disabled={saving} className="erp-btn-primary">
                  {saving ? 'Saving Profile...' : 'Save Shop Tax Profile'}
                </button>
              </div>
            )}
          </form>
        )
      ) : (
        <div className="erp-card overflow-x-auto">
          {auditLogs.length === 0 ? (
            <ErpEmptyState title="No Discount Settings Changes Recorded Yet" />
          ) : (
            <table className="erp-table text-xs">
              <thead>
                <tr>
                  <th>Date &amp; Time (IST)</th>
                  <th>Actor</th>
                  <th>Cash %</th>
                  <th>Credit %</th>
                  <th>Invoice Cap (₹)</th>
                  <th>Enabled</th>
                </tr>
              </thead>
              <tbody>
                {auditLogs.map((log: any) => (
                  <tr key={log._id}>
                    <td>{formatDateTimeIST(log.createdAt)}</td>
                    <td className="font-mono">{log.userId}</td>
                    <td>{log.after?.cashDiscountLimitPercent ?? '—'}%</td>
                    <td>{log.after?.creditDiscountLimitPercent ?? '—'}%</td>
                    <td>{log.after?.maxDiscountAmountPerInvoicePaise != null ? formatINRFromPair(log.after.maxDiscountAmountPerInvoicePaise) : '—'}</td>
                    <td>{log.after?.enableStaffAdditionalDiscount !== false ? 'Yes' : 'No'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      )}

      {/* Approve / Reject Decision Modal */}
      <ErpModal
        open={Boolean(decisionTarget)}
        onClose={() => setDecisionTarget(null)}
        title={decisionTarget?.action === 'approve' ? 'Approve Staff Discount Request' : 'Reject Staff Discount Request'}
        subtitle={decisionTarget ? `Request ${decisionTarget.item.requestNumber} · ${decisionTarget.item.staffName || decisionTarget.item.staffId}` : undefined}
        size="md"
      >
        {decisionTarget && (
          <form onSubmit={submitDecision} className="space-y-4">
            <div className="p-3 rounded-lg bg-slate-50 border border-slate-200 text-xs space-y-1">
              <p>Discount Requested: <strong>{formatINRFromPair(decisionTarget.item.totalAdditionalDiscountPaise)} ({decisionTarget.item.additionalDiscountPercent}%)</strong></p>
              <p>Final Payable: <strong>{formatINRFromPair(decisionTarget.item.finalPayablePaise)}</strong></p>
              <p>Staff Reason: <strong>{decisionTarget.item.discountReason}</strong></p>
              {isFinancial && decisionTarget.item.expectedProfitAfterDiscountPaise != null && (
                <p className={decisionTarget.item.expectedProfitAfterDiscountPaise < 0 ? 'text-rose-700 font-bold' : 'text-emerald-700 font-bold'}>
                  Post-Discount Profit: {formatINRFromPair(decisionTarget.item.expectedProfitAfterDiscountPaise)} ({decisionTarget.item.expectedMarginAfterDiscountPercent}%)
                </p>
              )}
            </div>
            <div>
              <label className="text-xs font-bold text-slate-700">
                {decisionTarget.action === 'approve' ? 'Approval Notes (Optional)' : 'Rejection Reason *'}
              </label>
              <textarea
                required={decisionTarget.action === 'reject'}
                rows={3}
                value={decisionNote}
                onChange={(e) => setDecisionNote(e.target.value)}
                placeholder={decisionTarget.action === 'approve' ? 'Optional approval note...' : 'Explain why this discount request is rejected...'}
                className="erp-input mt-1"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2 border-t border-slate-200">
              <button type="button" onClick={() => setDecisionTarget(null)} className="erp-btn-secondary">
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving}
                className={
                  decisionTarget.action === 'approve'
                    ? 'px-4 py-2 rounded-lg text-sm font-bold bg-emerald-700 text-white hover:bg-emerald-800 cursor-pointer'
                    : 'px-4 py-2 rounded-lg text-sm font-bold bg-rose-700 text-white hover:bg-rose-800 cursor-pointer'
                }
              >
                {saving ? 'Submitting...' : decisionTarget.action === 'approve' ? 'Confirm Approval' : 'Confirm Rejection'}
              </button>
            </div>
          </form>
        )}
      </ErpModal>
    </div>
  );
};
