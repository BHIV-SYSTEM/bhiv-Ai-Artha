import {
  computeSignature,
  verifySignature,
  validateEnvelope,
  parseTenantMap,
  buildOrderConfirmedData,
  buildPurchaseApprovedData,
  normalizePayment,
  invoiceNumberForOrder,
  money,
  BizError,
} from '../src/services/setuEventContract.service.js';

describe('SETU event contract - signatures', () => {
  const secret = 'test-secret';
  const body = { event_id: 'EVT-1', event_type: 'order.confirmed' };

  it('computes a hex HMAC-SHA256 over the JSON body', () => {
    const sig = computeSignature(body, secret);
    expect(sig).toMatch(/^[0-9a-f]{64}$/);
    expect(computeSignature(body, secret)).toBe(sig);
  });

  it('verifies a valid signature and rejects tampering', () => {
    const sig = computeSignature(body, secret);
    expect(verifySignature(body, sig, secret)).toBe(true);
    expect(verifySignature({ ...body, event_type: 'evil' }, sig, secret)).toBe(false);
    expect(verifySignature(body, sig, 'other-secret')).toBe(false);
    expect(verifySignature(body, '', secret)).toBe(false);
    expect(verifySignature(body, 'zz', secret)).toBe(false);
  });
});

describe('SETU event contract - envelope validation', () => {
  const valid = {
    event_id: 'EVT-1',
    event_type: 'order.confirmed',
    tenant_id: 'tenant_sampada_001',
    idempotency_key: 'ORD-1',
    payload: { orderNumber: 'ORD-1' },
  };

  it('accepts a well-formed envelope', () => {
    expect(validateEnvelope(valid)).toEqual({ valid: true });
  });

  it('accepts all four supported event types', () => {
    for (const event_type of [
      'order.confirmed',
      'order.cancelled',
      'payment.received',
      'supplier.purchase-approved',
    ]) {
      expect(validateEnvelope({ ...valid, event_type }).valid).toBe(true);
    }
  });

  it('rejects missing fields and unknown event types', () => {
    expect(validateEnvelope(null).valid).toBe(false);
    expect(validateEnvelope({ ...valid, event_id: '' }).valid).toBe(false);
    expect(validateEnvelope({ ...valid, tenant_id: 123 }).valid).toBe(false);
    expect(validateEnvelope({ ...valid, event_type: 'order.paid' }).valid).toBe(false);
    expect(validateEnvelope({ ...valid, payload: null }).valid).toBe(false);
    expect(validateEnvelope({ ...valid, idempotency_key: 5 }).valid).toBe(false);
  });

  it('parses a tenant map defensively', () => {
    process.env.SETU_TENANT_MAP = '{"t1":{"user_id":"u1"}}';
    expect(parseTenantMap()).toEqual({ t1: { user_id: 'u1' } });
    expect(parseTenantMap('not-json')).toEqual({});
    expect(parseTenantMap('[1,2]')).toEqual({});
    delete process.env.SETU_TENANT_MAP;
    expect(parseTenantMap(undefined)).toEqual({});
    expect(parseTenantMap('')).toEqual({});
  });
});

describe('SETU event contract - order.confirmed', () => {
  it('builds an invoice with derived invoice number and item math', () => {
    const data = buildOrderConfirmedData({
      orderNumber: 'ORD-100-ABC',
      customerName: 'Sharma Traders',
      customerEmail: 'sharma@example.com',
      items: [
        { description: 'Widget', quantity: 2, unitPrice: 50 },
        { description: 'Gadget', quantity: 1, unitPrice: 100, amount: 100 },
      ],
      totalAmount: 999,
      orderDate: '2026-10-01T10:00:00.000Z',
    });

    expect(data.invoiceNumber).toBe('SETU-ORD-100-ABC');
    expect(data.customerName).toBe('Sharma Traders');
    expect(data.customerEmail).toBe('sharma@example.com');
    expect(data.items).toHaveLength(2);
    expect(data.items[0].amount).toBe('100.00');
    expect(data.items[1].amount).toBe('100.00');
    expect(data.subtotal).toBe('200.00');
    expect(data.totalAmount).toBe('200.00');
    expect(data.status).toBe('draft');
    expect(data.source).toBe('api');
    expect(data.invoiceDate.toISOString()).toBe('2026-10-01T10:00:00.000Z');
    expect(data.dueDate.getTime()).toBeGreaterThan(data.invoiceDate.getTime());
  });

  it('drops invalid email and GSTIN instead of failing the invoice', () => {
    const data = buildOrderConfirmedData({
      orderNumber: 'ORD-2',
      customerName: 'X',
      customerEmail: 'not-an-email',
      customerGSTIN: 'BOGUS',
      items: [{ description: 'a', quantity: 1, unitPrice: 10 }],
    });
    expect(data.customerEmail).toBeUndefined();
    expect(data.customerGSTIN).toBeUndefined();

    const ok = buildOrderConfirmedData({
      orderNumber: 'ORD-3',
      customerName: 'X',
      customerEmail: 'a@b.co',
      customerGSTIN: '27AABCU9603R1ZX',
      items: [{ description: 'a', quantity: 1, unitPrice: 10 }],
    });
    expect(ok.customerEmail).toBe('a@b.co');
    expect(ok.customerGSTIN).toBe('27AABCU9603R1ZX');
  });

  it('throws a 400 BizError for missing order number or items', () => {
    expect(() => buildOrderConfirmedData({ items: [{ quantity: 1 }] })).toThrow(BizError);
    expect(() => buildOrderConfirmedData({ orderNumber: 'ORD-1', items: [] })).toThrow(
      /at least one item/
    );
    try {
      buildOrderConfirmedData({});
    } catch (err) {
      expect(err.status).toBe(400);
      expect(err.code).toBe('missing_field');
    }
  });

  it('derives invoice numbers deterministically', () => {
    expect(invoiceNumberForOrder(' ORD-9 ')).toBe('SETU-ORD-9');
  });
});

describe('SETU event contract - supplier.purchase-approved', () => {
  it('builds an expense with a deterministic dedupe description', () => {
    const data = buildPurchaseApprovedData({
      restockId: '652fabc12345678901234567',
      supplierName: 'Acme Supplies',
      totalAmount: 1500,
      category: 'not-a-category',
      date: '2026-10-02',
    });
    expect(data.description).toBe('SETU restock 652fabc12345678901234567');
    expect(data.vendor).toBe('Acme Supplies');
    expect(data.amount).toBe('1500.00');
    expect(data.totalAmount).toBe('1500.00');
    expect(data.category).toBe('supplies');
    expect(data.paymentMethod).toBe('other');
  });

  it('rejects missing restock id and non-positive amounts', () => {
    expect(() => buildPurchaseApprovedData({ totalAmount: 10 })).toThrow(/restockId/);
    expect(() => buildPurchaseApprovedData({ restockId: 'r1', totalAmount: 0 })).toThrow(
      /greater than 0/
    );
  });
});

describe('SETU event contract - payment.received', () => {
  it('normalizes payment against the SETU invoice number', () => {
    const { invoiceNumber, payment } = normalizePayment(
      { orderNumber: 'ORD-77', amount: '250.5', paymentMethod: 'upi' },
      'EVT-9'
    );
    expect(invoiceNumber).toBe('SETU-ORD-77');
    expect(payment.amount).toBe(250.5);
    expect(payment.paymentMethod).toBe('upi');
    expect(payment.reference).toBe('EVT-9');
  });

  it('keeps a caller-supplied reference for idempotent replay', () => {
    const { payment } = normalizePayment(
      { invoiceNumber: 'SETU-ORD-1', amount: 10, reference: 'PAY-1' },
      'EVT-10'
    );
    expect(payment.reference).toBe('PAY-1');
  });

  it('rejects missing invoice reference or non-positive amount', () => {
    expect(() => normalizePayment({ amount: 10 }, 'E')).toThrow(/invoiceNumber or/);
    expect(() => normalizePayment({ invoiceNumber: 'X', amount: 0 }, 'E')).toThrow(/greater than 0/);
  });
});

describe('SETU event contract - helpers', () => {
  it('formats money to two decimals', () => {
    expect(money(10)).toBe('10.00');
    expect(money('3.456')).toBe('3.46');
    expect(money('bad')).toBe('0.00');
  });
});
