import React, { useEffect } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Info,
  Loader2,
  Lock,
  Printer,
  RefreshCw,
  X,
} from 'lucide-react';
import { formatDateTimeIST } from '../utils/formatters';

export const ErpPageHeader: React.FC<{
  title: string;
  subtitle?: string;
  badge?: string;
  breadcrumbs?: { label: string; to?: string }[];
  actions?: React.ReactNode;
}> = ({ title, subtitle, badge, breadcrumbs, actions }) => (
  <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between border-b border-slate-200 pb-4 mb-5">
    <div className="min-w-0">
      {breadcrumbs && breadcrumbs.length > 0 && (
        <div className="flex items-center gap-1.5 text-xs text-slate-500 mb-1 flex-wrap">
          {breadcrumbs.map((b, idx) => (
            <React.Fragment key={`${b.label}-${idx}`}>
              {idx > 0 && <span>/</span>}
              <span className={idx === breadcrumbs.length - 1 ? 'font-semibold text-blue-700' : ''}>
                {b.label}
              </span>
            </React.Fragment>
          ))}
        </div>
      )}
      <div className="flex items-center gap-2.5 flex-wrap">
        <h1 className="text-xl sm:text-2xl font-bold text-slate-900 tracking-tight">{title}</h1>
        {badge && (
          <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-blue-50 text-blue-800 border border-blue-200">
            {badge}
          </span>
        )}
      </div>
      {subtitle && <p className="text-xs sm:text-sm text-slate-600 mt-0.5">{subtitle}</p>}
    </div>
    {actions && <div className="flex items-center gap-2 flex-wrap no-print">{actions}</div>}
  </div>
);

export const ErpKpiCard: React.FC<{
  label: string;
  value: string | number;
  sublabel?: string;
  icon?: React.ReactNode;
  tone?: 'royal' | 'emerald' | 'amber' | 'rose' | 'slate';
  onClick?: () => void;
}> = ({ label, value, sublabel, icon, tone = 'royal', onClick }) => {
  const toneClasses: Record<string, string> = {
    royal: 'border-l-4 border-l-blue-700 bg-white',
    emerald: 'border-l-4 border-l-emerald-600 bg-white',
    amber: 'border-l-4 border-l-amber-500 bg-white',
    rose: 'border-l-4 border-l-rose-600 bg-white',
    slate: 'border-l-4 border-l-slate-500 bg-white',
  };
  const iconBg: Record<string, string> = {
    royal: 'bg-blue-50 text-blue-700',
    emerald: 'bg-emerald-50 text-emerald-700',
    amber: 'bg-amber-50 text-amber-700',
    rose: 'bg-rose-50 text-rose-700',
    slate: 'bg-slate-100 text-slate-700',
  };

  return (
    <div
      onClick={onClick}
      role={onClick ? 'button' : undefined}
      tabIndex={onClick ? 0 : undefined}
      onKeyDown={onClick ? (e) => { if (e.key === 'Enter' || e.key === ' ') onClick(); } : undefined}
      className={`erp-card p-4 transition ${toneClasses[tone]} ${onClick ? 'cursor-pointer hover:shadow-md hover:border-blue-300' : ''}`}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500 truncate">{label}</p>
          <p className="text-xl font-bold text-slate-900 mt-1 truncate">{value}</p>
          {sublabel && <p className="text-xs text-slate-500 mt-1 truncate">{sublabel}</p>}
        </div>
        {icon && <div className={`p-2 rounded-lg shrink-0 ${iconBg[tone]}`}>{icon}</div>}
      </div>
    </div>
  );
};

export const ErpStatusBadge: React.FC<{
  status?: string | boolean | null;
  label?: string;
  tone?: 'royal' | 'green' | 'amber' | 'red' | 'slate';
}> = ({ status, label, tone }) => {
  const raw = typeof status === 'boolean' ? (status ? 'active' : 'inactive') : String(status || 'unknown');
  const norm = raw.toLowerCase();

  let computedTone = tone;
  if (!computedTone) {
    if (['approved', 'active', 'paid', 'settled', 'received', 'completed', 'verified', 'resalable', 'processed', 'closed', 'eligible'].includes(norm)) {
      computedTone = 'green';
    } else if (['pending', 'draft', 'partial', 'partially_received', 'ordered', 'dispatched', 'credit_adjusted', 'pending_approval', 'submitted_for_review', 'taxable', 'reopened'].includes(norm)) {
      computedTone = 'amber';
    } else if (['blocked', 'suspended', 'rejected', 'cancelled', 'expired', 'damaged', 'unverified', 'overdue', 'failed', 'correction_required'].includes(norm)) {
      computedTone = 'red';
    } else if (['owned', 'consignment', 'exempt', 'nil_rated', 'zero_rated', 'in_progress', 'kakatiya_arranged'].includes(norm)) {
      computedTone = 'royal';
    } else {
      computedTone = 'slate';
    }
  }

  const cls: Record<string, string> = {
    royal: 'bg-blue-50 text-blue-800 border-blue-200',
    green: 'bg-emerald-50 text-emerald-800 border-emerald-200',
    amber: 'bg-amber-50 text-amber-800 border-amber-200',
    red: 'bg-rose-50 text-rose-800 border-rose-200',
    slate: 'bg-slate-100 text-slate-700 border-slate-200',
  };

  return (
    <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-semibold border whitespace-nowrap ${cls[computedTone]}`}>
      {label || raw.replace(/_/g, ' ').toUpperCase()}
    </span>
  );
};

export const ErpLoadingState: React.FC<{ message?: string }> = ({ message = 'Loading live staging ERP data...' }) => (
  <div className="erp-card p-10 flex flex-col items-center justify-center text-center gap-3">
    <Loader2 className="w-7 h-7 animate-spin text-blue-700" />
    <p className="text-sm font-medium text-slate-600">{message}</p>
  </div>
);

export const ErpEmptyState: React.FC<{
  title?: string;
  description?: string;
  action?: React.ReactNode;
}> = ({ title = 'No records found', description = 'Adjust your filters or add a new entry.', action }) => (
  <div className="erp-card p-10 flex flex-col items-center justify-center text-center gap-2">
    <Info className="w-7 h-7 text-slate-400" />
    <h3 className="text-sm font-bold text-slate-800">{title}</h3>
    <p className="text-xs text-slate-500 max-w-md">{description}</p>
    {action && <div className="mt-2">{action}</div>}
  </div>
);

export const ErpErrorBanner: React.FC<{
  message: string;
  onRetry?: () => void;
  onDismiss?: () => void;
}> = ({ message, onRetry, onDismiss }) => (
  <div role="alert" className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-rose-900 flex items-start justify-between gap-3 mb-4">
    <div className="flex items-start gap-2.5 text-sm">
      <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
      <span>{message}</span>
    </div>
    <div className="flex items-center gap-2 shrink-0">
      {onRetry && (
        <button type="button" onClick={onRetry} className="text-xs font-semibold text-rose-800 underline flex items-center gap-1 cursor-pointer">
          <RefreshCw size={12} /> Retry
        </button>
      )}
      {onDismiss && (
        <button type="button" onClick={onDismiss} aria-label="Dismiss error" className="text-rose-700 hover:text-rose-950 cursor-pointer">
          <X size={15} />
        </button>
      )}
    </div>
  </div>
);

export const ErpSuccessBanner: React.FC<{
  message: string;
  onDismiss?: () => void;
}> = ({ message, onDismiss }) => (
  <div role="status" className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-emerald-900 flex items-center justify-between gap-3 mb-4 text-sm">
    <div className="flex items-center gap-2">
      <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
      <span>{message}</span>
    </div>
    {onDismiss && (
      <button type="button" onClick={onDismiss} aria-label="Dismiss message" className="text-emerald-700 hover:text-emerald-950 cursor-pointer">
        <X size={15} />
      </button>
    )}
  </div>
);

export const ErpRestrictedPanel: React.FC<{ title?: string; description?: string }> = ({
  title = 'Confidential Financial Access Restricted',
  description = 'Wholesale purchase costs, margins, supplier ledgers, inventory valuations, and cheque security references are restricted to Owner and Finance Admin roles.',
}) => (
  <div className="erp-card p-5 border-amber-200 bg-amber-50/60 flex items-start gap-3">
    <Lock className="w-5 h-5 text-amber-700 shrink-0 mt-0.5" />
    <div>
      <h3 className="text-sm font-bold text-amber-900">{title}</h3>
      <p className="text-xs text-amber-800 mt-1">{description}</p>
    </div>
  </div>
);

export const ErpPaginationBar: React.FC<{
  page: number;
  totalPages: number;
  total: number;
  limit: number;
  onPageChange: (p: number) => void;
}> = ({ page, totalPages, total, limit, onPageChange }) => {
  if (total <= limit && totalPages <= 1) {
    return (
      <div className="px-4 py-2.5 bg-slate-50 border-t border-slate-200 text-xs text-slate-600 flex items-center justify-between">
        <span>Showing {total} {total === 1 ? 'record' : 'records'}</span>
      </div>
    );
  }
  return (
    <div className="px-4 py-2.5 bg-slate-50 border-t border-slate-200 text-xs text-slate-600 flex items-center justify-between gap-3 flex-wrap no-print">
      <span>
        Page <strong>{page}</strong> of <strong>{totalPages}</strong> ({total} total records)
      </span>
      <div className="flex items-center gap-1.5">
        <button
          type="button"
          disabled={page <= 1}
          onClick={() => onPageChange(page - 1)}
          className="erp-btn-secondary py-1 px-2 text-xs"
        >
          <ChevronLeft size={14} /> Prev
        </button>
        <button
          type="button"
          disabled={page >= totalPages}
          onClick={() => onPageChange(page + 1)}
          className="erp-btn-secondary py-1 px-2 text-xs"
        >
          Next <ChevronRight size={14} />
        </button>
      </div>
    </div>
  );
};

export const ErpModal: React.FC<{
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  size?: 'md' | 'lg' | 'xl';
  printable?: boolean;
  children: React.ReactNode;
}> = ({ open, onClose, title, subtitle, size = 'lg', printable = false, children }) => {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  const widths: Record<string, string> = {
    md: 'max-w-lg',
    lg: 'max-w-3xl',
    xl: 'max-w-5xl',
  };

  return (
    <div
      className={`fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/55 backdrop-blur-[1px] ${
        printable ? 'erp-modal-printable' : 'no-print'
      }`}
      role="dialog"
      aria-modal="true"
      aria-label={title}
    >
      <div className={`bg-white border border-slate-200 rounded-xl shadow-2xl w-full ${widths[size]} max-h-[90vh] flex flex-col overflow-hidden`}>
        <div className="px-5 py-3.5 border-b border-slate-200 bg-blue-950 text-white flex items-center justify-between gap-4 no-print">
          <div className="min-w-0">
            <h2 className="text-base font-bold truncate">{title}</h2>
            {subtitle && <p className="text-xs text-blue-200 truncate">{subtitle}</p>}
          </div>
          <button type="button" onClick={onClose} aria-label="Close modal" className="p-1 rounded-md text-blue-200 hover:text-white hover:bg-white/10 cursor-pointer">
            <X size={18} />
          </button>
        </div>
        <div className="p-5 overflow-y-auto flex-1 text-slate-900">{children}</div>
      </div>
    </div>
  );
};

export const ErpConfirmDialog: React.FC<{
  open: boolean;
  title: string;
  description: string;
  confirmLabel?: string;
  tone?: 'royal' | 'danger';
  loading?: boolean;
  onConfirm: () => void | Promise<void>;
  onCancel: () => void;
  children?: React.ReactNode;
}> = ({ open, title, description, confirmLabel = 'Confirm Action', tone = 'royal', loading = false, onConfirm, onCancel, children }) => {
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 no-print" role="alertdialog" aria-modal="true" aria-label={title}>
      <div className="bg-white border border-slate-200 rounded-xl shadow-2xl max-w-md w-full p-5 space-y-4">
        <div className="flex items-start gap-3">
          <div className={`p-2 rounded-lg shrink-0 ${tone === 'danger' ? 'bg-rose-50 text-rose-700' : 'bg-blue-50 text-blue-700'}`}>
            <AlertTriangle size={20} />
          </div>
          <div>
            <h3 className="text-base font-bold text-slate-900">{title}</h3>
            <p className="text-xs sm:text-sm text-slate-600 mt-1">{description}</p>
          </div>
        </div>
        {children}
        <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
          <button type="button" disabled={loading} onClick={onCancel} className="erp-btn-secondary">
            Cancel
          </button>
          <button
            type="button"
            disabled={loading}
            onClick={onConfirm}
            className={tone === 'danger'
              ? 'inline-flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-semibold bg-rose-700 text-white hover:bg-rose-800 disabled:opacity-50 cursor-pointer'
              : 'erp-btn-primary'}
          >
            {loading && <Loader2 size={14} className="animate-spin" />}
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
};

export const ErpPrintLetterhead: React.FC<{
  documentTitle: string;
  documentNumber?: string;
  generatedAt?: string;
  children?: React.ReactNode;
}> = ({ documentTitle, documentNumber, generatedAt, children }) => (
  <div className="erp-card p-6 bg-white text-slate-900 space-y-4 erp-print-root">
    <div className="flex items-start justify-between border-b-2 border-blue-900 pb-3">
      <div>
        <h2 className="text-lg font-extrabold text-blue-950 tracking-tight">KAKATIYA AQUA NEEDS</h2>
        <p className="text-xs text-slate-600">Aquaculture Inputs, Feed, Medicines & Farm Credit ERP</p>
      </div>
      <div className="text-right">
        <p className="text-sm font-bold text-blue-900 uppercase">{documentTitle}</p>
        {documentNumber && <p className="text-xs font-mono text-slate-700">{documentNumber}</p>}
        <p className="text-[11px] text-slate-500">{formatDateTimeIST(generatedAt || new Date())}</p>
      </div>
    </div>
    {children}
    <div className="flex justify-end pt-2 border-t border-slate-200 no-print">
      <button type="button" onClick={() => window.print()} className="erp-btn-primary">
        <Printer size={15} /> Print / Save PDF
      </button>
    </div>
  </div>
);
