import Budget from '../models/Budget.js';
import ChartOfAccounts from '../models/ChartOfAccounts.js';
import CostCentre from '../models/CostCentre.js';
import JournalEntry from '../models/JournalEntry.js';
import Decimal from 'decimal.js';
import logger from '../config/logger.js';
import { getScope } from '../utils/companyScope.js';

/**
 * Budget service (Day 4, mandate §D).
 *
 * Budgets store PLANNED amounts only (estimates). Actuals are always
 * computed from posted JournalEntry lines — the ledger remains the single
 * source of accounting truth (no second ledger).
 */
class BudgetService {
  _validateInput(data) {
    if (!data?.name || typeof data.name !== 'string' || !data.name.trim()) {
      throw new Error('name is required');
    }
    if (!data?.period?.from || !data?.period?.to) {
      throw new Error('period.from and period.to are required');
    }
    const from = new Date(data.period.from);
    const to = new Date(data.period.to);
    if (isNaN(from.getTime()) || isNaN(to.getTime())) {
      throw new Error('period dates must be valid dates');
    }
    if (from > to) {
      throw new Error('period.from must be on or before period.to');
    }
    const lines = Array.isArray(data.lines) ? data.lines : [];
    if (lines.length === 0) {
      throw new Error('at least one budget line is required');
    }
    for (const line of lines) {
      if (!line?.account) {
        throw new Error('every budget line requires an account');
      }
      const planned = Number(line.plannedAmount);
      if (line.plannedAmount === undefined || line.plannedAmount === '' || !isFinite(planned)) {
        throw new Error('every budget line requires a numeric plannedAmount');
      }
    }
    return { from, to, lines };
  }

  /**
   * ChartOfAccounts is not companyScope'd (shared chart); when an account
   * carries a companyId it must match this workspace — a budget may never
   * reference another tenant's account.
   */
  async _assertAccountsAccessible(accountIds) {
    const uniqueIds = [...new Set(accountIds.map(String))];
    const accounts = await ChartOfAccounts.find({ _id: { $in: uniqueIds } })
      .select('code name type isActive companyId');
    if (accounts.length !== uniqueIds.length) {
      throw new Error('one or more accounts not found');
    }
    const scope = getScope();
    for (const acc of accounts) {
      if (acc.companyId && scope?.workspace && String(acc.companyId) !== String(scope.workspace)) {
        throw new Error(`account ${acc.code} belongs to another workspace`);
      }
    }
    return accounts;
  }

  async createBudget(data, userId) {
    const { from, to, lines } = this._validateInput(data);

    let costCentre = null;
    if (data.scope === 'cost_centre') {
      if (!data.costCentre) {
        throw new Error('costCentre is required when scope is cost_centre');
      }
      costCentre = await CostCentre.findById(data.costCentre);
      if (!costCentre) {
        throw new Error('Cost centre not found');
      }
    }

    await this._assertAccountsAccessible(lines.map((l) => l.account));

    const budget = await Budget.create({
      name: data.name.trim(),
      scope: data.scope === 'cost_centre' ? 'cost_centre' : 'company',
      costCentre: costCentre ? costCentre._id : null,
      period: { from, to },
      lines: lines.map((l) => ({
        account: l.account,
        plannedAmount: String(l.plannedAmount),
        note: l.note || undefined,
      })),
      status: 'draft',
      notes: data.notes || undefined,
      createdBy: userId,
    });
    return budget;
  }

  async getBudgets({ status, scope } = {}) {
    const query = {};
    if (status) query.status = status;
    if (scope) query.scope = scope;
    const budgets = await Budget.find(query)
      .populate('costCentre', 'code name')
      .sort('-createdAt')
      .lean();
    return { budgets, total: budgets.length };
  }

  async getBudgetById(id) {
    const budget = await Budget.findById(id)
      .populate('costCentre', 'code name')
      .populate('lines.account', 'code name type');
    // Scoped read: a budget outside this workspace returns null → 404.
    return budget;
  }

  async updateBudget(id, data) {
    const budget = await Budget.findById(id);
    if (!budget) return null;

    // scope/costCentre/budgetNumber/createdBy are immutable after creation.
    if (data.name !== undefined) {
      if (typeof data.name !== 'string' || !data.name.trim()) throw new Error('name must be a non-empty string');
      budget.name = data.name.trim();
    }
    if (data.period !== undefined) {
      const { from, to } = this._validateInput({ name: budget.name, period: data.period, lines: budget.lines });
      budget.period = { from, to };
    }
    if (data.lines !== undefined) {
      const { lines } = this._validateInput({ name: budget.name, period: data.period || budget.period, lines: data.lines });
      await this._assertAccountsAccessible(lines.map((l) => l.account));
      budget.lines = lines.map((l) => ({
        account: l.account,
        plannedAmount: String(l.plannedAmount),
        note: l.note || undefined,
      }));
    }
    if (data.status !== undefined) {
      if (!['draft', 'active', 'closed'].includes(data.status)) {
        throw new Error('status must be draft, active or closed');
      }
      budget.status = data.status;
    }
    if (data.notes !== undefined) budget.notes = data.notes;

    await budget.save();
    return budget;
  }

  /**
   * Budget-vs-actual variance. Planned = estimate (stored); actual = net of
   * POSTED journal-entry lines on each account inside the budget period.
   * Direction by account type: Expense/Asset spend is debit-credit;
   * Income/Liability/Equity is credit-debit.
   */
  async getVariance(id) {
    const budget = await Budget.findById(id)
      .populate('costCentre', 'code name')
      .populate('lines.account', 'code name type');
    if (!budget) return null;

    const accountIds = budget.lines
      .map((l) => l.account?._id)
      .filter(Boolean);

    // Include the whole 'to' day (period dates are date-only).
    const toEnd = new Date(budget.period.to);
    toEnd.setHours(23, 59, 59, 999);

    const entries = accountIds.length
      ? await JournalEntry.find({
          status: { $in: ['POSTED', 'posted'] },
          date: { $gte: new Date(budget.period.from), $lte: toEnd },
          'lines.account': { $in: accountIds },
        }).populate('lines.account', 'code name type')
      : [];

    const actualByAccount = new Map();
    for (const entry of entries) {
      for (const line of entry.lines || []) {
        const acc = line.account;
        if (!acc?._id) continue;
        const key = String(acc._id);
        const debit = new Decimal(line.debit || 0);
        const credit = new Decimal(line.credit || 0);
        const net = ['Income', 'Liability', 'Equity'].includes(acc.type)
          ? credit.minus(debit)
          : debit.minus(credit);
        actualByAccount.set(key, (actualByAccount.get(key) || new Decimal(0)).plus(net));
      }
    }

    const lines = budget.lines.map((l) => {
      const planned = new Decimal(l.plannedAmount || 0);
      const actual = actualByAccount.get(String(l.account?._id)) || new Decimal(0);
      const variance = planned.minus(actual); // positive = under plan
      const utilisationPct = planned.isZero()
        ? null
        : actual.dividedBy(planned).times(100).toDecimalPlaces(2).toNumber();
      return {
        account: l.account
          ? { _id: l.account._id, code: l.account.code, name: l.account.name, type: l.account.type }
          : null,
        plannedAmount: planned.toString(),
        actualAmount: actual.toString(),
        variance: variance.toString(),
        utilisationPct,
        note: l.note || null,
      };
    });

    const plannedTotal = lines.reduce((s, l) => s.plus(l.plannedAmount), new Decimal(0));
    const actualTotal = lines.reduce((s, l) => s.plus(l.actualAmount), new Decimal(0));

    return {
      budget: {
        _id: budget._id,
        budgetNumber: budget.budgetNumber,
        name: budget.name,
        scope: budget.scope,
        costCentre: budget.costCentre || null,
        status: budget.status,
        period: budget.period,
      },
      lines,
      totals: {
        plannedAmount: plannedTotal.toString(),
        actualAmount: actualTotal.toString(),
        variance: plannedTotal.minus(actualTotal).toString(),
      },
      basis: {
        plannedIsEstimate: true,
        actualsSource: 'posted JournalEntry lines within period (debit-credit for Expense/Asset, credit-debit for Income/Liability/Equity)',
        entriesCounted: entries.length,
      },
      generatedAt: new Date().toISOString(),
    };
  }
}

export default new BudgetService();
