import { NavLink, useLocation } from 'react-router-dom';
import {
  LayoutDashboard,
  FileText,
  Receipt,
  Building2,
  Landmark,
  BookOpen,
  BarChart3,
  PieChart,
  TrendingUp,
  Scale,
  Users,
  Truck,
  FileSpreadsheet,
  Calculator,
  Settings,
  ChevronDown,
  X,
  CreditCard,
  Radio,
  Database,
  Workflow,
  Bell,
  ShieldCheck,
  UserCog,
  Eye,
  Sparkles,
  CalendarClock,
  PanelLeftClose,
  PanelLeftOpen,
} from 'lucide-react';
import { useState } from 'react';
import clsx from 'clsx';
import { useAuthStore } from '../../store/authStore';
import { useTheme } from '../../hooks/useTheme.jsx';

const menuItems = [
  {
    title: 'Financial Intelligence',
    icon: LayoutDashboard,
    path: '/dashboard',
    section: 'Overview',
  },
  {
    title: 'Data Ingestion',
    icon: Database,
    roles: ['admin', 'accountant'],
    excludeRoles: ['admin'],
    path: '/ingestion',
    section: 'Operations',
  },
  {
    title: 'Tally Connect',
    icon: Workflow,
    excludeRoles: ['admin'],
    path: '/tally',
    section: 'Operations',
  },
  {
    title: 'Invoices',
    icon: FileText,
    path: '/invoices',
    excludeRoles: ['admin'],
    section: 'Operations',
  },
  {
    title: 'Expenses',
    icon: Receipt,
    path: '/expenses',
    excludeRoles: ['admin'],
    section: 'Operations',
    children: [
      { title: 'All Expenses', path: '/expenses' },
      { title: 'Approval Queue', path: '/expenses/approval', roles: ['admin', 'accountant'] },
    ],
  },
  {
    title: 'Accounting',
    icon: Landmark,
    roles: ['admin', 'accountant'],
    excludeRoles: ['admin'],
    section: 'Accounting',
    children: [
      { title: 'Chart of Accounts', path: '/accounts' },
      { title: 'Journal Entries', path: '/journal-entries' },
      { title: 'Ledger Integrity', path: '/ledger-integrity' },
    ],
  },
  {
    title: 'Reports',
    icon: BarChart3,
    excludeRoles: ['admin'],
    section: 'Accounting',
    children: [
      { title: 'Profit & Loss', path: '/reports/profit-loss', icon: TrendingUp },
      { title: 'Balance Sheet', path: '/reports/balance-sheet', icon: Scale },
      { title: 'Cash Flow', path: '/reports/cash-flow', icon: PieChart },
      { title: 'Trial Balance', path: '/reports/trial-balance', icon: BookOpen },
      { title: 'Aged Receivables', path: '/reports/aged-receivables', icon: Users },
      { title: 'Aged Payables', path: '/reports/aged-payables', icon: Truck },
      { title: 'Upcoming Payments', path: '/reports/upcoming-payments', icon: CalendarClock },
    ],
  },
  {
    title: 'GST',
    icon: FileSpreadsheet,
    excludeRoles: ['admin'],
    path: '/gst',
    section: 'Compliance',
  },
  {
    title: 'TDS',
    icon: Calculator,
    excludeRoles: ['admin'],
    path: '/tds',
    section: 'Compliance',
  },
  {
    title: 'Signals',
    icon: Radio,
    excludeRoles: ['admin'],
    path: '/signals',
    roles: ['admin', 'accountant'],
    section: 'Compliance',
    pulse: true,
  },
  {
    title: 'Statements',
    icon: CreditCard,
    excludeRoles: ['admin'],
    path: '/statements',
    section: 'Records',
    children: [
      { title: 'All Statements', path: '/statements' },
      { title: 'Upload Statement', path: '/statements/upload' },
    ],
  },
  {
    title: 'Notifications',
    icon: Bell,
    path: '/notifications',
    section: 'Records',
  },
  {
    title: 'Settings',
    icon: Settings,
    roles: ['admin'],
    section: 'Settings',
    children: [
      { title: 'Company', path: '/settings/company', excludeRoles: ['admin'] },
      { title: 'Users', path: '/settings/users' },
    ],
  },
];

const SECTION_ORDER = ['Overview', 'Operations', 'Accounting', 'Compliance', 'Records', 'Settings'];

const ROLE_META = {
  admin: { label: 'Super Admin', icon: ShieldCheck, tone: 'text-rose-400 bg-rose-500/10 border-rose-500/20' },
  sub_admin: { label: 'Admin', icon: ShieldCheck, tone: 'text-amber-400 bg-amber-500/10 border-amber-500/20' },
  accountant: { label: 'Accountant', icon: Calculator, tone: 'text-primary bg-primary/10 border-primary/20' },
  viewer: { label: 'Viewer', icon: Eye, tone: 'text-cyan-400 bg-cyan-500/10 border-cyan-500/20' },
  user: { label: 'User', icon: Users, tone: 'text-muted-foreground bg-muted border-border' },
};

const Sidebar = ({ isOpen, mobileOpen, onMobileClose, onToggle }) => {
  const location = useLocation();
  const { user } = useAuthStore();
  const { isDarkMode } = useTheme();
  const [expandedMenus, setExpandedMenus] = useState(['Accounting', 'Reports']);

  const toggleMenu = (title) => {
    setExpandedMenus((prev) =>
      prev.includes(title) ? prev.filter((t) => t !== title) : [...prev, title]
    );
  };

  const isParentActive = (children) =>
    children?.some(
      (child) =>
        location.pathname === child.path || location.pathname.startsWith(`${child.path}/`)
    );

  const isSuperAdmin = user?.role === 'admin' && !user?.companyId;

  const hasAccess = (item) => {
    const rawRoles = user?.roles || (user?.role ? [user.role] : []);
    if (item.excludeRoles && rawRoles.some((r) => item.excludeRoles.includes(r))) {
      return false;
    }
    let userRoles = rawRoles;
    if (userRoles.includes('sub_admin')) {
      userRoles = [...new Set([...userRoles, 'admin', 'accountant'])];
    }
    if (!item.roles || item.roles.length === 0) return true;
    return item.roles.some((r) => userRoles.includes(r));
  };

  const filteredMenuItems = menuItems.filter(hasAccess).map((item) => {
    let relabeled =
      isSuperAdmin && item.path === '/dashboard' ? { ...item, title: 'Platform' } : item;
    if (relabeled.children) {
      relabeled = { ...relabeled, children: relabeled.children.filter(hasAccess) };
    }
    return relabeled;
  });

  const displayName = user?.name || user?.email?.split('@')[0] || 'User';
  const displayRole = user?.role || user?.roles?.[0] || 'user';
  const meta = ROLE_META[displayRole] || ROLE_META.user;
  const RoleIcon = meta.icon;
  const companyName = user?.companyName || user?.company?.name || (isSuperAdmin ? 'ARTHA Platform' : 'Workspace');
  const displayInitial = displayName.charAt(0).toUpperCase();

  const sections = SECTION_ORDER.map((section) => ({
    section,
    items: filteredMenuItems.filter((item) => item.section === section),
  })).filter((s) => s.items.length > 0);

  const renderNav = (isMobile = false) => {
    const expanded = isOpen || isMobile;

    return (
      <nav className="flex-1 space-y-4 overflow-y-auto overflow-x-hidden px-3 py-4 no-scrollbar">
        {sections.map(({ section, items }) => (
          <div key={section}>
            {expanded ? (
              <p className="mb-1.5 px-2.5 text-[9px] font-bold uppercase tracking-[0.2em] text-muted-foreground/70">
                {section}
              </p>
            ) : (
              <div className="mx-auto mb-2 h-px w-6 bg-border/70" />
            )}

            <div className="space-y-0.5">
              {items.map((item) =>
                item.children ? (
                  <div key={item.title}>
                    <button
                      onClick={() => toggleMenu(item.title)}
                      title={!expanded ? item.title : undefined}
                      className={clsx(
                        'sidebar-link group flex w-full items-center gap-3 rounded-xl px-2.5 py-2.5 text-sm font-medium',
                        isParentActive(item.children)
                          ? 'text-primary'
                          : 'text-sidebar-foreground/75 hover:text-sidebar-foreground',
                        !expanded && 'justify-center'
                      )}
                    >
                      <item.icon className="h-[18px] w-[18px] flex-none" />
                      {expanded && (
                        <>
                          <span className="flex-1 truncate text-left">{item.title}</span>
                          <ChevronDown
                            className={clsx(
                              'h-3.5 w-3.5 text-muted-foreground/70 transition-transform duration-300',
                              expandedMenus.includes(item.title) && 'rotate-180'
                            )}
                          />
                        </>
                      )}
                    </button>
                    {expanded && expandedMenus.includes(item.title) && (
                      <div className="mb-1 ml-[1.35rem] mt-0.5 space-y-0.5 border-l border-border/60 pl-3">
                        {item.children.map((child) => (
                          <NavLink
                            key={child.path}
                            to={child.path}
                            end={child.path === '/expenses' || child.path === '/statements'}
                            onClick={isMobile ? onMobileClose : undefined}
                            className={({ isActive }) =>
                              clsx(
                                'flex items-center gap-2 rounded-lg px-2.5 py-1.5 text-[13px] transition-all duration-200',
                                isActive
                                  ? 'bg-primary/10 font-semibold text-primary'
                                  : 'text-sidebar-foreground/60 hover:bg-sidebar-accent hover:text-sidebar-foreground'
                              )
                            }
                          >
                            {child.icon && <child.icon className="h-3.5 w-3.5" />}
                            <span className="truncate">{child.title}</span>
                          </NavLink>
                        ))}
                      </div>
                    )}
                  </div>
                ) : (
                  <NavLink
                    key={item.path}
                    to={item.path}
                    end={item.path === '/dashboard'}
                    onClick={isMobile ? onMobileClose : undefined}
                    title={!expanded ? item.title : undefined}
                    className={({ isActive }) =>
                      clsx(
                        'sidebar-link group flex items-center gap-3 rounded-xl px-2.5 py-2.5 text-sm font-medium',
                        isActive
                          ? 'sidebar-link--active font-semibold'
                          : 'text-sidebar-foreground/75 hover:text-sidebar-foreground',
                        !expanded && 'justify-center'
                      )
                    }
                  >
                    {({ isActive }) => (
                      <>
                        <span
                          className={clsx(
                            'relative flex h-7 w-7 flex-none items-center justify-center rounded-lg transition-all duration-300',
                            isActive
                              ? 'bg-primary/15 text-primary shadow-sm'
                              : 'text-muted-foreground group-hover:text-primary'
                          )}
                        >
                          <item.icon className="h-[18px] w-[18px]" />
                          {item.pulse && (
                            <span className="absolute -right-0.5 -top-0.5 flex h-1.5 w-1.5">
                              <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-accent opacity-75" />
                              <span className="relative inline-flex h-1.5 w-1.5 rounded-full bg-accent" />
                            </span>
                          )}
                        </span>
                        {expanded && (
                          <>
                            <span className="flex-1 truncate text-left">{item.title}</span>
                            {isActive && (
                              <span className="h-1.5 w-1.5 flex-none rounded-full bg-primary shadow-[0_0_8px_hsl(var(--primary)/0.8)]" />
                            )}
                          </>
                        )}
                      </>
                    )}
                  </NavLink>
                )
              )}
            </div>
          </div>
        ))}

        {expanded && (
          <div className="relative mt-2 overflow-hidden rounded-xl border border-primary/20 bg-gradient-to-br from-primary/10 via-card to-secondary/10 p-3">
            <div className="pointer-events-none absolute -right-6 -top-6 h-16 w-16 rounded-full bg-primary/15 blur-xl" />
            <div className="relative flex items-center gap-2">
              <Sparkles className="h-3.5 w-3.5 text-accent" />
              <p className="text-[11px] font-bold uppercase tracking-wider text-foreground">Artha Intelligence</p>
            </div>
            <p className="relative mt-1 text-[11px] leading-relaxed text-muted-foreground">
              Signals, GST and ledger health are watching your books 24×7.
            </p>
            <NavLink
              to="/signals"
              className="relative mt-2 inline-flex items-center gap-1 text-[11px] font-semibold text-primary hover:gap-2 transition-all"
            >
              View live signals →
            </NavLink>
          </div>
        )}
      </nav>
    );
  };

  const renderBrand = (isMobile = false) => (
    <div className="flex h-[4.25rem] flex-none items-center justify-between border-b border-sidebar-border/70 px-3">
      <div className={clsx('flex items-center gap-2.5', !isOpen && !isMobile && 'mx-auto')}>
        <div className="relative">
          <span className="absolute inset-0 rounded-xl bg-primary/40 blur-md" />
          <div className="relative flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-primary via-primary to-secondary shadow-lg shadow-primary/30">
            <Building2 className="h-[18px] w-[18px] text-primary-foreground" />
          </div>
        </div>
        {(isOpen || isMobile) && (
          <div className="min-w-0">
            <span className="block font-display text-[17px] font-bold leading-none tracking-tight text-sidebar-foreground">
              ARTHA
            </span>
            <span className="mt-1 block text-[9px] font-semibold uppercase tracking-[0.22em] text-muted-foreground">
              Finance OS
            </span>
          </div>
        )}
      </div>
      {isMobile && (
        <button
          onClick={onMobileClose}
          className="pressable flex h-8 w-8 items-center justify-center rounded-lg text-muted-foreground hover:bg-sidebar-accent hover:text-foreground"
          aria-label="Close menu"
        >
          <X className="h-4 w-4" />
        </button>
      )}
    </div>
  );

  const renderFooter = (isMobile = false) => {
    const expanded = isOpen || isMobile;
    return (
      <div className="flex-none border-t border-sidebar-border/70 p-3">
        {expanded ? (
          <div className="rounded-xl border border-border/60 bg-card/50 p-2.5 backdrop-blur-sm">
            <div className="flex items-center gap-2.5">
              <div className="relative">
                <div className="flex h-9 w-9 items-center justify-center rounded-full bg-gradient-to-br from-primary to-secondary text-sm font-bold text-primary-foreground shadow-md shadow-primary/25">
                  {displayInitial}
                </div>
                <span className="absolute -bottom-0.5 -right-0.5 h-2.5 w-2.5 rounded-full border-2 border-card bg-success" />
              </div>
              <div className="min-w-0 flex-1">
                <p className="truncate text-xs font-semibold text-foreground">{displayName}</p>
                <p className="flex items-center gap-1 truncate text-[10px] text-muted-foreground">
                  <RoleIcon className="h-2.5 w-2.5" />
                  {meta.label} · {companyName}
                </p>
              </div>
              <button
                onClick={onToggle}
                className="pressable hidden h-7 w-7 items-center justify-center rounded-lg text-muted-foreground hover:bg-muted hover:text-foreground lg:flex"
                title="Collapse sidebar"
                aria-label="Collapse sidebar"
              >
                <PanelLeftClose className="h-3.5 w-3.5" />
              </button>
            </div>
            <div className="mt-2 flex items-center gap-1.5 rounded-lg bg-success/10 px-2 py-1.5">
              <ShieldCheck className="h-3 w-3 text-success" />
              <span className="text-[10px] font-medium text-success">Ledger secured · HMAC chain</span>
            </div>
          </div>
        ) : (
          <div className="flex flex-col items-center gap-2">
            <div className="flex h-9 w-9 items-center justify-center rounded-full bg-gradient-to-br from-primary to-secondary text-sm font-bold text-primary-foreground">
              {displayInitial}
            </div>
            <button
              onClick={onToggle}
              className="pressable flex h-7 w-7 items-center justify-center rounded-lg text-muted-foreground hover:bg-sidebar-accent hover:text-foreground"
              title="Expand sidebar"
              aria-label="Expand sidebar"
            >
              <PanelLeftOpen className="h-3.5 w-3.5" />
            </button>
          </div>
        )}
      </div>
    );
  };

  return (
    <>
      {/* Desktop Sidebar */}
      <aside
        className={clsx(
          'fixed left-0 top-0 z-50 hidden h-screen p-3 transition-all duration-300 ease-out lg:block',
          isOpen ? 'w-[17.5rem]' : 'w-[5.75rem]'
        )}
      >
        <div
          className={clsx(
            'nav-rail flex h-full flex-col overflow-hidden rounded-2xl border border-sidebar-border/80 shadow-[0_24px_60px_-32px_hsl(222_40%_10%/0.35)]',
            isDarkMode && 'backdrop-blur-xl'
          )}
        >
          {renderBrand(false)}
          {renderNav(false)}
          {renderFooter(false)}
        </div>
      </aside>

      {/* Mobile Sidebar */}
      <aside
        className={clsx(
          'fixed left-0 top-0 z-50 h-screen w-[17.5rem] p-2.5 transition-transform duration-300 ease-out lg:hidden',
          mobileOpen ? 'translate-x-0' : '-translate-x-full'
        )}
      >
        <div className="nav-rail flex h-full flex-col overflow-hidden rounded-2xl border border-sidebar-border/80 shadow-2xl">
          {renderBrand(true)}
          {renderNav(true)}
          {renderFooter(true)}
        </div>
      </aside>
    </>
  );
};

export default Sidebar;
