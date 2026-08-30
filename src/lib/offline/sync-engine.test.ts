/* eslint-disable @typescript-eslint/require-await */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { SyncEngine, type SyncEngineCallbacks } from './sync-engine';

/**
 * SyncEngine tests.
 *
 * Tests the engine's state machine and callback behavior. The actual
 * IndexedDB and network calls are mocked — we verify the engine's logic,
 * not the infrastructure.
 */

// Mock the db module.
vi.mock('./db', () => {
  const mutations: Record<string, { status: string; attempts: number }> = {};
  let pendingCount = 0;

  return {
    getPendingMutations: vi.fn(async () => {
      return Object.entries(mutations)
        .filter(([_, m]) => m.status === 'pending')
        .map(([key]) => ({ idempotencyKey: key, entityType: 'job', entityId: 'job-1', operation: 'update', payload: '{}', baseVersion: 1, clientCreatedAt: new Date().toISOString(), status: 'pending', attempts: 0 }));
    }),
    markProcessing: vi.fn(async (key: string) => {
      if (mutations[key]) mutations[key].status = 'processing';
    }),
    markApplied: vi.fn(async (key: string) => {
      if (mutations[key]) mutations[key].status = 'applied';
    }),
    markFailed: vi.fn(async (key: string, _error: string) => {
      if (mutations[key]) { mutations[key].status = 'failed'; mutations[key].attempts++; }
    }),
    markConflict: vi.fn(async (key: string) => {
      if (mutations[key]) mutations[key].status = 'conflict';
    }),
    countPendingMutations: vi.fn(async () => pendingCount),
    countFailedMutations: vi.fn(async () => 0),
    enqueueMutation: vi.fn(async (_mutation: Record<string, unknown>) => {
      const key = crypto.randomUUID();
      mutations[key] = { status: 'pending', attempts: 0 };
      pendingCount++;
      return key;
    }),
    __setPendingCount: (count: number) => { pendingCount = count; },
    __getMutations: () => mutations,
  };
});

// Mock fetch globally.
const mockFetch = vi.fn();
vi.stubGlobal('fetch', mockFetch);

describe('SyncEngine', () => {
  let engine: SyncEngine;
  let callbacks: SyncEngineCallbacks;

  beforeEach(() => {
    vi.clearAllMocks();
    callbacks = {
      onSyncStart: vi.fn(),
      onSyncComplete: vi.fn(),
      onConflict: vi.fn(),
      onStatusChange: vi.fn(),
    };
    engine = new SyncEngine(callbacks);
    mockFetch.mockResolvedValue({
      ok: true,
      json: async () => ({
        results: [{ idempotencyKey: 'test-key', status: 'applied' }],
        pending: 0,
      }),
    });
  });

  afterEach(() => {
    engine.stopSync();
  });

  it('starts in idle status', () => {
    expect(engine.getStatus()).toBe('idle');
  });

  it('transitions to syncing when startSync is called', async () => {
    // Mock navigator.onLine
    vi.stubGlobal('navigator', { onLine: true });

    // Make fetch hang so we can check status during sync.
    // eslint-disable-next-line @typescript-eslint/no-non-null-assertion
    let resolveFetch!: (value: unknown) => void;
    mockFetch.mockReturnValue(new Promise((resolve) => { resolveFetch = resolve; }));

    const syncPromise = engine.startSync();
    expect(engine.getStatus()).toBe('syncing');

    // Complete the fetch.
    resolveFetch?.({
      ok: true,
      json: async () => ({ results: [], pending: 0 }),
    });

    await syncPromise;
    expect(engine.getStatus()).toBe('idle');
  });

  it('calls onSyncStart callback', async () => {
    vi.stubGlobal('navigator', { onLine: true });

    const syncPromise = engine.startSync();
    expect(callbacks.onSyncStart).toHaveBeenCalled();

    await syncPromise;
  });

  it('calls onSyncComplete callback with results', async () => {
    vi.stubGlobal('navigator', { onLine: true });

    await engine.startSync();
    expect(callbacks.onSyncComplete).toHaveBeenCalledWith(
      expect.objectContaining({
        applied: expect.any(Number),
        failed: expect.any(Number),
        conflicts: expect.any(Number),
      }),
    );
  });

  it('does not start syncing if already syncing', async () => {
    vi.stubGlobal('navigator', { onLine: true });

    // eslint-disable-next-line @typescript-eslint/no-non-null-assertion
    let resolveFetch!: (value: unknown) => void;
    mockFetch.mockReturnValue(new Promise((resolve) => { resolveFetch = resolve; }));

    const first = engine.startSync();
    const second = engine.startSync();

    resolveFetch?.({ ok: true, json: async () => ({ results: [], pending: 0 }) });
    await first;

    resolveFetch?.({ ok: true, json: async () => ({ results: [], pending: 0 }) });
    await second;

    // onSyncStart should only be called once.
    expect(callbacks.onSyncStart).toHaveBeenCalledTimes(1);
  });

  it('reports offline status when navigator.onLine is false', async () => {
    vi.stubGlobal('navigator', { onLine: false });

    await engine.startSync();
    expect(engine.getStatus()).toBe('offline');
    expect(callbacks.onStatusChange).toHaveBeenCalledWith('offline');
  });

  it('stopSync aborts an in-progress sync', async () => {
    vi.stubGlobal('navigator', { onLine: true });

    mockFetch.mockReturnValue(new Promise(() => {})); // Never resolves.

    const syncPromise = engine.startSync();
    engine.stopSync();

    // The engine should return to idle.
    await syncPromise;
    expect(engine.getStatus()).toBe('idle');
  });
});
