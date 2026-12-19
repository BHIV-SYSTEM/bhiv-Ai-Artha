import mongoose from 'mongoose';
import { randomUUID } from 'crypto';
import companyScope from '../utils/companyScope.js';

const validateDecimal = {
  validator: (v) => v === '' || v === null || v === undefined || (!isNaN(Number(v)) && isFinite(Number(v))),
  message: '{VALUE} is not a valid decimal amount',
};

/**
 * Customer master.
 *
 * Deliberately standalone: existing invoices keep their embedded customer
 * strings, so no historical document is modified. New invoices may link a
 * customerId, but the embedded string stays authoritative for old records.
 */
const customerSchema = new mongoose.Schema({
  customerId: {
    type: String,
    unique: true,
    default: () => `CUST-${randomUUID()}`,
    immutable: true,
    index: true,
  },
  code: {
    type: String,
    trim: true,
    uppercase: true,
  },
  name: {
    type: String,
    required: true,
    trim: true,
  },
  displayName: { type: String, trim: true },
  contactPerson: { type: String, trim: true },
  email: { type: String, trim: true, lowercase: true },
  phone: { type: String, trim: true },
  gstin: { type: String, trim: true, uppercase: true },
  pan: { type: String, trim: true, uppercase: true },
  address: {
    line1: String,
    line2: String,
    city: String,
    state: String,
    pincode: String,
    country: { type: String, default: 'India' },
  },
  currency: { type: String, default: 'INR' },
  paymentTermsDays: { type: Number, default: 0, min: 0 },
  creditLimit: { type: String, default: '0', validate: validateDecimal },
  // Maintained by the service when invoices/payments post. Never hand-edited.
  outstandingBalance: { type: String, default: '0', validate: validateDecimal },
  overdueAmount: { type: String, default: '0', validate: validateDecimal },
  lastInvoiceDate: Date,
  lastPaymentDate: Date,
  status: { type: String, enum: ['active', 'inactive'], default: 'active', index: true },
  source: { type: String, enum: ['manual', 'tally', 'setu', 'import'], default: 'manual' },
  notes: String,
  tags: [String],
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

customerSchema.index({ companyId: 1, name: 1 });
customerSchema.index({ companyId: 1, code: 1 }, {
  unique: true,
  partialFilterExpression: { code: { $type: 'string' } },
});

customerSchema.plugin(companyScope);

export default mongoose.model('Customer', customerSchema);
