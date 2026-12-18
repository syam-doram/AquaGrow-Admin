import React, { useCallback, useEffect, useState } from 'react';
import { Banknote, CheckCircle2, FolderPlus, Plus, Printer, Receipt, RefreshCw, RotateCcw } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import {
  ErpEmptyState,
  ErpErrorBanner,
  ErpKpiCard,
  ErpLoadingState,
  ErpModal,
  ErpPageHeader,
  ErpPaginationBar,
  ErpPrintLetterhead,
  ErpRestrictedPanel,
  ErpStatusBadge,
  ErpSuccessBanner,
} from '../components/ErpUi';
import { useErpI18n } from '../i18n/erpLabels';
import { hasErpPermission, isFinancialRole } from '../rbac/erpPermissions';
import { shopErpApi } from '../services/shopErpApi';
import { formatDateDMY, formatErpError, formatINR, generateIdempotencyKey, getIstDateKey } from '../utils/formatters';

export const ErpExpensesPage: React.FC = () => {
  const { user } = useAuth();
  const { t } = useErpI18n();
  const isFinancial = isFinancialRole(user?.role, user?.backendRole);
  const canManage = isFinancial && hasErpPermission(user?.role, 'finance:expenses:manage', user?.backendRole);

  const [tab, setTab] = useState<'list' | 'summary' | 'statement'>('list');
  const [month, setMonth] = useState(() => getIstDateKey().slice(0, 7));
  const [categoryFilter, setCategoryFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);

  const [categories, setCategories] = useState<any[]>([]);
  const [financeAccounts, setFinanceAccounts] = useState<any[]>([]);
  const [expensesData, setExpensesData] = useState<any>(null);
  const [summaryData, setSummaryData] = useState<any>(null);
  const [statementData, setStatementData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  // Create Expense Modal
  const [createOpen, setCreateOpen] = useState(false);
  const [expKey, setExpKey] = useState('');
  const [expForm, setExpForm] = useState({
    expenseDate: getIstDateKey(),
    categoryKey: 'shop_rent',
    description: '',
    amount: '',
    paymentMethod: 'Cash' as 'Cash' | 'UPI' | 'Bank' | 'Cheque',
    financialAccountId: '',
    chequeCleared: false,
    paymentStatus: 'paid' as 'paid' | 'partial' | 'unpaid',
    paidAmount: '',
    paidTo: '',
    receiptReference: '',
    notes: '',
    approveImmediately: true,
  });

  // Follow-up Partial/Full Expense Payment Modal
  const [payTarget, setPayTarget] = useState<any>(null);
  const [payForm, setPayForm] = useState({
    amount: '',
    paymentMethod: 'Cash' as 'Cash' | 'UPI' | 'Bank' | 'Cheque',
    financialAccountId: '',
    chequeCleared: false,
    paymentDate: getIstDateKey(),
    referenceNumber: '',
    notes: '',
    idempotencyKey: '',
  });

  // Category Modal
  const [catOpen, setCatOpen] = useState(false);
  const [catForm, setCatForm] = useState({ label: '', key: '', description: '' });

  // Reverse / Adjust Modal
  const [reverseTarget, setReverseTarget] = useState<any>(null);
  const [reverseReason, setReverseReason] = useState('');
  const [createReplacement, setCreateReplacement] = useState(false);
  const [repAmount, setRepAmount] = useState('');
  const [repMethod, setRepMethod] = useState<'Cash' | 'UPI' | 'Bank' | 'Cheque'>('Cash');

  const loadAll = useCallback(async () => {
    if (!isFinancial) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const [catRes, listRes, sumRes, accRes] = await Promise.all([
        shopErpApi.listExpenseCategories(),
        shopErpApi.listGeneralExpenses({
          month,
          categoryKey: categoryFilter || undefined,
          approvalStatus: statusFilter,
          search: search || undefined,
          page,
          limit: 30,
        }),
        shopErpApi.getGeneralExpenseSummary({ month, categoryKey: categoryFilter || undefined }),
        shopErpApi.listFinanceAccounts().catch(() => ({ accounts: [] })),
      ]);
      const loadedCats = catRes?.categories || [];
      setCategories(loadedCats);
      setFinanceAccounts(accRes?.accounts || []);
      if (loadedCats.length > 0) {
        setExpForm((prev) =>
          loadedCats.some((c: any) => c.key === prev.categoryKey) ? prev : { ...prev, categoryKey: loadedCats[0].key }
        );
      }
      setExpensesData(listRes);
      setSummaryData(sumRes);
      if (tab === 'statement') {
        const stmt = await shopErpApi.getGeneralExpenseStatement({
          from: listRes?.from,
          to: listRes?.to,
          categoryKey: categoryFilter || undefined,
        });
        setStatementData(stmt);
      }
    } catch (err) {
      setError(formatErpError(err));
    } finally {
      setLoading(false);
    }
  }, [isFinancial, month, categoryFilter, statusFilter, search, page, tab]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  if (!isFinancial) {
    return (
      <div className="space-y-5">
        <ErpPageHeader title={t('exp.title')} subtitle={t('exp.subtitle')} />
        <ErpRestrictedPanel title="General Shop Expenses Restricted" description={t('common.restrictedFinancial')} />
      </div>
    );
  }

  const handleCreateExpense = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving) return;
    setSaving(true);
    setError(null);
    try {
      await shopErpApi.createGeneralExpense(
        {
          expenseDate: expForm.expenseDate,
          categoryKey: expForm.categoryKey,
          description: expForm.description.trim(),
          amount: Number(expForm.amount),
          paymentMethod: expForm.paymentMethod,
          ...(expForm.financialAccountId ? { financialAccountId: expForm.financialAccountId } : {}),
          ...(expForm.paymentMethod === 'Cheque' ? { chequeCleared: expForm.chequeCleared } : {}),
          paymentStatus: expForm.paymentStatus,
          ...(expForm.paymentStatus === 'partial' ? { paidAmount: Number(expForm.paidAmount || 0) } : {}),
          paidTo: expForm.paidTo.trim(),
          receiptReference: expForm.receiptReference.trim() || undefined,
          notes: expForm.notes.trim() || undefined,
          approveImmediately: expForm.approveImmediately,
        },
        expKey
      );
      setCreateOpen(false);
      setSuccess('General shop expense recorded cleanly.');
      setExpForm((p) => ({ ...p, description: '', amount: '', paidAmount: '', paidTo: '', receiptReference: '', notes: '' }));
      await loadAll();
    } catch (err) {
      setError(formatErpError(err));
    } finally {
      setSaving(false);
    }
  };

  const handlePayExpense = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!payTarget || saving) return;
    setSaving(true);
    setError(null);
    try {
      await shopErpApi.payGeneralExpense(
        payTarget._id,
        {
          amount: Number(payForm.amount),
          paymentMethod: payForm.paymentMethod,
          ...(payForm.financialAccountId ? { financialAccountId: payForm.financialAccountId } : {}),
          ...(payForm.paymentMethod === 'Cheque' ? { chequeCleared: payForm.chequeCleared } : {}),
          paymentDate: payForm.paymentDate,
          referenceNumber: payForm.referenceNumber.trim() || undefined,
          notes: payForm.notes.trim() || undefined,
        },
        payForm.idempotencyKey
      );
      setPayTarget(null);
      setSuccess('Operating expense payment recorded and posted to Cash/Bank register.');
      await loadAll();
    } catch (err) {
      setError(formatErpError(err));
    } finally {
      setSaving(false);
    }
  };

  const handleCreateCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving) return;
    setSaving(true);
    setError(null);
    try {
      await shopErpApi.createExpenseCategory({
        label: catForm.label.trim(),
        key: catForm.key.trim() || undefined,
        description: catForm.description.trim() || undefined,
      });
      setCatOpen(false);
      setCatForm({ label: '', key: '', description: '' });
      setSuccess('Expense category created.');
      await loadAll();
    } catch (err) {
      setError(formatErpError(err));
    } finally {
      setSaving(false);
    }
  };

  const handleApprove = async (id: string) => {
    try {
      await shopErpApi.approveGeneralExpense(id);
      setSuccess('Expense approved.');
      await loadAll();
    } catch (err) {
      setError(formatErpError(err));
    }
  };

  const handleReject = async (id: string) => {
    const reason = window.prompt('Enter rejection reason:');
    if (!reason || !reason.trim()) return;
    try {
      await shopErpApi.rejectGeneralExpense(id, reason.trim());
      setSuccess('Expense rejected.');
      await loadAll();
    } catch (err) {
      setError(formatErpError(err));
    }
  };

  const handleReverseSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reverseTarget || !reverseReason.trim() || saving) return;
    setSaving(true);
    setError(null);
    try {
      await shopErpApi.reverseGeneralExpense(reverseTarget._id, {
        reason: reverseReason.trim(),
        replacement: createReplacement
          ? {
              amount: Number(repAmount || reverseTarget.amount),
              paymentMethod: repMethod,
            }
          : undefined,
      });
      setReverseTarget(null);
      setReverseReason('');
      setCreateReplacement(false);
      setSuccess('Expense audited reversal completed.');
      await loadAll();
    } catch (err) {
      setError(formatErpError(err));
    } finally {
      setSaving(false);
    }
  };

  const items: any[] = expensesData?.items || expensesData?.expenses || [];
  const pagination = expensesData?.pagination || { page: 1, pages: 1, total: items.length };

  return (
    <div className="space-y-5">
      <ErpPageHeader
        title={t('exp.title')}
        subtitle={t('exp.subtitle')}
        badge="Operating Overhead"
        breadcrumbs={[{ label: 'KAKATIYA AQUA NEEDS' }, { label: t('nav.expenses') }]}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <input type="month" value={month} onChange={(e) => { setMonth(e.target.value); setPage(1); }} className="erp-input w-auto text-xs" />
            {canManage && (
              <>
                <button type="button" onClick={() => setCatOpen(true)} className="erp-btn-secondary text-xs">
                  <FolderPlus size={14} /> {t('exp.addCategory')}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setExpKey(generateIdempotencyKey('exp'));
                    setCreateOpen(true);
                  }}
                  className="erp-btn-primary text-xs"
                >
                  <Plus size={14} /> {t('exp.addBtn')}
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

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
        <ErpKpiCard
          label="Recognized Exp."
          value={formatINR(Number(summaryData?.totalApprovedPaise || 0) / 100)}
          sublabel={month}
          icon={<Receipt size={18} />}
          tone="royal"
        />
        <ErpKpiCard
          label="Paid Outflow"
          value={formatINR(Number(summaryData?.totalPaidApprovedPaise ?? summaryData?.totalApprovedPaise ?? 0) / 100)}
          sublabel="Actual disbursed"
          tone="emerald"
        />
        <ErpKpiCard
          label="Unpaid Balance"
          value={formatINR(Number(summaryData?.totalUnpaidRecognizedPaise || 0) / 100)}
          sublabel="Bills pending payment"
          tone="amber"
        />
        <ErpKpiCard
          label="Pending Approvals"
          value={formatINR(Number(summaryData?.totalPendingPaise || 0) / 100)}
          tone="slate"
        />
        <ErpKpiCard
          label="Reversed Entries"
          value={formatINR(Number(summaryData?.totalReversedPaise || 0) / 100)}
          icon={<RotateCcw size={18} />}
          tone="rose"
        />
      </div>

      <div className="erp-card p-3 bg-blue-50/70 border-blue-200 text-xs text-blue-950">
        {summaryData?.accountingNote ||
          'General shop expenses exclude PO transport/freight expenses (capitalized in batch COGS) and exclude staff salaries (tracked in Shop Payroll). Cash expenses automatically deduct in Daily Shop Closing.'}
      </div>

      <div className="flex flex-wrap gap-2">
        <button type="button" onClick={() => setTab('list')} className={tab === 'list' ? 'erp-btn-primary text-xs py-1.5' : 'erp-btn-secondary text-xs py-1.5'}>
          Expense Register ({pagination.total})
        </button>
        <button type="button" onClick={() => setTab('summary')} className={tab === 'summary' ? 'erp-btn-primary text-xs py-1.5' : 'erp-btn-secondary text-xs py-1.5'}>
          Category Breakdown
        </button>
        <button type="button" onClick={() => setTab('statement')} className={tab === 'statement' ? 'erp-btn-primary text-xs py-1.5' : 'erp-btn-secondary text-xs py-1.5'}>
          <Printer size={13} /> {t('exp.statement')}
        </button>
      </div>

      {loading ? (
        <ErpLoadingState message={t('common.loading')} />
      ) : tab === 'list' ? (
        <div className="erp-card p-4 space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-4 gap-2">
            <input
              type="text"
              value={search}
              onChange={(e) => { setSearch(e.target.value); setPage(1); }}
              placeholder="Search ref, description, payee..."
              className="erp-input text-xs"
            />
            <select value={categoryFilter} onChange={(e) => { setCategoryFilter(e.target.value); setPage(1); }} className="erp-input text-xs">
              <option value="">All Categories</option>
              {categories.map((c) => (
                <option key={c.key} value={c.key}>{c.label}</option>
              ))}
            </select>
            <select value={statusFilter} onChange={(e) => { setStatusFilter(e.target.value); setPage(1); }} className="erp-input text-xs">
              <option value="all">All Statuses</option>
              <option value="approved">Approved</option>
              <option value="pending">Pending</option>
              <option value="rejected">Rejected</option>
              <option value="reversed">Reversed</option>
            </select>
            <button type="button" onClick={() => { setCategoryFilter(''); setStatusFilter('all'); setSearch(''); setPage(1); }} className="erp-btn-secondary text-xs">
              Clear Filters
            </button>
          </div>

          {items.length === 0 ? (
            <ErpEmptyState title={t('common.empty')} description="Record rent, electricity, internet, or maintenance expenses for this period." />
          ) : (
            <div className="overflow-x-auto">
              <table className="erp-table">
                <thead>
                  <tr>
                    <th>Expense #</th>
                    <th>Date (IST)</th>
                    <th>Category</th>
                    <th>Description / Payee</th>
                    <th>Method</th>
                    <th>Amount</th>
                    <th>Status</th>
                    <th>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {items.map((exp: any) => (
                    <tr key={exp._id}>
                      <td className="font-mono text-xs">{exp.expenseNumber}</td>
                      <td className="text-xs">{formatDateDMY(exp.dateKey)}</td>
                      <td className="text-xs font-semibold">{exp.categoryLabel}</td>
                      <td className="text-xs">
                        <p className="font-medium text-slate-900">{exp.description}</p>
                        <p className="text-[11px] text-slate-500">To: {exp.paidTo} {exp.receiptReference ? `• Ref: ${exp.receiptReference}` : ''}</p>
                      </td>
                      <td className="text-xs">{exp.paymentMethod}</td>
                      <td className="text-xs">
                        <div className="font-bold text-slate-900">{formatINR(Number(exp.amountPaise || 0) / 100)}</div>
                        <div className="text-[10px] text-slate-500">
                          Paid {formatINR(Number(exp.paidAmountPaise ?? (exp.paymentStatus === 'paid' ? exp.amountPaise : 0)) / 100)} · Bal {formatINR(Number(exp.balancePaise ?? 0) / 100)}
                        </div>
                      </td>
                      <td>
                        <div className="flex flex-col gap-1 items-start">
                          <ErpStatusBadge status={exp.approvalStatus} label={t(`status.${exp.approvalStatus}`)} />
                          <ErpStatusBadge status={exp.paymentStatus || 'paid'} />
                        </div>
                      </td>
                      <td className="space-x-2 whitespace-nowrap">
                        {canManage && exp.approvalStatus === 'pending' && (
                          <>
                            <button type="button" onClick={() => void handleApprove(exp._id)} className="text-xs font-semibold text-emerald-700 hover:underline cursor-pointer">
                              {t('common.approve')}
                            </button>
                            <button type="button" onClick={() => void handleReject(exp._id)} className="text-xs font-semibold text-rose-700 hover:underline cursor-pointer">
                              {t('common.reject')}
                            </button>
                          </>
                        )}
                        {canManage && exp.approvalStatus === 'approved' && Number(exp.balancePaise ?? 0) > 0 && (
                          <button
                            type="button"
                            onClick={() => {
                              setPayTarget(exp);
                              setPayForm({
                                amount: String(Number(exp.balancePaise || 0) / 100),
                                paymentMethod: exp.paymentMethod || 'Cash',
                                financialAccountId: exp.financialAccountId || '',
                                chequeCleared: false,
                                paymentDate: getIstDateKey(),
                                referenceNumber: '',
                                notes: '',
                                idempotencyKey: generateIdempotencyKey('gexpay'),
                              });
                            }}
                            className="text-xs font-semibold text-emerald-700 hover:underline cursor-pointer"
                          >
                            <Banknote size={12} className="inline mr-0.5" /> Settle / Pay
                          </button>
                        )}
                        {canManage && exp.approvalStatus !== 'reversed' && (
                          <button
                            type="button"
                            onClick={() => {
                              setReverseTarget(exp);
                              setRepAmount(String(exp.amount || Number(exp.amountPaise || 0) / 100));
                              setRepMethod(exp.paymentMethod || 'Cash');
                            }}
                            className="text-xs font-semibold text-blue-700 hover:underline cursor-pointer"
                          >
                            Reverse/Adjust
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <ErpPaginationBar page={pagination.page || page} totalPages={pagination.pages || 1} total={pagination.total || items.length} limit={30} onPageChange={setPage} />
        </div>
      ) : tab === 'summary' ? (
        <div className="erp-card p-4">
          <table className="erp-table">
            <thead>
              <tr>
                <th>Category</th>
                <th>Entries</th>
                <th>Cash Payouts</th>
                <th>UPI / Bank / Non-Cash</th>
                <th>Total Approved</th>
              </tr>
            </thead>
            <tbody>
              {(summaryData?.byCategory || []).map((c: any) => (
                <tr key={c.categoryKey}>
                  <td className="font-semibold">{c.categoryLabel}</td>
                  <td>{c.count}</td>
                  <td>{formatINR(Number(c.cashPaise || 0) / 100)}</td>
                  <td>{formatINR(Number(c.nonCashPaise || 0) / 100)}</td>
                  <td className="font-bold">{formatINR(Number(c.totalPaise || 0) / 100)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <ErpPrintLetterhead
          documentTitle="SHOP OPERATING EXPENSE STATEMENT"
          documentNumber={`EXP-${month}`}
          generatedAt={statementData?.generatedAt}
        >
          <div className="space-y-3 text-xs">
            <p><strong>Period:</strong> {statementData?.from} to {statementData?.to} | <strong>Total Approved:</strong> {formatINR(Number(statementData?.totalApprovedPaise || 0) / 100)}</p>
            <table className="erp-table">
              <thead>
                <tr><th>Ref</th><th>Date</th><th>Category</th><th>Payee</th><th>Method</th><th>Amount</th></tr>
              </thead>
              <tbody>
                {(statementData?.items || []).filter((i: any) => i.approvalStatus === 'approved').map((i: any) => (
                  <tr key={i._id}>
                    <td className="font-mono">{i.expenseNumber}</td>
                    <td>{i.dateKey}</td>
                    <td>{i.categoryLabel}</td>
                    <td>{i.paidTo} — {i.description}</td>
                    <td>{i.paymentMethod}</td>
                    <td className="font-bold">{formatINR(Number(i.amountPaise || 0) / 100)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </ErpPrintLetterhead>
      )}

      {/* Record Expense Modal */}
      <ErpModal open={createOpen} onClose={() => setCreateOpen(false)} title={t('exp.addBtn')} size="md">
        <form onSubmit={handleCreateExpense} className="space-y-3 text-xs">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block font-semibold mb-1">IST Date *</label>
              <input required type="date" value={expForm.expenseDate} onChange={(e) => setExpForm({ ...expForm, expenseDate: e.target.value })} className="erp-input" />
            </div>
            <div>
              <label className="block font-semibold mb-1">Category *</label>
              <select required value={expForm.categoryKey} onChange={(e) => setExpForm({ ...expForm, categoryKey: e.target.value })} className="erp-input">
                {categories.map((c) => <option key={c.key} value={c.key}>{c.label}</option>)}
              </select>
            </div>
          </div>
          <div>
            <label className="block font-semibold mb-1">Description *</label>
            <input required value={expForm.description} onChange={(e) => setExpForm({ ...expForm, description: e.target.value })} placeholder="e.g. Monthly shop rent" className="erp-input" />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block font-semibold mb-1">Amount (₹) *</label>
              <input required type="number" min="1" step="0.01" value={expForm.amount} onChange={(e) => setExpForm({ ...expForm, amount: e.target.value })} className="erp-input" />
            </div>
            <div>
              <label className="block font-semibold mb-1">Payment Status *</label>
              <select value={expForm.paymentStatus} onChange={(e) => setExpForm({ ...expForm, paymentStatus: e.target.value as any })} className="erp-input">
                <option value="paid">Paid Immediately</option>
                <option value="partial">Partially Paid</option>
                <option value="unpaid">Unpaid / Recognized Liability</option>
              </select>
            </div>
            {expForm.paymentStatus === 'partial' && (
              <div>
                <label className="block font-semibold mb-1">Paid Now (₹) *</label>
                <input required type="number" min="0.01" step="0.01" value={expForm.paidAmount} onChange={(e) => setExpForm({ ...expForm, paidAmount: e.target.value })} className="erp-input" />
              </div>
            )}
            <div>
              <label className="block font-semibold mb-1">Payment Method *</label>
              <select value={expForm.paymentMethod} onChange={(e) => setExpForm({ ...expForm, paymentMethod: e.target.value as any })} className="erp-input">
                <option value="Cash">Cash</option>
                <option value="UPI">UPI</option>
                <option value="Bank">Bank</option>
                <option value="Cheque">Cheque</option>
              </select>
            </div>
            {expForm.paymentStatus !== 'unpaid' && financeAccounts.length > 0 && (
              <div>
                <label className="block font-semibold mb-1">Source Cash / Bank Account</label>
                <select value={expForm.financialAccountId} onChange={(e) => setExpForm({ ...expForm, financialAccountId: e.target.value })} className="erp-input">
                  <option value="">Auto-select default ({expForm.paymentMethod})</option>
                  {financeAccounts.filter((a) => a.isActive !== false).map((a) => (
                    <option key={a._id} value={a._id}>{a.accountName}</option>
                  ))}
                </select>
              </div>
            )}
          </div>
          {expForm.paymentMethod === 'Cheque' && expForm.paymentStatus !== 'unpaid' && (
            <label className="flex items-center gap-2 cursor-pointer text-amber-900 bg-amber-50 p-2 rounded border border-amber-200">
              <input type="checkbox" checked={expForm.chequeCleared} onChange={(e) => setExpForm({ ...expForm, chequeCleared: e.target.checked })} />
              <span>Cheque already cleared (uncleared cheques will not reduce Bank book balance)</span>
            </label>
          )}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block font-semibold mb-1">Paid To / Vendor *</label>
              <input required value={expForm.paidTo} onChange={(e) => setExpForm({ ...expForm, paidTo: e.target.value })} placeholder="Landlord / Vendor name" className="erp-input" />
            </div>
            <div>
              <label className="block font-semibold mb-1">Bill / Receipt Reference</label>
              <input value={expForm.receiptReference} onChange={(e) => setExpForm({ ...expForm, receiptReference: e.target.value })} className="erp-input" />
            </div>
          </div>
          <label className="flex items-center gap-2 cursor-pointer">
            <input type="checkbox" checked={expForm.approveImmediately} onChange={(e) => setExpForm({ ...expForm, approveImmediately: e.target.checked })} />
            <span>Approve immediately (recognized in P&amp;L; posts Cash/Bank outflow only for paid amounts)</span>
          </label>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setCreateOpen(false)} className="erp-btn-secondary">{t('common.cancel')}</button>
            <button type="submit" disabled={saving} className="erp-btn-primary">{saving ? 'Saving...' : t('common.save')}</button>
          </div>
        </form>
      </ErpModal>

      {/* Follow-Up Settle / Pay Unpaid or Partial Expense Modal */}
      <ErpModal open={Boolean(payTarget)} onClose={() => !saving && setPayTarget(null)} title={`Settle Expense Balance — ${payTarget?.expenseNumber || ''}`} size="md">
        <form onSubmit={handlePayExpense} className="space-y-3 text-xs">
          <div className="p-2.5 rounded bg-slate-50 border flex justify-between">
            <span>Remaining Payable ({payTarget?.paidTo}):</span>
            <strong className="font-mono">{formatINR(Number(payTarget?.balancePaise || 0) / 100)}</strong>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block font-semibold mb-1">Pay Amount (₹) *</label>
              <input required type="number" step="0.01" min="0.01" value={payForm.amount} onChange={(e) => setPayForm({ ...payForm, amount: e.target.value })} className="erp-input font-mono font-bold" />
            </div>
            <div>
              <label className="block font-semibold mb-1">Payment Date (IST) *</label>
              <input required type="date" value={payForm.paymentDate} onChange={(e) => setPayForm({ ...payForm, paymentDate: e.target.value })} className="erp-input" />
            </div>
            <div>
              <label className="block font-semibold mb-1">Method *</label>
              <select value={payForm.paymentMethod} onChange={(e) => setPayForm({ ...payForm, paymentMethod: e.target.value as any })} className="erp-input">
                <option value="Cash">Cash</option>
                <option value="UPI">UPI</option>
                <option value="Bank">Bank</option>
                <option value="Cheque">Cheque</option>
              </select>
            </div>
            <div>
              <label className="block font-semibold mb-1">UTR / Reference #</label>
              <input value={payForm.referenceNumber} onChange={(e) => setPayForm({ ...payForm, referenceNumber: e.target.value })} className="erp-input font-mono" />
            </div>
            {financeAccounts.length > 0 && (
              <div className="col-span-2">
                <label className="block font-semibold mb-1">Source Account</label>
                <select value={payForm.financialAccountId} onChange={(e) => setPayForm({ ...payForm, financialAccountId: e.target.value })} className="erp-input">
                  <option value="">Auto-select default ({payForm.paymentMethod})</option>
                  {financeAccounts.filter((a) => a.isActive !== false).map((a) => (
                    <option key={a._id} value={a._id}>{a.accountName}</option>
                  ))}
                </select>
              </div>
            )}
          </div>
          <input value={payForm.notes} onChange={(e) => setPayForm({ ...payForm, notes: e.target.value })} placeholder="Settlement remarks" className="erp-input" />
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setPayTarget(null)} className="erp-btn-secondary">Cancel</button>
            <button type="submit" disabled={saving} className="erp-btn-primary">
              <CheckCircle2 size={14} /> {saving ? 'Posting...' : 'Record Expense Payment'}
            </button>
          </div>
        </form>
      </ErpModal>

      {/* New Category Modal */}
      <ErpModal open={catOpen} onClose={() => setCatOpen(false)} title={t('exp.addCategory')} size="md">
        <form onSubmit={handleCreateCategory} className="space-y-3 text-xs">
          <div>
            <label className="block font-semibold mb-1">Category Label *</label>
            <input required value={catForm.label} onChange={(e) => setCatForm({ ...catForm, label: e.target.value })} placeholder="e.g. Generator Diesel" className="erp-input" />
          </div>
          <div>
            <label className="block font-semibold mb-1">Description</label>
            <input value={catForm.description} onChange={(e) => setCatForm({ ...catForm, description: e.target.value })} className="erp-input" />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setCatOpen(false)} className="erp-btn-secondary">{t('common.cancel')}</button>
            <button type="submit" disabled={saving} className="erp-btn-primary">{t('common.save')}</button>
          </div>
        </form>
      </ErpModal>

      {/* Reverse / Adjust Modal */}
      <ErpModal open={Boolean(reverseTarget)} onClose={() => setReverseTarget(null)} title={t('exp.reverseAdjust')} size="md">
        <form onSubmit={handleReverseSubmit} className="space-y-3 text-xs">
          <p className="text-slate-600">
            Reversing <strong>{reverseTarget?.expenseNumber}</strong> preserves audit history (expenses are never silently deleted).
          </p>
          <div>
            <label className="block font-semibold mb-1">Mandatory Audit Reason *</label>
            <input required value={reverseReason} onChange={(e) => setReverseReason(e.target.value)} placeholder="Explain correction/reversal reason" className="erp-input" />
          </div>
          <label className="flex items-center gap-2 cursor-pointer">
            <input type="checkbox" checked={createReplacement} onChange={(e) => setCreateReplacement(e.target.checked)} />
            <span>Post replacement adjusted expense entry simultaneously</span>
          </label>
          {createReplacement && (
            <div className="grid grid-cols-2 gap-3 p-3 rounded bg-slate-50 border">
              <div>
                <label className="block font-semibold mb-1">Corrected Amount (₹) *</label>
                <input required type="number" min="1" step="0.01" value={repAmount} onChange={(e) => setRepAmount(e.target.value)} className="erp-input" />
              </div>
              <div>
                <label className="block font-semibold mb-1">Payment Method</label>
                <select value={repMethod} onChange={(e) => setRepMethod(e.target.value as any)} className="erp-input">
                  <option value="Cash">Cash</option>
                  <option value="UPI">UPI</option>
                  <option value="Bank">Bank</option>
                  <option value="Cheque">Cheque</option>
                </select>
              </div>
            </div>
          )}
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setReverseTarget(null)} className="erp-btn-secondary">{t('common.cancel')}</button>
            <button type="submit" disabled={saving} className="erp-btn-primary">{saving ? 'Processing...' : t('common.confirm')}</button>
          </div>
        </form>
      </ErpModal>
    </div>
  );
};
