import ChartOfAccounts from '../models/ChartOfAccounts.js';
import JournalEntry from '../models/JournalEntry.js';
import Invoice from '../models/Invoice.js';
import Decimal from 'decimal.js';
import logger from '../config/logger.js';

const CASH_ACCOUNT_CODES = ['1000', '1010'];
const OPEN_STATUS = ['sent', 'partial', 'overdue'];

function startOfDay(d) {
  const x = new Date(d);
  x.setHours(0, 0, 0, 0);
  return x;
}

function addDays(d, n) {
  const x = new Date(d);
  x.setDate(x.getDate() + n);
  return x;
}

function iso(d) {
  return d.toISOString().slice(0, 10);
}

/**
 * Cash-flow FORECAST (Day 4, mandate §D).
 *
 * Forward-looking projection built from:
 *   opening cash  — ACTUAL: net of posted journal entries on cash accounts
 *                   (1000/1010) up to end of today;
 *   inflows       — ACTUAL COMMITMENTS: open sales invoices (amount due) by
 *                   due date (+ optional collection delay assumption);
 *   outflows      — ACTUAL COMMITMENTS: open purchase bills by due date.
 *
 * This is explicitly `type: 'forecast'` — estimates, never actuals, and it
 * never writes to the ledger.
 */
class ForecastService {
  async getCashFlowForecast({
    horizonDays = 90,
    granularity = 'week',
    collectionDelayDays = 0,
  } = {}) {
    const horizon = Math.min(Math.max(parseInt(horizonDays, 10) || 90, 7), 365);
    const gran = ['week', 'month'].includes(granularity) ? granularity : 'week';
    const delay = Math.min(Math.max(parseInt(collectionDelayDays, 10) || 0, 0), 90);

    const today = startOfDay(new Date());
    const endOfToday = new Date(today);
    endOfToday.setHours(23, 59, 59, 999);
    const horizonEnd = addDays(today, horizon);

    // ── 1. Opening cash (actual, from the ledger) ─────────────────────
    const cashAccounts = await ChartOfAccounts.find({
      code: { $in: CASH_ACCOUNT_CODES },
      isActive: true,
    }).select('code name');
    const cashIds = cashAccounts.map((a) => a._id);

    let opening = new Decimal(0);
    if (cashIds.length) {
      const posted = await JournalEntry.find({
        status: { $in: ['POSTED', 'posted'] },
        date: { $lte: endOfToday },
        'lines.account': { $in: cashIds },
      }).populate('lines.account', 'code type');
      for (const entry of posted) {
        for (const line of entry.lines || []) {
          if (!line.account || !cashIds.some((id) => String(id) === String(line.account._id))) continue;
          opening = opening
            .plus(new Decimal(line.debit || 0))
            .minus(new Decimal(line.credit || 0));
        }
      }
    }

    // ── 2. Open commitments with a due date inside the horizon ────────
    const openInvoices = await Invoice.find({
      status: { $in: OPEN_STATUS },
      dueDate: { $lte: horizonEnd },
    }).select('invoiceNumber type customerName vendorName totalAmount amountPaid dueDate status');

    const inflows = [];
    const outflows = [];
    let excludedNoDue = 0;

    for (const inv of openInvoices) {
      const due = new Decimal(inv.totalAmount || 0).minus(new Decimal(inv.amountPaid || 0));
      if (due.lte(0)) continue; // fully paid — nothing to project
      const baseDate = startOfDay(inv.dueDate);
      if (inv.type === 'purchase') {
        // Pay on due date; overdue bills land in today's bucket.
        const when = baseDate < today ? today : baseDate;
        outflows.push({
          source: 'invoice',
          ref: inv.invoiceNumber,
          party: inv.vendorName || inv.customerName || null,
          dueDate: iso(baseDate),
          bucketDate: iso(when),
          amount: due.toString(),
          status: inv.status,
        });
      } else {
        // Collect on due date + assumed delay; overdue receivables land today.
        const target = addDays(baseDate, delay);
        const when = target < today ? today : target;
        inflows.push({
          source: 'invoice',
          ref: inv.invoiceNumber,
          party: inv.customerName || null,
          dueDate: iso(baseDate),
          bucketDate: iso(when),
          amount: due.toString(),
          status: inv.status,
        });
      }
    }

    // ── 3. Buckets ────────────────────────────────────────────────────
    const buckets = [];
    if (gran === 'week') {
      for (let i = 0; i * 7 <= horizon; i++) {
        const from = addDays(today, i * 7);
        const to = new Date(Math.min(addDays(today, i * 7 + 6).getTime(), horizonEnd.getTime()));
        if (from > horizonEnd) break;
        buckets.push({ index: i, from: iso(from), to: iso(to), label: iso(from) });
      }
    } else {
      let cursor = new Date(today);
      let idx = 0;
      while (cursor <= horizonEnd) {
        const monthEnd = new Date(cursor.getFullYear(), cursor.getMonth() + 1, 0);
        const to = new Date(Math.min(monthEnd.getTime(), horizonEnd.getTime()));
        buckets.push({ index: idx, from: iso(cursor), to: iso(to), label: iso(cursor).slice(0, 7) });
        cursor = addDays(to, 1);
        idx++;
      }
    }

    const bucketFor = (dateStr) => {
      const d = startOfDay(new Date(dateStr + 'T00:00:00Z'));
      for (const b of buckets) {
        const bFrom = new Date(b.from + 'T00:00:00Z');
        const bTo = new Date(b.to + 'T00:00:00Z');
        if (d >= bFrom && d <= bTo) return b;
      }
      return null; // outside horizon (only reachable for delay-pushed dates)
    };

    for (const b of buckets) {
      b.inflow = '0';
      b.outflow = '0';
      b.net = '0';
      b.closingBalance = '0';
      b.items = [];
    }

    let inflowTotal = new Decimal(0);
    let outflowTotal = new Decimal(0);
    let unbucketed = 0;

    for (const item of inflows) {
      const b = bucketFor(item.bucketDate);
      if (!b) { unbucketed++; continue; }
      b.items.push({ direction: 'inflow', ...item });
      b.inflow = new Decimal(b.inflow).plus(item.amount).toString();
      inflowTotal = inflowTotal.plus(item.amount);
    }
    for (const item of outflows) {
      const b = bucketFor(item.bucketDate);
      if (!b) { unbucketed++; continue; }
      b.items.push({ direction: 'outflow', ...item });
      b.outflow = new Decimal(b.outflow).plus(item.amount).toString();
      outflowTotal = outflowTotal.plus(item.amount);
    }

    let running = opening;
    for (const b of buckets) {
      const net = new Decimal(b.inflow).minus(b.outflow);
      running = running.plus(net);
      b.net = net.toString();
      b.closingBalance = running.toString();
    }

    const closing = running;

    const assumptions = [
      'Opening cash is ACTUAL: net of posted journal entries on cash accounts (1000, 1010) up to end of today.',
      `Open sales invoices are collected on their due date${delay ? ` plus an assumed ${delay}-day collection delay` : ''}.`,
      'Open purchase bills are paid on their due date; overdue bills are placed in the current bucket.',
      'Only sent/partial/overdue invoices with a due date inside the horizon are included — drafts, cancelled and fully paid documents are excluded.',
      'No recurring or discretionary spend is modelled: outflows are a floor, not a complete forecast.',
      `Granularity: ${gran}; horizon: ${horizon} days.`,
    ];

    logger.info('[Forecast] cash-flow forecast generated', {
      horizon, gran, inflows: inflows.length, outflows: outflows.length,
    });

    return {
      type: 'forecast',
      disclaimer: 'Projection built from known commitments — ESTIMATES, not actuals. Never post a forecast to the ledger.',
      generatedAt: new Date().toISOString(),
      horizon: { days: horizon, from: iso(today), to: iso(horizonEnd) },
      granularity: gran,
      collectionDelayDays: delay,
      openingCash: {
        amount: opening.toString(),
        basis: 'ACTUAL — posted journal entries on cash accounts (1000, 1010) through today',
        accounts: cashAccounts.map((a) => ({ code: a.code, name: a.name })),
      },
      buckets,
      totals: {
        inflow: inflowTotal.toString(),
        outflow: outflowTotal.toString(),
        net: inflowTotal.minus(outflowTotal).toString(),
        closingBalance: closing.toString(),
      },
      assumptions,
      recordCounts: {
        inflows: inflows.length,
        outflows: outflows.length,
        unbucketed,
      },
    };
  }
}

export default new ForecastService();
