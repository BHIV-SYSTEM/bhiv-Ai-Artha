import caWorkflow from '../src/services/caWorkflow.service.js';

/**
 * Day 5 regression guards — caWorkflow period date helpers.
 *
 * FY starts in April (Indian financial year):
 *  - month periodNumbers run Apr=1 .. Mar=12
 *  - FY2026 = 1 Apr 2026 .. 31 Mar 2027
 * Day 5 fixed an off-by-one in getQuarterMonths and a Jan–Mar year bug in
 * calculatePeriodDates; these tests pin both.
 */

const d = (y, m, day) => new Date(y, m, day); // local-date constructor, TZ-safe

describe('calculatePeriodDates — month', () => {
  it('maps periodNumber 1 to April of the FY start year', () => {
    const { startDate, endDate, periodName } = caWorkflow.calculatePeriodDates('FY2026', 'month', 1);
    expect(startDate).toEqual(d(2026, 3, 1));
    expect(endDate).toEqual(d(2026, 3, 30));
    expect(periodName).toBe('April 2026');
  });

  it('maps December to the FY start year', () => {
    const { startDate, endDate, periodName } = caWorkflow.calculatePeriodDates('FY2026', 'month', 9);
    expect(startDate).toEqual(d(2026, 11, 1));
    expect(endDate).toEqual(d(2026, 11, 31));
    expect(periodName).toBe('December 2026');
  });

  it('maps January and March to the FOLLOWING calendar year (Jan–Mar year bug)', () => {
    const jan = caWorkflow.calculatePeriodDates('FY2026', 'month', 10);
    expect(jan.startDate).toEqual(d(2027, 0, 1));
    expect(jan.endDate).toEqual(d(2027, 0, 31));
    expect(jan.periodName).toBe('January 2027');

    const mar = caWorkflow.calculatePeriodDates('FY2026', 'month', 12);
    expect(mar.startDate).toEqual(d(2027, 2, 1));
    expect(mar.endDate).toEqual(d(2027, 2, 31));
    expect(mar.periodName).toBe('March 2027');
  });

  it('every month has a start <= end and a correct day count', () => {
    for (let n = 1; n <= 12; n++) {
      const { startDate, endDate } = caWorkflow.calculatePeriodDates('FY2026', 'month', n);
      expect(startDate.getTime()).toBeLessThanOrEqual(endDate.getTime());
      const days = Math.round((endDate - startDate) / 86400000) + 1;
      expect(days).toBeGreaterThanOrEqual(28);
      expect(days).toBeLessThanOrEqual(31);
    }
  });
});

describe('calculatePeriodDates — quarter', () => {
  it('Q1 spans Apr–Jun of the FY start year', () => {
    const { startDate, endDate, periodName } = caWorkflow.calculatePeriodDates('FY2026', 'quarter', 1);
    expect(startDate).toEqual(d(2026, 3, 1));
    expect(endDate).toEqual(d(2026, 5, 30));
    expect(periodName).toBe('Q1 FY2026');
  });

  it('Q4 spans Jan–Mar of the following year', () => {
    const { startDate, endDate, periodName } = caWorkflow.calculatePeriodDates('FY2026', 'quarter', 4);
    expect(startDate).toEqual(d(2027, 0, 1));
    expect(endDate).toEqual(d(2027, 2, 31));
    expect(periodName).toBe('Q4 FY2026');
  });

  it('the four quarters tile the financial year without gaps or overlap', () => {
    let cursor = null;
    for (let q = 1; q <= 4; q++) {
      const { startDate, endDate } = caWorkflow.calculatePeriodDates('FY2026', 'quarter', q);
      if (cursor) expect(startDate.getTime()).toBe(cursor.getTime() + 86400000);
      cursor = endDate;
    }
    const { startDate } = caWorkflow.calculatePeriodDates('FY2026', 'quarter', 1);
    const { endDate } = caWorkflow.calculatePeriodDates('FY2026', 'quarter', 4);
    expect(Math.round((endDate - startDate) / 86400000) + 1).toBe(365);
  });
});

describe('calculatePeriodDates — year', () => {
  it('FY runs 1 April to 31 March', () => {
    const { startDate, endDate, periodName } = caWorkflow.calculatePeriodDates('FY2026', 'year', 1);
    expect(startDate).toEqual(d(2026, 3, 1));
    expect(endDate).toEqual(d(2027, 2, 31));
    expect(periodName).toBe('FY2026');
  });

  it('rejects an unknown period type', () => {
    expect(() => caWorkflow.calculatePeriodDates('FY2026', 'fortnight', 1)).toThrow('Invalid period type');
  });
});

describe('getQuarterMonths (Day-5 off-by-one fix)', () => {
  it('maps quarters to Apr=1 style month periodNumbers', () => {
    expect(caWorkflow.getQuarterMonths(1)).toEqual([1, 2, 3]);
    expect(caWorkflow.getQuarterMonths(2)).toEqual([4, 5, 6]);
    expect(caWorkflow.getQuarterMonths(3)).toEqual([7, 8, 9]);
    expect(caWorkflow.getQuarterMonths(4)).toEqual([10, 11, 12]);
  });

  it('returns an empty list for anything out of range', () => {
    expect(caWorkflow.getQuarterMonths(0)).toEqual([]);
    expect(caWorkflow.getQuarterMonths(5)).toEqual([]);
    expect(caWorkflow.getQuarterMonths(undefined)).toEqual([]);
  });

  it('every quarter month number resolves to a month inside that quarter', () => {
    for (let q = 1; q <= 4; q++) {
      const months = caWorkflow.getQuarterMonths(q);
      expect(months).toHaveLength(3);
      // month periodNumber n -> calculatePeriodDates month must be in quarter q
      for (const n of months) {
        const { startDate } = caWorkflow.calculatePeriodDates('FY2026', 'month', n);
        const quarter = caWorkflow.calculatePeriodDates('FY2026', 'quarter', q);
        expect(startDate.getTime()).toBeGreaterThanOrEqual(quarter.startDate.getTime());
        expect(startDate.getTime()).toBeLessThanOrEqual(quarter.endDate.getTime());
      }
    }
  });
});
