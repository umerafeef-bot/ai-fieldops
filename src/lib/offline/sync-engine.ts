/**
 * Synchronization engine.
 *
 * Drains the offline mutation queue by posting batches to POST /api/sync.
 * Handles the three outcomes defined in ADR-0006:
 *   1. Applied — mutation was accepted (or idempotent replay).
 *   2. Conflict — server state diverged; surfaced to the user.
 *   3. Failed — transient error; retried with backoff.
 *
 * The engine is deliberately side-effect-free at the module level. It is started
 * and stopped by the SyncProvider, which owns the lifecycle.
 */

import {
  type OfflineMutation,
  getPendingMutations,
  markProcessing,
  markApplied,
  markFailed,
  markConflict,
  countPendingMutations,
  countFailedMutations,
} from './db';

// ============================ types =========================================

export type SyncEngineStatus = 'idle' | 'syncing' | 'offline';

export type SyncEngineCallbacks = {
  /** Called when the engine starts draining the queue. */
  onSyncStart?: () => void;
  /** Called when the engine finishes (successfully or not). */
  onSyncComplete?: (result: SyncResult) => void;
  /** Called when a mutation transitions to conflict. */
  onConflict?: (mutation: OfflineMutation, serverVersion: unknown) => void;
  /** Called when the engine state changes. */
  onStatusChange?: (status: SyncEngineStatus) => void;
};

export type SyncResult = {
  applied: number;
  failed: number;
  conflicts: number;
  pending: number;
};

export type SyncBatchRequest = {
  readonly operations: ReadonlyArray<{
    readonly idempotencyKey: string;
    readonly entityType: string;
    readonly entityId: string | null;
    readonly operation: string;
    readonly payload: unknown;
    readonly baseVersion: number | null;
    readonly clientCreatedAt: string;
  }>;
};

export type SyncBatchResponse = {
  readonly ok: boolean;
  readonly data: {
    readonly results: ReadonlyArray<{
      readonly idempotencyKey: string;
      readonly status: 'applied' | 'conflict' | 'failed';
      readonly serverVersion?: number;
      readonly error?: string;
    }>;
    readonly pending: number;
  };
};

// ============================ constants =====================================

/** Maximum mutations per batch. */
const BATCH_SIZE = 20;



/** Maximum attempts before giving up on a mutation. */
const MAX_ATTEMPTS = 5;

/** Delay between batches to avoid saturating the network. */
const BATCH_DELAY_MS = 200;

// ============================ engine ========================================

export class SyncEngine {
  private status: SyncEngineStatus = 'idle';
  private abortController: AbortController | null = null;
  private callbacks: SyncEngineCallbacks;
  private drainTimer: ReturnType<typeof setTimeout> | null = null;

  constructor(callbacks: SyncEngineCallbacks = {}) {
    this.callbacks = callbacks;
  }

  /** Current engine status. */
  getStatus(): SyncEngineStatus {
    return this.status;
  }

  /**
   * Start draining the queue. Safe to call multiple times — if already syncing,
   * the call is a no-op.
   */
  async startSync(): Promise<void> {
    if (this.status === 'syncing') return;

    // Quick check: are we actually online?
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      this.setStatus('offline');
      return;
    }

    this.abortController = new AbortController();
    this.setStatus('syncing');
    this.callbacks.onSyncStart?.();

    try {
      const result = await this.drainQueue();
      this.callbacks.onSyncComplete?.(result);
    } catch {
      // Unexpected error in the drain loop — not per-mutation.
      // The engine stays usable; next trigger will retry.
    } finally {
      this.abortController = null;
      this.setStatus('idle');
    }
  }

  /** Stop any in-progress sync. Pending mutations remain in the queue. */
  stopSync(): void {
    this.abortController?.abort();
    this.abortController = null;
    if (this.drainTimer !== null) {
      clearTimeout(this.drainTimer);
      this.drainTimer = null;
    }
  }

  /** Schedule a sync after a short delay (e.g. on reconnect). */
  scheduleSync(delayMs = 500): void {
    if (this.drainTimer !== null) return;
    this.drainTimer = setTimeout(() => {
      this.drainTimer = null;
      void this.startSync();
    }, delayMs);
  }

  // ======================== internal ======================================

  private setStatus(status: SyncEngineStatus): void {
    if (this.status === status) return;
    this.status = status;
    this.callbacks.onStatusChange?.(status);
  }

  private async drainQueue(): Promise<SyncResult> {
    const result: SyncResult = { applied: 0, failed: 0, conflicts: 0, pending: 0 };

    // Keep draining until no more pending mutations or we are aborted.
    while (!this.abortController?.signal.aborted) {
      const pending = await getPendingMutations();
      if (pending.length === 0) break;

      const batch = pending.slice(0, BATCH_SIZE);

      // Mark as processing so concurrent syncs don't pick them up.
      for (const mutation of batch) {
        await markProcessing(mutation.idempotencyKey);
      }

      try {
        const response = await this.postBatch(batch);

        for (const item of response.data.results) {
          if (item.status === 'applied') {
            await markApplied(item.idempotencyKey);
            result.applied++;
          } else if (item.status === 'conflict') {
            await markConflict(item.idempotencyKey, item.error ?? 'Server state diverged');
            result.conflicts++;
            const mutation = batch.find((m) => m.idempotencyKey === item.idempotencyKey);
            if (mutation) {
              this.callbacks.onConflict?.(mutation, item.serverVersion);
            }
          } else {
            await this.handleFailedMutation(item.idempotencyKey, item.error ?? 'Unknown error');
            result.failed++;
          }
        }

        result.pending = response.data.pending;
      } catch (error) {
        // Network error or server down — mark all as failed and stop draining.
        const message = error instanceof Error ? error.message : 'Sync request failed';
        for (const mutation of batch) {
          await this.handleFailedMutation(mutation.idempotencyKey, message);
          result.failed++;
        }
        break;
      }

      // Brief pause between batches.
      if (!this.abortController?.signal.aborted && pending.length >= BATCH_SIZE) {
        await delay(BATCH_DELAY_MS);
      }
    }

    result.pending = await countPendingMutations();
    return result;
  }

  private async handleFailedMutation(idempotencyKey: string, error: string): Promise<void> {
    // Find the mutation to check attempts.
    const all = await getPendingMutations();
    const mutation = all.find((m) => m.idempotencyKey === idempotencyKey);

    if (mutation && mutation.attempts >= MAX_ATTEMPTS - 1) {
      await markFailed(idempotencyKey, `Gave up after ${MAX_ATTEMPTS} attempts: ${error}`);
    } else {
      await markFailed(idempotencyKey, error);
    }
  }

  private async postBatch(
    mutations: ReadonlyArray<OfflineMutation>,
  ): Promise<SyncBatchResponse> {
    const body: SyncBatchRequest = {
      operations: mutations.map((m) => ({
        idempotencyKey: m.idempotencyKey,
        entityType: m.entityType,
        entityId: m.entityId,
        operation: m.operation,
        // eslint-disable-next-line @typescript-eslint/no-unsafe-assignment
        payload: JSON.parse(m.payload) as Record<string, unknown>,
        baseVersion: m.baseVersion,
        clientCreatedAt: m.clientCreatedAt,
      })),
    };

    const response = await fetch('/api/sync', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: this.abortController?.signal,
    });

    if (!response.ok) {
      throw new Error(`Sync endpoint returned ${response.status}`);
    }

    return response.json() as Promise<SyncBatchResponse>;
  }
}

// ============================ singleton =====================================

let engineInstance: SyncEngine | null = null;

/** Get or create the singleton sync engine. */
export function getSyncEngine(callbacks?: SyncEngineCallbacks): SyncEngine {
  engineInstance ??= new SyncEngine(callbacks);
  return engineInstance;
}

// ============================ helpers =======================================

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Get current sync status summary.
 */
export async function getSyncStatus(): Promise<{
  pending: number;
  failed: number;
  syncing: boolean;
}> {
  const [pending, failed] = await Promise.all([
    countPendingMutations(),
    countFailedMutations(),
  ]);
  return {
    pending,
    failed,
    syncing: engineInstance?.getStatus() === 'syncing',
  };
}
