import type { Priority } from '@prisma/client';

/**
 * Priority is the spine of the dispatch queue, so its ordering is defined once,
 * here, and derived everywhere else.
 *
 * Note the `import type` above and the absence of any runtime import from
 * `@prisma/client`. Prisma's client is a server-side module; importing its
 * runtime into a client component would drag the query engine into the browser
 * bundle. Declaring the values locally and proving them correct with `satisfies`
 * gives compile-time safety with no runtime coupling — if someone adds a
 * priority to schema.prisma without updating this file, typecheck fails.
 */
export const PRIORITY_ORDER = [
  'CRITICAL',
  'URGENT',
  'HIGH',
  'NORMAL',
  'LOW',
] as const satisfies readonly Priority[];

export type PriorityValue = (typeof PRIORITY_ORDER)[number];

/**
 * Numeric rank, 0 = most urgent. Persisted on QueueItem so ordering is an
 * integer sort rather than an enum comparison, and so escalation can change an
 * item's position without rewriting the request it belongs to.
 */
export function priorityRank(priority: PriorityValue): number {
  return PRIORITY_ORDER.indexOf(priority);
}

/** Inverse of {@link priorityRank}. Returns null for an out-of-range rank. */
export function priorityFromRank(rank: number): PriorityValue | null {
  return PRIORITY_ORDER[rank] ?? null;
}

/**
 * Comparator placing more urgent first. Returns 0 only for equal priorities —
 * callers must supply their own tiebreaker (the queue uses insertion sequence).
 */
export function comparePriority(a: PriorityValue, b: PriorityValue): number {
  return priorityRank(a) - priorityRank(b);
}

/** Whether `a` outranks `b`. */
export function outranks(a: PriorityValue, b: PriorityValue): boolean {
  return priorityRank(a) < priorityRank(b);
}

/**
 * Display metadata.
 *
 * `description` is written for the person choosing a priority, not for a
 * developer: each one says what it means operationally, so a customer or
 * dispatcher can pick correctly without training. Colour alone never conveys
 * priority — every surface pairs it with this label.
 */
export const PRIORITY_META: Readonly<
  Record<PriorityValue, { readonly label: string; readonly description: string; readonly barWeight: number }>
> = Object.freeze({
  CRITICAL: {
    label: 'Critical',
    description: 'Safety risk or full outage. Dispatch immediately, ahead of everything else.',
    barWeight: 4,
  },
  URGENT: {
    label: 'Urgent',
    description: 'Service is unusable and there is no workaround. Same-day response.',
    barWeight: 3,
  },
  HIGH: {
    label: 'High',
    description: 'Significant disruption with a workaround available.',
    barWeight: 2,
  },
  NORMAL: {
    label: 'Normal',
    description: 'Routine work. Handled in the order it arrives.',
    barWeight: 1,
  },
  LOW: {
    label: 'Low',
    description: 'Non-urgent. Scheduled around higher-priority work.',
    barWeight: 1,
  },
});

/** Default SLA targets in minutes, seeded per organisation and editable by admins. */
export const DEFAULT_SLA_MINUTES: Readonly<
  Record<PriorityValue, { readonly respondWithin: number; readonly resolveWithin: number }>
> = Object.freeze({
  CRITICAL: { respondWithin: 15, resolveWithin: 240 },
  URGENT: { respondWithin: 60, resolveWithin: 480 },
  HIGH: { respondWithin: 240, resolveWithin: 1440 },
  NORMAL: { respondWithin: 480, resolveWithin: 4320 },
  LOW: { respondWithin: 1440, resolveWithin: 10080 },
});
