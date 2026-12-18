import React, { useCallback, useEffect, useState } from 'react';
import {
  ArrowLeftRight,
  Banknote,
  Building2,
  CheckCircle2,
  Download,
  Edit2,
  Eye,
  Landmark,
  Plus,
  Printer,
  RefreshCw,
  Scale,
  ShieldCheck,
  Wallet,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import {
  ErpEmptyState,
  ErpErrorBanner,
  ErpLoadingState,
  ErpModal,
  ErpPageHeader,
  ErpPaginationBar,
  ErpPrintLetterhead,
  ErpRestrictedPanel,
  ErpStatusBadge,
} from '../components/ErpUi';
import { hasErpPermission, isFinancialRole } from '../rbac/erpPermissions';
import { downloadCsvFromRows, shopErpApi } from '../services/shopErpApi';
import {
  formatDateDMY,
  formatErpError,
  formatINR,
  formatINRFromPair,
  generateIdempotencyKey,
  getIstDateKey,
  paiseToRupees,
  rupeesToPaise,
} from '../utils/formatters';

const SOURCE_MODULE_LABELS: Record<string, string> = {
  SALE_PAYMENT: 'Sale Receipt',
  FARMER_CREDIT_RECOVERY: 'Farmer Recovery',
  SALE_REFUND: 'Customer Refund',
  SUPPLIER_PAYMENT: 'Supplier Payment',
  SUPPLIER_ADVANCE: 'Supplier Advance',
  CONSIGNMENT_SETTLEMENT: 'Consignment Settlement',
  SUPPLIER_REFUND: 'Supplier Refund',
  PROCUREMENT_EXPENSE: 'Procurement Expense',
  OPERATING_EXPENSE: 'Operating Expense',
  PAYROLL_SALARY: 'Staff Salary',
  PAYROLL_ADVANCE: 'Staff Advance',
  INTERNAL_TRANSFER: 'Internal Transfer',
  CAPITAL_CONTRIBUTION: 'Capital Contribution',
  CAPITAL_DRAWING: 'Capital Drawing',
  LOAN_RECEIPT: 'Loan Receipt',
  LOAN_REPAYMENT: 'Loan Principal Repayment',
  BALANCE_ADJUSTMENT: 'Balance Adjustment',
  BUYER_PAYMENT_HOOK: 'Buyer Receipt Hook',
};

export const ErpCashBankPage: React.FC = () => {
  const { user } = useAuth();
  const isFinancial = isFinancialRole(user?.role, user?.backendRole);
  const canView = isFinancial && (hasErpPermission(user?.role, 'finance:accounts:view', user?.backendRole) || hasErpPermission(user?.role, 'finance:reports:view', user?.backendRole));
  const canManageAccounts = isFinancial && hasErpPermission(user?.role, 'finance:accounts:manage', user?.backendRole);
  const canTransfer = isFinancial && hasErpPermission(user?.role, 'finance:transfers:manage', user?.backendRole);
  const canEntries = isFinancial && hasErpPermission(user?.role, 'finance:entries:manage', user?.backendRole);

  const [dashboard, setDashboard] = useState<any>(null);
  const [txData, setTxData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [txLoading, setTxLoading] = useState(false);
  const [reconData, setReconData] = useState<any>(null);
  const [reconLoading, setReconLoading] = useState(false);
  const [reconStatusFilter, setReconStatusFilter] = useState('RECONCILIATION_REQUIRED');
  const [activeFinanceTab, setActiveFinanceTab] = useState<'register' | 'reconciliation'>('register');
  const [reconModalItem, setReconModalItem] = useState<any>(null);
  const [reconForm, setReconForm] = useState<{
    action: 'POST_TO_ACCOUNT' | 'MARK_PRE_CUTOFF' | 'DISMISS_AUDITED';
    financialAccountId: string;
    reason: string;
  }>({
    action: 'POST_TO_ACCOUNT',
    financialAccountId: '',
    reason: '',
  });
  const [error, setError] = useState<string | null>(null);
  const [showInactive, setShowInactive] = useState(false);

  // Register filters
  const [accountId, setAccountId] = useState('');
  const [accountTypeFilter, setAccountTypeFilter] = useState('');
  const [sourceModule, setSourceModule] = useState('');
  const [direction, setDirection] = useState('');
  const [paymentMethod, setPaymentMethod] = useState('');
  const [verificationStatus, setVerificationStatus] = useState('');
  const [from, setFrom] = useState(() => {
    const d = new Date();
    d.setDate(d.getDate() - 30);
    return getIstDateKey(d);
  });
  const [to, setTo] = useState(getIstDateKey());
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);

  // Modals
  const [accountModalOpen, setAccountModalOpen] = useState(false);
  const [editingAccount, setEditingAccount] = useState<any>(null);
  const [accForm, setAccForm] = useState<Record<string, any>>({
    accountCode: '',
    accountName: '',
    accountType: 'BANK',
    bankName: '',
    branchName: '',
    accountHolderName: '',
    accountNumber: '',
    ifscCode: '',
    upiId: '',
    directToLinkedBank: false,
    linkedBankAccountId: '',
    isDefaultCashCounter: false,
    isDefaultBank: false,
    isDefaultUpi: false,
    openingBalance: '',
    openingBalanceDate: getIstDateKey(),
    openingBalanceMode: 'CUTOFF_DATE' as 'CUTOFF_DATE' | 'FULL_HISTORICAL_BACKFILL',
    openingCutoffDate: getIstDateKey(),
    approveOpeningImmediately: false,
    openingBalanceNotes: '',
    notes: '',
  });

  const [openingModalAcc, setOpeningModalAcc] = useState<any>(null);
  const [openingForm, setOpeningForm] = useState({
    openingBalance: '',
    openingBalanceDate: getIstDateKey(),
    openingBalanceMode: 'CUTOFF_DATE' as 'CUTOFF_DATE' | 'FULL_HISTORICAL_BACKFILL',
    openingCutoffDate: getIstDateKey(),
    reason: '',
  });

  const [adjustModalAcc, setAdjustModalAcc] = useState<any>(null);
  const [adjustForm, setAdjustForm] = useState({
    direction: 'MONEY_IN' as 'MONEY_IN' | 'MONEY_OUT',
    amount: '',
    adjustmentDate: getIstDateKey(),
    reason: '',
    referenceNumber: '',
    idempotencyKey: '',
  });

  const [reconcileModalAcc, setReconcileModalAcc] = useState<any>(null);
  const [reconcileForm, setReconcileForm] = useState({
    externalReconciledBalance: '',
    externalStatementDate: getIstDateKey(),
    externalStatementNote: '',
  });

  const [detailAccount, setDetailAccount] = useState<any>(null);
  const [detailTx, setDetailTx] = useState<any>(null);

  const [transferModalOpen, setTransferModalOpen] = useState(false);
  const [transferForm, setTransferForm] = useState({
    fromAccountId: '',
    toAccountId: '',
    amount: '',
    transferDate: getIstDateKey(),
    transferType: 'CASH_TO_BANK',
    referenceNumber: '',
    notes: '',
    allowOverdraft: false,
    idempotencyKey: '',
  });

  const [entryModalOpen, setEntryModalOpen] = useState(false);
  const [entryForm, setEntryForm] = useState({
    entryType: 'CAPITAL_CONTRIBUTION',
    financialAccountId: '',
    amount: '',
    entryDate: getIstDateKey(),
    paymentMethod: 'Bank',
    counterpartyName: '',
    referenceNumber: '',
    notes: '',
    idempotencyKey: '',
  });

  const [saving, setSaving] = useState(false);

  const loadDashboard = useCallback(async () => {
    if (!canView) return;
    setLoading(true);
    setError(null);
    try {
      const res = await shopErpApi.listFinanceAccounts({ includeInactive: showInactive });
      setDashboard(res);
    } catch (e) {
      setError(formatErpError(e));
    } finally {
      setLoading(false);
    }
  }, [canView, showInactive]);

  const loadTransactions = useCallback(async () => {
    if (!canView) return;
    setTxLoading(true);
    try {
      const res = await shopErpApi.listFinanceTransactions({
        accountId: accountId || undefined,
        accountType: accountTypeFilter || undefined,
        sourceModule: sourceModule || undefined,
        direction: direction || undefined,
        paymentMethod: paymentMethod || undefined,
        verificationStatus: verificationStatus || undefined,
        from,
        to,
        search: search.trim() || undefined,
        page,
        limit: 25,
      });
      setTxData(res);
    } catch (e) {
      setError(formatErpError(e));
    } finally {
      setTxLoading(false);
    }
  }, [canView, accountId, accountTypeFilter, sourceModule, direction, paymentMethod, verificationStatus, from, to, search, page]);

  const loadReconciliationQueue = useCallback(async () => {
    if (!canView) return;
    setReconLoading(true);
    try {
      const res = await shopErpApi.listFinanceReconciliationQueue({
        status: reconStatusFilter || undefined,
        limit: 100,
      });
      setReconData(res);
    } catch {
      // Non-fatal if endpoint unavailable on older builds
    } finally {
      setReconLoading(false);
    }
  }, [canView, reconStatusFilter]);

  useEffect(() => {
    void loadDashboard();
  }, [loadDashboard]);

  useEffect(() => {
    void loadTransactions();
  }, [loadTransactions]);

  useEffect(() => {
    void loadReconciliationQueue();
  }, [loadReconciliationQueue]);

  const refreshAll = async () => {
    await Promise.all([loadDashboard(), loadTransactions(), loadReconciliationQueue()]);
  };

  if (!canView) {
    return (
      <div className="space-y-4">
        <ErpPageHeader title="Cash & Bank Accounts" subtitle="Financial account master and money movement register" />
        <ErpRestrictedPanel />
      </div>
    );
  }

  const accounts: any[] = dashboard?.accounts || [];
  const activeAccounts = accounts.filter((a) => a.isActive !== false);
  const bankAccounts = activeAccounts.filter((a) => a.accountType === 'BANK');
  const kpis = dashboard?.kpis || dashboard?.summary || {};
  const reconPendingCount =
    Number(kpis.reconciliationQueueCount ?? reconData?.countsByStatus?.RECONCILIATION_REQUIRED?.count ?? 0);
  const needsOwnerSetup =
    Number(kpis.unconfiguredOpeningAccountsCount ?? 0) > 0 || bankAccounts.length === 0;

  const openNewAccountModal = () => {
    setEditingAccount(null);
    setAccForm({
      accountCode: '',
      accountName: '',
      accountType: 'BANK',
      bankName: '',
      branchName: '',
      accountHolderName: 'KAKATIYA AQUA NEEDS',
      accountNumber: '',
      ifscCode: '',
      upiId: '',
      directToLinkedBank: true,
      linkedBankAccountId: bankAccounts[0]?._id || '',
      isDefaultCashCounter: false,
      isDefaultBank: false,
      isDefaultUpi: false,
      openingBalance: '',
      openingBalanceDate: getIstDateKey(),
      openingBalanceMode: 'CUTOFF_DATE',
      openingCutoffDate: getIstDateKey(),
      approveOpeningImmediately: false,
      openingBalanceNotes: '',
      notes: '',
    });
    setAccountModalOpen(true);
  };

  const openEditAccountModal = (acc: any) => {
    setEditingAccount(acc);
    setAccForm({
      accountCode: acc.accountCode || '',
      accountName: acc.accountName || '',
      accountType: acc.accountType || 'BANK',
      bankName: acc.bankName || '',
      branchName: acc.branchName || '',
      accountHolderName: acc.accountHolderName || '',
      accountNumber: '',
      maskedAccountNumber: acc.maskedAccountNumber || '',
      ifscCode: acc.ifscCode || '',
      upiId: acc.upiId || '',
      directToLinkedBank: Boolean(acc.directToLinkedBank),
      linkedBankAccountId: acc.linkedBankAccountId || '',
      isDefaultCashCounter: Boolean(acc.isDefaultCashCounter),
      isDefaultBank: Boolean(acc.isDefaultBank),
      isDefaultUpi: Boolean(acc.isDefaultUpi),
      notes: acc.notes || '',
      isActive: acc.isActive !== false,
    });
    setAccountModalOpen(true);
  };

  const handleSaveAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving) return;
    setSaving(true);
    setError(null);
    try {
      if (editingAccount) {
        await shopErpApi.updateFinanceAccount(editingAccount._id, {
          accountName: accForm.accountName,
          bankName: accForm.bankName || undefined,
          branchName: accForm.branchName || undefined,
          accountHolderName: accForm.accountHolderName || undefined,
          accountNumber: accForm.accountNumber || undefined,
          ifscCode: accForm.ifscCode || undefined,
          upiId: accForm.upiId || undefined,
          directToLinkedBank: Boolean(accForm.directToLinkedBank),
          linkedBankAccountId: accForm.linkedBankAccountId || undefined,
          isDefaultCashCounter: Boolean(accForm.isDefaultCashCounter),
          isDefaultBank: Boolean(accForm.isDefaultBank),
          isDefaultUpi: Boolean(accForm.isDefaultUpi),
          notes: accForm.notes || undefined,
          isActive: accForm.isActive,
        });
      } else {
        await shopErpApi.createFinanceAccount({
          ...accForm,
          openingBalance: accForm.approveOpeningImmediately && accForm.openingBalance ? Number(accForm.openingBalance) : 0,
        });
      }
      setAccountModalOpen(false);
      await refreshAll();
    } catch (err) {
      setError(formatErpError(err));
    } finally {
      setSaving(false);
    }
  };

  const handleApproveOpening = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!openingModalAcc || saving) return;
    setSaving(true);
    setError(null);
    try {
      await shopErpApi.approveAccountOpeningBalance(openingModalAcc._id, {
        openingBalance: Number(openingForm.openingBalance),
        openingBalanceDate: openingForm.openingBalanceDate,
        openingBalanceMode: openingForm.openingBalanceMode,
        openingCutoffDate:
          openingForm.openingBalanceMode === 'CUTOFF_DATE' ? openingForm.openingCutoffDate : undefined,
        reason: openingForm.reason,
      });
      setOpeningModalAcc(null);
      await refreshAll();
    } catch (err) {
      setError(formatErpError(err));
    } finally {
      setSaving(false);
    }
  };

  const handleResolveReconItem = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reconModalItem || saving) return;
    setSaving(true);
    setError(null);
    try {
      await shopErpApi.resolveFinanceReconciliationItem(reconModalItem._id, {
        action: reconForm.action,
        financialAccountId: reconForm.action === 'POST_TO_ACCOUNT' ? reconForm.financialAccountId : undefined,
        reason: reconForm.reason,
      });
      setReconModalItem(null);
      await refreshAll();
    } catch (err) {
      setError(formatErpError(err));
    } finally {
      setSaving(false);
    }
  };

  const handleAdjustBalance = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!adjustModalAcc || saving) return;
    setSaving(true);
    setError(null);
    try {
      await shopErpApi.adjustFinanceAccountBalance(
        adjustModalAcc._id,
        {
          direction: adjustForm.direction,
          amount: Number(adjustForm.amount),
          adjustmentDate: adjustForm.adjustmentDate,
          reason: adjustForm.reason,
          referenceNumber: adjustForm.referenceNumber || undefined,
        },
        adjustForm.idempotencyKey
      );
      setAdjustModalAcc(null);
      await refreshAll();
    } catch (err) {
      setError(formatErpError(err));
    } finally {
      setSaving(false);
    }
  };

  const handleReconcileStatement = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reconcileModalAcc || saving) return;
    setSaving(true);
    setError(null);
    try {
      await shopErpApi.reconcileFinanceAccountStatement(reconcileModalAcc._id, {
        externalReconciledBalance: Number(reconcileForm.externalReconciledBalance),
        externalStatementDate: reconcileForm.externalStatementDate,
        externalStatementNote: reconcileForm.externalStatementNote,
      });
      setReconcileModalAcc(null);
      await refreshAll();
    } catch (err) {
      setError(formatErpError(err));
    } finally {
      setSaving(false);
    }
  };

  const handleCreateTransfer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving) return;
    setSaving(true);
    setError(null);
    try {
      await shopErpApi.createFinanceTransfer(
        {
          fromAccountId: transferForm.fromAccountId,
          toAccountId: transferForm.toAccountId,
          amount: Number(transferForm.amount),
          transferDate: transferForm.transferDate,
          transferType: transferForm.transferType,
          referenceNumber: transferForm.referenceNumber || undefined,
          notes: transferForm.notes || undefined,
          allowOverdraft: transferForm.allowOverdraft,
        },
        transferForm.idempotencyKey
      );
      setTransferModalOpen(false);
      await refreshAll();
    } catch (err) {
      setError(formatErpError(err));
    } finally {
      setSaving(false);
    }
  };

  const handleCreateEntry = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving) return;
    setSaving(true);
    setError(null);
    try {
      await shopErpApi.createFinanceEntry(
        {
          entryType: entryForm.entryType,
          financialAccountId: entryForm.financialAccountId,
          amount: Number(entryForm.amount),
          entryDate: entryForm.entryDate,
          paymentMethod: entryForm.paymentMethod,
          counterpartyName: entryForm.counterpartyName,
          referenceNumber: entryForm.referenceNumber || undefined,
          notes: entryForm.notes || undefined,
        },
        entryForm.idempotencyKey
      );
      setEntryModalOpen(false);
      await refreshAll();
    } catch (err) {
      setError(formatErpError(err));
    } finally {
      setSaving(false);
    }
  };

  const inspectAccount = async (accId: string) => {
    try {
      const res = await shopErpApi.getFinanceAccount(accId, { from, to, limit: 50 });
      setDetailAccount(res);
    } catch (err) {
      setError(formatErpError(err));
    }
  };

  const inspectTransaction = async (txId: string) => {
    try {
      const res = await shopErpApi.getFinanceTransaction(txId);
      setDetailTx(res);
    } catch (err) {
      setError(formatErpError(err));
    }
  };

  const exportTransactionsCsv = () => {
    const rows = txData?.items || [];
    downloadCsvFromRows(
      `money-register-${from}-to-${to}.csv`,
      ['Ref', 'Date', 'Account', 'Source', 'Source Ref', 'Counterparty', 'Method', 'UTR/Ref', 'Direction', 'Amount (INR)', 'Running Bal (INR)', 'Status', 'Notes'],
      rows.map((r: any) => [
        r.transactionRef,
        r.transactionDateKey,
        r.accountName,
        SOURCE_MODULE_LABELS[r.sourceModule] || r.sourceModule,
        r.sourceNumber || r.sourceId,
        r.counterpartyName || '',
        r.paymentMethod,
        r.utrNumber || r.referenceNumber || '',
        r.direction,
        paiseToRupees(r.amountPaise).toFixed(2),
        paiseToRupees(r.runningBalancePaise).toFixed(2),
        r.verificationStatus,
        r.notes || '',
      ])
    );
  };

  const openTransferDialog = () => {
    const defaultFrom = activeAccounts.find((a) => a.accountType === 'CASH_COUNTER')?._id || activeAccounts[0]?._id || '';
    const defaultTo = activeAccounts.find((a) => a.accountType === 'BANK')?._id || activeAccounts[1]?._id || '';
    setTransferForm({
      fromAccountId: defaultFrom,
      toAccountId: defaultTo,
      amount: '',
      transferDate: getIstDateKey(),
      transferType: 'CASH_TO_BANK',
      referenceNumber: '',
      notes: '',
      allowOverdraft: false,
      idempotencyKey: generateIdempotencyKey('trf'),
    });
    setTransferModalOpen(true);
  };

  const openEntryDialog = () => {
    setEntryForm({
      entryType: 'CAPITAL_CONTRIBUTION',
      financialAccountId: bankAccounts[0]?._id || activeAccounts[0]?._id || '',
      amount: '',
      entryDate: getIstDateKey(),
      paymentMethod: 'Bank',
      counterpartyName: '',
      referenceNumber: '',
      notes: '',
      idempotencyKey: generateIdempotencyKey('caploan'),
    });
    setEntryModalOpen(true);
  };

  return (
    <div className="space-y-5">
      <ErpPageHeader
        title="Cash & Bank Accounts & Money Register"
        subtitle="Centralized immutable money movement register, Cash Counter & Bank book balances, internal transfers, external statement checks, and Capital/Loan entries"
        badge={dashboard?.istToday ? `IST ${dashboard.istToday}` : undefined}
        breadcrumbs={[{ label: 'KAKATIYA AQUA NEEDS' }, { label: 'Cash & Bank' }]}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            {canManageAccounts && (
              <button type="button" onClick={openNewAccountModal} className="erp-btn-secondary">
                <Plus size={14} /> Add Account
              </button>
            )}
            {canTransfer && (
              <button type="button" onClick={openTransferDialog} className="erp-btn-secondary">
                <ArrowLeftRight size={14} /> Internal Transfer
              </button>
            )}
            {canEntries && (
              <button type="button" onClick={openEntryDialog} className="erp-btn-primary">
                <Landmark size={14} /> Capital / Loan Entry
              </button>
            )}
            <button type="button" onClick={() => window.print()} className="erp-btn-secondary">
              <Printer size={14} /> Print
            </button>
            <button type="button" onClick={() => void refreshAll()} className="erp-btn-secondary">
              <RefreshCw size={14} /> Refresh
            </button>
          </div>
        }
      />

      {error && <ErpErrorBanner message={error} onRetry={() => void refreshAll()} onDismiss={() => setError(null)} />}

      {/* Clear Accounting & Reconciliation Notice */}
      <div className="p-3 rounded-xl border border-blue-200 bg-blue-50 text-xs text-blue-950 flex flex-wrap items-center justify-between gap-2">
        <span>
          <strong>Book vs External Statement Notice:</strong> Balances shown below are calculated exclusively from approved opening balances and verified Cash/Bank transactions in KAKATIYA AQUA NEEDS ERP (integer paise). External reconciled statement balances are recorded manually — <strong>no live bank feed/sync is active</strong>. Unverified payments and uncleared cheques never alter book balances.
        </span>
      </div>

      {/* Owner Setup & Cutoff Guidance Notice */}
      {needsOwnerSetup && (
        <div className="p-3.5 rounded-xl border border-amber-300 bg-amber-50 text-xs text-amber-950 flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="font-bold text-amber-900">
              Owner Opening Balance &amp; Bank Setup Required
            </p>
            <p className="text-amber-800 mt-0.5">
              Unconfigured accounts never fabricate opening cash/bank balances. Configure Shop Cash Counter, Business Bank(s), UPI destination bank (vs standalone clearing), Initial Capital/Loan balances, and choose Go-Live Cutoff Date vs Full Historical Backfill.
            </p>
          </div>
          {canManageAccounts && (
            <button type="button" onClick={openNewAccountModal} className="erp-btn-primary text-xs shrink-0">
              <Plus size={13} /> Add Bank / UPI Account
            </button>
          )}
        </div>
      )}

      {/* 8 Dashboard KPI Cards */}
      {loading ? (
        <ErpLoadingState />
      ) : (
        <>
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
            <div className="erp-card p-4 border-l-4 border-l-emerald-600">
              <p className="text-slate-500 font-semibold flex items-center gap-1.5"><Wallet size={14} /> Cash in Hand (Counter Book)</p>
              <p className="text-xl font-extrabold text-slate-900 mt-1">{formatINRFromPair(kpis.cashInHandPaise)}</p>
            </div>
            <div className="erp-card p-4 border-l-4 border-l-blue-600">
              <p className="text-slate-500 font-semibold flex items-center gap-1.5"><Building2 size={14} /> Bank Book Balances</p>
              <p className="text-xl font-extrabold text-blue-950 mt-1">{formatINRFromPair(kpis.bankBalancePaise)}</p>
            </div>
            <div className="erp-card p-4 border-l-4 border-l-indigo-500">
              <p className="text-slate-500 font-semibold">UPI Clearing Pools</p>
              <p className="text-xl font-extrabold text-indigo-900 mt-1">{formatINRFromPair(kpis.upiClearingBalancePaise)}</p>
              <p className="text-[10px] text-slate-500 mt-0.5">Direct-to-bank UPI settles immediately into linked Bank</p>
            </div>
            <div className="rounded-xl border border-blue-900 shadow-sm p-4 bg-blue-950 text-white">
              <p className="text-blue-200 font-semibold">Total Available Book Funds</p>
              <p className="text-xl font-extrabold mt-1">{formatINRFromPair(kpis.totalAvailableFundsPaise)}</p>
              <p className="text-[10px] text-blue-200 mt-0.5">{accounts.filter((a) => a.isActive !== false).length} active accounts</p>
            </div>
            <div className="erp-card p-4 bg-emerald-50/70 border border-emerald-200">
              <p className="text-emerald-800 font-semibold">Today&apos;s Receipts (In)</p>
              <p className="text-lg font-extrabold text-emerald-900 mt-1">+{formatINRFromPair(kpis.todaysReceiptsPaise)}</p>
            </div>
            <div className="erp-card p-4 bg-rose-50/70 border border-rose-200">
              <p className="text-rose-800 font-semibold">Today&apos;s Payments (Out)</p>
              <p className="text-lg font-extrabold text-rose-900 mt-1">-{formatINRFromPair(kpis.todaysPaymentsPaise)}</p>
            </div>
            <div className="erp-card p-4 bg-amber-50/70 border border-amber-200">
              <p className="text-amber-900 font-semibold">Pending Supplier Verification</p>
              <p className="text-lg font-extrabold text-amber-900 mt-1">{formatINRFromPair(kpis.pendingVerificationPaise)}</p>
              <p className="text-[10px] text-amber-700">{kpis.pendingVerificationCount || 0} unposted voucher(s)</p>
            </div>
            <div className="erp-card p-4 bg-slate-50 border border-slate-200">
              <p className="text-slate-700 font-semibold">Uncleared Cheques</p>
              <p className="text-lg font-extrabold text-slate-900 mt-1">{formatINRFromPair(kpis.unclearedChequesPaise)}</p>
              <p className="text-[10px] text-slate-500">{kpis.unclearedChequesCount || 0} awaiting clearance</p>
            </div>
          </div>

          {/* Configured Financial Accounts Master */}
          <div className="erp-card overflow-hidden">
            <div className="p-4 border-b border-slate-100 flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-bold text-slate-900">Configured Financial Accounts</h2>
                <p className="text-xs text-slate-500">Opening balances start at ₹0 until explicitly approved by authorized Finance roles.</p>
              </div>
              <label className="flex items-center gap-2 text-xs text-slate-600 cursor-pointer">
                <input
                  type="checkbox"
                  checked={showInactive}
                  onChange={(e) => setShowInactive(e.target.checked)}
                />
                Show Inactive Accounts
              </label>
            </div>

            {accounts.length === 0 ? (
              <div className="p-6">
                <ErpEmptyState
                  title="No Financial Accounts Created Yet"
                  description="Add Shop Cash Counter and Bank Account(s) or post your first verified cash/bank transaction to initialize defaults cleanly at ₹0."
                />
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="erp-table text-xs">
                  <thead>
                    <tr>
                      <th>Account</th>
                      <th>Type &amp; Routing</th>
                      <th>Masked Bank / UPI Details</th>
                      <th className="text-right">Opening Balance</th>
                      <th className="text-right">Book Balance</th>
                      <th className="text-right">Ext. Statement Check</th>
                      <th>Status</th>
                      <th className="text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {accounts.map((acc) => {
                      const extVar =
                        acc.externalReconciledBalancePaise != null
                          ? Number(acc.externalReconciledBalancePaise) - Number(acc.currentBalancePaise || 0)
                          : null;
                      return (
                        <tr key={acc._id} className={acc.isActive === false ? 'opacity-60' : ''}>
                          <td>
                            <div className="font-bold text-slate-900">{acc.accountName}</div>
                            <div className="font-mono text-[11px] text-slate-500">
                              {acc.accountCode}
                              {acc.isDefaultCashCounter && <span className="ml-1.5 px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-800 font-sans font-bold">Default Cash</span>}
                              {acc.isDefaultBank && <span className="ml-1.5 px-1.5 py-0.5 rounded bg-blue-100 text-blue-800 font-sans font-bold">Default Bank</span>}
                              {acc.isDefaultUpi && <span className="ml-1.5 px-1.5 py-0.5 rounded bg-indigo-100 text-indigo-800 font-sans font-bold">Default UPI</span>}
                            </div>
                          </td>
                          <td>
                            <ErpStatusBadge status={acc.accountType} />
                            {acc.accountType === 'UPI_CLEARING' && (
                              <div className="text-[10px] text-slate-600 mt-1">
                                {acc.directToLinkedBank ? `Direct -> ${acc.linkedBankAccountName || 'Linked Bank'}` : 'Standalone Clearing Pool'}
                              </div>
                            )}
                          </td>
                          <td className="text-slate-600">
                            {acc.bankName && <div>{acc.bankName}{acc.branchName ? ` · ${acc.branchName}` : ''}</div>}
                            {acc.maskedAccountNumber && <div className="font-mono">{acc.maskedAccountNumber}{acc.ifscCode ? ` · ${acc.ifscCode}` : ''}</div>}
                            {acc.upiId && <div className="font-mono text-indigo-700">{acc.upiId}</div>}
                            {!acc.bankName && !acc.maskedAccountNumber && !acc.upiId && '—'}
                          </td>
                          <td className="text-right">
                            {acc.openingBalanceApproved ? (
                              <>
                                <div className="font-mono font-semibold">{formatINRFromPair(acc.openingBalancePaise)}</div>
                                <div className="text-[10px]">
                                  <span className="text-emerald-700 font-semibold">
                                    Approved {acc.openingBalanceDate || ''} ({acc.openingBalanceMode === 'FULL_HISTORICAL_BACKFILL' ? 'Full Backfill' : `Cutoff ${acc.openingCutoffDate || acc.openingBalanceDate || ''}`})
                                  </span>
                                </div>
                              </>
                            ) : (
                              <>
                                <div className="font-semibold text-amber-800">Not Configured</div>
                                <div className="text-[10px] text-amber-700">Owner Opening Setup Pending</div>
                              </>
                            )}
                          </td>
                          <td className="text-right font-mono font-extrabold text-slate-900">
                            {formatINRFromPair(acc.currentBalancePaise)}
                          </td>
                          <td className="text-right">
                            {acc.externalReconciledBalancePaise != null ? (
                              <div>
                                <div className="font-mono font-semibold">{formatINRFromPair(acc.externalReconciledBalancePaise)}</div>
                                <div className={`text-[10px] font-mono ${extVar === 0 ? 'text-emerald-700' : 'text-rose-700'}`}>
                                  Diff: {extVar === 0 ? '₹0.00' : formatINR((extVar || 0) / 100)}
                                </div>
                              </div>
                            ) : (
                              <span className="text-slate-400">Not Checked</span>
                            )}
                          </td>
                          <td>
                            <ErpStatusBadge status={acc.isActive !== false ? 'active' : 'inactive'} />
                          </td>
                          <td className="text-right">
                            <div className="flex flex-wrap justify-end gap-1">
                              <button
                                type="button"
                                onClick={() => void inspectAccount(acc._id)}
                                className="px-2 py-1 rounded border border-slate-200 hover:bg-slate-50 text-[11px] font-semibold cursor-pointer"
                                title="View Statement & Audit History"
                              >
                                <Eye size={12} className="inline mr-0.5" /> Statement
                              </button>
                              {canManageAccounts && (
                                <>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setOpeningModalAcc(acc);
                                      setOpeningForm({
                                        openingBalance: acc.openingBalanceApproved ? String(paiseToRupees(acc.openingBalancePaise || 0)) : '',
                                        openingBalanceDate: acc.openingBalanceDate || getIstDateKey(),
                                        openingBalanceMode: acc.openingBalanceMode === 'FULL_HISTORICAL_BACKFILL' ? 'FULL_HISTORICAL_BACKFILL' : 'CUTOFF_DATE',
                                        openingCutoffDate: acc.openingCutoffDate || acc.openingBalanceDate || getIstDateKey(),
                                        reason: '',
                                      });
                                    }}
                                    className="px-2 py-1 rounded border border-emerald-200 text-emerald-800 hover:bg-emerald-50 text-[11px] font-semibold cursor-pointer"
                                  >
                                    <ShieldCheck size={12} className="inline mr-0.5" /> Opening
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setReconcileModalAcc(acc);
                                      setReconcileForm({
                                        externalReconciledBalance: acc.externalReconciledBalancePaise != null ? String(paiseToRupees(acc.externalReconciledBalancePaise)) : '',
                                        externalStatementDate: acc.externalStatementDate || getIstDateKey(),
                                        externalStatementNote: acc.externalStatementNote || '',
                                      });
                                    }}
                                    className="px-2 py-1 rounded border border-blue-200 text-blue-800 hover:bg-blue-50 text-[11px] font-semibold cursor-pointer"
                                  >
                                    <Scale size={12} className="inline mr-0.5" /> Reconcile
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setAdjustModalAcc(acc);
                                      setAdjustForm({
                                        direction: 'MONEY_IN',
                                        amount: '',
                                        adjustmentDate: getIstDateKey(),
                                        reason: '',
                                        referenceNumber: '',
                                        idempotencyKey: generateIdempotencyKey('adj'),
                                      });
                                    }}
                                    className="px-2 py-1 rounded border border-amber-200 text-amber-800 hover:bg-amber-50 text-[11px] font-semibold cursor-pointer"
                                  >
                                    Adjust
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => openEditAccountModal(acc)}
                                    className="px-2 py-1 rounded border border-slate-200 hover:bg-slate-50 text-[11px] cursor-pointer"
                                  >
                                    <Edit2 size={12} />
                                  </button>
                                </>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* Register vs Historical Reconciliation Queue Tabs */}
          <div className="flex flex-wrap items-center gap-2 no-print">
            <button
              type="button"
              onClick={() => setActiveFinanceTab('register')}
              className={`px-3.5 py-2 rounded-lg text-xs font-bold cursor-pointer border ${
                activeFinanceTab === 'register'
                  ? 'bg-blue-950 text-white border-blue-950'
                  : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
              }`}
            >
              Money Movement Register
            </button>
            <button
              type="button"
              onClick={() => setActiveFinanceTab('reconciliation')}
              className={`px-3.5 py-2 rounded-lg text-xs font-bold cursor-pointer border ${
                activeFinanceTab === 'reconciliation'
                  ? 'bg-amber-700 text-white border-amber-700'
                  : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
              }`}
            >
              Reconciliation-Required Queue ({reconPendingCount})
            </button>
          </div>

          {activeFinanceTab === 'reconciliation' ? (
            <div className="erp-card overflow-hidden">
              <div className="p-4 border-b border-slate-100 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-sm font-bold text-slate-900">Historical Reconciliation &amp; Account Mapping Queue</h2>
                  <p className="text-xs text-slate-500">
                    Historical payments, unmapped UPI receipts/payouts, and forensic anomalies awaiting explicit owner account assignment or cutoff verification. Never arbitrarily assigned to bank accounts.
                  </p>
                </div>
                <select
                  value={reconStatusFilter}
                  onChange={(e) => setReconStatusFilter(e.target.value)}
                  className="erp-input text-xs w-60"
                >
                  <option value="RECONCILIATION_REQUIRED">Pending Reconciliation ({reconData?.countsByStatus?.RECONCILIATION_REQUIRED?.count ?? 0})</option>
                  <option value="POSTED_TO_ACCOUNT">Posted to Account ({reconData?.countsByStatus?.POSTED_TO_ACCOUNT?.count ?? 0})</option>
                  <option value="MARKED_PRE_CUTOFF">Marked Pre-Cutoff ({reconData?.countsByStatus?.MARKED_PRE_CUTOFF?.count ?? 0})</option>
                  <option value="DISMISSED_AUDITED">Dismissed Audited ({reconData?.countsByStatus?.DISMISSED_AUDITED?.count ?? 0})</option>
                  <option value="">All Items</option>
                </select>
              </div>
              {reconLoading ? (
                <div className="p-6"><ErpLoadingState /></div>
              ) : (reconData?.items || []).length === 0 ? (
                <div className="p-6">
                  <ErpEmptyState title="No items in this queue view" description="All filtered reconciliation items have been resolved or none exist." />
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="erp-table text-xs">
                    <thead>
                      <tr>
                        <th>Date</th>
                        <th>Source Ref &amp; Module</th>
                        <th>Method &amp; Counterparty</th>
                        <th className="text-right">Amount</th>
                        <th>Reason / Forensic Summary</th>
                        <th>Status</th>
                        <th className="text-right">Resolve</th>
                      </tr>
                    </thead>
                    <tbody>
                      {(reconData?.items || []).map((it: any) => (
                        <tr key={it._id}>
                          <td>{it.transactionDateKey || '—'}</td>
                          <td>
                            <div className="font-mono font-bold text-slate-900">{it.sourceNumber || it.sourceId}</div>
                            <div className="text-[11px] text-slate-500">{it.sourceModule} · {it.category}</div>
                          </td>
                          <td>
                            <div>{it.paymentMethod || '—'} · <strong>{it.counterpartyName || 'N/A'}</strong></div>
                            {it.reasonCode && <div className="font-mono text-[10px] text-amber-800">{it.reasonCode}</div>}
                          </td>
                          <td className="text-right font-mono font-bold">
                            {it.amountPaise > 0 ? (
                              <span className={it.direction === 'MONEY_IN' ? 'text-emerald-700' : it.direction === 'MONEY_OUT' ? 'text-rose-700' : 'text-slate-800'}>
                                {it.direction === 'MONEY_IN' ? '+' : it.direction === 'MONEY_OUT' ? '-' : ''}{formatINRFromPair(it.amountPaise)}
                              </span>
                            ) : '—'}
                          </td>
                          <td className="max-w-md text-slate-700">{it.summary}</td>
                          <td>
                            <ErpStatusBadge status={it.status} />
                            {it.resolvedAccountName && <div className="text-[10px] text-slate-500 mt-0.5">{it.resolvedAccountName}</div>}
                          </td>
                          <td className="text-right">
                            {it.status === 'RECONCILIATION_REQUIRED' && canManageAccounts ? (
                              <button
                                type="button"
                                onClick={() => {
                                  const suggested = it.suggestedAccountType === 'CASH_COUNTER'
                                    ? activeAccounts.find((a) => a.accountType === 'CASH_COUNTER')?._id || ''
                                    : bankAccounts[0]?._id || '';
                                  setReconModalItem(it);
                                  setReconForm({
                                    action: it.direction === 'MONEY_IN' || it.direction === 'MONEY_OUT' ? 'POST_TO_ACCOUNT' : 'DISMISS_AUDITED',
                                    financialAccountId: suggested,
                                    reason: '',
                                  });
                                }}
                                className="px-2.5 py-1 rounded bg-amber-100 text-amber-900 hover:bg-amber-200 font-bold text-[11px] cursor-pointer"
                              >
                                Resolve
                              </button>
                            ) : (
                              <span className="text-[11px] text-slate-400">{it.resolutionNotes ? 'Verified' : '—'}</span>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          ) : (
          /* Centralized Money Movement Register */
          <div className="erp-card overflow-hidden">
            <div className="p-4 border-b border-slate-100 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                    <Banknote size={16} className="text-blue-700" /> Centralized Money Movement Register
                  </h2>
                  <p className="text-xs text-slate-500">
                    Append-only register linked to canonical sales, recoveries, supplier payments, expenses, payroll, transfers &amp; reversals.
                  </p>
                </div>
                <button type="button" onClick={exportTransactionsCsv} className="erp-btn-secondary text-xs">
                  <Download size={13} /> Export Register CSV
                </button>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-2 text-xs no-print">
                <input
                  value={search}
                  onChange={(e) => { setSearch(e.target.value); setPage(1); }}
                  placeholder="Search Ref / UTR / Party..."
                  className="erp-input text-xs lg:col-span-2"
                />
                <select value={accountId} onChange={(e) => { setAccountId(e.target.value); setPage(1); }} className="erp-input text-xs">
                  <option value="">All Accounts</option>
                  {accounts.map((a) => (
                    <option key={a._id} value={a._id}>{a.accountName}</option>
                  ))}
                </select>
                <select value={sourceModule} onChange={(e) => { setSourceModule(e.target.value); setPage(1); }} className="erp-input text-xs">
                  <option value="">All Modules</option>
                  {Object.entries(SOURCE_MODULE_LABELS).map(([k, v]) => (
                    <option key={k} value={k}>{v}</option>
                  ))}
                </select>
                <select value={direction} onChange={(e) => { setDirection(e.target.value); setPage(1); }} className="erp-input text-xs">
                  <option value="">All Directions</option>
                  <option value="MONEY_IN">Money In (+)</option>
                  <option value="MONEY_OUT">Money Out (-)</option>
                </select>
                <select value={paymentMethod} onChange={(e) => { setPaymentMethod(e.target.value); setPage(1); }} className="erp-input text-xs">
                  <option value="">All Methods</option>
                  <option value="Cash">Cash</option>
                  <option value="UPI">UPI</option>
                  <option value="Bank">Bank</option>
                  <option value="Cheque">Cheque</option>
                </select>
                <input type="date" value={from} onChange={(e) => { setFrom(e.target.value); setPage(1); }} className="erp-input text-xs" />
                <input type="date" value={to} onChange={(e) => { setTo(e.target.value); setPage(1); }} className="erp-input text-xs" />
              </div>
            </div>

            {txLoading ? (
              <ErpLoadingState />
            ) : !(txData?.items?.length > 0) ? (
              <div className="p-6">
                <ErpEmptyState title="No Money Movements Found" description="Adjust date or source filters to inspect financial register entries." />
              </div>
            ) : (
              <>
                <div className="overflow-x-auto">
                  <table className="erp-table text-xs">
                    <thead>
                      <tr>
                        <th>Tx Ref &amp; Date (IST)</th>
                        <th>Account</th>
                        <th>Module &amp; Source Ref</th>
                        <th>Counterparty</th>
                        <th>Method / UTR</th>
                        <th className="text-right">Inflow (+)</th>
                        <th className="text-right">Outflow (-)</th>
                        <th className="text-right">Running Bal</th>
                        <th>Status</th>
                        <th></th>
                      </tr>
                    </thead>
                    <tbody>
                      {txData.items.map((tx: any) => (
                        <tr key={tx._id} className={tx.verificationStatus === 'REVERSED' ? 'bg-slate-50/70' : tx.isReversal ? 'bg-amber-50/40' : ''}>
                          <td>
                            <div className="font-mono font-bold text-slate-900">{tx.transactionRef}</div>
                            <div className="text-[11px] text-slate-500">{tx.transactionDateKey}</div>
                          </td>
                          <td>
                            <div className="font-semibold text-slate-800">{tx.accountName}</div>
                            <div className="text-[10px] text-slate-500">{tx.accountType}</div>
                          </td>
                          <td>
                            <div className="font-semibold">{SOURCE_MODULE_LABELS[tx.sourceModule] || tx.sourceModule}</div>
                            <div className="font-mono text-[11px] text-slate-500">{tx.sourceNumber || tx.sourceId}</div>
                          </td>
                          <td className="text-slate-700">{tx.counterpartyName || '—'}</td>
                          <td>
                            <span className="font-semibold">{tx.paymentMethod}</span>
                            {(tx.utrNumber || tx.referenceNumber) && (
                              <div className="font-mono text-[10px] text-slate-500">{tx.utrNumber || tx.referenceNumber}</div>
                            )}
                          </td>
                          <td className="text-right font-mono font-bold text-emerald-700">
                            {tx.direction === 'MONEY_IN' ? `+${formatINRFromPair(tx.amountPaise)}` : '—'}
                          </td>
                          <td className="text-right font-mono font-bold text-rose-700">
                            {tx.direction === 'MONEY_OUT' ? `-${formatINRFromPair(tx.amountPaise)}` : '—'}
                          </td>
                          <td className="text-right font-mono text-slate-800">
                            {tx.runningBalancePaise != null ? formatINRFromPair(tx.runningBalancePaise) : '—'}
                          </td>
                          <td>
                            <ErpStatusBadge status={tx.isReversal ? 'COUNTER_REVERSAL' : tx.verificationStatus} />
                          </td>
                          <td className="text-right">
                            <button
                              type="button"
                              onClick={() => void inspectTransaction(tx._id)}
                              className="px-2 py-1 rounded border border-slate-200 hover:bg-slate-50 text-[11px] cursor-pointer"
                            >
                              <Eye size={12} />
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <div className="p-3 border-t border-slate-100">
                  <ErpPaginationBar
                    page={txData.pagination?.page || 1}
                    totalPages={txData.pagination?.totalPages || txData.pagination?.pages || 1}
                    total={txData.pagination?.total || 0}
                    limit={25}
                    onPageChange={setPage}
                  />
                </div>
              </>
            )}
          </div>
          )}
        </>
      )}

      {/* Account Create / Edit Modal */}
      <ErpModal
        open={accountModalOpen}
        onClose={() => !saving && setAccountModalOpen(false)}
        title={editingAccount ? `Edit Financial Account — ${editingAccount.accountName}` : 'Add Cash Counter / Bank / UPI Account'}
        size="lg"
      >
        <form onSubmit={handleSaveAccount} className="space-y-3 text-xs">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            {!editingAccount && (
              <div>
                <label className="font-semibold text-slate-700">Account Code *</label>
                <input
                  required
                  value={accForm.accountCode}
                  onChange={(e) => setAccForm((f) => ({ ...f, accountCode: e.target.value.toUpperCase() }))}
                  placeholder="e.g. HDFC-MAIN"
                  className="erp-input mt-1 font-mono"
                />
              </div>
            )}
            <div className={!editingAccount ? '' : 'sm:col-span-2'}>
              <label className="font-semibold text-slate-700">Account Name *</label>
              <input
                required
                value={accForm.accountName}
                onChange={(e) => setAccForm((f) => ({ ...f, accountName: e.target.value }))}
                placeholder="e.g. HDFC Current Account"
                className="erp-input mt-1"
              />
            </div>
            {!editingAccount && (
              <div>
                <label className="font-semibold text-slate-700">Account Type *</label>
                <select
                  value={accForm.accountType}
                  onChange={(e) => setAccForm((f) => ({ ...f, accountType: e.target.value }))}
                  className="erp-input mt-1"
                >
                  <option value="CASH_COUNTER">Cash Counter</option>
                  <option value="BANK">Bank Account</option>
                  <option value="UPI_CLEARING">UPI Clearing / QR</option>
                  <option value="OTHER">Other Financial Account</option>
                </select>
              </div>
            )}
          </div>

          {(accForm.accountType === 'BANK' || accForm.accountType === 'UPI_CLEARING') && (
            <div className="p-3 rounded-lg bg-slate-50 border border-slate-200 space-y-2.5">
              <p className="font-bold text-slate-800">Masked Bank / UPI Credentials</p>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                <input
                  value={accForm.bankName}
                  onChange={(e) => setAccForm((f) => ({ ...f, bankName: e.target.value }))}
                  placeholder="Bank Name (e.g. HDFC Bank)"
                  className="erp-input"
                />
                <input
                  value={accForm.accountHolderName}
                  onChange={(e) => setAccForm((f) => ({ ...f, accountHolderName: e.target.value }))}
                  placeholder="Account Holder Name"
                  className="erp-input"
                />
                <input
                  value={accForm.accountNumber}
                  onChange={(e) => setAccForm((f) => ({ ...f, accountNumber: e.target.value }))}
                  placeholder={editingAccount?.maskedAccountNumber ? `Keep ${editingAccount.maskedAccountNumber} or enter new` : 'Account # (stored masked XXXX1234)'}
                  className="erp-input font-mono"
                />
                <input
                  value={accForm.ifscCode}
                  onChange={(e) => setAccForm((f) => ({ ...f, ifscCode: e.target.value.toUpperCase() }))}
                  placeholder="IFSC Code"
                  className="erp-input font-mono"
                />
                <input
                  value={accForm.branchName}
                  onChange={(e) => setAccForm((f) => ({ ...f, branchName: e.target.value }))}
                  placeholder="Branch"
                  className="erp-input"
                />
                <input
                  value={accForm.upiId}
                  onChange={(e) => setAccForm((f) => ({ ...f, upiId: e.target.value }))}
                  placeholder="UPI VPA (e.g. shop@ybl)"
                  className="erp-input font-mono"
                />
              </div>

              {accForm.accountType === 'UPI_CLEARING' && (
                <div className="pt-2 border-t border-slate-200 grid grid-cols-1 sm:grid-cols-2 gap-3 items-center">
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={Boolean(accForm.directToLinkedBank)}
                      onChange={(e) => setAccForm((f) => ({ ...f, directToLinkedBank: e.target.checked }))}
                    />
                    <span>UPI receipts credit directly into linked Bank account (avoids duplicate balance)</span>
                  </label>
                  <select
                    value={accForm.linkedBankAccountId}
                    onChange={(e) => setAccForm((f) => ({ ...f, linkedBankAccountId: e.target.value }))}
                    className="erp-input"
                  >
                    <option value="">-- Linked Bank Account --</option>
                    {bankAccounts.map((b) => (
                      <option key={b._id} value={b._id}>{b.accountName} ({b.accountCode})</option>
                    ))}
                  </select>
                </div>
              )}
            </div>
          )}

          {!editingAccount && (
            <div className="p-3 rounded-lg bg-emerald-50/60 border border-emerald-200 space-y-2">
              <label className="flex items-center gap-2 font-semibold text-emerald-900 cursor-pointer">
                <input
                  type="checkbox"
                  checked={Boolean(accForm.approveOpeningImmediately)}
                  onChange={(e) => setAccForm((f) => ({ ...f, approveOpeningImmediately: e.target.checked }))}
                />
                Set and authorize verified Opening Balance now (leave unchecked to start safely at ₹0.00)
              </label>
              {accForm.approveOpeningImmediately && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    value={accForm.openingBalance}
                    onChange={(e) => setAccForm((f) => ({ ...f, openingBalance: e.target.value }))}
                    placeholder="Verified Opening Amount (₹, enter 0 only if ₹0)"
                    className="erp-input font-mono"
                  />
                  <select
                    value={accForm.openingBalanceMode}
                    onChange={(e) => setAccForm((f) => ({ ...f, openingBalanceMode: e.target.value as any }))}
                    className="erp-input"
                  >
                    <option value="CUTOFF_DATE">Go-Live Cutoff Date (no double-count before cutoff)</option>
                    <option value="FULL_HISTORICAL_BACKFILL">Full Historical Backfill Mode</option>
                  </select>
                  <input
                    type="date"
                    value={accForm.openingBalanceDate}
                    onChange={(e) => setAccForm((f) => ({ ...f, openingBalanceDate: e.target.value, openingCutoffDate: e.target.value }))}
                    className="erp-input"
                  />
                  <input
                    value={accForm.openingBalanceNotes}
                    onChange={(e) => setAccForm((f) => ({ ...f, openingBalanceNotes: e.target.value }))}
                    placeholder="Opening verification note"
                    className="erp-input"
                  />
                </div>
              )}
            </div>
          )}

          <div className="flex flex-wrap gap-4 pt-1">
            {accForm.accountType === 'CASH_COUNTER' && (
              <label className="flex items-center gap-1.5 cursor-pointer">
                <input type="checkbox" checked={Boolean(accForm.isDefaultCashCounter)} onChange={(e) => setAccForm((f) => ({ ...f, isDefaultCashCounter: e.target.checked }))} />
                Default Shop Cash Counter
              </label>
            )}
            {accForm.accountType === 'BANK' && (
              <label className="flex items-center gap-1.5 cursor-pointer">
                <input type="checkbox" checked={Boolean(accForm.isDefaultBank)} onChange={(e) => setAccForm((f) => ({ ...f, isDefaultBank: e.target.checked }))} />
                Default Bank Account
              </label>
            )}
            {accForm.accountType === 'UPI_CLEARING' && (
              <label className="flex items-center gap-1.5 cursor-pointer">
                <input type="checkbox" checked={Boolean(accForm.isDefaultUpi)} onChange={(e) => setAccForm((f) => ({ ...f, isDefaultUpi: e.target.checked }))} />
                Default UPI Account
              </label>
            )}
            {editingAccount && (
              <label className="flex items-center gap-1.5 cursor-pointer">
                <input type="checkbox" checked={accForm.isActive !== false} onChange={(e) => setAccForm((f) => ({ ...f, isActive: e.target.checked }))} />
                Account Active
              </label>
            )}
          </div>

          <input
            value={accForm.notes}
            onChange={(e) => setAccForm((f) => ({ ...f, notes: e.target.value }))}
            placeholder="Account notes"
            className="erp-input"
          />

          <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
            <button type="button" onClick={() => setAccountModalOpen(false)} className="erp-btn-secondary">Cancel</button>
            <button type="submit" disabled={saving} className="erp-btn-primary">
              <CheckCircle2 size={14} /> {saving ? 'Saving...' : editingAccount ? 'Update Account' : 'Create Account'}
            </button>
          </div>
        </form>
      </ErpModal>

      {/* Approve Opening Balance Modal */}
      <ErpModal
        open={Boolean(openingModalAcc)}
        onClose={() => !saving && setOpeningModalAcc(null)}
        title={`Authorize Opening Balance — ${openingModalAcc?.accountName || ''}`}
      >
        <form onSubmit={handleApproveOpening} className="space-y-3 text-xs">
          <div className="p-2.5 rounded bg-blue-50 border border-blue-200 text-blue-950">
            Explicitly enter verified ₹0.00 only if the actual starting balance was zero. Leave cutoff date mode selected to prevent double-counting prior historical transactions.
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="font-semibold text-slate-700">Verified Opening Balance (₹) *</label>
              <input
                type="number"
                step="0.01"
                min="0"
                required
                value={openingForm.openingBalance}
                onChange={(e) => setOpeningForm((f) => ({ ...f, openingBalance: e.target.value }))}
                placeholder="Enter verified balance"
                className="erp-input mt-1 font-mono"
              />
            </div>
            <div>
              <label className="font-semibold text-slate-700">Accounting Start Mode *</label>
              <select
                value={openingForm.openingBalanceMode}
                onChange={(e) => setOpeningForm((f) => ({ ...f, openingBalanceMode: e.target.value as any }))}
                className="erp-input mt-1"
              >
                <option value="CUTOFF_DATE">Go-Live Cutoff Date</option>
                <option value="FULL_HISTORICAL_BACKFILL">Full Historical Backfill</option>
              </select>
            </div>
            <div>
              <label className="font-semibold text-slate-700">Effective Date (IST) *</label>
              <input
                type="date"
                required
                value={openingForm.openingBalanceDate}
                onChange={(e) => setOpeningForm((f) => ({ ...f, openingBalanceDate: e.target.value }))}
                className="erp-input mt-1"
              />
            </div>
            {openingForm.openingBalanceMode === 'CUTOFF_DATE' && (
              <div>
                <label className="font-semibold text-slate-700">Cutoff Date (No Pre-Cutoff Double-Count) *</label>
                <input
                  type="date"
                  required
                  value={openingForm.openingCutoffDate}
                  onChange={(e) => setOpeningForm((f) => ({ ...f, openingCutoffDate: e.target.value }))}
                  className="erp-input mt-1"
                />
              </div>
            )}
          </div>
          <div>
            <label className="font-semibold text-slate-700">Mandatory Audit Reason *</label>
            <input
              required
              value={openingForm.reason}
              onChange={(e) => setOpeningForm((f) => ({ ...f, reason: e.target.value }))}
              placeholder="e.g. Owner verified physical cash / bank passbook closing on go-live date"
              className="erp-input mt-1"
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setOpeningModalAcc(null)} className="erp-btn-secondary">Cancel</button>
            <button type="submit" disabled={saving} className="erp-btn-primary">Approve Opening Balance</button>
          </div>
        </form>
      </ErpModal>

      {/* Balance Adjustment Modal */}
      <ErpModal
        open={Boolean(adjustModalAcc)}
        onClose={() => !saving && setAdjustModalAcc(null)}
        title={`Audited Balance Adjustment — ${adjustModalAcc?.accountName || ''}`}
      >
        <form onSubmit={handleAdjustBalance} className="space-y-3 text-xs">
          <div className="p-2.5 rounded bg-slate-50 border border-slate-200 flex justify-between">
            <span>Current Book Balance:</span>
            <strong className="font-mono">{formatINRFromPair(adjustModalAcc?.currentBalancePaise)}</strong>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="font-semibold text-slate-700">Direction *</label>
              <select
                value={adjustForm.direction}
                onChange={(e) => setAdjustForm((f) => ({ ...f, direction: e.target.value as any }))}
                className="erp-input mt-1"
              >
                <option value="MONEY_IN">Credit / Increase (+)</option>
                <option value="MONEY_OUT">Debit / Decrease (-)</option>
              </select>
            </div>
            <div>
              <label className="font-semibold text-slate-700">Amount (₹) *</label>
              <input
                type="number"
                step="0.01"
                min="0.01"
                required
                value={adjustForm.amount}
                onChange={(e) => setAdjustForm((f) => ({ ...f, amount: e.target.value }))}
                className="erp-input mt-1 font-mono"
              />
            </div>
            <div>
              <label className="font-semibold text-slate-700">Date (IST) *</label>
              <input
                type="date"
                required
                value={adjustForm.adjustmentDate}
                onChange={(e) => setAdjustForm((f) => ({ ...f, adjustmentDate: e.target.value }))}
                className="erp-input mt-1"
              />
            </div>
            <div>
              <label className="font-semibold text-slate-700">Reference / Slip #</label>
              <input
                value={adjustForm.referenceNumber}
                onChange={(e) => setAdjustForm((f) => ({ ...f, referenceNumber: e.target.value }))}
                className="erp-input mt-1"
              />
            </div>
          </div>
          <div>
            <label className="font-semibold text-slate-700">Mandatory Audit Reason *</label>
            <input
              required
              value={adjustForm.reason}
              onChange={(e) => setAdjustForm((f) => ({ ...f, reason: e.target.value }))}
              placeholder="Explain discrepancy / bank charge / interest reconciliation"
              className="erp-input mt-1"
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setAdjustModalAcc(null)} className="erp-btn-secondary">Cancel</button>
            <button type="submit" disabled={saving} className="erp-btn-primary">Post Adjustment</button>
          </div>
        </form>
      </ErpModal>

      {/* External Statement Check Modal */}
      <ErpModal
        open={Boolean(reconcileModalAcc)}
        onClose={() => !saving && setReconcileModalAcc(null)}
        title={`External Statement Check — ${reconcileModalAcc?.accountName || ''}`}
      >
        <form onSubmit={handleReconcileStatement} className="space-y-3 text-xs">
          <div className="p-2.5 rounded bg-blue-50 border border-blue-200 text-blue-950">
            Recording the external bank statement closing balance helps track discrepancies separately without altering your internal ERP Book Balance ({formatINRFromPair(reconcileModalAcc?.currentBalancePaise)}).
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="font-semibold text-slate-700">External Statement Balance (₹) *</label>
              <input
                type="number"
                step="0.01"
                required
                value={reconcileForm.externalReconciledBalance}
                onChange={(e) => setReconcileForm((f) => ({ ...f, externalReconciledBalance: e.target.value }))}
                className="erp-input mt-1 font-mono"
              />
            </div>
            <div>
              <label className="font-semibold text-slate-700">Statement Date *</label>
              <input
                type="date"
                required
                value={reconcileForm.externalStatementDate}
                onChange={(e) => setReconcileForm((f) => ({ ...f, externalStatementDate: e.target.value }))}
                className="erp-input mt-1"
              />
            </div>
          </div>
          <input
            value={reconcileForm.externalStatementNote}
            onChange={(e) => setReconcileForm((f) => ({ ...f, externalStatementNote: e.target.value }))}
            placeholder="Statement reference / reconciliation remarks"
            className="erp-input"
          />
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setReconcileModalAcc(null)} className="erp-btn-secondary">Cancel</button>
            <button type="submit" disabled={saving} className="erp-btn-primary">Save Statement Check</button>
          </div>
        </form>
      </ErpModal>

      {/* Internal Transfer Modal */}
      <ErpModal
        open={transferModalOpen}
        onClose={() => !saving && setTransferModalOpen(false)}
        title="Record Internal Account Transfer (Cash <-> Bank <-> UPI)"
        size="md"
      >
        <form onSubmit={handleCreateTransfer} className="space-y-3 text-xs">
          <div className="p-2.5 rounded bg-slate-50 border border-slate-200 text-slate-700">
            Creates paired atomic Debit &amp; Credit ledger legs. Internal transfers preserve total business funds and are excluded from P&amp;L Revenue &amp; Expenses.
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="font-semibold text-slate-700">Transfer Type *</label>
              <select
                value={transferForm.transferType}
                onChange={(e) => setTransferForm((f) => ({ ...f, transferType: e.target.value }))}
                className="erp-input mt-1"
              >
                <option value="CASH_TO_BANK">Cash Deposit into Bank</option>
                <option value="BANK_TO_CASH">Bank Withdrawal to Cash</option>
                <option value="BANK_TO_BANK">Bank-to-Bank Transfer</option>
                <option value="UPI_SETTLEMENT">UPI Clearing Settlement to Bank</option>
              </select>
            </div>
            <div>
              <label className="font-semibold text-slate-700">Transfer Date *</label>
              <input
                type="date"
                required
                value={transferForm.transferDate}
                onChange={(e) => setTransferForm((f) => ({ ...f, transferDate: e.target.value }))}
                className="erp-input mt-1"
              />
            </div>
            <div>
              <label className="font-semibold text-slate-700">From Account *</label>
              <select
                required
                value={transferForm.fromAccountId}
                onChange={(e) => setTransferForm((f) => ({ ...f, fromAccountId: e.target.value }))}
                className="erp-input mt-1"
              >
                <option value="">-- Select Source --</option>
                {activeAccounts.map((a) => (
                  <option key={a._id} value={a._id}>{a.accountName} ({formatINRFromPair(a.currentBalancePaise)})</option>
                ))}
              </select>
            </div>
            <div>
              <label className="font-semibold text-slate-700">To Account *</label>
              <select
                required
                value={transferForm.toAccountId}
                onChange={(e) => setTransferForm((f) => ({ ...f, toAccountId: e.target.value }))}
                className="erp-input mt-1"
              >
                <option value="">-- Select Destination --</option>
                {activeAccounts.map((a) => (
                  <option key={a._id} value={a._id}>{a.accountName} ({formatINRFromPair(a.currentBalancePaise)})</option>
                ))}
              </select>
            </div>
            <div>
              <label className="font-semibold text-slate-700">Amount (₹) *</label>
              <input
                type="number"
                step="0.01"
                min="0.01"
                required
                value={transferForm.amount}
                onChange={(e) => setTransferForm((f) => ({ ...f, amount: e.target.value }))}
                className="erp-input mt-1 font-mono font-bold"
              />
            </div>
            <div>
              <label className="font-semibold text-slate-700">Slip / UTR Reference</label>
              <input
                value={transferForm.referenceNumber}
                onChange={(e) => setTransferForm((f) => ({ ...f, referenceNumber: e.target.value }))}
                className="erp-input mt-1 font-mono"
              />
            </div>
          </div>
          <input
            value={transferForm.notes}
            onChange={(e) => setTransferForm((f) => ({ ...f, notes: e.target.value }))}
            placeholder="Transfer notes"
            className="erp-input"
          />
          <label className="flex items-center gap-2 cursor-pointer text-slate-600">
            <input
              type="checkbox"
              checked={transferForm.allowOverdraft}
              onChange={(e) => setTransferForm((f) => ({ ...f, allowOverdraft: e.target.checked }))}
            />
            Allow transfer even if source book balance is lower (before opening balance finalization)
          </label>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setTransferModalOpen(false)} className="erp-btn-secondary">Cancel</button>
            <button type="submit" disabled={saving} className="erp-btn-primary">Post Internal Transfer</button>
          </div>
        </form>
      </ErpModal>

      {/* Capital & Loan Entry Modal */}
      <ErpModal
        open={entryModalOpen}
        onClose={() => !saving && setEntryModalOpen(false)}
        title="Record Authorized Capital or Loan Principal Entry"
        size="md"
      >
        <form onSubmit={handleCreateEntry} className="space-y-3 text-xs">
          <div className="p-2.5 rounded bg-indigo-50 border border-indigo-200 text-indigo-950">
            Capital contributions/drawings &amp; loan principal receipts/repayments adjust Cash/Bank balances and remain excluded from Operating Profit. Record loan interest separately under Shop Operating Expenses (<strong>Loan Interest</strong>).
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="font-semibold text-slate-700">Entry Type *</label>
              <select
                value={entryForm.entryType}
                onChange={(e) => setEntryForm((f) => ({ ...f, entryType: e.target.value }))}
                className="erp-input mt-1"
              >
                <option value="CAPITAL_CONTRIBUTION">Owner Capital Contribution (+)</option>
                <option value="CAPITAL_DRAWING">Owner Capital Drawing (-)</option>
                <option value="LOAN_RECEIPT">Loan Principal Receipt (+)</option>
                <option value="LOAN_REPAYMENT">Loan Principal Repayment (-)</option>
              </select>
            </div>
            <div>
              <label className="font-semibold text-slate-700">Target Account *</label>
              <select
                required
                value={entryForm.financialAccountId}
                onChange={(e) => setEntryForm((f) => ({ ...f, financialAccountId: e.target.value }))}
                className="erp-input mt-1"
              >
                <option value="">-- Select Account --</option>
                {activeAccounts.map((a) => (
                  <option key={a._id} value={a._id}>{a.accountName} ({formatINRFromPair(a.currentBalancePaise)})</option>
                ))}
              </select>
            </div>
            <div>
              <label className="font-semibold text-slate-700">Counterparty / Owner / Lender *</label>
              <input
                required
                value={entryForm.counterpartyName}
                onChange={(e) => setEntryForm((f) => ({ ...f, counterpartyName: e.target.value }))}
                placeholder="e.g. Owner / SBI Term Loan"
                className="erp-input mt-1"
              />
            </div>
            <div>
              <label className="font-semibold text-slate-700">Amount (₹) *</label>
              <input
                type="number"
                step="0.01"
                min="0.01"
                required
                value={entryForm.amount}
                onChange={(e) => setEntryForm((f) => ({ ...f, amount: e.target.value }))}
                className="erp-input mt-1 font-mono font-bold"
              />
            </div>
            <div>
              <label className="font-semibold text-slate-700">Date (IST) *</label>
              <input
                type="date"
                required
                value={entryForm.entryDate}
                onChange={(e) => setEntryForm((f) => ({ ...f, entryDate: e.target.value }))}
                className="erp-input mt-1"
              />
            </div>
            <div>
              <label className="font-semibold text-slate-700">Method *</label>
              <select
                value={entryForm.paymentMethod}
                onChange={(e) => setEntryForm((f) => ({ ...f, paymentMethod: e.target.value }))}
                className="erp-input mt-1"
              >
                <option value="Bank">Bank Transfer</option>
                <option value="Cash">Cash</option>
                <option value="UPI">UPI</option>
                <option value="Cheque">Cheque</option>
              </select>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <input
              value={entryForm.referenceNumber}
              onChange={(e) => setEntryForm((f) => ({ ...f, referenceNumber: e.target.value }))}
              placeholder="UTR / Reference #"
              className="erp-input font-mono"
            />
            <input
              value={entryForm.notes}
              onChange={(e) => setEntryForm((f) => ({ ...f, notes: e.target.value }))}
              placeholder="Remarks / Audit Note"
              className="erp-input"
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setEntryModalOpen(false)} className="erp-btn-secondary">Cancel</button>
            <button type="submit" disabled={saving} className="erp-btn-primary">Post Balance Sheet Entry</button>
          </div>
        </form>
      </ErpModal>

      {/* Account Statement Drawer / Modal */}
      <ErpModal
        open={Boolean(detailAccount)}
        onClose={() => setDetailAccount(null)}
        title={`Account Statement — ${detailAccount?.account?.accountName || ''}`}
        size="xl"
      >
        {detailAccount && (
          <ErpPrintLetterhead documentTitle={`FINANCIAL ACCOUNT STATEMENT — ${detailAccount.account.accountName}`} generatedAt={new Date().toISOString()}>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
              <div className="p-2.5 rounded bg-slate-50 border">
                <p className="text-slate-500">Opening Balance</p>
                <p className="font-mono font-bold">{formatINRFromPair(detailAccount.account.openingBalancePaise)}</p>
              </div>
              <div className="p-2.5 rounded bg-blue-50 border border-blue-200">
                <p className="text-blue-700">Current Book Balance</p>
                <p className="font-mono font-extrabold text-blue-950">{formatINRFromPair(detailAccount.account.currentBalancePaise)}</p>
              </div>
              <div className="p-2.5 rounded bg-slate-50 border">
                <p className="text-slate-500">Ext. Reconciled</p>
                <p className="font-mono font-bold">
                  {detailAccount.account.externalReconciledBalancePaise != null ? formatINRFromPair(detailAccount.account.externalReconciledBalancePaise) : 'Not Checked'}
                </p>
              </div>
              <div className="p-2.5 rounded bg-slate-50 border">
                <p className="text-slate-500">Statement Discrepancy</p>
                <p className="font-mono font-bold">
                  {detailAccount.account.reconciledVariancePaise != null ? formatINR(detailAccount.account.reconciledVariancePaise / 100) : '—'}
                </p>
              </div>
            </div>

            <div className="overflow-x-auto max-h-80">
              <table className="erp-table text-xs">
                <thead>
                  <tr>
                    <th>Ref</th>
                    <th>Date</th>
                    <th>Module</th>
                    <th>Counterparty / Notes</th>
                    <th className="text-right">In / Out</th>
                    <th className="text-right">Running Bal</th>
                  </tr>
                </thead>
                <tbody>
                  {(detailAccount.transactions || []).map((tx: any) => (
                    <tr key={tx._id}>
                      <td className="font-mono">{tx.transactionRef}</td>
                      <td>{tx.transactionDateKey}</td>
                      <td>{SOURCE_MODULE_LABELS[tx.sourceModule] || tx.sourceModule}</td>
                      <td>{tx.counterpartyName ? `${tx.counterpartyName} · ` : ''}{tx.notes || ''}</td>
                      <td className={`text-right font-mono font-bold ${tx.direction === 'MONEY_IN' ? 'text-emerald-700' : 'text-rose-700'}`}>
                        {tx.direction === 'MONEY_IN' ? '+' : '-'}{formatINRFromPair(tx.amountPaise)}
                      </td>
                      <td className="text-right font-mono">{formatINRFromPair(tx.runningBalancePaise)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="flex justify-end gap-2 no-print">
              <button type="button" onClick={() => window.print()} className="erp-btn-secondary">
                <Printer size={13} /> Print Account Statement
              </button>
              <button type="button" onClick={() => setDetailAccount(null)} className="erp-btn-primary">Close</button>
            </div>
          </ErpPrintLetterhead>
        )}
      </ErpModal>

      {/* Transaction Detail Modal */}
      <ErpModal
        open={Boolean(detailTx)}
        onClose={() => setDetailTx(null)}
        title={`Register Entry Details — ${detailTx?.transaction?.transactionRef || ''}`}
        size="lg"
      >
        {detailTx?.transaction && (
          <div className="space-y-3 text-xs">
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 p-3 rounded-lg bg-slate-50 border">
              <div><p className="text-slate-500">Account</p><strong>{detailTx.transaction.accountName}</strong></div>
              <div><p className="text-slate-500">Source Module</p><strong>{SOURCE_MODULE_LABELS[detailTx.transaction.sourceModule] || detailTx.transaction.sourceModule}</strong></div>
              <div><p className="text-slate-500">Source Ref</p><strong className="font-mono">{detailTx.transaction.sourceNumber || detailTx.transaction.sourceId}</strong></div>
              <div><p className="text-slate-500">Amount ({detailTx.transaction.direction})</p><strong className="font-mono text-sm">{formatINRFromPair(detailTx.transaction.amountPaise)}</strong></div>
              <div><p className="text-slate-500">Method / Ref</p><strong>{detailTx.transaction.paymentMethod} {detailTx.transaction.utrNumber || detailTx.transaction.referenceNumber || ''}</strong></div>
              <div><p className="text-slate-500">Posted / Verified By</p><strong>{detailTx.transaction.verifiedByName || detailTx.transaction.recordedByName || detailTx.transaction.recordedBy}</strong></div>
            </div>
            {detailTx.transaction.notes && <p className="p-2.5 rounded bg-slate-50 border"><strong>Notes:</strong> {detailTx.transaction.notes}</p>}
            {detailTx.pairedTransferTransactions?.length > 0 && (
              <div className="p-2.5 rounded bg-blue-50 border border-blue-200">
                <strong>Paired Transfer Leg:</strong>{' '}
                {detailTx.pairedTransferTransactions.map((p: any) => `${p.transactionRef} (${p.direction} on ${p.accountName})`).join(', ')}
              </div>
            )}
            {detailTx.linkedReversalTransaction && (
              <div className="p-2.5 rounded bg-amber-50 border border-amber-200">
                <strong>Linked Reversal Entry:</strong>{' '}
                {detailTx.linkedReversalTransaction.transactionRef} ({formatDateDMY(detailTx.linkedReversalTransaction.transactionDate)}) — {detailTx.linkedReversalTransaction.reversalReason || detailTx.linkedReversalTransaction.notes}
              </div>
            )}
          </div>
        )}
      </ErpModal>

      {/* Resolve Reconciliation Item Modal */}
      <ErpModal
        open={Boolean(reconModalItem)}
        onClose={() => !saving && setReconModalItem(null)}
        title={`Resolve Queue Item — ${reconModalItem?.sourceNumber || reconModalItem?.sourceId || ''}`}
        size="md"
      >
        {reconModalItem && (
          <form onSubmit={handleResolveReconItem} className="space-y-3 text-xs">
            <div className="p-3 rounded-lg bg-slate-50 border border-slate-200 space-y-1">
              <div className="flex justify-between font-bold text-slate-900">
                <span>{reconModalItem.sourceModule} · {reconModalItem.paymentMethod || 'N/A'}</span>
                {reconModalItem.amountPaise > 0 && (
                  <span className="font-mono">{formatINRFromPair(reconModalItem.amountPaise)}</span>
                )}
              </div>
              <p className="text-slate-600">{reconModalItem.summary}</p>
            </div>
            <div>
              <label className="font-semibold text-slate-700">Resolution Action *</label>
              <select
                value={reconForm.action}
                onChange={(e) => setReconForm((f) => ({ ...f, action: e.target.value as any }))}
                className="erp-input mt-1"
              >
                {['MONEY_IN', 'MONEY_OUT'].includes(reconModalItem.direction) && (
                  <option value="POST_TO_ACCOUNT">Map &amp; Post to Verified Cash / Bank Account</option>
                )}
                <option value="MARK_PRE_CUTOFF">Already Included in Verified Opening Balance (Pre-Cutoff)</option>
                <option value="DISMISS_AUDITED">Dismiss / Confirmed Reviewed Non-Cash / Duplicate</option>
              </select>
            </div>
            {reconForm.action === 'POST_TO_ACCOUNT' && (
              <div>
                <label className="font-semibold text-slate-700">Target Verified Account *</label>
                <select
                  required
                  value={reconForm.financialAccountId}
                  onChange={(e) => setReconForm((f) => ({ ...f, financialAccountId: e.target.value }))}
                  className="erp-input mt-1"
                >
                  <option value="">-- Select Verified Account --</option>
                  {activeAccounts.map((a) => (
                    <option key={a._id} value={a._id}>
                      {a.accountName} ({a.accountType}) — Book {formatINRFromPair(a.currentBalancePaise)}
                    </option>
                  ))}
                </select>
              </div>
            )}
            <div>
              <label className="font-semibold text-slate-700">Owner Verification / Audit Reason *</label>
              <input
                required
                value={reconForm.reason}
                onChange={(e) => setReconForm((f) => ({ ...f, reason: e.target.value }))}
                placeholder="e.g. Verified against SBI bank passbook UTR / physical register"
                className="erp-input mt-1"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setReconModalItem(null)} className="erp-btn-secondary">Cancel</button>
              <button type="submit" disabled={saving} className="erp-btn-primary">Confirm Resolution</button>
            </div>
          </form>
        )}
      </ErpModal>
    </div>
  );
};
