import React from 'react';
import { Link } from 'react-router-dom';
import { formatDateDMY, formatIndianNumber, formatINRFromPair } from '../utils/formatters';

interface HarvestAllocationBreakdownProps {
  harvest: any;
  isFinancial: boolean;
  canViewBuyers?: boolean;
  compact?: boolean;
}

const ARRANGEMENT_LABEL: Record<string, string> = {
  KAKATIYA_ARRANGED: 'Kakatiya Arranged',
  FARMER_ARRANGED: 'Farmer Arranged',
};

const PAYMENT_LABEL: Record<string, string> = {
  FULL_VIA_KAKATIYA: 'Full Via Kakatiya',
  CREDIT_RECOVERY_ONLY: 'Credit Recovery Only',
  DIRECT_TO_FARMER: 'Direct To Farmer',
};

export const HarvestAllocationBreakdown: React.FC<HarvestAllocationBreakdownProps> = ({
  harvest,
  isFinancial,
  canViewBuyers = false,
  compact = false,
}) => {
  if (!harvest) return null;

  const allocs: any[] = Array.isArray(harvest.buyerAllocations) ? harvest.buyerAllocations : [];
  const vehicles: any[] = Array.isArray(harvest.vehicleAllocations) ? harvest.vehicleAllocations : [];
  const weightRecon = harvest.weightReconciliation;
  const expBreakdown = harvest.expenseBreakdown;
  const expenses: any[] = Array.isArray(harvest.operationalExpenses) ? harvest.operationalExpenses : [];
  const showFinance = Boolean(isFinancial && !harvest.commissionRestricted);

  const sumAlloc = (getter: (a: any) => number) =>
    allocs.reduce((s, a) => s + Number(getter(a) || 0), 0);

  const totalCommissionPaise =
    harvest.buyerCommissionPaise ??
    harvest.commissionAmountPaise ??
    harvest.kakatiyaEarningsPaise ??
    sumAlloc((a) => a.buyerCommissionPaise);
  const totalObligationPaise =
    harvest.combinedBuyerObligationPaise ??
    harvest.totalBuyerObligationPaise ??
    (allocs.length > 0 ? sumAlloc((a) => a.totalBuyerObligationPaise ?? a.grossValuePaise) : harvest.grossValuePaise);
  const totalKakatiyaEarnPaise =
    harvest.kakatiyaEarningsPaise ??
    harvest.buyerCommissionPaise ??
    sumAlloc((a) => a.buyerCommissionPaise);
  const totalProposedRecPaise =
    harvest.proposedCreditRecoveryPaise ??
    harvest.creditDeductedPaise ??
    sumAlloc((a) => a.proposedCreditRecoveryPaise);
  const totalExpBuyerToKakatiya =
    harvest.expectedBuyerPaymentToKakatiyaPaise ??
    sumAlloc((a) => a.expectedBuyerPaymentToKakatiyaPaise);
  const totalExpBuyerToFarmer =
    harvest.expectedBuyerPaymentToFarmerPaise ??
    sumAlloc((a) => a.expectedBuyerPaymentToFarmerPaise);
  const totalExpKakatiyaToFarmer =
    harvest.expectedKakatiyaPayoutToFarmerPaise ??
    harvest.netPayableToFarmerPaise ??
    sumAlloc((a) => a.expectedKakatiyaPayoutToFarmerPaise);

  const renderCountLinesTable = (lines: any[], fallbackCount?: any, fallbackWt?: any, fallbackRateP?: any, fallbackRate?: any, fallbackGrossP?: any, fallbackGross?: any) => {
    const hasDetails = Array.isArray(lines) && lines.some((cl) => cl.grossWeightKg != null || Number(cl.rejectedWeightKg || 0) > 0);
    return (
      <div className="overflow-x-auto border border-slate-200 rounded">
        <table className="w-full text-left erp-table">
          <thead>
            <tr>
              <th>Lot ID / Count (/kg)</th>
              {hasDetails && <th className="text-right">Gross / Tare / Net</th>}
              {hasDetails && <th className="text-right">Rejected</th>}
              <th className="text-right">Accepted (kg)</th>
              <th className="text-right">Rate (/kg)</th>
              <th className="text-right">Line Gross</th>
            </tr>
          </thead>
          <tbody>
            {Array.isArray(lines) && lines.length > 0 ? (
              lines.map((cl: any, idx: number) => (
                <tr key={cl.lineId || idx}>
                  <td className="font-mono font-bold text-slate-900">
                    {cl.lineId ? <span className="text-[10px] text-slate-500 mr-1">{cl.lineId}</span> : null}
                    {cl.countPerKg ?? '—'}/kg
                  </td>
                  {hasDetails && (
                    <td className="text-right text-[11px] font-mono text-slate-600">
                      {cl.grossWeightKg ?? '—'} / {cl.tareWeightKg ?? 0} / {cl.netWeightKg ?? '—'}
                    </td>
                  )}
                  {hasDetails && (
                    <td className="text-right text-[11px] text-rose-700">
                      {Number(cl.rejectedWeightKg || 0) > 0 ? `${formatIndianNumber(cl.rejectedWeightKg)} kg` : '0 kg'}
                    </td>
                  )}
                  <td className="text-right font-semibold">{formatIndianNumber(cl.acceptedWeightKg ?? cl.weightKg ?? 0)} kg</td>
                  <td className="text-right font-mono">{formatINRFromPair(cl.ratePerKgPaise, cl.ratePerKg)}</td>
                  <td className="text-right font-bold text-slate-900">
                    {formatINRFromPair(cl.lineValuePaise ?? cl.lineGrossValuePaise, cl.lineValue ?? cl.lineGrossValue)}
                  </td>
                </tr>
              ))
            ) : (
              <tr>
                <td className="font-mono">{fallbackCount ?? '—'}/kg</td>
                <td className="text-right">{formatIndianNumber(fallbackWt ?? 0)} kg</td>
                <td className="text-right font-mono">{formatINRFromPair(fallbackRateP, fallbackRate)}</td>
                <td className="text-right font-bold">{formatINRFromPair(fallbackGrossP, fallbackGross)}</td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    );
  };

  return (
    <div className="space-y-3 text-xs">
      {/* Weight Reconciliation Strip */}
      {(weightRecon || Number(harvest.rejectedWeightKg || 0) > 0 || vehicles.length > 0) && (
        <div
          data-testid="admin-weight-reconciliation"
          className={`p-2.5 rounded-lg border flex flex-wrap items-center justify-between gap-2 ${
            weightRecon?.reconciled !== false
              ? 'bg-emerald-50/70 border-emerald-200 text-emerald-950'
              : 'bg-amber-50 border-amber-200 text-amber-950'
          }`}
        >
          <div className="flex flex-wrap gap-4">
            <span>
              Accepted: <strong>{formatIndianNumber(weightRecon?.totalAcceptedWeightKg ?? harvest.acceptedWeightKg ?? harvest.weightKg ?? 0)} kg</strong>
            </span>
            {Number(weightRecon?.totalRejectedWeightKg ?? harvest.rejectedWeightKg ?? 0) > 0 && (
              <span>
                Rejected: <strong className="text-rose-700">{formatIndianNumber(weightRecon?.totalRejectedWeightKg ?? harvest.rejectedWeightKg ?? 0)} kg</strong>
              </span>
            )}
            <span>
              Vehicle Allocated: <strong>{formatIndianNumber(weightRecon?.totalVehicleAllocatedWeightKg ?? 0)} kg</strong>
            </span>
            {Number(weightRecon?.unallocatedVehicleWeightKg ?? 0) > 0 && (
              <span>
                Unallocated: <strong className="text-amber-800">{formatIndianNumber(weightRecon?.unallocatedVehicleWeightKg)} kg</strong>
              </span>
            )}
          </div>
          <span className="font-bold text-[11px]">
            {weightRecon?.reconciled !== false ? 'Weight Reconciled ✓' : 'Allocation Pending Match'}
          </span>
        </div>
      )}

      {/* Financial Admin Combined Totals Strip */}
      {showFinance && allocs.length > 0 && (
        <div
          data-testid="admin-multi-buyer-financial-summary"
          className="p-3 rounded-lg border border-blue-200 bg-blue-50/50 grid grid-cols-2 sm:grid-cols-4 gap-2.5"
        >
          <div>
            <span className="text-slate-500 block text-[10px] uppercase">Gross Farmer Harvest</span>
            <strong className="text-slate-900">{formatINRFromPair(harvest.grossValuePaise, harvest.grossValue)}</strong>
          </div>
          <div>
            <span className="text-slate-500 block text-[10px] uppercase">Total Buyer Commission</span>
            <strong className="text-sky-900">+{formatINRFromPair(totalCommissionPaise)}</strong>
          </div>
          <div>
            <span className="text-slate-500 block text-[10px] uppercase">Combined Buyer Obligation</span>
            <strong className="text-blue-950">{formatINRFromPair(totalObligationPaise)}</strong>
          </div>
          <div>
            <span className="text-slate-500 block text-[10px] uppercase">Kakatiya Earnings (Calc.)</span>
            <strong className="text-emerald-800">{formatINRFromPair(totalKakatiyaEarnPaise)}</strong>
          </div>
          <div>
            <span className="text-slate-500 block text-[10px] uppercase">Proposed Credit Recovery</span>
            <strong className="text-emerald-700">{formatINRFromPair(totalProposedRecPaise)}</strong>
          </div>
          <div>
            <span className="text-slate-500 block text-[10px] uppercase">Expected Buyer → Kakatiya</span>
            <strong>{formatINRFromPair(totalExpBuyerToKakatiya)}</strong>
          </div>
          <div>
            <span className="text-slate-500 block text-[10px] uppercase">Expected Buyer → Farmer</span>
            <strong>{formatINRFromPair(totalExpBuyerToFarmer)}</strong>
          </div>
          <div>
            <span className="text-slate-500 block text-[10px] uppercase">Expected Kakatiya Payout</span>
            <strong className="text-blue-900">{formatINRFromPair(totalExpKakatiyaToFarmer)}</strong>
          </div>
        </div>
      )}

      {/* Buyer-Wise Allocations Cards */}
      {allocs.length > 0 ? (
        <div className="space-y-2.5">
          {!compact && (
            <p className="font-bold uppercase text-slate-600 text-[11px]">
              Buyer-Wise Allocations ({allocs.length})
            </p>
          )}
          {allocs.map((alloc: any, idx: number) => {
            const linkedBId = alloc.buyerId?._id ? String(alloc.buyerId._id) : alloc.buyerId ? String(alloc.buyerId) : '';
            const bCode = alloc.buyerCodeSnapshot || alloc.buyerId?.buyerCode;
            const bName = alloc.buyerName || alloc.buyerId?.buyerName || alloc.externalBuyerName || 'Buyer';
            const bPhone = alloc.buyerPhone || alloc.externalBuyerMobile || alloc.buyerId?.mobileNumber;
            const bComp = alloc.buyerCompanyNameSnapshot || alloc.externalBuyerCompany || alloc.buyerId?.companyName;
            const bLoc = alloc.buyerLocationSnapshot || alloc.externalBuyerLocation || alloc.buyerId?.location;
            const allocFinance = Boolean(showFinance && !alloc.commissionRestricted);
            return (
              <div
                key={alloc.allocationId || idx}
                data-testid={`admin-buyer-alloc-${alloc.allocationId || idx}`}
                className="border border-slate-200 rounded-lg bg-white overflow-hidden"
              >
                <div className="px-3 py-2 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono font-bold text-[11px] px-1.5 py-0.5 rounded bg-blue-100 text-blue-900">
                      {alloc.allocationId || `BAL-${idx + 1}`}
                    </span>
                    <strong className="text-slate-900">{bCode ? `${bCode} — ` : ''}{bName}</strong>
                    {linkedBId && canViewBuyers ? (
                      <Link to={`/erp/buyers/${linkedBId}`} className="text-[11px] text-blue-700 hover:underline font-semibold">
                        View Buyer →
                      </Link>
                    ) : null}
                    <span className={`px-1.5 py-0.5 rounded text-[10px] font-semibold ${
                      alloc.harvestArrangementType === 'FARMER_ARRANGED' ? 'bg-amber-100 text-amber-900' : 'bg-indigo-100 text-indigo-900'
                    }`}>
                      {ARRANGEMENT_LABEL[alloc.harvestArrangementType] || 'Kakatiya Arranged'}
                    </span>
                    <span className="px-1.5 py-0.5 rounded text-[10px] bg-slate-200/70 text-slate-700">
                      {PAYMENT_LABEL[alloc.paymentArrangement] || alloc.paymentArrangement || 'Full Via Kakatiya'}
                    </span>
                    {bComp && <span className="text-[11px] text-slate-500">({bComp})</span>}
                    {bPhone && <span className="text-[11px] font-mono text-slate-500">{bPhone}</span>}
                    {bLoc && <span className="text-[11px] text-slate-500">· {bLoc}</span>}
                  </div>
                  <div className="text-right font-semibold text-blue-950">
                    {formatIndianNumber(alloc.acceptedWeightKg ?? 0)} kg · {formatINRFromPair(alloc.grossValuePaise, alloc.grossValue)}
                    {Array.isArray(alloc.assignedVehicleIds) && alloc.assignedVehicleIds.length > 0 && (
                      <span className="ml-2 text-[10px] font-mono text-sky-800">[{alloc.assignedVehicleIds.join(', ')}]</span>
                    )}
                  </div>
                </div>
                <div className="p-2.5 space-y-2">
                  {renderCountLinesTable(alloc.countLines)}
                  {allocFinance && (
                    <div className="flex flex-wrap gap-x-5 gap-y-1 p-2 rounded bg-amber-50/70 border border-amber-200 text-[11px]">
                      <span>
                        Commission: <strong>{alloc.appliedCommissionPercent ?? 0}%</strong> ({formatINRFromPair(alloc.buyerCommissionPaise)})
                      </span>
                      <span>
                        Buyer Obligation: <strong className="text-blue-950">{formatINRFromPair(alloc.totalBuyerObligationPaise ?? alloc.grossValuePaise)}</strong>
                      </span>
                      <span>
                        Proposed Recovery: <strong className="text-emerald-800">{formatINRFromPair(alloc.proposedCreditRecoveryPaise)}</strong>
                      </span>
                      <span>
                        Buyer → Kakatiya: <strong>{formatINRFromPair(alloc.expectedBuyerPaymentToKakatiyaPaise)}</strong>
                      </span>
                      <span>
                        Buyer → Farmer: <strong>{formatINRFromPair(alloc.expectedBuyerPaymentToFarmerPaise)}</strong>
                      </span>
                      <span>
                        Kakatiya → Farmer: <strong>{formatINRFromPair(alloc.expectedKakatiyaPayoutToFarmerPaise)}</strong>
                      </span>
                      {alloc.commissionOverridden && alloc.commissionOverrideReason && (
                        <span className="text-amber-900">
                          Override Reason: <strong>{alloc.commissionOverrideReason}</strong>
                        </span>
                      )}
                    </div>
                  )}
                  {(alloc.buyerPaymentStatus ||
                    Number(alloc.verifiedTotalPaidPaise || 0) > 0 ||
                    Number(alloc.pendingVerificationPaise || 0) > 0 ||
                    alloc.dueDate) && (
                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 p-2 rounded bg-emerald-50/60 border border-emerald-200 text-[11px]">
                      <span>
                        Payment Status:{' '}
                        <strong className={alloc.buyerPaymentStatus === 'PAID' ? 'text-emerald-800' : alloc.buyerPaymentStatus === 'PARTIALLY_PAID' ? 'text-blue-800' : 'text-slate-700'}>
                          {(alloc.buyerPaymentStatus || 'UNPAID').replace(/_/g, ' ')}
                        </strong>
                      </span>
                      {alloc.dueDate && (
                        <span className="text-slate-600">Due: <strong>{formatDateDMY(alloc.dueDate)}</strong></span>
                      )}
                      {allocFinance && (
                        <>
                          <span>
                            Paid → Kakatiya: <strong className="text-emerald-800">{formatINRFromPair(alloc.verifiedPaidToKakatiyaPaise ?? 0)}</strong>
                          </span>
                          <span>
                            Pending Kakatiya: <strong className="text-amber-800">{formatINRFromPair(alloc.pendingKakatiyaReceivablePaise ?? 0)}</strong>
                          </span>
                          {Number(alloc.verifiedCommissionPaidPaise || 0) > 0 && (
                            <span>
                              Comm Paid: <strong className="text-blue-800">{formatINRFromPair(alloc.verifiedCommissionPaidPaise)}</strong>
                            </span>
                          )}
                        </>
                      )}
                      <span>
                        Paid → Farmer: <strong className="text-emerald-800">{formatINRFromPair(alloc.verifiedPaidDirectToFarmerPaise ?? 0)}</strong>
                      </span>
                      {Number(alloc.verifiedRecoveryEarmarkedPaise || 0) > 0 && (
                        <span className="px-1.5 py-0.5 rounded bg-amber-100 text-amber-900 font-semibold">
                          Verified Recovery (Unposted): {formatINRFromPair(alloc.verifiedRecoveryEarmarkedPaise)}
                        </span>
                      )}
                      {Number(alloc.pendingVerificationPaise || 0) > 0 && (
                        <span className="text-amber-700 font-semibold">
                          Awaiting Verif: {formatINRFromPair(alloc.pendingVerificationPaise)}
                        </span>
                      )}
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        /* Legacy single-buyer count rows view */
        renderCountLinesTable(
          harvest.countLines,
          harvest.countPerKg,
          harvest.acceptedWeightKg ?? harvest.weightKg,
          harvest.ratePerKgPaise ?? harvest.confirmedRatePerKgPaise,
          harvest.ratePerKg ?? harvest.confirmedRatePerKg,
          harvest.grossValuePaise,
          harvest.grossValue
        )
      )}

      {/* Vehicle-Wise Allocations Table */}
      {vehicles.length > 0 && (
        <div className="border border-slate-200 rounded-lg overflow-hidden bg-white">
          <div className="px-3 py-2 bg-slate-50 border-b border-slate-200 font-bold uppercase text-slate-600 text-[11px]">
            Vehicle-Wise Dispatch Allocations ({vehicles.length})
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left erp-table">
              <thead>
                <tr>
                  <th>Vehicle</th>
                  <th>Driver &amp; Transporter</th>
                  <th>Route</th>
                  <th>Carried Buyer Lots</th>
                  <th className="text-right">Allocated Weight</th>
                  <th className="text-right">Freight &amp; Party</th>
                </tr>
              </thead>
              <tbody>
                {vehicles.map((v: any, idx: number) => (
                  <tr key={v.vehicleAllocationId || idx}>
                    <td className="font-mono text-xs">
                      <div className="font-bold text-slate-900">{v.vehicleNumber}</div>
                      <div className="text-[10px] text-slate-500">{v.vehicleAllocationId} · {v.vehicleOwnership || 'HIRED'}</div>
                    </td>
                    <td className="text-xs">
                      <div>{v.driverName || '—'}{v.driverPhone ? ` (${v.driverPhone})` : ''}</div>
                      {v.transporterName && <div className="text-[10px] text-slate-500">{v.transporterName}</div>}
                    </td>
                    <td className="text-xs">
                      {v.loadingLocation || 'Farm'} → <strong>{v.deliveryDestination || 'Plant'}</strong>
                    </td>
                    <td className="text-xs">
                      {Array.isArray(v.buyerAllocations) && v.buyerAllocations.length > 0 ? (
                        v.buyerAllocations.map((vb: any, k: number) => (
                          <div key={k} className="text-[11px]">
                            <span className="font-mono font-semibold">{vb.allocationId}</span>
                            {vb.buyerName ? ` (${vb.buyerName})` : ''}
                            {Array.isArray(vb.countLineIds) && vb.countLineIds.length > 0 ? ` [${vb.countLineIds.join(', ')}]` : ''}
                            : <strong>{formatIndianNumber(vb.allocatedWeightKg)} kg</strong>
                          </div>
                        ))
                      ) : (
                        <span className="text-slate-400">General</span>
                      )}
                    </td>
                    <td className="text-right font-semibold">{formatIndianNumber(v.allocatedWeightKg ?? 0)} kg</td>
                    <td className="text-right text-xs">
                      <div className="font-semibold">{formatINRFromPair(v.freightChargesPaise, v.freightCharges)}</div>
                      <div className="text-[10px] text-slate-500">{v.expenseResponsibleParty || 'KAKATIYA'}</div>
                      {v.expenseResponsibleParty === 'SHARED' && Array.isArray(v.sharedAllocations) && (
                        <div className="text-[10px] text-slate-500">
                          {v.sharedAllocations.map((s: any) => `${s.party} ${s.percent ?? ''}%`).join(' / ')}
                        </div>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Scoped Expense Breakdown */}
      {(expBreakdown || expenses.length > 0) && (
        <div className="p-3 rounded-lg border border-slate-200 bg-white space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="font-bold uppercase text-slate-600 text-[11px]">
              Operational &amp; Freight Expenses
            </span>
            {expBreakdown && (
              <div className="flex flex-wrap gap-3 text-[11px]">
                <span>Total: <strong>{formatINRFromPair(expBreakdown.totalExpensesPaise)}</strong></span>
                <span>Farmer: <strong>{formatINRFromPair(expBreakdown.farmerBorneExpensesPaise)}</strong></span>
                <span>Buyer: <strong>{formatINRFromPair(expBreakdown.buyerBorneExpensesPaise)}</strong></span>
                <span>Kakatiya: <strong>{formatINRFromPair(expBreakdown.kakatiyaBorneExpensesPaise)}</strong></span>
              </div>
            )}
          </div>
          {expenses.length > 0 && (
            <div className="space-y-1 border-t border-slate-100 pt-1.5">
              {expenses.map((ex: any, i: number) => (
                <div key={ex.expenseId || i} className="flex flex-wrap justify-between gap-2 text-[11px]">
                  <span>
                    <span className="font-mono text-[10px] text-slate-500 mr-1">[{ex.scope || 'HARVEST'}{ex.scopeId ? `:${ex.scopeId}` : ''}]</span>
                    {ex.description} ({ex.responsibleParty || ex.category})
                    {ex.responsibleParty === 'SHARED' && Array.isArray(ex.sharedAllocations)
                      ? ` — ${ex.sharedAllocations.map((s: any) => `${s.party} ${s.percent ?? ''}%`).join(' / ')}`
                      : ''}
                  </span>
                  <strong>{formatINRFromPair(ex.amountPaise, ex.amount)}</strong>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
