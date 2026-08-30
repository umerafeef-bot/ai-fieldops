/**
 * Offline support barrel export.
 *
 * Client code imports from here rather than reaching into submodules directly.
 * Server code should never import from this module — it contains IndexedDB code
 * that only runs in the browser.
 */

// Database
export {
  db,
  type CachedJob,
  type OfflineMutation,
  upsertCachedJob,
  upsertCachedJobs,
  getCachedJob,
  getCachedJobsForTechnician,
  getCachedJobsForOrganisation,
  deleteCachedJob,
  clearCachedData,
  enqueueMutation,
  getPendingMutations,
  getMutationsByStatus,
  markProcessing,
  markApplied,
  markFailed,
  markConflict,
  countPendingMutations,
  countFailedMutations,
  clearAppliedMutations,
  removeMutation,
  retryMutation,
} from './db';

// Sync engine
export {
  SyncEngine,
  getSyncEngine,
  getSyncStatus,
  type SyncEngineStatus,
  type SyncEngineCallbacks,
  type SyncResult,
  type SyncBatchRequest,
  type SyncBatchResponse,
} from './sync-engine';

// React provider
export {
  SyncProvider,
  useSyncEngine,
  useOfflineSyncStatus,
  type SyncState,
  type SyncContextValue,
  type SyncProviderProps,
} from './sync-provider';
