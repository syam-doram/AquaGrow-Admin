import React, { useState } from 'react';
import { AlertTriangle, Download, Eye, RotateCcw } from 'lucide-react';
import { shopErpApi } from '../services/shopErpApi';
import { formatErpError, formatINRFromPair } from '../utils/formatters';
import { SaleReturnWorkflowSection } from './SaleReturnWorkflowSection';

interface Props {
  cultureId: string;
  cultureCode?: string;
  farmerId?: string;
  summary: any;
  isFinancial: boolean;
  onOpenReturns?: () => void;
  onRefresh?: () => void | Promise<void>;
}

export const EndCultureReviewSummary: React.FC<Props> = ({
  cultureId,
  cultureCode,
  farmerId,
  summary,
  isFinancial,
  onOpenReturns,
  onRefresh,
}) => {
  const [pdfBusy, setPdfBusy] = useState(false);
  const [pdfErr, setPdfErr] = useState<string | null>(null);
  const [showInlineReturns, setShowInlineReturns] = useState(false);

  const fs = summary || {};
  const cats = fs.categoryBreakdown || {};
  const comm = fs.buyerCommissionSummary || {};

  const openStatementPdf = async (mode: 'preview' | 'download') => {
    setPdfBusy(true);
    setPdfErr(null);
    try {
      const blob = await shopErpApi.getCultureFinalStatementPdfBlob(cultureId, {
        variant: 'farmer',
        includeCash: true,
        persist: false,
        download: mode === 'download',
      });
      const url = URL.createObjectURL(blob);
      if (mode === 'download') {
        const a = document.createElement('a');
        a.href = url;
        const safeCode = (cultureCode || cultureId).replace(/[^a-zA-Z0-9_-]/g, '');
        a.download = `culture-statement-preclosure-${safeCode}.pdf`;
        document.body.appendChild(a);
        a.click();
        a.remove();
      } else {
        window.open(url, '_blank', 'noopener,noreferrer');
      }
      setTimeout(() => URL.revokeObjectURL(url), 60000);
    } catch (err) {
      setPdfErr(formatErpError(err));
    } finally {
      setPdfBusy(false);
    }
  };

  return (
    <div className="space-y-3 text-xs">
      {/* Category-wise Gross, Returns & Net Purchases */}
      {Object.keys(cats).length > 0 && (
        <div className="border border-slate-200 rounded-lg overflow-hidden bg-white">
          <div className="bg-slate-100 px-3 py-1.5 font-bold text-slate-800 flex items-center justify-between">
            <span>Category-Wise Inputs Summary (Gross, Returns &amp; Net)</span>
            <span className="text-[11px] font-medium text-slate-500">
              {fs.billCount ?? 0} bills · Cash {formatINRFromPair(fs.cashPurchasesPaise)}
            </span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-[11px]">
              <thead>
                <tr className="border-b border-slate-200 text-slate-500 bg-slate-50">
                  <th className="py-1.5 px-2.5">Category</th>
                  <th className="py-1.5 px-2.5 text-right">Gross Credit</th>
                  <th className="py-1.5 px-2.5 text-right">Gross Cash</th>
                  <th className="py-1.5 px-2.5 text-right">Approved Returns (-)</th>
                  <th className="py-1.5 px-2.5 text-right">Net Credit</th>
                </tr>
              </thead>
              <tbody>
                {(['Feed', 'Medicine', 'Minerals', 'Other'] as const).map((cat) => {
                  const r = cats[cat] || {};
                  return (
                    <tr key={cat} className="border-b border-slate-100">
                      <td className="py-1.5 px-2.5 font-semibold text-slate-800">{cat}</td>
                      <td className="py-1.5 px-2.5 text-right">{formatINRFromPair(r.grossCreditPaise)}</td>
                      <td className="py-1.5 px-2.5 text-right text-slate-600">{formatINRFromPair(r.grossCashPaise)}</td>
                      <td className="py-1.5 px-2.5 text-right text-emerald-700">-{formatINRFromPair(r.creditReturnsPaise)}</td>
                      <td className="py-1.5 px-2.5 text-right font-bold text-slate-900">{formatINRFromPair(r.netCreditPaise)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Consolidated Financial & Harvest Readiness Grid */}
      <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 bg-slate-50 p-3.5 rounded-lg border border-slate-200">
        <div>
          <span className="text-slate-500 block">Credit Purchases / Returns</span>
          <strong>{formatINRFromPair(fs.creditPurchasesPaise)}</strong>
          <span className="block text-[10px] text-emerald-700">
            Returns: -{formatINRFromPair(fs.approvedCreditReturnsPaise ?? fs.totalReturnsCreditPaise)} (Cash {formatINRFromPair(fs.cashPurchasesPaise)})
          </span>
        </div>
        <div>
          <span className="text-slate-500 block">Cash Advances Disbursed (+)</span>
          <strong className="text-amber-800">{formatINRFromPair(fs.totalCashAdvancesPaise)}</strong>
          {Number(fs.pendingCashAdvancesCount || 0) > 0 && (
            <span className="block text-[10px] text-rose-700 font-semibold">{fs.pendingCashAdvancesCount} pending approval</span>
          )}
        </div>
        <div>
          <span className="text-slate-500 block">Repayments &amp; Recovery (-)</span>
          <strong className="text-emerald-800">
            -{formatINRFromPair(Number(fs.confirmedRepaymentsPaise || 0) + Number(fs.confirmedHarvestRecoveryPaise || 0))}
          </strong>
          <span className="block text-[10px] text-slate-500">
            Repaid {formatINRFromPair(fs.confirmedRepaymentsPaise)} · Harvest {formatINRFromPair(fs.confirmedHarvestRecoveryPaise)}
          </span>
        </div>
        <div>
          <span className="text-slate-500 block">Parcel &amp; Final Harvests</span>
          <strong>
            {fs.parcelHarvestCount ?? 0} Parcel · {fs.finalHarvestCount ?? 0} Final
          </strong>
          <span className="block text-[10px] text-slate-500">Gross: {formatINRFromPair(fs.approvedHarvestValuePaise ?? fs.totalHarvestValuePaise)}</span>
        </div>
        <div>
          <span className="text-slate-500 block">Entitlement &amp; Remaining Payout</span>
          <strong className="text-blue-800">{formatINRFromPair(fs.remainingFarmerPayoutPaise)}</strong>
          <span className="block text-[10px] text-slate-500">
            Entitled: {formatINRFromPair(fs.netFarmerEntitlementPaise)} · Paid: {formatINRFromPair(fs.verifiedTotalFarmerPayoutPaise ?? (Number(fs.verifiedPaidDirectToFarmerPaise || 0) + Number(fs.verifiedKakatiyaPayoutPaise || 0)))}
          </span>
        </div>
        <div>
          <span className="text-slate-500 block">Pending Ops &amp; Buyer Payments</span>
          <strong>
            {fs.pendingHarvestReviewsCount ?? 0} reviews · {fs.incompleteOperationalDraftsCount ?? 0} drafts · {fs.pendingReturnsCount ?? 0} returns
          </strong>
          <span className="block text-[10px] text-slate-600">
            Buyer Pending:{' '}
            {isFinancial && !fs.pendingBuyerPaymentsRestricted
              ? formatINRFromPair(fs.pendingBuyerPaymentsGrossPaise ?? fs.pendingBuyerPaymentsPaise)
              : `${fs.pendingBuyerPaymentsCount ?? 0} pending (restricted)`}
          </span>
          <span className="block text-[10px] text-slate-500">
            Commission:{' '}
            {isFinancial && !comm.restricted
              ? `${formatINRFromPair(comm.totalCommissionPaise)} (${comm.harvestWithCommissionCount || 0} harvests)`
              : comm.harvestWithCommissionCount > 0
                ? 'Applicable (Financial Admin only)'
                : 'None recorded'}
          </span>
        </div>

        <div className="col-span-2 sm:col-span-3 pt-2 border-t border-slate-200 flex flex-wrap justify-between items-center gap-2 text-rose-900 font-bold">
          <span>Outstanding Farmer Credit (Retained After Closure):</span>
          <span>{formatINRFromPair(fs.farmerOutstandingCreditPaise ?? fs.outstandingCreditPaise)}</span>
        </div>
      </div>

      {/* Inline Quick Actions before Confirmation */}
      <div className="flex flex-wrap items-center justify-between gap-2 bg-slate-100/80 border border-slate-200 rounded-lg px-3 py-2">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => {
              setShowInlineReturns((v) => !v);
              if (onOpenReturns && !farmerId) onOpenReturns();
            }}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded border border-rose-300 bg-white text-rose-800 hover:bg-rose-50 text-[11px] font-semibold"
          >
            <RotateCcw size={12} /> {showInlineReturns ? 'Hide Product Returns Panel' : 'Initiate / Inspect Product Return'}
            {Number(fs.pendingReturnsCount || 0) > 0 ? ` (${fs.pendingReturnsCount} pending)` : ''}
          </button>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={pdfBusy}
            onClick={() => openStatementPdf('preview')}
            className="erp-btn-secondary py-1 px-2.5 text-[11px]"
          >
            <Eye size={12} /> {pdfBusy ? 'Generating...' : 'Preview Final Statement PDF'}
          </button>
          <button
            type="button"
            disabled={pdfBusy}
            onClick={() => openStatementPdf('download')}
            className="erp-btn-secondary py-1 px-2.5 text-[11px]"
          >
            <Download size={12} /> Download Final Statement PDF
          </button>
        </div>
      </div>

      {pdfErr && <p className="text-[11px] text-rose-700">{pdfErr}</p>}

      {showInlineReturns && (
        <div className="border border-rose-200 rounded-lg p-3 bg-white">
          <SaleReturnWorkflowSection
            farmerId={farmerId}
            cultureId={cultureId}
            compactTitle="Pre-Closure Product Returns & Approvals"
            onChanged={onRefresh}
          />
        </div>
      )}

      {!fs.closureReady && Array.isArray(fs.closureBlockers) && fs.closureBlockers.length > 0 && (
        <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-rose-900 space-y-1">
          <div className="font-bold flex items-center gap-1.5">
            <AlertTriangle size={14} /> Closure Prerequisites Required
          </div>
          {fs.closureBlockers.map((msg: string, i: number) => (
            <p key={i}>• {msg}</p>
          ))}
        </div>
      )}
    </div>
  );
};
