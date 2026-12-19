import Decimal from 'decimal.js';
import { randomUUID } from 'crypto';
import Invoice from '../models/Invoice.js';
import JournalEntry from '../models/JournalEntry.js';
import ChartOfAccounts from '../models/ChartOfAccounts.js';
import Vendor from '../models/Vendor.js';
import ledgerService from './ledger.service.js';
import companySettingsService from './companySettings.service.js';
import { calculateGSTBreakdown, buildGSTValidationError } from './gstEngine.service.js';
import auditService from './audit.service.js';
import evidenceAutomationService from './evidenceAutomation.service.js';
import tantraService from './tantra.service.js';
import cacheService from './cache.service.js';
import logger from '../config/logger.js';

/**
 * Purchase bills (accounts payable).
 *
 * Documents live on the SAME Invoice collection with `type: 'purchase'`, so
 * there is one invoice store and one ledger. Sales code paths are untouched:
 * every sales query filters `type != 'purchase'`.
 *
 * Posting rules (mirroring the sales side exactly):
 *  - a bill posts once, idempotently keyed on `reference = invoiceNumber`,
 *  - all amounts go through ledgerService.createJournalEntry, which enforces
 *    double-entry balance and the draft -> validate -> post workflow,
 *  - estimates are NEVER posted: only a real supplier bill creates AP.
 */

const EXPENSE_DEFAULT_CODE = '5000'; // Cost of Goods Sold / Purchases
const AP_CODE = '2000';             // Accounts Payable
const INPUT_GST_CODES = { cgst: '2301', sgst: '2302', igst: '2303' };

class PurchaseInvoiceService {
  /**
   * Create a purchase bill from a supplier invoice.
   * GST is computed server-side and overwrites whatever the client sent.
   */
  async createPurchaseBill(data, userId) {
    const vendorName = String(data.vendorName || data.customerName || '').trim();
    if (!vendorName) {
      throw new Error('Vendor name is required for a purchase bill');
    }

    // Resolve the vendor master when linked, but never fail the bill on it —
    // one-off suppliers are legitimate.
    let vendor = null;
    if (data.vendorId) {
      vendor = await Vendor.findOne({ vendorId: data.vendorId })
        || (await Vendor.findById(data.vendorId).catch(() => null));
      if (!vendor) throw new Error('Vendor not found');
    }

    const vendorState = data.vendorState
      || vendor?.address?.state
      || (data.vendorGSTIN ? data.vendorGSTIN.substring(0, 2) : null);

    const settings = await companySettingsService.getSettings();
    const companyState = settings?.address?.state
      || (settings?.gstin ? settings.gstin.substring(0, 2) : null);

    if (!companyState) {
      throw buildGSTValidationError('Company state is required for GST', { stage: 'purchase-create' });
    }

    const lines = (data.lines && data.lines.length) ? data.lines : (data.items || []);
    if (!lines.length) throw new Error('At least 1 line item required');

    let totalTaxable = new Decimal(0);
    let totalCGST = new Decimal(0);
    let totalSGST = new Decimal(0);
    let totalIGST = new Decimal(0);
    let taxType = null;
    const gstDetails = [];

    lines.forEach((line, index) => {
      const quantity = new Decimal(line.quantity || 0);
      const unitPrice = new Decimal(line.unitPrice || 0);
      const lineAmount = (line.amount !== undefined && line.amount !== null)
        ? new Decimal(line.amount)
        : quantity.times(unitPrice);
      const lineRate = (line.taxRate !== undefined && line.taxRate !== null)
        ? line.taxRate
        : data.taxRate;

      if (lineRate === undefined || lineRate === null) {
        throw buildGSTValidationError('GST rate is required for purchase line', { line: index + 1 });
      }

      if (!vendorState) {
        throw buildGSTValidationError('Vendor state or GSTIN is required for GST', { line: index + 1 });
      }

      const detail = calculateGSTBreakdown({
        transaction_type: 'purchase',
        amount: lineAmount.toDecimalPlaces(2).toString(),
        gst_rate: lineRate,
        supplier_state: vendorState,
        company_state: companyState,
      });

      if (taxType === null) taxType = detail.is_interstate ? 'interstate' : 'intrastate';
      if ((detail.is_interstate && taxType !== 'interstate') ||
          (!detail.is_interstate && taxType !== 'intrastate')) {
        throw buildGSTValidationError('Mixed GST tax types are not allowed', { vendorName });
      }

      gstDetails.push({ ...detail, amount: lineAmount.toDecimalPlaces(2).toString() });

      totalTaxable = totalTaxable.plus(detail.taxable_value || 0);
      totalCGST = totalCGST.plus(detail.cgst || 0);
      totalSGST = totalSGST.plus(detail.sgst || 0);
      totalIGST = totalIGST.plus(detail.igst || 0);
    });

    const totalTax = totalCGST.plus(totalSGST).plus(totalIGST);
    const totalAmount = totalTaxable.plus(totalTax);

    const invoice = new Invoice({
      ...data,
      type: 'purchase',
      // Counterparty name doubles as customerName so every existing list,
      // search, report and detail view renders purchase bills unchanged.
      customerName: vendorName,
      vendorName,
      customerEmail: data.vendorEmail || data.customerEmail || '',
      vendorEmail: data.vendorEmail || '',
      customerState: vendorState,
      vendorState,
      customerGSTIN: data.vendorGSTIN || data.customerGSTIN,
      vendorGSTIN: data.vendorGSTIN || data.customerGSTIN,
      invoiceDate: data.invoiceDate || new Date(),
      dueDate: data.dueDate || new Date(),
      invoiceNumber: data.invoiceNumber || (await this._nextBillNumber()),
      subtotal: totalTaxable.toString(),
      taxAmount: totalTax.toString(),
      totalTax: totalTax.toString(),
      totalAmount: totalAmount.toString(),
      amountPaid: '0',
      gstBreakdown: {
        cgst: totalCGST.toString(),
        sgst: totalSGST.toString(),
        igst: totalIGST.toString(),
        cess: '0',
      },
      gstDetails,
      status: 'draft',
      createdBy: userId,
    });

    await invoice.save();

    await auditService.recordEvent({
      eventType: 'PURCHASE_BILL_CREATED',
      entityType: 'Invoice',
      entityId: invoice._id,
      traceId: randomUUID(),
      userId,
      details: {
        invoiceNumber: invoice.invoiceNumber,
        vendorName,
        totalAmount: invoice.totalAmount,
        status: invoice.status,
      },
    });

    await evidenceAutomationService.captureAPIResponse({
      operation: 'createPurchaseBill',
      entityType: 'Invoice',
      entityId: invoice._id,
      request: { invoiceNumber: invoice.invoiceNumber, vendorName },
      response: { success: true, invoiceNumber: invoice.invoiceNumber },
      traceId: invoice.trace_id || randomUUID(),
    });

    await tantraService.emitEvent({
      event: 'PURCHASE_BILL_CREATED',
      entityType: 'Invoice',
      entityId: invoice._id,
      details: { invoiceNumber: invoice.invoiceNumber, totalAmount: invoice.totalAmount },
    }).catch(() => {});

    logger.info(`Purchase bill created: ${invoice.invoiceNumber}`);
    return invoice;
  }

  /**
   * Post a purchase bill to the ledger: Dr purchases + input GST / Cr AP.
   * Idempotent — a bill is posted exactly once no matter how often this is
   * called (same guarantee the sales send path gives).
   *
   * NB: every account is resolved/created BEFORE the transaction opens.
   * `ledgerService.createJournalEntry` starts its own (nested) transaction
   * on a different session, which cannot see documents written inside this
   * one until commit — creating accounts here would make validation fail
   * with "Required accounts not found".
   */
  async postPurchaseBill(invoiceId, userId) {
    const { withTransaction } = await import('../config/database.js');

    const invoice = await Invoice.findById(invoiceId);
    if (!invoice) throw new Error('Invoice not found');
    if (invoice.type !== 'purchase') {
      throw new Error('Only purchase bills can be posted here — use send for sales invoices');
    }
    if (invoice.status === 'cancelled') throw new Error('Cannot post a cancelled bill');

    const existing = await JournalEntry.findOne({
      reference: invoice.invoiceNumber,
      status: { $nin: ['VOIDED', 'voided'] },
    });

    if (existing) {
      if (!['POSTED', 'posted'].includes(existing.status)) {
        await ledgerService.postJournalEntry(existing._id, userId);
      }
      logger.warn(`Purchase bill ${invoice.invoiceNumber}: existing journal ${existing.entryNumber} reused (idempotent post)`);
      return { invoice, journalEntry: existing, alreadyPosted: true };
    }

    const expenseAccount = invoice.expenseAccountId
      ? await ChartOfAccounts.findById(invoice.expenseAccountId)
      : await ChartOfAccounts.findOne({ code: EXPENSE_DEFAULT_CODE });

    // Self-heal like the sales path does with revenue/GST accounts: a fresh
    // workspace may not have run CoA seeding yet.
    const expense = expenseAccount || (await ChartOfAccounts.create([{
      code: EXPENSE_DEFAULT_CODE,
      name: 'Cost of Goods Sold',
      type: 'Expense',
      subtype: 'Operating Expense',
      normalBalance: 'debit',
    }]))[0];

    const apAccount = await ChartOfAccounts.findOne({ code: AP_CODE })
      || (await ChartOfAccounts.create([{
        code: AP_CODE,
        name: 'Accounts Payable',
        type: 'Liability',
        subtype: 'Current Liability',
        normalBalance: 'credit',
      }]))[0];

    const gst = invoice.gstBreakdown || {};
    const totalTaxable = new Decimal(invoice.subtotal || 0);
    const totalAmount = new Decimal(invoice.totalAmount || 0);

    // The Invoice schema does not persist gstDetails (strict mode drops it),
    // so rebuild them at post time exactly like the sales send path does —
    // the ledger validates each detail against the rate engine.
    const gstDetails = await this._buildGstDetails(invoice);

    const inputGstLines = [];
    if (!invoice.isReverseCharge) {
      const wanted = [
        { key: 'cgst', code: INPUT_GST_CODES.cgst, label: 'Input CGST' },
        { key: 'sgst', code: INPUT_GST_CODES.sgst, label: 'Input SGST' },
        { key: 'igst', code: INPUT_GST_CODES.igst, label: 'Input IGST' },
      ];
      for (const { key, code, label } of wanted) {
        const amount = new Decimal(gst[key] || 0);
        if (!amount.greaterThan(0)) continue;
        const account = await ChartOfAccounts.findOne({ code })
          || (await ChartOfAccounts.create([{
            code,
            name: label,
            type: 'Asset',
            subtype: 'Current Asset',
            normalBalance: 'debit',
          }]))[0];
        inputGstLines.push({
          account: account._id,
          debit: amount.toString(),
          credit: '0',
          description: label,
        });
      }
    }

    const lines = [
      {
        account: expense._id,
        // Reverse charge carries no separately-claimable input tax, so the
        // whole bill lands on the expense account.
        debit: (invoice.isReverseCharge ? totalAmount : totalTaxable).toString(),
        credit: '0',
        description: invoice.isReverseCharge ? 'Purchases (reverse charge)' : 'Purchases',
      },
      ...inputGstLines,
      {
        account: apAccount._id,
        debit: '0',
        credit: totalAmount.toString(),
        description: `Accounts Payable — ${invoice.vendorName || invoice.customerName}`,
      },
    ];

    return await withTransaction(async (session) => {

      const traceId = randomUUID();
      const journalEntry = await ledgerService.createJournalEntry(
        {
          date: invoice.invoiceDate,
          description: `Purchase bill ${invoice.invoiceNumber} from ${invoice.vendorName || invoice.customerName}`,
          lines,
          reference: invoice.invoiceNumber,
          tags: ['purchase-invoice', invoice.invoiceNumber],
          source: 'SYSTEM',
          trace_id: traceId,
          gstDetails,
          auditAction: 'PURCHASE_BILL_POSTED',
        },
        userId
      );

      await ledgerService.validateJournalEntry(journalEntry._id, userId);
      await ledgerService.postJournalEntry(journalEntry._id, userId);

      invoice.status = 'sent';
      invoice.sentAt = invoice.sentAt || new Date();
      await invoice.save({ session });

      await this._syncVendorPayable(invoice, session);

      await auditService.recordEvent({
        eventType: 'PURCHASE_BILL_POSTED',
        entityType: 'Invoice',
        entityId: invoice._id,
        traceId,
        userId,
        details: {
          invoiceNumber: invoice.invoiceNumber,
          vendorName: invoice.vendorName,
          totalAmount: invoice.totalAmount,
          entryNumber: journalEntry.entryNumber,
        },
      });

      await cacheService.invalidateInvoiceCaches().catch(() => {});
      await cacheService.invalidateLedgerCaches().catch(() => {});

      await tantraService.emitEvent({
        event: 'PURCHASE_BILL_POSTED',
        entityType: 'Invoice',
        entityId: invoice._id,
        details: { invoiceNumber: invoice.invoiceNumber, entryNumber: journalEntry.entryNumber },
      }).catch(() => {});

      logger.info(`Purchase bill posted: ${invoice.invoiceNumber} -> ${journalEntry.entryNumber}`);
      return { invoice, journalEntry, alreadyPosted: false };
    });
  }

  /**
   * Accounts payable aging, grouped by vendor.
   * Buckets match the receivables buckets exactly so AR and AP line up.
   */
  async getAgedPayables(asOfDate = new Date()) {
    const asOf = new Date(asOfDate);
    const bills = await Invoice.find({
      type: 'purchase',
      status: { $nin: ['cancelled', 'paid'] },
    }).sort({ dueDate: 1 });

    const buckets = { current: 0, '1-30': 0, '31-60': 0, '61-90': 0, '90+': 0 };
    const byVendor = new Map();
    let total = 0;

    for (const bill of bills) {
      const outstanding = new Decimal(bill.amountDue || 0);
      if (!outstanding.greaterThan(0)) continue;

      const due = new Date(bill.dueDate);
      const days = Math.floor((asOf - due) / 86400000);
      const bucket = days <= 0 ? 'current'
        : days <= 30 ? '1-30'
          : days <= 60 ? '31-60'
            : days <= 90 ? '61-90'
              : '90+';

      const amount = outstanding.toNumber();
      buckets[bucket] += amount;
      total += amount;

      const vendorKey = bill.vendorName || bill.customerName || 'Unknown vendor';
      const entry = byVendor.get(vendorKey) || {
        vendor: vendorKey,
        outstanding: 0,
        overdue: 0,
        aging: { current: 0, '1-30': 0, '31-60': 0, '61-90': 0, '90+': 0 },
        bills: [],
      };
      entry.outstanding += amount;
      entry.aging[bucket] += amount;
      if (days > 0) entry.overdue += amount;
      entry.bills.push({
        invoiceNumber: bill.invoiceNumber,
        billNumber: bill.billNumber || null,
        invoiceDate: bill.invoiceDate,
        dueDate: bill.dueDate,
        daysOverdue: Math.max(days, 0),
        bucket,
        total: bill.totalAmount,
        paid: bill.amountPaid,
        outstanding: outstanding.toString(),
        status: bill.status,
      });
      byVendor.set(vendorKey, entry);
    }

    return {
      asOfDate: asOf,
      total,
      buckets,
      vendors: [...byVendor.values()].sort((a, b) => b.outstanding - a.outstanding),
      billCount: bills.length,
    };
  }

  /** Bills due within the next N days — feeds the CFO "upcoming payments" view. */
  async getPaymentSchedule(daysAhead = 30, from = new Date()) {
    const start = new Date(from);
    const end = new Date(start.getTime() + daysAhead * 86400000);

    const bills = await Invoice.find({
      type: 'purchase',
      status: { $nin: ['cancelled', 'paid'] },
      dueDate: { $gte: start, $lte: end },
    }).sort({ dueDate: 1 });

    let totalDue = 0;
    const schedule = bills.map((bill) => {
      const outstanding = new Decimal(bill.amountDue || 0).toNumber();
      totalDue += outstanding;
      return {
        invoiceNumber: bill.invoiceNumber,
        vendor: bill.vendorName || bill.customerName,
        dueDate: bill.dueDate,
        outstanding,
        status: bill.status,
      };
    });

    return { from: start, to: end, totalDue, count: schedule.length, schedule };
  }

  /**
   * Recompute per-line GST details for the ledger's GST validator.
   * Same inputs and engine as the sales send path, but transaction_type is
   * 'purchase' so the tax lands in the input buckets.
   */
  async _buildGstDetails(invoice) {
    const lines = (invoice.lines && invoice.lines.length) ? invoice.lines : (invoice.items || []);
    if (!lines.length) return [];

    const settings = await companySettingsService.getSettings();
    const companyState = settings?.address?.state
      || (settings?.gstin ? settings.gstin.substring(0, 2) : null);
    const supplierState = invoice.vendorState || invoice.customerState
      || (invoice.vendorGSTIN || invoice.customerGSTIN
        ? (invoice.vendorGSTIN || invoice.customerGSTIN).substring(0, 2)
        : null);

    if (!companyState || !supplierState) return [];

    const details = [];
    lines.forEach((line) => {
      const quantity = new Decimal(line.quantity || 0);
      const unitPrice = new Decimal(line.unitPrice || 0);
      const lineAmount = (line.amount !== undefined && line.amount !== null)
        ? new Decimal(line.amount)
        : quantity.times(unitPrice);
      const lineRate = (line.taxRate !== undefined && line.taxRate !== null)
        ? line.taxRate
        : invoice.taxRate;
      if (lineRate === undefined || lineRate === null) return;

      const detail = calculateGSTBreakdown({
        transaction_type: 'purchase',
        amount: lineAmount.toDecimalPlaces(2).toString(),
        gst_rate: lineRate,
        supplier_state: supplierState,
        company_state: companyState,
      });
      details.push({ ...detail, amount: lineAmount.toDecimalPlaces(2).toString() });
    });
    return details;
  }

  async _syncVendorPayable(invoice, session) {
    if (!invoice.vendorId) return;
    const vendor = await Vendor.findById(invoice.vendorId).session(session || null);
    if (!vendor) return;

    const openBills = await Invoice.find({
      type: 'purchase',
      vendorId: vendor._id,
      status: { $nin: ['cancelled', 'paid'] },
    }).session(session || null);

    let outstanding = new Decimal(0);
    let overdue = new Decimal(0);
    const now = new Date();
    for (const b of openBills) {
      const due = new Decimal(b.amountDue || 0);
      outstanding = outstanding.plus(due);
      if (new Date(b.dueDate) < now) overdue = overdue.plus(due);
    }

    vendor.outstandingPayable = outstanding.toString();
    vendor.overdueAmount = overdue.toString();
    vendor.lastBillDate = invoice.invoiceDate;
    await vendor.save({ session });
  }

  async _nextBillNumber() {
    const date = new Date().toISOString().slice(0, 10).replace(/-/g, '');
    const { default: Counter } = await import('../models/Counter.js');
    const { getScope } = await import('../utils/companyScope.js');
    const scope = getScope();
    const wsKey = scope && scope.workspace ? String(scope.workspace) : null;
    const seq = wsKey
      ? await Counter.getNextSequence('purchase-bill', { ws: wsKey, date }, { date })
      : await Counter.getNextSequence('purchase-bill', { date }, { date });
    return `BILL-${date}-${String(seq).padStart(4, '0')}`;
  }
}

export default new PurchaseInvoiceService();
