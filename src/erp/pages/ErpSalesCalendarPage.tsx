import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { CalendarDays, Download, Printer, RefreshCw, RotateCcw, TrendingUp } from 'lucide-react';
import {
  ErpEmptyState,
  ErpErrorBanner,
  ErpKpiCard,
  ErpLoadingState,
  ErpModal,
  ErpPageHeader,
  ErpPrintLetterhead,
  ErpStatusBadge,
} from '../components/ErpUi';
import { useErpI18n } from '../i18n/erpLabels';
import { downloadCsvFromRows, shopErpApi } from '../services/shopErpApi';
import { formatDateDMY, formatDateTimeIST, formatErpError, formatINR, getIstDateKey } from '../utils/formatters';

const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

export const ErpSalesCalendarPage: React.FC = () => {
  const { t } = useErpI18n();
  const [month, setMonth] = useState(() => getIstDateKey().slice(0, 7));
  const [calendarData, setCalendarData] = useState<any>(null);
  const [selectedDate, setSelectedDate] = useState<string>(() => getIstDateKey());
  const [dailyDetail, setDailyDetail] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [detailLoading, setDetailLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [printOpen, setPrintOpen] = useState(false);

  const loadMonth = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await shopErpApi.getSalesCalendar({ month });
      setCalendarData(res);
    } catch (err) {
      setError(formatErpError(err));
    } finally {
      setLoading(false);
    }
  }, [month]);

  const loadDay = useCallback(async (dateKey: string) => {
    if (!dateKey) return;
    setSelectedDate(dateKey);
    setDetailLoading(true);
    try {
      const res = await shopErpApi.getSalesDaily(dateKey);
      setDailyDetail(res);
    } catch (err) {
      setError(formatErpError(err));
    } finally {
      setDetailLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadMonth();
  }, [loadMonth]);

  useEffect(() => {
    void loadDay(selectedDate);
  }, [loadDay, selectedDate]);

  const daysList: any[] = useMemo(() => {
    const raw = Array.isArray(calendarData?.days) ? calendarData.days : Array.isArray(calendarData) ? calendarData : [];
    return [...raw].sort((a, b) => String(a.dateKey || a.date).localeCompare(String(b.dateKey || b.date)));
  }, [calendarData]);

  const leadingPadding = useMemo(() => {
    if (!month || !/^\d{4}-\d{2}$/.test(month)) return 0;
    const [y, m] = month.split('-').map(Number);
    const firstDow = new Date(Date.UTC(y, m - 1, 1)).getUTCDay(); // 0=Sun..6=Sat
    return (firstDow + 6) % 7; // Mon=0..Sun=6
  }, [month]);

  const summary = calendarData?.summary || {
    billCount: daysList.reduce((s, d) => s + Number(d.billCount || 0), 0),
    totalSalesPaise: daysList.reduce((s, d) => s + Number(d.totalSalesPaise || 0), 0),
    cashSalesPaise: daysList.reduce((s, d) => s + Number(d.cashSalesPaise || 0), 0),
    upiSalesPaise: daysList.reduce((s, d) => s + Number(d.upiSalesPaise || 0), 0),
    bankSalesPaise: daysList.reduce((s, d) => s + Number(d.bankSalesPaise || 0), 0),
    creditSalesPaise: daysList.reduce((s, d) => s + Number(d.creditSalesPaise || 0), 0),
    mixedSalesPaise: daysList.reduce((s, d) => s + Number(d.mixedSalesPaise || 0), 0),
    creditRecoveredPaise: daysList.reduce((s, d) => s + Number(d.creditRecoveredPaise || 0), 0),
    returnsPaise: daysList.reduce((s, d) => s + Number(d.returnsPaise || 0), 0),
    netSalesPaise: daysList.reduce((s, d) => s + Number(d.netSalesPaise || 0), 0),
  };

  const exportCsv = () => {
    downloadCsvFromRows(
      `sales-calendar-${month}.csv`,
      ['Date (IST)', 'Bills', 'Cash (₹)', 'UPI (₹)', 'Bank (₹)', 'Credit (₹)', 'Gross Sales (₹)', 'Credit Recovered (₹)', 'Returns (₹)', 'Net Sales (₹)'],
      daysList.map((d) => [
        d.dateKey || d.date,
        d.billCount || 0,
        (Number(d.cashSalesPaise || 0) / 100).toFixed(2),
        (Number(d.upiSalesPaise || 0) / 100).toFixed(2),
        (Number(d.bankSalesPaise || 0) / 100).toFixed(2),
        (Number(d.creditSalesPaise || 0) / 100).toFixed(2),
        (Number(d.totalSalesPaise || 0) / 100).toFixed(2),
        (Number(d.creditRecoveredPaise || 0) / 100).toFixed(2),
        (Number(d.returnsPaise || 0) / 100).toFixed(2),
        (Number(d.netSalesPaise || 0) / 100).toFixed(2),
      ])
    );
  };

  return (
    <div className="space-y-5">
      <ErpPageHeader
        title={t('cal.salesTitle')}
        subtitle={t('cal.salesSubtitle')}
        badge="IST Ledger Accurate"
        breadcrumbs={[{ label: 'KAKATIYA AQUA NEEDS' }, { label: t('nav.sales') }, { label: t('nav.salesCalendar') }]}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <input
              type="month"
              value={month}
              onChange={(e) => {
                const nextM = e.target.value;
                setMonth(nextM);
                if (nextM && !selectedDate.startsWith(nextM)) {
                  setSelectedDate(`${nextM}-01`);
                }
              }}
              aria-label="Sales Calendar Month"
              className="erp-input w-auto text-xs"
            />
            <button type="button" onClick={() => setPrintOpen(true)} className="erp-btn-secondary text-xs">
              <Printer size={14} /> {t('cal.dailyReport')}
            </button>
            <button type="button" onClick={exportCsv} className="erp-btn-secondary text-xs">
              <Download size={14} /> {t('common.exportCsv')}
            </button>
            <button
              type="button"
              onClick={() => {
                void loadMonth();
                void loadDay(selectedDate);
              }}
              className="erp-btn-secondary text-xs"
            >
              <RefreshCw size={14} /> {t('common.refresh')}
            </button>
          </div>
        }
      />

      {error && <ErpErrorBanner message={error} onRetry={() => void loadMonth()} onDismiss={() => setError(null)} />}

      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-6 gap-3">
        <ErpKpiCard
          label={t('cal.netSales')}
          value={formatINR(Number(summary.netSalesPaise || 0) / 100)}
          sublabel={`${summary.billCount || 0} bills`}
          icon={<TrendingUp size={18} />}
          tone="royal"
        />
        <ErpKpiCard
          label={t('cal.cashSales')}
          value={formatINR(Number(summary.cashSalesPaise || 0) / 100)}
          tone="emerald"
        />
        <ErpKpiCard
          label={`${t('cal.upiSales')} & Bank`}
          value={formatINR((Number(summary.upiSalesPaise || 0) + Number(summary.bankSalesPaise || 0)) / 100)}
          sublabel={`UPI: ${formatINR(Number(summary.upiSalesPaise || 0) / 100)}`}
          tone="slate"
        />
        <ErpKpiCard
          label={t('cal.creditSales')}
          value={formatINR(Number(summary.creditSalesPaise || 0) / 100)}
          sublabel={`Mixed Bills: ${formatINR(Number(summary.mixedSalesPaise || 0) / 100)}`}
          tone="amber"
        />
        <ErpKpiCard
          label={t('cal.creditRecovered')}
          value={formatINR(Number(summary.creditRecoveredPaise || 0) / 100)}
          sublabel="Excluded from Cash Sales"
          tone="emerald"
        />
        <ErpKpiCard
          label={t('cal.returns')}
          value={formatINR(Number(summary.returnsPaise || 0) / 100)}
          icon={<RotateCcw size={18} />}
          tone="rose"
        />
      </div>

      {loading ? (
        <ErpLoadingState message={t('common.loading')} />
      ) : (
        <div className="grid grid-cols-1 xl:grid-cols-3 gap-5">
          {/* Calendar Grid */}
          <div className="xl:col-span-2 erp-card p-4 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                <CalendarDays size={16} className="text-blue-700" /> {month} (IST Asia/Kolkata)
              </h2>
              <span className="text-[11px] text-slate-500">{t('cal.selectDay')}</span>
            </div>

            <div className="hidden md:grid grid-cols-7 gap-2 text-center text-[11px] font-bold uppercase text-slate-500 border-b border-slate-100 pb-2">
              {WEEKDAYS.map((w) => (
                <div key={w}>{w}</div>
              ))}
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-7 gap-2">
              {Array.from({ length: leadingPadding }).map((_, i) => (
                <div key={`pad-${i}`} className="hidden md:block rounded-lg bg-slate-50/50 border border-dashed border-slate-100 min-h-[96px]" />
              ))}
              {daysList.map((d) => {
                const dk = d.dateKey || d.date;
                const dayNum = Number(String(dk).slice(8, 10));
                const isSelected = dk === selectedDate;
                const hasActivity = (d.billCount || 0) > 0 || (d.creditRecoveredPaise || 0) > 0 || (d.returnsPaise || 0) > 0;
                return (
                  <button
                    key={dk}
                    type="button"
                    onClick={() => void loadDay(dk)}
                    className={`text-left p-2 rounded-lg border transition min-h-[96px] flex flex-col justify-between cursor-pointer ${
                      isSelected
                        ? 'border-blue-700 bg-blue-50/80 ring-2 ring-blue-200'
                        : hasActivity
                          ? 'border-slate-200 bg-white hover:border-blue-400'
                          : 'border-slate-100 bg-slate-50/70 hover:border-slate-300'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span className={`text-xs font-bold ${isSelected ? 'text-blue-900' : 'text-slate-700'}`}>{dayNum}</span>
                      {(d.billCount || 0) > 0 && (
                        <span className="px-1.5 py-0.5 rounded bg-blue-100 text-blue-900 text-[10px] font-bold">
                          {d.billCount}b
                        </span>
                      )}
                    </div>
                    <div className="space-y-0.5 text-[10px]">
                      {Number(d.totalSalesPaise || 0) > 0 ? (
                        <>
                          <p className="font-bold text-slate-900 truncate">{formatINR(Number(d.totalSalesPaise) / 100)}</p>
                          {Number(d.cashSalesPaise || 0) > 0 && (
                            <p className="text-emerald-700 truncate">C: {formatINR(Number(d.cashSalesPaise) / 100)}</p>
                          )}
                          {Number(d.upiSalesPaise || 0) + Number(d.bankSalesPaise || 0) > 0 && (
                            <p className="text-blue-700 truncate">
                              U: {formatINR((Number(d.upiSalesPaise || 0) + Number(d.bankSalesPaise || 0)) / 100)}
                            </p>
                          )}
                          {Number(d.creditSalesPaise || 0) > 0 && (
                            <p className="text-amber-700 truncate">Cr: {formatINR(Number(d.creditSalesPaise) / 100)}</p>
                          )}
                        </>
                      ) : (
                        <p className="text-slate-400">—</p>
                      )}
                      {Number(d.creditRecoveredPaise || 0) > 0 && (
                        <p className="text-teal-700 font-semibold truncate">Rec: {formatINR(Number(d.creditRecoveredPaise) / 100)}</p>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Daily Drill-Down Panel */}
          <div className="erp-card p-4 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div>
                <p className="text-[11px] font-bold uppercase text-slate-500">IST Date Drill-Down</p>
                <h3 className="text-base font-bold text-slate-900">{formatDateDMY(selectedDate)}</h3>
              </div>
              <button type="button" onClick={() => setPrintOpen(true)} className="erp-btn-secondary text-xs">
                <Printer size={13} /> Print
              </button>
            </div>

            {detailLoading ? (
              <ErpLoadingState />
            ) : !dailyDetail ? (
              <ErpEmptyState title={t('cal.selectDay')} description="" />
            ) : (
              <div className="space-y-4 text-xs">
                <div className="grid grid-cols-2 gap-2">
                  <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200">
                    <p className="text-[10px] uppercase text-slate-500 font-bold">Gross / Net Sales</p>
                    <p className="font-bold text-slate-900 mt-0.5">{formatINR(Number(dailyDetail.totalSalesPaise || 0) / 100)}</p>
                    <p className="text-[11px] text-blue-800 font-semibold">Net: {formatINR(Number(dailyDetail.netSalesPaise || 0) / 100)}</p>
                  </div>
                  <div className="p-2.5 rounded-lg bg-teal-50 border border-teal-200">
                    <p className="text-[10px] uppercase text-teal-700 font-bold">Credit Recoveries</p>
                    <p className="font-bold text-teal-900 mt-0.5">{formatINR(Number(dailyDetail.creditRecoveredPaise || 0) / 100)}</p>
                    <p className="text-[11px] text-teal-700">Returns: {formatINR(Number(dailyDetail.totalReturnsPaise || 0) / 100)}</p>
                  </div>
                </div>

                <div>
                  <h4 className="font-bold text-slate-800 mb-1.5">Invoices ({(dailyDetail.invoices || []).length})</h4>
                  {(dailyDetail.invoices || []).length === 0 ? (
                    <p className="text-slate-400">No invoices raised on this IST date.</p>
                  ) : (
                    <div className="space-y-1.5 max-h-60 overflow-y-auto pr-1">
                      {(dailyDetail.invoices || []).map((inv: any) => (
                        <div key={inv._id} className="p-2 rounded border border-slate-200 flex items-center justify-between gap-2">
                          <div className="min-w-0">
                            <p className="font-mono font-bold text-slate-900 truncate">{inv.invoiceNumber}</p>
                            <p className="text-[11px] text-slate-500 truncate">{inv.customerName || 'Walk-in'}</p>
                          </div>
                          <div className="text-right shrink-0">
                            <p className="font-bold text-slate-900">{formatINR(Number(inv.totalAmountPaise ?? (inv.totalAmount || 0) * 100) / 100)}</p>
                            <ErpStatusBadge status={inv.paymentMode || inv.paymentType || 'Cash'} />
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {(dailyDetail.recoveries || []).length > 0 && (
                  <div>
                    <h4 className="font-bold text-teal-900 mb-1.5">Separate Credit Recoveries ({dailyDetail.recoveries.length})</h4>
                    <div className="space-y-1">
                      {dailyDetail.recoveries.map((r: any) => (
                        <div key={r._id} className="p-2 rounded bg-teal-50/70 border border-teal-200 flex justify-between">
                          <span className="font-semibold">{r.method}</span>
                          <span className="font-bold">{formatINR(Number(r.amountPaise ?? (r.amount || 0) * 100) / 100)}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      <ErpModal open={printOpen} onClose={() => setPrintOpen(false)} title={t('cal.dailyReport')} size="xl">
        <ErpPrintLetterhead
          documentTitle="DAILY SALES REPORT"
          documentNumber={`DSR-${selectedDate}`}
          generatedAt={dailyDetail?.generatedAt}
        >
          <div className="space-y-4 text-xs">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 border border-slate-200 rounded-lg p-3 bg-slate-50">
              <div><span className="text-slate-500">Business Date (IST):</span> <strong className="block">{formatDateDMY(selectedDate)}</strong></div>
              <div><span className="text-slate-500">Gross Sales:</span> <strong className="block">{formatINR(Number(dailyDetail?.totalSalesPaise || 0) / 100)}</strong></div>
              <div><span className="text-slate-500">Credit Recoveries (Sep.):</span> <strong className="block">{formatINR(Number(dailyDetail?.creditRecoveredPaise || 0) / 100)}</strong></div>
              <div><span className="text-slate-500">Returns / Net Sales:</span> <strong className="block">{formatINR(Number(dailyDetail?.netSalesPaise || 0) / 100)}</strong></div>
            </div>

            <div className="grid grid-cols-4 gap-2 text-center">
              <div className="p-2 border rounded"><p className="text-slate-500">Cash Sales</p><strong>{formatINR(Number(dailyDetail?.cashSalesPaise || 0) / 100)}</strong></div>
              <div className="p-2 border rounded"><p className="text-slate-500">UPI Sales</p><strong>{formatINR(Number(dailyDetail?.upiSalesPaise || 0) / 100)}</strong></div>
              <div className="p-2 border rounded"><p className="text-slate-500">Bank Sales</p><strong>{formatINR(Number(dailyDetail?.bankSalesPaise || 0) / 100)}</strong></div>
              <div className="p-2 border rounded"><p className="text-slate-500">Credit Sales</p><strong>{formatINR(Number(dailyDetail?.creditSalesPaise || 0) / 100)}</strong></div>
            </div>

            <table className="erp-table">
              <thead>
                <tr>
                  <th>Invoice #</th>
                  <th>Time (IST)</th>
                  <th>Farmer / Customer</th>
                  <th>Mode</th>
                  <th>Paid</th>
                  <th>Credit</th>
                  <th>Total</th>
                </tr>
              </thead>
              <tbody>
                {(dailyDetail?.invoices || []).map((inv: any) => (
                  <tr key={inv._id}>
                    <td className="font-mono">{inv.invoiceNumber}</td>
                    <td>{formatDateTimeIST(inv.createdAt)}</td>
                    <td>{inv.customerName || 'Walk-in'}</td>
                    <td>{inv.paymentMode || inv.paymentType}</td>
                    <td>{formatINR(Number(inv.paidAmountPaise ?? (inv.paidAmount || 0) * 100) / 100)}</td>
                    <td>{formatINR(Number(inv.creditAmountPaise ?? (inv.creditAmount || 0) * 100) / 100)}</td>
                    <td className="font-bold">{formatINR(Number(inv.totalAmountPaise ?? (inv.totalAmount || 0) * 100) / 100)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </ErpPrintLetterhead>
      </ErpModal>
    </div>
  );
};
