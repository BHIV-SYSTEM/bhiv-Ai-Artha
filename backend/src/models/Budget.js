import mongoose from 'mongoose';
import { randomUUID } from 'crypto';
import companyScope from '../utils/companyScope.js';

const validateDecimal = {
  validator: (v) => v === '' || v === null || v === undefined || (!isNaN(Number(v)) && isFinite(Number(v))),
  message: '{VALUE} is not a valid decimal amount',
};

/**
 * Budget — planning estimates (mandate §D, Day 4).
 *
 * A budget is NEVER ledger truth: `lines[].plannedAmount` is an estimate.
 * Actuals are computed on read from posted JournalEntry lines
 * (budget.service.getVariance) — ARTHA owns accounting truth, the budget
 * only stores what was PLANNED.
 */
const budgetSchema = new mongoose.Schema({
  budgetNumber: {
    type: String,
    unique: true,
    immutable: true,
    default: () => `BUD-${randomUUID().slice(0, 8).toUpperCase()}`,
    index: true,
  },
  name: {
    type: String,
    required: true,
    trim: true,
  },
  scope: {
    type: String,
    enum: ['company', 'cost_centre'],
    default: 'company',
    index: true,
  },
  // Populated only when scope === 'cost_centre' (validated in the service).
  costCentre: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'CostCentre',
    default: null,
  },
  period: {
    from: { type: Date, required: true },
    to: { type: Date, required: true },
  },
  lines: [{
    account: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'ChartOfAccounts',
      required: true,
    },
    plannedAmount: {
      type: String,
      required: true,
      validate: validateDecimal,
    },
    note: { type: String },
    _id: false,
  }],
  status: {
    type: String,
    enum: ['draft', 'active', 'closed'],
    default: 'draft',
    index: true,
  },
  notes: { type: String },
  companyId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Company',
    default: null,
    index: true,
  },
  createdBy: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true,
  },
}, { timestamps: true });

budgetSchema.index({ companyId: 1, status: 1 });
budgetSchema.index({ companyId: 1, 'period.to': -1 });

budgetSchema.pre('validate', function (next) {
  if (this.period?.from && this.period?.to && this.period.from > this.period.to) {
    next(new Error('period.from must be on or before period.to'));
    return;
  }
  next();
});

budgetSchema.plugin(companyScope);

export default mongoose.model('Budget', budgetSchema);
