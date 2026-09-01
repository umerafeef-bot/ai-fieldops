import type { UserRole } from '@prisma/client';
import { forbiddenError } from './errors';

/**
 * Role-based access control.
 *
 * Two ideas keep this honest.
 *
 * First, code asks for a *permission*, never a role. `can(role, 'job:assign')`
 * survives a fifth role being added; `if (role === 'MANAGER')` scattered through
 * fifty files does not. The permission list below is therefore the only place
 * that knows which roles exist.
 *
 * Second — and this is the part that is usually got wrong — RBAC answers "may this
 * role ever perform this action", and nothing more. It cannot answer "may this
 * user touch *this* record", because that depends on tenancy and ownership, which
 * live in the data. Every query is additionally scoped by organisation, and by
 * assignment or ownership according to {@link scopeForRole}. A permission check
 * alone is never sufficient authorisation for a specific row.
 */

/**
 * Every capability in the system, as `resource:action`.
 *
 * Deliberately enumerated rather than derived: a permission that only exists
 * because a string was concatenated somewhere is a permission nobody reviewed.
 */
export const PERMISSIONS = [
  // Administration
  'organization:read',
  'organization:update',
  'user:read',
  'user:create',
  'user:update',
  'user:deactivate',
  'security:manage',
  'audit:read',
  'ai:configure',
  'skill:manage',
  'sla:manage',

  // Customer and workforce records
  'customer:read',
  'customer:create',
  'customer:update',
  'technician:read',
  'technician:manage',

  // Service requests
  'request:read',
  'request:create',
  'request:update',
  'request:cancel',
  /** Override AI-suggested category, priority or skills after review. */
  'request:triage',

  // Dispatch queue
  'queue:read',
  /** Change position, priority band or hold state. Always audit-logged. */
  'queue:manage',

  // Jobs — note the split between dispatch and field execution
  'job:read',
  'job:create',
  'job:assign',
  'job:reassign',
  'job:cancel',
  'job:accept',
  'job:progress',
  'job:complete',
  'job:note',
  'job:part',
  'attachment:upload',

  // Feedback, insight, notifications
  'feedback:create',
  'feedback:read',
  'analytics:read',
  'ai:insight:read',
  'notification:read',
  'device:register',
] as const;

export type Permission = (typeof PERMISSIONS)[number];

/**
 * Permissions held by every signed-in user regardless of role. Kept separate so
 * the role tables stay short and the baseline is reviewable in one glance.
 */
const BASE_PERMISSIONS = [
  'notification:read',
  'device:register',
] as const satisfies readonly Permission[];

/**
 * Role → permissions.
 *
 * `satisfies Record<UserRole, ...>` is doing real work: add a role to the Prisma
 * enum and this object stops compiling until somebody decides what that role may
 * do. The alternative — a lookup that quietly returns nothing — fails open in the
 * nav and closed in the API, which is the worst of both.
 *
 * Field-execution permissions (`job:accept`, `job:progress`, `job:complete`) are
 * technician-only on purpose. A manager who needs work moved reassigns the job,
 * leaving a record of who decided what; letting managers complete jobs directly
 * would make job history a poor account of who actually did the work.
 */
const ROLE_PERMISSIONS = {
  ADMIN: [
    ...BASE_PERMISSIONS,
    'organization:read',
    'organization:update',
    'user:read',
    'user:create',
    'user:update',
    'user:deactivate',
    'security:manage',
    'audit:read',
    'ai:configure',
    'skill:manage',
    'sla:manage',
    'customer:read',
    'technician:read',
    'technician:manage',
    'request:read',
    'request:create',
    'request:update',
    'request:triage',
    'queue:read',
    'queue:manage',
    'job:read',
    'job:create',
    'job:assign',
    'job:reassign',
    'job:cancel',
    'job:note',
    'attachment:upload',
    'feedback:read',
    'analytics:read',
    'ai:insight:read',
  ],
  MANAGER: [
    ...BASE_PERMISSIONS,
    'organization:read',
    'customer:read',
    'customer:create',
    'customer:update',
    'technician:read',
    'technician:manage',
    'request:read',
    'request:create',
    'request:update',
    'request:cancel',
    'request:triage',
    'queue:read',
    'queue:manage',
    'job:read',
    'job:create',
    'job:assign',
    'job:reassign',
    'job:cancel',
    'job:note',
    'attachment:upload',
    'feedback:read',
    'analytics:read',
    'ai:insight:read',
  ],
  TECHNICIAN: [
    ...BASE_PERMISSIONS,
    'request:read',
    'job:read',
    'job:accept',
    'job:progress',
    'job:complete',
    'job:note',
    'job:part',
    'attachment:upload',
    'customer:read',
  ],
  CUSTOMER: [
    ...BASE_PERMISSIONS,
    'request:read',
    'request:create',
    'request:cancel',
    'job:read',
    'feedback:create',
    'attachment:upload',
  ],
} as const satisfies Record<UserRole, readonly Permission[]>;

/** Set-per-role, built once. `can` is called on every render of the navigation. */
const PERMISSION_SETS: Readonly<Record<UserRole, ReadonlySet<Permission>>> = Object.freeze(
  Object.fromEntries(
    Object.entries(ROLE_PERMISSIONS).map(([role, permissions]) => [role, new Set(permissions)]),
  ) as unknown as Record<UserRole, ReadonlySet<Permission>>,
);

export function can(role: UserRole, permission: Permission): boolean {
  return PERMISSION_SETS[role].has(permission);
}

export function canAny(role: UserRole, permissions: readonly Permission[]): boolean {
  return permissions.some((permission) => can(role, permission));
}

export function canAll(role: UserRole, permissions: readonly Permission[]): boolean {
  return permissions.every((permission) => can(role, permission));
}

/** All permissions for a role. For debugging and the admin UI, not for checks. */
export function permissionsFor(role: UserRole): readonly Permission[] {
  return ROLE_PERMISSIONS[role];
}

/**
 * Throws instead of returning false, for use at the top of a route handler where
 * the only correct response to "no" is a 403.
 *
 * The message names the permission because these are exposed to authenticated
 * users of a system they already have an account in: telling an operator exactly
 * which capability they lack is a support call avoided, and reveals nothing they
 * could not learn from the interface.
 */
export function requirePermission(role: UserRole, permission: Permission): void {
  if (!can(role, permission)) {
    throw forbiddenError(`Your role does not allow ${permission.replace(':', ' ')}.`);
  }
}

/**
 * How much of the tenant's data a role may see.
 *
 * `ALL` — every record in the organisation.
 * `ASSIGNED` — only records assigned to this user (a technician's own jobs).
 * `OWN` — only records the user is the subject of (a customer's own requests).
 *
 * This is the second half of authorisation and the half that must be applied in
 * the query, not after it: filtering in the database is what makes over-fetching
 * impossible rather than merely unlikely.
 */
export const DATA_SCOPES = ['ALL', 'ASSIGNED', 'OWN'] as const;
export type DataScope = (typeof DATA_SCOPES)[number];

const ROLE_SCOPES = {
  ADMIN: 'ALL',
  MANAGER: 'ALL',
  TECHNICIAN: 'ASSIGNED',
  CUSTOMER: 'OWN',
} as const satisfies Record<UserRole, DataScope>;

export function scopeForRole(role: UserRole): DataScope {
  return ROLE_SCOPES[role];
}

/**
 * Where each role lands after signing in.
 *
 * Roles see different products built from the same data — a technician's home is
 * today's work, a manager's is the queue — so there is no shared dashboard to
 * send everyone to. Kept beside the permission tables so the two cannot disagree.
 *
 * Every destination here is also a navigation item the role can see. That is checked
 * by a test, because a home route the role cannot reach means signing in lands on a
 * 404 — a bad first thirty seconds and an awkward one to debug.
 */
export const ROLE_HOME = {
  ADMIN: '/dashboard',
  MANAGER: '/dispatch',
  TECHNICIAN: '/my-work',
  CUSTOMER: '/requests',
} as const satisfies Record<UserRole, string>;

export function homeFor(role: UserRole): string {
  return ROLE_HOME[role];
}

/** Human labels for the interface. Descriptions state what the role is *for*. */
export const ROLE_META = {
  ADMIN: {
    label: 'Administrator',
    description: 'Manages people, security and configuration for the organisation.',
  },
  MANAGER: {
    label: 'Dispatch manager',
    description: 'Triages requests, runs the queue and assigns work to technicians.',
  },
  TECHNICIAN: {
    label: 'Technician',
    description: 'Works assigned jobs in the field, online or offline.',
  },
  CUSTOMER: {
    label: 'Customer',
    description: 'Raises requests and follows their progress.',
  },
} as const satisfies Record<UserRole, { label: string; description: string }>;
