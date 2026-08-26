'use client';

import * as React from 'react';
import { Check, CloudOff, RefreshCw, TriangleAlert } from 'lucide-react';
import { useOnlineStatus } from '@/hooks/use-online-status';
import { cn } from '@/lib/utils';

/**
 * Connectivity and sync state.
 *
 * This is the second thing in the interface that is designed rather than
 * assembled, and the reason is that an offline-first app which is vague about its
 * own state is worse than one that is simply online-only. A technician in a
 * basement plant room needs to know three things without asking: whether their last
 * change was saved, how many changes are still on the phone, and whether anything
 * has failed. So the indicator reports exactly what is known and never rounds up.
 *
 * The honesty rule is enforced by `offlineQueueEnabled`. Until the offline mutation
 * queue exists, going offline genuinely means changes cannot be saved, and the
 * indicator says so. Turning the queue on flips one flag and the copy changes with
 * it. Nothing here promises a capability the build does not have.
 */

export type SyncState = {
  /** Best current understanding of connectivity. */
  readonly online: boolean;
  /** Mutations recorded locally and not yet acknowledged by the server. */
  readonly pendingCount: number;
  /** Mutations the server rejected and that need a person to resolve. */
  readonly failedCount: number;
  /** True while the sync engine is actively draining the queue. */
  readonly syncing: boolean;
  /** When the queue was last fully drained. Null means never, this session. */
  readonly lastSyncedAt: Date | null;
  /**
   * Whether local queueing is actually implemented and running.
   *
   * False until the sync engine ships. It exists so the interface cannot tell a
   * technician their work is safe offline before that is true.
   */
  readonly offlineQueueEnabled: boolean;
};

const INITIAL_STATE: SyncState = {
  online: true,
  pendingCount: 0,
  failedCount: 0,
  syncing: false,
  lastSyncedAt: null,
  offlineQueueEnabled: false,
};

const SyncStatusContext = React.createContext<SyncState>(INITIAL_STATE);

export type SyncStatusProviderProps = {
  children: React.ReactNode;
  /**
   * Overrides for the parts of the state the browser cannot work out for itself.
   * The sync engine supplies these; connectivity is always measured here.
   */
  value?: Partial<Omit<SyncState, 'online'>>;
};

export function SyncStatusProvider({ children, value }: SyncStatusProviderProps): React.JSX.Element {
  const online = useOnlineStatus();

  const state = React.useMemo<SyncState>(
    () => ({ ...INITIAL_STATE, ...value, online }),
    [online, value],
  );

  return <SyncStatusContext.Provider value={state}>{children}</SyncStatusContext.Provider>;
}

export function useSyncStatus(): SyncState {
  return React.useContext(SyncStatusContext);
}

type Presentation = {
  readonly label: string;
  readonly detail: string;
  readonly tone: string;
  readonly dot: string;
  readonly Icon: typeof Check;
  readonly spin: boolean;
};

/**
 * Chooses what to show. Ordered by severity: a failure outranks a queue, a queue
 * outranks being offline, and "all clear" is only shown when it is true.
 */
function present(state: SyncState): Presentation {
  const { online, pendingCount, failedCount, syncing, offlineQueueEnabled } = state;

  if (failedCount > 0) {
    return {
      label: failedCount === 1 ? '1 change needs review' : `${failedCount} changes need review`,
      detail: 'These could not be saved to the server. Open them to decide what to keep.',
      tone: 'text-destructive',
      dot: 'bg-destructive',
      Icon: TriangleAlert,
      spin: false,
    };
  }

  if (syncing) {
    return {
      label: pendingCount > 0 ? `Sending ${pendingCount}…` : 'Syncing…',
      detail: 'Sending changes made on this device.',
      tone: 'text-muted-foreground',
      dot: 'bg-primary',
      Icon: RefreshCw,
      spin: true,
    };
  }

  if (!online) {
    return {
      label: pendingCount > 0 ? `Offline · ${pendingCount} waiting` : 'Offline',
      detail: offlineQueueEnabled
        ? 'Keep working. Changes are stored on this device and sent when you reconnect.'
        : 'Changes cannot be saved until you reconnect.',
      tone: 'text-warning',
      dot: 'bg-warning',
      Icon: CloudOff,
      spin: false,
    };
  }

  if (pendingCount > 0) {
    return {
      label: `${pendingCount} waiting to send`,
      detail: 'Connected. These will go out shortly.',
      tone: 'text-muted-foreground',
      dot: 'bg-primary',
      Icon: RefreshCw,
      spin: false,
    };
  }

  return {
    label: 'Up to date',
    detail: 'Everything on this device has been saved to the server.',
    tone: 'text-muted-foreground',
    dot: 'bg-success',
    Icon: Check,
    spin: false,
  };
}

export type SyncStatusIndicatorProps = {
  /** Drops the text, leaving the dot. For the collapsed sidebar rail and the mobile top bar. */
  compact?: boolean;
  className?: string;
};

export function SyncStatusIndicator({
  compact = false,
  className,
}: SyncStatusIndicatorProps): React.JSX.Element {
  const state = useSyncStatus();
  const { label, detail, tone, dot, Icon, spin } = present(state);

  return (
    <div
      // Polite: a technician mid-task should not have a screen reader interrupt them
      // to say a background sync finished.
      role="status"
      aria-live="polite"
      title={compact ? `${label} — ${detail}` : detail}
      className={cn(
        'flex items-center gap-2 text-xs',
        compact ? 'justify-center' : 'min-w-0',
        tone,
        className,
      )}
    >
      {compact ? (
        <span className={cn('size-2 shrink-0 rounded-full', dot)} aria-hidden="true" />
      ) : (
        <Icon className={cn('size-3.5 shrink-0', spin && 'animate-spin')} aria-hidden="true" />
      )}
      <span className={cn('truncate font-medium', compact && 'sr-only')}>{label}</span>
    </div>
  );
}
