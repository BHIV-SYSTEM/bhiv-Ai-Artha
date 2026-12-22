import {
  RULES,
  RULE_TYPES,
  findUnbalancedPostedJes,
  findDuplicateReferences,
  findStaleDraftJes,
  findOverduePayables,
  findNegativeCash,
} from '../src/services/financeException.service.js';
import {
  VALID_SIGNAL_TYPES,
  VALID_MODULES,
  VALID_ENTITY_TYPES,
} from '../src/services/setu.pipeline.js';

/**
 * Day 6 — finance-specific exception rules (pure, no DB).
 *
 * Each rule must be silent on healthy data and loud (with actionable
 * numbers) on broken data, because these rules both raise signals and
 * auto-resolve them: a false positive that never clears would leave a
 * permanent HIGH signal in the tenant's list.
 */

const NOW = new Date('2026-12-22T09:00:00.000Z');
const daysAgo = (n) => new Date(NOW.getTime() - n * 86400000);

describe('rule registry', () => {
  it('has unique codes and signal ids', () => {
    const codes = RULES.map((r) => r.code);
    const ids = RULES.map((r) => r.signalId);
    expect(new Set(codes).size).toBe(codes.length);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('exposes every rule type for the list endpoint filter', () => {
    expect(RULE_TYPES).toEqual(RULES.map((r) => r.signalId));
    expect(RULE_TYPES.length).toBeGreaterThanOrEqual(5);
  });

  it('registers every rule signal in the SETU dispatch pipeline', () => {
    // Unregistered types are skipped at VALIDATE with a warning and can
    // never reach the dispatch sink — the registry must cover every rule.
    for (const t of RULE_TYPES) expect(VALID_SIGNAL_TYPES).toContain(t);
    expect(VALID_MODULES).toContain('FINANCE_EXCEPTION');
    expect(VALID_ENTITY_TYPES).toContain('FINANCE_RULE');
  });
});

describe('findUnbalancedPostedJes', () => {
  it('stays silent when debits equal credits', () => {
    const findings = findUnbalancedPostedJes([
      { entryNumber: 'JE-1', lines: [{ debit: '100', credit: '0' }, { debit: '0', credit: '100' }] },
      { entryNumber: 'JE-2', lines: [{ debit: '0.05', credit: '0.05' }] },
    ]);
    expect(findings).toHaveLength(0);
  });

  it('flags an unbalanced entry with the exact delta', () => {
    const findings = findUnbalancedPostedJes([
      { entryNumber: 'JE-3', date: NOW, lines: [{ debit: '1000', credit: '0' }, { debit: '0', credit: '990' }] },
    ]);
    expect(findings).toHaveLength(1);
    expect(findings[0].entryNumber).toBe('JE-3');
    expect(findings[0].delta).toBe('10.00');
    expect(findings[0].debits).toBe('1000.00');
    expect(findings[0].credits).toBe('990.00');
  });

  it('tolerates empty input', () => {
    expect(findUnbalancedPostedJes([])).toHaveLength(0);
    expect(findUnbalancedPostedJes(undefined)).toHaveLength(0);
  });
});

describe('findDuplicateReferences', () => {
  const je = (entryNumber, reference) => ({ entryNumber, reference, date: NOW });

  it('stays silent when references are unique or absent', () => {
    expect(findDuplicateReferences([je('JE-1', 'R1'), je('JE-2', 'R2')], NOW)).toHaveLength(0);
    expect(findDuplicateReferences([je('JE-1', undefined), je('JE-2', '')], NOW)).toHaveLength(0);
  });

  it('groups entries that share one reference', () => {
    const findings = findDuplicateReferences(
      [je('JE-1', 'INV-9'), je('JE-2', 'INV-9'), je('JE-3', 'INV-9'), je('JE-4', 'OTHER')],
      NOW
    );
    expect(findings).toHaveLength(1);
    expect(findings[0].reference).toBe('INV-9');
    expect(findings[0].count).toBe(3);
    expect(findings[0].entryNumbers).toEqual(['JE-1', 'JE-2', 'JE-3']);
  });
});

describe('findStaleDraftJes', () => {
  it('stays silent for drafts inside the 7-day window', () => {
    expect(findStaleDraftJes([{ entryNumber: 'JE-1', date: daysAgo(6) }], NOW)).toHaveLength(0);
    expect(findStaleDraftJes([{ entryNumber: 'JE-1', date: daysAgo(7) }], NOW)).toHaveLength(0);
  });

  it('flags drafts older than the window with an age in days', () => {
    const findings = findStaleDraftJes([{ entryNumber: 'JE-9', date: daysAgo(10), description: 'stuck' }], NOW);
    expect(findings).toHaveLength(1);
    expect(findings[0].ageDays).toBe(10);
    expect(findings[0].description).toBe('stuck');
  });

  it('honours a custom window and ignores invalid dates', () => {
    expect(findStaleDraftJes([{ entryNumber: 'A', date: daysAgo(3) }], NOW, 2)).toHaveLength(1);
    expect(findStaleDraftJes([{ entryNumber: 'B', date: 'not-a-date' }], NOW)).toHaveLength(0);
  });
});

describe('findOverduePayables', () => {
  it('stays silent for bills not yet due', () => {
    expect(findOverduePayables([{ invoiceNumber: 'B-1', dueDate: NOW, totalAmount: '100', amountPaid: '0' }], NOW))
      .toHaveLength(0);
    expect(findOverduePayables([{ invoiceNumber: 'B-2', dueDate: daysAgo(-5), totalAmount: '100', amountPaid: '0' }], NOW))
      .toHaveLength(0);
  });

  it('stays silent for fully paid bills even when past due', () => {
    expect(findOverduePayables(
      [{ invoiceNumber: 'B-3', dueDate: daysAgo(10), totalAmount: '100', amountPaid: '100' }],
      NOW
    )).toHaveLength(0);
  });

  it('flags a past-due bill with days overdue and outstanding amount', () => {
    const findings = findOverduePayables(
      [{ invoiceNumber: 'B-4', vendorName: 'Vendor X', dueDate: daysAgo(12), totalAmount: '5000', amountPaid: '2000' }],
      NOW
    );
    expect(findings).toHaveLength(1);
    expect(findings[0]).toMatchObject({
      invoiceNumber: 'B-4',
      vendor: 'Vendor X',
      daysOverdue: 12,
      amountDue: '3000.00',
    });
  });
});

describe('findNegativeCash', () => {
  const row = (acct, balance) => ({ account: acct, balance });

  it('stays silent when cash and bank balances are healthy', () => {
    const findings = findNegativeCash([
      row({ type: 'Asset', name: 'Cash', subtype: 'Cash' }, '5000'),
      row({ type: 'Asset', name: 'HDFC Bank', subtype: 'Bank' }, '0.00'),
      row({ type: 'Asset', name: 'Accounts Receivable', subtype: 'Current Asset' }, '-999'),
    ]);
    expect(findings).toHaveLength(0); // negative AR is not a cash problem
  });

  it('flags a negative cash account with its code and balance', () => {
    const findings = findNegativeCash([
      row({ code: '1010', type: 'Asset', name: 'Petty Cash', subtype: 'Cash' }, '-250.5'),
    ]);
    expect(findings).toHaveLength(1);
    expect(findings[0]).toMatchObject({ code: '1010', name: 'Petty Cash', balance: '-250.50' });
  });

  it('flags a negative bank account and skips malformed rows', () => {
    const findings = findNegativeCash([
      row({ code: '1020', type: 'asset', name: 'ICICI Bank', subtype: 'Bank' }, '-1'),
      row(null, '-100'),
      row({ code: '1030', type: 'Asset', name: 'Cash', subtype: 'Cash' }, 'not-a-number'),
    ]);
    expect(findings).toHaveLength(1);
    expect(findings[0].code).toBe('1020');
  });
});
