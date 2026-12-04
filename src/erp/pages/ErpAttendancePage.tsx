import React, { useCallback, useEffect, useState } from 'react';
import { Calendar, CheckCircle2, Clock, Plus, RefreshCw, UserCheck, XCircle } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import {
  ErpEmptyState,
  ErpErrorBanner,
  ErpKpiCard,
  ErpLoadingState,
  ErpModal,
  ErpPageHeader,
  ErpStatusBadge,
  ErpSuccessBanner,
} from '../components/ErpUi';
import { useErpI18n } from '../i18n/erpLabels';
import { hasErpPermission } from '../rbac/erpPermissions';
import { shopErpApi } from '../services/shopErpApi';
import { formatDateDMY, formatErpError, getIstDateKey } from '../utils/formatters';

export const ErpAttendancePage: React.FC = () => {
  const { user } = useAuth();
  const { t } = useErpI18n();
  const canManage = hasErpPermission(user?.role, 'attendance:manage', user?.backendRole);

  const [tab, setTab] = useState<'summary' | 'logs' | 'leaves'>('summary');
  const [month, setMonth] = useState(() => getIstDateKey().slice(0, 7));
  const [staffFilter, setStaffFilter] = useState('');
  const [summaryData, setSummaryData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  // Mark Attendance Modal
  const [markOpen, setMarkOpen] = useState(false);
  const [markForm, setMarkForm] = useState({
    staffId: '',
    dateKey: getIstDateKey(),
    status: 'present',
    workingHours: '8',
    notes: '',
  });

  // Correct Attendance Modal
  const [correctTarget, setCorrectTarget] = useState<any>(null);
  const [correctForm, setCorrectForm] = useState({
    status: 'present',
    workingHours: '8',
    reason: '',
    notes: '',
  });

  // Leave Request Modal
  const [leaveOpen, setLeaveOpen] = useState(false);
  const [leaveForm, setLeaveForm] = useState({
    staffId: '',
    fromDateKey: getIstDateKey(),
    toDateKey: getIstDateKey(),
    leaveType: 'paid_leave' as 'paid_leave' | 'unpaid_leave' | 'weekly_holiday',
    reason: '',
  });

  const loadAll = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await shopErpApi.getAttendanceSummary({
        month,
        staffId: staffFilter || undefined,
      });
      setSummaryData(res);
      if (!markForm.staffId && res?.staffSummaries?.[0]?.staffId) {
        setMarkForm((f) => ({ ...f, staffId: res.staffSummaries[0].staffId }));
        setLeaveForm((f) => ({ ...f, staffId: res.staffSummaries[0].staffId }));
      }
    } catch (err) {
      setError(formatErpError(err));
    } finally {
      setLoading(false);
    }
  }, [month, staffFilter]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const handleMarkAttendance = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving || !markForm.staffId) return;
    setSaving(true);
    setError(null);
    try {
      await shopErpApi.markAttendance({
        staffId: markForm.staffId,
        dateKey: markForm.dateKey,
        status: markForm.status,
        workingHours: Number(markForm.workingHours || 0),
        notes: markForm.notes.trim() || undefined,
      });
      setMarkOpen(false);
      setSuccess('Attendance recorded cleanly.');
      await loadAll();
    } catch (err) {
      setError(formatErpError(err));
    } finally {
      setSaving(false);
    }
  };

  const handleCorrectAttendance = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!correctTarget || !correctForm.reason.trim() || saving) return;
    setSaving(true);
    setError(null);
    try {
      await shopErpApi.correctAttendance(correctTarget._id, {
        status: correctForm.status,
        workingHours: Number(correctForm.workingHours || 0),
        reason: correctForm.reason.trim(),
        notes: correctForm.notes.trim() || undefined,
      });
      setCorrectTarget(null);
      setCorrectForm({ status: 'present', workingHours: '8', reason: '', notes: '' });
      setSuccess('Attendance corrected with audit reason.');
      await loadAll();
    } catch (err) {
      setError(formatErpError(err));
    } finally {
      setSaving(false);
    }
  };

  const handleCreateLeave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!leaveForm.staffId || !leaveForm.reason.trim() || saving) return;
    setSaving(true);
    setError(null);
    try {
      await shopErpApi.createLeaveRequest({
        staffId: leaveForm.staffId,
        fromDateKey: leaveForm.fromDateKey,
        toDateKey: leaveForm.toDateKey,
        leaveType: leaveForm.leaveType,
        reason: leaveForm.reason.trim(),
      });
      setLeaveOpen(false);
      setLeaveForm((f) => ({ ...f, reason: '' }));
      setSuccess('Leave request submitted.');
      await loadAll();
    } catch (err) {
      setError(formatErpError(err));
    } finally {
      setSaving(false);
    }
  };

  const handleReviewLeave = async (leaveId: string, approve: boolean) => {
    const notes = approve ? 'Approved' : window.prompt('Enter rejection reason:');
    if (!approve && (!notes || !notes.trim())) return;
    try {
      await shopErpApi.reviewLeaveRequest(leaveId, { approve, reviewNotes: notes || undefined });
      setSuccess(approve ? 'Leave approved & synced to IST attendance calendar.' : 'Leave request rejected.');
      await loadAll();
    } catch (err) {
      setError(formatErpError(err));
    }
  };

  const staffSummaries: any[] = summaryData?.staffSummaries || [];
  const records: any[] = summaryData?.records || [];
  const leaves: any[] = summaryData?.leaveRequests || [];

  const totals = staffSummaries.reduce(
    (acc, s) => {
      acc.present += Number(s.presentDays || 0);
      acc.half += Number(s.halfDays || 0);
      acc.absent += Number(s.absentDays || 0);
      acc.leave += Number(s.paidLeaveDays || 0) + Number(s.unpaidLeaveDays || 0);
      return acc;
    },
    { present: 0, half: 0, absent: 0, leave: 0 }
  );

  return (
    <div className="space-y-5">
      <ErpPageHeader
        title={t('att.title')}
        subtitle={t('att.subtitle')}
        badge="IST Shift & Leave"
        breadcrumbs={[{ label: 'KAKATIYA AQUA NEEDS' }, { label: t('nav.attendance') }]}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <input type="month" value={month} onChange={(e) => setMonth(e.target.value)} className="erp-input w-auto text-xs" />
            {canManage && (
              <>
                <button type="button" onClick={() => setLeaveOpen(true)} className="erp-btn-secondary text-xs">
                  <Calendar size={14} /> {t('att.leaveBtn')}
                </button>
                <button type="button" onClick={() => setMarkOpen(true)} className="erp-btn-primary text-xs">
                  <Plus size={14} /> {t('att.markBtn')}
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
        <ErpKpiCard label="Total Present Days" value={totals.present} sublabel={month} icon={<UserCheck size={18} />} tone="emerald" />
        <ErpKpiCard label="Half Days" value={totals.half} icon={<Clock size={18} />} tone="amber" />
        <ErpKpiCard label="Absent Days" value={totals.absent} tone="rose" />
        <ErpKpiCard label="Leaves / Holidays Synced" value={totals.leave} sublabel={`${leaves.filter((l) => l.status === 'pending').length} pending approval`} tone="royal" />
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={() => setTab('summary')} className={tab === 'summary' ? 'erp-btn-primary text-xs py-1.5' : 'erp-btn-secondary text-xs py-1.5'}>
            Staff Monthly Summary ({staffSummaries.length})
          </button>
          <button type="button" onClick={() => setTab('logs')} className={tab === 'logs' ? 'erp-btn-primary text-xs py-1.5' : 'erp-btn-secondary text-xs py-1.5'}>
            Daily Logs ({records.length})
          </button>
          <button type="button" onClick={() => setTab('leaves')} className={tab === 'leaves' ? 'erp-btn-primary text-xs py-1.5' : 'erp-btn-secondary text-xs py-1.5'}>
            Leave Requests ({leaves.length})
          </button>
        </div>

        <select value={staffFilter} onChange={(e) => setStaffFilter(e.target.value)} className="erp-input w-auto text-xs">
          <option value="">All Staff Members</option>
          {staffSummaries.map((s) => (
            <option key={s.staffId} value={s.staffId}>{s.staffName} ({s.staffRole})</option>
          ))}
        </select>
      </div>

      {loading ? (
        <ErpLoadingState message={t('common.loading')} />
      ) : tab === 'summary' ? (
        staffSummaries.length === 0 ? (
          <ErpEmptyState title={t('common.empty')} description="No active shop staff members found." />
        ) : (
          <div className="erp-card overflow-x-auto">
            <table className="erp-table">
              <thead>
                <tr>
                  <th>Staff Name</th>
                  <th>Role</th>
                  <th>Present</th>
                  <th>Half Day</th>
                  <th>Absent</th>
                  <th>Paid Leave</th>
                  <th>Unpaid Leave</th>
                  <th>Weekly Holiday</th>
                  <th>Hours</th>
                </tr>
              </thead>
              <tbody>
                {staffSummaries.map((s) => (
                  <tr key={s.staffId}>
                    <td className="font-semibold text-slate-900">{s.staffName}</td>
                    <td className="font-mono text-xs">{s.staffRole}</td>
                    <td className="font-bold text-emerald-700">{s.presentDays}</td>
                    <td>{s.halfDays}</td>
                    <td className="text-rose-700 font-semibold">{s.absentDays}</td>
                    <td>{s.paidLeaveDays}</td>
                    <td>{s.unpaidLeaveDays}</td>
                    <td>{s.weeklyHolidayDays}</td>
                    <td className="font-semibold">{s.totalWorkingHours} hrs</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )
      ) : tab === 'logs' ? (
        records.length === 0 ? (
          <ErpEmptyState title={t('common.empty')} description="Mark daily attendance to build the monthly shift log." />
        ) : (
          <div className="erp-card overflow-x-auto">
            <table className="erp-table">
              <thead>
                <tr>
                  <th>IST Date</th>
                  <th>Staff</th>
                  <th>Status</th>
                  <th>Hours</th>
                  <th>Notes / Corrections</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {records.map((r: any) => (
                  <tr key={r._id}>
                    <td className="font-mono text-xs">{formatDateDMY(r.dateKey)}</td>
                    <td className="font-semibold">{r.staffName}</td>
                    <td><ErpStatusBadge status={r.status} label={t(`status.${r.status}`)} /></td>
                    <td className="text-xs">{r.workingHours || 0} hrs</td>
                    <td className="text-xs text-slate-600">
                      {r.notes || '—'}
                      {r.isCorrected && <span className="ml-1 px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 text-[10px]">Corrected ({r.correctionHistory?.length || 1})</span>}
                    </td>
                    <td>
                      {canManage && (
                        <button
                          type="button"
                          onClick={() => {
                            setCorrectTarget(r);
                            setCorrectForm({
                              status: r.status,
                              workingHours: String(r.workingHours ?? 8),
                              reason: '',
                              notes: r.notes || '',
                            });
                          }}
                          className="text-xs font-semibold text-blue-700 hover:underline cursor-pointer"
                        >
                          {t('att.correctBtn')}
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )
      ) : leaves.length === 0 ? (
        <ErpEmptyState title="No leave requests for this month" description="Submitted staff leave requests appear here." />
      ) : (
        <div className="erp-card overflow-x-auto">
          <table className="erp-table">
            <thead>
              <tr>
                <th>Leave #</th>
                <th>Staff</th>
                <th>Dates (IST)</th>
                <th>Type</th>
                <th>Reason</th>
                <th>Status</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {leaves.map((l: any) => (
                <tr key={l._id}>
                  <td className="font-mono text-xs">{l.leaveNumber}</td>
                  <td className="font-semibold">{l.staffName}</td>
                  <td className="text-xs">{l.fromDateKey} to {l.toDateKey} ({l.totalDays}d)</td>
                  <td className="text-xs">{t(`status.${l.leaveType}`)}</td>
                  <td className="text-xs">{l.reason}</td>
                  <td><ErpStatusBadge status={l.status} label={t(`status.${l.status}`)} /></td>
                  <td className="space-x-2">
                    {canManage && l.status === 'pending' && (
                      <>
                        <button type="button" onClick={() => void handleReviewLeave(l._id, true)} className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 hover:underline cursor-pointer">
                          <CheckCircle2 size={13} /> {t('common.approve')}
                        </button>
                        <button type="button" onClick={() => void handleReviewLeave(l._id, false)} className="inline-flex items-center gap-1 text-xs font-semibold text-rose-700 hover:underline cursor-pointer">
                          <XCircle size={13} /> {t('common.reject')}
                        </button>
                      </>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Mark Attendance Modal */}
      <ErpModal open={markOpen} onClose={() => setMarkOpen(false)} title={t('att.markBtn')} size="md">
        <form onSubmit={handleMarkAttendance} className="space-y-3 text-xs">
          <div>
            <label className="block font-semibold mb-1">Staff Member *</label>
            <select required value={markForm.staffId} onChange={(e) => setMarkForm({ ...markForm, staffId: e.target.value })} className="erp-input">
              {staffSummaries.map((s) => (
                <option key={s.staffId} value={s.staffId}>{s.staffName} ({s.staffRole})</option>
              ))}
            </select>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block font-semibold mb-1">IST Date *</label>
              <input required type="date" value={markForm.dateKey} onChange={(e) => setMarkForm({ ...markForm, dateKey: e.target.value })} className="erp-input" />
            </div>
            <div>
              <label className="block font-semibold mb-1">Status *</label>
              <select value={markForm.status} onChange={(e) => setMarkForm({ ...markForm, status: e.target.value })} className="erp-input">
                <option value="present">{t('status.present')}</option>
                <option value="half_day">{t('status.half_day')}</option>
                <option value="absent">{t('status.absent')}</option>
                <option value="paid_leave">{t('status.paid_leave')}</option>
                <option value="unpaid_leave">{t('status.unpaid_leave')}</option>
                <option value="weekly_holiday">{t('status.weekly_holiday')}</option>
              </select>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block font-semibold mb-1">{t('att.workingHours')}</label>
              <input type="number" min="0" max="24" step="0.5" value={markForm.workingHours} onChange={(e) => setMarkForm({ ...markForm, workingHours: e.target.value })} className="erp-input" />
            </div>
            <div>
              <label className="block font-semibold mb-1">Notes</label>
              <input value={markForm.notes} onChange={(e) => setMarkForm({ ...markForm, notes: e.target.value })} className="erp-input" />
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setMarkOpen(false)} className="erp-btn-secondary">{t('common.cancel')}</button>
            <button type="submit" disabled={saving} className="erp-btn-primary">{saving ? 'Saving...' : t('common.save')}</button>
          </div>
        </form>
      </ErpModal>

      {/* Correct Attendance Modal */}
      <ErpModal open={Boolean(correctTarget)} onClose={() => setCorrectTarget(null)} title={`${t('att.correctBtn')} — ${correctTarget?.staffName || ''}`} size="md">
        <form onSubmit={handleCorrectAttendance} className="space-y-3 text-xs">
          <p className="text-slate-600">Date: <strong>{correctTarget?.dateKey}</strong>. All corrections append to immutable audit history.</p>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block font-semibold mb-1">New Status *</label>
              <select value={correctForm.status} onChange={(e) => setCorrectForm({ ...correctForm, status: e.target.value })} className="erp-input">
                <option value="present">{t('status.present')}</option>
                <option value="half_day">{t('status.half_day')}</option>
                <option value="absent">{t('status.absent')}</option>
                <option value="paid_leave">{t('status.paid_leave')}</option>
                <option value="unpaid_leave">{t('status.unpaid_leave')}</option>
                <option value="weekly_holiday">{t('status.weekly_holiday')}</option>
              </select>
            </div>
            <div>
              <label className="block font-semibold mb-1">{t('att.workingHours')}</label>
              <input type="number" min="0" max="24" step="0.5" value={correctForm.workingHours} onChange={(e) => setCorrectForm({ ...correctForm, workingHours: e.target.value })} className="erp-input" />
            </div>
          </div>
          <div>
            <label className="block font-semibold mb-1">Mandatory Correction Reason *</label>
            <input required value={correctForm.reason} onChange={(e) => setCorrectForm({ ...correctForm, reason: e.target.value })} placeholder="State exact audit reason" className="erp-input" />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setCorrectTarget(null)} className="erp-btn-secondary">{t('common.cancel')}</button>
            <button type="submit" disabled={saving} className="erp-btn-primary">{saving ? 'Saving...' : t('common.save')}</button>
          </div>
        </form>
      </ErpModal>

      {/* Leave Request Modal */}
      <ErpModal open={leaveOpen} onClose={() => setLeaveOpen(false)} title={t('att.leaveBtn')} size="md">
        <form onSubmit={handleCreateLeave} className="space-y-3 text-xs">
          <div>
            <label className="block font-semibold mb-1">Staff Member *</label>
            <select required value={leaveForm.staffId} onChange={(e) => setLeaveForm({ ...leaveForm, staffId: e.target.value })} className="erp-input">
              {staffSummaries.map((s) => (
                <option key={s.staffId} value={s.staffId}>{s.staffName}</option>
              ))}
            </select>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block font-semibold mb-1">{t('common.fromDate')} *</label>
              <input required type="date" value={leaveForm.fromDateKey} onChange={(e) => setLeaveForm({ ...leaveForm, fromDateKey: e.target.value })} className="erp-input" />
            </div>
            <div>
              <label className="block font-semibold mb-1">{t('common.toDate')} *</label>
              <input required type="date" value={leaveForm.toDateKey} onChange={(e) => setLeaveForm({ ...leaveForm, toDateKey: e.target.value })} className="erp-input" />
            </div>
          </div>
          <div>
            <label className="block font-semibold mb-1">Leave Type *</label>
            <select value={leaveForm.leaveType} onChange={(e) => setLeaveForm({ ...leaveForm, leaveType: e.target.value as any })} className="erp-input">
              <option value="paid_leave">{t('status.paid_leave')}</option>
              <option value="unpaid_leave">{t('status.unpaid_leave')}</option>
              <option value="weekly_holiday">{t('status.weekly_holiday')}</option>
            </select>
          </div>
          <div>
            <label className="block font-semibold mb-1">Reason *</label>
            <input required value={leaveForm.reason} onChange={(e) => setLeaveForm({ ...leaveForm, reason: e.target.value })} className="erp-input" />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setLeaveOpen(false)} className="erp-btn-secondary">{t('common.cancel')}</button>
            <button type="submit" disabled={saving} className="erp-btn-primary">{saving ? 'Submitting...' : t('common.submit')}</button>
          </div>
        </form>
      </ErpModal>
    </div>
  );
};
