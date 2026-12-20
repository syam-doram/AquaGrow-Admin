/**
 * Canonical RBAC permission & confidential financial-access helpers for Kakatiya Aqua Needs ERP Admin.
 * Mirrors aquagrow-core-api/server/constants/roles.ts & models/role.ts.
 *
 * NOTE: Frontend permission checks control navigation & UX visibility only;
 * backend middleware & serializer redaction enforce authoritative access control.
 */

export const ALL_ERP_PERMISSIONS = [
  'products:view',
  'products:create',
  'products:edit',
  'products:delete',
  'products:rates:view',
  'products:pricing:manage',
  'sales:view',
  'sales:create',
  'sales:discount:override',
  'sales:return',
  'sales:return:request',
  'sales:return:approve',
  'sales:cancel',
  'inventory:quarantine:writeoff',
  'purchases:view',
  'purchases:create',
  'purchases:receive',
  'purchases:expenses',
  'purchases:rates:view',
  'purchases:logistics:manage',
  'purchases:payments:submit',
  'purchases:payments:verify',
  'purchases:payments:reverse',
  'farmers:view',
  'farmers:create',
  'farmers:edit',
  'farmers:credit:manage',
  'farmers:advances:request',
  'farmers:advances:approve',
  'farmers:advances:reverse',
  'cultures:manage',
  'orders:view',
  'orders:manage',
  'dayclose:submit',
  'dayclose:approve',
  'dayclose:reopen',
  'harvests:view',
  'harvests:create',
  'harvests:update',
  'harvests:submit',
  'harvests:assign',
  'harvests:review',
  'harvests:approve',
  'harvests:cancel',
  'buyer_payments:view',
  'buyer_payments:create',
  'buyer_payments:verify',
  'buyer_payments:reject',
  'buyer_payments:allocate',
  'buyer_payments:reverse',
  'buyers:view',
  'buyers:create',
  'buyers:edit',
  'buyers:finance:manage',
  'finance:ledger:view',
  'finance:reports:view',
  'finance:profit:view',
  'finance:expenses:manage',
  'finance:accounts:view',
  'finance:accounts:manage',
  'finance:transfers:manage',
  'finance:entries:manage',
  'staff:manage',
  'attendance:view',
  'attendance:manage',
  'payroll:view',
  'payroll:manage',
  'roles:manage',
  'audit:view',
  'whatsapp:manage',
] as const;

export type ErpPermission = typeof ALL_ERP_PERMISSIONS[number];

export const FINANCIAL_AUTHORIZED_ROLES = new Set<string>([
  'owner',
  'super_admin',
  'finance_admin',
  'accountant',
  'admin',
]);

export const FINANCIAL_ONLY_PERMISSIONS = new Set<ErpPermission>([
  'products:rates:view',
  'purchases:rates:view',
  'purchases:expenses',
  'purchases:payments:verify',
  'purchases:payments:reverse',
  'sales:return:approve',
  'inventory:quarantine:writeoff',
  'farmers:advances:approve',
  'farmers:advances:reverse',
  'buyers:finance:manage',
  'buyer_payments:verify',
  'buyer_payments:reject',
  'buyer_payments:allocate',
  'buyer_payments:reverse',
  'finance:profit:view',
  'finance:expenses:manage',
  'finance:accounts:view',
  'finance:accounts:manage',
  'finance:transfers:manage',
  'finance:entries:manage',
  'payroll:view',
  'payroll:manage',
]);

export const SUPER_ADMIN_ROLES = new Set<string>([
  'owner',
  'super_admin',
  'admin',
]);

export const DEFAULT_ERP_ROLE_PERMISSIONS: Record<string, readonly ErpPermission[]> = {
  owner: [...ALL_ERP_PERMISSIONS],
  super_admin: [...ALL_ERP_PERMISSIONS],
  admin: [...ALL_ERP_PERMISSIONS],
  shop_admin: ALL_ERP_PERMISSIONS.filter((p) => p !== 'roles:manage'),
  finance_admin: [
    'products:view',
    'products:rates:view',
    'products:pricing:manage',
    'sales:view',
    'sales:return',
    'sales:return:request',
    'sales:return:approve',
    'sales:cancel',
    'inventory:quarantine:writeoff',
    'purchases:view',
    'purchases:rates:view',
    'purchases:expenses',
    'purchases:payments:submit',
    'purchases:payments:verify',
    'purchases:payments:reverse',
    'farmers:view',
    'farmers:credit:manage',
    'farmers:advances:request',
    'farmers:advances:approve',
    'farmers:advances:reverse',
    'cultures:manage',
    'orders:view',
    'dayclose:approve',
    'dayclose:reopen',
    'harvests:view',
    'harvests:review',
    'buyer_payments:view',
    'buyer_payments:create',
    'buyer_payments:verify',
    'buyer_payments:reject',
    'buyer_payments:allocate',
    'buyer_payments:reverse',
    'buyers:view',
    'buyers:finance:manage',
    'finance:ledger:view',
    'finance:reports:view',
    'finance:profit:view',
    'finance:expenses:manage',
    'finance:accounts:view',
    'finance:accounts:manage',
    'finance:transfers:manage',
    'finance:entries:manage',
    'attendance:view',
    'payroll:view',
    'payroll:manage',
    'audit:view',
  ],
  accountant: [
    'products:view',
    'products:rates:view',
    'sales:view',
    'purchases:view',
    'purchases:rates:view',
    'purchases:expenses',
    'purchases:payments:submit',
    'purchases:payments:verify',
    'farmers:view',
    'farmers:advances:request',
    'farmers:advances:approve',
    'buyer_payments:view',
    'buyer_payments:verify',
    'buyer_payments:allocate',
    'buyers:view',
    'buyers:finance:manage',
    'finance:ledger:view',
    'finance:reports:view',
    'finance:profit:view',
    'finance:expenses:manage',
    'finance:accounts:view',
    'attendance:view',
    'payroll:view',
    'payroll:manage',
    'audit:view',
  ],
  inventory_admin: [
    'products:view',
    'products:create',
    'products:edit',
    'products:pricing:manage',
    'purchases:view',
    'purchases:create',
    'purchases:receive',
    'purchases:logistics:manage',
    'farmers:view',
    'orders:view',
    'orders:manage',
    'dayclose:submit',
    'dayclose:approve',
    'dayclose:reopen',
    'harvests:view',
    'harvests:review',
    'buyer_payments:view',
    'buyers:view',
  ],
  sales_admin: [
    'products:view',
    'sales:view',
    'sales:create',
    'sales:discount:override',
    'sales:return',
    'sales:return:request',
    'sales:cancel',
    'farmers:view',
    'farmers:create',
    'farmers:edit',
    'farmers:credit:manage',
    'farmers:advances:request',
    'cultures:manage',
    'orders:view',
    'orders:manage',
    'dayclose:approve',
    'dayclose:reopen',
    'harvests:view',
    'harvests:review',
    'buyer_payments:view',
    'buyer_payments:create',
    'buyers:view',
    'buyers:create',
    'buyers:edit',
    'finance:ledger:view',
    'finance:reports:view',
    'whatsapp:manage',
  ],
  operations_admin: [
    'products:view',
    'products:create',
    'products:edit',
    'sales:view',
    'sales:create',
    'sales:return',
    'sales:return:request',
    'purchases:view',
    'purchases:create',
    'purchases:receive',
    'purchases:logistics:manage',
    'farmers:view',
    'farmers:create',
    'farmers:edit',
    'farmers:credit:manage',
    'farmers:advances:request',
    'cultures:manage',
    'orders:view',
    'orders:manage',
    'dayclose:submit',
    'dayclose:approve',
    'dayclose:reopen',
    'harvests:view',
    'harvests:create',
    'harvests:update',
    'harvests:submit',
    'harvests:assign',
    'harvests:review',
    'harvests:approve',
    'harvests:cancel',
    'buyer_payments:view',
    'buyer_payments:create',
    'buyers:view',
    'buyers:create',
    'buyers:edit',
    'finance:ledger:view',
    'finance:reports:view',
    'staff:manage',
    'attendance:view',
    'attendance:manage',
    'whatsapp:manage',
  ],
  shop_manager: [
    'products:view',
    'products:create',
    'products:edit',
    'sales:view',
    'sales:create',
    'sales:return',
    'sales:return:request',
    'purchases:view',
    'purchases:receive',
    'purchases:logistics:manage',
    'farmers:view',
    'farmers:create',
    'farmers:edit',
    'farmers:credit:manage',
    'farmers:advances:request',
    'cultures:manage',
    'orders:view',
    'orders:manage',
    'dayclose:submit',
    'harvests:view',
    'harvests:create',
    'harvests:update',
    'harvests:submit',
    'harvests:assign',
    'buyer_payments:view',
    'buyer_payments:create',
    'buyers:view',
    'finance:ledger:view',
    'attendance:view',
  ],
  billing_staff: [
    'products:view',
    'sales:view',
    'sales:create',
    'sales:return:request',
    'farmers:view',
    'farmers:create',
    'farmers:credit:manage',
    'farmers:advances:request',
    'cultures:manage',
    'orders:view',
    'dayclose:submit',
    'harvests:view',
    'buyer_payments:view',
    'buyer_payments:create',
    'buyers:view',
    'finance:ledger:view',
  ],
  stock_staff: [
    'products:view',
    'purchases:view',
    'purchases:receive',
    'purchases:logistics:manage',
    'dayclose:submit',
    'harvests:view',
    'orders:view',
    'buyers:view',
  ],
  support_admin: ['farmers:view', 'buyers:view', 'orders:view'],
  hr_admin: ['staff:manage', 'attendance:view', 'attendance:manage'],
  technical_admin: ['audit:view'],
};

export interface ErpNavRule {
  path: string;
  labelKey: string;
  section: 'overview' | 'partners' | 'catalog' | 'procurement' | 'sales' | 'operations' | 'analytics';
  requiredPermissions: ErpPermission[];
  requireAny?: boolean;
  requireFinancial?: boolean;
  requireSuperAdmin?: boolean;
}

export const ERP_ROUTE_RULES: ErpNavRule[] = [
  { path: '/erp/dashboard', labelKey: 'nav.dashboard', section: 'overview', requiredPermissions: [] },
  { path: '/erp/companies', labelKey: 'nav.companies', section: 'partners', requiredPermissions: ['products:view'] },
  { path: '/erp/suppliers', labelKey: 'nav.suppliers', section: 'partners', requiredPermissions: ['purchases:view'] },
  { path: '/erp/products', labelKey: 'nav.products', section: 'catalog', requiredPermissions: ['products:view'] },
  { path: '/erp/products/review', labelKey: 'nav.productReview', section: 'catalog', requiredPermissions: ['products:view'] },
  { path: '/erp/purchases', labelKey: 'nav.purchases', section: 'procurement', requiredPermissions: ['purchases:view'] },
  { path: '/erp/purchase-calendar', labelKey: 'nav.purchaseCalendar', section: 'procurement', requiredPermissions: ['purchases:view'] },
  { path: '/erp/wholesale-analysis', labelKey: 'nav.wholesaleAnalysis', section: 'procurement', requiredPermissions: ['purchases:rates:view', 'finance:profit:view'], requireFinancial: true },
  { path: '/erp/inventory', labelKey: 'nav.inventory', section: 'procurement', requiredPermissions: ['products:view'] },
  { path: '/erp/farmers', labelKey: 'nav.farmers', section: 'sales', requiredPermissions: ['farmers:view'] },
  { path: '/erp/cultures', labelKey: 'nav.cultures', section: 'sales', requiredPermissions: ['cultures:manage'] },
  { path: '/erp/sales', labelKey: 'nav.sales', section: 'sales', requiredPermissions: ['sales:view'] },
  { path: '/erp/discount-settings', labelKey: 'nav.discountSettings', section: 'sales', requiredPermissions: ['sales:discount:override', 'products:pricing:manage', 'roles:manage'], requireAny: true },
  { path: '/erp/sales-calendar', labelKey: 'nav.salesCalendar', section: 'sales', requiredPermissions: ['sales:view'] },
  { path: '/erp/ledger', labelKey: 'nav.ledger', section: 'sales', requiredPermissions: ['finance:ledger:view'] },
  { path: '/erp/buyers', labelKey: 'nav.buyers', section: 'operations', requiredPermissions: ['buyers:view'] },
  { path: '/erp/harvests', labelKey: 'nav.harvests', section: 'operations', requiredPermissions: ['harvests:approve', 'harvests:review', 'harvests:submit', 'harvests:view'], requireAny: true },
  { path: '/erp/buyer-payments', labelKey: 'nav.buyerPayments', section: 'operations', requiredPermissions: ['buyer_payments:view', 'buyer_payments:verify', 'buyer_payments:create'], requireAny: true },
  { path: '/erp/returns-consignment', labelKey: 'nav.returnsConsignment', section: 'operations', requiredPermissions: ['sales:view', 'purchases:view'], requireAny: true },
  { path: '/erp/dayclose', labelKey: 'nav.dayclose', section: 'operations', requiredPermissions: ['dayclose:approve', 'dayclose:submit'], requireAny: true },
  { path: '/erp/cash-bank', labelKey: 'nav.cashBank', section: 'operations', requiredPermissions: ['finance:accounts:view', 'finance:reports:view', 'finance:ledger:view'], requireAny: true, requireFinancial: true },
  { path: '/erp/expenses', labelKey: 'nav.expenses', section: 'operations', requiredPermissions: ['finance:expenses:manage', 'finance:reports:view'], requireAny: true, requireFinancial: true },
  { path: '/erp/attendance', labelKey: 'nav.attendance', section: 'operations', requiredPermissions: ['attendance:view'] },
  { path: '/erp/payroll', labelKey: 'nav.payroll', section: 'operations', requiredPermissions: ['payroll:view'], requireFinancial: true },
  { path: '/erp/staff', labelKey: 'nav.staffClosing', section: 'operations', requiredPermissions: ['staff:manage', 'audit:view'], requireAny: true },
  { path: '/erp/whatsapp', labelKey: 'nav.whatsapp', section: 'operations', requiredPermissions: ['whatsapp:manage'] },
  { path: '/erp/reports', labelKey: 'nav.reports', section: 'analytics', requiredPermissions: ['finance:reports:view', 'purchases:rates:view', 'finance:profit:view'], requireAny: true },
];

export function normalizeRoleKey(role?: string | null, backendRole?: string | null): string {
  const raw = (role || backendRole || '').trim().toLowerCase().replace(/\s+/g, '_');
  if (raw === 'admin' || raw === 'superadmin') return 'super_admin';
  return raw;
}

export function isFinancialRole(role?: string | null, backendRole?: string | null): boolean {
  const norm = normalizeRoleKey(role, backendRole);
  return FINANCIAL_AUTHORIZED_ROLES.has(norm);
}

export function isSuperAdminRole(role?: string | null, backendRole?: string | null): boolean {
  const norm = normalizeRoleKey(role, backendRole);
  return SUPER_ADMIN_ROLES.has(norm);
}

export function hasErpPermission(
  role: string | null | undefined,
  permission: ErpPermission,
  backendRole?: string | null,
  explicitPermissions?: readonly string[] | null
): boolean {
  const norm = normalizeRoleKey(role, backendRole);
  if (!norm) return false;
  if (FINANCIAL_ONLY_PERMISSIONS.has(permission) && !FINANCIAL_AUTHORIZED_ROLES.has(norm)) {
    return false;
  }
  if (SUPER_ADMIN_ROLES.has(norm)) return true;
  const perms = DEFAULT_ERP_ROLE_PERMISSIONS[norm] || [];
  if (perms.includes(permission)) return true;
  if (Array.isArray(explicitPermissions) && explicitPermissions.includes(permission)) {
    return true;
  }
  return false;
}

export function canAccessErpRule(
  role: string | null | undefined,
  rule: Pick<ErpNavRule, 'requiredPermissions' | 'requireAny' | 'requireFinancial' | 'requireSuperAdmin'>,
  backendRole?: string | null,
  explicitPermissions?: readonly string[] | null
): boolean {
  const norm = normalizeRoleKey(role, backendRole);
  if (!norm) return false;
  if (rule.requireSuperAdmin && !isSuperAdminRole(norm, backendRole)) return false;
  if (rule.requireFinancial && !isFinancialRole(norm, backendRole)) return false;
  if (!rule.requiredPermissions.length) return true;
  if (rule.requireAny) {
    return rule.requiredPermissions.some((p) => hasErpPermission(norm, p, backendRole, explicitPermissions));
  }
  return rule.requiredPermissions.every((p) => hasErpPermission(norm, p, backendRole, explicitPermissions));
}
