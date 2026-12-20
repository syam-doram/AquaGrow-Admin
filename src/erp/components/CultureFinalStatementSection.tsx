import React, { useCallback, useEffect, useState } from 'react';
import { Download, Eye, FileText, History, MessageSquareOff, RefreshCw, ShieldCheck } from 'lucide-react';
import { shopErpApi } from '../services/shopErpApi';
import { formatDateDMY, formatErpError, formatINRFromPair } from '../utils/formatters';

interface Props {
  cultureId: string;
  cultureCode?: string;
  isFinancial: boolean;
  compact?: boolean;
}

export const CultureFinalStatementSection: React.FC<Props> = ({
  cultureId,
  cultureCode,
  isFinancial,
  compact = false,
}) => {
  const [variant, setVariant] = useState<'farmer' | 'internal'>('farmer');
  const [includeCash, setIncludeCash] = useState<boolean>(true);
  const [persistSnapshot, setPersistSnapshot] = useState<boolean>(true);
  const [loading, setLoading] = useState(false);
  const [pdfBusy, setPdfBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [data, setData] = useState<any>(null);

  const loadStatementData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await shopErpApi.getCultureFinalStatement(cultureId, {
        variant: isFinancial ? variant : 'farmer',
        includeCash,
      });
      setData(res);
    } catch (err) {
      setError(formatErpError(err));
    } finally {
      setLoading(false);
    }
  }, [cultureId, variant, includeCash, isFinancial]);

  useEffect(() => {
    loadStatementData();
  }, [loadStatementData]);

  const handleSnapshotPdf = async (snapshotNumber: string) => {
    setPdfBusy(true);
    setError(null);
    try {
      const blob = await shopErpApi.getCultureFinalStatementPdfBlob(cultureId, {
        snapshotNumber,
        persist: false,
        download: true,
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${snapshotNumber}.pdf`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 60000);
    } catch (err) {
      setError(formatErpError(err));
    } finally {
      setPdfBusy(false);
    }
  };

  const handlePdf = async (mode: 'download' | 'preview') => {
    setPdfBusy(true);
    setError(null);
    try {
      const blob = await shopErpApi.getCultureFinalStatementPdfBlob(cultureId, {
        variant: isFinancial ? variant : 'farmer',
        includeCash,
        persist: persistSnapshot,
        download: mode === 'download',
      });
      const url = URL.createObjectURL(blob);
      if (mode === 'download') {
        const a = document.createElement('a');
        a.href = url;
        const safeCode = (cultureCode || cultureId).replace(/[^a-zA-Z0-9_-]/g, '');
        a.download = `culture-statement-${safeCode}-${isFinancial ? variant : 'farmer'}.pdf`;
        document.body.appendChild(a);
        a.click();
        a.remove();
      } else {
        window.open(url, '_blank', 'noopener,noreferrer');
      }
      setTimeout(() => URL.revokeObjectURL(url), 60000);
      if (persistSnapshot) {
        await loadStatementData();
      }
    } catch (err) {
      setError(formatErpError(err));
    } finally {
      setPdfBusy(false);
    }
  };

  const cred = data?.creditAccountSummary || {};
  const harv = data?.harvestSummary || {};
  const cats = data?.categorySummary || {};
  const wa = data?.whatsappReadiness || {};
  const snapshots: any[] = data?.snapshots || [];

  const stmtBadgeColor =
    data?.statementType === 'REVISED_FINAL'
      ? 'bg-amber-100 text-amber-800 border-amber-200'
      : data?.statementType === 'FINAL'
        ? 'bg-emerald-100 text-emerald-800 border-emerald-200'
        : 'bg-blue-100 text-blue-800 border-blue-200';

  return (
    <div className="erp-card p-5 space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex items-center gap-2 flex-wrap">
            <h3 className="text-sm font-bold text-slate-900 flex items-center gap-1.5">
              <FileText size={15} className="text-blue-600" />
              Canonical Multi-Page A4 Culture Account &amp; Harvest Settlement Statement
            </h3>
            {data?.statementType && (
              <span className={`text-[11px] font-bold px-2 py-0.5 rounded border ${stmtBadgeColor}`}>
                {data.statementType} {Number(data.revision || 0) > 0 ? `(REV-${data.revision})` : ''}
              </span>
            )}
          </div>
          <p className="text-xs text-slate-500 mt-0.5">
            English + Telugu PDFKit report with C/F &amp; B/F carry-forward totals, category breakdown, cash advances, returns &amp; harvests.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <span
            className={`inline-flex items-center gap-1 px-2 py-1 rounded text-[11px] font-medium border ${
              wa.eligible
                ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                : 'bg-slate-50 text-slate-600 border-slate-200'
            }`}
          >
            <MessageSquareOff size={12} />
            WA Ready: {wa.eligible ? `Yes (${wa.recipientPhone})` : 'Not Eligible'} · Auto-Send OFF
          </span>
          <button type="button" onClick={loadStatementData} disabled={loading} className="erp-btn-secondary text-xs">
            <RefreshCw size={13} className={loading ? 'animate-spin' : ''} /> Refresh
          </button>
        </div>
      </div>

      {error && <div className="p-2.5 rounded bg-rose-50 border border-rose-200 text-rose-800 text-xs">{error}</div>}

      <div className="flex flex-wrap items-center justify-between gap-3 bg-slate-50 border border-slate-200 rounded-lg p-3">
        <div className="flex flex-wrap items-center gap-4 text-xs">
          {isFinancial ? (
            <div className="flex items-center gap-2">
              <span className="font-semibold text-slate-700">Statement Copy:</span>
              <select
                value={variant}
                onChange={(e) => setVariant(e.target.value as 'farmer' | 'internal')}
                className="erp-input py-1 px-2 text-xs w-auto"
              >
                <option value="farmer">Farmer Copy (Confidential Costs Redacted)</option>
                <option value="internal">Internal Authorized Copy (With Commission &amp; Buyer Pending)</option>
              </select>
            </div>
          ) : (
            <span className="inline-flex items-center gap-1 text-slate-600 font-medium">
              <ShieldCheck size={13} className="text-emerald-600" /> Farmer Copy (Confidential Costs Redacted)
            </span>
          )}

          <label className="inline-flex items-center gap-1.5 cursor-pointer text-slate-700">
            <input
              type="checkbox"
              checked={includeCash}
              onChange={(e) => setIncludeCash(e.target.checked)}
              className="rounded border-slate-300"
            />
            <span>Include Cash Purchases &amp; Cash Returns</span>
          </label>

          <label className="inline-flex items-center gap-1.5 cursor-pointer text-slate-700">
            <input
              type="checkbox"
              checked={persistSnapshot}
              onChange={(e) => setPersistSnapshot(e.target.checked)}
              className="rounded border-slate-300"
            />
            <span>Record Audit Snapshot (CSTMT)</span>
          </label>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={pdfBusy}
            onClick={() => handlePdf('preview')}
            className="erp-btn-secondary text-xs"
          >
            <Eye size={13} /> {pdfBusy ? 'Generating...' : 'Preview / Print PDF'}
          </button>
          <button
            type="button"
            disabled={pdfBusy}
            onClick={() => handlePdf('download')}
            className="erp-btn-primary text-xs"
          >
            <Download size={13} /> Download Final Statement PDF
          </button>
        </div>
      </div>

      {data && (
        <>
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5 text-xs">
            <div className="p-2.5 rounded border border-slate-200 bg-white">
              <div className="text-slate-500">Gross Credit Bills</div>
              <div className="font-bold text-slate-900 mt-0.5">{formatINRFromPair(cred.grossCreditPurchasesPaise)}</div>
            </div>
            <div className="p-2.5 rounded border border-slate-200 bg-white">
              <div className="text-slate-500">Credit Returns (-)</div>
              <div className="font-bold text-emerald-700 mt-0.5">-{formatINRFromPair(cred.approvedCreditReturnsPaise)}</div>
            </div>
            <div className="p-2.5 rounded border border-slate-200 bg-white">
              <div className="text-slate-500">Cash Advances (+)</div>
              <div className="font-bold text-amber-800 mt-0.5">+{formatINRFromPair(cred.approvedCashAdvancesPaise)}</div>
            </div>
            <div className="p-2.5 rounded border border-slate-200 bg-white">
              <div className="text-slate-500">Repaid + Recovery (-)</div>
              <div className="font-bold text-emerald-700 mt-0.5">
                -{formatINRFromPair(Number(cred.confirmedRepaymentsPaise || 0) + Number(cred.confirmedHarvestRecoveryPaise || 0))}
              </div>
            </div>
            <div className="p-2.5 rounded border border-slate-200 bg-white">
              <div className="text-slate-500">Total Harvest Gross</div>
              <div className="font-bold text-blue-800 mt-0.5">{formatINRFromPair(harv.totalGrossHarvestValuePaise)}</div>
            </div>
            <div
              className={`p-2.5 rounded border ${
                Number(cred.excessCreditPayablePaise || 0) > 0
                  ? 'border-emerald-300 bg-emerald-50'
                  : Number(cred.outstandingDebtPaise || 0) > 0
                    ? 'border-rose-300 bg-rose-50'
                    : 'border-slate-200 bg-slate-50'
              }`}
            >
              <div className="text-slate-600">
                {Number(cred.excessCreditPayablePaise || 0) > 0 ? 'Excess Refundable' : 'Outstanding Credit'}
              </div>
              <div className="font-bold text-slate-900 mt-0.5">
                {Number(cred.excessCreditPayablePaise || 0) > 0
                  ? formatINRFromPair(cred.excessCreditPayablePaise)
                  : formatINRFromPair(cred.outstandingDebtPaise)}
              </div>
            </div>
          </div>

          {!compact && (
            <>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
                {(['Feed', 'Medicine', 'Minerals', 'Other'] as const).map((cat) => {
                  const row = cats[cat] || {};
                  return (
                    <div key={cat} className="p-2.5 rounded border border-slate-200 bg-slate-50/70">
                      <div className="font-bold text-slate-800">{cat}</div>
                      <div className="text-[11px] text-slate-600 mt-0.5">
                        Gross Cred: {formatINRFromPair(row.grossCreditPaise)} · Cash: {formatINRFromPair(row.grossCashPaise)}
                      </div>
                      <div className="text-[11px] text-slate-700 font-semibold">
                        Returns: -{formatINRFromPair(row.creditReturnsPaise)} · Net Cred: {formatINRFromPair(row.netCreditPaise)}
                      </div>
                    </div>
                  );
                })}
              </div>

              {snapshots.length > 0 && (
                <div className="border-t border-slate-200 pt-3">
                  <div className="text-xs font-bold text-slate-700 mb-2 flex items-center gap-1.5">
                    <History size={13} /> Recorded PDF Statement Snapshots ({snapshots.length})
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-[11px] border-collapse">
                      <thead>
                        <tr className="border-b border-slate-200 text-slate-500">
                          <th className="py-1.5 pr-3">Snapshot #</th>
                          <th className="py-1.5 pr-3">Type</th>
                          <th className="py-1.5 pr-3">Copy</th>
                          <th className="py-1.5 pr-3">Checksum</th>
                          <th className="py-1.5 pr-3">Generated By</th>
                          <th className="py-1.5 pr-3">Generated At</th>
                          <th className="py-1.5 text-right">Reproduce</th>
                        </tr>
                      </thead>
                      <tbody>
                        {snapshots.slice(0, 8).map((s: any) => (
                          <tr key={s._id || s.statementNumber} className="border-b border-slate-100">
                            <td className="py-1.5 pr-3 font-mono font-semibold text-slate-800">{s.statementNumber}</td>
                            <td className="py-1.5 pr-3">
                              {s.isRevisedAfterClosure ? `REVISED (REV-${s.revision})` : s.isInterim ? 'INTERIM' : 'FINAL'}
                            </td>
                            <td className="py-1.5 pr-3 uppercase">{s.variant}</td>
                            <td className="py-1.5 pr-3 font-mono text-slate-600">{s.summaryChecksum}</td>
                            <td className="py-1.5 pr-3">{s.generatedByName || s.generatedBy}</td>
                            <td className="py-1.5 pr-3">{formatDateDMY(s.generatedAt || s.createdAt)}</td>
                            <td className="py-1.5 text-right">
                              <button
                                type="button"
                                disabled={pdfBusy}
                                onClick={() => handleSnapshotPdf(s.statementNumber)}
                                className="inline-flex items-center gap-1 px-2 py-0.5 rounded border border-slate-300 bg-white hover:bg-slate-50 text-[10px] font-semibold text-slate-700"
                              >
                                <Download size={10} /> PDF
                              </button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </>
          )}
        </>
      )}
    </div>
  );
};
