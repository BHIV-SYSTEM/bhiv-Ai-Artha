import mongoose from 'mongoose';
import Decimal from 'decimal.js';
import Counter from './Counter.js';
import companyScope, { getScope } from '../utils/companyScope.js';

/**
 * Mint SETL-YYYYMMDD-NNNN with a workspace-scoped sequence (global Counter
 * keyed by ws+date, falling back to the date-only key for unscoped writes).
 * Shared by the model's pre-save safety net and the service, which needs the
 * id BEFORE legs are applied so every leg payment can carry it.
 */
export async function mintSettlementId() {
  const date = new Date().toISOString().slice(0, 10).replace(/-/g, '');
  const scope = getScope();
  const wsKey = scope && scope.workspace ? String(scope.workspace) : null;
  const seq = wsKey
    ? await Counter.getNextSequence('settlement', { ws: wsKey, date }, { date })
    : await Counter.getNextSequence('settlement', { date }, { date });
  return `SETL-${date}-${String(seq).padStart(4, '0')}`;
}

const validateDecimal = {
  validator: function(v) {
    if (v === null || v === undefined) return true;
    try { new Decimal(v); return true; } catch { return false; }
  },
  message: 'Invalid decimal value',
};

/**
 * Settlement — one batch that applies payments across several open invoices
 * (receipts) or vendor bills (payments) in a single auditable unit.
 *
 * A settlement never posts to the ledger itself: every leg delegates to
 * `invoiceService.recordPayment`, which owns the journal entry (Dr cash /
 * Cr AR for receipts, Dr AP / Cr cash for payments) with its `-PMT-`
 * reference. The Settlement document is the batch header + leg ledger, so
 * ARTHA remains the single accounting truth (no second ledger).
 */
const settlementSchema = new mongoose.Schema({
  settlementId: {
    type: String,
    index: true,
    immutable: true,
    // SETL-YYYYMMDD-NNNN — minted in pre('save') from the shared Counter
    // with a per-workspace sequence key (same pattern as BILL- numbers).
    // Uniqueness is per workspace (compound index below): two workspaces may
    // each hold a SETL-20261222-0001, exactly like invoiceNumber.
  },
  settlementType: {
    type: String,
    enum: ['receipt', 'payment'],
    required: true,
    index: true,
  },
  status: {
    type: String,
    enum: ['completed', 'partial', 'failed'],
    default: 'completed',
    index: true,
  },
  legs: [{
    invoice: { type: mongoose.Schema.Types.ObjectId, ref: 'Invoice', required: true },
    invoiceNumber: { type: String, required: true },
    party: String,
    amount: { type: String, required: true, validate: validateDecimal },
    amountDueBefore: { type: String, validate: validateDecimal },
    journalEntryId: { type: mongoose.Schema.Types.ObjectId, ref: 'JournalEntry' },
    status: { type: String, enum: ['applied', 'failed'], required: true },
    error: String,
  }],
  totalLegs: { type: Number, default: 0 },
  appliedLegs: { type: Number, default: 0 },
  failedLegs: { type: Number, default: 0 },
  totalAmount: { type: String, default: '0', validate: validateDecimal },
  appliedAmount: { type: String, default: '0', validate: validateDecimal },
  paymentMethod: {
    type: String,
    enum: ['cash', 'bank_transfer', 'check', 'card', 'upi', 'other'],
    required: true,
  },
  // Client reference stored on each leg's payment record so the whole batch
  // can be traced back from any invoice's payments[].
  reference: String,
  notes: String,
  traceId: { type: String, index: true },
  initiatedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  companyId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Company',
    default: null,
    index: true,
  },
}, {
  timestamps: true,
});

settlementSchema.index({ settlementType: 1, companyId: 1 });
settlementSchema.index({ status: 1, createdAt: -1 });
// Workspace-unique batch ids (mirrors Invoice's {companyId, invoiceNumber}).
settlementSchema.index({ companyId: 1, settlementId: 1 }, { unique: true });

// Mint SETL-YYYYMMDD-NNNN if the service did not pre-mint one.
settlementSchema.pre('save', async function(next) {
  if (this.isNew && !this.settlementId) {
    this.settlementId = await mintSettlementId();
  }
  next();
});

settlementSchema.plugin(companyScope);

export default mongoose.model('Settlement', settlementSchema);
