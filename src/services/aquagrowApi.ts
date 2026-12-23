/**
 * AquaGrow Live API Service
 * ─────────────────────────
 * Single source of truth for ALL admin-panel API calls.
 * Both the mobile app and this admin panel share the SAME backend.
 * 
 * Auth: POST /api/auth/login → returns accessToken (JWT)
 * All admin routes require: Authorization: Bearer <token> with role=admin
 */

import { buildApiUrl, buildHealthUrl, resolveApiBaseUrl } from './apiConfig';
import { clearSessionExpiry, sessionActivityHeaders, updateSessionExpiry } from './erpSession';
import type { ErpOtpChallenge } from '../components/FirebaseOtpPanel';

export { buildApiUrl, buildHealthUrl, resolveApiBaseUrl };

// Requires explicit VITE_API_BASE_URL in .env / build environment (no silent production fallback).
export const BASE_URL: string = resolveApiBaseUrl({
  VITE_API_BASE_URL: (import.meta as any).env?.VITE_API_BASE_URL,
  VITE_APP_ENV: (import.meta as any).env?.VITE_APP_ENV,
  MODE: (import.meta as any).env?.MODE,
  hostname: typeof window !== 'undefined' ? window.location.hostname : undefined,
});

export const getHealthUrl = (): string => buildHealthUrl(BASE_URL);

// ═══════════════════════════════════════════════════════════════
//  TOKEN MANAGEMENT
// ═══════════════════════════════════════════════════════════════
const TOKEN_KEY = 'aquagrow_admin_token';
const USERDATA_KEY = 'aquagrow_admin_user';

export const getAdminToken = (): string | null => sessionStorage.getItem(TOKEN_KEY);
export const setAdminToken = (t: string) => sessionStorage.setItem(TOKEN_KEY, t);
export const clearAdminToken = () => { sessionStorage.removeItem(TOKEN_KEY); sessionStorage.removeItem(USERDATA_KEY); clearSessionExpiry(); };
export const handleAuthResponse = (token: string | null, res: Response, path: string) => {
  if (!token || token !== getAdminToken()) return;
  updateSessionExpiry(res.headers.get('X-ERP-Session-Expires-At'));
  if (res.status === 401 && !['/auth/login', '/auth/erp/verify-otp'].includes(path)) { clearAdminToken(); window.dispatchEvent(new Event('aquagrow:admin-session-ended')); }
};

export const getCachedUser = (): any | null => {
  try { return JSON.parse(sessionStorage.getItem(USERDATA_KEY) || 'null'); } catch { return null; }
};
export const setCachedUser = (u: any) => sessionStorage.setItem(USERDATA_KEY, JSON.stringify(u));

// ═══════════════════════════════════════════════════════════════
//  CORE FETCH WRAPPER
// ═══════════════════════════════════════════════════════════════
export class ApiError extends Error {
  constructor(public status: number, message: string) { super(message); }
}

export async function apiFetch<T>(path: string, options: RequestInit = {}): Promise<T> {
  const token = getAdminToken();
  const res = await fetch(buildApiUrl(path, BASE_URL), {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}`, ...sessionActivityHeaders() } : {}),
      ...(options.headers || {}),
    },
  });
  handleAuthResponse(token, res, path);
  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: `HTTP ${res.status}` }));
    throw new ApiError(res.status, (err as any).error || (err as any).message || `Request failed: ${res.status}`);
  }
  return res.json() as Promise<T>;
}

export async function apiFetchBlob(path: string, options: RequestInit = {}): Promise<Blob> {
  const token = getAdminToken();
  const res = await fetch(buildApiUrl(path, BASE_URL), {
    ...options,
    headers: {
      ...(token ? { Authorization: `Bearer ${token}`, ...sessionActivityHeaders() } : {}),
      ...(options.headers || {}),
    },
  });
  handleAuthResponse(token, res, path);
  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: `HTTP ${res.status}` }));
    throw new ApiError(res.status, (err as any).error || (err as any).message || `Export failed: ${res.status}`);
  }
  return res.blob();
}

// ═══════════════════════════════════════════════════════════════
//  AUTH
// ═══════════════════════════════════════════════════════════════
export interface BackendUser {
  _id: string;
  name: string;
  phoneNumber: string;
  email?: string;
  // `role` now carries the full admin variant directly from the backend
  role: 'owner' | 'admin' | 'super_admin' | 'shop_admin' | 'finance_admin' | 'operations_admin' | 'sales_admin'
  | 'support_admin' | 'inventory_admin' | 'technical_admin' | 'hr_admin'
  | 'farmer' | 'provider';
  adminRole?: string | null;  // @deprecated — kept for backwards compat reads
  permissions?: string[];
  location?: string;
  subscriptionStatus?: string;
  createdAt?: string;
}

// Backend returns { access_token, user, subscription } — we normalise to { accessToken, user }
interface RawLoginResponse {
  access_token: string;
  user: BackendUser;
  session_expires_at?: string;
}
export interface LoginResponse {
  accessToken: string;
  user: BackendUser;
}
const ADMIN_ROLES = new Set([
  'admin', 'super_admin', 'owner', 'shop_admin', 'finance_admin', 'operations_admin',
  'sales_admin', 'support_admin', 'inventory_admin', 'technical_admin', 'hr_admin',
]);
function acceptAdminLogin(raw: RawLoginResponse): LoginResponse {
  if (!raw.access_token || !ADMIN_ROLES.has(raw.user?.role))
    throw new ApiError(403, 'Access denied: No valid admin session.');
  clearAdminToken();
  setAdminToken(raw.access_token);
  updateSessionExpiry(raw.session_expires_at);
  setCachedUser(raw.user);
  return { accessToken: raw.access_token, user: raw.user };
}
export async function adminLogin(phoneNumber: string, password: string): Promise<LoginResponse | ErpOtpChallenge> {
  const raw = await apiFetch<RawLoginResponse | ErpOtpChallenge>('/auth/login', {
    method: 'POST', body: JSON.stringify({ mobile: phoneNumber, password, role: 'admin' }),
  });
  if ('otp_required' in raw && raw.otp_required) return raw;
  return acceptAdminLogin(raw as RawLoginResponse);
}
export async function verifyAdminOtp(challengeId: string, firebaseToken: string): Promise<LoginResponse> {
  return acceptAdminLogin(await apiFetch<RawLoginResponse>('/auth/erp/verify-otp', {
    method: 'POST', body: JSON.stringify({ challenge_id: challengeId, firebase_token: firebaseToken }),
  }));
}
export async function revokeAdminSession() {
  if (getAdminToken()) await apiFetch('/auth/logout', { method: 'POST', body: '{}' });
}
export const continueAdminSession = () => apiFetch('/auth/erp/session', { headers: { 'X-ERP-Activity': '1' } });

/** Get current admin's own profile (from adminusers collection) */
export async function fetchAdminMe(): Promise<BackendUser> {
  return apiFetch<BackendUser>('/admin/me');
}

// ═══════════════════════════════════════════════════════════════
//  ADMIN STAFF MANAGEMENT (super_admin only for write ops)
// ═══════════════════════════════════════════════════════════════
export interface AdminStaffMember {
  _id: string;
  name: string;
  phoneNumber: string;
  email?: string;
  role: string;
  isActive: boolean;
  location?: string;
  lastLogin?: string;
  createdBy?: string;
  createdAt?: string;
}

export const fetchAdminStaff = () => apiFetch<AdminStaffMember[]>('/admin/staff');
export const createAdminStaff = (data: { name: string; phoneNumber: string; password: string; role: string; email?: string; location?: string }) =>
  apiFetch<AdminStaffMember>('/admin/staff', { method: 'POST', body: JSON.stringify(data) });
export const updateAdminStaff = (id: string, data: Partial<Pick<AdminStaffMember, 'role' | 'isActive' | 'name' | 'email' | 'location'>>) =>
  apiFetch<AdminStaffMember>(`/admin/staff/${id}`, { method: 'PATCH', body: JSON.stringify(data) });
export const deleteAdminStaff = (id: string) => apiFetch(`/admin/staff/${id}`, { method: 'DELETE' });
export const resetAdminPassword = (id: string, newPassword: string) =>
  apiFetch(`/admin/staff/${id}/password`, { method: 'PATCH', body: JSON.stringify({ newPassword }) });

// ═══════════════════════════════════════════════════════════════
//  HEALTH CHECK
// ═══════════════════════════════════════════════════════════════
export interface HealthStatus { status: string; farmerDb: number; providerDb: number; }
export const checkApiHealth = () => apiFetch<HealthStatus>('/health');


// ═══════════════════════════════════════════════════════════════
//  INTELLIGENCE DASHBOARD (aggregated)
// ═══════════════════════════════════════════════════════════════
export interface IntelligenceSummary {
  totalFarmers: number;
  activePonds: number;
  harvestedPonds: number;
  totalPonds: number;
  harvestReadyCount: number;
  criticalRiskCount: number;
  pendingHarvestRequests: number;
  pendingShopOrders: number;
  totalFeedKgLast7Days: number;
  totalRevenue: number;
  totalProfit: number;
  avgROI: number;
  totalHarvestBiomassKg: number;
}

export interface SystemAlert {
  type: string;
  severity: 'CRITICAL' | 'HIGH' | 'MEDIUM' | 'LOW';
  message: string;
  pondId?: string;
  farmerId?: string;
}

export interface IntelligenceData {
  summary: IntelligenceSummary;
  stageDistribution: Record<string, number>;
  subscriptionBreakdown: Record<string, number>;
  systemAlerts: SystemAlert[];
  harvestReady: any[];
  criticalRiskPonds: any[];
  pendingHarvestRequests: any[];
  topFeedConsumers: { farmerId: string; feedKg: number }[];
  recentROI: any[];
}

export const fetchIntelligence = () => apiFetch<IntelligenceData>('/admin/intelligence');

// ═══════════════════════════════════════════════════════════════
//  FARMERS
// ═══════════════════════════════════════════════════════════════
export interface LiveFarmer {
  _id: string;
  name: string;
  phoneNumber: string;
  email?: string;
  location?: string;
  subscriptionStatus: string;
  role: string;
  createdAt: string;
  subscription?: {
    planName: string;
    status: string;
    endDate?: string;
    features?: string[];
  } | null;
}

export const fetchFarmers = () => apiFetch<LiveFarmer[]>('/admin/farmers');
export const fetchAllUsers = () => apiFetch<BackendUser[]>('/admin/users');
export const updateUserRole = (id: string, adminRole: string) =>
  apiFetch(`/admin/users/${id}/role`, { method: 'PATCH', body: JSON.stringify({ adminRole }) });

// ═══════════════════════════════════════════════════════════════
//  PONDS
// ═══════════════════════════════════════════════════════════════
export interface LivePond {
  _id: string;
  name: string;
  userId: string;
  size?: number;
  species?: string;
  stockingDate?: string;
  seedCount?: number;
  status: 'active' | 'harvested' | 'archive' | 'planned' | 'harvest_pending';
  doc: number;
  stage: string;
  alerts: string[];
  feedLast7Days: number;
  feedLogCount: number;
  lastWaterLog?: {
    ph?: number;
    do?: number;
    temp?: number;
    ammonia?: number;
    mortality?: number;
    date?: string;
  } | null;
  farmer?: { name: string; phoneNumber: string; location?: string } | null;
  aerators?: { count: number; hp: number };
}

export const fetchPonds = () => apiFetch<LivePond[]>('/admin/ponds');

// ═══════════════════════════════════════════════════════════════
//  WATER ALERTS
// ═══════════════════════════════════════════════════════════════
export const fetchWaterAlerts = () => apiFetch<any[]>('/admin/water-alerts');

// ═══════════════════════════════════════════════════════════════
//  HARVEST REQUESTS
// ═══════════════════════════════════════════════════════════════
export interface LiveHarvestRequest {
  _id: string;
  userId: string;
  pondId: string;
  biomass: number;
  avgWeight: number;
  status: string;
  finalWeight?: number;
  finalTotal?: number;
  price?: number;
  createdAt: string;
  updatedAt?: string;
}

export const fetchHarvestRequests = () => apiFetch<LiveHarvestRequest[]>('/harvest-requests');
export const updateHarvestRequest = (id: string, data: Partial<LiveHarvestRequest>) =>
  apiFetch(`/harvest-requests/${id}`, { method: 'PUT', body: JSON.stringify(data) });
export const approveHarvestRequest = (id: string, price: number, finalWeight: number) =>
  apiFetch(`/harvest-requests/${id}`, { method: 'PUT', body: JSON.stringify({ status: 'accepted', price, finalWeight }) });
export const completeHarvestRequest = (id: string, finalTotal: number) =>
  apiFetch(`/harvest-requests/${id}`, { method: 'PUT', body: JSON.stringify({ status: 'completed', finalTotal }) });

// ═══════════════════════════════════════════════════════════════
//  SHOP ORDERS + PROVIDER ORDERS (UNIFIED — single DB)
// ═══════════════════════════════════════════════════════════════
export interface ShopOrderItem {
  productName: string;
  qty: number;
  unit: string;
  unitPrice: number;
  subtotal: number;
  category?: string;
}

export interface LiveShopOrder {
  _id: string;
  farmerId: string;
  farmerName: string;
  farmerPhone?: string;
  providerId?: string;
  providerName?: string;
  items: ShopOrderItem[];
  totalAmount: number;
  status: 'assigned' | 'confirmed' | 'shipped' | 'delivered' | 'cancelled';
  address?: string;
  /** 'shop' = placed via AquaShop, 'provider' = placed directly to a provider */
  _source?: 'shop' | 'provider';
  createdAt: string;
  updatedAt?: string;
}

/** Fetch all ShopOrders (farmer → AquaShop) from the unified DB */
export const fetchShopOrders = () => apiFetch<LiveShopOrder[]>('/admin/shop-orders');
/** Fetch ALL orders across both AquaShop + ProviderOrders — unified single-DB view */
export const fetchAllOrders = () => apiFetch<LiveShopOrder[]>('/admin/all-orders');
export const updateShopOrderStatus = (id: string, status: string) =>
  apiFetch(`/shop/orders/${id}/status`, { method: 'PATCH', body: JSON.stringify({ status }) });

// ═══════════════════════════════════════════════════════════════
//  ROI / REVENUE
// ═══════════════════════════════════════════════════════════════
export const fetchROI = () => apiFetch<any[]>('/admin/roi');

// ═══════════════════════════════════════════════════════════════
//  PROVIDERS (from provider DB)
// ═══════════════════════════════════════════════════════════════
export interface LiveProvider {
  _id: string;
  name: string;
  phoneNumber: string;
  email?: string;
  location?: string;
  role: string;
  specializations?: string[];
  rating?: number;
  isVerified?: boolean;
  assignedZone?: string;
  createdAt?: string;
}

// All providers now live in the SHARED aquagrow DB — fetched via admin endpoint
export const fetchProviders = () => apiFetch<LiveProvider[]>('/admin/providers');

// ═══════════════════════════════════════════════════════════════
//  SUBSCRIPTIONS — see fetchSubscriptions() defined below (live from DB)
// ═══════════════════════════════════════════════════════════════
/** @deprecated use LiveSubscriptionDetail */
export interface LiveSubscription {
  _id: string;
  userId: string;
  planName: string;
  status: string;
  startDate: string;
  endDate?: string;
  features: string[];
}
// fetchSubscriptions is declared below with enriched LiveSubscriptionDetail type

// ═══════════════════════════════════════════════════════════════
//  NOTIFICATIONS
// ═══════════════════════════════════════════════════════════════
export const sendAdminNotification = (userId: string, title: string, body: string) =>
  apiFetch('/admin/notify', { method: 'POST', body: JSON.stringify({ userId, title, body }) });

// ═══════════════════════════════════════════════════════════════
//  SUBSCRIPTIONS (live from DB)
// ═══════════════════════════════════════════════════════════════
export interface LiveSubscriptionDetail {
  _id: string;
  userId: string;
  planName: string;
  status: string;
  startDate: string;
  endDate?: string;
  features: string[];
  farmer?: { name: string; phoneNumber: string; location?: string; subscriptionStatus?: string } | null;
}
export const fetchSubscriptions = () => apiFetch<LiveSubscriptionDetail[]>('/admin/subscriptions');

// ═══════════════════════════════════════════════════════════════
//  EXPENSES (live from DB)
// ═══════════════════════════════════════════════════════════════
export interface LiveExpense {
  _id: string;
  userId: string;
  pondId?: string;
  type: string;
  amount: number;
  note?: string;
  date?: string;
  createdAt: string;
  farmer?: { name: string; phoneNumber: string } | null;
  pond?: { name: string } | null;
}
export const fetchExpenses = () => apiFetch<LiveExpense[]>('/admin/expenses');

// ═══════════════════════════════════════════════════════════════
//  FEED LOGS (live from DB)
// ═══════════════════════════════════════════════════════════════
export interface LiveFeedLog {
  _id: string;
  userId: string;
  pondId: string;
  feedType?: string;
  quantity: number;
  unit?: string;
  date?: string;
  createdAt: string;
  farmer?: { name: string; phoneNumber: string } | null;
  pond?: { name: string } | null;
}
export const fetchFeedLogs = () => apiFetch<LiveFeedLog[]>('/admin/feed-logs');

// ═══════════════════════════════════════════════════════════════
//  MEDICINE LOGS (live from DB)
// ═══════════════════════════════════════════════════════════════
export interface LiveMedicineLog {
  _id: string;
  userId: string;
  pondId: string;
  medicineName?: string;
  dosage?: string;
  quantity?: number;
  unit?: string;
  date?: string;
  createdAt: string;
  farmer?: { name: string; phoneNumber: string } | null;
  pond?: { name: string } | null;
}
export const fetchMedicineLogs = () => apiFetch<LiveMedicineLog[]>('/admin/medicine-logs');

// ═══════════════════════════════════════════════════════════════
//  NOTIFICATIONS (live from DB)
// ═══════════════════════════════════════════════════════════════
export interface LiveNotification {
  _id: string;
  userId: string;
  title?: string;
  body?: string;
  type?: string;
  read?: boolean;
  createdAt: string;
  farmer?: { name: string; phoneNumber: string; role: string } | null;
}
export const fetchAllNotifications = () => apiFetch<LiveNotification[]>('/admin/notifications');

// ═══════════════════════════════════════════════════════════════
//  IOT / AERATOR LOGS (live from DB)
// ═══════════════════════════════════════════════════════════════
export interface LiveAeratorLog {
  _id: string;
  userId: string;
  pondId?: string;
  aeratorId?: string;
  status?: string;
  runHours?: number;
  powerKw?: number;
  date?: string;
  createdAt: string;
  farmer?: { name: string; phoneNumber: string } | null;
  pond?: { name: string } | null;
}
export const fetchIoTLogs = () => apiFetch<LiveAeratorLog[]>('/admin/iot');


// ═══════════════════════════════════════════════════════════════
//  SHOP ERP — Staff Management (via /api/staff)
// ═══════════════════════════════════════════════════════════════
export interface ShopStaffMember {
  phoneNumber?: string;
  _id: string;
  name: string;
  email: string;
  role: string;
  tenantId?: string;
  active: boolean;
  createdAt?: string;
  updatedAt?: string;
}

export const fetchShopStaff = () => apiFetch<ShopStaffMember[]>('/staff');
export const createShopStaff = (data: { name: string; email: string; phoneNumber: string; password: string; role: string; tenantId?: string }) =>
  apiFetch<ShopStaffMember>('/staff', { method: 'POST', body: JSON.stringify(data) });
export const updateShopStaff = (id: string, data: Partial<ShopStaffMember>) => apiFetch<ShopStaffMember>(`/staff/${id}`, { method: 'PUT', body: JSON.stringify(data) });
export const deactivateShopStaff = (id: string) => apiFetch(`/staff/${id}`, { method: 'DELETE' });
export const resetShopStaffPassword = (id: string, newPassword: string) => apiFetch(`/staff/${id}/reset-password`, { method: 'POST', body: JSON.stringify({ newPassword }) });

// ═══════════════════════════════════════════════════════════════
//  SHOP ERP — Products
// ═══════════════════════════════════════════════════════════════
export interface ShopProduct {
  _id: string;
  company: string;
  name: string;
  code: string;
  category: string;
  packSize?: number;
  unit?: string;
  baseStockUnit: string;
  mrp?: number;
  approvedSellingRate?: number;
  sellingDiscountPercent?: number;
  isActive: boolean;
}

export const fetchShopProducts = () => apiFetch<ShopProduct[]>('/products');
export const createShopProduct = (data: Omit<ShopProduct, '_id' | 'isActive'>) => apiFetch<ShopProduct>('/products', { method: 'POST', body: JSON.stringify(data) });
export const updateShopProduct = (id: string, data: Partial<ShopProduct>) => apiFetch<ShopProduct>(`/products/${id}`, { method: 'PUT', body: JSON.stringify(data) });
export const setProductSellingPrice = (id: string, approvedSellingRate: number, sellingDiscountPercent?: number, mrp?: number) =>
  apiFetch<ShopProduct>(`/products/${id}/selling-price`, { method: 'PUT', body: JSON.stringify({ approvedSellingRate, sellingDiscountPercent, mrp }) });

// ═══════════════════════════════════════════════════════════════
//  SHOP ERP — Receipts (Stock Inward)
// ═══════════════════════════════════════════════════════════════
export interface ReceiptItem {
  productId: string | ShopProduct;
  batchId?: string;
  quantity: number;
  unit?: string;
}

export interface ShopReceipt {
  _id: string;
  supplier: string;
  invoiceNumber: string;
  receiptDate: string;
  items: ReceiptItem[];
  purchaseCostPending: boolean;
  purchaseCostDetails?: {
    purchaseDiscountPercent: number;
    purchaseCost: number;
    taxAmount: number;
    transportCharges: number;
    totalEffectiveCost: number;
  };
  createdBy: string;
  createdAt: string;
}

export const fetchShopReceipts = () => apiFetch<ShopReceipt[]>('/receipts');
export const fetchPendingCosting = () => apiFetch<ShopReceipt[]>('/receipts/pending-costing');
export const submitReceiptCosting = (id: string, data: {
  purchaseDiscountPercent?: number;
  purchaseCost?: number;
  taxAmount?: number;
  transportCharges?: number;
  totalEffectiveCost: number;
  productId?: string;
  approvedSellingRate?: number;
  maxDiscountPercent?: number;
}) => apiFetch<ShopReceipt>(`/receipts/${id}/costing`, { method: 'PUT', body: JSON.stringify(data) });

// ═══════════════════════════════════════════════════════════════
//  SHOP ERP — Invoices (Farmer Billing)
// ═══════════════════════════════════════════════════════════════
export interface InvoiceItem {
  productId: string | ShopProduct;
  batchId?: string;
  quantity: number;
  unitPrice: number;
  discountPercent: number;
  total: number;
}

export interface ShopInvoice {
  _id: string;
  farmerId: string;
  pondId?: string;
  items: InvoiceItem[];
  totalAmount: number;
  status: 'draft' | 'finalized' | 'paid' | 'cancelled';
  createdBy: string;
  createdAt: string;
  payments?: any[];
}

export interface DailySummary {
  date: string;
  invoiceCount: number;
  totalRevenue: number;
  paidCount: number;
  draftCount: number;
  finalizedCount: number;
}

export const fetchInvoices = (params?: { date?: string; farmerId?: string; status?: string; from?: string; to?: string }) => {
  const qs = new URLSearchParams(params as any).toString();
  return apiFetch<ShopInvoice[]>(`/invoices${qs ? '?' + qs : ''}`);
};
export const fetchInvoiceSummary = (date: string) => apiFetch<DailySummary>(`/invoices/summary?date=${date}`);
export const fetchInvoice = (id: string) => apiFetch<ShopInvoice>(`/invoices/${id}`);
export const createInvoice = (data: { farmerId: string; pondId?: string; items: { productId: string; quantity: number; discountPercent?: number; batchId?: string }[]; payment?: { amount: number; method: string }; idempotencyKey?: string }) =>
  apiFetch<ShopInvoice>('/invoices', { method: 'POST', body: JSON.stringify(data) });
export const addInvoicePayment = (id: string, data: { amount: number; method: string; details?: Record<string, string> }) =>
  apiFetch(`/invoices/${id}/payment`, { method: 'POST', body: JSON.stringify(data) });

// ═══════════════════════════════════════════════════════════════
//  SHOP ERP — Day Close
// ═══════════════════════════════════════════════════════════════
export interface ShopDayClose {
  _id: string;
  date: string;
  physicalCount: Record<string, number>;
  variances: Record<string, number>;
  isApproved: boolean;
  approvedBy?: string;
  createdAt: string;
}

export const fetchDayCloses = (params?: { isApproved?: boolean; from?: string; to?: string }) => {
  const qs = new URLSearchParams(params as any).toString();
  return apiFetch<ShopDayClose[]>(`/dayclose${qs ? '?' + qs : ''}`);
};
export const approveDayClose = (id: string) => apiFetch<ShopDayClose>(`/dayclose/${id}/approve`, { method: 'PUT' });
export const rejectDayClose = (id: string) => apiFetch(`/dayclose/${id}/reject`, { method: 'PUT' });

// ═══════════════════════════════════════════════════════════════
//  SHOP ERP — Farmer Ledger
// ═══════════════════════════════════════════════════════════════
export interface LedgerRow {
  type: 'Invoice' | 'Payment';
  date: string;
  description: string;
  debit: number;
  credit: number;
  balance: number;
  invoiceId?: string;
  paymentId?: string;
  status?: string;
  method?: string;
}

export interface FarmerLedgerResponse {
  farmerId: string;
  from?: string;
  to?: string;
  ledger: LedgerRow[];
  totalDebit: number;
  totalCredit: number;
  outstanding: number;
}

export const fetchFarmerLedger = (farmerId: string, from?: string, to?: string) => {
  const qs = new URLSearchParams({ farmerId, ...(from ? { from } : {}), ...(to ? { to } : {}) }).toString();
  return apiFetch<FarmerLedgerResponse>(`/ledger?${qs}`);
};

// ═══════════════════════════════════════════════════════════════════════
//  SHOP ERP — Shop Farmers (separate from AquaGrow mobile users)
// ═══════════════════════════════════════════════════════════════════════
export interface ShopFarmerRecord {
  _id: string;
  name: string;
  phoneNumber: string;
  email?: string;
  address?: string;
  village?: string;
  district?: string;
  notes?: string;
  totalCredit?: number;
  isActive?: boolean;
  createdAt?: string;
}

export const fetchShopFarmers = (q?: string) =>
  apiFetch<ShopFarmerRecord[]>(`/shop/farmers${q ? '?q=' + encodeURIComponent(q) : ''}`);

export const createShopFarmer = (data: Partial<ShopFarmerRecord>) =>
  apiFetch<ShopFarmerRecord>('/shop/farmers', { method: 'POST', body: JSON.stringify(data) });

export const updateShopFarmer = (id: string, data: Partial<ShopFarmerRecord>) =>
  apiFetch<ShopFarmerRecord>(`/shop/farmers/${id}`, { method: 'PUT', body: JSON.stringify(data) });

export const deleteShopFarmer = (id: string) =>
  apiFetch<{ success: boolean }>(`/shop/farmers/${id}`, { method: 'DELETE' });
