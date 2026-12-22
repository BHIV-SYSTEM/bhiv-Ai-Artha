import { useState, useEffect, useCallback } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import {
  Menu,
  Search,
  Bell,
  ChevronDown,
  User,
  Settings,
  LogOut,
  HelpCircle,
  Shield,
  Calculator,
  Eye,
  CheckCheck,
  Database,
  FileText,
  BarChart3,
  Command,
  Plus,
  Sparkles,
  CalendarDays,
  CalendarClock,
  ShieldCheck,
  UserCog,
} from 'lucide-react';
import { useAuthStore } from '../../store/authStore';
import { useCan } from '../../utils/permissions';
import { notificationService } from '../../services/index';
import { ThemeDropdown } from '../common/ThemeToggle';
import { Modal } from '../common';
import CommandPalette from './CommandPalette';
import clsx from 'clsx';
import { formatDistanceToNow } from 'date-fns';

const ONBOARDING_STEPS = [
  {
    icon: Database,
    title: '1. Bring your data in',
    body: 'Tally Connect pulls ledgers from Tally automatically. Smart Upload reads invoices/receipts from PDFs and images. Data Ingestion imports Tally/Zoho/Busy files.',
    path: '/ingestion',
    cta: 'Open Data Ingestion',
  },
  {
    icon: FileText,
    title: '2. Invoice & expense',
    body: 'Create an invoice or expense — sending/approving it posts a balanced journal entry automatically, with GST calculated line by line.',
    path: '/invoices',
    cta: 'Go to Invoices',
  },
  {
    icon: Shield,
    title: '3. Ledger stays tamper-proof',
    body: 'Every posting joins an HMAC hash chain. Ledger Integrity verifies the whole chain entry by entry whenever you want proof.',
    path: '/ledger-integrity',
    cta: 'Check integrity',
  },
  {
    icon: Calculator,
    title: '4. GST & TDS compliance',
    body: 'GSTR-1/GSTR-3B packets and TDS tracking (deduct → deposit → file) are generated from the same ledger — no re-entry.',
    path: '/gst',
    cta: 'Open GST',
  },
  {
    icon: BarChart3,
    title: '5. Money flow',
    body: 'Bank statements auto-reconcile against invoices, expenses and the ledger; unmatched transactions raise review alerts.',
    path: '/statements',
    cta: 'Open Statements',
  },
  {
    icon: Bell,
    title: '6. Decide with reports & signals',
    body: 'Dashboard KPIs, P&L / Balance Sheet / Cash Flow and compliance Signals (cash-flow dips, overdue invoices) tell you what needs attention.',
    path: '/dashboard',
    cta: 'Back to Dashboard',
  },
];

const roleConfig = {
  admin: { label: 'Super Admin', color: 'border-rose-500/25 bg-rose-500/10 text-rose-500', icon: Shield },
  sub_admin: { label: 'Admin', color: 'border-amber-500/25 bg-amber-500/10 text-amber-600', icon: Shield },
  accountant: { label: 'Accountant', color: 'border-primary/25 bg-primary/10 text-primary', icon: Calculator },
  viewer: { label: 'Viewer', color: 'border-cyan-500/25 bg-cyan-500/10 text-cyan-600', icon: Eye },
  user: { label: 'User', color: 'border-border bg-muted text-muted-foreground', icon: User },
};

const typeColors = {
  info: 'text-info',
  success: 'text-success',
  warning: 'text-warning',
  error: 'text-destructive',
  location: 'text-secondary',
  payment: 'text-success',
  overdue: 'text-orange-500',
  system: 'text-muted-foreground',
};

const ROUTE_META = [
  { match: '/dashboard', title: 'Financial Intelligence', eyebrow: 'Overview' },
  { match: '/ingestion', title: 'Data Ingestion', eyebrow: 'Workspace' },
  { match: '/tally', title: 'Tally Connect', eyebrow: 'Workspace' },
  { match: '/invoices/new', title: 'New Invoice', eyebrow: 'Invoices' },
  { match: '/invoices', title: 'Invoices', eyebrow: 'Operations' },
  { match: '/expenses/new', title: 'New Expense', eyebrow: 'Expenses' },
  { match: '/expenses/approval', title: 'Approval Queue', eyebrow: 'Expenses' },
  { match: '/expenses', title: 'Expenses', eyebrow: 'Operations' },
  { match: '/accounts', title: 'Chart of Accounts', eyebrow: 'Accounting' },
  { match: '/journal-entries/new', title: 'New Journal Entry', eyebrow: 'Accounting' },
  { match: '/journal-entries', title: 'Journal Entries', eyebrow: 'Accounting' },
  { match: '/ledger-integrity', title: 'Ledger Integrity', eyebrow: 'Accounting' },
  { match: '/reports/profit-loss', title: 'Profit & Loss', eyebrow: 'Reports' },
  { match: '/reports/balance-sheet', title: 'Balance Sheet', eyebrow: 'Reports' },
  { match: '/reports/cash-flow', title: 'Cash Flow', eyebrow: 'Reports' },
  { match: '/reports/trial-balance', title: 'Trial Balance', eyebrow: 'Reports' },
  { match: '/reports/aged-receivables', title: 'Aged Receivables', eyebrow: 'Reports' },
  { match: '/reports/aged-payables', title: 'Aged Payables', eyebrow: 'Reports' },
  { match: '/reports/upcoming-payments', title: 'Upcoming Payments', eyebrow: 'Reports' },
  { match: '/gst', title: 'GST', eyebrow: 'Compliance' },
  { match: '/tds', title: 'TDS', eyebrow: 'Compliance' },
  { match: '/signals', title: 'Signals', eyebrow: 'Compliance' },
  { match: '/statements/upload', title: 'Upload Statement', eyebrow: 'Records' },
  { match: '/statements', title: 'Statements', eyebrow: 'Records' },
  { match: '/notifications', title: 'Notifications', eyebrow: 'Records' },
  { match: '/settings/company', title: 'Company Settings', eyebrow: 'Settings' },
  { match: '/settings/users', title: 'User Management', eyebrow: 'Settings' },
];

const Navbar = ({ onToggleSidebar, onMobileMenuClick }) => {
  const navigate = useNavigate();
  const location = useLocation();
  const { user, logout } = useAuthStore();
  const can = useCan();
  const [showUserMenu, setShowUserMenu] = useState(false);
  const [showNotifications, setShowNotifications] = useState(false);
  const [showCommand, setShowCommand] = useState(false);
  const [notifications, setNotifications] = useState([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [showHelp, setShowHelp] = useState(false);

  useEffect(() => {
    if (!user) return;
    try {
      if (localStorage.getItem('artha_onboarding_seen') !== '1') {
        setShowHelp(true);
        localStorage.setItem('artha_onboarding_seen', '1');
      }
    } catch {
      /* localStorage unavailable — just skip the auto-open */
    }
  }, [user]);

  // Global ⌘K / Ctrl+K command palette
  useEffect(() => {
    const handler = (event) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        setShowCommand((prev) => !prev);
      }
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, []);

  const openHelpStep = (path) => {
    setShowHelp(false);
    navigate(path);
  };

  const displayName = user?.name || user?.email?.split('@')[0] || 'User';
  const displayRole = user?.role || user?.roles?.[0] || 'user';
  const displayInitial = displayName.charAt(0).toUpperCase();
  const role = roleConfig[displayRole] || roleConfig.user;
  const RoleIcon = role.icon;
  const isSuperAdmin = user?.role === 'admin' && !user?.companyId;

  const currentMeta =
    ROUTE_META.find((entry) => location.pathname === entry.match) ||
    ROUTE_META.find((entry) => location.pathname.startsWith(`${entry.match}/`)) ||
    { title: 'Artha', eyebrow: 'Workspace' };

  const fetchNotifications = useCallback(async () => {
    try {
      const [notifRes, countRes] = await Promise.all([
        notificationService.getAll({ limit: 10, unreadOnly: false }),
        notificationService.getUnreadCount(),
      ]);
      setNotifications(Array.isArray(notifRes.data?.notifications) ? notifRes.data.notifications : Array.isArray(notifRes.data?.data) ? notifRes.data.data : []);
      setUnreadCount(countRes.data?.data?.count || countRes.data?.count || 0);
    } catch (err) {
      console.error('Failed to fetch notifications:', err);
    }
  }, []);

  useEffect(() => {
    if (user) {
      fetchNotifications();
      const interval = setInterval(fetchNotifications, 60000);
      return () => clearInterval(interval);
    }
  }, [fetchNotifications, user]);

  const handleMarkRead = async (id) => {
    try {
      await notificationService.markRead(id);
      setNotifications((prev) => prev.map((n) => (n._id === id ? { ...n, isRead: true } : n)));
      setUnreadCount((prev) => Math.max(0, prev - 1));
    } catch (err) {
      console.error('Failed to mark notification read:', err);
    }
  };

  const handleNotificationClick = async (notif) => {
    if (!notif.isRead) await handleMarkRead(notif._id);
    if (notif.link) {
      setShowNotifications(false);
      navigate(notif.link);
    }
  };

  const handleMarkAllRead = async () => {
    try {
      await notificationService.markAllRead();
      setNotifications((prev) => prev.map((n) => ({ ...n, isRead: true })));
      setUnreadCount(0);
    } catch (err) {
      console.error('Failed to mark all read:', err);
    }
  };

  const handleLogout = () => {
    logout();
  };

  const formatTime = (dateStr) => {
    if (!dateStr) return '';
    try {
      return formatDistanceToNow(new Date(dateStr), { addSuffix: true });
    } catch {
      return dateStr;
    }
  };

  return (
    <>
      <header className="nav-glass sticky top-0 z-30 h-[4.25rem] transition-all duration-300">
        <div className="mx-auto flex h-full max-w-[1480px] items-center justify-between gap-3 px-3 sm:px-5 lg:px-7">
          {/* Left */}
          <div className="flex min-w-0 items-center gap-2 sm:gap-3">
            <button
              onClick={onMobileMenuClick}
              className="pressable flex h-10 w-10 items-center justify-center rounded-xl border border-border/60 bg-card/60 text-muted-foreground hover:border-primary/30 hover:text-primary lg:hidden"
              aria-label="Open menu"
            >
              <Menu className="h-5 w-5" />
            </button>
            <button
              onClick={onToggleSidebar}
              className="pressable hidden h-10 w-10 items-center justify-center rounded-xl border border-border/60 bg-card/60 text-muted-foreground hover:border-primary/30 hover:text-primary lg:flex"
              aria-label="Toggle sidebar"
            >
              <Menu className="h-5 w-5" />
            </button>

            <div className="hidden min-w-0 md:block">
              <p className="text-[10px] font-bold uppercase tracking-[0.18em] text-muted-foreground/80">
                {currentMeta.eyebrow}
              </p>
              <h2 className="truncate font-display text-[15px] font-semibold leading-tight text-foreground">
                {isSuperAdmin && currentMeta.title === 'Financial Intelligence' ? 'Platform Overview' : currentMeta.title}
              </h2>
            </div>

            <button
              onClick={() => setShowCommand(true)}
              className="group hidden h-10 w-64 items-center gap-2.5 rounded-xl border border-border/60 bg-card/50 px-3 text-sm text-muted-foreground backdrop-blur-xl transition-all duration-300 hover:border-primary/30 hover:bg-card hover:shadow-lg hover:shadow-primary/10 xl:flex"
            >
              <Search className="h-4 w-4 text-muted-foreground transition-colors group-hover:text-primary" />
              <span className="flex-1 text-left">Search anything…</span>
              <kbd className="inline-flex items-center gap-0.5 rounded-md border border-border/70 bg-muted/60 px-1.5 py-0.5 text-[10px] font-semibold">
                <Command className="h-2.5 w-2.5" />K
              </kbd>
            </button>

            <button
              onClick={() => setShowCommand(true)}
              className="pressable flex h-10 w-10 items-center justify-center rounded-xl border border-border/60 bg-card/60 text-muted-foreground hover:border-primary/30 hover:text-primary xl:hidden"
              aria-label="Search"
            >
              <Search className="h-[18px] w-[18px]" />
            </button>
          </div>

          {/* Right */}
          <div className="flex items-center gap-1.5 sm:gap-2">
            <div className="hidden items-center gap-2 rounded-xl border border-border/50 bg-card/40 px-3 py-1.5 lg:flex">
              <span className="relative flex h-2 w-2">
                <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-success opacity-60" />
                <span className="relative inline-flex h-2 w-2 rounded-full bg-success" />
              </span>
              <span className="text-[11px] font-semibold text-muted-foreground">Ledger live</span>
            </div>

            {can(['admin', 'accountant']) && !isSuperAdmin && (
              <button
                onClick={() => navigate('/invoices/new')}
                className="pressable hidden h-10 items-center gap-2 rounded-xl border border-primary/25 bg-primary/10 px-3 text-xs font-semibold text-primary transition-all hover:bg-primary/15 sm:flex"
              >
                <Plus className="h-3.5 w-3.5" />
                New
              </button>
            )}

            <ThemeDropdown />

            {/* Notifications */}
            <div className="relative">
              <button
                onClick={() => setShowNotifications(!showNotifications)}
                className="pressable relative flex h-10 w-10 items-center justify-center rounded-xl border border-border/60 bg-card/60 text-muted-foreground hover:border-primary/30 hover:text-primary"
                aria-label="Notifications"
              >
                <Bell className="h-[18px] w-[18px]" />
                {unreadCount > 0 && (
                  <span className="absolute -right-1 -top-1 flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-destructive px-1 text-[10px] font-bold text-white shadow-lg shadow-destructive/40">
                    {unreadCount > 99 ? '99+' : unreadCount}
                  </span>
                )}
              </button>

              {showNotifications && (
                <>
                  <div className="fixed inset-0 z-10" onClick={() => setShowNotifications(false)} />
                  <div className="absolute right-0 z-20 mt-2 w-[22rem] max-w-[calc(100vw-1.5rem)] overflow-hidden rounded-2xl border border-border/60 bg-card/95 shadow-2xl backdrop-blur-2xl animate-scale-in sm:w-96">
                    <div className="flex items-center justify-between border-b border-border/50 px-4 py-3">
                      <div className="flex items-center gap-2">
                        <span className="icon-tile h-8 w-8 rounded-lg">
                          <Bell className="h-4 w-4" />
                        </span>
                        <div>
                          <h3 className="font-display text-sm font-semibold text-foreground">Notifications</h3>
                          <p className="text-[10px] text-muted-foreground">{unreadCount} unread</p>
                        </div>
                      </div>
                      {unreadCount > 0 && (
                        <button
                          onClick={handleMarkAllRead}
                          className="flex items-center gap-1 text-[11px] font-semibold text-primary transition-colors hover:text-primary/80"
                        >
                          <CheckCheck className="h-3.5 w-3.5" /> Mark all
                        </button>
                      )}
                    </div>
                    <div className="max-h-[24rem] overflow-y-auto">
                      {notifications.length === 0 ? (
                        <div className="px-4 py-10 text-center">
                          <div className="icon-tile mx-auto mb-2 h-10 w-10 rounded-xl">
                            <Bell className="h-4 w-4" />
                          </div>
                          <p className="text-sm font-medium text-foreground">You're all caught up</p>
                          <p className="mt-1 text-xs text-muted-foreground">No notifications yet.</p>
                        </div>
                      ) : (
                        notifications.map((notif) => (
                          <button
                            key={notif._id || notif.id}
                            onClick={() => handleNotificationClick(notif)}
                            className={clsx(
                              'flex w-full items-start gap-3 border-b border-border/30 px-4 py-3 text-left transition-colors last:border-0 hover:bg-muted/60',
                              !notif.isRead && 'bg-primary/[0.045]'
                            )}
                          >
                            <span className={clsx('mt-0.5 flex h-8 w-8 flex-none items-center justify-center rounded-lg bg-muted', typeColors[notif.type] || 'text-muted-foreground')}>
                              <Bell className="h-3.5 w-3.5" />
                            </span>
                            <span className="min-w-0 flex-1">
                              <span className="flex items-center gap-2">
                                <span className="truncate text-sm font-semibold text-foreground">{notif.title}</span>
                                {!notif.isRead && <span className="h-1.5 w-1.5 flex-none rounded-full bg-primary" />}
                              </span>
                              {notif.body && (
                                <span className="mt-0.5 line-clamp-2 block text-xs text-muted-foreground">{notif.body}</span>
                              )}
                              <span className="mt-1 flex items-center gap-2">
                                <span className={clsx('text-[9px] font-bold uppercase tracking-wider', typeColors[notif.type] || 'text-muted-foreground')}>
                                  {notif.type || 'info'}
                                </span>
                                <span className="text-[10px] text-muted-foreground">{formatTime(notif.createdAt)}</span>
                              </span>
                            </span>
                          </button>
                        ))
                      )}
                    </div>
                    <div className="border-t border-border/50 bg-muted/20 px-4 py-2.5">
                      <button
                        onClick={() => {
                          setShowNotifications(false);
                          navigate('/notifications');
                        }}
                        className="text-xs font-semibold text-primary transition-colors hover:text-primary/80"
                      >
                        View all notifications →
                      </button>
                    </div>
                  </div>
                </>
              )}
            </div>

            <button
              onClick={() => setShowHelp(true)}
              title="How ARTHA works"
              aria-label="How ARTHA works"
              className="pressable hidden h-10 w-10 items-center justify-center rounded-xl border border-border/60 bg-card/60 text-muted-foreground hover:border-primary/30 hover:text-primary sm:flex"
            >
              <HelpCircle className="h-[18px] w-[18px]" />
            </button>

            {/* User menu */}
            <div className="relative ml-0.5">
              <button
                onClick={() => setShowUserMenu(!showUserMenu)}
                className="pressable flex items-center gap-2 rounded-xl border border-transparent p-1 transition-all hover:border-border/60 hover:bg-card/60 sm:pl-1.5 sm:pr-2"
              >
                <span className="relative">
                  <span className="flex h-8 w-8 items-center justify-center rounded-full bg-gradient-to-br from-primary to-secondary text-sm font-bold text-primary-foreground shadow-md shadow-primary/25">
                    {displayInitial}
                  </span>
                  <span className="absolute -bottom-0.5 -right-0.5 h-2.5 w-2.5 rounded-full border-2 border-background bg-success" />
                </span>
                <span className="hidden max-w-[9rem] text-left md:block">
                  <span className="block truncate text-xs font-semibold leading-tight text-foreground">{displayName}</span>
                  <span className={clsx('mt-0.5 inline-flex items-center gap-1 rounded-full border px-1.5 py-px text-[9px] font-semibold', role.color)}>
                    <RoleIcon className="h-2.5 w-2.5" />
                    {role.label}
                  </span>
                </span>
                <ChevronDown className={clsx('hidden h-3.5 w-3.5 text-muted-foreground transition-transform md:block', showUserMenu && 'rotate-180')} />
              </button>

              {showUserMenu && (
                <>
                  <div className="fixed inset-0 z-10" onClick={() => setShowUserMenu(false)} />
                  <div className="absolute right-0 z-20 mt-2 w-64 overflow-hidden rounded-2xl border border-border/60 bg-card/95 shadow-2xl backdrop-blur-2xl animate-scale-in">
                    <div className="relative overflow-hidden border-b border-border/50 p-4">
                      <div className="pointer-events-none absolute -right-8 -top-10 h-24 w-24 rounded-full bg-primary/15 blur-2xl" />
                      <div className="relative flex items-center gap-3">
                        <div className="flex h-10 w-10 items-center justify-center rounded-full bg-gradient-to-br from-primary to-secondary text-base font-bold text-primary-foreground">
                          {displayInitial}
                        </div>
                        <div className="min-w-0">
                          <p className="truncate text-sm font-semibold text-foreground">{displayName}</p>
                          <p className="truncate text-[11px] text-muted-foreground">{user?.email}</p>
                        </div>
                      </div>
                      <div className="relative mt-2.5 flex items-center gap-2">
                        <span className={clsx('inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-semibold', role.color)}>
                          <RoleIcon className="h-2.5 w-2.5" />
                          {role.label}
                        </span>
                        <span className="inline-flex items-center gap-1 rounded-full border border-success/20 bg-success/10 px-2 py-0.5 text-[10px] font-semibold text-success">
                          <ShieldCheck className="h-2.5 w-2.5" /> Verified
                        </span>
                      </div>
                    </div>

                    <div className="p-1.5">
                      {can(['admin']) && (
                        <button
                          onClick={() => {
                            setShowUserMenu(false);
                            navigate('/settings/company');
                          }}
                          className="flex w-full items-center gap-3 rounded-lg px-3 py-2 text-sm text-foreground transition-colors hover:bg-muted"
                        >
                          <Settings className="h-4 w-4 text-muted-foreground" />
                          Company settings
                        </button>
                      )}
                      {can(['admin']) && (
                        <button
                          onClick={() => {
                            setShowUserMenu(false);
                            navigate('/settings/users');
                          }}
                          className="flex w-full items-center gap-3 rounded-lg px-3 py-2 text-sm text-foreground transition-colors hover:bg-muted"
                        >
                          <UserCog className="h-4 w-4 text-muted-foreground" />
                          User management
                        </button>
                      )}
                      <button
                        onClick={() => {
                          setShowUserMenu(false);
                          navigate('/notifications');
                        }}
                        className="flex w-full items-center gap-3 rounded-lg px-3 py-2 text-sm text-foreground transition-colors hover:bg-muted"
                      >
                        <Bell className="h-4 w-4 text-muted-foreground" />
                        Notifications
                      </button>
                    </div>

                    <div className="border-t border-border/50 p-1.5">
                      <button
                        onClick={handleLogout}
                        className="flex w-full items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium text-destructive transition-colors hover:bg-destructive/10"
                      >
                        <LogOut className="h-4 w-4" />
                        Sign out
                      </button>
                    </div>
                  </div>
                </>
              )}
            </div>
          </div>
        </div>
      </header>

      <CommandPalette isOpen={showCommand} onClose={() => setShowCommand(false)} />

      <Modal
        isOpen={showHelp}
        onClose={() => setShowHelp(false)}
        title="How ARTHA works"
        description="The 60-second flow — from raw data to decisions."
        size="lg"
      >
        <div className="grid gap-3 sm:grid-cols-2">
          {ONBOARDING_STEPS.map((step) => (
            <button
              key={step.title}
              type="button"
              onClick={() => openHelpStep(step.path)}
              className="group surface surface--hover surface--edge rounded-xl p-4 text-left"
            >
              <div className="mb-2 flex items-center gap-2">
                <span className="icon-tile h-7 w-7 rounded-lg">
                  <step.icon className="h-3.5 w-3.5" />
                </span>
                <span className="text-sm font-semibold text-foreground">{step.title}</span>
              </div>
              <p className="text-xs leading-relaxed text-muted-foreground">{step.body}</p>
              <span className="mt-2 inline-flex items-center gap-1 text-xs font-semibold text-primary transition-all group-hover:gap-2">
                {step.cta} →
              </span>
            </button>
          ))}
        </div>
        <div className="mt-4 flex justify-end">
          <button
            type="button"
            onClick={() => setShowHelp(false)}
            className="pressable btn-shine inline-flex h-10 items-center justify-center rounded-xl bg-gradient-to-br from-primary to-primary/85 px-5 text-sm font-semibold text-primary-foreground shadow-lg shadow-primary/25 hover:-translate-y-0.5"
          >
            Got it
          </button>
        </div>
      </Modal>
    </>
  );
};

export default Navbar;
