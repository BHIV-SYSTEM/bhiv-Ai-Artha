import mongoose from 'mongoose';
import Decimal from 'decimal.js';
import JournalEntry from '../models/JournalEntry.js';
import ChartOfAccounts from '../models/ChartOfAccounts.js';

/**
 * Account statement — dated movements for one CoA account with a running
 * balance, built from POSTED journal-entry lines (the same source every
 * report uses, so the statement can never disagree with the trial balance).
 *
 * Balance convention: signed by the account's normalBalance — debit-nature
 * accounts show Σdebit − Σcredit, credit-nature accounts Σcredit − Σdebit,
 * so a healthy cash account reads positive.
 */

/**
 * Pure row builder — no DB access, unit-tested in
 * `tests/accountStatement.test.js`.
 *
 * @param {object} input
 * @param {Array}  input.entries        POSTED entries sorted by date asc,
 *                                      each { _id, entryNumber, date,
 *                                      description, reference, lines[] }
 * @param {string} input.accountId      account the statement is for
 * @param {string} [input.openingBalance] balance before the first row
 * @param {string} [input.normalBalance]  'debit' | 'credit'
 * @returns {{rows, totals, closingBalance}}
 */
export function buildStatementRows({
  entries,
  accountId,
  openingBalance = '0',
  normalBalance = 'debit',
}) {
  const creditNature = normalBalance === 'credit';
  const accountIdStr = String(accountId);
  let running = new Decimal(openingBalance || 0);
  let totalDebits = new Decimal(0);
  let totalCredits = new Decimal(0);
  const rows = [];

  for (const entry of entries || []) {
    for (const line of entry.lines || []) {
      if (String(line.account) !== accountIdStr) continue;
      const debit = new Decimal(line.debit || 0);
      const credit = new Decimal(line.credit || 0);
      totalDebits = totalDebits.plus(debit);
      totalCredits = totalCredits.plus(credit);
      running = creditNature
        ? running.plus(credit).minus(debit)
        : running.plus(debit).minus(credit);
      rows.push({
        jeId: entry._id,
        entryNumber: entry.entryNumber,
        date: entry.date,
        description: entry.description,
        reference: entry.reference || null,
        lineDescription: line.description || null,
        debit: debit.toFixed(2),
        credit: credit.toFixed(2),
        balance: running.toFixed(2),
      });
    }
  }

  return {
    rows,
    totals: { debits: totalDebits.toFixed(2), credits: totalCredits.toFixed(2) },
    closingBalance: running.toFixed(2),
  };
}

const parseDate = (value, field) => {
  if (value === undefined || value === null || value === '') return null;
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) {
    const err = new Error(`Invalid ${field} date`);
    err.statusCode = 400;
    throw err;
  }
  return d;
};

class AccountStatementService {
  /**
   * @param {object}  opts
   * @param {string}  opts.account CoA code (e.g. '1010') or ObjectId
   * @param {string}  [opts.from]  opening-balance cutoff (inclusive range start)
   * @param {string}  [opts.to]    range end (inclusive, end-of-day)
   * @param {number}  [opts.page]
   * @param {number}  [opts.limit]
   */
  async getAccountStatement({ account, from, to, page = 1, limit = 50 }) {
    if (!account) {
      const err = new Error('Account code or id is required');
      err.statusCode = 400;
      throw err;
    }

    // Resolve within the workspace: a foreign tenant's account simply does
    // not exist here (404), never someone else's statement.
    const acctQuery = mongoose.isValidObjectId(account)
      ? { $or: [{ code: account }, { _id: account }] }
      : { code: account };
    const acct = await ChartOfAccounts.findOne(acctQuery);
    if (!acct) {
      const err = new Error('Account not found');
      err.statusCode = 404;
      throw err;
    }

    const fromDate = parseDate(from, 'from');
    const toDate = parseDate(to, 'to');
    if (fromDate && toDate && fromDate > toDate) {
      const err = new Error('from must be before to');
      err.statusCode = 400;
      throw err;
    }

    const statusFilter = { status: { $in: ['POSTED', 'posted'] } };
    const accountFilter = { 'lines.account': acct._id };

    // Opening balance: everything POSTED strictly before the range start.
    // Always two decimals — '0.00' when there is no range or nothing before it.
    let openingBalance = '0.00';
    if (fromDate) {
      const [agg] = await JournalEntry.aggregate([
        {
          $match: {
            ...statusFilter,
            ...accountFilter,
            date: { $lt: fromDate },
          },
        },
        { $unwind: '$lines' },
        { $match: { 'lines.account': acct._id } },
        {
          $group: {
            _id: null,
            debits: { $sum: { $toDouble: '$lines.debit' } },
            credits: { $sum: { $toDouble: '$lines.credit' } },
          },
        },
      ]);
      if (agg) {
        const signed = acct.normalBalance === 'credit';
        const net = signed ? (agg.credits || 0) - (agg.debits || 0) : (agg.debits || 0) - (agg.credits || 0);
        openingBalance = new Decimal(net).toFixed(2);
      }
    }

    const rangeFilter = {};
    if (fromDate) rangeFilter.date = { ...(rangeFilter.date || {}), $gte: fromDate };
    if (toDate) rangeFilter.date = { ...(rangeFilter.date || {}), $lte: toDate };

    const entries = await JournalEntry.find({
      ...statusFilter,
      ...accountFilter,
      ...rangeFilter,
    })
      .select('entryNumber date description reference lines chainPosition')
      .sort({ date: 1, chainPosition: 1, entryNumber: 1 })
      .lean();

    const built = buildStatementRows({
      entries,
      accountId: acct._id,
      openingBalance,
      normalBalance: acct.normalBalance || 'debit',
    });

    const pageNum = Math.max(1, parseInt(page, 10) || 1);
    const limitNum = Math.min(500, Math.max(1, parseInt(limit, 10) || 50));
    const total = built.rows.length;
    const rows = built.rows.slice((pageNum - 1) * limitNum, pageNum * limitNum);

    return {
      account: {
        _id: acct._id,
        code: acct.code,
        name: acct.name,
        type: acct.type,
        subtype: acct.subtype,
        normalBalance: acct.normalBalance || 'debit',
      },
      from: fromDate,
      to: toDate,
      basis: `POSTED journal lines; balance signed by normalBalance (${acct.normalBalance || 'debit'}-nature)`,
      openingBalance,
      closingBalance: built.closingBalance,
      totals: built.totals,
      rows,
      pagination: { page: pageNum, limit: limitNum, total },
    };
  }
}

export default new AccountStatementService();
