import { Outlet } from 'react-router-dom';
import {
  Building2,
  ShieldCheck,
  Sparkles,
  TrendingUp,
  Landmark,
  Receipt,
  FileSpreadsheet,
  ScanText,
  ArrowUpRight,
} from 'lucide-react';
import clsx from 'clsx';
import AmbientBackground from './AmbientBackground';

const HIGHLIGHTS = [
  {
    icon: ShieldCheck,
    title: 'Hash-chain ledger',
    body: 'Every posting is sealed and verifiable.',
  },
  {
    icon: FileSpreadsheet,
    title: 'GST & TDS ready',
    body: 'Returns generated from the same ledger.',
  },
  {
    icon: ScanText,
    title: 'Smart OCR intake',
    body: 'Receipts and invoices become entries.',
  },
  {
    icon: TrendingUp,
    title: 'Live intelligence',
    body: 'Cash-flow and compliance signals.',
  },
];

const METRICS = [
  { value: '₹500Cr+', label: 'Transactions processed' },
  { value: '99.9%', label: 'Ledger accuracy' },
  { value: '1,000+', label: 'Businesses' },
];

const AuthLayout = () => {
  return (
    <div className="relative flex min-h-screen overflow-hidden bg-background">
      <AmbientBackground variant="auth" density="rich" />

      {/* Left — Brand story */}
      <div className="relative hidden w-1/2 flex-col justify-between overflow-hidden border-r border-border/60 p-10 lg:flex xl:p-14">
        <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_80%_70%_at_10%_10%,hsl(var(--primary)/0.16),transparent_60%),radial-gradient(ellipse_60%_60%_at_90%_90%,hsl(var(--secondary)/0.14),transparent_60%)]" />

        <div className="relative z-10 flex items-center gap-3">
          <div className="relative">
            <span className="absolute inset-0 rounded-2xl bg-primary/40 blur-lg" />
            <div className="relative flex h-12 w-12 items-center justify-center rounded-2xl bg-gradient-to-br from-primary via-primary to-secondary shadow-xl shadow-primary/30">
              <Building2 className="h-6 w-6 text-primary-foreground" />
            </div>
          </div>
          <div>
            <p className="font-display text-2xl font-bold tracking-tight text-foreground">ARTHA</p>
            <p className="text-[10px] font-bold uppercase tracking-[0.26em] text-muted-foreground">Finance OS</p>
          </div>
        </div>

        <div className="relative z-10 max-w-lg">
          <div className="mb-5 inline-flex items-center gap-2 rounded-full border border-primary/20 bg-primary/10 px-3 py-1.5 text-xs font-semibold text-primary backdrop-blur">
            <Sparkles className="h-3.5 w-3.5 text-accent" />
            AI-powered financial intelligence
          </div>

          <h1 className="font-display text-4xl font-bold leading-[1.08] tracking-tight text-foreground xl:text-5xl">
            Modern accounting for
            <span className="gradient-text"> modern business.</span>
          </h1>
          <p className="mt-4 max-w-md text-base leading-relaxed text-muted-foreground">
            One secure workspace for invoicing, expenses, GST/TDS compliance,
            bank reconciliation and the intelligence to act on it.
          </p>

          <div className="mt-7 grid grid-cols-2 gap-3">
            {HIGHLIGHTS.map(({ icon: Icon, title, body }) => (
              <div
                key={title}
                className="group surface surface--glass surface--hover rounded-xl p-3.5"
              >
                <span className="icon-tile mb-2.5 flex h-8 w-8 rounded-lg">
                  <Icon className="h-4 w-4" />
                </span>
                <p className="text-xs font-bold text-foreground">{title}</p>
                <p className="mt-1 text-[11px] leading-relaxed text-muted-foreground">{body}</p>
              </div>
            ))}
          </div>

          <div className="mt-7 flex items-center gap-5 border-t border-border/50 pt-5">
            {METRICS.map((metric) => (
              <div key={metric.label}>
                <p className="ledger-number font-display text-xl font-bold text-foreground">{metric.value}</p>
                <p className="text-[10px] uppercase tracking-wider text-muted-foreground">{metric.label}</p>
              </div>
            ))}
          </div>
        </div>

        <div className="relative z-10 flex items-center justify-between text-[11px] text-muted-foreground">
          <span>© 2026 Artha Financial Solutions</span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-1.5 w-1.5 rounded-full bg-success" />
            All systems operational
          </span>
        </div>
      </div>

      {/* Right — Form */}
      <div className="relative flex flex-1 items-center justify-center p-5 sm:p-8 lg:p-12">
        <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_70%_60%_at_70%_20%,hsl(var(--primary)/0.08),transparent_60%)]" />

        <div className="relative z-10 w-full max-w-md">
          <div className="mb-7 flex items-center justify-center gap-3 lg:hidden">
            <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-gradient-to-br from-primary to-secondary shadow-lg shadow-primary/30">
              <Building2 className="h-5 w-5 text-primary-foreground" />
            </div>
            <div>
              <p className="font-display text-xl font-bold tracking-tight text-foreground">ARTHA</p>
              <p className="text-[9px] font-bold uppercase tracking-[0.24em] text-muted-foreground">Finance OS</p>
            </div>
          </div>

          <div className="surface surface--glass shine-host rounded-2xl p-6 shadow-2xl sm:p-8">
            <Outlet />
          </div>

          <p className="mt-5 text-center text-[11px] text-muted-foreground">
            Protected by hash-chain audit trails, role-based access and encrypted sessions.
          </p>
        </div>
      </div>
    </div>
  );
};

export default AuthLayout;
