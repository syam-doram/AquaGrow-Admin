/**
 * Typed Shop ERP API client built exclusively over `apiFetch` & `resolveApiBaseUrl` from aquagrowApi.ts.
 * - Zero direct `/api/` prefix passed into apiFetch (prevents duplicate `/api/api/` URLs)
 * - Zero production fallback URLs or secret bundling
 * - Supports idempotency keys & structured pagination metadata
 */
import { ApiError, apiFetch, BASE_URL, buildApiUrl, getAdminToken, handleAuthResponse } from '../../services/aquagrowApi';
import { generateIdempotencyKey } from '../utils/formatters';
import { sessionActivityHeaders } from '../../services/erpSession';

function buildQs(params?: Record<string, string | number | boolean | undefined | null>): string {
  if (!params) return '';
  const search = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    if (v !== undefined && v !== null && v !== '') {
      search.set(k, String(v));
    }
  }
  const s = search.toString();
  return s ? `?${s}` : '';
}

const DEFAULT_GET_CACHE_TTL_MS = 4000;
const REFERENCE_GET_CACHE_TTL_MS = 10000;

const inflightGets = new Map<string, Promise<any>>();
const responseCache = new Map<string, { expiresAt: number; value: any }>();
let cacheStats = { hits: 0, misses: 0, deduped: 0 };

function tokenScopePrefix(): string {
  try {
    const t = getAdminToken() || 'anon';
    return t.slice(-16);
  } catch {
    return 'anon';
  }
}

export function clearErpApiCache(): void {
  inflightGets.clear();
  responseCache.clear();
}

export function getErpApiCacheStats() {
  return { ...cacheStats, size: responseCache.size, inflight: inflightGets.size };
}

export function resetErpApiCacheStats(): void {
  cacheStats = { hits: 0, misses: 0, deduped: 0 };
}

export async function erpGet<T>(path: string, ttlMs = DEFAULT_GET_CACHE_TTL_MS): Promise<T> {
  const key = `${tokenScopePrefix()}:${path}`;
  const now = Date.now();
  const cached = responseCache.get(key);
  if (cached && cached.expiresAt > now) {
    cacheStats.hits += 1;
    return cached.value as T;
  }
  const existing = inflightGets.get(key);
  if (existing) {
    cacheStats.deduped += 1;
    return existing as Promise<T>;
  }
  cacheStats.misses += 1;
  const promise = apiFetch<T>(path)
    .then((data) => {
      responseCache.set(key, { expiresAt: Date.now() + ttlMs, value: data });
      return data;
    })
    .finally(() => {
      inflightGets.delete(key);
    });
  inflightGets.set(key, promise);
  return promise;
}

export const ERP_DATA_CHANGED_EVENT = 'aquagrow:erp-data-changed';

export interface PendingBatchPriceApproval {
  batchId: string;
  batchNumber: string;
  productId: string;
  productName: string;
  productCode: string;
  company?: string;
  mrpPaise: number | null;
  availableQuantity: number;
  baseStockUnit?: string;
  receivedAt?: string | null;
  reason: string;
  reasonCode: string;
}

async function erpMutate<T>(
  path: string,
  method: 'POST' | 'PUT' | 'PATCH' | 'DELETE',
  body?: Record<string, any>,
  idempotencyKey?: string
): Promise<T> {
  const key = idempotencyKey || (method === 'POST' ? generateIdempotencyKey('erp') : undefined);
  const payload = body && key && !body.idempotencyKey ? { ...body, idempotencyKey: key } : body;
  let succeeded = false;
  try {
    const result = await apiFetch<T>(path, {
      method,
      headers: key ? { 'Idempotency-Key': key } : undefined,
      body: payload ? JSON.stringify(payload) : undefined,
    });
    succeeded = true;
    return result;
  } finally {
    clearErpApiCache();
    if (succeeded && typeof window !== 'undefined') window.dispatchEvent(new Event(ERP_DATA_CHANGED_EVENT));
  }
}

/** Downloads a CSV string locally using permission-filtered data already retrieved from API. */
export function downloadCsvFromRows(filename: string, headers: string[], rows: Array<Array<string | number | null | undefined>>) {
  const esc = (v: string | number | null | undefined) => {
    const s = v == null ? '' : String(v);
    if (/[,"\n\r]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
    return s;
  };
  const csv = [headers.map(esc).join(','), ...rows.map((r) => r.map(esc).join(','))].join('\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** Fetches paginated collection returning X-Total-Count when backend doesn't wrap { items, total }. */
export async function fetchWithCount<T>(path: string): Promise<{ items: T; total: number }> {
  const token = getAdminToken();
  const res = await fetch(buildApiUrl(path, BASE_URL), {
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}`, ...sessionActivityHeaders() } : {}),
    },
  });
  handleAuthResponse(token, res, '/erp/request');
  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: `HTTP ${res.status}` }));
    throw new ApiError(res.status, (err as any).error || (err as any).message || `Request failed: ${res.status}`);
  }
  const data = await res.json();
  const hdrTotal = Number(res.headers.get('X-Total-Count'));
  if (Array.isArray(data)) {
    return { items: data as T, total: Number.isFinite(hdrTotal) && hdrTotal > 0 ? hdrTotal : data.length };
  }
  if (data && Array.isArray(data.items)) {
    return { items: data as T, total: Number(data.total ?? data.items.length) };
  }
  return { items: data as T, total: Number.isFinite(hdrTotal) ? hdrTotal : 0 };
}

export const shopErpApi = {
  // ── Dashboard ─────────────────────────────────────────────────────────────
  getDashboardSummary: () => erpGet<any>('/shop/dashboard/summary', 3000),

  // ── Company, Brands & Deals ───────────────────────────────────────────────
  listCompanies: (params?: { q?: string; recordType?: string; isActive?: string; page?: number; limit?: number; paginate?: boolean }) =>
    erpGet<any>(`/shop/company${buildQs(params)}`, REFERENCE_GET_CACHE_TTL_MS),
  createCompany: (body: any, idempotencyKey?: string) => erpMutate<any>('/shop/company', 'POST', body, idempotencyKey),
  updateCompany: (id: string, body: any) => erpMutate<any>(`/shop/company/${id}`, 'PUT', body),
  deactivateCompany: (id: string) => erpMutate<any>(`/shop/company/${id}`, 'DELETE'),
  getCompanyProducts: (id: string, params?: { isActive?: string }) => erpGet<any>(`/shop/company/${id}/products${buildQs(params)}`),
  getCompanyPurchases: (id: string, params?: { from?: string; to?: string }) => erpGet<any>(`/shop/company/${id}/purchases${buildQs(params)}`),
  linkCompanySuppliers: (id: string, supplierIds: string[]) => erpMutate<any>(`/shop/company/${id}/suppliers`, 'PUT', { supplierIds }),
  listCompanyDeals: (params?: { status?: string; dealType?: string; companyId?: string; supplierId?: string }) =>
    erpGet<any[]>(`/shop/company/deals${buildQs(params)}`, REFERENCE_GET_CACHE_TTL_MS),
  createCompanyDeal: (body: any, idempotencyKey?: string) => erpMutate<any>('/shop/company/deals', 'POST', body, idempotencyKey),
  updateCompanyDeal: (dealId: string, body: any) => erpMutate<any>(`/shop/company/deals/${dealId}`, 'PUT', body),

  // ── Suppliers, Ledgers, Payments, Consignment & Supplier Returns ──────────
  listSuppliers: (params?: {
    q?: string;
    supplierType?: string;
    companyId?: string;
    isActive?: string;
    paymentStatus?: string;
    sortBy?: string;
    sortDir?: string;
    page?: number;
    limit?: number;
    paginate?: boolean;
  }) => erpGet<any>(`/suppliers${buildQs(params)}`, REFERENCE_GET_CACHE_TTL_MS),
  getSupplier: (id: string) => erpGet<any>(`/suppliers/${id}`),
  createSupplier: (body: any, idempotencyKey?: string) => erpMutate<any>('/suppliers', 'POST', body, idempotencyKey),
  updateSupplier: (id: string, body: any) => erpMutate<any>(`/suppliers/${id}`, 'PUT', body),
  getSupplierProducts: (id: string, params?: { q?: string }) =>
    erpGet<any>(`/suppliers/${id}/products${buildQs(params)}`),
  getSupplierProductHistory: (id: string, productId: string) =>
    erpGet<any>(`/suppliers/${id}/products/${productId}/history`),
  getSupplierPurchases: (id: string, params?: { status?: string; from?: string; to?: string; enriched?: boolean }) =>
    erpGet<any>(`/suppliers/${id}/purchases${buildQs(params)}`),
  getSupplierLedger: (id: string, params?: { from?: string; to?: string; page?: number; limit?: number }) =>
    erpGet<any>(`/suppliers/${id}/ledger${buildQs(params)}`),
  getSupplierDocuments: (id: string) =>
    erpGet<{ supplierId: string; documents: any[] }>(`/suppliers/${id}/documents`),
  addSupplierDocument: (id: string, body: { title: string; documentType?: string; url?: string; notes?: string }) =>
    erpMutate<any>(`/suppliers/${id}/documents`, 'POST', body),
  getSupplierStatementPdfBlob: async (id: string, params?: { from?: string; to?: string }): Promise<Blob> => {
    const token = getAdminToken();
    const res = await fetch(buildApiUrl(`/suppliers/${id}/statement.pdf${buildQs(params)}`, BASE_URL), {
      method: 'GET',
      headers: token ? { Authorization: `Bearer ${token}`, ...sessionActivityHeaders() } : {},
    });
    handleAuthResponse(token, res, '/erp/request');
    if (!res.ok) {
      const err = await res.json().catch(() => ({ error: `HTTP ${res.status}` }));
      throw new ApiError(res.status, (err as any).error || (err as any).message || `Statement PDF failed: ${res.status}`);
    }
    return res.blob();
  },
  recordSupplierPayment: (id: string, body: any, idempotencyKey?: string) =>
    erpMutate<any>(`/suppliers/${id}/payments`, 'POST', body, idempotencyKey),
  listSupplierPayments: (params?: {
    supplierId?: string;
    purchaseOrderId?: string;
    verificationStatus?: string;
    method?: string;
    from?: string;
    to?: string;
    limit?: number;
  }) => erpGet<any[]>(`/suppliers/payments${buildQs(params)}`),
  getSupplierPaymentDetail: (paymentId: string) =>
    erpGet<{ supplierPayment: any; linkedPurchaseOrders: any[]; auditHistory: any[] }>(`/suppliers/payments/${paymentId}`),
  verifySupplierPayment: (
    paymentId: string,
    body?: { poAllocations?: any[]; allowAdvanceOnExcess?: boolean; notes?: string }
  ) => erpMutate<any>(`/suppliers/payments/${paymentId}/verify`, 'POST', body || {}),
  rejectSupplierPayment: (paymentId: string, reason: string) =>
    erpMutate<any>(`/suppliers/payments/${paymentId}/reject`, 'POST', { reason }),
  updateSupplierChequeStatus: (
    paymentId: string,
    body: { chequeClearanceStatus: 'CLEARED' | 'BOUNCED'; chequeBounceReason?: string }
  ) => erpMutate<any>(`/suppliers/payments/${paymentId}/cheque-status`, 'PUT', body),
  reverseSupplierPayment: (paymentId: string, reason: string) =>
    erpMutate<any>(`/suppliers/payments/${paymentId}/reverse`, 'POST', { reason }),
  allocateSupplierAdvance: (
    supplierId: string,
    body: { paymentId: string; poAllocations?: any[]; autoAllocateFifo?: boolean }
  ) => erpMutate<any>(`/suppliers/${supplierId}/advances/allocate`, 'POST', body),
  getConsignmentSummary: (params?: { supplierId?: string }) => erpGet<any>(`/suppliers/consignments/summary${buildQs(params)}`),
  settleConsignment: (body: any, idempotencyKey?: string) =>
    erpMutate<any>('/suppliers/consignments/settlements', 'POST', body, idempotencyKey),
  listSupplierReturns: (params?: { supplierId?: string; status?: string }) => erpGet<any[]>(`/suppliers/returns${buildQs(params)}`),
  createSupplierReturn: (body: any, idempotencyKey?: string) => erpMutate<any>('/suppliers/returns', 'POST', body, idempotencyKey),
  approveSupplierReturn: (returnId: string, body: any) => erpMutate<any>(`/suppliers/returns/${returnId}/approve`, 'POST', body),

  // ── Products & Readiness ──────────────────────────────────────────────────
  listProducts: (params?: { q?: string; category?: string; companyId?: string; brandId?: string; billingEligible?: string; isActive?: string; page?: number; limit?: number; paginate?: boolean }) =>
    erpGet<any>(`/products${buildQs(params)}`, REFERENCE_GET_CACHE_TTL_MS),
  getProductAdminReview: () => erpGet<any>('/products/admin-review'),
  getProduct: (id: string) => erpGet<any>(`/products/${id}`),
  updateBatchSellingPrice: (id: string, body: any) => erpMutate<any>(`/shop/inventory/batches/${id}/selling-price`, "PUT", body),
  getProductBatches: (id: string) => erpGet<any[]>(`/products/${id}/batches`),
  getFreshProductBatches: (id: string) => apiFetch<any[]>(`/products/${encodeURIComponent(id)}/batches`, { cache: "no-store" }),
  getProductMovements: (id: string) => erpGet<any[]>(`/products/${id}/movements`),
  getProductDosageSheet: (id: string) => erpGet<any>(`/products/${id}/dosage-sheet`, REFERENCE_GET_CACHE_TTL_MS),
  createProduct: (body: any, idempotencyKey?: string) => erpMutate<any>('/products', 'POST', body, idempotencyKey),
  updateProduct: (id: string, body: any) => erpMutate<any>(`/products/${id}`, 'PUT', body),
  updateProductSellingPrice: (id: string, body: any) => erpMutate<any>(`/products/${id}/selling-price`, 'PUT', body),
  rejectPendingProductPricing: (id: string) => erpMutate<any>(`/products/${id}/reject-pending-pricing`, 'POST', {}),

  // ── Purchase Orders & Receipts ────────────────────────────────────────────
  listPurchaseOrders: (params?: {
    status?: string;
    paymentStatus?: string;
    supplierId?: string;
    companyId?: string;
    purchaseType?: string;
    from?: string;
    to?: string;
  }) => erpGet<any[]>(`/purchase-orders${buildQs(params)}`),
  getPurchaseOrder: (id: string) => erpGet<any>(`/purchase-orders/${id}`),
  getPODependencies: (id: string) => erpGet<any>(`/purchase-orders/${id}/dependencies`),
  getPOPayments: (id: string, params?: { from?: string; to?: string }) =>
    erpGet<{ summary: any; payments: any[] }>(`/purchase-orders/${id}/payments${buildQs(params)}`),
  recordPOPayment: (id: string, body: any, idempotencyKey?: string) =>
    erpMutate<any>(`/purchase-orders/${id}/payments`, 'POST', body, idempotencyKey),
  getPurchaseOrderPrint: (id: string) => apiFetch<any>(`/purchase-orders/${id}/print`),
  getPurchaseOrderCopyDraft: (id: string, mode: 'reorder' | 'clone') =>
    apiFetch<any>(`/purchase-orders/${id}/copy-draft${buildQs({ mode })}`),
  createPurchaseOrder: (body: any, idempotencyKey?: string) => erpMutate<any>('/purchase-orders', 'POST', body, idempotencyKey),
  updatePurchaseOrder: (id: string, body: any) => erpMutate<any>(`/purchase-orders/${id}`, 'PUT', body),
  transitionPO: (id: string, action: 'approve' | 'order' | 'dispatch' | 'close', body?: any) =>
    erpMutate<any>(`/purchase-orders/${id}/${action}`, 'POST', body || {}),
  cancelPO: (id: string, body: { cancellationReason: string; cancellationExplanation?: string }) =>
    erpMutate<any>(`/purchase-orders/${id}/cancel`, 'POST', body),
  receivePurchaseOrder: (id: string, body: any, idempotencyKey?: string) =>
    erpMutate<any>(`/purchase-orders/${id}/receive`, 'POST', body, idempotencyKey),
  getPOExpenses: (id: string) => erpGet<any>(`/purchase-orders/${id}/expenses`),
  addPOExpense: (id: string, body: any, idempotencyKey?: string) =>
    erpMutate<any>(`/purchase-orders/${id}/expenses`, 'POST', body, idempotencyKey),
  payPOExpense: (id: string, expId: string, body: any, idempotencyKey?: string) =>
    erpMutate<any>(`/purchase-orders/${id}/expenses/${expId}/pay`, 'POST', body, idempotencyKey),
  reversePOExpense: (id: string, expId: string, reason: string) =>
    erpMutate<any>(`/purchase-orders/${id}/expenses/${expId}/reverse`, 'POST', { reason }),
  allocatePOExpenses: (id: string, body: any, idempotencyKey?: string) =>
    erpMutate<any>(`/purchase-orders/${id}/expenses/allocate`, 'POST', body, idempotencyKey),
  listPendingCostingReceipts: () => erpGet<any[]>('/receipts/pending-costing'),
  submitReceiptCosting: (id: string, body: any) => erpMutate<any>(`/receipts/${id}/costing`, 'PUT', body),

  // ── Inventory ─────────────────────────────────────────────────────────────
  getPendingBatchPriceApprovals: () => apiFetch<{ count: number; items: PendingBatchPriceApproval[] }>('/shop/inventory/batch-price-approvals', { cache: 'no-store' }),
  listInventoryBatches: (params?: { productId?: string; ownershipType?: string; status?: string; expiringWithinDays?: number; limit?: number }) =>
    erpGet<any[]>(`/shop/inventory/batches${buildQs(params)}`),
  getInventoryBatchDetail: (id: string) => erpGet<any>(`/shop/inventory/batches/${id}`),
  editInventoryBatch: (id: string, body: any) => erpMutate<any>(`/shop/inventory/batches/${id}`, 'PUT', body),
  correctBatchFinancials: (id: string, body: any) =>
    erpMutate<any>(`/shop/inventory/batches/${id}/financial-correction`, 'POST', body),
  getInventoryBatchHistory: (id: string) => erpGet<any>(`/shop/inventory/batches/${id}/history`),
  addOpeningStock: (body: any, idempotencyKey?: string) => erpMutate<any>('/shop/inventory/opening-stock', 'POST', body, idempotencyKey),
  createStockAdjustment: (body: any, idempotencyKey?: string) => erpMutate<any>('/shop/inventory/adjustments', 'POST', body, idempotencyKey),
  listStockMovements: (params?: {
    productId?: string;
    batchId?: string;
    batchNumber?: string;
    company?: string;
    category?: string;
    type?: string;
    reason?: string;
    movementCategory?: string;
    supplierId?: string;
    invoiceNumber?: string;
    q?: string;
    from?: string;
    to?: string;
    page?: number;
    limit?: number;
    paginate?: boolean;
  }) => erpGet<any>(`/shop/inventory/movements${buildQs(params)}`),
  getInventoryAlerts: (days = 30) => erpGet<any>(`/shop/inventory/alerts${buildQs({ days })}`),
  getInventoryAlertsPreview: (days = 30) =>
    erpGet<any>(`/shop/inventory/alerts/whatsapp-preview${buildQs({ days })}`),
  getDailyInventoryReport: (params?: string | { date?: string; company?: string; category?: string; productId?: string; stockFilter?: string }) =>
    erpGet<any>(`/shop/inventory/daily-report${buildQs(typeof params === 'string' ? { date: params } : params)}`),
  listPhysicalStockCounts: (params?: { date?: string; status?: string; productId?: string }) =>
    erpGet<any>(`/shop/inventory/daily-report/physical-count${buildQs(params)}`),
  submitPhysicalStockCount: (body: { dateKey?: string; entries: Array<{ productId: string; batchId?: string; physicalPackages: number; remarks?: string }> }) =>
    erpMutate<any>('/shop/inventory/daily-report/physical-count', 'POST', body),
  reviewPhysicalStockCount: (id: string, body: { action: 'approve_adjustment' | 'reject'; batchId?: string; reviewNotes: string }) =>
    erpMutate<any>(`/shop/inventory/daily-report/physical-count/${id}/review`, 'POST', body),
  getInventoryByCompany: () => erpGet<any>('/shop/inventory/by-company'),
  getInventoryValuation: () => erpGet<any>('/shop/inventory/valuation'),
  reconcileInventory: () => erpGet<any>('/shop/inventory/reconcile'),

  // ── Farmers & Cultures ────────────────────────────────────────────────────
  listShopFarmers: (params?: { q?: string; creditStatus?: string; village?: string; hasOutstanding?: string; isActive?: string; page?: number; limit?: number; paginate?: boolean }) =>
    erpGet<any>(`/shop/farmers${buildQs(params)}`, REFERENCE_GET_CACHE_TTL_MS),
  getShopFarmer: (id: string) => erpGet<any>(`/shop/farmers/${id}`),
  createShopFarmer: (body: any, idempotencyKey?: string) => erpMutate<any>('/shop/farmers', 'POST', body, idempotencyKey),
  updateShopFarmer: (id: string, body: any) => erpMutate<any>(`/shop/farmers/${id}`, 'PUT', body),
  approveFarmerCredit: (id: string, body: any) => erpMutate<any>(`/shop/farmers/${id}/credit-approval`, 'POST', body),
  suspendFarmerCredit: (id: string, reason: string) => erpMutate<any>(`/shop/farmers/${id}/credit-suspend`, 'POST', { reason }),
  reactivateFarmerCredit: (id: string, body?: any) => erpMutate<any>(`/shop/farmers/${id}/credit-reactivate`, 'POST', body || {}),
  getFarmerCheques: (id: string) => erpGet<any>(`/shop/farmers/${id}/cheques`),
  addFarmerCheque: (id: string, body: any) => erpMutate<any>(`/shop/farmers/${id}/cheques`, 'POST', body),
  getFarmerAgreements: (id: string) => erpGet<any>(`/shop/farmers/${id}/agreements`),
  getFarmerAgreementPdf: async (farmerId: string, agreementId: string): Promise<Blob> => {
    const token = getAdminToken();
    const res = await fetch(buildApiUrl(`/shop/farmers/${farmerId}/agreements/${agreementId}/pdf`, BASE_URL), {
      headers: token ? { Authorization: `Bearer ${token}`, ...sessionActivityHeaders() } : {},
    });
    handleAuthResponse(token, res, '/erp/request');
    if (!res.ok) throw new ApiError(res.status, 'Unable to download signed agreement.');
    return res.blob();
  },
  addFarmerAgreement: (id: string, body: any) => erpMutate<any>(`/shop/farmers/${id}/agreements`, 'POST', body),
  getFarmerPurchases: (id: string, cultureId?: string) => erpGet<any>(`/shop/farmers/${id}/purchases${buildQs({ cultureId })}`),
  getFarmerHarvests: (id: string) => erpGet<any>(`/shop/farmers/${id}/harvests`),
  getFarmerLedger: (id: string, params?: { cultureId?: string; from?: string; to?: string }) =>
    erpGet<any>(`/shop/farmers/${id}/ledger${buildQs(params)}`),
  getFarmerStatement: (id: string, params?: { cultureId?: string; from?: string; to?: string }) =>
    erpGet<any>(`/shop/farmers/${id}/statement${buildQs(params)}`),
  listFarmerAdvances: (farmerId: string, params?: { cultureId?: string; status?: string }) =>
    erpGet<any[]>(`/shop/farmers/${farmerId}/advances${buildQs(params)}`),
  listPendingFarmerAdvances: (params?: { status?: string; farmerId?: string; cultureId?: string }) =>
    erpGet<any[]>(`/shop/farmers/advances${buildQs(params)}`),
  createFarmerAdvance: (farmerId: string, body: any, idempotencyKey?: string) =>
    erpMutate<any>(`/shop/farmers/${farmerId}/advances`, 'POST', body, idempotencyKey),
  approveFarmerAdvance: (advanceId: string, body?: any) =>
    erpMutate<any>(`/shop/farmers/advances/${advanceId}/approve`, 'POST', body || {}),
  rejectFarmerAdvance: (advanceId: string, reason: string) =>
    erpMutate<any>(`/shop/farmers/advances/${advanceId}/reject`, 'POST', { reason }),
  reverseFarmerAdvance: (advanceId: string, reason: string) =>
    erpMutate<any>(`/shop/farmers/advances/${advanceId}/reverse`, 'POST', { reason }),
  recordFarmerOpeningBalance: (id: string, body: any, idempotencyKey?: string) =>
    erpMutate<any>(`/shop/farmers/${id}/opening-balance`, 'POST', body, idempotencyKey),
  recordFarmerAdjustment: (id: string, body: any, idempotencyKey?: string) =>
    erpMutate<any>(`/shop/farmers/${id}/adjustments`, 'POST', body, idempotencyKey),
  recordFarmerCreditRecovery: (id: string, body: any, idempotencyKey?: string) =>
    erpMutate<any>(`/shop/farmers/${id}/payments`, 'POST', body, idempotencyKey),
  getFarmerAuditHistory: (id: string) => erpGet<any>(`/shop/farmers/${id}/audit-history`),

  listCultures: (params?: { farmerId?: string; status?: string; q?: string; from?: string; to?: string; page?: number; limit?: number; paginate?: boolean }) =>
    erpGet<any>(`/shop/cultures${buildQs(params)}`),
  createCulture: (body: any, idempotencyKey?: string) => erpMutate<any>('/shop/cultures', 'POST', body, idempotencyKey),
  updateCulture: (id: string, body: any) => erpMutate<any>(`/shop/cultures/${id}`, 'PUT', body),
  completeCulture: (id: string, body?: any) => erpMutate<any>(`/shop/cultures/${id}/complete`, 'PUT', body || {}),
  cancelCulture: (id: string, reason: string) => erpMutate<any>(`/shop/cultures/${id}/cancel`, 'PUT', { reason }),
  getCultureSummary: (id: string) => erpGet<any>(`/shop/cultures/${id}/summary`),
  getCultureDetails: (id: string) => erpGet<any>(`/shop/cultures/${id}/details`),

  // ── Sales, Billing, Returns & Ledger ──────────────────────────────────────
  listSales: (params?: { farmerId?: string; cultureId?: string; status?: string; customerType?: string; paymentMode?: string; from?: string; to?: string; page?: number; limit?: number; paginate?: boolean }) =>
    erpGet<any>(`/shop/sales${buildQs(params)}`),
  getSale: (id: string) => erpGet<any>(`/shop/sales/${id}`),
  getSalePrint: (id: string) => erpGet<any>(`/shop/sales/${id}/print`),
  getSalePdfBlob: async (id: string): Promise<Blob> => {
    const token = getAdminToken();
    const res = await fetch(buildApiUrl(`/shop/sales/${id}/pdf?download=1`, BASE_URL), {
      method: 'GET',
      headers: token ? { Authorization: `Bearer ${token}`, ...sessionActivityHeaders() } : {},
    });
    handleAuthResponse(token, res, '/erp/request');
    if (!res.ok) {
      const err = await res.json().catch(() => ({ error: `HTTP ${res.status}` }));
      throw new ApiError(res.status, (err as any).error || (err as any).message || `PDF download failed: ${res.status}`);
    }
    return res.blob();
  },
  createSale: (body: any, idempotencyKey?: string) => erpMutate<any>('/shop/sales', 'POST', body, idempotencyKey),
  acknowledgeSale: (id: string, body: any) => erpMutate<any>(`/shop/sales/${id}/acknowledge`, 'POST', body),
  recordInvoicePayment: (id: string, body: any, idempotencyKey?: string) =>
    erpMutate<any>(`/shop/sales/${id}/payments`, 'POST', body, idempotencyKey),
  cancelSale: (id: string, reason?: string) => erpMutate<any>(`/shop/sales/${id}/cancel`, 'POST', { reason }),
  listSaleReturns: (params?: { invoiceId?: string; farmerId?: string; cultureId?: string; approvalStatus?: string }) =>
    erpGet<any[]>(`/shop/sales/returns${buildQs(params)}`),
  getReturnEligibleInvoices: (params?: { farmerId?: string; cultureId?: string; invoiceId?: string }) =>
    erpGet<any[]>(`/shop/sales/return-eligible${buildQs(params)}`),
  createSaleReturnRequest: (invoiceId: string, body: any, idempotencyKey?: string) =>
    erpMutate<any>(`/shop/sales/${invoiceId}/return-requests`, 'POST', body, idempotencyKey),
  approveSaleReturn: (returnId: string, body: any) =>
    erpMutate<any>(`/shop/sales/returns/${returnId}/approve`, 'POST', body),
  rejectSaleReturn: (returnId: string, reason: string) =>
    erpMutate<any>(`/shop/sales/returns/${returnId}/reject`, 'POST', { reason }),
  reverseSaleReturn: (returnId: string, reason: string) =>
    erpMutate<any>(`/shop/sales/returns/${returnId}/reverse`, 'POST', { reason }),
  createSaleReturn: (invoiceId: string, body: any, idempotencyKey?: string) =>
    erpMutate<any>(`/shop/sales/${invoiceId}/returns`, 'POST', body, idempotencyKey),
  getSaleReturnCreditNote: (returnId: string) => erpGet<any>(`/shop/sales/returns/${returnId}/credit-note`),
  listInventoryQuarantine: (params?: { status?: string; productId?: string }) =>
    erpGet<any[]>(`/shop/inventory/quarantine${buildQs(params)}`),
  writeOffQuarantinedItem: (id: string, body: { disposalMethod: string; notes: string }) =>
    erpMutate<any>(`/shop/inventory/quarantine/${id}/write-off`, 'POST', body),
  getOverdueLedger: (asOfDays?: number) => erpGet<any>(`/shop/ledger/overdue${buildQs({ asOfDays })}`),

  // ── Harvest Drafts & Settlements ──────────────────────────────────────────
  listHarvestDrafts: (params?: { status?: string; farmerId?: string; from?: string; to?: string }) =>
    erpGet<any[]>(`/harvests${buildQs(params)}`),
  listHarvestSettlements: (params?: {
    farmerId?: string;
    cultureId?: string;
    status?: string;
    buyerId?: string;
    settlementType?: string;
    harvestArrangementType?: string;
    paymentArrangement?: string;
  }) => erpGet<any[]>(`/harvests/settlements${buildQs(params)}`),
  getHarvestSettlement: (id: string) => erpGet<any>(`/harvests/settlements/${id}`),
  getHarvestSettlementStatement: (id: string) => erpGet<any>(`/harvests/settlements/${id}/statement`),
  createHarvestSettlement: (body: any, idempotencyKey?: string) =>
    erpMutate<any>('/harvests/settlements', 'POST', body, idempotencyKey),
  updateHarvestSettlementDraft: (id: string, body: any) =>
    erpMutate<any>(`/harvests/settlements/${id}`, 'PUT', body),
  approveHarvestSettlement: (id: string, body: any) => erpMutate<any>(`/harvests/settlements/${id}/approve`, 'PUT', body),

  // ── Harvest Operational Lifecycle (Stage C, D & E) ────────────────────────
  listOperationalHarvests: (params?: {
    statusGroup?: string;
    operationalStatus?: string;
    farmerType?: string;
    farmerId?: string;
    externalFarmerId?: string;
    cultureId?: string;
    settlementType?: string;
    assignedStaffId?: string;
    harvestReference?: string;
    from?: string;
    to?: string;
    q?: string;
  }) => erpGet<any>(`/harvests/operations${buildQs(params)}`),
  listOutsideHarvestCustomers: (params?: { q?: string; linked?: string; limit?: number }) =>
    erpGet<{ items: any[]; total: number }>(`/harvests/outside-customers${buildQs(params)}`),
  getOutsideHarvestCustomerHistory: (id: string) =>
    erpGet<any>(`/harvests/outside-customers/${id}/history`),
  linkOutsideCustomerToFarmer: (id: string, body: { shopFarmerId?: string; createShopFarmer?: any }) =>
    erpMutate<any>(`/harvests/outside-customers/${id}/link-farmer`, 'POST', body),
  getOperationalHarvest: (id: string) => erpGet<any>(`/harvests/operations/${id}`),
  listHarvestAssignableStaff: () => erpGet<{ staff: any[] }>('/harvests/operations/assignable-staff'),
  createOperationalHarvest: (body: any, idempotencyKey?: string) =>
    erpMutate<any>('/harvests/operations', 'POST', body, idempotencyKey),
  startOperationalHarvest: (id: string, body?: any) =>
    erpMutate<any>(`/harvests/operations/${id}/start`, 'POST', body || {}),
  saveOperationalHarvestProgress: (id: string, body: any) =>
    erpMutate<any>(`/harvests/operations/${id}/progress`, 'PUT', body),
  assignOperationalHarvestStaff: (id: string, body: { assignedStaffId: string; reason?: string }) =>
    erpMutate<any>(`/harvests/operations/${id}/assign`, 'POST', body),
  submitOperationalHarvest: (id: string, body?: any) =>
    erpMutate<any>(`/harvests/operations/${id}/submit`, 'POST', body || {}),
  requestOperationalHarvestCorrection: (id: string, reason: string) =>
    erpMutate<any>(`/harvests/operations/${id}/request-correction`, 'POST', { reason }),
  approveOperationalHarvest: (
    id: string,
    body?: {
      approvalNotes?: string;
      proposedCreditRecovery?: number;
      paymentArrangement?: string;
      buyerAllocations?: Array<{
        allocationId: string;
        commissionApplicable?: boolean;
        commissionWaived?: boolean;
        appliedCommissionPercent?: number;
        commissionOverrideReason?: string;
        proposedCreditRecovery?: number;
        paymentArrangement?: string;
      }>;
    }
  ) => erpMutate<any>(`/harvests/operations/${id}/approve`, 'POST', body || {}),
  postApprovalHarvestCorrection: (id: string, body: any) =>
    erpMutate<any>(`/harvests/operations/${id}/post-approval-correction`, 'POST', body),
  cancelOperationalHarvest: (id: string, reason: string) =>
    erpMutate<any>(`/harvests/operations/${id}/cancel`, 'POST', { reason }),

  // ── Day Close ─────────────────────────────────────────────────────────────
  getDayClosePreview: (date: string) => erpGet<any>(`/shop/dayclose/preview${buildQs({ date })}`, 1500),
  listDayCloses: (params?: { isApproved?: boolean; from?: string; to?: string }) =>
    erpGet<any[]>(`/shop/dayclose${buildQs(params)}`),
  submitDayClose: (body: any, idempotencyKey?: string) => erpMutate<any>('/shop/dayclose', 'POST', body, idempotencyKey),
  approveDayClose: (id: string, body?: { applyStockAdjustment?: boolean; ownerNotes?: string }) =>
    erpMutate<any>(`/shop/dayclose/${id}/approve`, 'PUT', body || {}),
  rejectDayClose: (id: string, ownerNotes?: string) => erpMutate<any>(`/shop/dayclose/${id}/reject`, 'PUT', { ownerNotes }),
  reopenDayClose: (id: string, reason: string) => erpMutate<any>(`/shop/dayclose/${id}/reopen`, 'POST', { reason }),
  reviewHarvestDraft: (id: string, body: { status?: string; reviewNotes?: string; cultureId?: string }) =>
    erpMutate<any>(`/harvests/${id}/review`, 'PUT', body),

  // ── Reports ───────────────────────────────────────────────────────────────
  getReportSalesPeriods: (params?: { period?: string; from?: string; to?: string; page?: number; limit?: number; paginate?: boolean }) =>
    erpGet<any>(`/shop/reports/sales-periods${buildQs(params)}`),
  getReportProductSales: (params?: { groupBy?: string; from?: string; to?: string; company?: string; page?: number; limit?: number; paginate?: boolean }) =>
    erpGet<any>(`/shop/reports/product-sales${buildQs(params)}`),
  getReportPaymentMix: (params?: { from?: string; to?: string }) => erpGet<any>(`/shop/reports/payment-mix${buildQs(params)}`),
  getReportFarmerCredit: (params?: { creditStatus?: string; onlyOutstanding?: string; page?: number; limit?: number; paginate?: boolean }) =>
    erpGet<any>(`/shop/reports/farmer-credit${buildQs(params)}`),
  getReportCultureOutstanding: (params?: { farmerId?: string; status?: string; page?: number; limit?: number; paginate?: boolean }) =>
    erpGet<any>(`/shop/reports/culture-outstanding${buildQs(params)}`),
  getReportCreditRecoveries: (params?: { from?: string; to?: string; farmerId?: string; page?: number; limit?: number; paginate?: boolean }) =>
    erpGet<any>(`/shop/reports/credit-recoveries${buildQs(params)}`),
  getReportPurchases: (params?: { from?: string; to?: string }) => erpGet<any>(`/shop/reports/purchases${buildQs(params)}`),
  getReportStock: () => erpGet<any>('/shop/reports/stock'),
  getReportReturns: (params?: { from?: string; to?: string; farmerId?: string; page?: number; limit?: number; paginate?: boolean }) =>
    erpGet<any>(`/shop/reports/returns${buildQs(params)}`),
  getReportHarvestSettlements: (params?: { from?: string; to?: string; farmerId?: string; status?: string; page?: number; limit?: number; paginate?: boolean }) =>
    erpGet<any>(`/shop/reports/harvest-settlements${buildQs(params)}`),
  getReportStaffPerformance: (params?: { from?: string; to?: string; page?: number; limit?: number; paginate?: boolean }) =>
    erpGet<any>(`/shop/reports/staff-performance${buildQs(params)}`),
  getReportProfit: (params?: { from?: string; to?: string }) => erpGet<any>(`/shop/reports/profit${buildQs(params)}`),
  getReportProfitByProduct: (params?: { from?: string; to?: string; page?: number; limit?: number; paginate?: boolean }) =>
    erpGet<any>(`/shop/reports/profit-by-product${buildQs(params)}`),
  getReportExpenses: (params?: { from?: string; to?: string }) => erpGet<any>(`/shop/reports/expenses${buildQs(params)}`),

  // ── Staff, Roles, Audit & Safe Non-Sending Messaging Prep ────────────────
  listShopRoles: () => erpGet<any[]>('/shop/roles', REFERENCE_GET_CACHE_TTL_MS),
  updateShopRole: (id: string, body: { name?: string; description?: string; permissions?: string[]; isActive?: boolean }) =>
    erpMutate<any>(`/shop/roles/${id}`, 'PUT', body),
  createShopRole: (body: { name: string; roleKey: string; description?: string; permissions: string[] }) =>
    erpMutate<any>('/shop/roles', 'POST', body),
  getShopRoleDetail: (idOrKey: string) =>
    erpGet<any>(`/shop/roles/${encodeURIComponent(idOrKey)}`),
  listAssignableRoleUsers: () =>
    erpGet<{ users: any[] }>('/shop/roles/assignable-users'),
  assignUserRole: (userId: string, role: string, userType?: 'staff' | 'admin') =>
    erpMutate<any>(`/shop/roles/users/${userId}/roles`, 'PUT', { role, ...(userType ? { userType } : {}) }),
  updateUserPermissions: (userId: string, permissions: string[], userType?: 'staff' | 'admin') =>
    erpMutate<any>(`/shop/roles/users/${userId}/permissions`, 'PUT', { permissions, ...(userType ? { userType } : {}) }),
  listAuditLogs: (params?: { action?: string; collection?: string; from?: string; to?: string; limit?: number }) =>
    erpGet<any[]>(`/shop/audit-logs${buildQs(params)}`),
  prepareInvoiceMessage: (invoiceId: string) => erpMutate<any>(`/shop/whatsapp/prepare/invoice/${invoiceId}`, 'POST', {}),
  prepareThankYouMessage: (body: { farmerId?: string; invoiceId?: string; phoneNumber?: string; farmerName?: string; amountPaid?: number }) =>
    erpMutate<any>('/shop/whatsapp/prepare/thank-you', 'POST', body),
  prepareCreditReminderMessage: (farmerId: string) =>
    erpMutate<any>('/shop/whatsapp/prepare/credit-reminder', 'POST', { farmerId }),

  // ── Phase 3B: Calendars, Purchase Logistics, Farmer Statement, General Expenses, Attendance, Payroll, Operating Profit ──
  getSalesCalendar: (params?: { month?: string; from?: string; to?: string }) =>
    erpGet<any>(`/shop/sales/calendar${buildQs({ format: 'calendar', ...params })}`),
  getSalesDaily: (dateKey: string) =>
    erpGet<any>(`/shop/sales/daily/${encodeURIComponent(dateKey)}`),

  getPurchaseCalendar: (month: string) =>
    erpGet<any>(`/purchase-orders/calendar${buildQs({ month })}`),
  getPurchaseDaily: (dateKey: string) =>
    erpGet<any>(`/purchase-orders/daily/${encodeURIComponent(dateKey)}`),
  getPurchaseLogistics: (poId: string) =>
    erpGet<any>(`/purchase-orders/${poId}/logistics`),
  savePurchaseLogistics: (poId: string, body: Record<string, any>, isUpdate = false) =>
    erpMutate<any>(`/purchase-orders/${poId}/logistics`, isUpdate ? 'PUT' : 'POST', body),

  reviewStaffPoCost: (poId: string, shipmentId: string, body: { revision: string; action: "record" | "reject"; reason?: string }) =>
    erpMutate<any>(`/purchase-orders/${poId}/logistics/${shipmentId}/staff-cost-review`, "POST", body),

  getFarmerPurchaseHistory: (
    farmerId: string,
    params?: { from?: string; to?: string; cultureId?: string; category?: string; paymentMode?: string; sortOrder?: 'asc' | 'desc'; q?: string; limit?: number }
  ) => erpGet<any>(`/shop/farmers/${farmerId}/purchases${buildQs(params)}`),
  getFarmerPurchaseStatement: (
    farmerId: string,
    params?: { from?: string; to?: string; cultureId?: string; category?: string; paymentMode?: string; sortOrder?: 'asc' | 'desc'; q?: string }
  ) => erpGet<any>(`/shop/farmers/${farmerId}/purchases/statement${buildQs(params)}`),
  getFarmerPurchaseHistoryPdfBlob: async (
    farmerId: string,
    params?: { from?: string; to?: string; cultureId?: string; category?: string; paymentMode?: string; sortOrder?: 'asc' | 'desc'; q?: string }
  ): Promise<Blob> => {
    const token = getAdminToken();
    const res = await fetch(buildApiUrl(`/shop/farmers/${farmerId}/purchases/pdf${buildQs(params)}`, BASE_URL), {
      method: 'GET',
      headers: token ? { Authorization: `Bearer ${token}`, ...sessionActivityHeaders() } : {},
    });
    handleAuthResponse(token, res, '/erp/request');
    if (!res.ok) {
      const err = await res.json().catch(() => ({ error: `HTTP ${res.status}` }));
      throw new ApiError(res.status, (err as any).error || (err as any).message || `Purchase History PDF failed: ${res.status}`);
    }
    return res.blob();
  },
  getCulturePurchases: (
    cultureId: string,
    params?: { from?: string; to?: string; category?: string; paymentMode?: string; sortOrder?: 'asc' | 'desc'; q?: string }
  ) => erpGet<any>(`/shop/cultures/${cultureId}/purchases${buildQs(params)}`),
  getCulturePurchasePdfBlob: async (
    cultureId: string,
    params?: { from?: string; to?: string; category?: string; paymentMode?: string; sortOrder?: 'asc' | 'desc'; q?: string }
  ): Promise<Blob> => {
    const token = getAdminToken();
    const res = await fetch(buildApiUrl(`/shop/cultures/${cultureId}/purchases/pdf${buildQs(params)}`, BASE_URL), {
      method: 'GET',
      headers: token ? { Authorization: `Bearer ${token}`, ...sessionActivityHeaders() } : {},
    });
    handleAuthResponse(token, res, '/erp/request');
    if (!res.ok) {
      const err = await res.json().catch(() => ({ error: `HTTP ${res.status}` }));
      throw new ApiError(res.status, (err as any).error || (err as any).message || `Culture Purchase PDF failed: ${res.status}`);
    }
    return res.blob();
  },

  getCultureFinalStatement: (
    cultureId: string,
    params?: { variant?: 'farmer' | 'internal'; includeCash?: boolean; snapshotNumber?: string }
  ) =>
    erpGet<any>(
      `/shop/cultures/${cultureId}/final-statement${buildQs({
        ...(params?.variant ? { variant: params.variant } : {}),
        ...(params?.includeCash !== undefined ? { includeCash: String(params.includeCash) } : {}),
        ...(params?.snapshotNumber ? { snapshotNumber: params.snapshotNumber } : {}),
      })}`
    ),
  getCultureFinalStatementPdfBlob: async (
    cultureId: string,
    params?: { variant?: 'farmer' | 'internal'; includeCash?: boolean; persist?: boolean; download?: boolean; snapshotNumber?: string }
  ): Promise<Blob> => {
    const token = getAdminToken();
    const qs = buildQs({
      ...(params?.variant ? { variant: params.variant } : {}),
      ...(params?.includeCash !== undefined ? { includeCash: String(params.includeCash) } : {}),
      ...(params?.persist ? { persist: 'true' } : {}),
      ...(params?.download ? { download: 'true' } : {}),
      ...(params?.snapshotNumber ? { snapshotNumber: params.snapshotNumber } : {}),
    });
    const res = await fetch(buildApiUrl(`/shop/cultures/${cultureId}/final-statement/pdf${qs}`, BASE_URL), {
      method: 'GET',
      headers: token ? { Authorization: `Bearer ${token}`, ...sessionActivityHeaders() } : {},
    });
    handleAuthResponse(token, res, '/erp/request');
    if (!res.ok) {
      const err = await res.json().catch(() => ({ error: `HTTP ${res.status}` }));
      throw new ApiError(res.status, (err as any).error || (err as any).message || `Final Statement PDF failed: ${res.status}`);
    }
    return res.blob();
  },

  listExpenseCategories: () =>
    erpGet<{ categories: any[] }>('/shop/expenses/categories'),
  createExpenseCategory: (body: { key?: string; label: string; description?: string }) =>
    erpMutate<{ category: any }>('/shop/expenses/categories', 'POST', body),
  listGeneralExpenses: (params?: { from?: string; to?: string; month?: string; categoryKey?: string; approvalStatus?: string; paymentMethod?: string; search?: string; page?: number; limit?: number }) =>
    erpGet<any>(`/shop/expenses${buildQs(params)}`),
  getGeneralExpenseSummary: (params?: { from?: string; to?: string; month?: string; categoryKey?: string }) =>
    erpGet<any>(`/shop/expenses/reports/summary${buildQs(params)}`),
  getGeneralExpenseStatement: (params?: { from?: string; to?: string; categoryKey?: string }) =>
    erpGet<any>(`/shop/expenses/reports/statement${buildQs(params)}`),
  createGeneralExpense: (body: Record<string, any>, idempotencyKey?: string) =>
    erpMutate<any>('/shop/expenses', 'POST', idempotencyKey ? { ...body, idempotencyKey } : body),
  approveGeneralExpense: (id: string, notes?: string) =>
    erpMutate<any>(`/shop/expenses/${id}/approve`, 'PUT', { notes }),
  rejectGeneralExpense: (id: string, reason: string) =>
    erpMutate<any>(`/shop/expenses/${id}/reject`, 'PUT', { reason }),
  reverseGeneralExpense: (id: string, body: { reason: string; replacement?: Record<string, any> }) =>
    erpMutate<any>(`/shop/expenses/${id}/reverse`, 'POST', body),

  getAttendanceSummary: (params?: { month?: string; staffId?: string }) =>
    erpGet<any>(`/shop/attendance/summary${buildQs(params)}`),
  listAttendanceRecords: (params?: { month?: string; dateKey?: string; from?: string; to?: string; staffId?: string; status?: string; page?: number; limit?: number }) =>
    erpGet<any>(`/shop/attendance${buildQs(params)}`),
  markAttendance: (body: Record<string, any>) =>
    erpMutate<any>('/shop/attendance', 'POST', body),
  correctAttendance: (id: string, body: Record<string, any>) =>
    erpMutate<any>(`/shop/attendance/${id}/correct`, 'PUT', body),
  listLeaveRequests: (params?: { staffId?: string; status?: string; month?: string }) =>
    erpGet<{ leaves: any[] }>(`/shop/attendance/leaves${buildQs(params)}`),
  createLeaveRequest: (body: Record<string, any>) =>
    erpMutate<any>('/shop/attendance/leaves', 'POST', body),
  reviewLeaveRequest: (id: string, body: { approve: boolean; reviewNotes?: string }) =>
    erpMutate<any>(`/shop/attendance/leaves/${id}/review`, 'PUT', body),

  listSalaryProfiles: () =>
    erpGet<{ policies: string[]; profiles: any[]; staffUsers: any[] }>('/shop/payroll/profiles'),
  saveSalaryProfile: (body: Record<string, any>) =>
    erpMutate<any>('/shop/payroll/profiles', 'POST', body),
  listSalaryAdvances: (params?: { staffId?: string; status?: string; month?: string }) =>
    erpGet<{ advances: any[] }>(`/shop/payroll/advances${buildQs(params)}`),
  recordSalaryAdvance: (body: Record<string, any>, idempotencyKey?: string) =>
    erpMutate<any>('/shop/payroll/advances', 'POST', idempotencyKey ? { ...body, idempotencyKey } : body),
  listPayrollRecords: (params?: { month?: string; staffId?: string; status?: string }) =>
    erpGet<any>(`/shop/payroll${buildQs(params)}`),
  generatePayroll: (body: Record<string, any>, idempotencyKey?: string) =>
    erpMutate<any>('/shop/payroll/generate', 'POST', idempotencyKey ? { ...body, idempotencyKey } : body),
  approvePayroll: (id: string) =>
    erpMutate<any>(`/shop/payroll/${id}/approve`, 'PUT', {}),
  recordPayrollPayment: (id: string, body: Record<string, any>, idempotencyKey?: string) =>
    erpMutate<any>(`/shop/payroll/${id}/payments`, 'POST', idempotencyKey ? { ...body, idempotencyKey } : body),
  getPayrollSlip: (id: string) =>
    erpGet<any>(`/shop/payroll/${id}/slip`),

  getReportOperatingProfit: (params?: { month?: string; from?: string; to?: string }) =>
    erpGet<any>(`/shop/reports/operating-profit${buildQs(params)}`),

  // ── Phase 4B: Cascading Stock Inward, Multi-Product Invoices, PO Reconciliation & Wholesale Analysis ──
  getStockInwardBootstrap: () =>
    erpGet<{ suppliers: any[]; companies: any[]; products: any[] }>('/shop/stock-inward/bootstrap'),
  listPendingPurchaseOrders: (supplierId?: string) =>
    erpGet<any[]>(`/shop/stock-inward/pending-pos${buildQs(supplierId ? { supplierId } : undefined)}`),
  listSupplierInvoices: (params?: {
    purchaseOrderId?: string;
    supplierId?: string;
    reviewStatus?: string;
    reconciliationStatus?: string;
    from?: string;
    to?: string;
  }) => erpGet<any[]>(`/shop/stock-inward/invoices${buildQs(params)}`),
  getSupplierInvoice: (id: string) =>
    erpGet<any>(`/shop/stock-inward/invoices/${id}`),
  resolveSupplierInvoice: (id: string, body: { resolutions: any[]; adminResolutionNotes?: string }) =>
    erpMutate<any>(`/shop/stock-inward/invoices/${id}/resolve`, 'POST', body),
  postSupplierInvoiceGrn: (id: string, notes?: string) =>
    erpMutate<any>(`/shop/stock-inward/invoices/${id}/post-grn`, 'POST', { notes }),
  rejectSupplierInvoice: (id: string, reason: string) =>
    erpMutate<any>(`/shop/stock-inward/invoices/${id}/reject`, 'POST', { reason }),
  getReportWholesaleAnalysis: (params?: {
    from?: string;
    to?: string;
    supplierId?: string;
    companyId?: string;
    category?: string;
    reconciliationStatus?: string;
    q?: string;
    page?: number;
    limit?: number;
    paginate?: boolean;
  }) => erpGet<any>(`/shop/reports/wholesale-analysis${buildQs(params)}`),

  // ── Billing Preview, Discount Governance, Approvals & GST Reports ─────────
  previewSale: (body: {
    billingMode?: 'cash' | 'credit';
    customerType?: 'shop_farmer' | 'walk_in';
    farmerId?: string;
    items: Array<{
      productId: string;
      batchId?: string;
      quantity: number;
      unit?: string;
      discountMode?: 'none' | 'percent' | 'amount';
      discountPercent?: number;
      discountAmount?: number;
    }>;
    overallDiscount?: { mode?: 'none' | 'percent' | 'amount'; value?: number; percent?: number; amount?: number };
    discountReason?: string;
    discountApprovalId?: string;
  }) => erpMutate<any>('/shop/sales/preview', 'POST', body),
  getMyDiscountLimits: () => erpGet<any>('/shop/discounts/my-limits'),
  getDiscountSettings: () => erpGet<any>('/shop/discounts/settings'),
  updateDiscountSettings: (body: Record<string, any>) => erpMutate<any>('/shop/discounts/settings', 'PUT', body),
  getDiscountSettingsAudit: () => erpGet<any[]>('/shop/discounts/settings/audit'),
  listDiscountApprovals: (params?: { status?: string; limit?: number }) =>
    erpGet<any[]>(`/shop/discounts/approvals${buildQs(params)}`, 1500),
  getDiscountApproval: (id: string) => erpGet<any>(`/shop/discounts/approvals/${id}`),
  approveDiscountRequest: (id: string, reviewNotes?: string) =>
    erpMutate<any>(`/shop/discounts/approvals/${id}/approve`, 'POST', { reviewNotes }),
  rejectDiscountRequest: (id: string, reason: string) =>
    erpMutate<any>(`/shop/discounts/approvals/${id}/reject`, 'POST', { reason }),
  getReportDiscountHistory: (params?: {
    from?: string;
    to?: string;
    billingMode?: string;
    status?: string;
    q?: string;
    page?: number;
    limit?: number;
    paginate?: boolean;
  }) => erpGet<any>(`/shop/reports/discount-history${buildQs(params)}`),
  getReportGstSummary: (params?: { from?: string; to?: string }) =>
    erpGet<any>(`/shop/reports/gst-summary${buildQs(params)}`),

  // ── Buyer Master (Phase 1) ────────────────────────────────────────────────
  listBuyers: (params?: { q?: string; isActive?: string; location?: string; page?: number; limit?: number }) =>
    erpGet<any>(`/shop/buyers${buildQs(params)}`),
  checkBuyerDuplicates: (params: {
    excludeId?: string;
    buyerName?: string;
    companyName?: string;
    location?: string;
    mobileNumber?: string;
    alternateMobileNumber?: string;
    gstin?: string;
  }) => erpGet<any>(`/shop/buyers/check-duplicates${buildQs(params)}`, 0),
  getBuyer: (id: string) => erpGet<any>(`/shop/buyers/${id}`),
  getBuyerHarvests: (id: string, limit = 200) =>
    erpGet<any>(`/shop/buyers/${id}/harvests${buildQs({ limit })}`),
  getBuyerPaymentSummary: (id: string) =>
    erpGet<any>(`/shop/buyers/${id}/payments`),
  getBuyerPaymentsDashboard: () =>
    erpGet<any>('/shop/buyer-payments/dashboard'),
  listBuyerPaymentReceivables: (params?: {
    q?: string;
    buyerId?: string;
    farmerId?: string;
    cultureId?: string;
    harvestReference?: string;
    paymentStatus?: string;
    overdueOnly?: boolean;
    arrangement?: string;
  }) => erpGet<any>(`/shop/buyer-payments/receivables${buildQs(params)}`),
  listBuyerPayments: (params?: {
    q?: string;
    buyerId?: string;
    farmerId?: string;
    cultureId?: string;
    harvestReference?: string;
    from?: string;
    to?: string;
    method?: string;
    receivingParty?: string;
    verificationStatus?: string;
    hasUnallocated?: boolean;
    page?: number;
    limit?: number;
  }) => erpGet<any>(`/shop/buyer-payments${buildQs(params)}`),
  getBuyerPaymentDetail: (id: string) =>
    erpGet<any>(`/shop/buyer-payments/${id}`),
  recordBuyerPayment: (body: Record<string, any>, idempotencyKey?: string) =>
    erpMutate<any>('/shop/buyer-payments', 'POST', body, idempotencyKey),
  updateBuyerPaymentChequeStatus: (
    id: string,
    body: { chequeClearanceStatus: 'PENDING_CLEARANCE' | 'CLEARED' | 'BOUNCED'; chequeClearedAt?: string; chequeBounceReason?: string }
  ) => erpMutate<any>(`/shop/buyer-payments/${id}/cheque-status`, 'PUT', body),
  verifyBuyerPayment: (
    id: string,
    body: { proofEvidence?: Record<string, any>; allocations?: any[]; verificationNotes?: string }
  ) => erpMutate<any>(`/shop/buyer-payments/${id}/verify`, 'POST', body),
  allocateBuyerPayment: (id: string, body: { allocations: any[]; notes?: string }) =>
    erpMutate<any>(`/shop/buyer-payments/${id}/allocate`, 'POST', body),
  rejectBuyerPayment: (id: string, body: { reason: string }) =>
    erpMutate<any>(`/shop/buyer-payments/${id}/reject`, 'POST', body),
  reverseBuyerPayment: (id: string, body: { reason: string }) =>
    erpMutate<any>(`/shop/buyer-payments/${id}/reverse`, 'POST', body),
  getBuyerAuditHistory: (id: string, limit = 100) =>
    erpGet<any>(`/shop/buyers/${id}/audit-history${buildQs({ limit })}`),
  createBuyer: (body: Record<string, any>, idempotencyKey?: string) =>
    erpMutate<any>('/shop/buyers', 'POST', body, idempotencyKey),
  updateBuyer: (id: string, body: Record<string, any>) =>
    erpMutate<any>(`/shop/buyers/${id}`, 'PUT', body),
  updateBuyerFinance: (id: string, body: Record<string, any>) =>
    erpMutate<any>(`/shop/buyers/${id}/finance`, 'PATCH', body),
  updateBuyerStatus: (id: string, body: { isActive: boolean; reason?: string }) =>
    erpMutate<any>(`/shop/buyers/${id}/status`, 'PATCH', body),
  addBuyerAgreement: (id: string, body: Record<string, any>) =>
    erpMutate<any>(`/shop/buyers/${id}/agreements`, 'POST', body),
  getShopTaxProfile: () => erpGet<any>('/shop/company/shop-profile'),
  updateShopTaxProfile: (body: {
    name?: string;
    legalName?: string;
    gstin?: string;
    stateCode?: string;
    phoneNumber?: string;
    email?: string;
    address?: any;
  }) => erpMutate<any>('/shop/company/shop-profile', 'PUT', body),

  // ── Phase 5: Cash & Bank Accounts, Money Register, DayClose & Reports ────
  listFinanceAccounts: (params?: { includeInactive?: boolean }) =>
    erpGet<any>(`/shop/finance/accounts${buildQs(params)}`),
  getFinanceAccount: (id: string, params?: { from?: string; to?: string; page?: number; limit?: number }) =>
    erpGet<any>(`/shop/finance/accounts/${id}${buildQs(params)}`),
  createFinanceAccount: (body: Record<string, any>) =>
    erpMutate<any>('/shop/finance/accounts', 'POST', body),
  updateFinanceAccount: (id: string, body: Record<string, any>) =>
    erpMutate<any>(`/shop/finance/accounts/${id}`, 'PUT', body),
  approveAccountOpeningBalance: (
    id: string,
    body: {
      openingBalance?: number;
      openingBalancePaise?: number;
      openingBalanceDate?: string;
      openingBalanceMode?: 'CUTOFF_DATE' | 'FULL_HISTORICAL_BACKFILL';
      openingCutoffDate?: string;
      reason: string;
    }
  ) => erpMutate<any>(`/shop/finance/accounts/${id}/approve-opening`, 'POST', body),
  listFinanceReconciliationQueue: (params?: { status?: string; category?: string; page?: number; limit?: number }) =>
    erpGet<any>(`/shop/finance/reconciliation-queue${buildQs(params)}`),
  resolveFinanceReconciliationItem: (
    id: string,
    body: { action: 'POST_TO_ACCOUNT' | 'MARK_PRE_CUTOFF' | 'DISMISS_AUDITED'; financialAccountId?: string; reason: string }
  ) => erpMutate<any>(`/shop/finance/reconciliation-queue/${id}/resolve`, 'POST', body),
  adjustFinanceAccountBalance: (id: string, body: Record<string, any>, idempotencyKey?: string) =>
    erpMutate<any>(`/shop/finance/accounts/${id}/adjust`, 'POST', body, idempotencyKey),
  reconcileFinanceAccountStatement: (id: string, body: Record<string, any>) =>
    erpMutate<any>(`/shop/finance/accounts/${id}/reconcile-statement`, 'POST', body),
  listFinanceTransactions: (params?: {
    accountId?: string;
    accountType?: string;
    sourceModule?: string;
    direction?: string;
    paymentMethod?: string;
    verificationStatus?: string;
    from?: string;
    to?: string;
    search?: string;
    page?: number;
    limit?: number;
  }) => erpGet<any>(`/shop/finance/transactions${buildQs(params)}`),
  getFinanceTransaction: (id: string) => erpGet<any>(`/shop/finance/transactions/${id}`),
  createFinanceTransfer: (body: Record<string, any>, idempotencyKey?: string) =>
    erpMutate<any>('/shop/finance/transfers', 'POST', body, idempotencyKey),
  createFinanceEntry: (body: Record<string, any>, idempotencyKey?: string) =>
    erpMutate<any>('/shop/finance/entries', 'POST', body, idempotencyKey),
  payGeneralExpense: (id: string, body: Record<string, any>, idempotencyKey?: string) =>
    erpMutate<any>(`/shop/expenses/${id}/pay`, 'POST', body, idempotencyKey),
  adjustDayClose: (
    id: string,
    body: { newActualCashBalance?: number; newActualCashBalancePaise?: number; reason: string; postCashAccountAdjustment?: boolean }
  ) => erpMutate<any>(`/shop/dayclose/${id}/adjustment`, 'POST', body),
  getReportCashBook: (params?: { from?: string; to?: string }) =>
    erpGet<any>(`/shop/reports/cash-book${buildQs(params)}`),
  getReportBankBook: (params?: { from?: string; to?: string; accountId?: string }) =>
    erpGet<any>(`/shop/reports/bank-book${buildQs(params)}`),
  getReportAccountStatement: (params?: { accountId?: string; from?: string; to?: string }) =>
    erpGet<any>(`/shop/reports/account-statement${buildQs(params)}`),
  getReportReceiptsAndPayments: (params?: { from?: string; to?: string }) =>
    erpGet<any>(`/shop/reports/receipts-payments${buildQs(params)}`),
  getReportSupplierOutstanding: () => erpGet<any>('/shop/reports/supplier-outstanding'),
  getReportFarmerOutstanding: () => erpGet<any>('/shop/reports/farmer-outstanding'),
  getReportOperatingExpenses: (params?: { from?: string; to?: string; month?: string; categoryKey?: string }) =>
    erpGet<any>(`/shop/reports/operating-expenses${buildQs(params)}`),
  getReportDayClosings: (params?: { from?: string; to?: string }) =>
    erpGet<any>(`/shop/reports/day-closings${buildQs(params)}`),
};
