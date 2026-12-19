import mongoose from 'mongoose';
import { randomUUID } from 'crypto';
import companyScope from '../utils/companyScope.js';

const validateDecimal = {
  validator: (v) => v === '' || v === null || v === undefined || (!isNaN(Number(v)) && isFinite(Number(v))),
  message: '{VALUE} is not a valid decimal amount',
};

/**
 * Generic multi-step approval request (CA -> CEO -> co-founder by default).
 *
 * Design rules (Day 2 / Tier 1):
 *  - One chain per request, stored as an ordered list of steps. The default
 *    chain is ['accountant', 'ceo', 'co_founder'] (the CA acts under the
 *    accountant role); callers may pass a custom chain drawn from
 *    ALLOWED_CHAIN_ROLES.
 *  - ARTHA owns accounting truth: an approval request NEVER mutates the
 *    subject document itself. Downstream services act only after the chain
 *    reports `status: 'approved'`.
 *  - Segregation of duties: the initiating user can never approve their own
 *    request (enforced in approval.service). Requests raised by MITRA are
 *    flagged `initiatedBy.viaAgent` so the host user behind the agent is
 *    visibly blocked from approving MITRA's own action.
 *  - Deactivate/cancel, never hard-delete: rejected/cancelled requests are
 *    retained for audit.
 */
const approvalRequestSchema = new mongoose.Schema({
  requestNumber: {
    type: String,
    unique: true,
    default: () => `APR-${randomUUID()}`,
    immutable: true,
    index: true,
  },
  subjectType: {
    type: String,
    enum: [
      'expense',
      'purchase_invoice',
      'payment',
      'invoice',
      'journal_entry',
      'report',
      'config',
      'mitra_action',
      'other',
    ],
    required: true,
    index: true,
  },
  // Polymorphic subject link (no single ref: the subject may live in any
  // collection). subjectRef carries the human-readable number for display.
  subjectId: { type: mongoose.Schema.Types.ObjectId, default: null },
  subjectRef: { type: String, default: '' },
  title: { type: String, required: true, trim: true },
  description: { type: String, default: '' },
  amount: { type: String, default: '', validate: validateDecimal },
  currency: { type: String, default: 'INR' },
  metadata: { type: mongoose.Schema.Types.Mixed, default: {} },

  status: {
    type: String,
    enum: ['pending', 'approved', 'rejected', 'cancelled'],
    default: 'pending',
    index: true,
  },
  // Ordered approval chain. Each step is acted on in sequence.
  chain: [{
    seq: { type: Number, required: true },
    role: {
      type: String,
      enum: ['admin', 'accountant', 'ceo', 'co_founder'],
      required: true,
    },
    status: {
      type: String,
      enum: ['pending', 'approved', 'rejected'],
      default: 'pending',
    },
    approver: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    approverRole: { type: String, default: '' },
    comment: { type: String, default: '' },
    // True when an admin acted on a step owned by a different role.
    override: { type: Boolean, default: false },
    actedAt: { type: Date, default: null },
  }],
  currentStep: { type: Number, default: 0 },

  initiatedBy: {
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    role: { type: String, default: '' },
    // True when the request was raised by MITRA acting under this host user.
    // The host user is then blocked from approving the request (MITRA must
    // not approve its own actions).
    viaAgent: { type: Boolean, default: false },
    agentCapability: { type: String, default: '' },
  },

  decidedAt: { type: Date, default: null },
  companyId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Company',
    index: true,
  },
  createdBy: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
  },
}, {
  timestamps: true,
});

approvalRequestSchema.index({ companyId: 1, status: 1 });
approvalRequestSchema.index({ companyId: 1, subjectType: 1, subjectId: 1 });

approvalRequestSchema.plugin(companyScope);

export default mongoose.model('ApprovalRequest', approvalRequestSchema);
