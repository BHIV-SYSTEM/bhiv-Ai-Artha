import mongoose from 'mongoose';
import Customer from '../models/Customer.js';
import Vendor from '../models/Vendor.js';
import logger from '../config/logger.js';

/**
 * Shared CRUD for the customer and vendor masters.
 *
 * Integrity rules enforced here:
 *  - parties are NEVER hard-deleted, only deactivated (financial history
 *    must remain attributable to a counterparty),
 *  - outstanding balances are read-only to API consumers (stripped on
 *    create/update) and only ever moved by ledger-posting services,
 *  - name/code uniqueness is per company (workspace scope is applied by
 *    the companyScope plugin on every query).
 */

const MODELS = { customer: Customer, vendor: Vendor };
const ID_FIELD = { customer: 'customerId', vendor: 'vendorId' };
const BALANCE_FIELD = { customer: 'outstandingBalance', vendor: 'outstandingPayable' };

// Fields a caller may never set directly — they are derived from postings.
const READONLY_FIELDS = [
  'outstandingBalance',
  'outstandingPayable',
  'overdueAmount',
  'companyId',
  'customerId',
  'vendorId',
  'createdAt',
  'updatedAt',
];

const stripReadonly = (data = {}) => {
  const clean = { ...data };
  for (const field of READONLY_FIELDS) delete clean[field];
  return clean;
};

class PartyService {
  constructor(kind) {
    this.kind = kind;
    this.Model = MODELS[kind];
    this.idField = ID_FIELD[kind];
    this.balanceField = BALANCE_FIELD[kind];
  }

  async create(data, user) {
    const payload = stripReadonly(data);

    if (!payload.name || !String(payload.name).trim()) {
      throw new Error(`${this.kind} name is required`);
    }

    const nameFilter = { name: new RegExp(`^${escapeRegex(String(payload.name).trim())}$`, 'i') };
    const existingByName = await this.Model.findOne(nameFilter);
    if (existingByName) {
      throw new Error(`${this.kind} "${payload.name}" already exists`);
    }

    if (payload.code) {
      const existingByCode = await this.Model.findOne({ code: payload.code });
      if (existingByCode) {
        throw new Error(`${this.kind} code "${payload.code}" is already in use`);
      }
    }

    const doc = new this.Model(payload);
    if (user?._id) doc.createdBy = user._id;
    await doc.save();
    logger.info(`[${this.kind.toUpperCase()}] created ${doc[this.idField]}`);
    return doc;
  }

  async list({ page = 1, limit = 20, search, status, sort } = {}) {
    const filter = {};
    if (status) filter.status = status;
    if (search) {
      const rx = new RegExp(escapeRegex(String(search).trim()), 'i');
      filter.$or = [
        { name: rx },
        { code: rx },
        { contactPerson: rx },
        { email: rx },
        { phone: rx },
        { gstin: rx },
      ];
    }

    const sortSpec = sort
      ? String(sort).split(',').reduce((acc, part) => {
          const dir = part.startsWith('-') ? -1 : 1;
          acc[part.replace(/^-/, '')] = dir;
          return acc;
        }, {})
      : { createdAt: -1 };

    const safeLimit = Math.min(Math.max(parseInt(limit, 10) || 20, 1), 200);
    const safePage = Math.max(parseInt(page, 10) || 1, 1);

    const [items, total] = await Promise.all([
      this.Model.find(filter)
        .sort(sortSpec)
        .skip((safePage - 1) * safeLimit)
        .limit(safeLimit),
      this.Model.countDocuments(filter),
    ]);

    return {
      data: items,
      pagination: {
        page: safePage,
        limit: safeLimit,
        total,
        pages: Math.max(Math.ceil(total / safeLimit), 1),
      },
    };
  }

  async getById(id) {
    // Natural key first (customerId / vendorId). Only fall back to _id when
    // the caller supplied a real ObjectId — passing a natural key to findById
    // would throw a CastError and surface as a 400 instead of a 404.
    let doc = await this.Model.findOne({ [this.idField]: id });
    if (!doc && mongoose.isValidObjectId(id)) {
      doc = await this.Model.findById(id);
    }
    if (!doc) throw new Error(`${this.kind} not found`);
    return doc;
  }

  async update(id, data) {
    const doc = await this.getById(id);
    const payload = stripReadonly(data);

    if (payload.name && payload.name !== doc.name) {
      const dupe = await this.Model.findOne({
        name: new RegExp(`^${escapeRegex(String(payload.name).trim())}$`, 'i'),
        _id: { $ne: doc._id },
      });
      if (dupe) throw new Error(`${this.kind} "${payload.name}" already exists`);
    }

    if (payload.code && payload.code !== doc.code) {
      const dupe = await this.Model.findOne({ code: payload.code, _id: { $ne: doc._id } });
      if (dupe) throw new Error(`${this.kind} code "${payload.code}" is already in use`);
    }

    for (const [key, value] of Object.entries(payload)) {
      doc.set(key, value);
    }
    await doc.save();
    logger.info(`[${this.kind.toUpperCase()}] updated ${doc[this.idField]}`);
    return doc;
  }

  /**
   * Deactivate only. Financial records referencing this party must stay
   * attributable, so a party with history is never removed from the store.
   */
  async deactivate(id) {
    const doc = await this.getById(id);
    doc.status = 'inactive';
    await doc.save();
    logger.info(`[${this.kind.toUpperCase()}] deactivated ${doc[this.idField]}`);
    return doc;
  }

  async getSummary(id) {
    const doc = await this.getById(id);
    const outstanding = Number(doc[this.balanceField] || 0);
    const overdue = Number(doc.overdueAmount || 0);
    return {
      [this.idField]: doc[this.idField],
      name: doc.name,
      status: doc.status,
      outstanding,
      overdue,
      current: Math.max(outstanding - overdue, 0),
      terms: doc.paymentTermsDays,
      lastActivity:
        this.kind === 'customer'
          ? doc.lastInvoiceDate || doc.lastPaymentDate || null
          : doc.lastBillDate || doc.lastPaymentDate || null,
    };
  }

  async getTotals() {
    const [activeCount, totals] = await Promise.all([
      this.Model.countDocuments({ status: 'active' }),
      this.Model.aggregate([
        {
          $group: {
            _id: null,
            outstanding: { $sum: { $toDouble: `$${this.balanceField}` } },
            overdue: { $sum: { $toDouble: '$overdueAmount' } },
          },
        },
      ]),
    ]);
    return {
      kind: this.kind,
      activeCount,
      outstanding: totals[0]?.outstanding || 0,
      overdue: totals[0]?.overdue || 0,
    };
  }
}

function escapeRegex(value) {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export const customerService = new PartyService('customer');
export const vendorService = new PartyService('vendor');

export default { customerService, vendorService };
