import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { CalendarRange, Download, Lock, RefreshCw, ShoppingBag, Truck } from 'lucide-react';
import { Link } from 'react-router-dom';
import {
  ErpEmptyState,
  ErpErrorBanner,
  ErpKpiCard,
  ErpLoadingState,
  ErpPageHeader,
  ErpStatusBadge,
} from '../components/ErpUi';
import { useErpI18n } from '../i18n/erpLabels';
import { downloadCsvFromRows, shopErpApi } from '../services/shopErpApi';
import { formatDateDMY, formatErpError, formatINR, getIstDateKey } from '../utils/formatters';

const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

export const ErpPurchaseCalendarPage: React.FC = () => {
  const { t } = useErpI18n();
  const [month, setMonth] = useState(() => getIstDateKey().slice(0, 7));
  const [calendarData, setCalendarData] = useState<any>(null);
  const [selectedDate, setSelectedDate] = useState<string>(() => getIstDateKey());
  const [dailyDetail, setDailyDetail] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [detailLoading, setDetailLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadMonth = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await shopErpApi.getPurchaseCalendar(month);
      setCalendarData(res);
    } catch (err) {
      setError(formatErpError(err));
    } finally {
      setLoading(false);
    }
  }, [month]);

  const loadDay = useCallback(async (dk: string) => {
    if (!dk) return;
    setSelectedDate(dk);
    setDetailLoading(true);
    try {
      const res = await shopErpApi.getPurchaseDaily(dk);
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

  const isRedacted = Boolean(calendarData?.redactedFinancials);
  const daysList: any[] = useMemo(() => {
    const raw = Array.isArray(calendarData?.days) ? calendarData.days : [];
    return [...raw].sort((a, b) => String(a.dateKey).localeCompare(String(b.dateKey)));
  }, [calendarData]);

  const leadingPadding = useMemo(() => {
    if (!month || !/^\d{4}-\d{2}$/.test(month)) return 0;
    const [y, m] = month.split('-').map(Number);
    const firstDow = new Date(Date.UTC(y, m - 1, 1)).getUTCDay();
    return (firstDow + 6) % 7;
  }, [month]);

  const summary = calendarData?.summary || { poCount: 0 };

  const exportCsv = () => {
    downloadCsvFromRows(
      `purchase-calendar-${month}.csv`,
      isRedacted
        ? ['Date (IST)', 'PO Count', 'Ordered', 'Dispatched', 'Received', 'Cancelled']
        : ['Date (IST)', 'PO Count', 'Total PO Value (₹)', 'Paid (₹)', 'Pending (₹)', 'Transport Expenses (₹)'],
      daysList.map((d) =>
        isRedacted
          ? [d.dateKey, d.poCount || 0, d.orderedCount || 0, d.dispatchedCount || 0, d.receivedCount || 0, d.cancelledCount || 0]
          : [
              d.dateKey,
              d.poCount || 0,
              (Number(d.totalAmountPaise || 0) / 100).toFixed(2),
              (Number(d.paidAmountPaise || 0) / 100).toFixed(2),
              (Number(d.pendingAmountPaise || 0) / 100).toFixed(2),
              (Number(d.transportExpensesPaise || 0) / 100).toFixed(2),
            ]
      )
    );
  };

  return (
    <div className="space-y-5">
      <ErpPageHeader
        title={t('cal.purchaseTitle')}
        subtitle={t('cal.purchaseSubtitle')}
        badge="Procurement IST"
        breadcrumbs={[{ label: 'KAKATIYA AQUA NEEDS' }, { label: t('nav.purchases') }, { label: t('nav.purchaseCalendar') }]}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <input
              type="month"
              value={month}
              onChange={(e) => {
                const nm = e.target.value;
                setMonth(nm);
                if (nm && !selectedDate.startsWith(nm)) setSelectedDate(`${nm}-01`);
              }}
              aria-label="Purchase Calendar Month"
              className="erp-input w-auto text-xs"
            />
            <Link to="/erp/purchases" className="erp-btn-secondary text-xs">
              <ShoppingBag size={14} /> {t('nav.purchases')}
            </Link>
            <button type="button" onClick={exportCsv} className="erp-btn-secondary text-xs">
              <Download size={14} /> {t('common.exportCsv')}
            </button>
            <button type="button" onClick={() => void loadMonth()} className="erp-btn-secondary text-xs">
              <RefreshCw size={14} /> {t('common.refresh')}
            </button>
          </div>
        }
      />

      {error && <ErpErrorBanner message={error} onRetry={() => void loadMonth()} onDismiss={() => setError(null)} />}

      {isRedacted && (
        <div className="erp-card p-3.5 bg-amber-50 border-amber-200 text-xs text-amber-950 flex items-center gap-2">
          <Lock size={15} className="text-amber-700 shrink-0" />
          <span>{t('cal.redactedNotice')}</span>
        </div>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        <ErpKpiCard
          label={t('cal.poCount')}
          value={summary.poCount || 0}
          sublabel={month}
          icon={<ShoppingBag size={18} />}
          tone="royal"
        />
        {!isRedacted && (
          <>
            <ErpKpiCard
              label="Total Wholesale PO Value"
              value={formatINR(Number(summary.totalAmountPaise || 0) / 100)}
              tone="emerald"
            />
            <ErpKpiCard
              label="Pending Supplier Payable"
              value={formatINR(Number(summary.pendingAmountPaise || 0) / 100)}
              sublabel={`Paid: ${formatINR(Number(summary.paidAmountPaise || 0) / 100)}`}
              tone="amber"
            />
            <ErpKpiCard
              label={t('cal.transportExpenses')}
              value={formatINR(Number(summary.transportExpensesPaise || 0) / 100)}
              icon={<Truck size={18} />}
              tone="slate"
            />
          </>
        )}
      </div>

      {loading ? (
        <ErpLoadingState message={t('common.loading')} />
      ) : (
        <div className="grid grid-cols-1 xl:grid-cols-3 gap-5">
          <div className="xl:col-span-2 erp-card p-4 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                <CalendarRange size={16} className="text-blue-700" /> {month} PO Schedule (IST)
              </h2>
            </div>

            <div className="hidden md:grid grid-cols-7 gap-2 text-center text-[11px] font-bold uppercase text-slate-500 border-b border-slate-100 pb-2">
              {WEEKDAYS.map((w) => (
                <div key={w}>{w}</div>
              ))}
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-7 gap-2">
              {Array.from({ length: leadingPadding }).map((_, i) => (
                <div key={`pad-${i}`} className="hidden md:block rounded-lg bg-slate-50/50 border border-dashed border-slate-100 min-h-[88px]" />
              ))}
              {daysList.map((d) => {
                const isSelected = d.dateKey === selectedDate;
                return (
                  <button
                    key={d.dateKey}
                    type="button"
                    onClick={() => void loadDay(d.dateKey)}
                    className={`text-left p-2 rounded-lg border transition min-h-[88px] flex flex-col justify-between cursor-pointer ${
                      isSelected
                        ? 'border-blue-700 bg-blue-50/80 ring-2 ring-blue-200'
                        : d.poCount > 0
                          ? 'border-slate-200 bg-white hover:border-blue-400'
                          : 'border-slate-100 bg-slate-50/60 hover:border-slate-300'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold text-slate-800">{Number(String(d.dateKey).slice(8, 10))}</span>
                      {d.poCount > 0 && (
                        <span className="px-1.5 py-0.5 rounded bg-blue-100 text-blue-900 text-[10px] font-bold">
                          {d.poCount} PO
                        </span>
                      )}
                    </div>
                    {d.poCount > 0 ? (
                      <div className="space-y-0.5 text-[10px]">
                        {!isRedacted ? (
                          <p className="font-bold text-slate-900 truncate">{formatINR(Number(d.totalAmountPaise || 0) / 100)}</p>
                        ) : (
                          <p className="font-semibold text-blue-800 truncate">{d.orderedCount + d.dispatchedCount} active</p>
                        )}
                        {d.receivedCount > 0 && <p className="text-emerald-700">{d.receivedCount} recvd</p>}
                      </div>
                    ) : (
                      <span className="text-[10px] text-slate-400">—</span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="erp-card p-4 space-y-3">
            <div className="border-b border-slate-100 pb-2">
              <p className="text-[11px] font-bold uppercase text-slate-500">Purchase Orders on IST Date</p>
              <h3 className="text-base font-bold text-slate-900">{formatDateDMY(selectedDate)}</h3>
            </div>

            {detailLoading ? (
              <ErpLoadingState />
            ) : !dailyDetail || (dailyDetail.orders || []).length === 0 ? (
              <ErpEmptyState title="No POs on this date" description="Select another date to view supplier orders & vehicle tracking." />
            ) : (
              <div className="space-y-2.5 max-h-[520px] overflow-y-auto pr-1 text-xs">
                {dailyDetail.orders.map((po: any) => (
                  <div key={po._id} className="p-3 rounded-lg border border-slate-200 space-y-2">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="font-mono font-bold text-blue-900">{po.poNumber}</p>
                        <p className="text-[11px] text-slate-600">{po.supplier?.name || 'Supplier'}</p>
                      </div>
                      <div className="flex flex-col items-end gap-1">
                        <ErpStatusBadge status={po.status} />
                        {po.logisticsStatus && <ErpStatusBadge status={po.logisticsStatus} label={t(`status.${po.logisticsStatus}`)} />}
                      </div>
                    </div>

                    {!isRedacted && (
                      <p className="font-bold text-slate-900">
                        Amount: {formatINR(Number(po.totalAmountPaise || 0) / 100)}
                      </p>
                    )}

                    {(po.shipments || []).length > 0 && (
                      <div className="p-2 rounded bg-slate-50 border border-slate-100 text-[11px]">
                        <p className="font-semibold text-slate-800">
                          <Truck size={11} className="inline mr-1" />
                          {po.shipments[0].vehicleNumber || 'Vehicle pending'} ({po.shipments[0].ownership === 'own' ? t('logistics.ownVehicle') : t('logistics.hiredVehicle')})
                        </p>
                        {po.shipments[0].driverName && <p className="text-slate-500">Driver: {po.shipments[0].driverName}</p>}
                      </div>
                    )}

                    <ul className="space-y-0.5 text-[11px] text-slate-600">
                      {(po.items || []).map((it: any, idx: number) => (
                        <li key={idx} className="flex justify-between">
                          <span className="truncate">{it.productName}</span>
                          <span className="font-semibold shrink-0">{it.orderedQty} {it.unit}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
