import { useNavigate, useLocation } from 'react-router-dom';
import {
  ArrowLeft,
  LayoutDashboard,
  FileText,
  Receipt,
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
  CreditCard,
  Bell,
  Settings,
  Database,
  Workflow,
  Upload,
  Building2,
  UserCog,
  Radio,
  ScanText,
  Wallet,
  CalendarClock,
} from 'lucide-react';
import clsx from 'clsx';

/**
 * Route-aware icon fallback so every page gets a contextual glyph in its
 * header, even older screens that never passed an `icon` prop.
 */
const ROUTE_ICONS = [
  { test: '/dashboard', Icon: LayoutDashboard },
  { test: '/ingestion', Icon: Database },
  { test: '/tally', Icon: Workflow },
  { test: '/invoices', Icon: FileText },
  { test: '/expenses/approval', Icon: ShieldCheck },
  { test: '/expenses', Icon: Receipt },
  { test: '/accounts', Icon: Landmark },
  { test: '/journal-entries', Icon: BookOpen },
  { test: '/ledger-integrity', Icon: ShieldCheck },
  { test: '/reports/profit-loss', Icon: TrendingUp },
  { test: '/reports/balance-sheet', Icon: Scale },
  { test: '/reports/cash-flow', Icon: PieChart },
  { test: '/reports/trial-balance', Icon: BookOpen },
  { test: '/reports/aged-receivables', Icon: Users },
  { test: '/reports/aged-payables', Icon: Truck },
  { test: '/reports/upcoming-payments', Icon: CalendarClock },
  { test: '/gst', Icon: FileSpreadsheet },
  { test: '/tds', Icon: Calculator },
  { test: '/signals', Icon: Radio },
  { test: '/statements/upload', Icon: Upload },
  { test: '/statements', Icon: CreditCard },
  { test: '/notifications', Icon: Bell },
  { test: '/settings/users', Icon: UserCog },
  { test: '/settings/company', Icon: Building2 },
  { test: '/upload', Icon: ScanText },
  { test: '/settings', Icon: Settings },
];

const PageHeader = ({
  title,
  description,
  backUrl,
  action,
  actions,
  icon: Icon,
  eyebrow,
  className,
  children,
}) => {
  const navigate = useNavigate();
  const location = useLocation();

  // Accept both `action` and the legacy `actions` prop name.
  const actionSlot = action ?? actions;

  // Fall back to a route-derived glyph when no icon was supplied.
  const ResolvedIcon =
    Icon || ROUTE_ICONS.find((entry) => location.pathname.startsWith(entry.test))?.Icon || Wallet;

  return (
    <div className={clsx('relative mb-6 animate-fade-in', className)}>
      <div
        className="pointer-events-none absolute -left-10 -top-14 h-40 w-40 rounded-full bg-primary/10 blur-3xl"
        aria-hidden="true"
      />

      {backUrl && (
        <button
          onClick={() => navigate(backUrl)}
          className="group mb-4 inline-flex items-center gap-2 rounded-lg text-sm font-medium text-muted-foreground transition-colors hover:text-primary"
        >
          <span className="inline-flex h-7 w-7 items-center justify-center rounded-lg border border-border/60 bg-card/60 transition-transform duration-200 group-hover:-translate-x-1">
            <ArrowLeft className="h-4 w-4" />
          </span>
          Back
        </button>
      )}

      <div className="relative flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div className="flex items-start gap-3.5">
          <span className="icon-tile mt-0.5 h-11 w-11 shrink-0 rounded-xl sm:h-12 sm:w-12">
            <ResolvedIcon className="h-5 w-5 sm:h-6 sm:w-6" />
          </span>
          <div className="min-w-0">
            {eyebrow && <p className="text-eyebrow mb-1.5">{eyebrow}</p>}
            <h1 className="page-title text-2xl text-foreground sm:text-3xl lg:text-[2rem]">
              {title}
            </h1>
            {description && (
              <p className="mt-1.5 max-w-2xl text-sm leading-relaxed text-muted-foreground">
                {description}
              </p>
            )}
            <span className="mt-3 block h-0.5 w-12 rounded-full bg-gradient-to-r from-primary via-secondary to-transparent" />
          </div>
        </div>

        {actionSlot && (
          <div className="flex flex-wrap items-center gap-2.5 sm:justify-end">
            {actionSlot}
          </div>
        )}
        {children}
      </div>
    </div>
  );
};

export default PageHeader;
