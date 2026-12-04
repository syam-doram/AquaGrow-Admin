import React, { useCallback, useEffect, useState } from 'react';
import { Banknote, CheckCircle2, Plus, Printer, RefreshCw, Settings2, Wallet } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import {
  ErpEmptyState,
  ErpErrorBanner,
  ErpKpiCard,
  ErpLoadingState,
  ErpModal,
  ErpPageHeader,
  ErpPrintLetterhead,
  ErpRestrictedPanel,
  ErpStatusBadge,
  ErpSuccessBanner,
} from '../components/ErpUi';
import { useErpI18n } from '../i18n/erpLabels';
import { hasErpPermission, isFinancialRole } from '../rbac/erpPermissions';
import { shopErpApi } from '../services/shopErpApi';
import { formatDateDMY, formatErpError, formatINR, generateIdempotencyKey, getIstDateKey } from '../utils/formatters';

export const ErpPayrollPage: React.FC = () => {
  const { user } = useAuth();
  const { t } = useErpI18n();
  const isFinancial = isFinancialRole(user?.role, user?.backendRole);
  const canView = isFinancial && hasErpPermission(user?.role, 'payroll:view', user?.backendRole);
  const canManage = isFinancial && hasErpPermission(user?.role, 'payroll:manage', user?.backendRole);

  const [tab, setTab] = useState<'payroll' | 'profiles' | 'advances'>('payroll');
  const [month, setMonth] = useState(() => getIstDateKey().slice(0, 7));
  const [payrollData, setPayrollData] = useState<any>(null);
  const [profileData, setProfileData] = useState<any>(null);
  const [advances, setAdvances] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  // Salary Policy Modal
  const [policyOpen, setPolicyOpen] = useState(false);
  const [policyForm, setPolicyForm] = useState({
    staffId: '',
    monthlySalary: '',
    salaryPolicy: 'actual_month_days',
    customMonthDays: '26',
    halfDayFactor: '0.5',
    weeklyHolidayPaid: true,
    bankSummary: '',
    notes: '',
  });

  // Advance Modal
  const [advOpen, setAdvOpen] = useState(false);
  const [advKey, setAdvKey] = useState('');
  const [advForm, setAdvForm] = useState({
    staffId: '',
    amount: '',
    dateKey: getIstDateKey(),
    paymentMethod: 'Cash' as 'Cash' | 'UPI' | 'Bank' | 'Cheque',
    referenceNumber: '',
    notes: '',
  });

  // Generate Payroll Modal
  const [genOpen, setGenOpen] = useState(false);
  const [genKey, setGenKey] = useState('');
  const [genForm, setGenForm] = useState({
    staffId: '',
    bonus: '0',
    incentives: '0',
    otherDeductions: '0',
    notes: '',
  });

  // Payment Modal & Slip
  const [payTarget, setPayTarget] = useState<any>(null);
  const [payKey, setPayKey] = useState('');
  const [payAmount, setPayAmount] = useState('');
  const [payMethod, setPayMethod] = useState<'Cash' | 'UPI' | 'Bank' | 'Cheque'>('Bank');
  const [payRef, setPayRef] = useState('');
  const [slipData, setSlipData] = useState<any>(null);

  const loadAll = useCallback(async () => {
    if (!canView) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const [pRes, profRes, advRes] = await Promise.all([
        shopErpApi.listPayrollRecords({ month }),
        shopErpApi.listSalaryProfiles(),
        shopErpApi.listSalaryAdvances({}),
      ]);
      setPayrollData(pRes);
      setProfileData(profRes);
      setAdvances(advRes?.advances || []);
      const defaultStaffId = profRes?.staffUsers?.[0]?._id || '';
      if (defaultStaffId && !policyForm.staffId) {
        setPolicyForm((f) => ({ ...f, staffId: defaultStaffId }));
        setAdvForm((f) => ({ ...f, staffId: defaultStaffId }));
        setGenForm((f) => ({ ...f, staffId: defaultStaffId }));
      }
    } catch (err) {
      setError(formatErpError(err));
    } finally {
      setLoading(false);
    }
  }, [canView, month]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  if (!canView) {
    return (
      <div className="space-y-5">
        <ErpPageHeader title={t('pay.title')} subtitle={t('pay.subtitle')} />
        <ErpRestrictedPanel title="Payroll & Salary Compensation Restricted" description={t('common.restrictedFinancial')} />
      </div>
    );
  }

  const handleSavePolicy = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving || !policyForm.staffId) return;
    setSaving(true);
    setError(null);
    try {
      await shopErpApi.saveSalaryProfile({
        staffId: policyForm.staffId,
        monthlySalary: Number(policyForm.monthlySalary),
        salaryPolicy: policyForm.salaryPolicy,
        ...(policyForm.salaryPolicy === 'custom_days' ? { customMonthDays: Number(policyForm.customMonthDays) } : {}),
        halfDayFactor: Number(policyForm.halfDayFactor || 0.5),
        weeklyHolidayPaid: policyForm.weeklyHolidayPaid,
        bankSummary: policyForm.bankSummary.trim() || undefined,
        notes: policyForm.notes.trim() || undefined,
      });
      setPolicyOpen(false);
      setSuccess('Staff salary policy saved.');
      await loadAll();
    } catch (err) {
      setError(formatErpError(err));
    } finally {
      setSaving(false);
    }
  };

  const handleIssueAdvance = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving || !advForm.staffId) return;
    setSaving(true);
    setError(null);
    try {
      await shopErpApi.recordSalaryAdvance(
        {
          staffId: advForm.staffId,
          amount: Number(advForm.amount),
          dateKey: advForm.dateKey,
          paymentMethod: advForm.paymentMethod,
          referenceNumber: advForm.referenceNumber.trim() || undefined,
          notes: advForm.notes.trim() || undefined,
        },
        advKey
      );
      setAdvOpen(false);
      setAdvForm((f) => ({ ...f, amount: '', referenceNumber: '', notes: '' }));
      setSuccess('Salary advance issued cleanly.');
      await loadAll();
    } catch (err) {
      setError(formatErpError(err));
    } finally {
      setSaving(false);
    }
  };

  const handleGeneratePayroll = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving || !genForm.staffId) return;
    setSaving(true);
    setError(null);
    try {
      await shopErpApi.generatePayroll(
        {
          staffId: genForm.staffId,
          monthKey: month,
          bonus: Number(genForm.bonus || 0),
          incentives: Number(genForm.incentives || 0),
          otherDeductions: Number(genForm.otherDeductions || 0),
          notes: genForm.notes.trim() || undefined,
        },
        genKey
      );
      setGenOpen(false);
      setSuccess(`Monthly payroll generated for ${month} cleanly.`);
      await loadAll();
    } catch (err) {
      setError(formatErpError(err));
    } finally {
      setSaving(false);
    }
  };

  const handleApprovePayroll = async (id: string) => {
    try {
      await shopErpApi.approvePayroll(id);
      setSuccess('Payroll approved for disbursement.');
      await loadAll();
    } catch (err) {
      setError(formatErpError(err));
    }
  };

  const handleRecordPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!payTarget || saving) return;
    setSaving(true);
    setError(null);
    try {
      await shopErpApi.recordPayrollPayment(
        payTarget._id,
        {
          amount: Number(payAmount),
          paymentMethod: payMethod,
          referenceNumber: payRef.trim() || undefined,
        },
        payKey
      );
      setPayTarget(null);
      setPayAmount('');
      setPayRef('');
      setSuccess('Salary payout recorded.');
      await loadAll();
    } catch (err) {
      setError(formatErpError(err));
    } finally {
      setSaving(false);
    }
  };

  const openSlip = async (id: string) => {
    try {
      const s = await shopErpApi.getPayrollSlip(id);
      setSlipData(s);
    } catch (err) {
      setError(formatErpError(err));
    }
  };

  const summary = payrollData?.summary || {};
  const records: any[] = payrollData?.records || [];
  const profiles: any[] = profileData?.profiles || [];
  const staffUsers: any[] = profileData?.staffUsers || [];

  return (
    <div className="space-y-5">
      <ErpPageHeader
        title={t('pay.title')}
        subtitle={t('pay.subtitle')}
        badge="Confidential Financial"
        breadcrumbs={[{ label: 'KAKATIYA AQUA NEEDS' }, { label: t('nav.payroll') }]}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <input type="month" value={month} onChange={(e) => setMonth(e.target.value)} className="erp-input w-auto text-xs" />
            {canManage && (
              <>
                <button type="button" onClick={() => setPolicyOpen(true)} className="erp-btn-secondary text-xs">
                  <Settings2 size={14} /> {t('pay.profileBtn')}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setAdvKey(generateIdempotencyKey('adv'));
                    setAdvOpen(true);
                  }}
                  className="erp-btn-secondary text-xs"
                >
                  <Wallet size={14} /> {t('pay.advanceBtn')}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setGenKey(generateIdempotencyKey('pay'));
                    setGenOpen(true);
                  }}
                  className="erp-btn-primary text-xs"
                >
                  <Plus size={14} /> {t('pay.generateBtn')}
                </button>
              </>
            )}
            <button type="button" onClick={() => void loadAll()} className="erp-btn-secondary text-xs">
              <RefreshCw size={14} /> {t('common.refresh')}
            </button>
          </div>
        }
      />

      {error && <ErpErrorBanner message={error} onRetry={() => void loadAll()} onDismiss={() => setError(null)} />}
      {success && <ErpSuccessBanner message={success} onDismiss={() => setSuccess(null)} />}

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        <ErpKpiCard label="Net Payable Payroll" value={formatINR(Number(summary.totalAccruedPaise || 0) / 100)} sublabel={month} icon={<Banknote size={18} />} tone="royal" />
        <ErpKpiCard label="Salaries Disbursed" value={formatINR(Number(summary.totalPaidPaise || 0) / 100)} tone="emerald" />
        <ErpKpiCard label="Pending Salary Liability" value={formatINR(Number(summary.totalPendingPaise || 0) / 100)} tone="amber" />
        <ErpKpiCard label="Advances Recovered" value={formatINR(Number(summary.totalAdvanceRecoveredPaise || 0) / 100)} tone="slate" />
      </div>

      <div className="flex flex-wrap gap-2">
        <button type="button" onClick={() => setTab('payroll')} className={tab === 'payroll' ? 'erp-btn-primary text-xs py-1.5' : 'erp-btn-secondary text-xs py-1.5'}>
          Monthly Payroll ({records.length})
        </button>
        <button type="button" onClick={() => setTab('profiles')} className={tab === 'profiles' ? 'erp-btn-primary text-xs py-1.5' : 'erp-btn-secondary text-xs py-1.5'}>
          Salary Policies ({profiles.length})
        </button>
        <button type="button" onClick={() => setTab('advances')} className={tab === 'advances' ? 'erp-btn-primary text-xs py-1.5' : 'erp-btn-secondary text-xs py-1.5'}>
          Salary Advances ({advances.length})
        </button>
      </div>

      {loading ? (
        <ErpLoadingState message={t('common.loading')} />
      ) : tab === 'payroll' ? (
        records.length === 0 ? (
          <ErpEmptyState title={t('common.empty')} description="Configure salary policy and generate monthly payroll from attendance." />
        ) : (
          <div className="erp-card overflow-x-auto">
            <table className="erp-table">
              <thead>
                <tr>
                  <th>Payroll #</th>
                  <th>Staff</th>
                  <th>Policy / Days</th>
                  <th>Gross</th>
                  <th>Advance Ded.</th>
                  <th>Net Payable</th>
                  <th>Paid / Pending</th>
                  <th>Status</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {records.map((r: any) => (
                  <tr key={r._id}>
                    <td className="font-mono text-xs">{r.payrollNumber}</td>
                    <td>
                      <p className="font-semibold">{r.staffName}</p>
                      <p className="text-[11px] font-mono text-slate-500">{r.monthKey}</p>
                    </td>
                    <td className="text-xs">
                      <p className="font-mono">{r.salaryPolicy}</p>
                      <p className="text-[11px] text-slate-500">{r.payableDays} / {r.denominatorDays} days</p>
                    </td>
                    <td className="text-xs font-semibold">{formatINR(Number(r.grossCompensationPaise || 0) / 100)}</td>
                    <td className="text-xs text-rose-700">{formatINR(Number(r.advanceDeductedPaise || 0) / 100)}</td>
                    <td className="font-bold text-slate-900">{formatINR(Number(r.netPayablePaise || 0) / 100)}</td>
                    <td className="text-xs">
                      <p className="text-emerald-700">Paid: {formatINR(Number(r.paidAmountPaise || 0) / 100)}</p>
                      <p className="text-amber-800 font-semibold">Bal: {formatINR(Number(r.pendingBalancePaise || 0) / 100)}</p>
                    </td>
                    <td><ErpStatusBadge status={r.status} label={t(`status.${r.status}`)} /></td>
                    <td className="space-x-2 whitespace-nowrap text-xs">
                      {canManage && r.status === 'draft' && (
                        <button type="button" onClick={() => void handleApprovePayroll(r._id)} className="font-semibold text-emerald-700 hover:underline cursor-pointer">
                          <CheckCircle2 size={13} className="inline" /> {t('common.approve')}
                        </button>
                      )}
                      {canManage && (r.status === 'approved' || r.status === 'partially_paid') && Number(r.pendingBalancePaise || 0) > 0 && (
                        <button
                          type="button"
                          onClick={() => {
                            setPayTarget(r);
                            setPayAmount(String(Number(r.pendingBalancePaise || 0) / 100));
                            setPayKey(generateIdempotencyKey('spay'));
                          }}
                          className="font-semibold text-blue-700 hover:underline cursor-pointer"
                        >
                          Pay Salary
                        </button>
                      )}
                      <button type="button" onClick={() => void openSlip(r._id)} className="font-semibold text-slate-700 hover:underline cursor-pointer">
                        <Printer size={13} className="inline" /> Slip
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )
      ) : tab === 'profiles' ? (
        profiles.length === 0 ? (
          <ErpEmptyState title="No salary policies configured yet" description="Click Configure Salary Policy to assign base salary & calculation basis." />
        ) : (
          <div className="erp-card overflow-x-auto">
            <table className="erp-table">
              <thead>
                <tr>
                  <th>Staff</th>
                  <th>Monthly Salary</th>
                  <th>Policy</th>
                  <th>Half-Day / Weekly Holiday</th>
                  <th>Effective From</th>
                </tr>
              </thead>
              <tbody>
                {profiles.map((p: any) => (
                  <tr key={p._id}>
                    <td className="font-semibold">{p.staffName} <span className="text-[11px] font-mono text-slate-500">({p.staffRole})</span></td>
                    <td className="font-bold text-slate-900">{formatINR(Number(p.monthlySalaryPaise || 0) / 100)}</td>
                    <td className="font-mono text-xs">{p.salaryPolicy}{p.customMonthDays ? ` (${p.customMonthDays}d)` : ''}</td>
                    <td className="text-xs">Half-day x{p.halfDayFactor} • Holiday paid: {p.weeklyHolidayPaid !== false ? 'Yes' : 'No'}</td>
                    <td className="text-xs">{p.effectiveFrom}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )
      ) : (
        <div className="erp-card overflow-x-auto">
          <table className="erp-table">
            <thead>
              <tr>
                <th>Advance #</th>
                <th>IST Date</th>
                <th>Staff</th>
                <th>Amount</th>
                <th>Remaining Recovery</th>
                <th>Method</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              {advances.map((a: any) => (
                <tr key={a._id}>
                  <td className="font-mono text-xs">{a.advanceNumber}</td>
                  <td className="text-xs">{formatDateDMY(a.dateKey)}</td>
                  <td className="font-semibold">{a.staffName}</td>
                  <td className="font-bold">{formatINR(Number(a.amountPaise || 0) / 100)}</td>
                  <td className="font-semibold text-amber-800">{formatINR(Number(a.remainingPaise || 0) / 100)}</td>
                  <td className="text-xs">{a.paymentMethod}</td>
                  <td><ErpStatusBadge status={a.status} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Salary Policy Modal */}
      <ErpModal open={policyOpen} onClose={() => setPolicyOpen(false)} title={t('pay.profileBtn')} size="md">
        <form onSubmit={handleSavePolicy} className="space-y-3 text-xs">
          <div>
            <label className="block font-semibold mb-1">Staff Member *</label>
            <select required value={policyForm.staffId} onChange={(e) => setPolicyForm({ ...policyForm, staffId: e.target.value })} className="erp-input">
              {staffUsers.map((s) => <option key={s._id} value={s._id}>{s.name} ({s.role})</option>)}
            </select>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block font-semibold mb-1">Monthly Base Salary (₹) *</label>
              <input required type="number" min="1" step="0.01" value={policyForm.monthlySalary} onChange={(e) => setPolicyForm({ ...policyForm, monthlySalary: e.target.value })} className="erp-input" />
            </div>
            <div>
              <label className="block font-semibold mb-1">{t('pay.policy')} *</label>
              <select value={policyForm.salaryPolicy} onChange={(e) => setPolicyForm({ ...policyForm, salaryPolicy: e.target.value })} className="erp-input">
                <option value="actual_month_days">{t('pay.policyActual')}</option>
                <option value="working_days_excluding_holidays">{t('pay.policyWorkingExclHolidays')}</option>
                <option value="fixed_30_days">{t('pay.policyFixed30')}</option>
                <option value="custom_days">{t('pay.policyCustom')}</option>
              </select>
            </div>
          </div>
          {policyForm.salaryPolicy === 'custom_days' && (
            <div>
              <label className="block font-semibold mb-1">Custom Denominator Days (1-31) *</label>
              <input required type="number" min="1" max="31" value={policyForm.customMonthDays} onChange={(e) => setPolicyForm({ ...policyForm, customMonthDays: e.target.value })} className="erp-input" />
            </div>
          )}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block font-semibold mb-1">Half-Day Weight</label>
              <input type="number" step="0.1" min="0.1" max="1" value={policyForm.halfDayFactor} onChange={(e) => setPolicyForm({ ...policyForm, halfDayFactor: e.target.value })} className="erp-input" />
            </div>
            <label className="flex items-center gap-2 pt-5 cursor-pointer">
              <input type="checkbox" checked={policyForm.weeklyHolidayPaid} onChange={(e) => setPolicyForm({ ...policyForm, weeklyHolidayPaid: e.target.checked })} />
              <span>Paid Weekly Holidays</span>
            </label>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setPolicyOpen(false)} className="erp-btn-secondary">{t('common.cancel')}</button>
            <button type="submit" disabled={saving} className="erp-btn-primary">{saving ? 'Saving...' : t('common.save')}</button>
          </div>
        </form>
      </ErpModal>

      {/* Issue Advance Modal */}
      <ErpModal open={advOpen} onClose={() => setAdvOpen(false)} title={t('pay.advanceBtn')} size="md">
        <form onSubmit={handleIssueAdvance} className="space-y-3 text-xs">
          <div>
            <label className="block font-semibold mb-1">Staff Member *</label>
            <select required value={advForm.staffId} onChange={(e) => setAdvForm({ ...advForm, staffId: e.target.value })} className="erp-input">
              {staffUsers.map((s) => <option key={s._id} value={s._id}>{s.name}</option>)}
            </select>
          </div>
          <div className="grid grid-cols-3 gap-2">
            <div>
              <label className="block font-semibold mb-1">Amount (₹) *</label>
              <input required type="number" min="1" value={advForm.amount} onChange={(e) => setAdvForm({ ...advForm, amount: e.target.value })} className="erp-input" />
            </div>
            <div>
              <label className="block font-semibold mb-1">IST Date *</label>
              <input required type="date" value={advForm.dateKey} onChange={(e) => setAdvForm({ ...advForm, dateKey: e.target.value })} className="erp-input" />
            </div>
            <div>
              <label className="block font-semibold mb-1">Method</label>
              <select value={advForm.paymentMethod} onChange={(e) => setAdvForm({ ...advForm, paymentMethod: e.target.value as any })} className="erp-input">
                <option value="Cash">Cash</option>
                <option value="UPI">UPI</option>
                <option value="Bank">Bank</option>
              </select>
            </div>
          </div>
          <div>
            <label className="block font-semibold mb-1">Notes</label>
            <input value={advForm.notes} onChange={(e) => setAdvForm({ ...advForm, notes: e.target.value })} className="erp-input" />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setAdvOpen(false)} className="erp-btn-secondary">{t('common.cancel')}</button>
            <button type="submit" disabled={saving} className="erp-btn-primary">{saving ? 'Saving...' : t('common.save')}</button>
          </div>
        </form>
      </ErpModal>

      {/* Generate Payroll Modal */}
      <ErpModal open={genOpen} onClose={() => setGenOpen(false)} title={`${t('pay.generateBtn')} — ${month}`} size="md">
        <form onSubmit={handleGeneratePayroll} className="space-y-3 text-xs">
          <div>
            <label className="block font-semibold mb-1">Staff Member *</label>
            <select required value={genForm.staffId} onChange={(e) => setGenForm({ ...genForm, staffId: e.target.value })} className="erp-input">
              {staffUsers.map((s) => <option key={s._id} value={s._id}>{s.name}</option>)}
            </select>
          </div>
          <div className="grid grid-cols-3 gap-2">
            <div><label className="block font-semibold mb-1">Bonus (₹)</label><input type="number" min="0" value={genForm.bonus} onChange={(e) => setGenForm({ ...genForm, bonus: e.target.value })} className="erp-input" /></div>
            <div><label className="block font-semibold mb-1">Incentives (₹)</label><input type="number" min="0" value={genForm.incentives} onChange={(e) => setGenForm({ ...genForm, incentives: e.target.value })} className="erp-input" /></div>
            <div><label className="block font-semibold mb-1">Other Deductions (₹)</label><input type="number" min="0" value={genForm.otherDeductions} onChange={(e) => setGenForm({ ...genForm, otherDeductions: e.target.value })} className="erp-input" /></div>
          </div>
          <p className="text-[11px] text-slate-500">Pending salary advances for this staff member are recovered atomically up to gross earnings.</p>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setGenOpen(false)} className="erp-btn-secondary">{t('common.cancel')}</button>
            <button type="submit" disabled={saving} className="erp-btn-primary">{saving ? 'Generating...' : t('pay.generateBtn')}</button>
          </div>
        </form>
      </ErpModal>

      {/* Payout Modal */}
      <ErpModal open={Boolean(payTarget)} onClose={() => setPayTarget(null)} title={`${t('pay.recordPaymentBtn')} — ${payTarget?.payrollNumber || ''}`} size="md">
        <form onSubmit={handleRecordPayment} className="space-y-3 text-xs">
          <p>Pending Balance: <strong>{formatINR(Number(payTarget?.pendingBalancePaise || 0) / 100)}</strong> (supports partial payments; prevents overpayment)</p>
          <div className="grid grid-cols-2 gap-3">
            <div><label className="block font-semibold mb-1">Payout Amount (₹) *</label><input required type="number" min="1" step="0.01" value={payAmount} onChange={(e) => setPayAmount(e.target.value)} className="erp-input" /></div>
            <div><label className="block font-semibold mb-1">Method *</label><select value={payMethod} onChange={(e) => setPayMethod(e.target.value as any)} className="erp-input"><option value="Bank">Bank</option><option value="UPI">UPI</option><option value="Cash">Cash</option><option value="Cheque">Cheque</option></select></div>
          </div>
          <div><label className="block font-semibold mb-1">UTR / Reference</label><input value={payRef} onChange={(e) => setPayRef(e.target.value)} className="erp-input" /></div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setPayTarget(null)} className="erp-btn-secondary">{t('common.cancel')}</button>
            <button type="submit" disabled={saving} className="erp-btn-primary">{saving ? 'Posting...' : t('common.confirm')}</button>
          </div>
        </form>
      </ErpModal>

      {/* Printable Salary Slip Modal */}
      <ErpModal open={Boolean(slipData)} onClose={() => setSlipData(null)} title={t('pay.salarySlip')} size="lg">
        {slipData && (
          <ErpPrintLetterhead
            documentTitle="STAFF SALARY SLIP"
            documentNumber={slipData.payroll?.payrollNumber}
            generatedAt={slipData.generatedAt}
          >
            <div className="space-y-4 text-xs">
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 p-3 rounded border bg-slate-50">
                <div><span className="text-slate-500">Staff:</span><strong className="block">{slipData.payroll?.staffName}</strong></div>
                <div><span className="text-slate-500">Month:</span><strong className="block">{slipData.payroll?.monthKey}</strong></div>
                <div><span className="text-slate-500">Policy:</span><strong className="block font-mono">{slipData.payroll?.salaryPolicy} ({slipData.payroll?.payableDays}/{slipData.payroll?.denominatorDays}d)</strong></div>
                <div><span className="text-slate-500">Status:</span><strong className="block uppercase">{slipData.payroll?.status}</strong></div>
              </div>
              <table className="erp-table">
                <tbody>
                  <tr><td>Base Monthly Salary</td><td className="text-right font-semibold">{formatINR(Number(slipData.payroll?.monthlySalaryPaise || 0) / 100)}</td></tr>
                  <tr><td>Earned Basic Pay</td><td className="text-right">{formatINR(Number(slipData.payroll?.baseEarnedPaise || 0) / 100)}</td></tr>
                  <tr><td>Bonus & Incentives</td><td className="text-right">{formatINR((Number(slipData.payroll?.bonusPaise || 0) + Number(slipData.payroll?.incentivesPaise || 0)) / 100)}</td></tr>
                  <tr><td>Other Deductions</td><td className="text-right text-rose-700">-{formatINR(Number(slipData.payroll?.otherDeductionsPaise || 0) / 100)}</td></tr>
                  <tr><td>Advance Recovery Deducted</td><td className="text-right text-rose-700">-{formatINR(Number(slipData.payroll?.advanceDeductedPaise || 0) / 100)}</td></tr>
                  <tr className="bg-blue-50 font-bold"><td>Net Payable Salary</td><td className="text-right">{formatINR(Number(slipData.payroll?.netPayablePaise || 0) / 100)}</td></tr>
                  <tr><td>Paid to Date</td><td className="text-right text-emerald-700">{formatINR(Number(slipData.payroll?.paidAmountPaise || 0) / 100)}</td></tr>
                  <tr className="font-bold"><td>Pending Balance</td><td className="text-right text-amber-800">{formatINR(Number(slipData.payroll?.pendingBalancePaise || 0) / 100)}</td></tr>
                </tbody>
              </table>
              {(slipData.payments || []).length > 0 && (
                <div>
                  <p className="font-bold mb-1">Disbursement History</p>
                  <table className="erp-table">
                    <thead><tr><th>Payment #</th><th>Date</th><th>Method</th><th>Ref</th><th>Amount</th></tr></thead>
                    <tbody>
                      {slipData.payments.map((p: any) => (
                        <tr key={p._id}>
                          <td className="font-mono">{p.paymentNumber}</td>
                          <td>{p.dateKey}</td>
                          <td>{p.paymentMethod}</td>
                          <td>{p.referenceNumber || '—'}</td>
                          <td className="font-bold">{formatINR(Number(p.amountPaise || 0) / 100)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </ErpPrintLetterhead>
        )}
      </ErpModal>
    </div>
  );
};
