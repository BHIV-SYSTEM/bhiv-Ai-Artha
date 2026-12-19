import Project from '../models/Project.js';
import Invoice from '../models/Invoice.js';
import Expense from '../models/Expense.js';
import JournalEntry from '../models/JournalEntry.js';
import Decimal from 'decimal.js';
import logger from '../config/logger.js';

/**
 * Project service (Day 4, mandate §D / acceptance scenario 2).
 *
 * Costs and revenue are DERIVED from documents tagged with `projectId`:
 *   actual    — expense recorded to the ledger (journalEntryId) or invoice
 *               with a POSTED journal entry (reference = invoiceNumber);
 *   committed — invoice issued / expense approved but not yet in the ledger;
 *   pending   — draft invoice / pending expense (not yet issued).
 * `approvedBudget`, `etc` and `costModel` are ESTIMATES — never actuals.
 */
class ProjectService {
  async createProject(data, userId) {
    if (!data?.name || typeof data.name !== 'string' || !data.name.trim()) {
      throw new Error('name is required');
    }
    if (data.approvedBudget !== undefined && !isFinite(Number(data.approvedBudget))) {
      throw new Error('approvedBudget must be a numeric amount');
    }
    if (data.startDate && data.targetEndDate && new Date(data.startDate) > new Date(data.targetEndDate)) {
      throw new Error('startDate must be on or before targetEndDate');
    }
    return Project.create({
      name: data.name.trim(),
      description: data.description || undefined,
      status: ['planning', 'active', 'on_hold', 'closed'].includes(data.status) ? data.status : 'planning',
      startDate: data.startDate ? new Date(data.startDate) : null,
      targetEndDate: data.targetEndDate ? new Date(data.targetEndDate) : null,
      approvedBudget: data.approvedBudget !== undefined ? String(data.approvedBudget) : '0',
      createdBy: userId,
    });
  }

  async getProjects({ status } = {}) {
    const query = {};
    if (status) query.status = status;
    const projects = await Project.find(query).sort('-createdAt').lean();
    return { projects, total: projects.length };
  }

  async getProjectById(id) {
    // Scoped read: foreign project → null → 404.
    return Project.findById(id);
  }

  async updateProject(id, data) {
    const project = await Project.findById(id);
    if (!project) return null;

    if (data.name !== undefined) {
      if (typeof data.name !== 'string' || !data.name.trim()) throw new Error('name must be a non-empty string');
      project.name = data.name.trim();
    }
    if (data.description !== undefined) project.description = data.description;
    if (data.status !== undefined) {
      if (!['planning', 'active', 'on_hold', 'closed'].includes(data.status)) {
        throw new Error('status must be planning, active, on_hold or closed');
      }
      project.status = data.status;
    }
    if (data.startDate !== undefined) project.startDate = data.startDate ? new Date(data.startDate) : null;
    if (data.targetEndDate !== undefined) project.targetEndDate = data.targetEndDate ? new Date(data.targetEndDate) : null;
    if (project.startDate && project.targetEndDate && project.startDate > project.targetEndDate) {
      throw new Error('startDate must be on or before targetEndDate');
    }
    if (data.approvedBudget !== undefined) {
      if (!isFinite(Number(data.approvedBudget))) throw new Error('approvedBudget must be a numeric amount');
      project.approvedBudget = String(data.approvedBudget);
    }
    if (data.etc !== undefined) {
      if (data.etc.amount !== undefined) {
        if (!isFinite(Number(data.etc.amount))) throw new Error('etc.amount must be a numeric amount');
        project.etc.amount = String(data.etc.amount);
      }
      if (data.etc.note !== undefined) project.etc.note = data.etc.note;
      project.etc.updatedAt = new Date();
      project.etc.updatedBy = null; // stamped below when known
    }
    if (data.costModel !== undefined) {
      const cm = data.costModel;
      if (cm.staffing !== undefined) {
        if (!Array.isArray(cm.staffing)) throw new Error('costModel.staffing must be an array');
        for (const s of cm.staffing) {
          if (!s?.role) throw new Error('every staffing entry requires a role');
          if (!isFinite(Number(s.monthlyRate || 0))) throw new Error('staffing monthlyRate must be numeric');
        }
        project.costModel.staffing = cm.staffing.map((s) => ({
          role: s.role, monthlyRate: String(s.monthlyRate || 0), months: Number(s.months || 0),
        }));
      }
      if (cm.infra !== undefined) {
        if (!Array.isArray(cm.infra)) throw new Error('costModel.infra must be an array');
        for (const i of cm.infra) {
          if (!i?.item) throw new Error('every infra entry requires an item');
          if (!isFinite(Number(i.monthlyCost || 0))) throw new Error('infra monthlyCost must be numeric');
        }
        project.costModel.infra = cm.infra.map((i) => ({
          item: i.item, monthlyCost: String(i.monthlyCost || 0), months: Number(i.months || 0),
        }));
      }
    }

    await project.save();
    return project;
  }

  // ── Tagging ─────────────────────────────────────────────────────────

  async tagDocument(projectId, sourceType, sourceId) {
    const project = await Project.findById(projectId);
    if (!project) throw new Error('Project not found');

    let doc;
    if (sourceType === 'invoice') {
      doc = await Invoice.findById(sourceId);
    } else if (sourceType === 'expense') {
      doc = await Expense.findById(sourceId);
    } else {
      throw new Error("sourceType must be 'invoice' or 'expense'");
    }
    // Scoped lookup: a foreign document is 'not found' → cannot be tagged.
    if (!doc) throw new Error(`${sourceType === 'invoice' ? 'Invoice' : 'Expense'} not found`);

    doc.projectId = project._id;
    await doc.save();
    return { sourceType, sourceId: String(doc._id), ref: doc.invoiceNumber || doc.expenseNumber, projectId: String(project._id) };
  }

  async untagDocument(projectId, sourceType, sourceId) {
    const project = await Project.findById(projectId);
    if (!project) throw new Error('Project not found');

    let doc;
    if (sourceType === 'invoice') doc = await Invoice.findById(sourceId);
    else if (sourceType === 'expense') doc = await Expense.findById(sourceId);
    else throw new Error("sourceType must be 'invoice' or 'expense'");
    if (!doc) throw new Error(`${sourceType === 'invoice' ? 'Invoice' : 'Expense'} not found`);

    doc.projectId = null;
    await doc.save();
    return { sourceType, sourceId: String(doc._id), untagged: true };
  }

  // ── Cost-to-completion ──────────────────────────────────────────────

  async _classifyInvoices(projectId) {
    const invoices = await Invoice.find({ projectId }).lean();
    if (!invoices.length) return { invoices: [], numbers: [] };

    const numbers = invoices.map((i) => i.invoiceNumber).filter(Boolean);
    // Ground truth for "actual": a POSTED journal entry referencing the document.
    const jes = numbers.length
      ? await JournalEntry.find({
          status: { $in: ['POSTED', 'posted'] },
          reference: { $in: numbers },
        }).select('entryNumber reference date')
      : [];
    const postedRefs = new Set(jes.map((j) => j.reference));

    const classified = invoices.map((inv) => {
      const due = new Decimal(inv.totalAmount || 0).minus(new Decimal(inv.amountPaid || 0));
      let bucket;
      if (inv.status === 'cancelled') bucket = 'excluded';
      else if (postedRefs.has(inv.invoiceNumber)) bucket = 'actual';
      else if (inv.status === 'draft') bucket = 'pending';
      else bucket = 'committed'; // issued, ledger linkage not found
      return {
        kind: 'invoice',
        ref: inv.invoiceNumber,
        direction: inv.type === 'purchase' ? 'cost' : 'revenue',
        status: inv.status,
        bucket,
        amount: new Decimal(inv.totalAmount || 0).toString(),
        outstanding: due.toString(),
        date: inv.dueDate || inv.invoiceDate || null,
        journalPosted: postedRefs.has(inv.invoiceNumber),
      };
    });
    return { invoices: classified, numbers };
  }

  async _classifyExpenses(projectId) {
    const expenses = await Expense.find({ projectId }).lean();
    const classified = expenses.map((exp) => {
      let bucket;
      if (exp.status === 'rejected') bucket = 'excluded';
      else if (exp.journalEntryId || exp.status === 'recorded') bucket = 'actual';
      else if (exp.status === 'pending') bucket = 'pending';
      else bucket = 'committed'; // approved, not yet recorded
      return {
        kind: 'expense',
        ref: exp.expenseNumber,
        direction: 'cost',
        status: exp.status,
        bucket,
        amount: new Decimal(exp.amount || 0).toString(),
        outstanding: '0',
        date: exp.date || null,
        journalPosted: !!exp.journalEntryId || exp.status === 'recorded',
      };
    });
    return classified;
  }

  _costModelEstimate(project) {
    const staffing = (project.costModel?.staffing || []).reduce(
      (s, x) => s.plus(new Decimal(x.monthlyRate || 0).times(x.months || 0)), new Decimal(0));
    const infra = (project.costModel?.infra || []).reduce(
      (s, x) => s.plus(new Decimal(x.monthlyCost || 0).times(x.months || 0)), new Decimal(0));
    return {
      staffing: staffing.toString(),
      infra: infra.toString(),
      total: staffing.plus(infra).toString(),
      label: 'ESTIMATE — rate-card model (rate × months), not an actual',
    };
  }

  async getCosts(id) {
    const project = await Project.findById(id);
    if (!project) return null;

    const { invoices } = await this._classifyInvoices(project._id);
    const expenses = await this._classifyExpenses(project._id);
    const sources = [...invoices, ...expenses];

    const sum = (arr, dir, bucket) => arr
      .filter((s) => s.direction === dir && s.bucket === bucket)
      .reduce((acc, s) => acc.plus(s.amount), new Decimal(0));

    const cost = {
      actual: sum(sources, 'cost', 'actual'),
      committed: sum(sources, 'cost', 'committed'),
      pending: sum(sources, 'cost', 'pending'),
    };
    const revenue = {
      actual: sum(sources, 'revenue', 'actual'),
      committed: sum(sources, 'revenue', 'committed'),
      pending: sum(sources, 'revenue', 'pending'),
    };

    const etc = new Decimal(project.etc?.amount || 0);
    const approvedBudget = new Decimal(project.approvedBudget || 0);
    const costModel = this._costModelEstimate(project);
    const incurredKnown = cost.actual.plus(cost.committed).plus(cost.pending);
    const forecastTotalCost = incurredKnown.plus(etc);

    return {
      project: {
        _id: project._id,
        projectCode: project.projectCode,
        name: project.name,
        status: project.status,
        startDate: project.startDate,
        targetEndDate: project.targetEndDate,
      },
      costs: {
        actual: cost.actual.toString(),
        committed: cost.committed.toString(),
        pending: cost.pending.toString(),
        incurredKnown: incurredKnown.toString(),
        costToComplete: cost.committed.plus(cost.pending).plus(etc).toString(),
        forecastTotalCost: forecastTotalCost.toString(),
      },
      revenue: {
        actual: revenue.actual.toString(),
        committed: revenue.committed.toString(),
        pending: revenue.pending.toString(),
      },
      estimates: {
        approvedBudget: approvedBudget.toString(),
        etc: etc.toString(),
        etcNote: project.etc?.note || null,
        costModel,
        variance: approvedBudget.minus(forecastTotalCost).toString(), // positive = under budget
        remainingBudget: approvedBudget.minus(cost.actual).toString(),
        label: 'ESTIMATES — approvedBudget, etc and costModel are planned figures, not actuals',
      },
      sources,
      basis: {
        actualDefinition: 'expense recorded to the ledger (journalEntryId) or invoice with a POSTED journal entry (reference = document number)',
        committedDefinition: 'invoice issued / expense approved, ledger linkage not found yet',
        pendingDefinition: 'draft invoice / pending expense — not yet issued',
        excludedDefinition: 'cancelled invoices and rejected expenses',
        noSecondLedger: 'amounts are read from the tagged source documents — nothing is re-stated',
      },
      recordCounts: {
        sources: sources.length,
        invoices: invoices.length,
        expenses: expenses.length,
      },
      generatedAt: new Date().toISOString(),
    };
  }

  // ── Investment analysis ─────────────────────────────────────────────

  async getInvestmentAnalysis(id, { discountRate = 0.1, collectionDelayDays = 0 } = {}) {
    const project = await Project.findById(id);
    if (!project) return null;

    const rate = isFinite(Number(discountRate)) ? Number(discountRate) : 0.1;
    const delay = Math.min(Math.max(parseInt(collectionDelayDays, 10) || 0, 0), 90);

    const today = new Date();
    today.setHours(0, 0, 0, 0);

    const { invoices } = await this._classifyInvoices(project._id);
    const expenses = await this._classifyExpenses(project._id);

    // Sunk cost (already in the ledger) is excluded from the forward series.
    const sunk = invoices
      .filter((s) => s.bucket === 'actual' && s.direction === 'cost')
      .reduce((a, s) => a.plus(s.amount), new Decimal(0))
      .plus(expenses.filter((e) => e.bucket === 'actual')
        .reduce((a, e) => a.plus(e.amount), new Decimal(0)));

    // Forward commitments from tagged documents (outstanding amounts only).
    const flows = [];
    for (const inv of invoices) {
      if (inv.bucket === 'excluded') continue;
      const outstanding = new Decimal(inv.outstanding || 0);
      if (outstanding.lte(0)) continue;
      if (inv.direction === 'revenue') {
        const base = inv.date ? new Date(inv.date) : new Date(today);
        const target = new Date(base.getTime() + delay * 86400000);
        flows.push({ direction: 'inflow', ref: inv.ref, kind: inv.kind, amount: outstanding.toString(), date: target < today ? new Date(today) : target, source: 'tagged invoice (actual commitment)' });
      } else {
        const base = inv.date ? new Date(inv.date) : new Date(today);
        flows.push({ direction: 'outflow', ref: inv.ref, kind: inv.kind, amount: outstanding.toString(), date: base < today ? new Date(today) : base, source: 'tagged invoice (actual commitment)' });
      }
    }
    for (const exp of expenses) {
      if (exp.bucket === 'excluded' || exp.bucket === 'actual') continue; // recorded = sunk
      const base = exp.date ? new Date(exp.date) : new Date(today);
      flows.push({ direction: 'outflow', ref: exp.ref, kind: exp.kind, amount: exp.amount, date: base < today ? new Date(today) : base, source: `tagged expense (${exp.bucket})` });
    }

    // ETC (estimate) spread evenly from today to the horizon end.
    const etc = new Decimal(project.etc?.amount || 0);
    const etcEnd = project.targetEndDate
      ? new Date(project.targetEndDate)
      : new Date(Math.max(...flows.map((f) => f.date.getTime()), today.getTime() + 90 * 86400000));
    const horizonEnd = etcEnd > today ? etcEnd : new Date(today.getTime() + 90 * 86400000);

    // Monthly buckets from today to horizonEnd.
    const buckets = [];
    let cursor = new Date(today);
    let idx = 0;
    while (cursor <= horizonEnd) {
      const monthEnd = new Date(cursor.getFullYear(), cursor.getMonth() + 1, 0);
      const to = new Date(Math.min(monthEnd.getTime(), horizonEnd.getTime()));
      buckets.push({ index: idx, from: new Date(cursor), to, inflow: new Decimal(0), outflow: new Decimal(0) });
      cursor = new Date(to.getTime() + 86400000);
      idx++;
    }

    const bucketFor = (d) => buckets.find((b) => d >= b.from && d <= b.to) || buckets[buckets.length - 1];

    for (const f of flows) {
      const b = bucketFor(f.date);
      if (!b) continue;
      if (f.direction === 'inflow') b.inflow = b.inflow.plus(f.amount);
      else b.outflow = b.outflow.plus(f.amount);
    }
    if (etc.gt(0) && buckets.length) {
      const per = etc.dividedBy(buckets.length);
      for (const b of buckets) b.outflow = b.outflow.plus(per);
    }

    // NPV at the annual rate compounded over each bucket's offset in years.
    let npv = new Decimal(0);
    let cumulative = new Decimal(0);
    let paybackMonths = null;
    const series = buckets.map((b) => {
      const net = b.inflow.minus(b.outflow);
      cumulative = cumulative.plus(net);
      const days = Math.round((b.from - today) / 86400000);
      const years = days / 365;
      const discount = Math.pow(1 + rate, years);
      npv = npv.plus(net.dividedBy(discount));
      if (paybackMonths === null && cumulative.gte(0)) paybackMonths = b.index + 1;
      return {
        month: b.from.toISOString().slice(0, 7),
        from: b.from.toISOString().slice(0, 10),
        inflow: b.inflow.toString(),
        outflow: b.outflow.toString(),
        net: net.toString(),
        cumulative: cumulative.toString(),
        discountedNet: net.dividedBy(discount).toString(),
      };
    });

    const totalInflow = series.reduce((a, s) => a.plus(s.inflow), new Decimal(0));
    const totalOutflow = series.reduce((a, s) => a.plus(s.outflow), new Decimal(0));

    return {
      type: 'investment-analysis',
      disclaimer: 'Forward-looking analysis — ESTIMATES plus outstanding commitments. Not actuals; never posted to the ledger.',
      project: { _id: project._id, projectCode: project.projectCode, name: project.name, status: project.status },
      series,
      metrics: {
        npv: npv.toString(),
        discountRate: rate,
        paybackMonths,
        totalInflow: totalInflow.toString(),
        totalOutflow: totalOutflow.toString(),
        netFlow: totalInflow.minus(totalOutflow).toString(),
        sunkCost: sunk.toString(),
        horizon: { from: today.toISOString().slice(0, 10), to: horizonEnd.toISOString().slice(0, 10) },
      },
      assumptions: [
        `NPV discounts each bucket at ${rate * 100}% annual, compounded over the bucket's offset from today ((1+r)^(days/365)).`,
        `Sales invoices are collected on due date${delay ? ` plus an assumed ${delay}-day delay` : ''}; purchase bills and approved expenses are paid on their due date.`,
        `ETC (${etc.toString()}) is an ESTIMATE spread evenly across ${buckets.length} month bucket(s) to the horizon end.`,
        'Amounts already posted to the ledger (sunk cost) are excluded from the forward series and reported separately as sunkCost.',
      ],
      recordCounts: { flows: flows.length, buckets: buckets.length },
      generatedAt: new Date().toISOString(),
    };
  }
}

export default new ProjectService();
