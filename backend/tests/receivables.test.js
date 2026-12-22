import {
  parseReceivables,
  parseAmount,
  parseReportDate,
  bucketOf,
  detectHeader,
  looksLikeReceivablesReport,
} from '../src/services/receivablesParser.js';

/**
 * Layout-row fixtures mirroring how pdfjs text items cluster: each row is
 * an array of {x, s} cells. Positions intentionally vary between "customers"
 * to prove the parser discovers columns from header labels, not from
 * hard-coded offsets.
 */
const rowsFor = (shift = 0) => [
  [{ x: 36 + shift, s: 'List of outstanding due.' }],
  [{ x: 36 + shift, s: 'Total Customers: 2' }],
  [{ x: 36 + shift, s: 'Total Amount: 1,500' }],
  [{ x: 36 + shift, s: 'Group: TEST GROUP' }],
  [{ x: 229 + shift, s: 'SHOP ONE' }],
  [
    { x: 66 + shift, s: 'Date' },
    { x: 150 + shift, s: 'Ref. No.' },
    { x: 294 + shift, s: 'Pending' },
    { x: 427 + shift, s: 'Due on' },
    { x: 503 + shift, s: 'Overdue' },
  ],
  [{ x: 295 + shift, s: 'Amount' }, { x: 504 + shift, s: 'by days' }],
  [
    { x: 55 + shift, s: '23 Mar 26' },
    { x: 129 + shift, s: 'INV/1' },
    { x: 299 + shift, s: '590' },
    { x: 422 + shift, s: '22 Apr 26' },
    { x: 512 + shift, s: '155' },
  ],
  [
    { x: 55 + shift, s: '22 Sept 26' },
    { x: 140 + shift, s: 'INV/2' },
    { x: 300 + shift, s: '910' },
    { x: 425 + shift, s: '22 Oct 26' },
  ],
  [{ x: 153 + shift, s: 'Total' }, { x: 292 + shift, s: '1,500' }],
  [{ x: 229 + shift, s: 'Created by https://bizanalyst.in' }],
];

describe('receivables.service — primitives', () => {
  test('parseAmount handles Indian grouping, negatives and decimals', () => {
    expect(parseAmount('11,49,012')).toBe(1149012);
    expect(parseAmount('5,290.01')).toBe(5290.01);
    expect(parseAmount('-1')).toBe(-1);
    expect(parseAmount('abc')).toBeNull();
  });

  test('parseReportDate handles "23 Mar 26" and 4-digit years', () => {
    expect(parseReportDate('23 Mar 26').toISOString()).toBe('2026-03-23T00:00:00.000Z');
    expect(parseReportDate('22 Sept 26').toISOString()).toBe('2026-09-22T00:00:00.000Z');
    expect(parseReportDate('01 Jan 2025').toISOString()).toBe('2025-01-01T00:00:00.000Z');
    expect(parseReportDate('not a date')).toBeNull();
  });

  test('bucketOf maps day counts to aging buckets', () => {
    expect(bucketOf(null)).toBe('current');
    expect(bucketOf(0)).toBe('current');
    expect(bucketOf(15)).toBe('1-30');
    expect(bucketOf(45)).toBe('31-60');
    expect(bucketOf(75)).toBe('61-90');
    expect(bucketOf(309)).toBe('90+');
  });

  test('detectHeader finds role columns regardless of x positions', () => {
    const header = rowsFor(0)[5];
    const found = detectHeader(header);
    expect(found).toBeTruthy();
    expect(found.date.x).toBe(66);
    expect(found.amount.x).toBe(294);

    const shifted = detectHeader(rowsFor(500)[5]);
    expect(shifted).toBeTruthy();
    expect(shifted.date.x).toBe(566);

    expect(detectHeader([{ x: 10, s: 'random text' }])).toBeNull();
  });

  test('looksLikeReceivablesReport sniffs content, not filenames', () => {
    expect(
      looksLikeReceivablesReport(
        'List of outstanding due. Total Customers: 5 Pending Due on Overdue by days'
      )
    ).toBe(true);
    expect(looksLikeReceivablesReport('GST Tax Invoice HSN code amount')).toBe(false);
    expect(looksLikeReceivablesReport('')).toBe(false);
  });
});

describe('receivables.service — parseReceivables', () => {
  test('parses customers, bills, totals and aging from layout rows', () => {
    const parsed = parseReceivables(rowsFor(0));
    expect(parsed).toBeTruthy();
    expect(parsed.title).toBe('List of outstanding due.');
    expect(parsed.group).toBe('TEST GROUP');
    expect(parsed.customers).toHaveLength(1);

    const [customer] = parsed.customers;
    expect(customer.name).toBe('SHOP ONE');
    expect(customer.statedTotal).toBe(1500);
    expect(customer.bills).toHaveLength(2);

    // Bill with printed overdue days keeps them; future-due bill is derived.
    const [withDays, withoutDays] = customer.bills;
    expect(withDays.amount).toBe(590);
    expect(withDays.daysOverdue).toBe(155);
    expect(withDays.bucket).toBe('90+');
    expect(withDays.date.toISOString()).toBe('2026-03-23T00:00:00.000Z');
    expect(withoutDays.amount).toBe(910);
    expect(withoutDays.daysOverdue).toBe(0);
    expect(withoutDays.bucket).toBe('current');

    // Aging roll-up: 590 in 90+, 910 current.
    expect(parsed.aging['90+']).toBe(590);
    expect(parsed.aging.current).toBe(910);

    // Integrity: parsed total matches both stated total and grand total.
    expect(parsed.integrity.computedTotal).toBe(1500);
    expect(parsed.integrity.totalMatches).toBe(true);
    expect(parsed.integrity.customersMatch).toBe(false); // declared 2 vs parsed 1
    expect(parsed.integrity.customerTotalMismatches).toBe(0);
  });

  test('column discovery is position-independent (shifted layout parses identically)', () => {
    const a = parseReceivables(rowsFor(0));
    const b = parseReceivables(rowsFor(500));
    expect(b.customers[0].name).toBe('SHOP ONE');
    expect(b.customers[0].bills[0].amount).toBe(590);
    expect(b.integrity.computedTotal).toBe(a.integrity.computedTotal);
  });

  test('returns null for non-receivables documents', () => {
    const invoiceLike = [
      [{ x: 50, s: 'TAX INVOICE' }],
      [{ x: 50, s: 'HSN 9983  Amount 18000  GST 3240' }],
    ];
    expect(parseReceivables(invoiceLike)).toBeNull();
  });

  test('as-of date is derived from dueDate + daysOverdue agreement', () => {
    const parsed = parseReceivables(rowsFor(0));
    // 22 Apr 26 + 155 days = 24 Sept 2026
    expect(parsed.asOfDate.toISOString()).toBe('2026-09-24T00:00:00.000Z');
  });
});
