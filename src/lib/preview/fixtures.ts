import type { Viewer } from '@/lib/auth/viewer';
import type { PriorityValue } from '@/lib/domain/priority';

/**
 * Fixtures for the interface preview.
 *
 * These exist so the shell, the navigation and the design system can be reviewed at
 * every required viewport before authentication and the database land on Day 2 and
 * Day 3. They are invented and they are labelled as invented everywhere they appear.
 *
 * Two rules keep this honest. The routes that consume it refuse to render outside
 * development, and nothing here is ever presented as a record — the preview says so
 * in a banner above every page. A build that shipped this to a customer would be
 * exactly the "fake functionality pretending to be production functionality" the
 * specification bans.
 *
 * No value import from `@prisma/client`: roles are written as string literals and
 * checked against `Viewer['role']` by the compiler, so this module stays free of the
 * Prisma runtime and can be pulled into a client bundle without dragging it along.
 */

export const PREVIEW_ROLES = ['admin', 'manager', 'technician', 'customer'] as const;

export type PreviewRole = (typeof PREVIEW_ROLES)[number];

export function isPreviewRole(value: string): value is PreviewRole {
  return (PREVIEW_ROLES as readonly string[]).includes(value);
}

const ORG = {
  organizationId: 'org_preview',
  organizationName: 'Northwind Facilities',
} as const;

export const PREVIEW_VIEWERS: Readonly<Record<PreviewRole, Viewer>> = Object.freeze({
  admin: {
    id: 'usr_preview_admin',
    name: 'Priya Raman',
    email: 'priya.raman@example.test',
    role: 'ADMIN',
    ...ORG,
  },
  manager: {
    id: 'usr_preview_manager',
    name: 'Daniel Okafor',
    email: 'daniel.okafor@example.test',
    role: 'MANAGER',
    ...ORG,
  },
  technician: {
    id: 'usr_preview_tech',
    name: 'Marco Silva',
    email: 'marco.silva@example.test',
    role: 'TECHNICIAN',
    ...ORG,
  },
  customer: {
    id: 'usr_preview_customer',
    name: 'Hannah Weiss',
    email: 'hannah.weiss@example.test',
    role: 'CUSTOMER',
    ...ORG,
  },
});

export type PreviewQueueRow = {
  readonly reference: string;
  readonly title: string;
  readonly customer: string;
  readonly site: string;
  readonly priority: PriorityValue;
  /** Key into `SERVICE_REQUEST_STATUS_META`. */
  readonly status: 'SUBMITTED' | 'TRIAGED' | 'QUEUED' | 'ASSIGNED' | 'IN_PROGRESS';
  readonly waitingMinutes: number;
  readonly technician: string | null;
};

/**
 * Deliberately ordered the way the dispatch queue orders: priority first, then
 * arrival within a priority. The row that has waited longest is not the row at the
 * top, and a reviewer looking at this table should be able to see that rule working
 * rather than take it on trust.
 */
export const PREVIEW_QUEUE: readonly PreviewQueueRow[] = Object.freeze([
  {
    reference: 'SR-2841',
    title: 'Cold room above 8 °C, stock at risk',
    customer: 'Marlowe Grocers',
    site: 'Camden branch',
    priority: 'CRITICAL',
    status: 'ASSIGNED',
    waitingMinutes: 7,
    technician: 'Marco Silva',
  },
  {
    reference: 'SR-2836',
    title: 'Passenger lift stopped between floors',
    customer: 'Brayford Estates',
    site: 'Tower 2',
    priority: 'URGENT',
    status: 'IN_PROGRESS',
    waitingMinutes: 41,
    technician: 'Aisha Bello',
  },
  {
    reference: 'SR-2839',
    title: 'Card terminal offline at two tills',
    customer: 'Marlowe Grocers',
    site: 'Hackney branch',
    priority: 'URGENT',
    status: 'QUEUED',
    waitingMinutes: 22,
    technician: null,
  },
  {
    reference: 'SR-2822',
    title: 'Air handling unit tripping intermittently',
    customer: 'Kestrel Logistics',
    site: 'Depot A',
    priority: 'HIGH',
    status: 'QUEUED',
    waitingMinutes: 188,
    technician: null,
  },
  {
    reference: 'SR-2830',
    title: 'Quarterly boiler service due',
    customer: 'Brayford Estates',
    site: 'Tower 1',
    priority: 'NORMAL',
    status: 'TRIAGED',
    waitingMinutes: 96,
    technician: null,
  },
  {
    reference: 'SR-2843',
    title: 'Replace cracked cover plate in stairwell',
    customer: 'Kestrel Logistics',
    site: 'Depot C',
    priority: 'LOW',
    status: 'SUBMITTED',
    waitingMinutes: 4,
    technician: null,
  },
]);

/** Formats a waiting time the way a dispatcher reads it out loud. */
export function formatWaiting(minutes: number): string {
  if (minutes < 60) return `${minutes}m`;
  const hours = Math.floor(minutes / 60);
  const remainder = minutes % 60;
  return remainder === 0 ? `${hours}h` : `${hours}h ${remainder}m`;
}
