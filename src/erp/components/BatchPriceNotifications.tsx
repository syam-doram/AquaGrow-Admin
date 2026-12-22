import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Bell, CheckCircle2, ChevronRight, RefreshCw, X } from 'lucide-react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useErpI18n } from '../i18n/erpLabels';
import { ERP_DATA_CHANGED_EVENT, shopErpApi, type PendingBatchPriceApproval } from '../services/shopErpApi';
import { formatDateDMY, formatINRFromPair } from '../utils/formatters';

const POLL_INTERVAL_MS = 30_000;

/** Outstanding batch approvals are notifications until the server says the work is resolved. */
export const BatchPriceNotifications: React.FC = () => {
  const { locale } = useErpI18n();
  const te = locale === 'te';
  const navigate = useNavigate();
  const location = useLocation();
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<PendingBatchPriceApproval[]>([]);
  const [count, setCount] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const requestSequence = useRef(0);

  const refresh = useCallback(async () => {
    const seq = ++requestSequence.current;
    setLoading(true);
    try {
      const result = await shopErpApi.getPendingBatchPriceApprovals();
      if (seq !== requestSequence.current) return;
      setItems(result.items || []);
      setCount(result.count);
      setError(false);
    } catch {
      if (seq === requestSequence.current) setError(true);
    } finally {
      if (seq === requestSequence.current) setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refresh();
    const poll = window.setInterval(() => { if (document.visibilityState === 'visible') void refresh(); }, POLL_INTERVAL_MS);
    const onVisible = () => { if (document.visibilityState === 'visible') void refresh(); };
    const onRefresh = () => void refresh();
    window.addEventListener('focus', onRefresh);
    window.addEventListener(ERP_DATA_CHANGED_EVENT, onRefresh);
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      ++requestSequence.current;
      window.clearInterval(poll);
      window.removeEventListener('focus', onRefresh);
      window.removeEventListener(ERP_DATA_CHANGED_EVENT, onRefresh);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [refresh]);

  useEffect(() => { setOpen(false); }, [location.pathname, location.search]);
  useEffect(() => {
    if (!open) return;
    const onPointer = (event: PointerEvent) => { if (!root.current?.contains(event.target as Node)) setOpen(false); };
    const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape') setOpen(false); };
    document.addEventListener('pointerdown', onPointer);
    document.addEventListener('keydown', onKey);
    return () => { document.removeEventListener('pointerdown', onPointer); document.removeEventListener('keydown', onKey); };
  }, [open]);

  const title = te ? 'ధరల ఆమోదాలు' : 'Price approval notifications';
  const show = (item: PendingBatchPriceApproval) => {
    setOpen(false);
    navigate(`/erp/products/${encodeURIComponent(item.productId)}?approveBatch=${encodeURIComponent(item.batchId)}`);
  };

  return (
    <div ref={root} className="relative shrink-0">
      <button type="button" aria-label={`${title}${count === null ? '' : ': ' + count}`} aria-expanded={open}
        aria-controls="batch-price-notifications" title={title}
        onClick={() => { setOpen(!open); if (!open) void refresh(); }}
        className={`relative inline-flex h-10 w-10 items-center justify-center rounded-xl border transition-colors ${open ? 'bg-blue-50 border-blue-300 text-blue-800' : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'}`}>
        <Bell size={19} />
        {count !== null && count > 0 && <span aria-hidden className="absolute -right-1.5 -top-1.5 flex min-w-[20px] h-5 items-center justify-center rounded-full border-2 border-white bg-rose-600 px-1 text-[10px] font-bold text-white">{count > 99 ? '99+' : count}</span>}
        {error && <span title={te ? 'నవీకరణ విఫలమైంది' : 'Could not refresh'} className="absolute bottom-1 right-1 h-2 w-2 bg-amber-500 rounded-full" />}
      </button>
      {open && (
        <section id="batch-price-notifications" aria-label={title}
          className="fixed top-[65px] right-3 z-[60] w-[calc(100vw-24px)] max-w-[420px] sm:absolute sm:right-0 sm:top-[calc(100%+12px)] sm:w-[400px] rounded-2xl border border-slate-200 bg-white shadow-xl overflow-hidden text-slate-900">
          <div className="flex items-start justify-between gap-3 border-b border-slate-100 p-4">
            <div>
              <h2 className="font-bold text-sm">{title}</h2>
              <p aria-live="polite" className="text-xs text-slate-500 mt-1">{count == null ? (te ? 'తనిఖీ చేస్తున్నాం…' : 'Checking pending approvals…') : `${count} ${te ? 'ఆమోదం అవసరమైన బ్యాచ్‌లు' : 'batches awaiting review'}`}</p>
            </div>
            <div className="flex gap-1">
              <button type="button" aria-label="Refresh notifications" title="Refresh" onClick={() => void refresh()} className="p-2 rounded-lg text-slate-600 hover:bg-slate-100"><RefreshCw size={15} className={loading ? 'animate-spin' : ''}/></button>
              <button type="button" aria-label="Close notifications" onClick={() => setOpen(false)} className="p-2 rounded-lg text-slate-600 hover:bg-slate-100"><X size={16}/></button>
            </div>
          </div>
          {error && <div role="alert" className="p-3 mx-3 mt-3 rounded-lg bg-amber-50 text-amber-900 text-xs">{te ? 'తాజా ఆమోదాలను పొందలేకపోయాం. మళ్లీ ప్రయత్నించండి.' : 'Could not refresh approvals. Retry using the refresh button.'}</div>}
          <div className="max-h-[min(60vh,460px)] overflow-y-auto divide-y divide-slate-100">
            {items.map(item => (
              <button key={item.batchId} type="button" onClick={() => show(item)} className="group block w-full text-left p-4 hover:bg-blue-50 focus-visible:bg-blue-50 focus-visible:outline-none">
                <div className="flex items-center gap-2">
                  <span className="shrink-0 h-2 w-2 rounded-full bg-amber-500"/>
                  <span className="font-bold text-sm flex-1 min-w-0 break-words">{item.productName}</span>
                  <ChevronRight size={16} className="shrink-0 text-slate-400 group-hover:text-blue-700"/>
                </div>
                <p className="mt-1 text-xs text-slate-500">{item.productCode} · {item.company} · Batch {item.batchNumber}</p>
                <p className="mt-2 text-xs font-semibold text-slate-700">MRP {formatINRFromPair(item.mrpPaise)} · {item.availableQuantity} {item.baseStockUnit || ''} · {formatDateDMY(item.receivedAt)}</p>
                <p className="mt-1 text-xs text-amber-800">{item.reason}</p>
                <span className="inline-block mt-2 text-xs font-semibold text-blue-700">{te ? 'ఆమోదం తెరవండి' : 'Open batch approval'}</span>
              </button>
            ))}
            {!items.length && !error && !loading && <div className="flex flex-col items-center gap-2 p-8 text-center text-slate-500 text-sm"><CheckCircle2 className="text-emerald-500" size={26}/>{te ? 'పెండింగ్ ధరల ఆమోదాలు లేవు' : 'No pending batch price approvals.'}</div>}
            {!items.length && loading && <div className="p-7 text-center text-sm text-slate-500">{te ? 'లోడ్ అవుతోంది…' : 'Loading approvals…'}</div>}
          </div>
        </section>
      )}
    </div>
  );
};
