import React, { useCallback, useEffect, useState } from 'react';
import { Banknote, Clock, KeyRound, Plus, Receipt, RefreshCw, Shield, ShieldCheck, UserCheck, Users } from 'lucide-react';
import { Link } from 'react-router-dom';
import {
  createShopStaff,
  deactivateShopStaff,
  fetchShopStaff,
  resetShopStaffPassword,
  type ShopStaffMember,
  updateShopStaff,
} from '../../services/aquagrowApi';
import { useAuth } from '../../context/AuthContext';
import {
  ErpConfirmDialog,
  ErpEmptyState,
  ErpErrorBanner,
  ErpLoadingState,
  ErpModal,
  ErpPageHeader,
  ErpRestrictedPanel,
  ErpStatusBadge,
  ErpSuccessBanner,
} from '../components/ErpUi';
import {
  ALL_ERP_PERMISSIONS,
  FINANCIAL_ONLY_PERMISSIONS,
  hasErpPermission,
  isFinancialRole,
  isSuperAdminRole,
} from '../rbac/erpPermissions';
import { useErpI18n } from '../i18n/erpLabels';
import { shopErpApi } from '../services/shopErpApi';
import { formatDateTimeIST, formatErpError, formatINRFromPair } from '../utils/formatters';

export const ErpStaffPage: React.FC = () => {
  const { user } = useAuth();
  const { t } = useErpI18n();
  const canManageStaff = hasErpPermission(user?.role, 'staff:manage', user?.backendRole);
  const canManageRoles = hasErpPermission(user?.role, 'roles:manage', user?.backendRole) && isSuperAdminRole(user?.role, user?.backendRole);
  const canViewAudit = hasErpPermission(user?.role, 'audit:view', user?.backendRole);
  const canViewReports = hasErpPermission(user?.role, 'finance:reports:view', user?.backendRole);
  const canViewExpenses = isFinancialRole(user?.role, user?.backendRole) && hasErpPermission(user?.role, 'purchases:expenses', user?.backendRole);

  const [tab, setTab] = useState<'staff' | 'roles' | 'audit' | 'expenses'>('staff');
  const [staff, setStaff] = useState<ShopStaffMember[]>([]);
  const [roles, setRoles] = useState<any[]>([]);
  const [assignableUsers, setAssignableUsers] = useState<any[]>([]);
  const [roleDetail, setRoleDetail] = useState<any>(null);
  const [staffPerf, setStaffPerf] = useState<any[]>([]);
  const [auditLogs, setAuditLogs] = useState<any[]>([]);
  const [purchaseExpenses, setPurchaseExpenses] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  // Create Staff Modal
  const [createOpen, setCreateOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [phoneNumber, setPhoneNumber] = useState('');
  const [mobileMember, setMobileMember] = useState<ShopStaffMember | null>(null);
  const [mobileEdit, setMobileEdit] = useState('');
  const [password, setPassword] = useState('');
  const [staffRole, setStaffRole] = useState('billing_staff');

  // Reset Password / Deactivate
  const [resetMember, setResetMember] = useState<ShopStaffMember | null>(null);
  const [newPassword, setNewPassword] = useState('');
  const [deactivateTarget, setDeactivateTarget] = useState<ShopStaffMember | null>(null);

  // Edit Role & Create Custom Role Modals
  const [editRoleDoc, setEditRoleDoc] = useState<any>(null);
  const [selectedPerms, setSelectedPerms] = useState<string[]>([]);
  const [createRoleOpen, setCreateRoleOpen] = useState(false);
  const [customRoleName, setCustomRoleName] = useState('');
  const [customRoleKey, setCustomRoleKey] = useState('');
  const [customRoleDesc, setCustomRoleDesc] = useState('');
  const [customRolePerms, setCustomRolePerms] = useState<string[]>(['products:view']);

  // Role Assignment edits map & User Operational Permissions delegation modal
  const [roleAssignMap, setRoleAssignMap] = useState<Record<string, string>>({});
  const [permUserTarget, setPermUserTarget] = useState<any>(null);
  const [permUserSelection, setPermUserSelection] = useState<string[]>([]);

  const loadAll = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [staffRes, rolesRes, assignRes, perfRes, auditRes, expRes] = await Promise.all([
        tab === 'staff' && canManageStaff ? fetchShopStaff().catch(() => []) : Promise.resolve(staff),
        tab === 'roles' ? shopErpApi.listShopRoles().catch(() => []) : Promise.resolve(roles),
        tab === 'roles' && canManageRoles ? shopErpApi.listAssignableRoleUsers().catch(() => ({ users: [] })) : Promise.resolve({ users: assignableUsers }),
        tab === 'staff' && canViewReports ? shopErpApi.getReportStaffPerformance({ paginate: true, limit: 100 }).catch(() => ({ items: [] })) : Promise.resolve({ items: staffPerf }),
        tab === 'audit' && canViewAudit ? shopErpApi.listAuditLogs({ limit: 100 }).catch(() => []) : Promise.resolve(auditLogs),
        tab === 'expenses' && canViewExpenses ? shopErpApi.getReportExpenses().catch(() => null) : Promise.resolve(purchaseExpenses),
      ]);
      if (tab === 'staff') {
        setStaff(Array.isArray(staffRes) ? staffRes : []);
        setStaffPerf((perfRes as any)?.items || []);
      }
      if (tab === 'roles') {
        setRoles(Array.isArray(rolesRes) ? rolesRes : []);
        const uList = (assignRes as any)?.users || [];
        setAssignableUsers(uList);
        const initMap: Record<string, string> = {};
        for (const u of uList) initMap[String(u._id)] = u.role;
        setRoleAssignMap(initMap);
      }
      if (tab === 'audit') setAuditLogs(Array.isArray(auditRes) ? auditRes : []);
      if (tab === 'expenses') setPurchaseExpenses(expRes);
    } catch (e) {
      setError(formatErpError(e));
    } finally {
      setLoading(false);
    }
  }, [tab, canManageStaff, canManageRoles, canViewAudit, canViewExpenses, canViewReports]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const handleUpdateMobile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!mobileMember) return;
    setSaving(true); setError(null);
    try {
      await updateShopStaff(mobileMember._id, { phoneNumber: mobileEdit.trim() });
      setSuccess('Registered OTP mobile updated. Existing secure sessions will require login again.');
      setMobileMember(null);
      await loadAll();
    } catch (err) { setError(formatErpError(err)); }
    finally { setSaving(false); }
  };

  const handleCreateStaff = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      await createShopStaff({ name: name.trim(), email: email.trim(), phoneNumber: phoneNumber.trim(), password, role: staffRole });
      setSuccess(`Shop staff account "${name.trim()}" created.`);
      setCreateOpen(false);
      setName('');
      setEmail('');
      setPhoneNumber('');
      setPassword('');
      await loadAll();
    } catch (err) {
      setError(formatErpError(err));
    } finally {
      setSaving(false);
    }
  };

  const handleToggleActive = async (member: ShopStaffMember) => {
    try {
      await updateShopStaff(member._id, { active: !member.active });
      setSuccess(`Staff member ${member.name} updated.`);
      await loadAll();
    } catch (err) {
      setError(formatErpError(err));
    }
  };

  const handleResetPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!resetMember || !newPassword) return;
    setSaving(true);
    setError(null);
    try {
      await resetShopStaffPassword(resetMember._id, newPassword);
      setSuccess(`Password reset for ${resetMember.name}.`);
      setResetMember(null);
      setNewPassword('');
    } catch (err) {
      setError(formatErpError(err));
    } finally {
      setSaving(false);
    }
  };

  const handleSaveRolePerms = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editRoleDoc) return;
    setSaving(true);
    setError(null);
    try {
      await shopErpApi.updateShopRole(editRoleDoc._id, { permissions: selectedPerms });
      setSuccess(`Role permissions updated for ${editRoleDoc.name}.`);
      setEditRoleDoc(null);
      await loadAll();
    } catch (err) {
      setError(formatErpError(err));
    } finally {
      setSaving(false);
    }
  };

  const handleCreateCustomRole = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving || !customRoleName.trim() || !customRoleKey.trim()) return;
    setSaving(true);
    setError(null);
    try {
      await shopErpApi.createShopRole({
        name: customRoleName.trim(),
        roleKey: customRoleKey.trim().toLowerCase(),
        description: customRoleDesc.trim() || undefined,
        permissions: customRolePerms,
      });
      setCreateRoleOpen(false);
      setCustomRoleName('');
      setCustomRoleKey('');
      setCustomRoleDesc('');
      setCustomRolePerms(['products:view']);
      setSuccess('Custom ERP role created cleanly.');
      await loadAll();
    } catch (err) {
      setError(formatErpError(err));
    } finally {
      setSaving(false);
    }
  };

  const handleAssignUserRole = async (targetUser: any) => {
    const chosenRole = roleAssignMap[String(targetUser._id)];
    if (!chosenRole || chosenRole === targetUser.role) return;
    setError(null);
    try {
      await shopErpApi.assignUserRole(String(targetUser._id), chosenRole, targetUser.userType);
      setSuccess(`Updated ${targetUser.name}'s role to ${chosenRole}.`);
      await loadAll();
    } catch (err) {
      setError(formatErpError(err));
    }
  };

  const DELEGATABLE_OPERATIONAL_PERMS = [
    'harvests:view',
    'harvests:create',
    'harvests:update',
    'harvests:submit',
    'harvests:assign',
    'harvests:review',
    'harvests:approve',
    'harvests:cancel',
    'cultures:manage',
    'dayclose:approve',
  ] as const;

  const handleSaveUserPerms = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!permUserTarget || saving) return;
    setSaving(true);
    setError(null);
    try {
      await shopErpApi.updateUserPermissions(
        String(permUserTarget._id),
        permUserSelection.filter((p) => !FINANCIAL_ONLY_PERMISSIONS.has(p as any)),
        permUserTarget.userType
      );
      setSuccess(`Updated operational permissions for ${permUserTarget.name}. Financial permissions remain strictly separated.`);
      setPermUserTarget(null);
      await loadAll();
    } catch (err) {
      setError(formatErpError(err));
    } finally {
      setSaving(false);
    }
  };

  const inspectRoleDetail = async (r: any) => {
    try {
      const detail = await shopErpApi.getShopRoleDetail(r._id || r.roleKey);
      setRoleDetail(detail);
    } catch (err) {
      setError(formatErpError(err));
    }
  };

  return (
    <div className="space-y-5">
      <ErpPageHeader
        title="Staff, RBAC Roles, Audit & Operations Contracts"
        subtitle="Manage Kakatiya Aqua Needs shop staff, canonical and custom RBAC roles, user role assignments, and immutable audit logs"
        badge="RBAC & Audit"
        breadcrumbs={[{ label: 'KAKATIYA AQUA NEEDS' }, { label: 'Staff & Governance' }]}
        actions={
          <>
            <button type="button" onClick={() => void loadAll()} className="erp-btn-secondary">
              <RefreshCw size={15} /> Refresh
            </button>
            {canManageStaff && (
              <button type="button" onClick={() => setCreateOpen(true)} className="erp-btn-primary">
                <Plus size={15} /> Add Shop Staff
              </button>
            )}
          </>
        }
      />

      {error && <ErpErrorBanner message={error} onRetry={() => void loadAll()} onDismiss={() => setError(null)} />}
      {success && <ErpSuccessBanner message={success} onDismiss={() => setSuccess(null)} />}

      <div className="flex flex-wrap gap-2">
        <button type="button" onClick={() => setTab('staff')} className={tab === 'staff' ? 'erp-btn-primary py-1.5 text-xs' : 'erp-btn-secondary py-1.5 text-xs'}>
          <Users size={14} /> Shop Staff ({staff.length})
        </button>
        <button type="button" onClick={() => setTab('roles')} className={tab === 'roles' ? 'erp-btn-primary py-1.5 text-xs' : 'erp-btn-secondary py-1.5 text-xs'}>
          <Shield size={14} /> RBAC Roles ({roles.length})
        </button>
        <button type="button" onClick={() => setTab('audit')} className={tab === 'audit' ? 'erp-btn-primary py-1.5 text-xs' : 'erp-btn-secondary py-1.5 text-xs'}>
          <UserCheck size={14} /> Audit Logs ({auditLogs.length})
        </button>
        <button type="button" onClick={() => setTab('expenses')} className={tab === 'expenses' ? 'erp-btn-primary py-1.5 text-xs' : 'erp-btn-secondary py-1.5 text-xs'}>
          <Receipt size={14} /> Expenses, Attendance & Payroll
        </button>
      </div>

      {loading ? (
        <ErpLoadingState />
      ) : tab === 'staff' ? (
        <div className="space-y-4">
          {!canManageStaff ? (
            <ErpRestrictedPanel title="Staff Management Restricted" description="Requires `staff:manage` permission." />
          ) : staff.length === 0 ? (
            <ErpEmptyState title="No shop staff found" description="Create counter/warehouse staff logins for the Shop Staff Portal." />
          ) : (
            <div className="erp-card overflow-x-auto">
              <table className="erp-table">
                <thead>
                  <tr>
                    <th>Name</th>
                    <th>Email / Login ID</th>
                    <th>OTP Mobile</th>
                    <th>Role</th>
                    <th>Created</th>
                    <th>Status</th>
                    <th className="text-right">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {staff.map((m) => (
                    <tr key={m._id}>
                      <td className="font-semibold text-slate-900">{m.name}</td>
                      <td className="text-xs font-mono">{m.email}</td>
                      <td>{m.phoneNumber || <span className="font-semibold text-amber-700">Not configured</span>}</td>
                      <td><ErpStatusBadge status="royal" label={m.role} /></td>
                      <td className="text-xs">{formatDateTimeIST(m.createdAt)}</td>
                      <td><ErpStatusBadge status={m.active ? 'active' : 'inactive'} /></td>
                      <td className="text-right">
                        <div className="inline-flex items-center gap-1.5">
                          {isSuperAdminRole(user?.role, user?.backendRole) && <button type="button" onClick={() => { setMobileMember(m); setMobileEdit(m.phoneNumber || ''); }} className="erp-btn-secondary py-1 px-2 text-xs">OTP Mobile</button>}
                          <button type="button" onClick={() => setResetMember(m)} className="erp-btn-secondary py-1 px-2 text-xs">
                            <KeyRound size={12} /> Reset PW
                          </button>
                          <button type="button" onClick={() => void handleToggleActive(m)} className="erp-btn-secondary py-1 px-2 text-xs">
                            {m.active ? 'Suspend' : 'Reactivate'}
                          </button>
                          {m.active && (
                            <button type="button" onClick={() => setDeactivateTarget(m)} className="erp-btn-secondary py-1 px-2 text-xs text-rose-700">
                              Deactivate
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {staffPerf.length > 0 && (
            <div className="erp-card overflow-x-auto">
              <div className="px-4 py-3 border-b border-slate-200 bg-slate-50">
                <h2 className="text-sm font-bold text-slate-900">Staff Billing Performance (30 Days)</h2>
              </div>
              <table className="erp-table">
                <thead>
                  <tr>
                    <th>Staff Name</th>
                    <th>Role</th>
                    <th>Bills Issued</th>
                    <th>Total Sales</th>
                    <th>Immediate Collected</th>
                    <th>Credit Extended</th>
                  </tr>
                </thead>
                <tbody>
                  {staffPerf.map((p) => (
                    <tr key={p.userId}>
                      <td className="font-semibold">{p.staffName}</td>
                      <td className="text-xs">{p.role}</td>
                      <td className="font-semibold">{p.billCount}</td>
                      <td>{formatINRFromPair(p.totalSalesPaise)}</td>
                      <td className="text-emerald-700 font-semibold">{formatINRFromPair(p.collectedPaise)}</td>
                      <td className="text-amber-700 font-semibold">{formatINRFromPair(p.creditExtendedPaise)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      ) : tab === 'roles' ? (
        <div className="space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-bold text-slate-900">Canonical & Custom RBAC Roles ({roles.length})</h2>
            {canManageRoles && (
              <button type="button" onClick={() => setCreateRoleOpen(true)} className="erp-btn-primary text-xs">
                <Plus size={14} /> {t('rbac.createRole')}
              </button>
            )}
          </div>

          <div className="erp-card overflow-x-auto">
            <table className="erp-table">
              <thead>
                <tr>
                  <th>Role Key</th>
                  <th>Display Name</th>
                  <th>Type</th>
                  <th>Permissions</th>
                  <th>Financial Guard</th>
                  <th className="text-right">Action</th>
                </tr>
              </thead>
              <tbody>
                {roles.map((r) => {
                  const perms: string[] = r.permissions || [];
                  const hasFin = perms.some((p) => p === 'finance:profit:view' || p === 'purchases:rates:view' || p === 'payroll:view');
                  return (
                    <tr key={r._id || r.roleKey}>
                      <td className="font-mono text-xs font-bold text-blue-900">{r.roleKey}</td>
                      <td className="font-semibold">{r.name}</td>
                      <td className="text-xs">{r.isSystem ? 'Canonical' : 'Custom'}</td>
                      <td className="font-semibold">{perms.length}</td>
                      <td>
                        <ErpStatusBadge status={hasFin ? 'approved' : 'slate'} label={hasFin ? 'Financial Enabled' : 'Non-Financial'} />
                      </td>
                      <td className="text-right space-x-2">
                        <button type="button" onClick={() => void inspectRoleDetail(r)} className="text-xs font-semibold text-slate-700 hover:underline cursor-pointer">
                          Inspect
                        </button>
                        {canManageRoles ? (
                          <button
                            type="button"
                            onClick={() => {
                              setEditRoleDoc(r);
                              setSelectedPerms(perms);
                            }}
                            className="erp-btn-secondary py-1 px-2 text-xs"
                          >
                            Edit Permissions
                          </button>
                        ) : (
                          <span className="text-xs text-slate-400">Owner / Super Admin Only</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {canManageRoles && (
            <div className="erp-card p-4 space-y-3">
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="text-sm font-bold text-slate-900 flex items-center gap-1.5">
                    <ShieldCheck size={16} className="text-blue-700" /> {t('rbac.assignUser')}
                  </h3>
                  <p className="text-xs text-slate-500">Assign canonical or custom Shop ERP roles to Staff users and canonical admin roles to Admin portal users. Self role changes are blocked.</p>
                </div>
              </div>
              <div className="overflow-x-auto">
                <table className="erp-table">
                  <thead>
                    <tr>
                      <th>User</th>
                      <th>Account Type</th>
                      <th>Current Role</th>
                      <th>Assign Role</th>
                      <th>Action</th>
                    </tr>
                  </thead>
                  <tbody>
                    {assignableUsers.map((au) => {
                      const isSelf = String(au._id) === String(user?.id);
                      const chosen = roleAssignMap[String(au._id)] ?? au.role;
                      return (
                        <tr key={`${au.userType}-${au._id}`}>
                          <td className="text-xs">
                            <p className="font-semibold text-slate-900">{au.name} {isSelf && <span className="text-[10px] text-blue-700">(You)</span>}</p>
                            <p className="text-[11px] text-slate-500">{au.email || au.phoneNumber}</p>
                          </td>
                          <td className="text-xs uppercase font-mono">{au.userType}</td>
                          <td>
                            <ErpStatusBadge status="royal" label={au.role} />
                            {Array.isArray(au.permissions) && au.permissions.length > 0 && (
                              <p className="text-[10px] text-emerald-700 font-mono mt-0.5">
                                +{au.permissions.join(', ')}
                              </p>
                            )}
                          </td>
                          <td>
                            <select
                              disabled={isSelf}
                              value={chosen}
                              onChange={(e) => setRoleAssignMap((m) => ({ ...m, [String(au._id)]: e.target.value }))}
                              className="erp-input text-xs py-1"
                            >
                              {roles
                                .filter((r) => au.userType === 'staff' || r.isSystem)
                                .map((r) => (
                                  <option key={r.roleKey} value={r.roleKey}>{r.name} ({r.roleKey})</option>
                                ))}
                            </select>
                          </td>
                          <td>
                            <div className="flex flex-wrap items-center gap-1.5">
                              <button
                                type="button"
                                disabled={isSelf || chosen === au.role}
                                onClick={() => void handleAssignUserRole(au)}
                                className="erp-btn-primary py-1 px-2.5 text-xs disabled:opacity-40"
                              >
                                Apply
                              </button>
                              <button
                                type="button"
                                disabled={isSelf}
                                data-testid={`delegate-perms-${au._id}`}
                                onClick={() => {
                                  setPermUserTarget(au);
                                  setPermUserSelection(Array.isArray(au.permissions) ? [...au.permissions] : []);
                                }}
                                className="erp-btn-secondary py-1 px-2 text-xs disabled:opacity-40"
                              >
                                Operational Perms
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      ) : tab === 'audit' ? (
        !canViewAudit ? (
          <ErpRestrictedPanel title="Audit Trail Restricted" description="Requires `audit:view` permission." />
        ) : auditLogs.length === 0 ? (
          <ErpEmptyState title="No audit logs found" description="Transactional writes record immutable entries here." />
        ) : (
          <div className="erp-card overflow-x-auto">
            <table className="erp-table">
              <thead>
                <tr>
                  <th>Timestamp (IST)</th>
                  <th>Action</th>
                  <th>Collection</th>
                  <th>Document ID</th>
                  <th>User / Reason</th>
                </tr>
              </thead>
              <tbody>
                {auditLogs.map((log) => (
                  <tr key={log._id}>
                    <td className="text-xs whitespace-nowrap">{formatDateTimeIST(log.createdAt)}</td>
                    <td><ErpStatusBadge status="royal" label={log.action} /></td>
                    <td className="font-mono text-xs">{log.collection}</td>
                    <td className="font-mono text-xs">{log.documentId || '—'}</td>
                    <td className="text-xs">{log.reason || log.userId || '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )
      ) : (
        <div className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
            <Link to="/erp/expenses" className="erp-card p-4 hover:border-blue-400 transition block">
              <p className="font-bold text-slate-900 flex items-center gap-1.5"><Receipt size={15} className="text-blue-700" /> {t('nav.expenses')}</p>
              <p className="text-slate-600 mt-1">Manage rent, electricity, internet, maintenance, approvals & audited reversals.</p>
            </Link>
            <Link to="/erp/attendance" className="erp-card p-4 hover:border-blue-400 transition block">
              <p className="font-bold text-slate-900 flex items-center gap-1.5"><Clock size={15} className="text-emerald-700" /> {t('nav.attendance')}</p>
              <p className="text-slate-600 mt-1">IST attendance calendar, working hours, leave approvals & corrections.</p>
            </Link>
            <Link to="/erp/payroll" className="erp-card p-4 hover:border-blue-400 transition block">
              <p className="font-bold text-slate-900 flex items-center gap-1.5"><Banknote size={15} className="text-amber-700" /> {t('nav.payroll')}</p>
              <p className="text-slate-600 mt-1">Configurable salary policies, advances, partial payouts & printable slips.</p>
            </Link>
          </div>

          {canViewExpenses && purchaseExpenses ? (
            <div className="erp-card overflow-x-auto">
              <div className="px-4 py-3 border-b border-slate-200 bg-slate-50 flex items-center justify-between">
                <h3 className="text-sm font-bold text-slate-900">Existing Backend Expenses — Purchase & Freight Costs</h3>
                <span className="text-xs font-bold text-blue-900">Total: {formatINRFromPair(purchaseExpenses.totalExpensesPaise, purchaseExpenses.totalExpenses)}</span>
              </div>
              <table className="erp-table">
                <thead>
                  <tr>
                    <th>Date (IST)</th>
                    <th>PO # / Supplier</th>
                    <th>Category</th>
                    <th>Description</th>
                    <th>Amount</th>
                  </tr>
                </thead>
                <tbody>
                  {(purchaseExpenses.expenses || []).map((exp: any) => (
                    <tr key={exp._id}>
                      <td className="text-xs">{formatDateTimeIST(exp.expenseDate || exp.createdAt)}</td>
                      <td className="text-xs font-mono">{exp.purchaseOrderId?.poNumber || '—'}</td>
                      <td className="text-xs capitalize">{exp.category}</td>
                      <td className="text-xs">{exp.description}</td>
                      <td className="font-semibold">{formatINRFromPair(exp.amountPaise, exp.amount)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <ErpRestrictedPanel title="Purchase Expense Report Restricted" description="Financial PO expense ledgers require Owner or Finance Admin authorization." />
          )}
        </div>
      )}

      {/* Add Staff Modal */}
      <ErpModal open={createOpen} onClose={() => setCreateOpen(false)} title="Create Shop Staff Login" size="md">
        <form onSubmit={handleCreateStaff} className="space-y-3">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Full Name *</label>
            <input required value={name} onChange={(e) => setName(e.target.value)} className="erp-input" />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Login Email *</label>
            <input required type="email" value={email} onChange={(e) => setEmail(e.target.value)} className="erp-input" />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Registered OTP Mobile *</label>
            <input required type="tel" pattern="[6-9][0-9]{9}" maxLength={10} value={phoneNumber} onChange={e => setPhoneNumber(e.target.value)} className="erp-input" />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Temporary Password *</label>
            <input required type="password" minLength={6} value={password} onChange={(e) => setPassword(e.target.value)} className="erp-input" />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Assigned Role</label>
            <select value={staffRole} onChange={(e) => setStaffRole(e.target.value)} className="erp-input">
              <option value="billing_staff">billing_staff (Non-financial POS & Counter)</option>
              <option value="stock_staff">stock_staff (Non-financial Warehouse & GRN Qty)</option>
              <option value="shop_manager">shop_manager (Branch Supervisor)</option>
              <option value="accountant">accountant (Restricted Finance View)</option>
            </select>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setCreateOpen(false)} className="erp-btn-secondary">Cancel</button>
            <button type="submit" disabled={saving} className="erp-btn-primary">{saving ? 'Creating...' : 'Create Staff User'}</button>
          </div>
        </form>
      </ErpModal>

      <ErpModal open={Boolean(mobileMember)} onClose={() => setMobileMember(null)} title="Update registered OTP mobile" size="md">
        <form onSubmit={handleUpdateMobile} className="space-y-3">
          <p className="text-sm">{mobileMember?.name} — Firebase SMS will be sent to this number.</p>
          <input required type="tel" pattern="[6-9][0-9]{9}" maxLength={10} value={mobileEdit} onChange={e => setMobileEdit(e.target.value)} className="erp-input" />
          <button type="submit" disabled={saving} className="erp-btn-primary">Save OTP mobile</button>
        </form>
      </ErpModal>
      {/* Reset Password Modal */}
      <ErpModal open={Boolean(resetMember)} onClose={() => setResetMember(null)} title={`Reset Password — ${resetMember?.name || ''}`} size="md">
        <form onSubmit={handleResetPassword} className="space-y-3">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">New Password (min 6 chars) *</label>
            <input required type="password" minLength={6} value={newPassword} onChange={(e) => setNewPassword(e.target.value)} className="erp-input" />
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setResetMember(null)} className="erp-btn-secondary">Cancel</button>
            <button type="submit" disabled={saving} className="erp-btn-primary">Update Password</button>
          </div>
        </form>
      </ErpModal>

      {/* Role Permission Editor */}
      <ErpModal open={Boolean(permUserTarget)} onClose={() => setPermUserTarget(null)} title={`Operational Permissions — ${permUserTarget?.name || ''}`} size="md">
        <form onSubmit={handleSaveUserPerms} className="space-y-4 text-xs">
          <div className="p-3 rounded-lg bg-blue-50 border border-blue-200 text-blue-900">
            Delegate operational harvest lifecycle &amp; approval rights (<span className="font-mono">harvests:approve</span>, <span className="font-mono">harvests:review</span>) to authorized managers without granting confidential financial, commission, bank, or ledger settlement permissions.
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 border border-slate-200 p-3 rounded-lg">
            {DELEGATABLE_OPERATIONAL_PERMS.map((perm) => (
              <label key={perm} className="flex items-center gap-2 cursor-pointer p-1 rounded hover:bg-slate-50">
                <input
                  type="checkbox"
                  checked={permUserSelection.includes(perm)}
                  onChange={(e) =>
                    setPermUserSelection((prev) =>
                      e.target.checked ? [...new Set([...prev, perm])] : prev.filter((p) => p !== perm)
                    )
                  }
                />
                <span className="font-mono">{perm}</span>
              </label>
            ))}
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setPermUserTarget(null)} className="erp-btn-secondary">Cancel</button>
            <button type="submit" disabled={saving} className="erp-btn-primary">Save Operational Permissions</button>
          </div>
        </form>
      </ErpModal>

      <ErpModal open={Boolean(editRoleDoc)} onClose={() => setEditRoleDoc(null)} title={`Edit Permissions — ${editRoleDoc?.name || ''}`} size="lg">
        <form onSubmit={handleSaveRolePerms} className="space-y-4">
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 max-h-80 overflow-y-auto text-xs border border-slate-200 p-3 rounded-lg">
            {ALL_ERP_PERMISSIONS.map((perm) => (
              <label key={perm} className="flex items-center gap-1.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={selectedPerms.includes(perm)}
                  onChange={(e) =>
                    setSelectedPerms((prev) => (e.target.checked ? [...new Set([...prev, perm])] : prev.filter((p) => p !== perm)))
                  }
                />
                <span className="font-mono">{perm}</span>
              </label>
            ))}
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setEditRoleDoc(null)} className="erp-btn-secondary">Cancel</button>
            <button type="submit" disabled={saving} className="erp-btn-primary">Save Role Permissions</button>
          </div>
        </form>
      </ErpModal>

      {/* Create Custom Role Modal */}
      <ErpModal open={createRoleOpen} onClose={() => setCreateRoleOpen(false)} title={t('rbac.createRole')} size="lg">
        <form onSubmit={handleCreateCustomRole} className="space-y-3 text-xs">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block font-semibold mb-1">Display Name *</label>
              <input required value={customRoleName} onChange={(e) => setCustomRoleName(e.target.value)} placeholder="e.g. Logistics Supervisor" className="erp-input" />
            </div>
            <div>
              <label className="block font-semibold mb-1">Role Key (lowercase slug) *</label>
              <input required pattern="^[a-z][a-z0-9_]{2,31}$" value={customRoleKey} onChange={(e) => setCustomRoleKey(e.target.value.toLowerCase())} placeholder="e.g. logistics_supervisor" className="erp-input font-mono" />
            </div>
          </div>
          <div>
            <label className="block font-semibold mb-1">Description</label>
            <input value={customRoleDesc} onChange={(e) => setCustomRoleDesc(e.target.value)} className="erp-input" />
          </div>
          <div>
            <label className="block font-semibold mb-1">{t('rbac.selectPermissions')}</label>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 max-h-64 overflow-y-auto border border-slate-200 p-3 rounded-lg">
              {ALL_ERP_PERMISSIONS.map((perm) => (
                <label key={perm} className="flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={customRolePerms.includes(perm)}
                    onChange={(e) =>
                      setCustomRolePerms((prev) => (e.target.checked ? [...new Set([...prev, perm])] : prev.filter((p) => p !== perm)))
                    }
                  />
                  <span className="font-mono">{perm}</span>
                </label>
              ))}
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setCreateRoleOpen(false)} className="erp-btn-secondary">Cancel</button>
            <button type="submit" disabled={saving} className="erp-btn-primary">{saving ? 'Creating...' : t('rbac.createRole')}</button>
          </div>
        </form>
      </ErpModal>

      {/* Role Detail Audit Modal */}
      <ErpModal open={Boolean(roleDetail)} onClose={() => setRoleDetail(null)} title={`Role Audit — ${roleDetail?.role?.name || ''}`} size="lg">
        {roleDetail && (
          <div className="space-y-4 text-xs">
            <p><strong>Role Key:</strong> <span className="font-mono">{roleDetail.role?.roleKey}</span> | <strong>System Role:</strong> {roleDetail.role?.isSystem ? 'Yes' : 'Custom'}</p>
            <div>
              <p className="font-bold mb-1">Assigned Permissions ({roleDetail.role?.permissions?.length || 0}):</p>
              <div className="flex flex-wrap gap-1.5">
                {(roleDetail.role?.permissions || []).map((p: string) => (
                  <span key={p} className="px-2 py-0.5 rounded bg-blue-50 text-blue-900 font-mono border border-blue-200">{p}</span>
                ))}
              </div>
            </div>
            <div>
              <p className="font-bold mb-1">Users Holding This Role ({roleDetail.assignedUsers?.length || 0}):</p>
              {(roleDetail.assignedUsers || []).length === 0 ? (
                <p className="text-slate-500">No users currently assigned.</p>
              ) : (
                <ul className="space-y-1">
                  {roleDetail.assignedUsers.map((u: any) => (
                    <li key={u._id} className="p-2 rounded border bg-slate-50 flex justify-between">
                      <span>{u.name} ({u.email || u.phoneNumber})</span>
                      <span className="font-mono uppercase">{u.userType}</span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        )}
      </ErpModal>

      <ErpConfirmDialog
        open={Boolean(deactivateTarget)}
        title={`Deactivate ${deactivateTarget?.name}?`}
        description="The staff member will no longer be able to log into the Shop Staff Portal."
        confirmLabel="Deactivate Staff"
        tone="danger"
        onConfirm={async () => {
          if (!deactivateTarget) return;
          await deactivateShopStaff(deactivateTarget._id);
          setDeactivateTarget(null);
          await loadAll();
        }}
        onCancel={() => setDeactivateTarget(null)}
      />
    </div>
  );
};
