import React, { useMemo, useState } from 'react';
import {
  ArrowLeft,
  Waves,
  Banknote,
  BarChart3,
  Boxes,
  Building2,
  CalendarClock,
  CalendarDays,
  CalendarRange,
  ChevronLeft,
  ChevronRight,
  ClipboardCheck,
  Clock,
  FileWarning,
  Globe,
  Landmark,
  LayoutDashboard,
  LogOut,
  Menu,
  MessageCircle,
  Package,
  Percent,
  Receipt,
  ReceiptText,
  RotateCcw,
  Search,
  ShieldCheck,
  ShoppingBag,
  Sprout,
  Truck,
  UserCheck,
  Users,
  UserCog,
  Wallet,
  X,
} from 'lucide-react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { ROLE_LABELS, useAuth } from '../../context/AuthContext';
import { BASE_URL } from '../../services/aquagrowApi';
import {
  ERP_ROUTE_RULES,
  canAccessErpRule,
  isFinancialRole,
} from '../rbac/erpPermissions';
import { useErpI18n } from '../i18n/erpLabels';
import { clearErpApiCache } from '../services/shopErpApi';
import { BatchPriceNotifications } from '../components/BatchPriceNotifications';
import { formatDateDMY } from '../utils/formatters';

const ICON_BY_PATH: Record<string, React.FC<{ size?: number; className?: string }>> = {
  '/erp/dashboard': LayoutDashboard,
  '/erp/companies': Building2,
  '/erp/suppliers': Truck,
  '/erp/products': Package,
  '/erp/products/review': FileWarning,
  '/erp/purchases': ShoppingBag,
  '/erp/purchase-calendar': CalendarRange,
  '/erp/wholesale-analysis': BarChart3,
  '/erp/inventory': Boxes,
  '/erp/farmers': Users,
  '/erp/cultures': Sprout,
  '/erp/sales': ReceiptText,
  '/erp/discount-settings': Percent,
  '/erp/sales-calendar': CalendarDays,
  '/erp/ledger': Wallet,
  '/erp/buyers': UserCheck,
  '/erp/harvests': ClipboardCheck,
  '/erp/buyer-payments': Banknote,
  '/erp/returns-consignment': RotateCcw,
  '/erp/dayclose': CalendarClock,
  '/erp/cash-bank': Landmark,
  '/erp/expenses': Receipt,
  '/erp/attendance': Clock,
  '/erp/payroll': Banknote,
  '/erp/staff': UserCog,
  '/erp/whatsapp': MessageCircle,
  '/erp/reports': BarChart3,
};

const SECTION_LABEL_KEYS: Record<string, string> = {
  overview: 'nav.section.overview',
  partners: 'nav.section.partners',
  catalog: 'nav.section.catalog',
  procurement: 'nav.section.procurement',
  sales: 'nav.section.sales',
  operations: 'nav.section.operations',
  analytics: 'nav.section.analytics',
};

const SECTION_ORDER = ['overview', 'partners', 'catalog', 'procurement', 'sales', 'operations', 'analytics'];

export const ErpLayout: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { user, logout } = useAuth();
  const { locale, setLocale, t } = useErpI18n();
  const location = useLocation();
  const navigate = useNavigate();

  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [quickQuery, setQuickQuery] = useState('');

  const visibleRoutes = useMemo(() => {
    const q = quickQuery.trim().toLowerCase();
    return ERP_ROUTE_RULES.filter((rule) => {
      if (!canAccessErpRule(user?.role, rule, user?.backendRole, user?.permissions)) return false;
      if (!q) return true;
      const label = t(rule.labelKey).toLowerCase();
      return label.includes(q) || rule.path.toLowerCase().includes(q);
    });
  }, [user?.role, user?.backendRole, user?.permissions, quickQuery, locale]);

  const sections = useMemo(() => {
    return SECTION_ORDER.map((sec) => ({
      section: sec,
      label: t(SECTION_LABEL_KEYS[sec]),
      items: visibleRoutes.filter((r) => r.section === sec),
    })).filter((s) => s.items.length > 0);
  }, [visibleRoutes, locale]);

  const financialAuthorized = isFinancialRole(user?.role, user?.backendRole);
  const canReviewBatchPrices = !!user && canAccessErpRule(user.role, {
    requiredPermissions: ['products:view', 'products:pricing:manage'], requireFinancial: true,
  }, user.backendRole, user.permissions);
  const envHost = BASE_URL.replace(/^https?:\/\//i, '').replace(/\/api$/, '');
  const isLocalHost = envHost.includes('localhost') || envHost.includes('127.0.0.1');
  const apiLabel = isLocalHost ? 'Local API' : envHost.includes('staging') ? 'Staging API' : 'API';
  const matchesRoute = (path: string) => location.pathname === path ||
    (location.pathname.startsWith(`${path}/`) && !(path === '/erp/products' && location.pathname === '/erp/products/review'));
  const currentRule = ERP_ROUTE_RULES.filter(rule => canAccessErpRule(user?.role, rule, user?.backendRole, user?.permissions) && matchesRoute(rule.path))
    .sort((a, b) => b.path.length - a.path.length)[0];

  const renderSidebarBody = (isCollapsed: boolean) => (
    <div className="erp-sidebar flex flex-col h-full text-white select-none">
      {/* Brand Header */}
      <div className={`erp-brand px-4 py-5 border-b border-white/10 flex items-center ${isCollapsed ? 'justify-center' : 'justify-between gap-2'}`}>
        <Link to="/erp/dashboard" className="flex items-center gap-2.5 min-w-0">
          <div className="erp-brand-mark shrink-0">
            <Waves size={23} strokeWidth={2.4} />
          </div>
          {!isCollapsed && (
            <div className="min-w-0">
              <p className="erp-brand-name text-white">{t('brand.name')}</p>
              <p className="text-[11px] text-slate-400">{t('brand.subtitle')}</p>
            </div>
          )}
        </Link>
        {!isCollapsed && (
          <button
            type="button"
            onClick={() => setCollapsed(true)}
            title="Collapse sidebar"
            aria-label="Collapse sidebar"
            className="hidden lg:inline-flex p-1.5 rounded-md text-blue-200 hover:text-white hover:bg-white/10 cursor-pointer"
          >
            <ChevronLeft size={16} />
          </button>
        )}
        {mobileOpen && !isCollapsed && <button type="button" onClick={() => setMobileOpen(false)} aria-label="Close ERP navigation" className="lg:hidden p-2 rounded-md text-slate-300 hover:bg-white/10"><X size={18} /></button>}
      </div>

      {/* Quick Filter */}
      {!isCollapsed && (
        <div className="px-3 pt-3 pb-1">
          <div className="erp-menu-search flex items-center gap-2 px-3 py-2.5 rounded-lg text-sm">
            <Search size={13} className="text-blue-200 shrink-0" />
            <input
              type="text"
              value={quickQuery}
              onChange={(e) => setQuickQuery(e.target.value)}
              placeholder={t('common.search')}
              aria-label="Filter ERP menu"
              className="bg-transparent text-white placeholder-slate-400 outline-none w-full text-xs"
            />
            {quickQuery && (
              <button type="button" onClick={() => setQuickQuery('')} aria-label="Clear menu search" className="text-blue-200 hover:text-white cursor-pointer">
                <X size={12} />
              </button>
            )}
          </div>
        </div>
      )}

      {/* Navigation Sections */}
      <nav className="erp-nav flex-1 overflow-y-auto px-3 py-3 space-y-4" aria-label="Shop ERP Navigation">
        {sections.map((group) => (
          <div key={group.section}>
            {!isCollapsed ? (
              <p className="erp-nav-group">
                {group.label}
              </p>
            ) : (
              <div className="my-1.5 mx-2 h-px bg-white/10" />
            )}
            <div className="space-y-0.5">
              {group.items.map((item) => {
                const Icon = ICON_BY_PATH[item.path] || LayoutDashboard;
                const active = matchesRoute(item.path);
                return (
                  <Link
                    key={item.path}
                    to={item.path}
                    onClick={() => { setMobileOpen(false); setQuickQuery(''); }}
                    title={isCollapsed ? t(item.labelKey) : undefined}
                    aria-current={active ? 'page' : undefined}
                    className={`erp-nav-link ${active ? 'is-active' : ''} ${isCollapsed ? 'justify-center' : ''}`}
                  >
                    <Icon size={17} className="shrink-0" />
                    {!isCollapsed && <span>{t(item.labelKey)}</span>}
                  </Link>
                );
              })}
            </div>
          </div>
        ))}
      </nav>

      {/* Footer Switcher & Logout */}
      <div className="erp-sidebar-footer p-3 border-t border-white/10 space-y-3">
        <Link
          to="/"
          title={t('brand.backToPlatform')}
          className={`erp-platform-link flex items-center gap-2 px-2.5 py-2 rounded-lg text-xs font-semibold text-slate-300 transition ${isCollapsed ? 'justify-center' : ''}`}
        >
          <ArrowLeft size={14} className="shrink-0" />
          {!isCollapsed && <span className="truncate">{t('brand.backToPlatform')}</span>}
        </Link>

        <div className={`flex items-center ${isCollapsed ? 'justify-center' : 'justify-between gap-2'}`}>
          {!isCollapsed && (
            <div className="flex items-center gap-2.5 min-w-0">
              <span className="erp-avatar" aria-hidden="true">{(user?.name || 'Admin').slice(0, 1).toUpperCase()}</span>
              <div className="min-w-0">
              <p className="text-sm font-semibold text-white truncate">{user?.name || 'Admin'}</p>
              <p className="text-[10px] text-blue-200 truncate">
                {user?.role ? ROLE_LABELS[user.role] || user.role : 'Admin'}
              </p>
              </div>
            </div>
          )}
          <button
            type="button"
            onClick={() => {
              clearErpApiCache();
              logout();
              navigate('/login');
            }}
            title="Sign out"
            className="p-1.5 rounded-md text-blue-200 hover:text-white hover:bg-rose-600/30 cursor-pointer"
          >
            <LogOut size={15} />
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <div className="erp-shell flex h-screen overflow-hidden">
      {/* Desktop Collapsible Sidebar */}
      <aside
        className={`hidden lg:flex flex-col shrink-0 transition-all duration-200 relative no-print ${
          collapsed ? 'w-[72px]' : 'w-[268px]'
        }`}
      >
        {renderSidebarBody(collapsed)}
        {collapsed && (
          <button
            type="button"
            onClick={() => setCollapsed(false)}
            title="Expand sidebar"
            className="absolute -right-3 top-14 w-6 h-6 rounded-full bg-white text-blue-900 border border-blue-200 shadow flex items-center justify-center hover:bg-blue-50 cursor-pointer"
          >
            <ChevronRight size={13} />
          </button>
        )}
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex no-print">
          <div className="w-[min(86vw,290px)] h-full shadow-2xl">{renderSidebarBody(false)}</div>
          <button type="button" aria-label="Close navigation drawer" className="flex-1 bg-slate-950/60" onClick={() => setMobileOpen(false)} />
        </div>
      )}

      {/* Main Column */}
      <div className="flex-1 flex flex-col min-w-0 overflow-hidden">
        {/* Top Utility Header */}
        <header className="erp-topbar flex items-center justify-between gap-3 shrink-0 no-print">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              aria-label="Open ERP navigation"
              className="lg:hidden p-2 rounded-md border border-slate-200 text-slate-700 hover:bg-slate-50 cursor-pointer"
            >
              <Menu size={18} />
            </button>
            <div className="erp-location min-w-0">
              <span className="hidden sm:inline text-slate-500">Shop ERP</span>
              <ChevronRight size={14} className="hidden sm:block text-slate-400 shrink-0" />
              <span className="font-semibold truncate">{currentRule ? t(currentRule.labelKey) : 'Workspace'}</span>
            </div>
          </div>

          <div className="flex items-center gap-2 sm:gap-3 shrink-0">
            <span className="erp-api-pill hidden xl:inline-flex" title={envHost}><span className="erp-api-dot" />{apiLabel}</span>
            <span className="hidden lg:inline-flex items-center text-xs text-slate-500 gap-1.5"><CalendarDays size={14} />{formatDateDMY(new Date())} IST</span>
            <span
              className={`hidden md:inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-semibold border ${
                financialAuthorized
                  ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                  : 'bg-slate-100 text-slate-700 border-slate-200'
              }`}
              title={financialAuthorized ? 'Financial costs & profit visible' : t('common.restrictedFinancial')}
            >
              <ShieldCheck size={12} />
              {financialAuthorized ? 'Financial Authorized' : 'Non-Financial Redacted'}
            </span>

            {canReviewBatchPrices && <BatchPriceNotifications key={user?.id} />}
            {/* English / Telugu Toggle */}
            <div className="erp-language flex items-center border border-slate-200 rounded-lg overflow-hidden text-xs font-semibold">
              <span className="px-2 py-1 bg-slate-100 text-slate-600 border-r border-slate-300 flex items-center gap-1">
                <Globe size={12} />
              </span>
              <button
                type="button"
                onClick={() => setLocale('en')}
                aria-pressed={locale === 'en'}
                className={`px-2 py-1 cursor-pointer ${locale === 'en' ? 'bg-blue-700 text-white' : 'bg-white text-slate-700 hover:bg-slate-50'}`}
              >
                EN
              </button>
              <button
                type="button"
                onClick={() => setLocale('te')}
                aria-pressed={locale === 'te'}
                className={`px-2 py-1 cursor-pointer ${locale === 'te' ? 'bg-blue-700 text-white' : 'bg-white text-slate-700 hover:bg-slate-50'}`}
              >
                తెలుగు
              </button>
            </div>
          </div>
        </header>

        {/* Scrollable Content */}
        <main className="erp-main flex-1 min-w-0 overflow-y-auto">
          <div className="erp-content min-w-0">{children}</div>
        </main>
      </div>
    </div>
  );
};
