/* eslint-disable @typescript-eslint/require-await */
import { describe, it, expect, vi } from 'vitest';

/**
 * Offline mutation queue tests.
 *
 * Uses a simple in-memory store to test queue operations without
 * needing a real IndexedDB instance.
 */

// In-memory store that simulates IndexedDB mutations.
const mutations = new Map<string, { status: string; attempts: number; idempotencyKey: string; [k: string]: unknown }>();

vi.mock('dexie', () => {
  function createTable() {
    return {
      async add(item: Record<string, unknown>) {
        const key = String(item.idempotencyKey ?? item.id);
        mutations.set(key, { ...item, status: item.status ?? 'pending', attempts: item.attempts ?? 0, idempotencyKey: key } as never);
      },
      async put(item: Record<string, unknown>) {
        const key = String(item.idempotencyKey ?? item.id);
        mutations.set(key, { ...mutations.get(key), ...item, status: item.status ?? 'pending', attempts: item.attempts ?? 0, idempotencyKey: key } as never);
      },
      async get(key: string) {
        return mutations.get(key);
      },
      async update(key: string, changes: Record<string, unknown>) {
        const existing = mutations.get(key);
        if (existing) mutations.set(key, { ...existing, ...changes } as never);
      },
      async delete(key: string) {
        mutations.delete(key);
      },
      where(_field: string) {
        return {
          equals(_value: unknown) {
            return {
              async toArray() {
                return Array.from(mutations.values()).filter((m) => m.status === _value);
              },
              async sortBy(_sortField: string) {
                return Array.from(mutations.values()).filter((m) => m.status === _value);
              },
              async count() {
                return Array.from(mutations.values()).filter((m) => m.status === _value).length;
              },
            };
          },
        };
      },
      async clear() {
        mutations.clear();
      },
    };
  }

  return {
    default: class MockDexie {
      cachedJobs = createTable();
      mutationQueue = createTable();
      version() {
        return { stores: () => {} };
      }
    },
  };
});

import {
  enqueueMutation,
  countPendingMutations,
  markProcessing,
  markApplied,
  markFailed,
  countFailedMutations,
  removeMutation,
} from './db';

describe('offline mutation queue', () => {
  const clearStore = () => mutations.clear();

  it('enqueues a mutation with a generated idempotency key', async () => {
    clearStore();
    const key = await enqueueMutation({
      entityType: 'job',
      entityId: 'job-1',
      operation: 'update',
      payload: JSON.stringify({ status: 'IN_PROGRESS' }),
      baseVersion: 1,
      clientCreatedAt: new Date().toISOString(),
    });

    expect(key).toBeDefined();
    expect(typeof key).toBe('string');
    expect(key.length).toBeGreaterThan(0);
    expect(mutations.has(key)).toBe(true);
  });

  it('counts pending mutations', async () => {
    clearStore();
    expect(await countPendingMutations()).toBe(0);

    await enqueueMutation({
      entityType: 'job',
      entityId: 'job-1',
      operation: 'update',
      payload: JSON.stringify({ status: 'IN_PROGRESS' }),
      baseVersion: 1,
      clientCreatedAt: new Date().toISOString(),
    });

    expect(await countPendingMutations()).toBe(1);
  });

  it('marks mutation as processing then applied', async () => {
    clearStore();
    const key = await enqueueMutation({
      entityType: 'job_note',
      entityId: null,
      operation: 'create',
      payload: JSON.stringify({ jobId: 'job-1', body: 'Test note' }),
      baseVersion: null,
      clientCreatedAt: new Date().toISOString(),
    });

    expect(await countPendingMutations()).toBe(1);

    await markProcessing(key);
    const mutation = mutations.get(key);
    expect(mutation?.status).toBe('processing');

    await markApplied(key);
    const updated = mutations.get(key);
    expect(updated?.status).toBe('applied');
  });

  it('marks mutation as failed', async () => {
    clearStore();
    const key = await enqueueMutation({
      entityType: 'job',
      entityId: 'job-1',
      operation: 'update',
      payload: JSON.stringify({ status: 'COMPLETED' }),
      baseVersion: 1,
      clientCreatedAt: new Date().toISOString(),
    });

    await markFailed(key, 'Network error');
    expect(await countFailedMutations()).toBe(1);

    const mutation = mutations.get(key);
    expect(mutation?.status).toBe('failed');
  });

  it('can remove a mutation', async () => {
    clearStore();
    const key = await enqueueMutation({
      entityType: 'job_part',
      entityId: null,
      operation: 'create',
      payload: JSON.stringify({ jobId: 'job-1', name: 'Filter' }),
      baseVersion: null,
      clientCreatedAt: new Date().toISOString(),
    });

    expect(await countPendingMutations()).toBe(1);
    await removeMutation(key);
    expect(await countPendingMutations()).toBe(0);
    expect(mutations.has(key)).toBe(false);
  });

  it('enqueues multiple mutations independently', async () => {
    clearStore();
    const key1 = await enqueueMutation({
      entityType: 'job',
      entityId: 'job-1',
      operation: 'update',
      payload: JSON.stringify({ status: 'IN_PROGRESS' }),
      baseVersion: 1,
      clientCreatedAt: new Date().toISOString(),
    });

    const key2 = await enqueueMutation({
      entityType: 'job_note',
      entityId: null,
      operation: 'create',
      payload: JSON.stringify({ jobId: 'job-1', body: 'Note 2' }),
      baseVersion: null,
      clientCreatedAt: new Date().toISOString(),
    });

    expect(key1).not.toBe(key2);
    expect(await countPendingMutations()).toBe(2);
  });
});
