/**
 * tallySyncScheduler.test.js
 *
 * Tests the automatic Tally → ARTHA sync scheduler logic that is DB-free:
 *  - incremental window computation (last successful run → today, or backfill)
 *  - enable/interval config from env
 *  - the run lock (no overlapping syncs)
 */
import scheduler, { computeWindow } from '../src/services/tallySyncScheduler.service.js';

describe('computeWindow (incremental sync window)', () => {
  test('1. no prior run → backfill window of defaultFromDays, non-incremental', () => {
    const w = computeWindow(null, 30);
    expect(w.incremental).toBe(false);
    const expectedFrom = new Date(Date.now() - 30 * 86400000).toISOString().slice(0, 10);
    expect(w.fromDate).toBe(expectedFrom);
    expect(w.toDate).toBe(new Date().toISOString().slice(0, 10));
  });

  test('2. prior run exists → incremental window from that date', () => {
    const lastRun = new Date('2026-08-10T13:00:00.000Z');
    const w = computeWindow(lastRun, 30);
    expect(w.incremental).toBe(true);
    expect(w.fromDate).toBe('2026-08-10');
    expect(w.toDate).toBe(new Date().toISOString().slice(0, 10));
  });

  test('3. defaultFromDays of 0 or missing falls back safely', () => {
    const w = computeWindow(null, 0);
    expect(w.incremental).toBe(false);
    expect(w.fromDate).toBe(new Date().toISOString().slice(0, 10));
  });
});

describe('scheduler config gating', () => {
  const saved = {
    tally: process.env.TALLY_ENABLED,
    sync: process.env.TALLY_SYNC_ENABLED,
    interval: process.env.TALLY_SYNC_INTERVAL_MINUTES,
  };

  afterAll(() => {
    if (saved.tally === undefined) delete process.env.TALLY_ENABLED;
    else process.env.TALLY_ENABLED = saved.tally;
    if (saved.sync === undefined) delete process.env.TALLY_SYNC_ENABLED;
    else process.env.TALLY_SYNC_ENABLED = saved.sync;
    if (saved.interval === undefined) delete process.env.TALLY_SYNC_INTERVAL_MINUTES;
    else process.env.TALLY_SYNC_INTERVAL_MINUTES = saved.interval;
    scheduler.stop();
  });

  test('4. disabled when TALLY_ENABLED !== true', () => {
    process.env.TALLY_ENABLED = 'false';
    process.env.TALLY_SYNC_ENABLED = 'true';
    expect(scheduler.isEnabled()).toBe(false);
    expect(scheduler.start()).toBeNull();
  });

  test('5. disabled when TALLY_SYNC_ENABLED === false', () => {
    process.env.TALLY_ENABLED = 'true';
    process.env.TALLY_SYNC_ENABLED = 'false';
    expect(scheduler.isEnabled()).toBe(false);
  });

  test('6. enabled + interval parsing', () => {
    process.env.TALLY_ENABLED = 'true';
    process.env.TALLY_SYNC_ENABLED = 'true';
    process.env.TALLY_SYNC_INTERVAL_MINUTES = '5';
    expect(scheduler.isEnabled()).toBe(true);
    expect(scheduler.intervalMs()).toBe(300000);
  });

  test('7. interval falls back to 15 min when env missing/invalid', () => {
    process.env.TALLY_ENABLED = 'true';
    delete process.env.TALLY_SYNC_INTERVAL_MINUTES;
    expect(scheduler.intervalMs()).toBe(900000);
  });
});

describe('run lock', () => {
  test('8. runOnce refuses a second concurrent run', async () => {
    // Force the lock on, then a call must be skipped.
    scheduler.running = true;
    const result = await scheduler.runOnce();
    scheduler.running = false;
    expect(result.skipped).toBe(true);
    expect(result.reason).toBe('sync already running');
  });
});