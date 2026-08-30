/**
 * React context and provider for the offline sync engine.
 *
 * Wraps the SyncEngine with React state management so components can:
 * - Access sync status via useSyncStatus()
 * - Trigger manual sync via useSyncEngine()
 * - See real-time pending/failed counts
 *
 * The provider registers for online/offline events and automatically starts
 * syncing when connectivity is restored.
 */

'use client';

import * as React from 'react';
import { useOnlineStatus } from '@/hooks/use-online-status';
import {
  SyncEngine,
  type SyncEngineStatus,
  type SyncResult,
} from './sync-engine';
import type { OfflineMutation } from './db';
import {
  countPendingMutations,
  countFailedMutations,
} from './db';

// ============================ types =========================================

export type SyncState = {
  /** Whether the browser thinks it has a network connection. */
  readonly online: boolean;
  /** Mutations recorded locally and not yet acknowledged by the server. */
  readonly pendingCount: number;
  /** Mutations the server rejected and that need a person to resolve. */
  readonly failedCount: number;
  /** True while the sync engine is actively draining the queue. */
  readonly syncing: boolean;
  /** When the queue was last fully drained. Null means never, this session. */
  readonly lastSyncedAt: Date | null;
  /** Whether the offline mutation queue is implemented and running. */
  readonly offlineQueueEnabled: boolean;
};

export type SyncContextValue = SyncState & {
  /** Manually trigger a sync. */
  triggerSync: () => Promise<void>;
  /** Refresh counts from IndexedDB. */
  refreshCounts: () => Promise<void>;
};

const SyncContext = React.createContext<SyncContextValue>({
  online: true,
  pendingCount: 0,
  failedCount: 0,
  syncing: false,
  lastSyncedAt: null,
  offlineQueueEnabled: true,
  triggerSync: async () => {},
  refreshCounts: async () => {},
});

// ============================ provider ======================================

export type SyncProviderProps = {
  children: React.ReactNode;
};

export function SyncProvider({ children }: SyncProviderProps): React.JSX.Element {
  const online = useOnlineStatus();
  const [pendingCount, setPendingCount] = React.useState(0);
  const [failedCount, setFailedCount] = React.useState(0);
  const [syncing, setSyncing] = React.useState(false);
  const [lastSyncedAt, setLastSyncedAt] = React.useState<Date | null>(null);

  const engineRef = React.useRef<SyncEngine | null>(null);

  // Initialise engine once.
  if (engineRef.current === null) {
    engineRef.current = new SyncEngine({
      onSyncStart: () => setSyncing(true),
      onSyncComplete: (result: SyncResult) => {
        setSyncing(false);
        setPendingCount(result.pending);
        setFailedCount(result.failed);
        if (result.applied > 0) {
          setLastSyncedAt(new Date());
        }
      },
      onConflict: (_mutation: OfflineMutation, _serverVersion: unknown) => {
        // Refresh counts so the UI reflects the conflict.
        void refreshCounts();
      },
      onStatusChange: (status: SyncEngineStatus) => {
        setSyncing(status === 'syncing');
      },
    });
  }

  const engine = engineRef.current;

  const refreshCounts = React.useCallback(async () => {
    const [pending, failed] = await Promise.all([
      countPendingMutations(),
      countFailedMutations(),
    ]);
    setPendingCount(pending);
    setFailedCount(failed);
  }, []);

  const triggerSync = React.useCallback(async () => {
    await engine.startSync();
  }, [engine]);

  // Refresh counts on mount.
  React.useEffect(() => {
    void refreshCounts();
  }, [refreshCounts]);

  // Auto-sync when coming back online.
  React.useEffect(() => {
    if (online && pendingCount > 0 && !syncing) {
      engine.scheduleSync(1000);
    }
  }, [online, pendingCount, syncing, engine]);

  const value = React.useMemo<SyncContextValue>(
    () => ({
      online,
      pendingCount,
      failedCount,
      syncing,
      lastSyncedAt,
      offlineQueueEnabled: true,
      triggerSync,
      refreshCounts,
    }),
    [online, pendingCount, failedCount, syncing, lastSyncedAt, triggerSync, refreshCounts],
  );

  return <SyncContext.Provider value={value}>{children}</SyncContext.Provider>;
}

// ============================ hooks =========================================

/** Access the full sync state and controls. */
export function useSyncEngine(): SyncContextValue {
  return React.useContext(SyncContext);
}

/**
 * Subset of sync state for UI components that only need the status indicator.
 * This is the replacement for the old useSyncStatus hook from sync-status.tsx.
 */
export function useOfflineSyncStatus(): SyncState {
  const { online, pendingCount, failedCount, syncing, lastSyncedAt, offlineQueueEnabled } =
    React.useContext(SyncContext);
  return { online, pendingCount, failedCount, syncing, lastSyncedAt, offlineQueueEnabled };
}
