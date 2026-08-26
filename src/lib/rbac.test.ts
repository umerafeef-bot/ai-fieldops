import type { UserRole } from '@prisma/client';
import { describe, expect, it } from 'vitest';
import { AppError } from './errors';
import {
  DATA_SCOPES,
  PERMISSIONS,
  ROLE_HOME,
  ROLE_META,
  can,
  canAll,
  canAny,
  homeFor,
  permissionsFor,
  requirePermission,
  scopeForRole,
  type Permission,
} from './rbac';

/**
 * Authorisation is the one part of the system where a silent mistake is a breach
 * rather than a bug, so these tests assert the shape of the whole table rather than
 * spot-checking a few pairs. Several of them exist specifically to fail loudly if a
 * future role or permission is added without a decision being made about it.
 */
const ROLES = Object.keys(ROLE_META) as UserRole[];

describe('permission catalogue', () => {
  it('lists four roles and nothing else', () => {
    expect(ROLES).toHaveLength(4);
    expect(ROLES).toEqual(expect.arrayContaining(['ADMIN', 'MANAGER', 'TECHNICIAN', 'CUSTOMER']));
  });

  it('names every permission `resource:action`, with no duplicates', () => {
    for (const permission of PERMISSIONS) {
      expect(permission).toMatch(/^[a-z]+(?::[a-z]+){1,2}$/);
    }
    expect(new Set(PERMISSIONS).size).toBe(PERMISSIONS.length);
  });

  it('grants no permission that is not in the catalogue, and none twice', () => {
    const catalogue = new Set<string>(PERMISSIONS);
    for (const role of ROLES) {
      const granted = permissionsFor(role);
      for (const permission of granted) {
        expect(catalogue.has(permission)).toBe(true);
      }
      expect(new Set(granted).size).toBe(granted.length);
    }
  });

  it('leaves no permission granted to nobody', () => {
    // An orphaned permission is either a missing grant or dead code. Either way it
    // should be noticed while it is still cheap to fix.
    const granted = new Set(ROLES.flatMap((role) => [...permissionsFor(role)]));
    const orphans = PERMISSIONS.filter((permission) => !granted.has(permission));
    expect(orphans).toEqual([]);
  });

  it('keeps `can` in step with the table it is derived from', () => {
    for (const role of ROLES) {
      const granted = new Set<Permission>(permissionsFor(role));
      for (const permission of PERMISSIONS) {
        expect(can(role, permission)).toBe(granted.has(permission));
      }
    }
  });
});

describe('role boundaries', () => {
  it('reserves field execution for technicians', () => {
    // Deliberate: a manager who needs work moved reassigns it, so job history stays
    // an accurate account of who actually did the work.
    for (const permission of ['job:accept', 'job:progress', 'job:complete'] as const) {
      expect(can('TECHNICIAN', permission)).toBe(true);
      for (const role of ROLES.filter((r) => r !== 'TECHNICIAN')) {
        expect(can(role, permission)).toBe(false);
      }
    }
  });

  it('keeps administration away from everyone but administrators', () => {
    for (const permission of [
      'user:create',
      'user:deactivate',
      'security:manage',
      'audit:read',
      'ai:configure',
    ] as const) {
      expect(can('ADMIN', permission)).toBe(true);
      for (const role of ROLES.filter((r) => r !== 'ADMIN')) {
        expect(can(role, permission)).toBe(false);
      }
    }
  });

  it('gives customers no view of other people or of the queue', () => {
    for (const permission of [
      'customer:read',
      'technician:read',
      'queue:read',
      'analytics:read',
      'job:assign',
    ] as const) {
      expect(can('CUSTOMER', permission)).toBe(false);
    }
    // What they do get: raise, track and rate their own work.
    expect(canAll('CUSTOMER', ['request:create', 'request:read', 'feedback:create'])).toBe(true);
  });

  it('does not let an administrator dispatch work, only read it', () => {
    // Separation of duties: administration configures the system, it does not run
    // the day. Removing this line is a policy change, not a refactor.
    expect(can('ADMIN', 'job:assign')).toBe(false);
    expect(can('ADMIN', 'queue:manage')).toBe(false);
    expect(can('ADMIN', 'job:read')).toBe(true);
  });

  it('gives every role the shared baseline', () => {
    for (const role of ROLES) {
      expect(canAll(role, ['notification:read', 'device:register'])).toBe(true);
    }
  });
});

describe('canAny and canAll', () => {
  it('treats an empty list the way the quantifiers do', () => {
    // Vacuous truth, stated in a test so nobody has to guess: "any of nothing" is
    // false and "all of nothing" is true. Call sites depend on both.
    expect(canAny('ADMIN', [])).toBe(false);
    expect(canAll('CUSTOMER', [])).toBe(true);
  });

  it('is an or and an and', () => {
    expect(canAny('CUSTOMER', ['security:manage', 'request:create'])).toBe(true);
    expect(canAll('CUSTOMER', ['security:manage', 'request:create'])).toBe(false);
  });
});

describe('requirePermission', () => {
  it('passes silently when the role holds the permission', () => {
    expect(() => requirePermission('MANAGER', 'queue:manage')).not.toThrow();
  });

  it('throws a 403 that names the action without naming the internals', () => {
    let thrown: unknown;
    try {
      requirePermission('CUSTOMER', 'security:manage');
    } catch (error) {
      thrown = error;
    }

    expect(AppError.is(thrown)).toBe(true);
    const error = thrown as AppError;
    expect(error.httpStatus).toBe(403);
    expect(error.code).toBe('FORBIDDEN');
    expect(error.expose).toBe(true);
    expect(error.message).toContain('security manage');
    // The message is shown to a person. It must not read like a stack trace.
    expect(error.message).not.toMatch(/PERMISSION|ROLE_PERMISSIONS|undefined/);
  });
});

describe('data scope', () => {
  it('assigns one of the declared scopes to every role', () => {
    for (const role of ROLES) {
      expect(DATA_SCOPES).toContain(scopeForRole(role));
    }
  });

  it('narrows the scope for roles that must only see their own rows', () => {
    expect(scopeForRole('ADMIN')).toBe('ALL');
    expect(scopeForRole('MANAGER')).toBe('ALL');
    expect(scopeForRole('TECHNICIAN')).toBe('ASSIGNED');
    expect(scopeForRole('CUSTOMER')).toBe('OWN');
  });
});

describe('role home and labels', () => {
  it('sends each role to a distinct absolute path', () => {
    const homes = ROLES.map(homeFor);
    expect(new Set(homes).size).toBe(homes.length);
    for (const home of homes) {
      expect(home.startsWith('/')).toBe(true);
      expect(home.endsWith('/')).toBe(false);
    }
    expect(ROLE_HOME.TECHNICIAN).toBe('/my-work');
  });

  it('labels and explains every role, since the user menu shows both', () => {
    for (const role of ROLES) {
      const meta = ROLE_META[role];
      expect(meta.label.length).toBeGreaterThan(3);
      expect(meta.description.endsWith('.')).toBe(true);
      // The label is what a person calls the role, so it is never the enum.
      expect(meta.label).not.toBe(role);
    }
  });
});
