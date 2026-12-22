/**
 * setuDispatchBoundary.test.js
 *
 * Proves the additive SetuDispatch field-mapping fix: signalEngine writes its
 * internal snake_case payload (signal_id, trace_id) but the SetuDispatch schema
 * requires camelCase (signalId, traceId, dispatchType). Without the mapping the
 * model's strict mode throws a ValidationError and the Tally → ARTHA → SETU
 * pipeline dies before dispatch. Here the DB models + axios are mocked so the
 * test needs no Mongo/SETU connection.
 */
jest.mock('../src/models/SetuDispatch.js', () => ({
  __esModule: true,
  default: {
    create: jest.fn().mockResolvedValue({ _id: 'mock-dispatch-id' }),
    findByIdAndUpdate: jest.fn().mockResolvedValue({}),
    findOne: jest.fn().mockResolvedValue(null),
  },
}));

jest.mock('../src/models/ComplianceSignal.js', () => ({
  __esModule: true,
  default: {
    findOne: jest.fn().mockReturnValue({ select: jest.fn().mockResolvedValue(null) }),
    create: jest.fn().mockResolvedValue({ _id: 'mock-signal-id' }),
    updateOne: jest.fn().mockResolvedValue({}),
  },
}));

jest.mock('../src/models/RuntimeProof.js', () => ({
  __esModule: true,
  default: {
    create: jest.fn().mockResolvedValue({ _id: 'mock-proof-id' }),
  },
}));

const mockAxiosPost = jest.fn();

jest.mock('axios', () => {
  const instance = { post: mockAxiosPost };
  instance.default = instance;
  return instance;
});

import SetuDispatch from '../src/models/SetuDispatch.js';
import { emitSignal } from '../src/services/signalEngine.service.js';

beforeAll(() => {
  process.env.SETU_ENABLED = 'true';
  process.env.SETU_BASE_URL = 'http://localhost:9876';
  process.env.SETU_API_KEY = 'boundary-test-key';
  process.env.SAMPADA_SETU_CORRELATION_ID = 'boundary-test-correlation';
});

afterAll(() => {
  delete process.env.SETU_ENABLED;
  delete process.env.SETU_BASE_URL;
  delete process.env.SETU_API_KEY;
  delete process.env.SAMPADA_SETU_CORRELATION_ID;
});

beforeEach(() => {
  jest.clearAllMocks();
  mockAxiosPost.mockResolvedValue({
    status: 200,
    headers: {},
    data: {
      signal_id: 'dealer:Sunrise Distributors',
      status: 'ACCEPTED',
      setu_reference: 'SETU-BOUNDARY-TEST-1',
      filing_type: 'DEALER_SUMMARY',
      gateway: 'MOCK_SETU_TALLY_v1.0',
      timestamp: new Date().toISOString(),
    },
  });
});

describe('SetuDispatch boundary (snake_case → camelCase mapping)', () => {
  test('1. SetuDispatch.create receives camelCase fields (no ValidationError)', async () => {
    const result = await emitSignal({
      signalId: 'SIG_TALLY_DEALER_OUTSTANDING',
      traceId: 'boundary-trace-001',
      module: 'TALLY_CONNECT',
      entityType: 'DEALER_SUMMARY',
      entityId: 'dealer:Sunrise Distributors',
      severity: 'LOW',
      context: {
        tenant_id: 'tenant_bright_connection_001',
        company: 'Bright Connection',
        read_only: true,
      },
    });

    expect(SetuDispatch.create).toHaveBeenCalledTimes(1);
    const args = SetuDispatch.create.mock.calls[0][0];

    expect(args.signalId).toBe('SIG_TALLY_DEALER_OUTSTANDING');
    expect(args.traceId).toBe('boundary-trace-001');
    expect(args.dispatchType).toBe('SIGNAL');
    expect(args.attemptNumber).toBe(1);
    expect(args.maxAttempts).toBe(3);
    expect(args.deliveryStatus).toBe('INITIATED');
    expect(args.request.endpoint).toContain('/v1/setu/signals/');
    expect(args.request.bodyHash).toBeTruthy();
    expect(args.request.idempotencyKey).toBeTruthy();
    expect(args.request.body).toBeTruthy();

    expect(args.signal_id).toBeUndefined();
    expect(args.trace_id).toBeUndefined();
    expect(args.dispatch_type).toBeUndefined();
    expect(args.attempt_number).toBeUndefined();
    expect(args.idempotency_key).toBeUndefined();
    expect(args.pipeline_version).toBeUndefined();

    expect(result.dispatch.dispatched).toBe(true);
    expect(mockAxiosPost).toHaveBeenCalledTimes(1);
  });

  test('2. old snake_case keys never reach the model boundary', async () => {
    await emitSignal({
      signalId: 'SIG_TALLY_DEALER_SYNCED',
      traceId: 'boundary-trace-002',
      module: 'TALLY_CONNECT',
      entityType: 'DEALER_SUMMARY',
      entityId: 'dealer:Mega Mart',
      severity: 'LOW',
      context: { tenant_id: 'tenant_bright_connection_001', company: 'Bright Connection' },
    });

    const args = SetuDispatch.create.mock.calls[0][0];
    const snakeKeys = Object.keys(args).filter((k) => k.includes('_'));
    expect(snakeKeys).toEqual([]);
  });

  test('3. SETU disabled short-circuits before any dispatch record is created', async () => {
    process.env.SETU_ENABLED = 'false';
    try {
      const result = await emitSignal({
        signalId: 'SIG_TALLY_DEALER_SYNCED',
        traceId: 'boundary-trace-003',
        module: 'TALLY_CONNECT',
        entityType: 'DEALER_SUMMARY',
        entityId: 'dealer:Dhanush Traders',
        severity: 'LOW',
        context: {},
      });
      expect(result.dispatch.dispatched).toBe(false);
      expect(SetuDispatch.create).not.toHaveBeenCalled();
    } finally {
      process.env.SETU_ENABLED = 'true';
    }
  });
});