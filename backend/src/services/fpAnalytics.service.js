import Decimal from 'decimal.js';
import Invoice from '../models/Invoice.js';
import Expense from '../models/Expense.js';
import JournalEntry from '../models/JournalEntry.js';
import ChartOfAccounts from '../models/ChartOfAccounts.js';
import logger from '../config/logger.js';

/**
 * FP&A analytics — Tier 2 items 10 & 11:
 *   - profitability by product / customer (project dimension: Day 4)
 *   - scenario modelling + financial risk indicators
 *
 * Rules honoured here:
 *   - ARTHA owns accounting truth: every number is derived from actual,
 *     non-draft documents or POSTED journal lines. Estimates are never
 *     mixed into actuals; the scenario endpoint labels its output as a
 *     projection and keeps it in a separate envelope.
 *   - All queries run under the request's workspace scope (companyScope
 *     plugin), so a tenant only ever analyses its own books.
 */

const SALES_STATUSES = { $nin: ['draft', 'cancelled'] };
const PURCHASE_STATUSES = { $nin: ['draft', 'cancelled'] };

function requireRange(startDate, endDate) {
  if (!startDate || !endDate) {
    throw Object.assign(new Error('Start date and end date are required'), { status: 400 });
  }
  const start = new Date(startDate);
  const end = new Date(endDate);
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) {
    throw Object.assign(new Error('Invalid start or end date'), { status: 400 });
  }
  // Date-only end dates mean "through that day".
  end.setHours(23, 59, 59, 999);
  if (end < start) {
    throw Object.assign(new Error('End date must not precede start date'), { status: 400 });
  }
  return { start, end };
}

function lineValue(line) {
  if (line.amount !== undefined && line.amount !== null && line.amount !== '') {
    return new Decimal(line.amount);
  }
  return new Decimal(line.quantity || 0).times(new Decimal(line.unitPrice || 0));
}

function invoiceRevenue(invoice) {
  if (invoice.subtotal !== undefined && invoice.subtotal !== null && invoice.subtotal !== '') {
    return new Decimal(invoice.subtotal);
  }
  // Older documents may only carry total/tax.
  return new Decimal(invoice.totalAmount || 0).minus(new Decimal(invoice.taxAmount || 0));
}

class FPAnalyticsService {
  /**
   * Tier 2 item 10 — profitability by customer or by product.
   * Revenue: taxable value (excl. GST) of non-draft, non-cancelled sales
   * invoices dated in range. Costs: line values of purchase bills dated in
   * range (product dimension only — ARTHA records no customer-attributable
   * direct costs; expenses carry vendor/category, not customer).
   */
  async getProfitability({ dimension = 'customer', startDate, endDate }) {
    if (!['customer', 'product'].includes(dimension)) {
      throw Object.assign(new Error("dimension must be 'customer' or 'product'"), { status: 400 });
    }
    const { start, end } = requireRange(startDate, endDate);
    const range = { invoiceDate: { $gte: start, $lte: end } };

    const rows = new Map(); // key -> { revenue: Decimal, cost: Decimal }
    const row = (key) => {
      if (!rows.has(key)) rows.set(key, { revenue: new Decimal(0), cost: new Decimal(0) });
      return rows.get(key);
    };

    const sales = await Invoice.find({
      type: { $ne: 'purchase' },
      status: SALES_STATUSES,
      ...range,
    }).select('customerName customerEmail subtotal totalAmount taxAmount lines items invoiceDate');

    for (const inv of sales) {
      if (dimension === 'customer') {
        const key = inv.customerName || inv.customerEmail || 'Unknown customer';
        row(key).revenue = row(key).revenue.plus(invoiceRevenue(inv));
      } else {
        const lines = (inv.lines && inv.lines.length) ? inv.lines : (inv.items || []);
        for (const line of lines) {
          const key = line.description || 'Unnamed item';
          row(key).revenue = row(key).revenue.plus(lineValue(line));
        }
      }
    }

    if (dimension === 'product') {
      const purchases = await Invoice.find({
        type: 'purchase',
        status: PURCHASE_STATUSES,
        ...range,
      }).select('lines items invoiceDate');

      for (const bill of purchases) {
        const lines = (bill.lines && bill.lines.length) ? bill.lines : (bill.items || []);
        for (const line of lines) {
          const key = line.description || 'Unnamed item';
          row(key).cost = row(key).cost.plus(lineValue(line));
        }
      }
    }

    const outRows = [...rows.entries()].map(([key, v]) => {
      const margin = v.revenue.minus(v.cost);
      const marginPct = v.revenue.isZero()
        ? null
        : margin.dividedBy(v.revenue).times(100).toDecimalPlaces(2).toNumber();
      return {
        key,
        revenue: v.revenue.toString(),
        cost: v.cost.toString(),
        margin: margin.toString(),
        marginPct,
      };
    }).sort((a, b) => new Decimal(b.revenue).cmp(new Decimal(a.revenue)) || a.key.localeCompare(b.key));

    const totals = outRows.reduce(
      (acc, r) => ({
        revenue: acc.revenue.plus(new Decimal(r.revenue)),
        cost: acc.cost.plus(new Decimal(r.cost)),
        margin: acc.margin.plus(new Decimal(r.margin)),
      }),
      { revenue: new Decimal(0), cost: new Decimal(0), margin: new Decimal(0) },
    );

    return {
      dimension,
      startDate: start.toISOString().split('T')[0],
      endDate: endDate,
      basis: 'actuals — non-draft invoices dated in range (excl. GST)',
      rows: outRows,
      totals: {
        revenue: totals.revenue.toString(),
        cost: totals.cost.toString(),
        margin: totals.margin.toString(),
        marginPct: totals.revenue.isZero()
          ? null
          : totals.margin.dividedBy(totals.revenue).times(100).toDecimalPlaces(2).toNumber(),
        rows: outRows.length,
      },
      assumptions: [
        'Revenue = taxable value (excl. GST) of non-draft sales invoices dated in range.',
        'Product costs = line values of purchase bills dated in range; ARTHA records no customer-attributable direct costs (expenses carry vendor/category only), so customer-dimension cost is 0 and margin equals revenue.',
        'Operating expenses are period overhead and are excluded from direct margin — see profit-loss for the full result.',
        'Actuals only: estimates and forecasts are never mixed into this report.',
      ],
    };
  }

  /**
   * Risk indicators (Tier 2 item 11) — derived from actuals only.
   * Thresholds are internal policy constants documented in `thresholds`;
   * they are configuration, not external market data.
   */
  async getRiskIndicators({ asOfDate } = {}) {
    const asOf = asOfDate ? new Date(asOfDate) : new Date();
    if (Number.isNaN(asOf.getTime())) {
      throw Object.assign(new Error('Invalid asOfDate'), { status: 400 });
    }
    asOf.setHours(23, 59, 59, 999);
    const ninetyDaysAgo = new Date(asOf.getTime() - 90 * 86400000);

    // ── Ledger side: posted journal lines as of asOf ────────────────────
    const accounts = await ChartOfAccounts.find({ isActive: true })
      .select('code name type subtype');
    const acctById = new Map(accounts.map((a) => [String(a._id), a]));

    const posted = await JournalEntry.find({
      status: { $in: ['POSTED', 'posted'] },
      date: { $lte: asOf },
    }).select('lines date');

    const windowPosted = posted.filter((e) => new Date(e.date) >= ninetyDaysAgo);

    const netByAccount = new Map(); // accountId -> Decimal (debit - credit)
    const accumulate = (entries) => {
      const map = new Map();
      for (const e of entries) {
        for (const l of e.lines || []) {
          if (!l.account) continue;
          const id = String(l.account);
          const cur = map.get(id) || new Decimal(0);
          map.set(id, cur.plus(new Decimal(l.debit || 0)).minus(new Decimal(l.credit || 0)));
        }
      }
      return map;
    };
    const netAll = accumulate(posted);
    const netWindow = accumulate(windowPosted);

    let currentAssets = new Decimal(0);
    let currentLiabilities = new Decimal(0);
    let cash = new Decimal(0);
    let outputGst = new Decimal(0);
    let revenue90 = new Decimal(0);
    let expenses90 = new Decimal(0);

    for (const [id, net] of netAll) {
      const acct = acctById.get(id);
      if (!acct) continue;
      if (acct.type === 'Asset') {
        // Fixed assets are not current; accounts without a subtype are
        // treated as current (documented assumption — see below).
        if (acct.subtype !== 'Fixed Asset') currentAssets = currentAssets.plus(net);
        if (acct.code === '1000' || acct.code === '1010') cash = cash.plus(net);
      } else if (acct.type === 'Liability') {
        // No maturity data is recorded, so every liability is treated as
        // current (conservative for the current ratio).
        currentLiabilities = currentLiabilities.plus(net);
        // Output GST (2311/2312/2313) doubles as the GST exposure metric.
        if (acct.code === '2311' || acct.code === '2312' || acct.code === '2313') {
          outputGst = outputGst.plus(net);
        }
      }
    }

    for (const [id, net] of netWindow) {
      const acct = acctById.get(id);
      if (!acct) continue;
      // net = debit - credit: Income is credit-positive (-net), Expense is
      // debit-positive (net). Signed, not absolute, so refunds contra-revenue.
      if (acct.type === 'Income') revenue90 = revenue90.minus(net);
      if (acct.type === 'Expense') expenses90 = expenses90.plus(net);
    }

    // ── Invoice side: receivables ageing ───────────────────────────────
    const openInvoices = await Invoice.find({
      type: { $ne: 'purchase' },
      status: { $nin: ['draft', 'cancelled', 'paid'] },
    }).select('invoiceNumber dueDate totalAmount amountPaid amountDue status');

    let totalReceivable = new Decimal(0);
    let overdueReceivable = new Decimal(0);
    for (const inv of openInvoices) {
      const due = new Decimal(inv.totalAmount || 0).minus(new Decimal(inv.amountPaid || 0));
      if (due.isZero() || due.isNegative()) continue;
      totalReceivable = totalReceivable.plus(due);
      if (inv.dueDate && new Date(inv.dueDate) < asOf) {
        overdueReceivable = overdueReceivable.plus(due);
      }
    }

    const pct = (num, den) => (den.isZero() ? null : num.dividedBy(den).times(100).toDecimalPlaces(2).toNumber());
    const num2 = (d) => d.toDecimalPlaces(2).toNumber();

    const overdueRatio = pct(overdueReceivable, totalReceivable);
    const dsoDays = revenue90.isZero()
      ? null
      : totalReceivable.dividedBy(revenue90).times(90).toDecimalPlaces(1).toNumber();
    const currentRatio = currentLiabilities.isZero()
      ? null
      : currentAssets.dividedBy(currentLiabilities).toDecimalPlaces(2).toNumber();
    const avgMonthlyExpense = expenses90.dividedBy(3);
    const cashCoverage = avgMonthlyExpense.isZero()
      ? null
      : cash.dividedBy(avgMonthlyExpense).toDecimalPlaces(1).toNumber();
    const operatingResult90 = revenue90.minus(expenses90);

    const statusOf = (value, { watch, alert, lowerIsWorse }) => {
      if (value === null || value === undefined) return 'UNKNOWN';
      if (lowerIsWorse) {
        if (value < alert) return 'ALERT';
        if (value < watch) return 'WATCH';
        return 'OK';
      }
      if (value > alert) return 'ALERT';
      if (value > watch) return 'WATCH';
      return 'OK';
    };

    const indicators = [
      {
        code: 'AR_OVERDUE_RATIO',
        label: 'Overdue receivables share',
        value: overdueRatio,
        unit: 'percent',
        threshold: { watch: 10, alert: 30, direction: 'higher_is_worse' },
        status: statusOf(overdueRatio, { watch: 10, alert: 30, lowerIsWorse: false }),
        basis: `invoice records: ${num2(overdueReceivable)} overdue of ${num2(totalReceivable)} open`,
      },
      {
        code: 'DSO_DAYS',
        label: 'Days sales outstanding',
        value: dsoDays,
        unit: 'days',
        threshold: { watch: 45, alert: 60, direction: 'higher_is_worse' },
        status: statusOf(dsoDays, { watch: 45, alert: 60, lowerIsWorse: false }),
        basis: 'open receivables / revenue of last 90 posted days x 90',
      },
      {
        code: 'CURRENT_RATIO',
        label: 'Current ratio',
        value: currentRatio,
        unit: 'ratio',
        threshold: { watch: 1.5, alert: 1.0, direction: 'lower_is_worse' },
        status: statusOf(currentRatio, { watch: 1.5, alert: 1.0, lowerIsWorse: true }),
        basis: 'posted journal lines as of date (all assets vs all liabilities)',
      },
      {
        code: 'CASH_COVERAGE_MONTHS',
        label: 'Cash coverage of operating expense',
        value: cashCoverage,
        unit: 'months',
        threshold: { watch: 3, alert: 1, direction: 'lower_is_worse' },
        status: statusOf(cashCoverage, { watch: 3, alert: 1, lowerIsWorse: true }),
        basis: `cash+bank ${num2(cash)} / avg monthly expense ${num2(avgMonthlyExpense)} (90d)`,
      },
      {
        code: 'OPERATING_RESULT_90D',
        label: 'Operating result (revenue - expenses, 90d)',
        value: num2(operatingResult90),
        unit: 'amount',
        threshold: { watch: 0, alert: 0, direction: 'lower_is_worse' },
        status: operatingResult90.isNegative() ? 'ALERT' : 'OK',
        basis: 'posted journal lines, last 90 days',
      },
      {
        code: 'GST_OUTPUT_EXPOSURE',
        label: 'Output GST payable exposure',
        value: num2(outputGst),
        unit: 'amount',
        threshold: null,
        status: 'OK',
        basis: 'posted balances of accounts 2311/2312/2313 (informational)',
      },
    ];

    return {
      asOfDate: asOf.toISOString().split('T')[0],
      basis: 'actuals — posted journal lines and non-draft invoices; no estimates',
      indicators,
      assumptions: [
        'Watch/alert thresholds are internal policy constants (configuration), not external market data.',
        'Cash, current ratio and operating result come from POSTED journal lines as of the date; overdue share and DSO come from invoice records.',
        'No maturity classification is recorded, so all liabilities count as current and fixed assets are excluded from current assets (subtype-based).',
        'DSO uses a 90-day revenue window; with no revenue in the window DSO is reported as unknown, not zero.',
      ],
    };
  }

  /**
   * Scenario modelling (Tier 2 item 11) — what-if projection built on
   * actuals. Output is explicitly labelled a projection and returned
   * separately from the base actuals (estimates never overwrite actuals).
   */
  async runScenario({ startDate, endDate, revenuePct = 0, costPct = 0, delayDays = 0 }) {
    const { start, end } = requireRange(startDate, endDate);

    const rp = Number(revenuePct);
    const cp = Number(costPct);
    const dd = Number(delayDays);
    if ([rp, cp, dd].some((n) => Number.isNaN(n))) {
      throw Object.assign(new Error('revenuePct, costPct and delayDays must be numbers'), { status: 400 });
    }
    if (dd < 0 || dd > 365) {
      throw Object.assign(new Error('delayDays must be between 0 and 365'), { status: 400 });
    }
    if (rp < -100 || rp > 500 || cp < -100 || cp > 500) {
      throw Object.assign(new Error('revenuePct/costPct must be between -100 and 500'), { status: 400 });
    }

    const range = { invoiceDate: { $gte: start, $lte: end } };
    const sales = await Invoice.find({ type: { $ne: 'purchase' }, status: SALES_STATUSES, ...range })
      .select('subtotal totalAmount taxAmount lines items');
    const purchases = await Invoice.find({ type: 'purchase', status: PURCHASE_STATUSES, ...range })
      .select('lines items');
    const expenses = await Expense.find({ status: 'recorded', date: { $gte: start, $lte: end } })
      .select('totalAmount amount date');

    let revenue = new Decimal(0);
    for (const inv of sales) revenue = revenue.plus(invoiceRevenue(inv));

    let directCosts = new Decimal(0);
    for (const bill of purchases) {
      const lines = (bill.lines && bill.lines.length) ? bill.lines : (bill.items || []);
      for (const line of lines) directCosts = directCosts.plus(lineValue(line));
    }

    let opex = new Decimal(0);
    for (const exp of expenses) opex = opex.plus(new Decimal(exp.totalAmount || exp.amount || 0));

    // Cash position from posted journal lines as of period end.
    const accounts = await ChartOfAccounts.find({ isActive: true, code: { $in: ['1000', '1010'] } })
      .select('_id');
    let cash = new Decimal(0);
    if (accounts.length) {
      const cashEntries = await JournalEntry.find({
        status: { $in: ['POSTED', 'posted'] },
        date: { $lte: end },
        'lines.account': { $in: accounts.map((a) => a._id) },
      }).select('lines');
      for (const e of cashEntries) {
        for (const l of e.lines || []) {
          if (!l.account) continue;
          if (!accounts.some((a) => String(a._id) === String(l.account))) continue;
          cash = cash.plus(new Decimal(l.debit || 0)).minus(new Decimal(l.credit || 0));
        }
      }
    }

    const rangeDays = Math.max(1, Math.round((end - start) / 86400000) + 1);
    // Uniform-collection model: delayDays pushes out delayDays/rangeDays of
    // the (shocked) revenue beyond the period end; capped at 100%.
    const delayedFraction = Math.min(Math.max(dd, 0) / rangeDays, 1);

    const build = (revenueShockPct) => {
      const projRevenue = revenue.times(new Decimal(100).plus(revenueShockPct)).dividedBy(100);
      const projDirect = directCosts.times(new Decimal(100).plus(cp)).dividedBy(100);
      const projOpex = opex.times(new Decimal(100).plus(cp)).dividedBy(100);
      const projProfit = projRevenue.minus(projDirect).minus(projOpex);
      const collectedInPeriod = projRevenue.times(new Decimal(1).minus(delayedFraction));
      const cashAtEnd = cash.plus(collectedInPeriod).minus(projDirect).minus(projOpex);
      return {
        projectedRevenue: projRevenue,
        projectedDirectCosts: projDirect,
        projectedOpex: projOpex,
        projectedProfit: projProfit,
        collectedInPeriod,
        cashAtEnd,
      };
    };

    const projection = build(rp);
    const sensitivity = [-20, -10, 0, 10, 20].map((shock) => ({
      revenuePct: shock,
      projectedProfit: build(shock).projectedProfit.toString(),
    }));

    const s = (d) => d.toString();

    return {
      scenarioLabel: 'SCENARIO — modelled projection, not actuals',
      startDate: start.toISOString().split('T')[0],
      endDate: endDate,
      base: {
        basis: 'actuals — non-draft invoices and recorded expenses dated in range',
        revenue: s(revenue),
        directCosts: s(directCosts),
        operatingExpenses: s(opex),
        cashAsOfPeriodEnd: s(cash),
        operatingResult: s(revenue.minus(directCosts).minus(opex)),
      },
      shocks: { revenuePct: rp, costPct: cp, delayDays: dd },
      projection: {
        projectedRevenue: s(projection.projectedRevenue),
        projectedDirectCosts: s(projection.projectedDirectCosts),
        projectedOpex: s(projection.projectedOpex),
        projectedProfit: s(projection.projectedProfit),
        collectedInPeriod: s(projection.collectedInPeriod),
        cashAtPeriodEnd: s(projection.cashAtEnd),
        delayedRevenueFraction: new Decimal(delayedFraction).toDecimalPlaces(4).toNumber(),
      },
      sensitivity,
      assumptions: [
        'Base = actual non-draft invoices and recorded (ledger-posted) expenses dated in range; estimates are never mixed into the base.',
        'revenuePct shocks revenue only; costPct shocks both direct costs and operating expenses.',
        'Collection delay uses a uniform-collection model: delayDays/rangeDays of revenue lands after the period end (capped at 100%).',
        'Cash projection assumes costs are paid in-period; no financing, tax, interest or working-capital seasonality is modelled.',
      ],
    };
  }
}

export default new FPAnalyticsService();
