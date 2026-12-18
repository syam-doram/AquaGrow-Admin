import React, { useMemo, useState } from 'react';
import {
  ArrowLeft,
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
  const envHost = BASE_URL.replace(/^https?:\/\//i, '').replace(/\/api$/, '');
  const isLocalHost = envHost.includes('localhost') || envHost.includes('127.0.0.1');

  const renderSidebarBody = (isCollapsed: boolean) => (
    <div className="flex flex-col h-full bg-[#132968] text-white select-none">
      {/* Brand Header */}
      <div className={`px-4 py-4 border-b border-white/10 flex items-center ${isCollapsed ? 'justify-center' : 'justify-between gap-2'}`}>
        <Link to="/erp/dashboard" className="flex items-center gap-2.5 min-w-0">
          <div className="w-9 h-9 rounded-lg bg-white text-blue-900 font-black flex items-center justify-center shadow shrink-0 text-sm">
            KA
          </div>
          {!isCollapsed && (
            <div className="min-w-0">
              <p className="text-sm font-extrabold tracking-tight text-white truncate">{t('brand.name')}</p>
              <p className="text-[10px] text-blue-200 truncate">{t('brand.subtitle')}</p>
            </div>
          )}
        </Link>
        {!isCollapsed && (
          <button
            type="button"
            onClick={() => setCollapsed(true)}
            title="Collapse sidebar"
            className="hidden lg:inline-flex p-1.5 rounded-md text-blue-200 hover:text-white hover:bg-white/10 cursor-pointer"
          >
            <ChevronLeft size={16} />
          </button>
        )}
      </div>

      {/* Quick Filter */}
      {!isCollapsed && (
        <div className="px-3 pt-3 pb-1">
          <div className="flex items-center gap-2 px-2.5 py-1.5 rounded-md bg-white/10 border border-white/10 text-xs">
            <Search size={13} className="text-blue-200 shrink-0" />
            <input
              type="text"
              value={quickQuery}
              onChange={(e) => setQuickQuery(e.target.value)}
              placeholder={t('common.search')}
              aria-label="Filter ERP menu"
              className="bg-transparent text-white placeholder-blue-200/70 outline-none w-full text-xs"
            />
            {quickQuery && (
              <button type="button" onClick={() => setQuickQuery('')} className="text-blue-200 hover:text-white cursor-pointer">
                <X size={12} />
              </button>
            )}
          </div>
        </div>
      )}

      {/* Navigation Sections */}
      <nav className="flex-1 overflow-y-auto px-2.5 py-2 space-y-3" aria-label="Shop ERP Navigation">
        {sections.map((group) => (
          <div key={group.section}>
            {!isCollapsed ? (
              <p className="px-2.5 pb-1 text-[10px] font-bold uppercase tracking-wider text-blue-300/80">
                {group.label}
              </p>
            ) : (
              <div className="my-1.5 mx-2 h-px bg-white/10" />
            )}
            <div className="space-y-0.5">
              {group.items.map((item) => {
                const Icon = ICON_BY_PATH[item.path] || LayoutDashboard;
                const active =
                  location.pathname === item.path ||
                  (item.path !== '/erp/products' && location.pathname.startsWith(`${item.path}/`)) ||
                  (item.path === '/erp/products' &&
                    location.pathname.startsWith('/erp/products/') &&
                    location.pathname !== '/erp/products/review');
                return (
                  <Link
                    key={item.path}
                    to={item.path}
                    onClick={() => setMobileOpen(false)}
                    title={isCollapsed ? t(item.labelKey) : undefined}
                    className={`flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-[13px] transition ${
                      active
                        ? 'bg-white text-blue-950 font-bold shadow-sm'
                        : 'text-blue-100 hover:bg-white/10 hover:text-white font-medium'
                    } ${isCollapsed ? 'justify-center' : ''}`}
                  >
                    <Icon size={16} className={`shrink-0 ${active ? 'text-blue-700' : 'text-blue-200'}`} />
                    {!isCollapsed && <span className="truncate">{t(item.labelKey)}</span>}
                  </Link>
                );
              })}
            </div>
          </div>
        ))}
      </nav>

      {/* Footer Switcher & Logout */}
      <div className="p-3 border-t border-white/10 space-y-2 bg-[#0f2156]">
        <Link
          to="/"
          title={t('brand.backToPlatform')}
          className={`flex items-center gap-2 px-2.5 py-2 rounded-lg bg-blue-800/60 hover:bg-blue-700/80 text-xs font-semibold text-blue-100 transition ${isCollapsed ? 'justify-center' : ''}`}
        >
          <ArrowLeft size={14} className="shrink-0" />
          {!isCollapsed && <span className="truncate">{t('brand.backToPlatform')}</span>}
        </Link>

        <div className={`flex items-center ${isCollapsed ? 'justify-center' : 'justify-between gap-2'}`}>
          {!isCollapsed && (
            <div className="min-w-0">
              <p className="text-xs font-bold text-white truncate">{user?.name || 'Admin'}</p>
              <p className="text-[10px] text-blue-200 truncate">
                {user?.role ? ROLE_LABELS[user.role] || user.role : 'Admin'}
              </p>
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
          collapsed ? 'w-16' : 'w-64'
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
          <div className="w-72 h-full shadow-2xl">{renderSidebarBody(false)}</div>
          <div className="flex-1 bg-slate-900/50" onClick={() => setMobileOpen(false)} />
        </div>
      )}

      {/* Main Column */}
      <div className="flex-1 flex flex-col min-w-0 overflow-hidden">
        {/* Top Utility Header */}
        <header className="h-14 bg-white border-b border-slate-200 px-4 lg:px-6 flex items-center justify-between gap-3 shrink-0 no-print">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              aria-label="Open ERP navigation"
              className="lg:hidden p-2 rounded-md border border-slate-200 text-slate-700 hover:bg-slate-50 cursor-pointer"
            >
              <Menu size={18} />
            </button>
            <div className="hidden sm:flex items-center gap-2 text-xs text-slate-600">
              <span className="px-2 py-0.5 rounded bg-blue-50 text-blue-800 border border-blue-200 font-bold">
                {t('common.istDate')}: {formatDateDMY(new Date())}
              </span>
              <span className={`px-2 py-0.5 rounded border font-semibold ${
                isLocalHost
                  ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                  : 'bg-amber-50 text-amber-800 border-amber-200'
              }`}>
                {isLocalHost ? 'LOCAL STAGING API' : 'RENDER STAGING API'} · {envHost}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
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

            {/* English / Telugu Toggle */}
            <div className="flex items-center border border-slate-300 rounded-md overflow-hidden text-xs font-semibold">
              <span className="px-2 py-1 bg-slate-100 text-slate-600 border-r border-slate-300 flex items-center gap-1">
                <Globe size={12} />
              </span>
              <button
                type="button"
                onClick={() => setLocale('en')}
                className={`px-2 py-1 cursor-pointer ${locale === 'en' ? 'bg-blue-700 text-white' : 'bg-white text-slate-700 hover:bg-slate-50'}`}
              >
                EN
              </button>
              <button
                type="button"
                onClick={() => setLocale('te')}
                className={`px-2 py-1 cursor-pointer ${locale === 'te' ? 'bg-blue-700 text-white' : 'bg-white text-slate-700 hover:bg-slate-50'}`}
              >
                తెలుగు
              </button>
            </div>
          </div>
        </header>

        {/* Scrollable Content */}
        <main className="flex-1 overflow-y-auto p-4 lg:p-6">
          <div className="max-w-[1440px] mx-auto">{children}</div>
        </main>
      </div>
    </div>
  );
};
