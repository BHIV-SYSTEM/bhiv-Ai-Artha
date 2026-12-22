import mongoose from 'mongoose';
import Decimal from 'decimal.js';
import { randomUUID } from 'crypto';
import Settlement, { mintSettlementId } from '../models/Settlement.js';
import Invoice from '../models/Invoice.js';
import invoiceService from './invoice.service.js';
import auditService from './audit.service.js';
import logger from '../config/logger.js';

export const SETTLEMENT_TYPES = ['receipt', 'payment'];
export const PAYMENT_METHODS = ['cash', 'bank_transfer', 'check', 'card', 'upi', 'other'];
// Invoice statuses whose amountDue is actually collectible/payable. Draft
// (never sent/posted) and paid/cancelled documents must not be settled.
export const OPEN_STATUSES = ['sent', 'partial', 'overdue'];

class ValidationError extends Error {
  constructor(message) {
    super(message);
    this.statusCode = 400;
  }
}

/**
 * Pure settlement planner — no DB access, unit-tested in
 * `tests/settlementPlan.test.js`.
 *
 * @param {object} input
 * @param {'receipt'|'payment'} input.type      batch direction
 * @param {Array}  input.invoices               plain invoice objects
 *                                              ({_id, invoiceNumber, type,
 *                                              status, amountDue, customerName,
 *                                              vendorName})
 * @param {Array}  [input.amounts]              optional per-leg amounts;
 *                                              omitted = full amount due
 * @returns {Array} legs [{invoiceId, invoiceNumber, party, amount}]
 * @throws {ValidationError} on any structural problem — validated up front
 *   so a bad batch never posts a single journal entry.
 */
export function planSettlement({ type, invoices, amounts }) {
  if (!SETTLEMENT_TYPES.includes(type)) {
    throw new ValidationError('settlementType must be receipt or payment');
  }
  if (!Array.isArray(invoices) || invoices.length === 0) {
    throw new ValidationError('At least one invoice is required');
  }
  if (amounts !== undefined && amounts !== null) {
    if (!Array.isArray(amounts) || amounts.length !== invoices.length) {
      throw new ValidationError('amounts must be an array aligned with invoiceIds');
    }
  }

  const seen = new Set();
  return invoices.map((inv, i) => {
    const id = String(inv._id ?? inv.id ?? '');
    if (!id) throw new ValidationError(`Invoice at position ${i + 1} has no id`);
    if (seen.has(id)) {
      throw new ValidationError(`Duplicate invoice in settlement: ${inv.invoiceNumber || id}`);
    }
    seen.add(id);

    const isBill = inv.type === 'purchase';
    if (type === 'receipt' && isBill) {
      throw new ValidationError(`${inv.invoiceNumber} is a vendor bill; use settlementType payment`);
    }
    if (type === 'payment' && !isBill) {
      throw new ValidationError(`${inv.invoiceNumber} is a sales invoice; use settlementType receipt`);
    }
    if (!OPEN_STATUSES.includes(inv.status)) {
      throw new ValidationError(
        `${inv.invoiceNumber} is not open (status: ${inv.status})`
      );
    }

    const due = new Decimal(inv.amountDue || 0);
    if (due.lessThanOrEqualTo(0)) {
      throw new ValidationError(`${inv.invoiceNumber} has no amount due`);
    }

    let amount = due;
    if (amounts && amounts[i] !== undefined && amounts[i] !== null && amounts[i] !== '') {
      let requested;
      try {
        requested = new Decimal(amounts[i]);
      } catch {
        throw new ValidationError(`Invalid amount for ${inv.invoiceNumber}`);
      }
      if (requested.lessThanOrEqualTo(0)) {
        throw new ValidationError(`Amount for ${inv.invoiceNumber} must be greater than zero`);
      }
      if (requested.greaterThan(due)) {
        throw new ValidationError(
          `Amount for ${inv.invoiceNumber} exceeds amount due (${due.toFixed(2)})`
        );
      }
      amount = requested;
    }

    return {
      invoiceId: id,
      invoiceNumber: inv.invoiceNumber,
      party: isBill ? (inv.vendorName || inv.customerName) : (inv.customerName || inv.vendorName),
      amount: amount.toFixed(2),
      amountDueBefore: due.toFixed(2),
    };
  });
}

class SettlementService {
  /**
   * Create and apply a settlement batch.
   *
   * Flow: fetch (workspace-scoped) → validate EVERYTHING up front via
   * planSettlement → apply legs sequentially through
   * invoiceService.recordPayment (each leg posts its own JE atomically) →
   * persist the header with per-leg outcomes.
   *
   * Legs are NOT one big transaction: each recordPayment opens its own
   * transaction (and nested JE transaction), so a mid-batch failure leaves
   * earlier legs posted. That is reported honestly — status `partial` with
   * per-leg errors — rather than pretending atomicity the ledger cannot
   * provide. Pre-validation makes this path reachable only via races.
   */
  async createSettlement({ type, invoiceIds, amounts, paymentMethod, reference, notes, userId }) {
    if (!PAYMENT_METHODS.includes(paymentMethod)) {
      throw new ValidationError(
        `Valid payment method required (${PAYMENT_METHODS.join(', ')})`
      );
    }
    if (!Array.isArray(invoiceIds) || invoiceIds.length === 0) {
      throw new ValidationError('At least one invoiceId is required');
    }
    if (invoiceIds.length !== new Set(invoiceIds.map(String)).size) {
      throw new ValidationError('Duplicate invoiceId in settlement');
    }

    const invoices = await Invoice.find({ _id: { $in: invoiceIds } });
    const byId = new Map(invoices.map((d) => [String(d._id), d]));

    const missing = invoiceIds.filter((id) => !byId.has(String(id)));
    if (missing.length) {
      throw new ValidationError(`Invoice not found: ${missing.join(', ')}`);
    }

    const ordered = invoiceIds.map((id) => byId.get(String(id)));
    const plan = planSettlement({ type, invoices: ordered, amounts });

    const traceId = randomUUID();
    // Pre-mint so every leg's payment record carries the batch id.
    const settlementId = await mintSettlementId();
    const legs = [];
    let appliedAmount = new Decimal(0);
    let failedAmount = new Decimal(0);

    for (const leg of plan) {
      const doc = byId.get(leg.invoiceId);
      try {
        const updated = await invoiceService.recordPayment(
          leg.invoiceId,
          {
            amount: leg.amount,
            paymentMethod,
            reference,
            notes: notes ? `[${settlementId}] ${notes}` : `[${settlementId}]`,
          },
          userId
        );
        const lastPayment = updated?.payments?.[updated.payments.length - 1];
        appliedAmount = appliedAmount.plus(leg.amount);
        legs.push({
          invoice: doc._id,
          invoiceNumber: leg.invoiceNumber,
          party: leg.party,
          amount: leg.amount,
          amountDueBefore: leg.amountDueBefore,
          journalEntryId: lastPayment?.journalEntryId,
          status: 'applied',
        });
      } catch (err) {
        failedAmount = failedAmount.plus(leg.amount);
        logger.warn(`Settlement leg failed for ${leg.invoiceNumber}: ${err.message}`);
        legs.push({
          invoice: doc._id,
          invoiceNumber: leg.invoiceNumber,
          party: leg.party,
          amount: leg.amount,
          amountDueBefore: leg.amountDueBefore,
          status: 'failed',
          error: err.message,
        });
      }
    }

    const appliedLegs = legs.filter((l) => l.status === 'applied').length;
    const failedLegs = legs.length - appliedLegs;
    const status = failedLegs === 0 ? 'completed' : appliedLegs === 0 ? 'failed' : 'partial';

    const settlement = await Settlement.create({
      settlementId,
      settlementType: type,
      status,
      legs,
      totalLegs: legs.length,
      appliedLegs,
      failedLegs,
      totalAmount: appliedAmount.plus(failedAmount).toFixed(2),
      appliedAmount: appliedAmount.toFixed(2),
      paymentMethod,
      reference,
      notes,
      traceId,
      initiatedBy: userId,
    });

    await auditService.recordEvent({
      eventType: 'SETTLEMENT_RECORDED',
      category: 'financial',
      entityType: 'Settlement',
      entityId: settlement._id,
      traceId,
      userId,
      details: {
        settlementId: settlement.settlementId,
        settlementType: type,
        status,
        totalLegs: legs.length,
        appliedLegs,
        failedLegs,
        totalAmount: settlement.totalAmount,
        paymentMethod,
        invoiceNumbers: legs.map((l) => l.invoiceNumber),
      },
    });

    return settlement;
  }

  async getSettlements({ settlementType, status, page = 1, limit = 20 } = {}) {
    const query = {};
    if (settlementType) query.settlementType = settlementType;
    if (status) query.status = status;

    const pageNum = Math.max(1, parseInt(page, 10) || 1);
    const limitNum = Math.min(100, Math.max(1, parseInt(limit, 10) || 20));

    const [settlements, total] = await Promise.all([
      Settlement.find(query)
        .sort({ createdAt: -1 })
        .skip((pageNum - 1) * limitNum)
        .limit(limitNum),
      Settlement.countDocuments(query),
    ]);

    return { settlements, pagination: { page: pageNum, limit: limitNum, total } };
  }

  async getSettlement(id) {
    // A SETL-… id is not a valid ObjectId: putting it in an `_id` clause
    // would CastError the whole $or query, so only add `_id` when it casts.
    const query = mongoose.isValidObjectId(id)
      ? { $or: [{ settlementId: id }, { _id: id }] }
      : { settlementId: id };
    const settlement = await Settlement.findOne(query).catch(() => null);
    if (!settlement) {
      const err = new Error('Settlement not found');
      err.statusCode = 404;
      throw err;
    }
    return settlement;
  }
}

export default new SettlementService();
