// @vitest-environment node
//
// Node, not jsdom: this module reaches `env/server` through `../db`.

import { describe, expect, it } from 'vitest';
import type { Viewer } from '../auth/viewer';
import { AUDIT_ACTIONS, SYSTEM_ACTOR, actorFromViewer, redactForAudit } from './audit';

// `writeAuditLog` itself is one Prisma insert wrapped in a catch; it needs a live
// database to test honestly and belongs in an integration test. What is unit-testable —
// and what actually protects us — is the redaction that stands between application
// objects and a permanent table.

describe('AUDIT_ACTIONS', () => {
  it('has no duplicates', () => {
    expect(new Set(AUDIT_ACTIONS).size).toBe(AUDIT_ACTIONS.length);
  });

  it('names every action in the same dotted, lower-case form', () => {
    // Consistency is the whole reason this list is closed: `action` is indexed and
    // queried by prefix, and two spellings of one event split the history silently.
    for (const action of AUDIT_ACTIONS) {
      expect(action, action).toMatch(/^[a-z][a-z0-9_]*(\.[a-z][a-z0-9_]*)+$/);
    }
  });

  it('groups the authentication actions under one prefix', () => {
    const authActions = AUDIT_ACTIONS.filter((action) => action.startsWith('auth.'));
    // Must have at least the core auth actions, but AI workflow actions
    // also exist under the 'ai.' prefix and are not expected here.
    expect(authActions.length).toBeGreaterThanOrEqual(16);
    for (const action of authActions) {
      expect(action).toMatch(/^auth\./);
    }
  });

  it('records the events an incident review would ask for', () => {
    // Not exhaustive — a reminder of the minimum. A sign-in system that cannot say who
    // got in, who was refused, and who changed a credential is not auditable.
    for (const required of [
      'auth.sign_in.succeeded',
      'auth.sign_in.failed',
      'auth.account.locked',
      'auth.password.changed',
      'auth.two_factor.disabled',
      'auth.recovery_code.used',
    ] as const) {
      expect(AUDIT_ACTIONS).toContain(required);
    }
  });
});

describe('redactForAudit', () => {
  it('returns undefined for nothing to record', () => {
    // Not null: a nullable Json column needs Prisma.JsonNull to hold a JSON null, and
    // "not recorded" is what we actually mean.
    expect(redactForAudit(undefined)).toBeUndefined();
    expect(redactForAudit(null)).toBeUndefined();
  });

  it('passes ordinary values through', () => {
    expect(redactForAudit({ status: 'ASSIGNED', priority: 'URGENT' })).toEqual({
      status: 'ASSIGNED',
      priority: 'URGENT',
    });
    expect(redactForAudit(['a', 'b'])).toEqual(['a', 'b']);
    expect(redactForAudit(42)).toBe(42);
    expect(redactForAudit(false)).toBe(false);
  });

  it('removes credentials by key name', () => {
    const result = redactForAudit({
      email: 'lena@northwind.test',
      passwordHash: '$scrypt$abc',
      twoFactorSecret: 'JBSWY3DPEHPK3PXP',
      sessionId: 'sess_123',
      recoveryCode: 'abcd-efgh-jkmn-pqrs',
      apiKey: 'sk-live-1',
    });

    expect(result).toEqual({
      email: 'lena@northwind.test',
      passwordHash: '[redacted]',
      twoFactorSecret: '[redacted]',
      sessionId: '[redacted]',
      recoveryCode: '[redacted]',
      apiKey: '[redacted]',
    });
  });

  it('removes credentials nested inside a snapshot', () => {
    // The realistic mistake is `after: userRecord`, where the hash is two levels down.
    const result = redactForAudit({ user: { name: 'Lena', passwordHash: '$scrypt$abc' } });

    expect(JSON.stringify(result)).not.toContain('$scrypt$abc');
  });

  it('never lets a whole user record leak its hash', () => {
    const userRow = {
      id: 'user_tech_lena',
      email: 'lena@northwind.test',
      passwordHash: '$scrypt$16384$8$1$deadbeef',
      twoFactorSecret: 'gAAAAAB',
      failedLoginAttempts: 2,
    };

    const serialised = JSON.stringify(redactForAudit(userRow));

    expect(serialised).not.toContain('deadbeef');
    expect(serialised).not.toContain('gAAAAAB');
    expect(serialised).toContain('user_tech_lena');
  });

  it('converts dates to strings so the column is stable JSON', () => {
    const result = redactForAudit({ scheduledFor: new Date('2026-08-27T09:30:00.000Z') });

    expect(result).toEqual({ scheduledFor: '2026-08-27T09:30:00.000Z' });
  });

  it('drops undefined members', () => {
    // JSON has no undefined; leaving them in would make the stored shape depend on
    // whether a field was absent or explicitly unset.
    expect(redactForAudit({ kept: 1, dropped: undefined })).toEqual({ kept: 1 });
  });

  it('bounds a large payload rather than committing it to permanent storage', () => {
    const result = redactForAudit({ note: 'x'.repeat(10_000) });

    expect(JSON.stringify(result).length).toBeLessThan(10_000);
    expect(JSON.stringify(result)).toContain('truncated');
  });

  it('survives a self-referencing object', () => {
    // Prisma results are trees, but a hand-built `after` can easily carry a parent
    // pointer, and a throw here would be a throw inside a completed operation.
    const cyclic: Record<string, unknown> = { id: 'job_1' };
    cyclic.parent = cyclic;

    const result = redactForAudit(cyclic);

    expect(result).toBeDefined();
    expect(JSON.stringify(result)).toContain('max depth');
  });

  it('produces something JSON.stringify accepts', () => {
    // The contract with Prisma: whatever comes back must be storable as-is.
    const result = redactForAudit({
      nested: { list: [1, 'two', new Date('2026-01-01T00:00:00.000Z')] },
      big: 10n,
    });

    expect(() => JSON.stringify(result)).not.toThrow();
  });
});

describe('actorFromViewer', () => {
  const viewer: Viewer = {
    id: 'user_manager',
    name: 'Ravi Sharma',
    email: 'manager@northwind.test',
    role: 'MANAGER',
    organizationId: 'org_northwind',
    organizationName: 'Northwind Facilities',
  };

  it('records a label that survives the account being deleted', () => {
    // `actorUser` is onDelete: SetNull, so this string is the only lasting answer to
    // "who did this".
    expect(actorFromViewer(viewer)).toEqual({
      userId: 'user_manager',
      role: 'MANAGER',
      label: 'Ravi Sharma <manager@northwind.test>',
    });
  });
});

describe('SYSTEM_ACTOR', () => {
  it('says the system acted, rather than leaving the actor blank', () => {
    // Distinguishes "a queue worker did this" from "we failed to record who did this".
    expect(SYSTEM_ACTOR.label).toBe('system');
    expect(SYSTEM_ACTOR.userId).toBeNull();
  });
});
