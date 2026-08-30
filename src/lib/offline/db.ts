/**
 * Client-side IndexedDB database.
 *
 * Two tables:
 *   1. `cachedJobs` — server data replicated for offline reads.
 *   2. `mutationQueue` — offline mutations awaiting sync.
 *
 * Design notes:
 *
 * - `idempotencyKey` on mutations is globally unique (generated when the intent
 *   is recorded, not when it is sent) so replaying a batch is a no-op.
 * - `clientCreatedAt` preserves the moment of authorship, which can precede
 *   server receipt by hours in a rural basement.
 * - `baseVersion` is the Job.version last seen by this client. The server uses it
 *   for optimistic-concurrency checks.
 * - `cachedJobs` stores a snapshot of the Job row plus its notes and parts, so
 *   the technician can view the full job context offline without a network round-trip.
 */

import Dexie, { type EntityTable } from 'dexie';

// ============================ types =========================================

export interface CachedJob {
  /** Server Job.id */
  readonly id: string;
  readonly organizationId: string;
  readonly serviceRequestId: string;
  readonly technicianId: string | null;
  readonly reference: string;
  readonly status: string;
  readonly version: number;
  readonly scheduledFor: string | null;
  readonly assignedAt: string | null;
  readonly acceptedAt: string | null;
  readonly startedAt: string | null;
  readonly pausedAt: string | null;
  readonly completedAt: string | null;
  readonly resolutionNotes: string | null;
  readonly aiSummary: string | null;
  readonly workedMinutes: number | null;
  readonly createdAt: string;
  readonly updatedAt: string;

  /** Denormalised for display; the full relationship is in the server response. */
  readonly serviceRequestTitle: string;
  readonly serviceRequestCategory: string | null;
  readonly customerName: string;

  /** Cached job notes, append-only. */
  readonly notes: ReadonlyArray<{
    readonly id: string;
    readonly body: string;
    readonly authorId: string | null;
    readonly authorName: string | null;
    readonly customerVisible: boolean;
    readonly createdAt: string;
  }>;

  /** Cached job parts. */
  readonly parts: ReadonlyArray<{
    readonly id: string;
    readonly name: string;
    readonly sku: string | null;
    readonly quantity: number;
  }>;

  /** When this snapshot was last refreshed from the server. */
  readonly cachedAt: string;
}

export interface OfflineMutation {
  /** Client-generated UUID, unique across all devices and sessions. */
  readonly idempotencyKey: string;

  /** The entity type this mutation targets. */
  readonly entityType: 'job' | 'job_note' | 'job_part' | 'attachment';

  /** Server entity ID, if updating an existing record. Null for creates. */
  readonly entityId: string | null;

  /** The HTTP method to use when replaying. */
  readonly operation: 'create' | 'update' | 'delete';

  /** Serialised request body. */
  readonly payload: string;

  /** Job.version as seen by the client at the time of authorship. */
  readonly baseVersion: number | null;

  /** Client-side timestamp of when the user made this change. */
  readonly clientCreatedAt: string;

  /** Current processing state. */
  readonly status: 'pending' | 'processing' | 'applied' | 'conflict' | 'failed';

  /** Number of times the sync engine has attempted to apply this. */
  readonly attempts: number;

  /** Server error message, if the last attempt failed. */
  readonly lastError: string | null;

  /** When the mutation was first added to the queue. */
  readonly queuedAt: string;

  /** When the mutation was last attempted. */
  readonly lastAttemptAt: string | null;
}

// ============================ database ======================================

const DB_NAME = 'ai-fieldops-offline';

const db = new Dexie(DB_NAME) as Dexie & {
  cachedJobs: EntityTable<CachedJob, 'id'>;
  mutationQueue: EntityTable<OfflineMutation, 'idempotencyKey'>;
};

db.version(1).stores({
  cachedJobs: 'id, organizationId, technicianId, status, updatedAt',
  mutationQueue: 'idempotencyKey, status, entityType, entityId, queuedAt',
});

export { db };

// ============================ helpers =======================================

/** Write or overwrite a cached job snapshot. */
export async function upsertCachedJob(job: CachedJob): Promise<void> {
  await db.cachedJobs.put(job);
}

/** Write multiple cached job snapshots in one transaction. */
export async function upsertCachedJobs(jobs: ReadonlyArray<CachedJob>): Promise<void> {
  await db.cachedJobs.bulkPut(jobs as CachedJob[]);
}

/** Read a single cached job by ID. */
export async function getCachedJob(id: string): Promise<CachedJob | undefined> {
  return db.cachedJobs.get(id);
}

/** Read all cached jobs for a technician. */
export async function getCachedJobsForTechnician(technicianId: string): Promise<CachedJob[]> {
  return db.cachedJobs.where('technicianId').equals(technicianId).toArray();
}

/** Read all cached jobs for an organisation. */
export async function getCachedJobsForOrganisation(organizationId: string): Promise<CachedJob[]> {
  return db.cachedJobs.where('organizationId').equals(organizationId).toArray();
}

/** Delete a cached job. */
export async function deleteCachedJob(id: string): Promise<void> {
  await db.cachedJobs.delete(id);
}

/** Clear all cached data. */
export async function clearCachedData(): Promise<void> {
  await db.cachedJobs.clear();
}

// ============================ mutation queue =================================

/** Record a mutation for later sync. Returns the idempotency key. */
export async function enqueueMutation(
  mutation: Omit<OfflineMutation, 'idempotencyKey' | 'status' | 'attempts' | 'lastError' | 'queuedAt' | 'lastAttemptAt'>,
): Promise<string> {
  const idempotencyKey = crypto.randomUUID();
  const record: OfflineMutation = {
    ...mutation,
    idempotencyKey,
    status: 'pending',
    attempts: 0,
    lastError: null,
    queuedAt: new Date().toISOString(),
    lastAttemptAt: null,
  };
  await db.mutationQueue.add(record);
  return idempotencyKey;
}

/** Get all pending mutations, ordered by client creation time (oldest first). */
export async function getPendingMutations(): Promise<OfflineMutation[]> {
  return db.mutationQueue
    .where('status')
    .equals('pending')
    .sortBy('clientCreatedAt');
}

/** Get all mutations in a given status. */
export async function getMutationsByStatus(
  status: OfflineMutation['status'],
): Promise<OfflineMutation[]> {
  return db.mutationQueue.where('status').equals(status).toArray();
}

/** Mark a mutation as processing. */
export async function markProcessing(idempotencyKey: string): Promise<void> {
  await db.mutationQueue.update(idempotencyKey, {
    status: 'processing',
    lastAttemptAt: new Date().toISOString(),
  });
}

/** Mark a mutation as applied (successfully synced). */
export async function markApplied(idempotencyKey: string): Promise<void> {
  await db.mutationQueue.update(idempotencyKey, {
    status: 'applied',
  });
}

/** Mark a mutation as failed with an error message. */
export async function markFailed(idempotencyKey: string, error: string): Promise<void> {
  await db.mutationQueue.update(idempotencyKey, {
    status: 'failed',
    lastError: error,
  });
}

/** Mark a mutation as a conflict. */
export async function markConflict(idempotencyKey: string, error: string): Promise<void> {
  await db.mutationQueue.update(idempotencyKey, {
    status: 'conflict',
    lastError: error,
  });
}

/** Count pending mutations. */
export async function countPendingMutations(): Promise<number> {
  return db.mutationQueue.where('status').equals('pending').count();
}

/** Count failed/conflict mutations. */
export async function countFailedMutations(): Promise<number> {
  const pending = await db.mutationQueue.where('status').equals('failed').count();
  const conflicts = await db.mutationQueue.where('status').equals('conflict').count();
  return pending + conflicts;
}

/** Remove all applied mutations (cleanup). */
export async function clearAppliedMutations(): Promise<void> {
  const applied = await db.mutationQueue.where('status').equals('applied').toArray();
  await db.mutationQueue.bulkDelete(applied.map((m) => m.idempotencyKey));
}

/** Remove a single mutation (user discards a failed one). */
export async function removeMutation(idempotencyKey: string): Promise<void> {
  await db.mutationQueue.delete(idempotencyKey);
}

/** Reset a failed mutation back to pending for retry. */
export async function retryMutation(idempotencyKey: string): Promise<void> {
  await db.mutationQueue.update(idempotencyKey, {
    status: 'pending',
    lastError: null,
  });
}
