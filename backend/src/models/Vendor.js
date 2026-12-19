import mongoose from 'mongoose';
import { randomUUID } from 'crypto';
import companyScope from '../utils/companyScope.js';

const validateDecimal = {
  validator: (v) => v === '' || v === null || v === undefined || (!isNaN(Number(v)) && isFinite(Number(v))),
  message: '{VALUE} is not a valid decimal amount',
};

/**
 * Vendor master.
 *
 * Standalone by design: existing expenses keep their free-text `vendor`
 * string, so no historical document is modified.
 */
const vendorSchema = new mongoose.Schema({
  vendorId: {
    type: String,
    unique: true,
    default: () => `VEND-${randomUUID()}`,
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
  tan: { type: String, trim: true, uppercase: true },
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
  isGSTRegistered: { type: Boolean, default: true },
  reverseChargeApplicable: { type: Boolean, default: false },
  defaultTDSSection: { type: String, trim: true },
  // Payable to this vendor. Maintained when purchase invoices/payments post.
  outstandingPayable: { type: String, default: '0', validate: validateDecimal },
  overdueAmount: { type: String, default: '0', validate: validateDecimal },
  lastBillDate: Date,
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

vendorSchema.index({ companyId: 1, name: 1 });
vendorSchema.index({ companyId: 1, code: 1 }, {
  unique: true,
  partialFilterExpression: { code: { $type: 'string' } },
});

vendorSchema.plugin(companyScope);

export default mongoose.model('Vendor', vendorSchema);
