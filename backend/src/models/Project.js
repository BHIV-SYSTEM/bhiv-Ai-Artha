import mongoose from 'mongoose';
import { randomUUID } from 'crypto';
import companyScope from '../utils/companyScope.js';

const validateDecimal = {
  validator: (v) => v === '' || v === null || v === undefined || (!isNaN(Number(v)) && isFinite(Number(v))),
  message: '{VALUE} is not a valid decimal amount',
};

/**
 * Project — project costing, cost-to-completion and investment analysis
 * (mandate §D / acceptance scenario 2, Day 4).
 *
 * `approvedBudget`, `etc` (estimate-to-complete) and `costModel` are
 * ESTIMATES — never actuals. Actual costs/revenue are derived on read from
 * documents tagged with `projectId` (Invoice/Expense) that are linked to
 * posted journal entries — ARTHA remains the single accounting truth.
 */
const projectSchema = new mongoose.Schema({
  projectCode: {
    type: String,
    unique: true,
    immutable: true,
    default: () => `PRJ-${randomUUID().slice(0, 8).toUpperCase()}`,
    index: true,
  },
  name: {
    type: String,
    required: true,
    trim: true,
  },
  description: { type: String },
  status: {
    type: String,
    enum: ['planning', 'active', 'on_hold', 'closed'],
    default: 'planning',
    index: true,
  },
  startDate: { type: Date, default: null },
  targetEndDate: { type: Date, default: null },
  // ── Estimates (mandate: estimates ≠ actuals) ────────────────────────
  approvedBudget: {
    type: String,
    default: '0',
    validate: validateDecimal,
  },
  etc: {
    amount: { type: String, default: '0', validate: validateDecimal },
    note: { type: String },
    updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    updatedAt: { type: Date, default: null },
  },
  costModel: {
    staffing: [{
      role: { type: String, required: true },
      monthlyRate: { type: String, default: '0', validate: validateDecimal },
      months: { type: Number, default: 0, min: 0 },
      _id: false,
    }],
    infra: [{
      item: { type: String, required: true },
      monthlyCost: { type: String, default: '0', validate: validateDecimal },
      months: { type: Number, default: 0, min: 0 },
      _id: false,
    }],
  },
  // ── Tenancy ─────────────────────────────────────────────────────────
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

projectSchema.index({ companyId: 1, status: 1 });

projectSchema.pre('validate', function (next) {
  if (this.startDate && this.targetEndDate && this.startDate > this.targetEndDate) {
    next(new Error('startDate must be on or before targetEndDate'));
    return;
  }
  next();
});

projectSchema.plugin(companyScope);

export default mongoose.model('Project', projectSchema);
