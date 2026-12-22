import Decimal from 'decimal.js';
import { planSettlement, OPEN_STATUSES, PAYMENT_METHODS } from '../src/services/settlement.service.js';

/**
 * Day 6 — settlement batch planner (pure, no DB).
 *
 * Invariant under test: a bad batch (wrong direction, closed document,
 * over-payment, duplicate leg) is rejected BEFORE any journal entry posts;
 * a good batch yields legs whose amounts exactly match what will be
 * recorded against each invoice.
 */

const salesInv = (over = {}) => ({
  _id: '6b1cd596b791d1d33fc68501',
  invoiceNumber: 'INV-0001',
  type: 'sales',
  status: 'sent',
  amountDue: '1000.00',
  customerName: 'Acme Corp',
  ...over,
});

const billInv = (over = {}) => ({
  _id: '6b1cd596b791d1d33fc68502',
  invoiceNumber: 'BILL-0001',
  type: 'purchase',
  status: 'sent',
  amountDue: '500.00',
  vendorName: 'Vendor Pvt Ltd',
  ...over,
});

describe('planSettlement', () => {
  it('plans full amount due per invoice when amounts are omitted', () => {
    const legs = planSettlement({
      type: 'receipt',
      invoices: [salesInv(), salesInv({ _id: 'x2', invoiceNumber: 'INV-0002', amountDue: '250.5' })],
    });

    expect(legs).toHaveLength(2);
    expect(legs[0].amount).toBe('1000.00');
    expect(legs[1].amount).toBe('250.50');
    expect(legs[0].amountDueBefore).toBe('1000.00');
    expect(legs[0].party).toBe('Acme Corp');
  });

  it('plans partial amounts and derives the vendor party on payments', () => {
    const legs = planSettlement({
      type: 'payment',
      invoices: [billInv()],
      amounts: ['125.55'],
    });

    expect(legs[0].amount).toBe('125.55');
    expect(legs[0].amountDueBefore).toBe('500.00');
    expect(legs[0].party).toBe('Vendor Pvt Ltd');
  });

  it('rejects a receipt batch that contains a vendor bill', () => {
    expect(() => planSettlement({ type: 'receipt', invoices: [billInv()] }))
      .toThrow(/vendor bill/);
  });

  it('rejects a payment batch that contains a sales invoice', () => {
    expect(() => planSettlement({ type: 'payment', invoices: [salesInv()] }))
      .toThrow(/sales invoice/);
  });

  it.each(['draft', 'paid', 'cancelled'])('rejects a %s document', (status) => {
    expect(() => planSettlement({ type: 'receipt', invoices: [salesInv({ status })] }))
      .toThrow(/not open/);
  });

  it('accepts every OPEN_STATUSES status', () => {
    for (const status of OPEN_STATUSES) {
      const legs = planSettlement({ type: 'receipt', invoices: [salesInv({ status })] });
      expect(legs).toHaveLength(1);
    }
  });

  it('rejects over-payment beyond amount due', () => {
    expect(() => planSettlement({ type: 'receipt', invoices: [salesInv()], amounts: ['1000.01'] }))
      .toThrow(/exceeds amount due/);
  });

  it('rejects a zero or negative leg amount', () => {
    expect(() => planSettlement({ type: 'receipt', invoices: [salesInv()], amounts: ['0'] }))
      .toThrow(/greater than zero/);
    expect(() => planSettlement({ type: 'receipt', invoices: [salesInv()], amounts: ['-5'] }))
      .toThrow(/greater than zero/);
  });

  it('rejects a non-numeric leg amount', () => {
    expect(() => planSettlement({ type: 'receipt', invoices: [salesInv()], amounts: ['abc'] }))
      .toThrow(/Invalid amount/);
  });

  it('rejects an invoice with nothing due', () => {
    expect(() => planSettlement({ type: 'receipt', invoices: [salesInv({ amountDue: '0' })] }))
      .toThrow(/no amount due/);
  });

  it('rejects duplicate invoices in one batch', () => {
    const a = salesInv();
    expect(() => planSettlement({ type: 'receipt', invoices: [a, { ...a }] }))
      .toThrow(/Duplicate invoice/);
  });

  it('rejects an amounts array that is not aligned with invoices', () => {
    expect(() => planSettlement({ type: 'receipt', invoices: [salesInv()], amounts: ['1', '2'] }))
      .toThrow(/aligned/);
  });

  it('rejects an unknown settlement type and an empty batch', () => {
    expect(() => planSettlement({ type: 'transfer', invoices: [salesInv()] }))
      .toThrow(/receipt or payment/);
    expect(() => planSettlement({ type: 'receipt', invoices: [] }))
      .toThrow(/At least one invoice/);
    expect(() => planSettlement({ type: 'receipt' }))
      .toThrow(/At least one invoice/);
  });

  it('rejects an invoice with no id', () => {
    expect(() => planSettlement({ type: 'receipt', invoices: [{ invoiceNumber: 'X', status: 'sent', amountDue: '10' }] }))
      .toThrow(/no id/);
  });

  it('amounts always carry two decimals so Decimal parsing is loss-free', () => {
    const legs = planSettlement({
      type: 'receipt',
      invoices: [salesInv({ amountDue: '999.9' })],
      amounts: ['0.1'],
    });
    for (const leg of legs) {
      expect(new Decimal(leg.amount).toFixed(2)).toBe(leg.amount);
      expect(new Decimal(leg.amount).lessThanOrEqualTo(new Decimal(leg.amountDueBefore))).toBe(true);
    }
  });

  it('payment methods are the same set the invoice payment route accepts', () => {
    expect(PAYMENT_METHODS).toEqual(['cash', 'bank_transfer', 'check', 'card', 'upi', 'other']);
  });
});
