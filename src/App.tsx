import React from 'react';
import { BrowserRouter as Router, Routes, Route, Navigate } from 'react-router-dom';
import { TrendingUp } from 'lucide-react';
import { useAuth } from './context/AuthContext';
import type { AdminRole } from './context/AuthContext';
import Layout from './components/Layout';

// ── Existing Pages ────────────────────────────────────────────────────────────
import Dashboard from './pages/Dashboard';
import Operations from './pages/Operations';
import ProviderRegistry from './pages/ProviderRegistry';
import Finance from './pages/Finance';
import AIControl from './pages/AIControl';
import Marketing from './pages/Marketing';
import PriceControl from './pages/PriceControl';
import BuyerManagement from './pages/BuyerManagement';
import SupplyChain from './pages/SupplyChain';
import SupportTickets from './pages/SupportTickets';
import Login from './pages/Login';
import HarvestManagement from './pages/HarvestManagement';
import Certifications from './pages/Certifications';
import IoTDevices from './pages/IoTDevices';
import Subscriptions from './pages/Subscriptions';
import ContentManagement from './pages/ContentManagement';
import ProductsManagement from './pages/ProductsManagement';
import RevenueManagement from './pages/RevenueManagement';
import OrderManagement from './pages/OrderManagement';
import EmployeeManagement from './pages/EmployeeManagement';
import Alerts from './pages/Alerts';
import SettingsPage from './pages/Settings';
import RBACManagement from './pages/RBACManagement';
import FarmIntelligence from './pages/FarmIntelligence';

// ── Legacy / Transition Shop Pages Kept for Compatibility ─────────────────────
import WhatsAppManagement from './pages/WhatsAppManagement';
import FarmerOrders from './pages/FarmerOrders';

// ── Phase 3: Kakatiya Aqua Needs Shop ERP Workspace (/erp/*) ────────────────
import { ErpI18nProvider } from './erp/i18n/erpLabels';
import { ErpLayout } from './erp/layouts/ErpLayout';
import { ErpRestrictedPanel } from './erp/components/ErpUi';
import { canAccessErpRule, type ErpNavRule } from './erp/rbac/erpPermissions';
import { ErpDashboardPage } from './erp/pages/ErpDashboardPage';
import { ErpCompaniesPage } from './erp/pages/ErpCompaniesPage';
import { ErpSuppliersPage } from './erp/pages/ErpSuppliersPage';
import { ErpSupplierProfilePage } from './erp/pages/ErpSupplierProfilePage';
import { ErpProductsPage } from './erp/pages/ErpProductsPage';
import { ErpProductDetailPage } from './erp/pages/ErpProductDetailPage';
import { ErpProductReviewPage } from './erp/pages/ErpProductReviewPage';
import { ErpPurchasesPage } from './erp/pages/ErpPurchasesPage';
import { ErpInventoryPage } from './erp/pages/ErpInventoryPage';
import { ErpFarmersPage } from './erp/pages/ErpFarmersPage';
import { ErpFarmerDetailPage } from './erp/pages/ErpFarmerDetailPage';
import { ErpCulturesPage } from './erp/pages/ErpCulturesPage';
import { ErpCultureDetailPage } from './erp/pages/ErpCultureDetailPage';
import { ErpSalesBillingPage } from './erp/pages/ErpSalesBillingPage';
import { ErpDiscountSettingsPage } from './erp/pages/ErpDiscountSettingsPage';
import { ErpSalesCalendarPage } from './erp/pages/ErpSalesCalendarPage';
import { ErpPurchaseCalendarPage } from './erp/pages/ErpPurchaseCalendarPage';
import { ErpWholesaleAnalysisPage } from './erp/pages/ErpWholesaleAnalysisPage';
import { ErpExpensesPage } from './erp/pages/ErpExpensesPage';
import { ErpAttendancePage } from './erp/pages/ErpAttendancePage';
import { ErpPayrollPage } from './erp/pages/ErpPayrollPage';
import { ErpCreditLedgerPage } from './erp/pages/ErpCreditLedgerPage';
import { ErpBuyersPage } from './erp/pages/ErpBuyersPage';
import { ErpBuyerDetailPage } from './erp/pages/ErpBuyerDetailPage';
import { ErpBuyerPaymentsPage } from './erp/pages/ErpBuyerPaymentsPage';
import { ErpHarvestSettlementPage } from './erp/pages/ErpHarvestSettlementPage';
import { ErpReturnsConsignmentPage } from './erp/pages/ErpReturnsConsignmentPage';
import { ErpDayClosePage } from './erp/pages/ErpDayClosePage';
import { ErpCashBankPage } from './erp/pages/ErpCashBankPage';
import { ErpStaffPage } from './erp/pages/ErpStaffPage';
import { ErpReportsPage } from './erp/pages/ErpReportsPage';

// ─── Route Guards ─────────────────────────────────────────────────────────────
const ProtectedRoute = ({ children }: { children: React.ReactNode }) => {
  const { user } = useAuth();
  return user ? <>{children}</> : <Navigate to="/login" replace />;
};

const SuperAdminRoute = ({ children }: { children: React.ReactNode }) => {
  const { isSuperAdmin } = useAuth();
  return isSuperAdmin ? <>{children}</> : <Navigate to="/" replace />;
};

/**
 * RoleRoute — gates a page by allowed roles.
 * super_admin always passes. All other roles must be explicitly listed.
 */
const RoleRoute = ({ children, roles }: { children: React.ReactNode; roles: AdminRole[] }) => {
  const { user, isSuperAdmin } = useAuth();
  if (!user) return <Navigate to="/login" replace />;
  if (isSuperAdmin) return <>{children}</>;
  if (roles.includes(user.role)) return <>{children}</>;
  return <Navigate to="/" replace />;
};

// Placeholder for pages not yet implemented
const PlaceholderPage = ({ title }: { title: string }) => (
  <div className="space-y-8">
    <h1 className="text-4xl font-display font-bold tracking-tight">{title}</h1>
    <div className="glass-panel p-20 text-center">
      <div className="w-20 h-20 rounded-full bg-white/5 flex items-center justify-center mx-auto mb-6">
        <TrendingUp size={40} className="text-zinc-600" />
      </div>
      <h3 className="text-xl font-display font-bold mb-2">Module Under Development</h3>
      <p className="text-zinc-400">The <span className="text-emerald-400">{title}</span> module is being built.</p>
    </div>
  </div>
);

// ─── All owner/admin roles that should see ERP pages ─────────────────────────
const ERP_ROLES: AdminRole[] = [
  'owner', 'super_admin', 'shop_admin', 'finance_admin', 'operations_admin',
  'sales_admin', 'inventory_admin', 'hr_admin',
];

const ErpRoute = ({
  children,
  rule,
}: {
  children: React.ReactNode;
  rule: Pick<ErpNavRule, 'requiredPermissions' | 'requireAny' | 'requireFinancial' | 'requireSuperAdmin'>;
}) => {
  const { user } = useAuth();
  if (!user) return <Navigate to="/login" replace />;
  const allowed = canAccessErpRule(user.role, rule, user.backendRole, user.permissions);
  return (
    <ErpI18nProvider>
      <ErpLayout>
        {allowed ? (
          children
        ) : (
          <ErpRestrictedPanel
            title="Permission Required for This ERP Section"
            description="Your current Admin role does not include the required Shop ERP permission for this module."
          />
        )}
      </ErpLayout>
    </ErpI18nProvider>
  );
};

const App = () => {
  return (
    <Router>
      <Routes>
        <Route path="/login" element={<Login />} />

        {/* ── Core: all authenticated roles ───────────────────── */}
        <Route path="/"
          element={<ProtectedRoute><Layout><Dashboard /></Layout></ProtectedRoute>} />
        <Route path="/farm-intelligence"
          element={<ProtectedRoute><Layout><FarmIntelligence /></Layout></ProtectedRoute>} />
        <Route path="/alerts"
          element={<ProtectedRoute><Layout><Alerts /></Layout></ProtectedRoute>} />
        <Route path="/settings"
          element={<ProtectedRoute><Layout><SettingsPage /></Layout></ProtectedRoute>} />

        {/* ── KAKATIYA AQUA NEEDS — Phase 3 Shop ERP Workspace (/erp/*) ───────── */}
        <Route path="/erp" element={<Navigate to="/erp/dashboard" replace />} />
        <Route path="/erp/dashboard" element={<ErpRoute rule={{ requiredPermissions: [] }}><ErpDashboardPage /></ErpRoute>} />
        <Route path="/erp/companies" element={<ErpRoute rule={{ requiredPermissions: ['products:view'] }}><ErpCompaniesPage /></ErpRoute>} />
        <Route path="/erp/suppliers" element={<ErpRoute rule={{ requiredPermissions: ['purchases:view'] }}><ErpSuppliersPage /></ErpRoute>} />
        <Route path="/erp/suppliers/:id" element={<ErpRoute rule={{ requiredPermissions: ['purchases:view'] }}><ErpSupplierProfilePage /></ErpRoute>} />
        <Route path="/erp/products" element={<ErpRoute rule={{ requiredPermissions: ['products:view'] }}><ErpProductsPage /></ErpRoute>} />
        <Route path="/erp/products/review" element={<ErpRoute rule={{ requiredPermissions: ['products:view'] }}><ErpProductReviewPage /></ErpRoute>} />
        <Route path="/erp/products/:id" element={<ErpRoute rule={{ requiredPermissions: ['products:view'] }}><ErpProductDetailPage /></ErpRoute>} />
        <Route path="/erp/purchases" element={<ErpRoute rule={{ requiredPermissions: ['purchases:view'] }}><ErpPurchasesPage /></ErpRoute>} />
        <Route path="/erp/purchase-calendar" element={<ErpRoute rule={{ requiredPermissions: ['purchases:view'] }}><ErpPurchaseCalendarPage /></ErpRoute>} />
        <Route path="/erp/wholesale-analysis" element={<ErpRoute rule={{ requiredPermissions: ['purchases:rates:view', 'finance:profit:view'], requireFinancial: true }}><ErpWholesaleAnalysisPage /></ErpRoute>} />
        <Route path="/erp/inventory" element={<ErpRoute rule={{ requiredPermissions: ['products:view'] }}><ErpInventoryPage /></ErpRoute>} />
        <Route path="/erp/farmers" element={<ErpRoute rule={{ requiredPermissions: ['farmers:view'] }}><ErpFarmersPage /></ErpRoute>} />
        <Route path="/erp/farmers/:id" element={<ErpRoute rule={{ requiredPermissions: ['farmers:view'] }}><ErpFarmerDetailPage /></ErpRoute>} />
        <Route path="/erp/cultures" element={<ErpRoute rule={{ requiredPermissions: ['cultures:manage'] }}><ErpCulturesPage /></ErpRoute>} />
        <Route path="/erp/cultures/:id" element={<ErpRoute rule={{ requiredPermissions: ['cultures:manage'] }}><ErpCultureDetailPage /></ErpRoute>} />
        <Route path="/erp/sales" element={<ErpRoute rule={{ requiredPermissions: ['sales:view'] }}><ErpSalesBillingPage /></ErpRoute>} />
        <Route path="/erp/sales-calendar" element={<ErpRoute rule={{ requiredPermissions: ['sales:view'] }}><ErpSalesCalendarPage /></ErpRoute>} />
        <Route path="/erp/ledger" element={<ErpRoute rule={{ requiredPermissions: ['finance:ledger:view'] }}><ErpCreditLedgerPage /></ErpRoute>} />
        <Route path="/erp/buyers" element={<ErpRoute rule={{ requiredPermissions: ['buyers:view'] }}><ErpBuyersPage /></ErpRoute>} />
        <Route path="/erp/buyers/:id" element={<ErpRoute rule={{ requiredPermissions: ['buyers:view'] }}><ErpBuyerDetailPage /></ErpRoute>} />
        <Route path="/erp/harvests" element={<ErpRoute rule={{ requiredPermissions: ['harvests:review', 'harvests:submit'], requireAny: true }}><ErpHarvestSettlementPage /></ErpRoute>} />
        <Route path="/erp/buyer-payments" element={<ErpRoute rule={{ requiredPermissions: ['buyer_payments:view', 'buyer_payments:verify', 'buyer_payments:create'], requireAny: true }}><ErpBuyerPaymentsPage /></ErpRoute>} />
        <Route path="/erp/returns-consignment" element={<ErpRoute rule={{ requiredPermissions: ['sales:view', 'purchases:view'], requireAny: true }}><ErpReturnsConsignmentPage /></ErpRoute>} />
        <Route path="/erp/dayclose" element={<ErpRoute rule={{ requiredPermissions: ['dayclose:approve', 'dayclose:submit'], requireAny: true }}><ErpDayClosePage /></ErpRoute>} />
        <Route path="/erp/cash-bank" element={<ErpRoute rule={{ requiredPermissions: ['finance:accounts:view', 'finance:reports:view', 'finance:ledger:view'], requireAny: true, requireFinancial: true }}><ErpCashBankPage /></ErpRoute>} />
        <Route path="/erp/expenses" element={<ErpRoute rule={{ requiredPermissions: ['finance:expenses:manage', 'finance:reports:view'], requireAny: true, requireFinancial: true }}><ErpExpensesPage /></ErpRoute>} />
        <Route path="/erp/attendance" element={<ErpRoute rule={{ requiredPermissions: ['attendance:view'] }}><ErpAttendancePage /></ErpRoute>} />
        <Route path="/erp/payroll" element={<ErpRoute rule={{ requiredPermissions: ['payroll:view'], requireFinancial: true }}><ErpPayrollPage /></ErpRoute>} />
        <Route path="/erp/staff" element={<ErpRoute rule={{ requiredPermissions: ['staff:manage', 'audit:view'], requireAny: true }}><ErpStaffPage /></ErpRoute>} />
        <Route path="/erp/whatsapp" element={<ErpRoute rule={{ requiredPermissions: ['whatsapp:manage'] }}><div className="bg-zinc-950 text-zinc-100 rounded-2xl p-5 shadow-sm"><WhatsAppManagement /></div></ErpRoute>} />
        <Route path="/erp/discount-settings" element={<ErpRoute rule={{ requiredPermissions: ['sales:discount:override', 'products:pricing:manage', 'roles:manage'], requireAny: true }}><ErpDiscountSettingsPage /></ErpRoute>} />
        <Route path="/erp/reports" element={<ErpRoute rule={{ requiredPermissions: ['finance:reports:view', 'purchases:rates:view', 'finance:profit:view'], requireAny: true }}><ErpReportsPage /></ErpRoute>} />

        {/* ── Legacy Shop ERP URL Redirects (Preserve Bookmarks) ──────────────── */}
        <Route path="/shop-dashboard" element={<Navigate to="/erp/dashboard" replace />} />
        <Route path="/shop-staff" element={<Navigate to="/erp/staff" replace />} />
        <Route path="/costing-pricing" element={<Navigate to="/erp/products/review" replace />} />
        <Route path="/daily-sales" element={<Navigate to="/erp/sales" replace />} />
        <Route path="/stock-inward-review" element={<Navigate to="/erp/purchases" replace />} />
        <Route path="/dayclose-approval" element={<Navigate to="/erp/dayclose" replace />} />
        <Route path="/farmer-ledger" element={<Navigate to="/erp/ledger" replace />} />
        <Route path="/harvest-drafts" element={<Navigate to="/erp/harvests" replace />} />
        <Route path="/farmer-register" element={<Navigate to="/erp/farmers" replace />} />
        <Route path="/wholesale-orders" element={<Navigate to="/erp/purchases" replace />} />
        <Route path="/sales" element={<Navigate to="/erp/sales" replace />} />
        <Route path="/sales-calendar" element={<Navigate to="/erp/sales-calendar" replace />} />
        <Route path="/suppliers" element={<Navigate to="/erp/suppliers" replace />} />
        <Route path="/cultures" element={<Navigate to="/erp/cultures" replace />} />
        <Route path="/reports" element={<Navigate to="/erp/reports" replace />} />

        {/* ── Existing Shop Order & WhatsApp Legacy Tools ────────────────────── */}
        <Route path="/whatsapp"
          element={<RoleRoute roles={ERP_ROLES}><Layout><div className="bg-zinc-950 text-zinc-100 rounded-2xl p-5 shadow-sm"><WhatsAppManagement /></div></Layout></RoleRoute>} />
        <Route path="/shop-orders"
          element={<RoleRoute roles={ERP_ROLES}><Layout><FarmerOrders /></Layout></RoleRoute>} />

        {/* ── Farmers: operations + hr ─────────────────────────── */}
        <Route path="/harvests"
          element={<RoleRoute roles={['operations_admin','hr_admin']}><Layout><HarvestManagement /></Layout></RoleRoute>} />
        <Route path="/certifications"
          element={<RoleRoute roles={['operations_admin','hr_admin']}><Layout><Certifications /></Layout></RoleRoute>} />

        {/* ── Operations ──────────────────────────────────────── */}
        <Route path="/providers"
          element={<RoleRoute roles={['operations_admin','inventory_admin']}><Layout><ProviderRegistry /></Layout></RoleRoute>} />
        <Route path="/employees"
          element={<RoleRoute roles={['hr_admin','operations_admin']}><Layout><EmployeeManagement /></Layout></RoleRoute>} />
        <Route path="/iot-devices"
          element={<RoleRoute roles={['technical_admin','inventory_admin','operations_admin']}><Layout><IoTDevices /></Layout></RoleRoute>} />

        {/* ── Commerce ────────────────────────────────────────── */}
        <Route path="/order-management"
          element={<RoleRoute roles={['operations_admin','inventory_admin']}><Layout><OrderManagement /></Layout></RoleRoute>} />
        <Route path="/products"
          element={<RoleRoute roles={['inventory_admin','sales_admin','operations_admin']}><Layout><ProductsManagement /></Layout></RoleRoute>} />
        <Route path="/price-control"
          element={<RoleRoute roles={['inventory_admin','sales_admin','finance_admin']}><Layout><PriceControl /></Layout></RoleRoute>} />
        <Route path="/buyers"
          element={<RoleRoute roles={['sales_admin','operations_admin']}><Layout><BuyerManagement /></Layout></RoleRoute>} />
        <Route path="/supply-chain"
          element={<RoleRoute roles={['operations_admin','inventory_admin']}><Layout><SupplyChain /></Layout></RoleRoute>} />
        <Route path="/finance"
          element={<RoleRoute roles={['finance_admin','operations_admin']}><Layout><Finance /></Layout></RoleRoute>} />
        <Route path="/subscriptions"
          element={<RoleRoute roles={['finance_admin','operations_admin','sales_admin']}><Layout><Subscriptions /></Layout></RoleRoute>} />
        <Route path="/revenue"
          element={<RoleRoute roles={['finance_admin','operations_admin']}><Layout><RevenueManagement /></Layout></RoleRoute>} />

        {/* ── Growth & Comms ───────────────────────────────────── */}
        <Route path="/marketing"
          element={<RoleRoute roles={['sales_admin']}><Layout><Marketing /></Layout></RoleRoute>} />
        <Route path="/content"
          element={<RoleRoute roles={['sales_admin','operations_admin']}><Layout><ContentManagement /></Layout></RoleRoute>} />

        {/* ── System ──────────────────────────────────────────── */}
        <Route path="/support"
          element={<RoleRoute roles={['support_admin','operations_admin']}><Layout><SupportTickets /></Layout></RoleRoute>} />
        <Route path="/ai-control"
          element={<RoleRoute roles={['technical_admin']}><Layout><AIControl /></Layout></RoleRoute>} />
        <Route path="/operations"
          element={<RoleRoute roles={['operations_admin']}><Layout><Operations /></Layout></RoleRoute>} />
        <Route path="/rbac"
          element={<SuperAdminRoute><Layout><RBACManagement /></Layout></SuperAdminRoute>} />

        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </Router>
  );
};

export default App;
