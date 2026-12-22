import mongoose from 'mongoose';
import { randomUUID } from 'crypto';
import companyScope from '../utils/companyScope.js';

const complianceSignalSchema = new mongoose.Schema({
  signal_id: {
    type: String,
    unique: true,
    default: () => `SIG-${randomUUID()}`,
    immutable: true,
    index: true,
  },
  // Workspace that owns this signal. Signal contexts carry tenant business
  // data (invoice numbers, customer names, amounts), so signals are scoped
  // exactly like every other business document: a tenant only ever sees its
  // own alerts. Signals emitted outside a request scope (background jobs)
  // keep companyId null and are visible only to unscoped/platform readers.
  companyId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Company',
    default: null,
    index: true,
  },
  trace_id: {
    type: String,
    required: true,
    immutable: true,
    index: true,
  },
  source: {
    type: String,
    default: 'ARTHA',
    immutable: true,
  },
  type: {
    type: String,
    required: true,
  },
  severity: {
    type: String,
    required: true,
  },
  context: {
    type: mongoose.Schema.Types.Mixed,
    default: {},
  },
  recommendation: String,
  created_at: {
    type: Date,
    default: Date.now,
    immutable: true,
  },

  // SETU dispatch tracking
  dispatch_status: {
    type: String,
    // 'retry_scheduled' / 'retry_exhausted' are written by
    // signalEngine.dispatchToSetu (updateOne skips validation, so the values
    // are already in stored documents — the enum must admit them or any later
    // .save() on such a signal fails validation).
    enum: ['PENDING', 'DISPATCHED', 'ACKNOWLEDGED', 'REJECTED', 'FAILED', 'DEAD_LETTER', 'retry_scheduled', 'retry_exhausted'],
    default: 'PENDING',
    index: true,
  },
  setu_reference: String,
  ack_received_at: Date,
  ack_payload: mongoose.Schema.Types.Mixed,
  dispatched_at: Date,

  // Retry tracking
  retry_count: {
    type: Number,
    default: 0,
  },
  max_retries: {
    type: Number,
    default: 3,
  },
  next_retry_at: Date,

  // Evidence
  content_hash: String,
  proof_id: String,
  pipeline_version: { type: String, default: '1.0.0' },

  // Dispatch history
  dispatch_history: [{
    attempt_number: Number,
    attempted_at: Date,
    dispatch_status: String,
    response_status: Number,
    response_body: mongoose.Schema.Types.Mixed,
    response_latency_ms: Number,
    proof_id: String,
  }],

  // Resolution
  status: {
    type: String,
    enum: ['active', 'acknowledged', 'resolved', 'dismissed'],
    default: 'active',
  },
  resolvedBy: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
  },
  resolvedAt: Date,
}, {
  timestamps: true,
});

complianceSignalSchema.index({ type: 1, severity: 1, created_at: -1 });
complianceSignalSchema.index({ next_retry_at: 1 });
complianceSignalSchema.index({ setu_reference: 1 });

// Workspace scoping: stamp on write, force filter on read (see companyScope).
complianceSignalSchema.plugin(companyScope);

export default mongoose.model('ComplianceSignal', complianceSignalSchema);
