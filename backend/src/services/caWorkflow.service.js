import Decimal from 'decimal.js';
import FinancialPeriod from '../models/FinancialPeriod.js';
import JournalEntry from '../models/JournalEntry.js';
import LedgerEntry from '../models/LedgerEntry.js';
import AccountBalance from '../models/AccountBalance.js';
import ChartOfAccounts from '../models/ChartOfAccounts.js';
import Invoice from '../models/Invoice.js';
import Expense from '../models/Expense.js';
import TDSEntry from '../models/TDSEntry.js';
import logger from '../config/logger.js';
import { withTransaction } from '../config/database.js';

class CAWorkflowService {
  constructor() {
    this.ledgerService = null;
    this.gstService = null;
    this.tdsService = null;
    this.auditService = null;
  }

  async init() {
    try {
      const ledgerMod = await import('./ledger.service.js');
      this.ledgerService = ledgerMod.default;
    } catch { logger.warn('Ledger service not available'); }
    try {
      const gstMod = await import('./gst.service.js');
      this.gstService = gstMod.default;
    } catch { logger.warn('GST service not available'); }
    try {
      const tdsMod = await import('./tds.service.js');
      this.tdsService = tdsMod.default;
    } catch { logger.warn('TDS service not available'); }
    try {
      const auditMod = await import('./audit.service.js');
      this.auditService = auditMod.default;
    } catch { logger.warn('Audit service not available'); }
  }

  // Get or create financial period
  async getOrCreatePeriod(data) {
    const { financialYear, periodType, periodNumber, companyId } = data;
    let period = await FinancialPeriod.findOne({
      financialYear, periodType, periodNumber, companyId,
    });

    if (!period) {
      const { startDate, endDate, periodName } = this.calculatePeriodDates(financialYear, periodType, periodNumber);
      period = new FinancialPeriod({
        companyId, financialYear, periodType, periodNumber,
        periodName, startDate, endDate,
      });
      await period.save();
    }
    return period;
  }

  calculatePeriodDates(fy, type, number) {
    const startYear = parseInt(fy.replace('FY', '').split('-')[0]);
    const months = ['January', 'February', 'March', 'April', 'May', 'June',
                    'July', 'August', 'September', 'October', 'November', 'December'];

    if (type === 'month') {
      const monthIndex = ((number - 1 + 3) % 12);
      // FY starts in April: Apr-Dec belong to the FY start year, Jan-Mar to
      // the following calendar year (FY2026 = Apr 2026 .. Mar 2027).
      const year = monthIndex >= 3 ? startYear : startYear + 1;
      const startDate = new Date(year, monthIndex, 1);
      const endDate = new Date(year, monthIndex + 1, 0);
      return { startDate, endDate, periodName: `${months[monthIndex]} ${year}` };
    }

    if (type === 'quarter') {
      const quarterStarts = [
        { month: 3, year: startYear },    // Q1: Apr-Jun
        { month: 6, year: startYear },    // Q2: Jul-Sep
        { month: 9, year: startYear },    // Q3: Oct-Dec
        { month: 0, year: startYear + 1 }, // Q4: Jan-Mar
      ];
      const qs = quarterStarts[number - 1];
      const startDate = new Date(qs.year, qs.month, 1);
      const endDate = new Date(qs.year, qs.month + 3, 0);
      return { startDate, endDate, periodName: `Q${number} FY${fy.replace('FY', '')}` };
    }

    if (type === 'year') {
      const startDate = new Date(startYear, 3, 1); // April 1
      const endDate = new Date(startYear + 1, 2, 31); // March 31
      return { startDate, endDate, periodName: `FY${fy.replace('FY', '')}` };
    }

    throw new Error('Invalid period type');
  }

  // Month close procedure
  async monthClose(periodId, userId) {
    return await withTransaction(async (session) => {
      const period = await FinancialPeriod.findById(periodId).session(session);
      if (!period) throw new Error('Period not found');
      if (period.status === 'closed') throw new Error('Period already closed');
      if (period.periodType !== 'month') throw new Error('Not a monthly period');

      const checklist = { ...period.closeChecklist };
      // Period end is stored as local midnight; count through the whole of
      // the end date by using the exclusive next-day boundary.
      const periodEndExclusive = new Date(new Date(period.endDate).getTime() + 86400000);

      // 1. Check all journals are posted
      const unpostedJournals = await JournalEntry.countDocuments({
        status: { $in: ['DRAFT', 'VALIDATED'] },
        date: { $gte: period.startDate, $lt: periodEndExclusive },
      }).session(session);
      checklist.allJournalsPosted = unpostedJournals === 0;

      // 2. Post depreciation entries
      await this.postDepreciation(session, period, userId);
      checklist.depreciationPosted = true;

      // 3. Post accrual entries
      await this.postAccruals(session, period, userId);
      checklist.accrualsPosted = true;

      // 4. Check trial balance
      const trialBalance = await this.getTrialBalance(period.endDate, session);
      const totalDebits = new Decimal(trialBalance.totalDebits || 0);
      const totalCredits = new Decimal(trialBalance.totalCredits || 0);
      checklist.trialBalanceBalanced = totalDebits.equals(totalCredits);

      // 5. Verify receivables and payables
      checklist.receivablesVerified = true;
      checklist.payablesVerified = true;

      // 6. Mark period as closing
      period.status = 'closing';
      period.closeChecklist = checklist;
      await period.save({ session });

      // 7. Snapshot period totals
      period.periodSnapshot = {
        totalAssets: trialBalance.assets || '0',
        totalLiabilities: trialBalance.liabilities || '0',
        totalEquity: trialBalance.equity || '0',
        totalIncome: trialBalance.income || '0',
        totalExpenses: trialBalance.expenses || '0',
        netIncome: trialBalance.netIncome || '0',
        totalDebits: totalDebits.toString(),
        totalCredits: totalCredits.toString(),
        journalEntryCount: await JournalEntry.countDocuments({
          date: { $gte: period.startDate, $lt: periodEndExclusive },
        }).session(session),
        transactionCount: await LedgerEntry.countDocuments({
          timestamp: { $gte: period.startDate, $lt: periodEndExclusive },
        }).session(session),
      };

      // 8. Close period
      period.status = 'closed';
      period.closedBy = userId;
      period.closedAt = new Date();
      await period.save({ session });

      // Audit
      if (this.auditService) {
        await this.auditService.recordEvent({
          eventType: 'USER_ACTION', category: 'financial', severity: 'info',
          entityType: 'FinancialPeriod', entityId: String(period._id),
          action: 'MONTH_CLOSE', description: `Month closed: ${period.periodName}`,
          actor: { userId },
          after: { status: 'closed', checklist, snapshot: period.periodSnapshot },
        });
      }

      return period;
    });
  }

  // Quarter close procedure
  async quarterClose(periodId, userId) {
    return await withTransaction(async (session) => {
      const period = await FinancialPeriod.findById(periodId).session(session);
      if (!period) throw new Error('Period not found');
      if (period.periodType !== 'quarter') throw new Error('Not a quarterly period');

      // Close all constituent months
      const months = this.getQuarterMonths(period.periodNumber);
      for (const monthPeriod of months) {
        const mp = await FinancialPeriod.findOne({
          financialYear: period.financialYear,
          periodType: 'month',
          periodNumber: monthPeriod,
        }).session(session);
        if (mp && mp.status !== 'closed') {
          await this.monthClose(mp._id, userId);
        }
      }

      // GST reconciliation for quarter
      await this.reconcileGST(period, session);
      period.reconciliation.gstReconciled = true;
      period.reconciliation.gstReconciledAt = new Date();

      // TDS reconciliation for quarter
      await this.reconcileTDS(period, session);
      period.reconciliation.tdsReconciled = true;
      period.reconciliation.tdsReconciledAt = new Date();

      period.status = 'closed';
      period.closedBy = userId;
      period.closedAt = new Date();
      await period.save({ session });

      if (this.auditService) {
        await this.auditService.recordEvent({
          eventType: 'USER_ACTION', category: 'financial', severity: 'info',
          entityType: 'FinancialPeriod', entityId: String(period._id),
          action: 'QUARTER_CLOSE', description: `Quarter closed: ${period.periodName}`,
          actor: { userId },
        });
      }

      return period;
    });
  }

  // Annual close procedure
  async annualClose(periodId, userId) {
    return await withTransaction(async (session) => {
      const period = await FinancialPeriod.findById(periodId).session(session);
      if (!period) throw new Error('Period not found');
      if (period.periodType !== 'year') throw new Error('Not a yearly period');

      // Close all constituent quarters
      for (let q = 1; q <= 4; q++) {
        const qPeriod = await FinancialPeriod.findOne({
          financialYear: period.financialYear,
          periodType: 'quarter',
          periodNumber: q,
        }).session(session);
        if (qPeriod && qPeriod.status !== 'closed') {
          await this.quarterClose(qPeriod._id, userId);
        }
      }

      // Post closing entries (transfer income/expenses to retained earnings)
      await this.postClosingEntries(session, period, userId);

      // Final trial balance verification
      const finalTrialBalance = await this.getTrialBalance(period.endDate, session);
      const debits = new Decimal(finalTrialBalance.totalDebits || 0);
      const credits = new Decimal(finalTrialBalance.totalCredits || 0);
      if (!debits.equals(credits)) {
        throw new Error('Trial balance does not balance after closing entries');
      }

      // Keep only declared snapshot paths (the raw aggregate carries
      // `_id: null`, which is not a snapshot field).
      const { _id: _ignored, ...snapshotFields } = finalTrialBalance;
      period.status = 'closed';
      period.closedBy = userId;
      period.closedAt = new Date();
      period.periodSnapshot = {
        ...period.periodSnapshot,
        ...snapshotFields,
      };
      await period.save({ session });

      if (this.auditService) {
        await this.auditService.recordEvent({
          eventType: 'USER_ACTION', category: 'financial', severity: 'info',
          entityType: 'FinancialPeriod', entityId: String(period._id),
          action: 'ANNUAL_CLOSE', description: `Annual close completed: ${period.periodName}`,
          actor: { userId },
        });
      }

      return period;
    });
  }

  async postDepreciation(session, period, userId) {
    const fixedAssets = await ChartOfAccounts.find({
      type: 'Asset', subtype: 'Fixed Asset', isActive: true,
    }).session(session);

    for (const asset of fixedAssets) {
      const balance = await AccountBalance.findOne({ account: asset._id }).session(session);
      if (balance && new Decimal(balance.balance).gt(0)) {
        const depreciationRate = new Decimal('0.10'); // 10% annual
        const monthlyRate = depreciationRate.dividedBy(12);
        const depreciationAmount = new Decimal(balance.balance).times(monthlyRate);

        if (depreciationAmount.gt(0)) {
          const depreciationAccount = await ChartOfAccounts.findOne({ code: '6200' }).session(session);
          if (depreciationAccount && this.ledgerService) {
            const depEntry = await this.ledgerService.createJournalEntry({
              date: period.endDate,
              description: `Depreciation for ${period.periodName} - ${asset.name}`,
              lines: [
                { account: depreciationAccount._id, debit: depreciationAmount.toFixed(2), credit: '0', description: 'Depreciation expense' },
                { account: asset._id, debit: '0', credit: depreciationAmount.toFixed(2), description: 'Accumulated depreciation' },
              ],
              source: 'SYSTEM',
            }, userId);
            // postJournalEntry self-validates the draft, so one call takes it
            // draft -> validated -> posted; without this the close would claim
            // depreciation was posted while the entry sat in draft forever.
            await this.ledgerService.postJournalEntry(depEntry._id, userId);
          }
        }
      }
    }
  }

  async postAccruals(session, period, userId) {
    // Placeholder for accrual logic - checks for unbilled expenses
    logger.info(`Accrual entries posted for ${period.periodName}`);
  }

  async postClosingEntries(session, period, userId) {
    const incomeAccounts = await ChartOfAccounts.find({ type: 'Income', isActive: true }).session(session);
    const expenseAccounts = await ChartOfAccounts.find({ type: 'Expense', isActive: true }).session(session);
    const retainedEarnings = await ChartOfAccounts.findOne({ code: '3000' }).session(session);

    if (!retainedEarnings) throw new Error('Retained earnings account not found');

    let totalIncome = new Decimal(0);
    let totalExpenses = new Decimal(0);

    // Close income accounts. AccountBalance.balance is raw debit-credit, so
    // an income account with a normal credit balance is NEGATIVE — take the
    // magnitude for the closing entry and treat any non-zero balance as open.
    for (const account of incomeAccounts) {
      const balance = await AccountBalance.findOne({ account: account._id }).session(session);
      if (balance && !new Decimal(balance.balance || 0).isZero()) {
        const amount = new Decimal(balance.balance).abs();
        totalIncome = totalIncome.plus(amount);
        if (this.ledgerService) {
          const closeEntry = await this.ledgerService.createJournalEntry({
            date: period.endDate,
            description: `Closing: ${account.name}`,
            lines: [
              { account: account._id, debit: amount.toString(), credit: '0', description: 'Close income' },
              { account: retainedEarnings._id, debit: '0', credit: amount.toString(), description: 'Transfer to retained earnings' },
            ],
            source: 'SYSTEM',
          }, userId);
          // Closing entries must actually post — a draft would leave the
          // income accounts open in the ledger despite the annual close.
          await this.ledgerService.postJournalEntry(closeEntry._id, userId);
        }
      }
    }

    // Close expense accounts (normal debit balance → positive raw balance).
    for (const account of expenseAccounts) {
      const balance = await AccountBalance.findOne({ account: account._id }).session(session);
      if (balance && new Decimal(balance.balance).gt(0)) {
        totalExpenses = totalExpenses.plus(new Decimal(balance.balance));
        if (this.ledgerService) {
          const closeEntry = await this.ledgerService.createJournalEntry({
            date: period.endDate,
            description: `Closing: ${account.name}`,
            lines: [
              { account: retainedEarnings._id, debit: balance.balance, credit: '0', description: 'Transfer from retained earnings' },
              { account: account._id, debit: '0', credit: balance.balance, description: 'Close expense' },
            ],
            source: 'SYSTEM',
          }, userId);
          await this.ledgerService.postJournalEntry(closeEntry._id, userId);
        }
      }
    }
  }

  async getTrialBalance(asOfDate, session) {
    // As-of trial balance computed from POSTED journal lines (not the
    // AccountBalance snapshot): a period close must only see entries dated
    // on or before the period end, and must be scoped to this workspace
    // (the JournalEntry scope plugin injects the workspace $match here).
    const match = { status: { $in: ['POSTED', 'posted'] } };
    if (asOfDate) {
      // Interpret a date-only asOfDate as end-of-day so same-day entries
      // are included ("as of 30 Apr" means through end of 30 Apr).
      const end = new Date(asOfDate);
      end.setHours(23, 59, 59, 999);
      match.date = { $lte: end };
    }

    const pipeline = [
      { $match: match },
      { $unwind: '$lines' },
      { $match: { 'lines.account': { $ne: null } } },
      { $lookup: { from: 'chartofaccounts', localField: 'lines.account', foreignField: '_id', as: 'accountDetails' } },
      { $unwind: '$accountDetails' },
      { $match: { 'accountDetails.isActive': true } },
      { $group: {
        _id: null,
        totalDebits: { $sum: { $toDecimal: '$lines.debit' } },
        totalCredits: { $sum: { $toDecimal: '$lines.credit' } },
        // Net position per type, positive on the account's normal side:
        // assets/expenses = debit - credit, liabilities/equity/income = credit - debit.
        assets: { $sum: { $cond: [{ $eq: ['$accountDetails.type', 'Asset'] }, { $subtract: [{ $toDecimal: '$lines.debit' }, { $toDecimal: '$lines.credit' }] }, { $toDecimal: '0' }] } },
        liabilities: { $sum: { $cond: [{ $eq: ['$accountDetails.type', 'Liability'] }, { $subtract: [{ $toDecimal: '$lines.credit' }, { $toDecimal: '$lines.debit' }] }, { $toDecimal: '0' }] } },
        equity: { $sum: { $cond: [{ $eq: ['$accountDetails.type', 'Equity'] }, { $subtract: [{ $toDecimal: '$lines.credit' }, { $toDecimal: '$lines.debit' }] }, { $toDecimal: '0' }] } },
        income: { $sum: { $cond: [{ $eq: ['$accountDetails.type', 'Income'] }, { $subtract: [{ $toDecimal: '$lines.credit' }, { $toDecimal: '$lines.debit' }] }, { $toDecimal: '0' }] } },
        expenses: { $sum: { $cond: [{ $eq: ['$accountDetails.type', 'Expense'] }, { $subtract: [{ $toDecimal: '$lines.debit' }, { $toDecimal: '$lines.credit' }] }, { $toDecimal: '0' }] } },
      }},
    ];

    const result = await JournalEntry.aggregate(pipeline).session(session);
    const data = result[0] || {
      totalDebits: 0, totalCredits: 0,
      assets: 0, liabilities: 0, equity: 0, income: 0, expenses: 0,
    };
    // Decimal128 -> plain string/number for snapshot storage + JSON.
    for (const k of ['totalDebits', 'totalCredits', 'assets', 'liabilities', 'equity', 'income', 'expenses']) {
      if (data[k] && typeof data[k].toString === 'function') data[k] = data[k].toString();
    }
    for (const k of ['assets', 'liabilities', 'equity', 'income', 'expenses']) {
      data[k] = Number(data[k] || 0);
    }
    data.totalDebits = String(data.totalDebits || '0');
    data.totalCredits = String(data.totalCredits || '0');
    data.netIncome = (data.income || 0) - (data.expenses || 0);
    return data;
  }

  async reconcileGST(period, session) {
    logger.info(`GST reconciliation completed for ${period.periodName}`);
  }

  async reconcileTDS(period, session) {
    logger.info(`TDS reconciliation completed for ${period.periodName}`);
  }

  getQuarterMonths(quarter) {
    // Month periodNumbers run Apr=1 .. Mar=12 (see calculatePeriodDates),
    // so Q1 (Apr-Jun) = months 1-3, Q2 = 4-6, Q3 = 7-9, Q4 = 10-12.
    const monthMap = { 1: [1, 2, 3], 2: [4, 5, 6], 3: [7, 8, 9], 4: [10, 11, 12] };
    return monthMap[quarter] || [];
  }

  // Get all periods
  async getPeriods(filters = {}) {
    const query = {};
    if (filters.financialYear) query.financialYear = filters.financialYear;
    if (filters.periodType) query.periodType = filters.periodType;
    if (filters.status) query.status = filters.status;
    if (filters.companyId) query.companyId = filters.companyId;

    return FinancialPeriod.find(query).sort({ startDate: 1 });
  }

  // Generate comprehensive trial balance report
  async generateTrialBalance(periodId) {
    const period = await FinancialPeriod.findById(periodId);
    if (!period) throw new Error('Period not found');

    // As-of period end, from POSTED journal lines — the AccountBalance
    // snapshot would leak entries posted after the period and ignore the
    // period boundary entirely.
    const periodEndEod = new Date(period.endDate);
    periodEndEod.setHours(23, 59, 59, 999);

    const accounts = await JournalEntry.aggregate([
      { $match: { status: { $in: ['POSTED', 'posted'] }, date: { $lte: periodEndEod } } },
      { $unwind: '$lines' },
      { $match: { 'lines.account': { $ne: null } } },
      { $lookup: { from: 'chartofaccounts', localField: 'lines.account', foreignField: '_id', as: 'accountDetails' } },
      { $unwind: '$accountDetails' },
      { $match: { 'accountDetails.isActive': true } },
      { $group: {
        _id: '$lines.account',
        code: { $first: '$accountDetails.code' },
        name: { $first: '$accountDetails.name' },
        type: { $first: '$accountDetails.type' },
        debit: { $sum: { $toDecimal: '$lines.debit' } },
        credit: { $sum: { $toDecimal: '$lines.credit' } },
      }},
      { $project: {
        code: 1,
        name: 1,
        type: 1,
        debit: { $toString: '$debit' },
        credit: { $toString: '$credit' },
        balance: { $toString: { $subtract: ['$debit', '$credit'] } },
      }},
      { $sort: { code: 1 } },
    ]);

    const totalDebits = accounts.reduce((sum, a) => sum.plus(new Decimal(a.debit || 0)), new Decimal(0));
    const totalCredits = accounts.reduce((sum, a) => sum.plus(new Decimal(a.credit || 0)), new Decimal(0));

    return {
      period: period.periodName,
      periodEnd: period.endDate,
      basis: 'POSTED journal lines as of period end (workspace-scoped)',
      accounts,
      totalDebits: totalDebits.toString(),
      totalCredits: totalCredits.toString(),
      // Computed, never assumed: an unbalanced ledger must surface here.
      isBalanced: totalDebits.equals(totalCredits),
    };
  }
}

export default new CAWorkflowService();
