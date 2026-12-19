/**
 * MITRA evidence envelope — mandate §3F.
 *
 * Every MITRA answer must carry: source + reporting period + freshness +
 * calculation + supporting evidence. This module builds that envelope from
 * *truthful* descriptions of the queries actually executed in
 * `mitra.service.js` plus values scanned from the real result data — no
 * numbers, dates or sources are ever invented here. The envelope is:
 *
 *   - returned on the API response (`data.evidence`) so it is machine
 *     verifiable regardless of what the external LLM replies, and
 *   - injected into the LLM prompt as an `[EVIDENCE]` block with an
 *     instruction to cite it for every figure.
 *
 * Three builders:
 *   buildCapability — a named ARTHA capability produced the answer data
 *   buildContext    — general question answered from gathered financial context
 *   buildStatement  — bank-statement conversational analysis
 */

const IDENTIFIER_FIELDS = [
  'invoiceNumber', 'entryNumber', 'expenseNumber', 'eventId',
  'paymentReference', 'filename', 'customerId', 'vendorId', 'dealerCode',
  'agentCode', 'filingNumber',
];

const DATE_FIELDS = [
  'invoiceDate', 'dueDate', 'date', 'createdAt', 'updatedAt',
  'uploadedAt', 'timestamp', 'lastActionAt', 'filedAt', 'completedAt',
];

/**
 * Per-handler registry: what was queried and how the figure is derived.
 * Every entry mirrors the actual implementation in mitra.service.js —
 * keep in sync when a handler changes.
 */
const HANDLER_REGISTRY = {
  getRevenue: {
    sources: [{ collection: 'AccountBalance', query: 'all balances, account populated (code, name, type)' }],
    calculation: ['revenue = Σ |balance| over accounts where type = "Income"'],
    periodBasis: 'cumulative — account balances are all-time, as-of now',
  },
  getExpenses: {
    sources: [{ collection: 'AccountBalance', query: 'all balances, account populated (code, name, type)' }],
    calculation: ['expenses = Σ |balance| over accounts where type = "Expense"'],
    periodBasis: 'cumulative — account balances are all-time, as-of now',
  },
  getProfitLoss: {
    sources: [{ collection: 'AccountBalance', query: 'all balances (income + expense groups)' }],
    calculation: [
      'revenue = Σ |Income balances|',
      'expenses = Σ |Expense balances|',
      'netProfit = revenue − expenses',
    ],
    periodBasis: 'cumulative — account balances are all-time, as-of now',
  },
  getBalanceSheet: {
    sources: [{ collection: 'AccountBalance', query: 'all balances grouped by account type' }],
    calculation: [
      'assets = Σ balances where type = "Asset"',
      'liabilities = Σ balances where type = "Liability"',
      'equity = Σ balances where type = "Equity"',
      'balanced = |assets − liabilities − equity| < 0.01',
    ],
    periodBasis: 'cumulative position — as-of now',
  },
  getCashFlow: {
    sources: [{ collection: 'AccountBalance', query: 'accounts whose code matches /cash|bank|1010|1020/' }],
    calculation: ['totalCash = Σ balance over matching cash/bank accounts'],
    periodBasis: 'cumulative position — as-of now',
  },
  getOverdueInvoices: {
    sources: [{
      collection: 'Invoice',
      query: 'status ∈ [sent, partial] AND type ≠ purchase AND dueDate < now',
    }],
    calculation: [
      'outstanding per invoice = totalAmount − amountPaid',
      'totalOutstanding = Σ outstanding',
    ],
    periodBasis: 'as-of now (invoices past dueDate)',
  },
  getGSTStatus: {
    sources: [{
      collection: 'JournalEntry',
      query: 'POSTED entries, $unwind gstDetails, $group by gstDetails.taxType',
    }],
    calculation: ['amount per taxType = Σ gstDetails.amount over posted entries'],
    periodBasis: 'cumulative — all posted journal entries, as-of now',
  },
  getTDSStatus: {
    sources: [{ collection: 'TDSEntry', query: 'all entries, newest first, limit 20' }],
    calculation: ['totalTDS = Σ tdsAmount over the returned entries'],
    periodBasis: 'newest 20 TDS entries, as-of now',
  },
  getTrialBalance: {
    sources: [{ collection: 'AccountBalance', query: 'all balances grouped by account type' }],
    calculation: [
      'totalDebits = Σ max(0, balance) for Asset|Expense accounts',
      'totalCredits = Σ max(0, balance) for Liability|Equity|Income accounts',
      'balanced = |totalDebits − totalCredits| < 0.01',
    ],
    periodBasis: 'cumulative — as-of now',
  },
  getAgedReceivables: {
    sources: [{ collection: 'Invoice', query: 'status ∈ [sent, partial] AND type ≠ purchase' }],
    calculation: [
      'outstanding = totalAmount − amountPaid',
      'daysPastDue = now − dueDate',
      'bucket = current | 1-30 | 31-60 | 61-90 by daysPastDue',
    ],
    periodBasis: 'as-of now',
  },
  getDashboard: {
    sources: [
      { collection: 'AccountBalance', query: 'income + expense groups' },
      { collection: 'Invoice', query: 'overdue sales invoices (status ∈ [sent, partial], type ≠ purchase, dueDate < now)' },
    ],
    calculation: [
      'revenue/expenses from AccountBalance groups',
      'netProfit = revenue − expenses',
      'overdueInvoices / totalOutstanding from the overdue invoice query',
    ],
    periodBasis: 'cumulative, as-of now',
  },
  getTopExpenses: {
    sources: [{ collection: 'Expense', query: 'status ∈ [approved, recorded], sorted totalAmount desc, limit 10' }],
    calculation: ['ordered by totalAmount descending; no aggregation applied'],
    periodBasis: 'newest/largest 10 recorded expenses, as-of now',
  },
  getVendorPayments: {
    sources: [{ collection: 'Expense', query: 'aggregate $match status ∈ [approved, recorded], $group by vendor' }],
    calculation: ['total per vendor = Σ totalAmount; transactions = count'],
    periodBasis: 'cumulative — all approved/recorded expenses',
  },
  getGSTPayments: {
    sources: [{
      collection: 'JournalEntry',
      query: 'POSTED entries with gstDetails.taxType ∈ [CGST, SGST, IGST], $group by taxType',
    }],
    calculation: ['amount per taxType = Σ gstDetails.amount'],
    periodBasis: 'cumulative — all posted journal entries',
  },
  getUnmatchedTransactions: {
    sources: [],
    calculation: ['no computation performed — requires a bank statement upload first'],
    periodBasis: 'n/a — guidance response',
  },
  getDuplicateTransactions: {
    sources: [],
    calculation: ['no computation performed — requires a bank statement upload first'],
    periodBasis: 'n/a — guidance response',
  },
  explainExpenses: {
    sources: [{ collection: 'AccountBalance', query: 'expense-group balances (via getExpenses)' }],
    calculation: ['topCategories = first 3 expense accounts ordered by balance desc'],
    periodBasis: 'cumulative — as-of now',
  },
  compareQuarters: {
    sources: [{
      collection: 'Expense',
      query: 'status ∈ [approved, recorded], $group by current calendar quarter vs previous calendar quarter',
    }],
    calculation: ['changePercent = (current − previous) / previous × 100'],
    periodBasis: 'current vs previous calendar quarter',
  },
  generateReport: {
    sources: [],
    calculation: ['no computation performed — pointer to /api/v1/reports/ endpoints'],
    periodBasis: 'n/a — guidance response',
  },
  uploadStatement: {
    sources: [],
    calculation: ['no computation performed — pointer to POST /api/v1/statements/upload'],
    periodBasis: 'n/a — guidance response',
  },
};

/** Context sources used when no capability matched (mirrors gatherFinancialContext). */
function contextSources(ctx, role) {
  const sources = [
    { collection: 'JournalEntry', query: 'POSTED entries, newest 20', records: ctx.recent_journal_entries?.length },
    { collection: 'Invoice', query: 'all invoices, newest 10 (incl. purchases)', records: ctx.recent_invoices?.length },
    { collection: 'Expense', query: 'status ∈ [approved, recorded], newest 10', records: ctx.recent_expenses?.length },
    { collection: 'AccountBalance', query: 'all balances, account populated', records: ctx.account_balances?.length },
    { collection: 'JournalEntry', query: 'gstDetails aggregated by taxType (role: gst.view)', records: Array.isArray(ctx.gst_summary) ? ctx.gst_summary.length : undefined },
    { collection: 'TDSEntry', query: 'newest 10 (role: tds.view)', records: Array.isArray(ctx.tds_entries) ? ctx.tds_entries.length : undefined },
    { collection: 'BankStatement', query: 'newest 5 uploads (role: statements.view)', records: Array.isArray(ctx.statements) ? ctx.statements.length : undefined },
  ];
  return sources;
}

function isDateLike(v) {
  if (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}/.test(v)) {
    const d = new Date(v);
    return !Number.isNaN(d.getTime()) && d.getFullYear() > 2000;
  }
  if (v instanceof Date) return !Number.isNaN(v.getTime()) && v.getFullYear() > 2000;
  return false;
}

/** Depth-limited walk collecting values of the given keys. */
function walkKeys(node, keys, out, depth = 0) {
  if (node == null || depth > 5) return;
  if (Array.isArray(node)) {
    for (const item of node) walkKeys(item, keys, out, depth + 1);
    return;
  }
  if (typeof node !== 'object') return;
  for (const [k, v] of Object.entries(node)) {
    if (keys.includes(k)) out.push({ key: k, value: v });
    walkKeys(v, keys, out, depth + 1);
  }
}

function collectDates(data) {
  const hits = [];
  walkKeys(data, DATE_FIELDS, hits);
  let min = null;
  let max = null;
  for (const { value } of hits) {
    const d = isDateLike(value) ? new Date(value) : null;
    if (!d) continue;
    if (!min || d < min) min = d;
    if (!max || d > max) max = d;
  }
  return { min, max };
}

function collectIdentifiers(data) {
  const hits = [];
  walkKeys(data, IDENTIFIER_FIELDS, hits);
  const seen = new Set();
  const out = [];
  for (const { value } of hits) {
    const s = typeof value === 'string' ? value : String(value ?? '');
    if (!s || s === 'undefined' || s === '[object Object]') continue;
    if (seen.has(s)) continue;
    seen.add(s);
    out.push(s);
    if (out.length >= 10) break;
  }
  return out;
}

/** Record counts for top-level arrays in the result (supporting evidence volume). */
function collectCounts(data) {
  const counts = {};
  if (data && typeof data === 'object' && !Array.isArray(data)) {
    for (const [k, v] of Object.entries(data)) {
      if (Array.isArray(v)) counts[k] = v.length;
      else if (typeof v === 'number' && /^(count|total)/i.test(k)) counts[k] = v;
    }
  }
  return counts;
}

function envelopeBase({ kind, capability, handler, role, traceId }) {
  const now = new Date();
  return {
    version: '1.0',
    kind,
    capability: capability || null,
    handler: handler || null,
    role: role || null,
    traceId: traceId || null,
    generatedAt: now.toISOString(),
    _now: now,
  };
}

function finalize(env, data, basis) {
  const { min, max } = collectDates(data);
  const dataAsOf = max ? max.toISOString() : null;
  env.period = {
    basis,
    from: min ? min.toISOString() : null,
    to: max ? max.toISOString() : null,
  };
  env.freshness = {
    asOf: env.generatedAt,
    dataAsOf,
  };
  env.records = collectIdentifiers(data);
  const counts = collectCounts(data);
  if (Object.keys(counts).length > 0) env.recordCounts = counts;
  delete env._now;
  return env;
}

/** Evidence for a named capability result (data came from a specific handler). */
function buildCapability({ handler, capability, role, data, traceId }) {
  const reg = HANDLER_REGISTRY[handler] || {
    sources: [],
    calculation: ['handler not in evidence registry — inspect ' + String(handler)],
    periodBasis: 'unknown',
  };
  const env = envelopeBase({ kind: 'capability', capability, handler, role, traceId });
  env.sources = reg.sources.map(s => ({ ...s }));
  env.calculation = [...reg.calculation];
  return finalize(env, data, reg.periodBasis);
}

/** Evidence for a general question answered from gathered financial context. */
function buildContext({ ctx, role, traceId, deniedCapability }) {
  const env = envelopeBase({ kind: 'context', capability: null, handler: 'gatherFinancialContext', role, traceId });
  env.sources = contextSources(ctx, role);
  env.calculation = [
    'summary totals = Σ |balance| over AccountBalance income/expense groups',
    'financial_year follows the Indian FY (April–March) of the current date',
  ];
  if (deniedCapability) {
    env.permissionDenied = deniedCapability;
  }
  return finalize(env, ctx, `financial context snapshot for FY ${ctx.financial_year}, as-of ${ctx.current_date}`);
}

/** Evidence for bank-statement conversational analysis. */
function buildStatement({ statement, ctx, role, traceId }) {
  const env = envelopeBase({ kind: 'statement', capability: 'statements.view', handler: 'analyzeStatement', role, traceId });
  env.sources = [
    ...(statement ? [{
      collection: 'BankStatement',
      query: `statement ${statement.filename || statement._id} (status: ${statement.status || 'n/a'})`,
      records: Array.isArray(statement.transactions) ? statement.transactions.length : undefined,
    }] : []),
    ...contextSources(ctx, role).slice(0, 4),
  ];
  env.calculation = [
    'statement figures come from the uploaded statement rows; no aggregation applied by MITRA',
    'financial totals come from the AccountBalance context (see sources)',
  ];
  const data = { ...ctx, ...(statement ? { statement } : {}) };
  const basis = statement
    ? `statement uploaded ${statement.uploadedAt ? new Date(statement.uploadedAt).toISOString() : 'unknown date'} + financial context ${ctx.current_date}`
    : `financial context snapshot ${ctx.current_date}`;
  return finalize(env, data, basis);
}

export default {
  buildCapability,
  buildContext,
  buildStatement,
  HANDLER_REGISTRY,
};
