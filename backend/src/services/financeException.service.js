import Decimal from 'decimal.js';
import JournalEntry from '../models/JournalEntry.js';
import Invoice from '../models/Invoice.js';
import AccountBalance from '../models/AccountBalance.js';
import ComplianceSignal from '../models/ComplianceSignal.js';
import { emitSignal, buildTraceId } from './signalEngine.service.js';

/**
 * Finance-specific exception rules (mandate §2C — exception detection).
 *
 * Each rule is a PURE function over plain data (unit-tested in
 * `tests/financeExceptions.test.js`); this service only fetches the data,
 * runs the rules and persists findings as tenant-scoped ComplianceSignals
 * through the existing signal engine (dedup: one signal per rule per day).
 *
 * Rules whose condition has cleared auto-resolve their active signal on the
 * next evaluate, so `GET /signals/exceptions` reflects current state.
 */

export const RULES = [
  {
    code: 'UNBALANCED_POSTED_JE',
    signalId: 'SIG_FIN_UNBALANCED_JE',
    severity: 'HIGH',
    description: 'Posted journal entry where debits ≠ credits',
  },
  {
    code: 'DUPLICATE_JE_REFERENCE',
    signalId: 'SIG_FIN_DUPLICATE_REFERENCE',
    severity: 'MEDIUM',
    description: 'Multiple posted journal entries share one reference',
  },
  {
    code: 'STALE_DRAFT_JE',
    signalId: 'SIG_FIN_STALE_DRAFT_JE',
    severity: 'LOW',
    description: 'Draft/validated journal entry older than 7 days (close blocker)',
  },
  {
    code: 'OVERDUE_PAYABLE',
    signalId: 'SIG_FIN_OVERDUE_PAYABLE',
    severity: 'MEDIUM',
    description: 'Vendor bill past due date with amount outstanding',
  },
  {
    code: 'NEGATIVE_CASH',
    signalId: 'SIG_FIN_NEGATIVE_CASH',
    severity: 'HIGH',
    description: 'Cash/bank account balance is negative',
  },
];

export const RULE_TYPES = RULES.map((r) => r.signalId);

const STALE_DRAFT_DAYS = 7;
const MAX_FINDINGS = 10; // cap stored payload, count carries the full total

// ─── Pure rules (no DB) ───────────────────────────────────────────────────────

export function findUnbalancedPostedJes(entries) {
  const findings = [];
  for (const e of entries || []) {
    let debits = new Decimal(0);
    let credits = new Decimal(0);
    for (const line of e.lines || []) {
      debits = debits.plus(line.debit || 0);
      credits = credits.plus(line.credit || 0);
    }
    if (!debits.minus(credits).isZero()) {
      findings.push({
        entryNumber: e.entryNumber,
        date: e.date,
        debits: debits.toFixed(2),
        credits: credits.toFixed(2),
        delta: debits.minus(credits).toFixed(2),
      });
    }
  }
  return findings;
}

export function findDuplicateReferences(entries, now = new Date()) {
  const byRef = new Map();
  for (const e of entries || []) {
    if (!e.reference) continue;
    if (!byRef.has(e.reference)) byRef.set(e.reference, []);
    byRef.get(e.reference).push(e);
  }
  const findings = [];
  for (const [reference, group] of byRef) {
    if (group.length < 2) continue;
    findings.push({
      reference,
      count: group.length,
      entryNumbers: group.map((e) => e.entryNumber),
      dates: group.map((e) => e.date),
      evaluatedAt: now.toISOString(),
    });
  }
  return findings;
}

export function findStaleDraftJes(entries, now = new Date(), maxAgeDays = STALE_DRAFT_DAYS) {
  const cutoff = now.getTime() - maxAgeDays * 86400000;
  const findings = [];
  for (const e of entries || []) {
    const ts = new Date(e.date).getTime();
    if (Number.isNaN(ts) || ts >= cutoff) continue;
    findings.push({
      entryNumber: e.entryNumber,
      date: e.date,
      ageDays: Math.floor((now.getTime() - ts) / 86400000),
      description: e.description,
    });
  }
  return findings;
}

export function findOverduePayables(bills, now = new Date()) {
  const findings = [];
  for (const b of bills || []) {
    const due = new Decimal(b.totalAmount || 0).minus(b.amountPaid || 0);
    if (due.lessThanOrEqualTo(0)) continue;
    const dueTs = new Date(b.dueDate).getTime();
    if (Number.isNaN(dueTs) || dueTs >= now.getTime()) continue;
    findings.push({
      invoiceNumber: b.invoiceNumber,
      vendor: b.vendorName || b.customerName,
      dueDate: b.dueDate,
      daysOverdue: Math.floor((now.getTime() - dueTs) / 86400000),
      amountDue: due.toFixed(2),
    });
  }
  return findings;
}

export function findNegativeCash(balances) {
  const findings = [];
  for (const row of balances || []) {
    const acct = row.account;
    if (!acct) continue;
    if ((acct.type || '').toLowerCase() !== 'asset') continue;
    const label = `${acct.name || ''} ${acct.subtype || ''}`;
    if (!/cash|bank/i.test(label)) continue;
    let balance;
    try {
      balance = new Decimal(row.balance || 0);
    } catch {
      continue;
    }
    if (balance.isNegative()) {
      findings.push({
        code: acct.code,
        name: acct.name,
        balance: balance.toFixed(2),
      });
    }
  }
  return findings;
}

// ─── Evaluation (DB) ──────────────────────────────────────────────────────────

class FinanceExceptionService {
  async evaluate() {
    const now = new Date();
    const staleCutoff = new Date(now.getTime() - STALE_DRAFT_DAYS * 86400000);

    const [posted, staleDrafts, overdueBills, balances] = await Promise.all([
      JournalEntry.find({ status: { $in: ['POSTED', 'posted'] } })
        .select('entryNumber date description reference lines')
        .lean(),
      JournalEntry.find({
        status: { $in: ['DRAFT', 'draft', 'VALIDATED', 'validated'] },
        date: { $lt: staleCutoff },
      })
        .select('entryNumber date description')
        .lean(),
      Invoice.find({
        type: 'purchase',
        status: { $nin: ['cancelled', 'paid'] },
        dueDate: { $lt: now },
      })
        .select('invoiceNumber vendorName customerName dueDate totalAmount amountPaid')
        .lean(),
      AccountBalance.find({}).populate('account', 'code name type subtype').lean(),
    ]);

    const findings = {
      UNBALANCED_POSTED_JE: findUnbalancedPostedJes(posted),
      DUPLICATE_JE_REFERENCE: findDuplicateReferences(posted, now),
      STALE_DRAFT_JE: findStaleDraftJes(staleDrafts, now),
      OVERDUE_PAYABLE: findOverduePayables(overdueBills, now),
      NEGATIVE_CASH: findNegativeCash(balances),
    };

    const signals = [];
    let resolvedRules = 0;

    for (const rule of RULES) {
      const ruleFindings = findings[rule.code] || [];
      if (ruleFindings.length > 0) {
        const sig = await emitSignal({
          signalId: rule.signalId,
          traceId: buildTraceId(),
          module: 'FINANCE_EXCEPTION',
          entityType: 'FINANCE_RULE',
          entityId: rule.code,
          severity: rule.severity,
          context: {
            rule_code: rule.code,
            rule_description: rule.description,
            finding_count: ruleFindings.length,
            findings: ruleFindings.slice(0, MAX_FINDINGS),
            evaluated_at: now.toISOString(),
          },
        });
        signals.push(sig);
      } else {
        // Condition cleared → close the active signal so the list reflects
        // current state. updateMany is workspace-forced by companyScope.
        const res = await ComplianceSignal.updateMany(
          { type: rule.signalId, status: 'active' },
          { $set: { status: 'resolved', resolvedAt: now } }
        );
        resolvedRules += res.modifiedCount || 0;
      }
    }

    return { findings, signals, resolvedCount: resolvedRules, evaluatedAt: now };
  }

  async listExceptions({ limit = 50, page = 1 } = {}) {
    const pageNum = Math.max(1, parseInt(page, 10) || 1);
    const limitNum = Math.min(200, Math.max(1, parseInt(limit, 10) || 50));
    const query = { type: { $in: RULE_TYPES } };
    const [signals, total] = await Promise.all([
      ComplianceSignal.find(query)
        .sort({ created_at: -1 })
        .skip((pageNum - 1) * limitNum)
        .limit(limitNum),
      ComplianceSignal.countDocuments(query),
    ]);
    return { signals, pagination: { page: pageNum, limit: limitNum, total } };
  }

  async resolveException(id, userId) {
    const signal = await ComplianceSignal.findOne({ _id: id, type: { $in: RULE_TYPES } }).catch(() => null);
    if (!signal) {
      const err = new Error('Finance exception not found');
      err.statusCode = 404;
      throw err;
    }
    if (signal.status === 'resolved') {
      const err = new Error('Finance exception is already resolved');
      err.statusCode = 400;
      throw err;
    }
    signal.status = 'resolved';
    signal.resolvedBy = userId;
    signal.resolvedAt = new Date();
    await signal.save();
    return signal;
  }
}

export default new FinanceExceptionService();
