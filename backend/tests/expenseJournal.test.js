import Decimal from 'decimal.js';
import { buildExpenseJournalLines, lineTotals } from '../src/services/expenseJournal.service.js';

/**
 * Regression guard for the EXP-000008 approval bug: the credit line carries
 * the invoice grand total while the expense line only carried the taxable
 * base, so the entry posted unbalanced by the tax amount.
 *
 * Invariant under test — for every input, debits === credits.
 */
const base = {
  expenseAccountId: 'acct-6900',
  cashAccountId: 'acct-1010',
  gstAccountIds: { cgst: 'acct-2301', sgst: 'acct-2302', igst: 'acct-2303' },
  category: 'other',
  paymentMethod: 'other',
};

const expectBalanced = (lines) => {
  const { debit, credit } = lineTotals(lines);
  expect(debit.toFixed(2)).toBe(credit.toFixed(2));
  return { debit, credit };
};

const gstLineCount = (lines) =>
  lines.filter((l) => /^Input (CGST|SGST|IGST)$/.test(l.description)).length;

describe('buildExpenseJournalLines', () => {
  it('EXP-000008: mixed-slab invoice posts the grand total with no GST lines', () => {
    // gstRate is null (5% + 18% on one bill), so no split may be posted.
    const lines = buildExpenseJournalLines({ ...base, totalAmount: '74760.00', tax: {} });

    expect(lines).toHaveLength(2);
    expect(lines[0].account).toBe('acct-6900');
    expect(lines[0].debit).toBe('74760.00');
    expect(lines[0].credit).toBe('0');
    expect(lines[1].account).toBe('acct-1010');
    expect(lines[1].credit).toBe('74760.00');
    // No Input CGST/SGST/IGST lines => the ledger will not demand gstDetails.
    expect(gstLineCount(lines)).toBe(0);
    expectBalanced(lines);
  });

  it('posts a single-rate intrastate invoice with ITC and absorbs the round-off', () => {
    const lines = buildExpenseJournalLines({
      ...base,
      totalAmount: '74760.00',
      tax: { cgst: '1802.98', sgst: '1802.98' },
    });

    expect(lines).toHaveLength(4);
    // 74760.00 - 3605.96 = 71154.04 — the invoice's +0.08 round-off lands here.
    expect(lines[0].debit).toBe('71154.04');
    expect(lines[1].description).toBe('Input CGST');
    expect(lines[1].debit).toBe('1802.98');
    expect(lines[2].description).toBe('Input SGST');
    expect(lines[2].debit).toBe('1802.98');
    expect(lines[3].credit).toBe('74760.00');
    expect(gstLineCount(lines)).toBe(2);
    expectBalanced(lines);
  });

  it('posts an interstate purchase to Input IGST only', () => {
    const lines = buildExpenseJournalLines({
      ...base,
      totalAmount: '6900.00',
      tax: { igst: '900.00' },
    });

    expect(lines).toHaveLength(3);
    expect(lines[1].account).toBe('acct-2303');
    expect(lines[0].debit).toBe('6000.00');
    expectBalanced(lines);
  });

  it('posts two lines when there is no tax at all', () => {
    const lines = buildExpenseJournalLines({ ...base, totalAmount: '1000' });

    expect(lines).toHaveLength(2);
    expect(lines[0].debit).toBe('1000.00');
    expect(lines[1].credit).toBe('1000.00');
    expectBalanced(lines);
  });

  it('still balances when a GST account id is missing for a non-zero tax', () => {
    const lines = buildExpenseJournalLines({
      ...base,
      gstAccountIds: {},
      totalAmount: '1180.00',
      tax: { cgst: '90.00', sgst: '90.00' },
    });

    expect(gstLineCount(lines)).toBe(0);
    expect(lines[0].debit).toBe('1180.00');
    expectBalanced(lines);
  });

  it('credits the bank for exactly the invoice grand total in every case', () => {
    const cases = [
      { totalAmount: '74760.00' },
      { totalAmount: '74760.00', tax: { cgst: '1802.98', sgst: '1802.98' } },
      { totalAmount: '46292.00', tax: { cgst: '410.73', sgst: '410.73' } },
      { totalAmount: '46292.00' },
      { totalAmount: '10.07', tax: { cgst: '0.04', sgst: '0.03' } },
      { totalAmount: '1', tax: { igst: '0.18' } },
      { totalAmount: '0' },
      { totalAmount: '1000', tax: { cgst: '-1' } },
    ];

    for (const input of cases) {
      const lines = buildExpenseJournalLines({ ...base, ...input });
      const { debit, credit } = expectBalanced(lines);
      expect(credit.toFixed(2)).toBe(new Decimal(input.totalAmount).toFixed(2));
      expect(debit.minus(credit).abs().isZero()).toBe(true);
      // Every line must be a plain debit or credit, never both.
      for (const line of lines) {
        const d = new Decimal(line.debit ?? 0);
        const c = new Decimal(line.credit ?? 0);
        expect(d.isZero() || c.isZero()).toBe(true);
        expect(d.isNegative() || c.isNegative()).toBe(false);
      }
    }
  });

  it('keeps the line descriptions the rest of the ledger expects', () => {
    const lines = buildExpenseJournalLines({
      ...base,
      category: 'supplies',
      paymentMethod: 'bank_transfer',
      totalAmount: '1180.00',
      tax: { cgst: '90.00', sgst: '90.00' },
    });

    expect(lines.map((l) => l.description)).toEqual([
      'supplies expense',
      'Input CGST',
      'Input SGST',
      'Payment via bank_transfer',
    ]);
  });
});
