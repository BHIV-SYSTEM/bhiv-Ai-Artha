import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Search,
  LayoutDashboard,
  FileText,
  Receipt,
  CheckSquare,
  Landmark,
  BookOpen,
  ShieldCheck,
  TrendingUp,
  Scale,
  PieChart,
  Users,
  Truck,
  FileSpreadsheet,
  Calculator,
  Radio,
  CreditCard,
  Upload,
  Database,
  Workflow,
  Bell,
  Settings,
  Building2,
  UserCog,
  ArrowRight,
  Command,
  CalendarClock,
  CornerDownLeft,
} from 'lucide-react';
import clsx from 'clsx';
import { useAuthStore } from '../../store/authStore';

const ROUTES = [
  { title: 'Financial Intelligence', hint: 'Dashboard & KPIs', path: '/dashboard', icon: LayoutDashboard, group: 'Workspace' },
  { title: 'Data Ingestion', hint: 'Import Tally / Zoho / Busy', path: '/ingestion', icon: Database, group: 'Workspace', roles: ['admin', 'accountant'] },
  { title: 'Tally Connect', hint: 'Sync ledgers', path: '/tally', icon: Workflow, group: 'Workspace' },
  { title: 'Notifications', hint: 'Alerts & updates', path: '/notifications', icon: Bell, group: 'Workspace' },

  { title: 'Invoices', hint: 'Billing & payments', path: '/invoices', icon: FileText, group: 'Operations', excludeRoles: ['admin'] },
  { title: 'Create Invoice', hint: 'New bill', path: '/invoices/new', icon: FileText, group: 'Operations', roles: ['admin', 'accountant'] },
  { title: 'Expenses', hint: 'Spend tracking', path: '/expenses', icon: Receipt, group: 'Operations', excludeRoles: ['admin'] },
  { title: 'Approval Queue', hint: 'Pending expenses', path: '/expenses/approval', icon: CheckSquare, group: 'Operations', roles: ['admin', 'accountant'] },

  { title: 'Chart of Accounts', hint: 'Ledger structure', path: '/accounts', icon: Landmark, group: 'Accounting', roles: ['admin', 'accountant'] },
  { title: 'Journal Entries', hint: 'Double-entry postings', path: '/journal-entries', icon: BookOpen, group: 'Accounting', roles: ['admin', 'accountant'] },
  { title: 'Ledger Integrity', hint: 'Hash-chain verification', path: '/ledger-integrity', icon: ShieldCheck, group: 'Accounting', roles: ['admin', 'accountant'] },

  { title: 'Profit & Loss', hint: 'Income statement', path: '/reports/profit-loss', icon: TrendingUp, group: 'Reports' },
  { title: 'Balance Sheet', hint: 'Assets & liabilities', path: '/reports/balance-sheet', icon: Scale, group: 'Reports' },
  { title: 'Cash Flow', hint: 'Liquidity movement', path: '/reports/cash-flow', icon: PieChart, group: 'Reports' },
  { title: 'Trial Balance', hint: 'Debits vs credits', path: '/reports/trial-balance', icon: BookOpen, group: 'Reports' },
  { title: 'Aged Receivables', hint: 'Outstanding by age', path: '/reports/aged-receivables', icon: Users, group: 'Reports' },
  { title: 'Aged Payables', hint: 'Vendor bills by age', path: '/reports/aged-payables', icon: Truck, group: 'Reports' },
  { title: 'Upcoming Payments', hint: 'Bills due soon', path: '/reports/upcoming-payments', icon: CalendarClock, group: 'Reports' },

  { title: 'GST', hint: 'GSTR packets', path: '/gst', icon: FileSpreadsheet, group: 'Compliance' },
  { title: 'TDS', hint: 'Deduct, deposit, file', path: '/tds', icon: Calculator, group: 'Compliance' },
  { title: 'Signals', hint: 'Risk & anomalies', path: '/signals', icon: Radio, group: 'Compliance', roles: ['admin', 'accountant'] },

  { title: 'Statements', hint: 'Bank reconciliation', path: '/statements', icon: CreditCard, group: 'Records' },
  { title: 'Upload Statement', hint: 'Add a bank statement', path: '/statements/upload', icon: Upload, group: 'Records', roles: ['admin', 'accountant'] },

  { title: 'Company Settings', hint: 'Profile & compliance', path: '/settings/company', icon: Building2, group: 'Settings', excludeRoles: ['admin'] },
  { title: 'User Management', hint: 'People & roles', path: '/settings/users', icon: UserCog, group: 'Settings', roles: ['admin'] },
  { title: 'Appearance', hint: 'Theme, accent & workspace', path: '/dashboard', icon: Settings, group: 'Settings' },
];

const GROUP_ORDER = ['Workspace', 'Operations', 'Accounting', 'Reports', 'Compliance', 'Records', 'Settings'];

const CommandPalette = ({ isOpen, onClose }) => {
  const navigate = useNavigate();
  const { user } = useAuthStore();
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);
  const inputRef = useRef(null);
  const listRef = useRef(null);

  const items = useMemo(() => {
    const rawRoles = user?.roles || (user?.role ? [user.role] : []);
    const expandedRoles = rawRoles.includes('sub_admin')
      ? [...new Set([...rawRoles, 'admin', 'accountant'])]
      : rawRoles;

    return ROUTES.filter((item) => {
      if (item.excludeRoles && rawRoles.some((r) => item.excludeRoles.includes(r))) return false;
      if (item.roles && !item.roles.some((r) => expandedRoles.includes(r))) return false;
      return true;
    });
  }, [user]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = q
      ? items.filter(
          (item) =>
            item.title.toLowerCase().includes(q) ||
            item.hint.toLowerCase().includes(q) ||
            item.group.toLowerCase().includes(q)
        )
      : items;
    return list;
  }, [items, query]);

  useEffect(() => {
    if (isOpen) {
      setQuery('');
      setActiveIndex(0);
      const timer = setTimeout(() => inputRef.current?.focus(), 60);
      return () => clearTimeout(timer);
    }
    return undefined;
  }, [isOpen]);

  useEffect(() => {
    setActiveIndex(0);
  }, [query]);

  useEffect(() => {
    if (!isOpen) return undefined;
    const onKey = (event) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        onClose();
        return;
      }
      if (event.key === 'ArrowDown') {
        event.preventDefault();
        setActiveIndex((prev) => (filtered.length ? (prev + 1) % filtered.length : 0));
      }
      if (event.key === 'ArrowUp') {
        event.preventDefault();
        setActiveIndex((prev) => (filtered.length ? (prev - 1 + filtered.length) % filtered.length : 0));
      }
      if (event.key === 'Enter' && filtered[activeIndex]) {
        event.preventDefault();
        navigate(filtered[activeIndex].path);
        onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, filtered, activeIndex, navigate, onClose]);

  useEffect(() => {
    if (!isOpen || !listRef.current) return;
    const active = listRef.current.querySelector(`[data-index="${activeIndex}"]`);
    active?.scrollIntoView({ block: 'nearest' });
  }, [activeIndex, isOpen]);

  if (!isOpen) return null;

  const grouped = GROUP_ORDER.map((group) => ({
    group,
    rows: filtered.filter((item) => item.group === group),
  })).filter((g) => g.rows.length > 0);

  let cursor = -1;

  return (
    <div className="fixed inset-0 z-[80] flex items-start justify-center px-4 pt-[10vh]" role="dialog" aria-modal="true" aria-label="Search navigation">
      <div className="absolute inset-0 command-overlay" onClick={onClose} />
      <div className="command-panel relative w-full max-w-xl overflow-hidden rounded-2xl animate-scale-in">
        <div className="flex items-center gap-3 border-b border-border/60 px-4 py-3.5">
          <Search className="w-5 h-5 text-primary" />
          <input
            ref={inputRef}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search pages, reports, actions…"
            className="w-full bg-transparent text-sm text-foreground placeholder:text-muted-foreground focus:outline-none"
          />
          <kbd className="hidden sm:inline-flex items-center gap-1 rounded-md border border-border/70 bg-muted/60 px-1.5 py-0.5 text-[10px] font-semibold text-muted-foreground">
            ESC
          </kbd>
        </div>

        <div ref={listRef} className="max-h-[54vh] overflow-y-auto p-2">
          {grouped.length === 0 && (
            <div className="flex flex-col items-center justify-center py-12 text-center">
              <div className="icon-tile mb-3 h-12 w-12">
                <Search className="h-5 w-5" />
              </div>
              <p className="text-sm font-semibold text-foreground">No results for “{query}”</p>
              <p className="mt-1 text-xs text-muted-foreground">Try a page name, report or module.</p>
            </div>
          )}

          {grouped.map(({ group, rows }) => (
            <div key={group} className="mb-1.5">
              <div className="px-3 pb-1 pt-2 text-[10px] font-bold uppercase tracking-[0.18em] text-muted-foreground/80">
                {group}
              </div>
              {rows.map((item) => {
                cursor += 1;
                const index = cursor;
                const isActive = index === activeIndex;
                return (
                  <button
                    key={`${item.group}-${item.title}-${item.path}`}
                    data-index={index}
                    data-active={isActive}
                    onMouseEnter={() => setActiveIndex(index)}
                    onClick={() => {
                      navigate(item.path);
                      onClose();
                    }}
                    className={clsx(
                      'command-item flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left',
                      isActive ? 'text-foreground' : 'text-foreground/80'
                    )}
                  >
                    <span className={clsx('icon-tile h-8 w-8 rounded-lg', isActive && 'icon-tile--solid')}>
                      <item.icon className="h-4 w-4" />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-semibold">{item.title}</span>
                      <span className="block truncate text-xs text-muted-foreground">{item.hint}</span>
                    </span>
                    <ArrowRight className={clsx('h-4 w-4 transition-opacity', isActive ? 'opacity-80' : 'opacity-0')} />
                  </button>
                );
              })}
            </div>
          ))}
        </div>

        <div className="flex items-center justify-between gap-3 border-t border-border/60 bg-muted/30 px-4 py-2.5 text-[11px] text-muted-foreground">
          <span className="inline-flex items-center gap-2">
            <Command className="h-3.5 w-3.5" />
            Navigate the ledger at speed
          </span>
          <span className="inline-flex items-center gap-3">
            <span className="inline-flex items-center gap-1"><kbd className="rounded border border-border/70 bg-card px-1 py-0.5">↑</kbd><kbd className="rounded border border-border/70 bg-card px-1 py-0.5">↓</kbd> move</span>
            <span className="inline-flex items-center gap-1"><CornerDownLeft className="h-3 w-3" /> open</span>
          </span>
        </div>
      </div>
    </div>
  );
};

export default CommandPalette;
