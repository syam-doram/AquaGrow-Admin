import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  Banknote,
  Building2,
  CheckCircle2,
  Clock,
  ExternalLink,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  ShoppingBag,
  Truck,
  Wallet,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { clearErpApiCache, shopErpApi } from '../services/shopErpApi';
import { hasErpPermission, isFinancialRole } from '../rbac/erpPermissions';
import { formatDateDMY, formatErpError, formatINRFromPair } from '../utils/formatters';
import { SUPPLIER_PAYMENT_UPDATED_EVENT } from '../utils/supplierPaymentHelpers';
import { SupplierEditModal } from '../components/SupplierEditModal';
import {
  ErpEmptyState,
  ErpErrorBanner,
  ErpKpiCard,
  ErpLoadingState,
  ErpPageHeader,
  ErpPaginationBar,
  ErpRestrictedPanel,
  ErpStatusBadge,
  ErpSuccessBanner,
} from '../components/ErpUi';

function formatPaymentStatusBadge(status?: string): { label: string; tone: 'green' | 'amber' | 'red' | 'royal' | 'slate' } {
  switch (String(status || '').toUpperCase()) {
    case 'OVERDUE':
      return { label: 'OVERDUE', tone: 'red' };
    case 'UNPAID':
      return { label: 'UNPAID', tone: 'amber' };
    case 'PARTIAL':
      return { label: 'PARTIAL', tone: 'royal' };
    case 'PAID':
      return { label: 'PAID', tone: 'green' };
    case 'NO_DUES':
    default:
      return { label: 'NO DUES', tone: 'slate' };
  }
}

export const ErpSuppliersPage: React.FC = () => {
  const { user } = useAuth();
  const isFinancial = isFinancialRole(user?.role, user?.backendRole);
  const canCreate = hasErpPermission(user?.role, 'purchases:create', user?.backendRole, user?.permissions);

  const [q, setQ] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'true' | 'false'>('all');
  const [typeFilter, setTypeFilter] = useState('');
  const [paymentStatusFilter, setPaymentStatusFilter] = useState('');
  const [sortBy, setSortBy] = useState('name');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('asc');
  const [page, setPage] = useState(1);
  const limit = 25;

  const [suppliers, setSuppliers] = useState<any[]>([]);
  const [companies, setCompanies] = useState<any[]>([]);
  const [summary, setSummary] = useState<any>(null);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const [editModalOpen, setEditModalOpen] = useState(false);
  const [editingSupplier, setEditingSupplier] = useState<any | null>(null);

  const loadDirectory = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [supRes, compRes] = await Promise.all([
        shopErpApi.listSuppliers({
          q: q.trim() || undefined,
          isActive: statusFilter,
          supplierType: typeFilter || undefined,
          paymentStatus: isFinancial && paymentStatusFilter ? paymentStatusFilter : undefined,
          sortBy,
          sortDir,
          page,
          limit,
          paginate: true,
        }),
        shopErpApi.listCompanies({ isActive: 'true' }),
      ]);

      const rows = Array.isArray(supRes) ? supRes : supRes?.items || [];
      setSuppliers(rows);
      setTotal(supRes?.total ?? rows.length);
      setTotalPages(supRes?.totalPages ?? 1);
      setSummary(supRes?.summary || null);
      setCompanies(Array.isArray(compRes) ? compRes : compRes?.items || []);
    } catch (err) {
      setError(formatErpError(err));
    } finally {
      setLoading(false);
    }
  }, [q, statusFilter, typeFilter, paymentStatusFilter, sortBy, sortDir, page, isFinancial]);

  useEffect(() => {
    void loadDirectory();
  }, [loadDirectory]);

  useEffect(() => {
    const onPaymentUpdated = () => {
      clearErpApiCache();
      void loadDirectory();
    };
    window.addEventListener(SUPPLIER_PAYMENT_UPDATED_EVENT, onPaymentUpdated);
    return () => window.removeEventListener(SUPPLIER_PAYMENT_UPDATED_EVENT, onPaymentUpdated);
  }, [loadDirectory]);

  const handleSortToggle = (col: string) => {
    setPage(1);
    if (sortBy === col) {
      setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortBy(col);
      setSortDir(col === 'name' || col === 'code' ? 'asc' : 'desc');
    }
  };

  const resetFilters = () => {
    setQ('');
    setStatusFilter('all');
    setTypeFilter('');
    setPaymentStatusFilter('');
    setSortBy('name');
    setSortDir('asc');
    setPage(1);
  };

  return (
    <div className="space-y-5">
      <ErpPageHeader
        title="Supplier Management & Procurement Directory"
        subtitle="Manage wholesale suppliers, procurement commitments, verified payables, overdue bills & unallocated advances"
        breadcrumbs={[{ label: 'KAKATIYA AQUA NEEDS' }, { label: 'Supplier Management' }]}
        actions={
          canCreate && (
            <button
              type="button"
              data-testid="add-supplier-btn"
              onClick={() => {
                setEditingSupplier(null);
                setEditModalOpen(true);
              }}
              className="erp-btn-primary text-xs"
            >
              <Plus size={15} /> Add Supplier
            </button>
          )
        }
      />

      {error && <ErpErrorBanner message={error} onRetry={loadDirectory} onDismiss={() => setError(null)} />}
      {success && <ErpSuccessBanner message={success} onDismiss={() => setSuccess(null)} />}

      {/* 8 Canonical Backend KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
        <ErpKpiCard
          label="Total Suppliers"
          value={summary?.totalSuppliers ?? total}
          sublabel="Registered wholesale master"
          icon={<Truck size={18} />}
          tone="royal"
        />
        <ErpKpiCard
          label="Active Suppliers"
          value={summary?.activeSuppliers ?? suppliers.filter((s) => s.isActive !== false).length}
          sublabel={`${summary?.inactiveSuppliers ?? 0} inactive`}
          icon={<CheckCircle2 size={18} />}
          tone="emerald"
        />
        {isFinancial && (
          <>
            <ErpKpiCard
              label="Total Booked Purchases"
              value={formatINRFromPair(summary?.totalBookedPurchasesPaise)}
              sublabel="Posted GRNs + settlements"
              icon={<ShoppingBag size={18} />}
              tone="slate"
            />
            <ErpKpiCard
              label="Total Verified Payments"
              value={formatINRFromPair(summary?.totalVerifiedPaymentsPaise)}
              sublabel="Confirmed cash / bank / UPI / cleared cheques"
              icon={<Banknote size={18} />}
              tone="emerald"
            />
            <ErpKpiCard
              label="Outstanding Supplier Payable"
              value={formatINRFromPair(summary?.outstandingPayablePaise)}
              sublabel="Canonical unpaid liability"
              icon={<Wallet size={18} />}
              tone={Number(summary?.outstandingPayablePaise || 0) > 0 ? 'amber' : 'emerald'}
            />
            <ErpKpiCard
              label="Overdue Payable"
              value={formatINRFromPair(summary?.overduePayablePaise)}
              sublabel="Past credit due date"
              icon={<AlertTriangle size={18} />}
              tone={Number(summary?.overduePayablePaise || 0) > 0 ? 'rose' : 'slate'}
              onClick={() => {
                setPaymentStatusFilter('OVERDUE');
                setPage(1);
              }}
            />
            <ErpKpiCard
              label="Unallocated Supplier Advances"
              value={formatINRFromPair(summary?.unallocatedAdvancePaise)}
              sublabel="Available to allocate to POs"
              icon={<Clock size={18} />}
              tone="royal"
            />
            <ErpKpiCard
              label="Open PO Commitments"
              value={formatINRFromPair(summary?.openPoCommitmentPaise)}
              sublabel="Approved unreceived orders"
              icon={<Building2 size={18} />}
              tone="slate"
            />
          </>
        )}
      </div>

      {!isFinancial && (
        <ErpRestrictedPanel
          title="Financial Supplier Balances Redacted"
          description="Operational supplier directory and PO counts are visible. GSTIN, payment terms, bank details, booked payable totals, and ledgers require Owner or Finance Admin authorization."
        />
      )}

      {/* Search, Status, Type, Payment Status & Sort Filter Bar */}
      <div className="erp-card p-3 flex flex-wrap items-center justify-between gap-3">
        <div
          className={`grid grid-cols-1 sm:grid-cols-2 ${
            isFinancial ? 'lg:grid-cols-6' : 'lg:grid-cols-4'
          } gap-2.5 flex-1 min-w-[280px]`}
        >
          <div className="relative sm:col-span-2">
            <Search size={14} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              value={q}
              onChange={(e) => {
                setPage(1);
                setQ(e.target.value);
              }}
              placeholder="Search name, code, mobile, brand, city..."
              data-testid="supplier-search-input"
              className="erp-input text-xs"
              style={{ paddingLeft: '2.1rem' }}
            />
          </div>

          <select
            value={statusFilter}
            onChange={(e) => {
              setPage(1);
              setStatusFilter(e.target.value as any);
            }}
            aria-label="Filter supplier active status"
            className="erp-input text-xs"
          >
            <option value="all">All Statuses</option>
            <option value="true">Active Only</option>
            <option value="false">Inactive Only</option>
          </select>

          <select
            value={typeFilter}
            onChange={(e) => {
              setPage(1);
              setTypeFilter(e.target.value);
            }}
            aria-label="Filter supplier type"
            className="erp-input text-xs"
          >
            <option value="">All Supplier Types</option>
            <option value="manufacturer">Manufacturer</option>
            <option value="distributor">Distributor</option>
            <option value="wholesaler">Wholesaler</option>
            <option value="dealer">Dealer</option>
            <option value="other">Other</option>
          </select>

          {isFinancial && (
            <>
              <select
                value={paymentStatusFilter}
                onChange={(e) => {
                  setPage(1);
                  setPaymentStatusFilter(e.target.value);
                }}
                aria-label="Filter payment status"
                className="erp-input text-xs"
              >
                <option value="">All Payment Statuses</option>
                <option value="OVERDUE">Overdue Only</option>
                <option value="UNPAID">Unpaid</option>
                <option value="PARTIAL">Partially Paid</option>
                <option value="PAID">Paid</option>
                <option value="NO_DUES">No Dues</option>
              </select>

              <select
                value={`${sortBy}:${sortDir}`}
                onChange={(e) => {
                  const [sb, sd] = e.target.value.split(':');
                  setSortBy(sb || 'name');
                  setSortDir((sd as 'asc' | 'desc') || 'asc');
                  setPage(1);
                }}
                aria-label="Sort suppliers"
                className="erp-input text-xs"
              >
                <option value="name:asc">Sort: Name (A–Z)</option>
                <option value="code:asc">Sort: Code (A–Z)</option>
                <option value="outstanding:desc">Sort: Highest Payable</option>
                <option value="purchased:desc">Sort: Highest Purchased</option>
                <option value="paid:desc">Sort: Highest Verified Paid</option>
                <option value="lastPurchaseDate:desc">Sort: Latest Purchase</option>
                <option value="totalPurchaseOrders:desc">Sort: Most POs</option>
              </select>
            </>
          )}
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {(q || statusFilter !== 'all' || typeFilter || paymentStatusFilter || sortBy !== 'name') && (
            <button type="button" onClick={resetFilters} className="erp-btn-secondary text-xs py-1.5">
              Reset
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              clearErpApiCache();
              void loadDirectory();
            }}
            className="erp-btn-secondary text-xs"
          >
            <RefreshCw size={13} /> Refresh
          </button>
        </div>
      </div>

      {/* Full-Width 13-Column Directory Table */}
      {loading ? (
        <ErpLoadingState message="Loading canonical supplier directory..." />
      ) : (
        <div className="erp-card overflow-hidden">
          {suppliers.length === 0 ? (
            <ErpEmptyState
              title="No Wholesale Suppliers Found"
              description="Adjust active search or filters, or register a new wholesale supplier."
            />
          ) : (
            <>
              <div className="overflow-x-auto">
                <table className="w-full text-left erp-table [&>thead>tr>th]:px-1.5 [&>thead>tr>th]:py-2 [&>tbody>tr>td]:px-1.5 [&>tbody>tr>td]:py-2 text-[11px]">
                  <thead>
                    <tr>
                      <th className="cursor-pointer select-none whitespace-nowrap" onClick={() => handleSortToggle('code')}>
                        Code
                      </th>
                      <th className="cursor-pointer select-none" onClick={() => handleSortToggle('name')}>
                        Supplier Name
                      </th>
                      <th>Company &amp; Type</th>
                      <th>Mobile</th>
                      <th>Location</th>
                      <th
                        className="text-center cursor-pointer select-none whitespace-nowrap"
                        onClick={() => handleSortToggle('totalPurchaseOrders')}
                      >
                        POs
                      </th>
                      {isFinancial && (
                        <>
                          <th
                            className="text-right cursor-pointer select-none whitespace-nowrap"
                            onClick={() => handleSortToggle('purchased')}
                          >
                            Purchased
                          </th>
                          <th
                            className="text-right cursor-pointer select-none whitespace-nowrap"
                            onClick={() => handleSortToggle('paid')}
                          >
                            Verified Paid
                          </th>
                          <th
                            className="text-right cursor-pointer select-none whitespace-nowrap"
                            onClick={() => handleSortToggle('outstanding')}
                          >
                            Outstanding
                          </th>
                          <th className="whitespace-nowrap">Terms</th>
                        </>
                      )}
                      <th
                        className="cursor-pointer select-none whitespace-nowrap"
                        onClick={() => handleSortToggle('lastPurchaseDate')}
                      >
                        Last Purchase
                      </th>
                      {isFinancial && <th className="whitespace-nowrap">Status</th>}
                      <th className="text-right sticky right-0 bg-slate-50 shadow-[-4px_0_6px_-4px_rgba(0,0,0,0.08)]">Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {suppliers.map((s) => {
                      const payBadge = formatPaymentStatusBadge(s.paymentStatus);
                      const companiesText = Array.isArray(s.companyNames) && s.companyNames.length > 0
                        ? s.companyNames.slice(0, 1).join(', ') +
                          (s.companyNames.length > 1 ? ` +${s.companyNames.length - 1}` : '')
                        : '—';
                      const fullCompanies = Array.isArray(s.companyNames) ? s.companyNames.join(', ') : '';
                      const fullLoc = [s.city, s.state].filter(Boolean).join(', ') || '—';
                      const shortLoc = s.city || s.state || '—';
                      const advPaise = Number(s.unallocatedAdvancePaise || 0);

                      return (
                        <tr key={s._id} data-testid={`supplier-row-${s.code || s._id}`}>
                          <td className="font-mono font-semibold text-blue-900 whitespace-nowrap">
                            {s.code || 'SUP'}
                          </td>
                          <td className="min-w-[125px] max-w-[160px]">
                            <Link
                              to={`/erp/suppliers/${s._id}`}
                              className="font-bold text-slate-900 hover:text-blue-700 hover:underline leading-snug block"
                            >
                              {s.name}
                            </Link>
                            {s.isActive === false && (
                              <span className="mt-0.5 inline-block px-1.5 py-0.2 rounded bg-slate-200 text-slate-700 text-[9px] font-semibold">
                                INACTIVE
                              </span>
                            )}
                          </td>
                          <td className="max-w-[130px]">
                            <p className="text-slate-800 font-medium truncate" title={fullCompanies || companiesText}>
                              {companiesText}
                            </p>
                            <div className="mt-0.5">
                              <ErpStatusBadge status={s.supplierType || 'wholesaler'} />
                            </div>
                          </td>
                          <td className="font-mono whitespace-nowrap">{s.phoneNumber || '—'}</td>
                          <td className="text-slate-600 whitespace-nowrap" title={fullLoc}>
                            {shortLoc}
                          </td>
                          <td className="text-center font-semibold text-slate-800">
                            {s.totalPurchaseOrders ?? 0}
                          </td>

                          {isFinancial && (
                            <>
                              <td className="text-right font-semibold text-slate-900 whitespace-nowrap">
                                {formatINRFromPair(s.totalBookedPurchasesPaise)}
                              </td>
                              <td className="text-right font-semibold text-emerald-700 whitespace-nowrap">
                                {formatINRFromPair(s.totalVerifiedPaymentsPaise)}
                              </td>
                              <td className="text-right whitespace-nowrap">
                                <p
                                  className={`font-extrabold ${
                                    Number(s.overduePayablePaise || 0) > 0
                                      ? 'text-rose-700'
                                      : Number(s.outstandingPayablePaise || 0) > 0
                                        ? 'text-amber-800'
                                        : 'text-emerald-700'
                                  }`}
                                >
                                  {formatINRFromPair(s.outstandingPayablePaise)}
                                </p>
                                {advPaise > 0 && (
                                  <p className="text-[10px] text-sky-700 font-semibold">
                                    Adv: {formatINRFromPair(advPaise)}
                                  </p>
                                )}
                              </td>
                              <td className="whitespace-nowrap text-slate-700">
                                {Number(s.paymentTermsDays || 0) > 0 ? `${s.paymentTermsDays}d` : 'Due'}
                              </td>
                            </>
                          )}

                          <td className="whitespace-nowrap text-slate-600">
                            {s.lastPurchaseDate ? formatDateDMY(s.lastPurchaseDate) : '—'}
                          </td>

                          {isFinancial && (
                            <td>
                              <ErpStatusBadge
                                status={s.paymentStatus || 'NO_DUES'}
                                label={payBadge.label}
                                tone={payBadge.tone}
                              />
                              {Number(s.overduePayablePaise || 0) > 0 && (
                                <p className="text-[10px] text-rose-700 font-semibold mt-0.5 whitespace-nowrap">
                                  Overdue: {formatINRFromPair(s.overduePayablePaise)}
                                </p>
                              )}
                            </td>
                          )}

                          <td className="text-right whitespace-nowrap sticky right-0 bg-white shadow-[-4px_0_6px_-4px_rgba(0,0,0,0.06)]">
                            <div className="inline-flex items-center gap-1">
                              <Link
                                to={`/erp/suppliers/${s._id}`}
                                data-testid={`view-supplier-${s.code || s._id}`}
                                className="erp-btn-secondary py-1 px-1.5 text-[11px]"
                              >
                                Profile <ExternalLink size={10} />
                              </Link>
                              {canCreate && (
                                <button
                                  type="button"
                                  data-testid={`edit-supplier-${s.code || s._id}`}
                                  onClick={() => {
                                    setEditingSupplier(s);
                                    setEditModalOpen(true);
                                  }}
                                  className="erp-btn-secondary py-1 px-1.5 text-[11px]"
                                  title="Edit Supplier"
                                >
                                  <Pencil size={10} />
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              <ErpPaginationBar
                page={page}
                totalPages={totalPages}
                total={total}
                limit={limit}
                onPageChange={setPage}
              />
            </>
          )}
        </div>
      )}

      <SupplierEditModal
        open={editModalOpen}
        onClose={() => setEditModalOpen(false)}
        supplier={editingSupplier}
        companies={companies}
        isFinancial={isFinancial}
        onSaved={async (saved, isNew) => {
          setSuccess(
            isNew
              ? `Supplier "${saved?.name}" (${saved?.code || ''}) registered.`
              : `Supplier "${saved?.name}" updated.`
          );
          clearErpApiCache();
          await loadDirectory();
        }}
      />
    </div>
  );
};
