import Decimal from 'decimal.js';
import { buildStatementRows } from '../src/services/accountStatement.service.js';

/**
 * Day 6 — account statement row builder (pure, no DB).
 *
 * Invariants under test:
 *  - running balance chains across rows and ends at closingBalance
 *  - only lines belonging to the requested account are counted
 *  - balance is signed by normalBalance (debit-nature vs credit-nature)
 *  - totals equal the sum of the statement's own rows
 */

const ACCT = '6b1cd596b791d1d33fc685a1';

const entry = (over = {}) => ({
  _id: 'je1',
  entryNumber: 'JE-0001',
  date: new Date('2026-11-01T00:00:00.000Z'),
  description: 'Cash sale',
  reference: 'INV-1',
  lines: [
    { account: ACCT, debit: '1000', credit: '0' },
    { account: 'other-acct', debit: '0', credit: '1000' },
  ],
  ...over,
});

describe('buildStatementRows', () => {
  it('builds rows for the requested account only, with a chained running balance', () => {
    const built = buildStatementRows({
      entries: [
        entry(),
        entry({
          _id: 'je2',
          entryNumber: 'JE-0002',
          description: 'Expense paid',
          lines: [
            { account: ACCT, debit: '0', credit: '400' },
            { account: 'other-acct', debit: '400', credit: '0' },
          ],
        }),
      ],
      accountId: ACCT,
    });

    expect(built.rows).toHaveLength(2); // the 'other-acct' lines are excluded
    expect(built.rows[0].balance).toBe('1000.00');
    expect(built.rows[1].balance).toBe('600.00');
    expect(built.closingBalance).toBe('600.00');
    expect(built.totals).toEqual({ debits: '1000.00', credits: '400.00' });
  });

  it('signs the balance by credit-normal accounts (Σcredit − Σdebit)', () => {
    const built = buildStatementRows({
      entries: [
        entry({
          lines: [
            { account: ACCT, debit: '0', credit: '2500' },
            { account: 'ar', debit: '2500', credit: '0' },
          ],
        }),
        entry({
          _id: 'je2',
          entryNumber: 'JE-0002',
          lines: [
            { account: ACCT, debit: '600', credit: '0' },
            { account: 'ar', debit: '0', credit: '600' },
          ],
        }),
      ],
      accountId: ACCT,
      normalBalance: 'credit',
    });

    expect(built.rows[0].balance).toBe('2500.00');
    expect(built.rows[1].balance).toBe('1900.00');
    expect(built.closingBalance).toBe('1900.00');
  });

  it('carries the opening balance through every row', () => {
    const built = buildStatementRows({
      entries: [entry()],
      accountId: ACCT,
      openingBalance: '5000.00',
    });

    expect(built.rows[0].balance).toBe('6000.00');
    expect(built.closingBalance).toBe('6000.00');
  });

  it('returns an empty statement that equals the opening balance when there are no entries', () => {
    const built = buildStatementRows({ entries: [], accountId: ACCT, openingBalance: '42.00' });

    expect(built.rows).toHaveLength(0);
    expect(built.closingBalance).toBe('42.00');
    expect(built.totals).toEqual({ debits: '0.00', credits: '0.00' });
  });

  it('tolerates entries without lines and lines without amounts', () => {
    const built = buildStatementRows({
      entries: [
        { _id: 'je1', entryNumber: 'JE-0001', date: new Date(), lines: [] },
        { _id: 'je2', entryNumber: 'JE-0002', date: new Date(), lines: [{ account: ACCT }] },
      ],
      accountId: ACCT,
    });

    expect(built.rows).toHaveLength(1);
    expect(built.closingBalance).toBe('0.00');
    expect(built.rows[0].debit).toBe('0.00');
    expect(built.rows[0].credit).toBe('0.00');
  });

  it('carries statement context (entryNumber, description, reference) onto each row', () => {
    const built = buildStatementRows({ entries: [entry()], accountId: ACCT });

    expect(built.rows[0]).toMatchObject({
      entryNumber: 'JE-0001',
      description: 'Cash sale',
      reference: 'INV-1',
    });
    expect(built.rows[0].jeId).toBe('je1');
    expect(built.rows[0].date).toBeInstanceOf(Date);
  });

  it('closing balance always equals opening + Σ(debit) − Σ(credit) for debit-nature accounts', () => {
    const entries = [
      entry({ lines: [{ account: ACCT, debit: '123.45', credit: '0' }] }),
      entry({ _id: 'je2', entryNumber: 'JE-0002', lines: [{ account: ACCT, debit: '0', credit: '70.10' }] }),
      entry({ _id: 'je3', entryNumber: 'JE-0003', lines: [{ account: ACCT, debit: '0.05', credit: '0' }] }),
    ];
    const built = buildStatementRows({ entries, accountId: ACCT, openingBalance: '10.00' });

    const expected = new Decimal('10.00')
      .plus('123.45').minus('70.10').plus('0.05');
    expect(built.closingBalance).toBe(expected.toFixed(2));
  });
});
