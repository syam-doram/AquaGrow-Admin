import React, { useState } from 'react';
import { Calendar, Download, FileText, Printer, Search, Tag } from 'lucide-react';
import { Link } from 'react-router-dom';
import { formatDateDMY, formatINRFromPair } from '../utils/formatters';
import { ErpEmptyState, ErpStatusBadge } from './ErpUi';

export interface DateWisePurchaseHistoryProps {
  data: any;
  loading?: boolean;
  cultures?: any[];
  fixedCultureId?: string;
  filters: {
    from: string;
    to: string;
    cultureId: string;
    category: string;
    paymentMode: 'all' | 'cash' | 'credit';
    q: string;
    sortOrder: 'asc' | 'desc';
  };
  onFiltersChange: (next: DateWisePurchaseHistoryProps['filters']) => void;
  onApply: () => void;
  onPrint?: () => void;
  onDownloadPdf?: () => void;
  downloadingPdf?: boolean;
}

export const DateWisePurchaseHistoryView: React.FC<DateWisePurchaseHistoryProps> = ({
  data,
  loading = false,
  cultures = [],
  fixedCultureId,
  filters,
  onFiltersChange,
  onApply,
  onPrint,
  onDownloadPdf,
  downloadingPdf = false,
}) => {
  const [viewMode, setViewMode] = useState<'date_grouped' | 'flat_items'>('date_grouped');

  const dateGroups: any[] = Array.isArray(data?.dateGroups) ? data.dateGroups : [];
  const productRows: any[] = Array.isArray(data?.productRows) ? data.productRows : [];
  const catBreak = data?.categoryBreakdown || {};
  const availableCultures = Array.isArray(data?.cultures) && data.cultures.length > 0 ? data.cultures : cultures;

  const setField = (patch: Partial<DateWisePurchaseHistoryProps['filters']>) =>
    onFiltersChange({ ...filters, ...patch });

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-xs font-bold uppercase text-slate-700">
            Date-Wise &amp; Invoice-Wise Product Purchase History ({data?.billCount ?? data?.invoices?.length ?? 0} bills · {productRows.length} items)
          </h3>
          <p className="text-[11px] text-slate-500">
            Uses historical invoice snapshots (approved rates, discounts &amp; GST). Cancelled/draft invoices are excluded. Cash &amp; Credit totals stay separated.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-lg border border-slate-200 overflow-hidden text-xs">
            <button
              type="button"
              onClick={() => setViewMode('date_grouped')}
              className={`px-2.5 py-1 font-semibold ${viewMode === 'date_grouped' ? 'bg-slate-900 text-white' : 'bg-white text-slate-600'}`}
            >
              Date &amp; Invoice View
            </button>
            <button
              type="button"
              onClick={() => setViewMode('flat_items')}
              className={`px-2.5 py-1 font-semibold ${viewMode === 'flat_items' ? 'bg-slate-900 text-white' : 'bg-white text-slate-600'}`}
            >
              Flat Product Rows
            </button>
          </div>
          {onPrint && (
            <button type="button" onClick={onPrint} className="erp-btn-secondary text-xs py-1.5 px-2.5">
              <Printer size={13} /> Print Statement
            </button>
          )}
          {onDownloadPdf && (
            <button
              type="button"
              disabled={downloadingPdf}
              onClick={onDownloadPdf}
              data-testid="download-purchase-history-pdf-btn"
              className="erp-btn-primary text-xs py-1.5 px-2.5 disabled:opacity-60"
            >
              <Download size={13} /> {downloadingPdf ? 'Generating PDF...' : 'Download PDF'}
            </button>
          )}
        </div>
      </div>

      {/* Period Cash vs Credit & Category Summary Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs">
        <div className="p-3 rounded-lg bg-blue-50 border border-blue-200">
          <span className="text-blue-700 text-[11px] block">Selected Period Total</span>
          <strong className="text-base text-blue-950 font-mono">{formatINRFromPair(data?.totalPurchasedPaise, data?.totalPurchased)}</strong>
        </div>
        <div className="p-3 rounded-lg bg-emerald-50 border border-emerald-200">
          <span className="text-emerald-700 text-[11px] block">Cash / Instant Purchases</span>
          <strong className="text-base text-emerald-900 font-mono">{formatINRFromPair(data?.cashPurchasedPaise, data?.cashPurchased)}</strong>
        </div>
        <div className="p-3 rounded-lg bg-amber-50 border border-amber-200">
          <span className="text-amber-800 text-[11px] block">Credit / Appu Purchases</span>
          <strong className="text-base text-amber-950 font-mono">{formatINRFromPair(data?.creditPurchasedPaise, data?.creditPurchased)}</strong>
        </div>
        <div className="p-3 rounded-lg bg-slate-50 border border-slate-200">
          <span className="text-slate-600 text-[11px] block">Approved Returns Credited</span>
          <strong className="text-base text-slate-900 font-mono">{formatINRFromPair(data?.totalReturnedPaise, data?.totalReturned)}</strong>
        </div>
      </div>

      {/* Category Totals Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-[11px] bg-slate-50 border border-slate-200 rounded-lg p-2.5">
        {(['Feed', 'Medicine', 'Minerals', 'Other'] as const).map((cat) => (
          <div key={cat} className="flex items-center justify-between px-2 py-1 rounded bg-white border border-slate-200">
            <span className="font-semibold text-slate-600 flex items-center gap-1">
              <Tag size={11} /> {cat}
            </span>
            <strong className="font-mono text-slate-900">{formatINRFromPair(catBreak[cat]?.grossPaise || 0)}</strong>
          </div>
        ))}
      </div>

      {/* Filter Bar */}
      <div className="grid grid-cols-2 sm:grid-cols-7 gap-2 text-xs">
        <input
          type="date"
          value={filters.from}
          onChange={(e) => setField({ from: e.target.value })}
          title="From Date (IST)"
          className="erp-input text-xs py-1.5"
        />
        <input
          type="date"
          value={filters.to}
          onChange={(e) => setField({ to: e.target.value })}
          title="To Date (IST)"
          className="erp-input text-xs py-1.5"
        />
        {!fixedCultureId && (
          <select
            value={filters.cultureId}
            onChange={(e) => setField({ cultureId: e.target.value })}
            aria-label="Filter by Culture Cycle"
            className="erp-input text-xs py-1.5"
          >
            <option value="all">All Cultures</option>
            <option value="active">Active Cultures Only</option>
            <option value="completed">Completed Cultures Only</option>
            {availableCultures.map((c: any) => (
              <option key={c._id} value={c._id}>
                {c.cultureId} ({c.status === 'active' ? 'Active' : 'Completed'})
              </option>
            ))}
          </select>
        )}
        <select
          value={filters.paymentMode}
          onChange={(e) => setField({ paymentMode: e.target.value as any })}
          aria-label="Filter by Payment Mode"
          className="erp-input text-xs py-1.5"
        >
          <option value="all">Cash &amp; Credit</option>
          <option value="cash">Cash Purchases Only</option>
          <option value="credit">Credit / Appu Only</option>
        </select>
        <select
          value={filters.category}
          onChange={(e) => setField({ category: e.target.value })}
          aria-label="Filter by Category"
          className="erp-input text-xs py-1.5"
        >
          <option value="all">All Categories</option>
          <option value="Feed">Feed</option>
          <option value="Medicine">Medicine</option>
          <option value="Minerals">Minerals</option>
          <option value="Other">Other</option>
        </select>
        <select
          value={filters.sortOrder}
          onChange={(e) => setField({ sortOrder: e.target.value as any })}
          aria-label="Sort Order"
          className="erp-input text-xs py-1.5"
        >
          <option value="desc">Newest Date First</option>
          <option value="asc">Chronological (Oldest)</option>
        </select>
        <div className={`flex gap-1 ${fixedCultureId ? 'col-span-2 sm:col-span-2' : ''}`}>
          <input
            value={filters.q}
            onChange={(e) => setField({ q: e.target.value })}
            onKeyDown={(e) => { if (e.key === 'Enter') onApply(); }}
            placeholder="Search product, brand, inv..."
            className="erp-input text-xs py-1.5"
          />
          <button
            type="button"
            disabled={loading}
            onClick={onApply}
            className="erp-btn-primary text-xs py-1.5 px-2.5"
            aria-label="Apply purchase filters"
          >
            <Search size={13} />
          </button>
        </div>
      </div>

      {/* Grouped View */}
      {loading ? (
        <div className="p-6 text-center text-xs text-slate-500">Loading purchase history...</div>
      ) : viewMode === 'date_grouped' ? (
        dateGroups.length === 0 ? (
          <ErpEmptyState
            title="No purchases match current filters"
            description="Try adjusting the culture cycle, payment type, category, or date range filters."
          />
        ) : (
          <div className="space-y-4">
            {dateGroups.map((dg: any) => (
              <div key={dg.dateKey} className="border border-slate-300 rounded-xl overflow-hidden bg-white shadow-sm">
                <div className="px-4 py-2.5 bg-slate-100 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2 text-xs">
                  <div className="flex items-center gap-2 font-bold text-slate-900">
                    <Calendar size={14} className="text-blue-700" />
                    <span>{formatDateDMY(dg.dateKey)}</span>
                    <span className="text-[11px] font-normal text-slate-500">
                      ({dg.invoiceCount} invoice{dg.invoiceCount === 1 ? '' : 's'} · {dg.itemCount} items)
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-3 text-[11px]">
                    <span className="text-emerald-700 font-semibold">Cash: {formatINRFromPair(dg.cashTotalPaise)}</span>
                    <span className="text-amber-800 font-semibold">Credit: {formatINRFromPair(dg.creditTotalPaise)}</span>
                    <span className="px-2 py-0.5 rounded bg-slate-900 text-white font-bold font-mono">
                      Date Total: {formatINRFromPair(dg.dateTotalPaise)}
                    </span>
                  </div>
                </div>

                <div className="divide-y divide-slate-200">
                  {(dg.invoices || []).map((inv: any) => (
                    <div key={inv._id} className="p-3 space-y-2">
                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono font-bold text-blue-900 flex items-center gap-1">
                            <FileText size={13} /> {inv.invoiceNumber}
                          </span>
                          <span
                            className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                              inv.isCreditPurchase ? 'bg-amber-100 text-amber-900' : 'bg-emerald-100 text-emerald-800'
                            }`}
                          >
                            {inv.isCreditPurchase ? 'Credit (Appu)' : `Cash (${inv.paymentMode || 'Instant'})`}
                          </span>
                          {inv.cultureId && (
                            <Link to={`/erp/cultures/${inv.cultureId}`} className="text-[11px] font-mono text-blue-700 hover:underline">
                              {inv.cultureCode || 'Culture'}
                            </Link>
                          )}
                          <ErpStatusBadge status={inv.paymentStatus || inv.status} />
                        </div>
                        <div className="flex items-center gap-3 text-xs">
                          {inv.isCreditPurchase && Number(inv.balanceDuePaise || 0) > 0 && (
                            <span className="text-rose-700 font-semibold">
                              Due: {formatINRFromPair(inv.balanceDuePaise)}
                            </span>
                          )}
                          <span className="font-bold text-slate-900 font-mono">
                            Invoice Total: {formatINRFromPair(inv.totalAmountPaise, inv.totalAmount)}
                          </span>
                        </div>
                      </div>

                      <div className="overflow-x-auto border border-slate-100 rounded-lg">
                        <table className="w-full text-left erp-table text-xs">
                          <thead>
                            <tr>
                              <th>Product</th>
                              <th>Brand &amp; Category</th>
                              <th className="text-right">Qty &amp; Unit</th>
                              <th className="text-right">Approved Rate</th>
                              <th className="text-right">Discount</th>
                              <th>GST Treatment</th>
                              <th className="text-right">Line Amount</th>
                            </tr>
                          </thead>
                          <tbody>
                            {(inv.items || []).map((it: any, iIdx: number) => (
                              <tr key={`${inv._id}-it-${iIdx}`}>
                                <td className="font-semibold text-slate-900">
                                  <div>{it.productName}</div>
                                  {it.productCode && <span className="text-[10px] font-mono text-slate-400">{it.productCode}</span>}
                                </td>
                                <td className="text-slate-600">
                                  {[it.company || it.brand, it.category].filter(Boolean).join(' · ') || '—'}
                                </td>
                                <td className="text-right font-mono">{it.quantity} {it.unit}</td>
                                <td className="text-right font-mono">{formatINRFromPair(it.approvedRatePaise ?? it.unitPricePaise)}</td>
                                <td className="text-right font-mono text-slate-600">{formatINRFromPair(it.discountPaise || 0)}</td>
                                <td className="text-[11px] text-slate-600">{it.gstTreatment || '0% GST'}</td>
                                <td className="text-right font-bold font-mono">{formatINRFromPair(it.lineTotalPaise)}</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>
        )
      ) : productRows.length === 0 ? (
        <ErpEmptyState title="No products match current filters" description="Try clearing filters to view all purchase rows." />
      ) : (
        <div className="overflow-x-auto border border-slate-200 rounded-lg">
          <table className="w-full text-left erp-table text-xs">
            <thead>
              <tr>
                <th>Date</th>
                <th>Invoice #</th>
                <th>Mode</th>
                <th>Product &amp; Brand</th>
                <th>Category</th>
                <th>Cycle</th>
                <th className="text-right">Qty</th>
                <th className="text-right">Approved Rate</th>
                <th className="text-right">Discount</th>
                <th>GST</th>
                <th className="text-right">Line Amount</th>
              </tr>
            </thead>
            <tbody>
              {productRows.map((row: any, rIdx: number) => (
                <tr key={`${row.invoiceId}-${rIdx}`}>
                  <td className="whitespace-nowrap">{formatDateDMY(row.dateKey)}</td>
                  <td className="font-mono font-semibold text-blue-900">{row.invoiceNumber}</td>
                  <td>
                    <span className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${row.isCreditPurchase ? 'bg-amber-100 text-amber-900' : 'bg-emerald-100 text-emerald-800'}`}>
                      {row.billingTypeLabel || (row.isCreditPurchase ? 'Credit' : 'Cash')}
                    </span>
                  </td>
                  <td>
                    <div className="font-semibold">{row.productName}</div>
                    {row.company && <div className="text-[10px] text-slate-500">{row.company}</div>}
                  </td>
                  <td>{row.category}</td>
                  <td className="font-mono">{row.cultureCode || 'General'}</td>
                  <td className="text-right">{row.quantity} {row.unit}</td>
                  <td className="text-right font-mono">{formatINRFromPair(row.approvedRatePaise ?? row.unitPricePaise)}</td>
                  <td className="text-right font-mono">{formatINRFromPair(row.discountPaise || 0)}</td>
                  <td className="text-[11px]">{row.gstTreatment || '0% GST'}</td>
                  <td className="text-right font-bold font-mono">{formatINRFromPair(row.lineTotalPaise)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
};
