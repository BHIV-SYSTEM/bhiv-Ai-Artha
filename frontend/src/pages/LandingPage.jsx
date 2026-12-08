import { useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  ArrowUpRight,
  BarChart3,
  Building2,
  Calculator,
  Check,
  FileSpreadsheet,
  FileText,
  Menu,
  Receipt,
  Radio,
  ScanText,
  ShieldCheck,
  Sparkles,
  Users,
  Wallet,
  Workflow,
  X,
  Eye,
  PieChart,
  LockKeyhole,
} from 'lucide-react';
import AmbientBackground from '../components/layout/AmbientBackground';

const FEATURES = [
  {
    icon: FileText,
    title: 'Invoice management',
    description: 'Create, send and track invoices with automatic reminders, part-payments and a live receivables view.',
    tone: 'text-emerald-300 bg-emerald-400/10 border-emerald-400/20',
  },
  {
    icon: FileSpreadsheet,
    title: 'GST compliance',
    description: 'Line-by-line GST, GSTR-1 / 3B packets and reconciliation — generated from the same ledger, no re-entry.',
    tone: 'text-teal-300 bg-teal-400/10 border-teal-400/20',
  },
  {
    icon: Workflow,
    title: 'Tally integration',
    description: 'Pull ledgers from Tally and push reconciled data back with a tamper-proof sync trail.',
    tone: 'text-cyan-300 bg-cyan-400/10 border-cyan-400/20',
  },
  {
    icon: Receipt,
    title: 'Expense control',
    description: 'Capture spend, route approvals and keep every receipt attached to a balanced journal entry.',
    tone: 'text-sky-300 bg-sky-400/10 border-sky-400/20',
  },
  {
    icon: BarChart3,
    title: 'Financial reports',
    description: 'P&L, Balance Sheet, Cash Flow, Trial Balance and aged receivables — always current.',
    tone: 'text-violet-300 bg-violet-400/10 border-violet-400/20',
  },
  {
    icon: Radio,
    title: 'Intelligent signals',
    description: 'AI flags cash-flow dips, overdue invoices, statutory deadlines and unusual transactions.',
    tone: 'text-amber-300 bg-amber-400/10 border-amber-400/20',
  },
  {
    icon: ScanText,
    title: 'Smart OCR intake',
    description: 'Drop a bill or bank statement and let ARTHA extract, categorise and propose the entries.',
    tone: 'text-fuchsia-300 bg-fuchsia-400/10 border-fuchsia-400/20',
  },
  {
    icon: LockKeyhole,
    title: 'Hash-chain ledger',
    description: 'Every posting is sealed with an HMAC chain — verify integrity entry by entry whenever you need.',
    tone: 'text-emerald-300 bg-emerald-400/10 border-emerald-400/20',
  },
  {
    icon: ShieldCheck,
    title: 'Role-based portals',
    description: 'Viewer, accountant, admin and platform super-admin each get a workspace shaped for their job.',
    tone: 'text-rose-300 bg-rose-400/10 border-rose-400/20',
  },
];

const STEPS = [
  { step: '01', title: 'Connect accounts', description: 'Link Tally, bank statements or upload documents.', icon: Workflow },
  { step: '02', title: 'Auto-categorise', description: 'AI reads, matches and proposes ledger entries.', icon: Sparkles },
  { step: '03', title: 'Track & manage', description: 'Invoices, expenses and compliance in real time.', icon: BarChart3 },
  { step: '04', title: 'Report & comply', description: 'Generate reports and file GST in a few clicks.', icon: ShieldCheck },
];

const PORTALS = [
  {
    role: 'Viewer',
    title: 'See the whole picture',
    description: 'Read-only dashboards, reports and statements — clarity without risk.',
    icon: Eye,
    tone: 'from-cyan-400 to-sky-500',
  },
  {
    role: 'Accountant',
    title: 'Work the books',
    description: 'Invoices, expenses, journals, GST, TDS and reconciliation in one flow.',
    icon: Calculator,
    tone: 'from-emerald-400 to-teal-500',
  },
  {
    role: 'Admin',
    title: 'Run the business',
    description: 'Approvals, people, company settings and every financial control.',
    icon: Building2,
    tone: 'from-amber-400 to-orange-500',
  },
  {
    role: 'Super Admin',
    title: 'Operate the platform',
    description: 'Tenants, accounts, system health and platform-wide intelligence.',
    icon: ShieldCheck,
    tone: 'from-rose-400 to-fuchsia-500',
  },
];

const USE_CASES = [
  {
    role: 'Startups',
    title: 'Scale smarter',
    description: 'Streamline finances from day one with automated accounting and compliance.',
    features: ['Quick setup', 'Invoice creation', 'Expense tracking', 'Basic reports'],
    cta: 'Get started free',
    link: '/login?mode=signup&plan=starter',
    gradient: 'from-emerald-400 to-teal-500',
  },
  {
    role: 'SMEs',
    title: 'Grow efficiently',
    description: 'Manage complex finances with multi-user access and advanced analytics.',
    features: ['Multi-user access', 'GST automation', 'Tally integration', 'Advanced reports'],
    cta: 'Start trial',
    link: '/login?mode=signup&plan=business',
    gradient: 'from-teal-400 to-cyan-500',
  },
  {
    role: 'Enterprises',
    title: 'Operate at scale',
    description: 'Full financial intelligence with custom workflows and dedicated support.',
    features: ['Custom workflows', 'API access', 'Dedicated support', 'Audit trails'],
    cta: 'Contact sales',
    link: '/login?mode=signup&plan=enterprise',
    gradient: 'from-cyan-400 to-blue-500',
  },
];

const METRICS = [
  { value: '₹500Cr+', label: 'Transactions processed' },
  { value: '99.9%', label: 'Accuracy rate' },
  { value: '1,000+', label: 'Businesses' },
];

const NAV_LINKS = [
  { href: '#features', label: 'Features' },
  { href: '#how-it-works', label: 'How it works' },
  { href: '#portals', label: 'Portals' },
  { href: '#use-cases', label: 'Solutions' },
];

export default function LandingPage() {
  const [mobileOpen, setMobileOpen] = useState(false);

  return (
    <div className="dark relative min-h-screen overflow-hidden bg-background text-foreground" data-accent="emerald">
      <AmbientBackground variant="landing" density="rich" />

      {/* extra nebula wash */}
      <div className="pointer-events-none fixed inset-0 z-0 bg-[radial-gradient(ellipse_70%_50%_at_20%_0%,hsl(168_80%_45%/0.14),transparent_60%),radial-gradient(ellipse_60%_50%_at_90%_10%,hsl(262_85%_65%/0.12),transparent_60%)]" />

      {/* Navigation */}
      <nav className="fixed inset-x-0 top-0 z-50 border-b border-white/10 bg-[#060d14]/70 backdrop-blur-2xl">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="flex h-16 items-center justify-between">
            <Link to="/" className="group flex items-center gap-3">
              <div className="relative">
                <span className="absolute inset-0 rounded-xl bg-emerald-400/40 blur-md transition group-hover:bg-emerald-400/60" />
                <div className="relative flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-emerald-400 via-teal-500 to-cyan-500 shadow-lg shadow-emerald-500/30">
                  <Wallet className="h-5 w-5 text-slate-950" />
                </div>
              </div>
              <div>
                <span className="block font-display text-xl font-bold leading-none tracking-tight text-white">Artha</span>
                <span className="text-[9px] font-bold uppercase tracking-[0.24em] text-emerald-300/80">Finance OS</span>
              </div>
            </Link>

            <div className="hidden items-center gap-7 md:flex">
              {NAV_LINKS.map((link) => (
                <a
                  key={link.href}
                  href={link.href}
                  className="text-sm font-medium text-slate-300 transition-colors hover:text-white"
                >
                  {link.label}
                </a>
              ))}
            </div>

            <div className="flex items-center gap-2">
              <Link to="/login" className="hidden px-3 py-2 text-sm font-medium text-slate-300 transition-colors hover:text-white sm:block">
                Sign in
              </Link>
              <Link
                to="/login?mode=signup"
                className="btn-shine pressable inline-flex h-9 items-center gap-1.5 rounded-xl bg-gradient-to-r from-emerald-400 to-teal-500 px-4 text-sm font-semibold text-slate-950 shadow-lg shadow-emerald-500/25 transition hover:-translate-y-0.5 hover:shadow-emerald-500/40"
              >
                Get started
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
              <button
                onClick={() => setMobileOpen((v) => !v)}
                className="flex h-9 w-9 items-center justify-center rounded-xl border border-white/10 text-slate-300 md:hidden"
                aria-label="Toggle menu"
              >
                {mobileOpen ? <X className="h-4 w-4" /> : <Menu className="h-4 w-4" />}
              </button>
            </div>
          </div>

          {mobileOpen && (
            <div className="border-t border-white/10 py-3 md:hidden">
              {NAV_LINKS.map((link) => (
                <a
                  key={link.href}
                  href={link.href}
                  onClick={() => setMobileOpen(false)}
                  className="block rounded-lg px-3 py-2 text-sm text-slate-300 hover:bg-white/5 hover:text-white"
                >
                  {link.label}
                </a>
              ))}
              <Link to="/login" className="block rounded-lg px-3 py-2 text-sm text-slate-300 hover:bg-white/5 hover:text-white">
                Sign in
              </Link>
            </div>
          )}
        </div>
      </nav>

      {/* Hero */}
      <section className="relative z-10 px-4 pb-20 pt-32 sm:px-6 lg:px-8 lg:pt-36">
        <div className="mx-auto max-w-7xl">
          <div className="grid items-center gap-12 lg:grid-cols-[1.05fr_0.95fr]">
            <div className="text-center lg:text-left">
              <div className="mb-5 inline-flex items-center gap-2 rounded-full border border-emerald-400/20 bg-emerald-400/10 px-3.5 py-1.5 backdrop-blur">
                <span className="relative flex h-2 w-2">
                  <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-70" />
                  <span className="relative inline-flex h-2 w-2 rounded-full bg-emerald-400" />
                </span>
                <span className="text-xs font-semibold text-emerald-300">AI-powered financial intelligence</span>
              </div>

              <h1 className="font-display text-4xl font-bold leading-[1.06] tracking-tight text-white sm:text-5xl lg:text-6xl">
                Transform your
                <span className="block bg-gradient-to-r from-emerald-300 via-teal-300 to-cyan-300 bg-clip-text text-transparent">
                  financial operations.
                </span>
              </h1>

              <p className="mx-auto mt-5 max-w-xl text-base leading-relaxed text-slate-400 sm:text-lg lg:mx-0">
                ARTHA brings accounting, GST compliance, bank reconciliation and real-time
                business intelligence into one secure, role-aware workspace.
              </p>

              <div className="mt-7 flex flex-col justify-center gap-3 sm:flex-row lg:justify-start">
                <Link
                  to="/login?mode=signup"
                  className="btn-shine pressable inline-flex items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-emerald-400 to-teal-500 px-7 py-3.5 text-base font-semibold text-slate-950 shadow-xl shadow-emerald-500/25 transition hover:-translate-y-0.5 hover:shadow-emerald-500/40"
                >
                  Start free trial
                  <ArrowRight className="h-4 w-4" />
                </Link>
                <Link
                  to="/login"
                  className="pressable inline-flex items-center justify-center gap-2 rounded-2xl border border-white/12 bg-white/5 px-7 py-3.5 text-base font-semibold text-white backdrop-blur transition hover:border-white/25 hover:bg-white/10"
                >
                  <Eye className="h-4 w-4" />
                  View demo
                </Link>
              </div>

              <div className="mt-9 grid grid-cols-3 gap-4 border-t border-white/10 pt-7">
                {METRICS.map((metric) => (
                  <div key={metric.label} className="text-center lg:text-left">
                    <div className="ledger-number font-display text-2xl font-bold text-white sm:text-3xl">{metric.value}</div>
                    <div className="mt-1 text-[11px] uppercase tracking-wider text-slate-500">{metric.label}</div>
                  </div>
                ))}
              </div>
            </div>

            {/* Dashboard mockup */}
            <div className="relative mx-auto w-full max-w-lg lg:max-w-none">
              <div className="pointer-events-none absolute -inset-6 rounded-[2rem] bg-gradient-to-br from-emerald-400/20 via-teal-400/10 to-violet-500/20 blur-2xl" />
              <div className="surface surface--glass shine-host relative overflow-hidden rounded-3xl p-5 sm:p-6">
                <div className="mb-5 flex items-center justify-between">
                  <div className="flex items-center gap-3">
                    <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-gradient-to-br from-emerald-400 to-teal-500 shadow-lg shadow-emerald-500/30">
                      <BarChart3 className="h-5 w-5 text-slate-950" />
                    </div>
                    <div>
                      <div className="text-sm font-semibold text-white">Financial dashboard</div>
                      <div className="text-[11px] text-slate-400">Real-time business intelligence</div>
                    </div>
                  </div>
                  <span className="chip border-emerald-400/20 bg-emerald-400/10 text-emerald-300">
                    <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" /> Live
                  </span>
                </div>

                <div className="space-y-2.5">
                  {[
                    { label: 'Total revenue', value: '₹24.5L', change: '+12%', tone: 'text-emerald-300' },
                    { label: 'Outstanding', value: '₹3.2L', change: '-5%', tone: 'text-teal-300' },
                    { label: 'GST liability', value: '₹1.8L', change: 'Due 20th', tone: 'text-amber-300' },
                  ].map((metric) => (
                    <div key={metric.label} className="group flex items-center justify-between rounded-xl border border-white/8 bg-white/[0.035] p-3.5 transition hover:border-emerald-400/30 hover:bg-white/[0.06]">
                      <div>
                        <div className="text-[11px] text-slate-400">{metric.label}</div>
                        <div className="ledger-number font-display text-xl font-bold text-white">{metric.value}</div>
                      </div>
                      <div className={`text-xs font-semibold ${metric.tone}`}>{metric.change}</div>
                    </div>
                  ))}
                </div>

                <div className="mt-4 flex items-end gap-1.5 rounded-xl border border-white/8 bg-white/[0.03] p-3">
                  {[38, 52, 45, 68, 58, 76, 64, 88, 72, 94, 82, 100].map((height, i) => (
                    <div
                      key={i}
                      className="flex-1 rounded-t-sm bg-gradient-to-t from-emerald-500/50 to-teal-300/80 transition-all duration-500 hover:from-emerald-400 hover:to-cyan-300"
                      style={{ height: `${height * 0.62}px` }}
                    />
                  ))}
                </div>

                <div className="mt-4 flex gap-2.5">
                  <button className="flex-1 rounded-lg bg-emerald-400/15 py-2 text-xs font-semibold text-emerald-300 transition hover:bg-emerald-400/25">
                    Create invoice
                  </button>
                  <button className="flex-1 rounded-lg bg-white/8 py-2 text-xs font-semibold text-slate-200 transition hover:bg-white/14">
                    View reports
                  </button>
                </div>
              </div>

              <div className="absolute -right-3 -top-5 hidden h-16 w-16 rotate-6 items-center justify-center rounded-2xl border border-emerald-400/25 bg-[#0b1620]/80 shadow-xl backdrop-blur animate-float sm:flex">
                <ShieldCheck className="h-7 w-7 text-emerald-300" />
              </div>
              <div className="absolute -bottom-5 -left-3 hidden h-14 w-14 -rotate-6 items-center justify-center rounded-2xl border border-violet-400/25 bg-[#0b1620]/80 shadow-xl backdrop-blur animate-float-slow sm:flex">
                <PieChart className="h-6 w-6 text-violet-300" />
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Features */}
      <section id="features" className="relative z-10 border-y border-white/8 bg-[#060d14]/55 px-4 py-20 backdrop-blur-sm sm:px-6 lg:px-8">
        <div className="mx-auto max-w-7xl">
          <div className="mx-auto mb-14 max-w-2xl text-center">
            <p className="text-eyebrow mb-3 text-emerald-300/80">Everything in one ledger</p>
            <h2 className="font-display text-3xl font-bold text-white sm:text-4xl">
              Powerful features for
              <span className="bg-gradient-to-r from-emerald-300 to-teal-300 bg-clip-text text-transparent"> financial excellence</span>
            </h2>
            <p className="mt-3 text-slate-400">
              Manage finances, ensure compliance and make data-driven decisions from a single source of truth.
            </p>
          </div>

          <div className="grid gap-5 md:grid-cols-2 lg:grid-cols-3">
            {FEATURES.map((feature) => (
              <div
                key={feature.title}
                className="group relative overflow-hidden rounded-2xl border border-white/8 bg-white/[0.035] p-5 backdrop-blur-xl transition-all duration-300 hover:-translate-y-1 hover:border-white/16 hover:bg-white/[0.06] hover:shadow-2xl hover:shadow-emerald-500/5"
              >
                <div className={`mb-4 inline-flex h-11 w-11 items-center justify-center rounded-xl border ${feature.tone} transition-transform duration-300 group-hover:-translate-y-0.5 group-hover:rotate-[-4deg]`}>
                  <feature.icon className="h-5 w-5" />
                </div>
                <h3 className="font-display text-lg font-semibold text-white">{feature.title}</h3>
                <p className="mt-1.5 text-sm leading-relaxed text-slate-400">{feature.description}</p>
                <span className="pointer-events-none absolute -right-8 -top-8 h-24 w-24 rounded-full bg-emerald-400/5 blur-2xl transition group-hover:bg-emerald-400/10" />
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* How it works */}
      <section id="how-it-works" className="relative z-10 px-4 py-20 sm:px-6 lg:px-8">
        <div className="mx-auto max-w-7xl">
          <div className="mx-auto mb-14 max-w-2xl text-center">
            <p className="text-eyebrow mb-3 text-emerald-300/80">From raw data to decisions</p>
            <h2 className="font-display text-3xl font-bold text-white sm:text-4xl">
              How <span className="bg-gradient-to-r from-emerald-300 to-teal-300 bg-clip-text text-transparent">Artha</span> works
            </h2>
            <p className="mt-3 text-slate-400">Get started in minutes and transform your financial operations.</p>
          </div>

          <div className="grid gap-5 md:grid-cols-2 lg:grid-cols-4">
            {STEPS.map((item, index) => (
              <div key={item.step} className="relative">
                {index < STEPS.length - 1 && (
                  <div className="pointer-events-none absolute left-[60%] top-11 hidden h-px w-[80%] bg-gradient-to-r from-emerald-400/40 to-transparent lg:block" />
                )}
                <div className="group relative h-full rounded-2xl border border-white/8 bg-white/[0.035] p-5 text-center backdrop-blur-xl transition-all duration-300 hover:-translate-y-1 hover:border-emerald-400/25">
                  <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-xl border border-emerald-400/20 bg-emerald-400/10 text-emerald-300 transition-transform duration-300 group-hover:scale-110">
                    <item.icon className="h-5 w-5" />
                  </div>
                  <div className="mb-1 text-[10px] font-bold uppercase tracking-[0.2em] text-emerald-300/80">Step {item.step}</div>
                  <h3 className="font-display text-base font-semibold text-white">{item.title}</h3>
                  <p className="mt-1.5 text-xs leading-relaxed text-slate-400">{item.description}</p>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Portals */}
      <section id="portals" className="relative z-10 border-y border-white/8 bg-[#060d14]/55 px-4 py-20 backdrop-blur-sm sm:px-6 lg:px-8">
        <div className="mx-auto max-w-7xl">
          <div className="mx-auto mb-14 max-w-2xl text-center">
            <p className="text-eyebrow mb-3 text-emerald-300/80">A workspace for every role</p>
            <h2 className="font-display text-3xl font-bold text-white sm:text-4xl">
              Four portals.
              <span className="bg-gradient-to-r from-emerald-300 to-teal-300 bg-clip-text text-transparent"> One source of truth.</span>
            </h2>
            <p className="mt-3 text-slate-400">
              Permissions shape the interface, so everyone sees exactly what they need — and nothing they shouldn't.
            </p>
          </div>

          <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
            {PORTALS.map((portal) => (
              <div key={portal.role} className="group relative overflow-hidden rounded-2xl border border-white/8 bg-white/[0.035] p-5 backdrop-blur-xl transition-all duration-300 hover:-translate-y-1 hover:border-white/18">
                <div className={`mb-4 inline-flex h-11 w-11 items-center justify-center rounded-xl bg-gradient-to-br ${portal.tone} text-slate-950 shadow-lg transition-transform duration-300 group-hover:scale-110`}>
                  <portal.icon className="h-5 w-5" />
                </div>
                <div className="text-[10px] font-bold uppercase tracking-[0.2em] text-slate-500">{portal.role}</div>
                <h3 className="mt-1 font-display text-lg font-semibold text-white">{portal.title}</h3>
                <p className="mt-1.5 text-sm leading-relaxed text-slate-400">{portal.description}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Use cases */}
      <section id="use-cases" className="relative z-10 px-4 py-20 sm:px-6 lg:px-8">
        <div className="mx-auto max-w-7xl">
          <div className="mx-auto mb-14 max-w-2xl text-center">
            <p className="text-eyebrow mb-3 text-emerald-300/80">Built for every stage</p>
            <h2 className="font-display text-3xl font-bold text-white sm:text-4xl">
              Built for <span className="bg-gradient-to-r from-emerald-300 to-teal-300 bg-clip-text text-transparent">every business</span>
            </h2>
            <p className="mt-3 text-slate-400">Whether you're a startup, SME or enterprise.</p>
          </div>

          <div className="grid gap-5 md:grid-cols-3">
            {USE_CASES.map((useCase) => (
              <div key={useCase.role} className="group relative overflow-hidden rounded-2xl border border-white/8 bg-white/[0.035] p-6 backdrop-blur-xl transition-all duration-300 hover:-translate-y-1 hover:border-white/18 hover:shadow-2xl hover:shadow-emerald-500/5">
                <span className={`inline-block rounded-full bg-gradient-to-r ${useCase.gradient} px-3 py-1 text-xs font-bold text-slate-950`}>
                  {useCase.role}
                </span>
                <h3 className="mt-4 font-display text-2xl font-bold text-white">{useCase.title}</h3>
                <p className="mt-2 text-sm leading-relaxed text-slate-400">{useCase.description}</p>
                <ul className="mt-5 space-y-2.5">
                  {useCase.features.map((feature) => (
                    <li key={feature} className="flex items-center gap-2 text-sm text-slate-300">
                      <span className="flex h-4 w-4 items-center justify-center rounded-full bg-emerald-400/15 text-emerald-300">
                        <Check className="h-2.5 w-2.5" />
                      </span>
                      {feature}
                    </li>
                  ))}
                </ul>
                <Link
                  to={useCase.link}
                  className={`mt-6 inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-gradient-to-r ${useCase.gradient} px-4 py-2.5 text-sm font-semibold text-slate-950 transition hover:-translate-y-0.5 hover:opacity-95`}
                >
                  {useCase.cta}
                  <ArrowUpRight className="h-3.5 w-3.5" />
                </Link>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* CTA */}
      <section className="relative z-10 px-4 pb-20 sm:px-6 lg:px-8">
        <div className="mx-auto max-w-5xl">
          <div className="relative overflow-hidden rounded-3xl border border-emerald-400/20 bg-gradient-to-br from-emerald-400/10 via-teal-400/5 to-violet-500/10 p-10 text-center backdrop-blur-xl sm:p-14">
            <div className="pointer-events-none absolute -right-24 -top-24 h-64 w-64 rounded-full bg-emerald-400/15 blur-3xl" />
            <div className="pointer-events-none absolute -bottom-24 -left-24 h-64 w-64 rounded-full bg-violet-500/15 blur-3xl" />
            <div className="relative">
              <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-2xl bg-gradient-to-br from-emerald-400 to-teal-500 shadow-lg shadow-emerald-500/30">
                <Sparkles className="h-5 w-5 text-slate-950" />
              </div>
              <h2 className="font-display text-3xl font-bold text-white sm:text-4xl">Ready to transform your finances?</h2>
              <p className="mx-auto mt-3 max-w-xl text-slate-400">
                Join thousands of businesses using ARTHA for intelligent financial management.
              </p>
              <div className="mt-7 flex flex-col justify-center gap-3 sm:flex-row">
                <Link
                  to="/login?mode=signup"
                  className="btn-shine pressable inline-flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-emerald-400 to-teal-500 px-7 py-3.5 text-base font-semibold text-slate-950 shadow-xl shadow-emerald-500/25 transition hover:-translate-y-0.5"
                >
                  Get started free
                  <ArrowRight className="h-4 w-4" />
                </Link>
                <Link
                  to="/login"
                  className="pressable inline-flex items-center justify-center rounded-xl border border-white/12 bg-white/5 px-7 py-3.5 text-base font-semibold text-white transition hover:border-white/25 hover:bg-white/10"
                >
                  Sign in
                </Link>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Footer */}
      <footer className="relative z-10 border-t border-white/8 px-4 py-12 sm:px-6 lg:px-8">
        <div className="mx-auto max-w-7xl">
          <div className="mb-9 grid gap-8 md:grid-cols-4">
            <div>
              <Link to="/" className="mb-4 flex items-center gap-3">
                <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-emerald-400 via-teal-500 to-cyan-500">
                  <Wallet className="h-5 w-5 text-slate-950" />
                </div>
                <span className="font-display text-xl font-bold text-white">Artha</span>
              </Link>
              <p className="text-sm leading-relaxed text-slate-400">
                AI-powered financial intelligence for modern businesses.
              </p>
              <div className="mt-4 inline-flex items-center gap-2 rounded-full border border-emerald-400/20 bg-emerald-400/10 px-3 py-1 text-[11px] font-semibold text-emerald-300">
                <LockKeyhole className="h-3 w-3" /> Hash-chain secured
              </div>
            </div>

            {[
              { title: 'Product', links: [['Features', '#features'], ['Solutions', '#use-cases'], ['Integrations', '#features']] },
              { title: 'Resources', links: [['Documentation', '#'], ['API reference', '#'], ['Help center', '#']] },
              { title: 'Legal', links: [['Privacy', '#'], ['Terms', '#'], ['Security', '#']] },
            ].map((column) => (
              <div key={column.title}>
                <h4 className="mb-4 text-sm font-semibold text-white">{column.title}</h4>
                <ul className="space-y-2.5">
                  {column.links.map(([label, href]) => (
                    <li key={label}>
                      <a href={href} className="text-sm text-slate-400 transition-colors hover:text-white">{label}</a>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>

          <div className="flex flex-col items-center justify-between gap-4 border-t border-white/8 pt-8 md:flex-row">
            <p className="text-sm text-slate-500">© 2026 Artha by BHIV. All rights reserved.</p>
            <div className="flex items-center gap-4">
              <Link to="/login" className="text-sm text-slate-400 transition-colors hover:text-white">Sign in</Link>
              <Link
                to="/login?mode=signup"
                className="rounded-lg bg-gradient-to-r from-emerald-400 to-teal-500 px-4 py-2 text-sm font-semibold text-slate-950 transition hover:opacity-95"
              >
                Get started
              </Link>
            </div>
          </div>
        </div>
      </footer>
    </div>
  );
}
