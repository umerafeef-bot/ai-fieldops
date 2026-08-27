import { describe, expect, it } from 'vitest';
import {
  MAX_USER_AGENT_LENGTH,
  SESSION_ABSOLUTE_TTL_SECONDS,
  SESSION_IDLE_TTL_SECONDS,
  SESSION_TOUCH_INTERVAL_SECONDS,
  type SessionFacts,
  classifySession,
  idleSeconds,
  sessionExpiryFrom,
  sessionMaxAgeSeconds,
  shouldTouchSession,
  truncateForStorage,
} from './session-policy';

const NOW = new Date('2026-08-27T12:00:00.000Z');

function facts(overrides: Partial<SessionFacts> = {}): SessionFacts {
  return {
    expiresAt: new Date(NOW.getTime() + 60_000),
    lastUsedAt: new Date(NOW.getTime() - 60_000),
    revokedAt: null,
    userStatus: 'ACTIVE',
    ...overrides,
  };
}

function secondsBefore(seconds: number): Date {
  return new Date(NOW.getTime() - seconds * 1000);
}

describe('classifySession', () => {
  it('accepts a healthy session', () => {
    expect(classifySession(facts(), NOW)).toBeNull();
  });

  it('rejects a revoked session', () => {
    expect(classifySession(facts({ revokedAt: secondsBefore(5) }), NOW)).toBe('revoked');
  });

  it('reports revocation ahead of expiry', () => {
    // Both are true here. Revocation is the decision somebody made, so that is the
    // reason an operator should see in the log.
    const both = facts({ revokedAt: secondsBefore(10), expiresAt: secondsBefore(5) });
    expect(classifySession(both, NOW)).toBe('revoked');
  });

  it('treats the expiry instant as already expired', () => {
    expect(classifySession(facts({ expiresAt: NOW }), NOW)).toBe('expired');
    expect(classifySession(facts({ expiresAt: new Date(NOW.getTime() + 1) }), NOW)).toBeNull();
  });

  it('rejects a session idle past the window', () => {
    const idle = facts({ lastUsedAt: secondsBefore(SESSION_IDLE_TTL_SECONDS + 1) });
    expect(classifySession(idle, NOW)).toBe('idle');
  });

  it('accepts a session idle exactly to the window', () => {
    // The boundary belongs to the user, not the clock.
    const edge = facts({ lastUsedAt: secondsBefore(SESSION_IDLE_TTL_SECONDS) });
    expect(classifySession(edge, NOW)).toBeNull();
  });

  it('rejects every non-active account status', () => {
    for (const status of ['INVITED', 'SUSPENDED', 'DEACTIVATED'] as const) {
      expect(classifySession(facts({ userStatus: status }), NOW)).toBe('user-inactive');
    }
  });

  it('rejects a suspended account holding an otherwise valid session', () => {
    // The property that makes "suspend this user" immediate rather than eventual.
    const suspended = facts({
      userStatus: 'SUSPENDED',
      expiresAt: new Date(NOW.getTime() + SESSION_ABSOLUTE_TTL_SECONDS * 1000),
      lastUsedAt: NOW,
    });
    expect(classifySession(suspended, NOW)).toBe('user-inactive');
  });

  it('does not treat a future lastUsedAt as idle', () => {
    // Clock skew between application servers should not sign people out.
    expect(classifySession(facts({ lastUsedAt: new Date(NOW.getTime() + 30_000) }), NOW)).toBeNull();
  });
});

describe('shouldTouchSession', () => {
  it('skips the write for a session used moments ago', () => {
    expect(shouldTouchSession(secondsBefore(1), NOW)).toBe(false);
    expect(shouldTouchSession(NOW, NOW)).toBe(false);
  });

  it('writes once the interval has passed', () => {
    expect(shouldTouchSession(secondsBefore(SESSION_TOUCH_INTERVAL_SECONDS), NOW)).toBe(true);
    expect(shouldTouchSession(secondsBefore(SESSION_TOUCH_INTERVAL_SECONDS + 1), NOW)).toBe(true);
  });

  it('leaves the idle window far more precision than it needs', () => {
    // Sanity check on the ratio: the touch interval must be a rounding error against
    // the idle window, or the granularity saving costs real accuracy.
    expect(SESSION_TOUCH_INTERVAL_SECONDS * 1000).toBeLessThan(SESSION_IDLE_TTL_SECONDS);
  });
});

describe('idleSeconds', () => {
  it('measures elapsed seconds', () => {
    expect(idleSeconds(secondsBefore(90), NOW)).toBe(90);
  });

  it('clamps negative elapsed time to zero', () => {
    expect(idleSeconds(new Date(NOW.getTime() + 5_000), NOW)).toBe(0);
  });
});

describe('sessionExpiryFrom', () => {
  it('sets the deadline one absolute TTL ahead', () => {
    expect(sessionExpiryFrom(NOW).getTime() - NOW.getTime()).toBe(
      SESSION_ABSOLUTE_TTL_SECONDS * 1000,
    );
  });

  it('keeps the idle window shorter than the absolute one', () => {
    // If these ever crossed, the idle rule would be dead code and the design comment
    // in session-policy.ts would be a lie.
    expect(SESSION_IDLE_TTL_SECONDS).toBeLessThan(SESSION_ABSOLUTE_TTL_SECONDS);
  });
});

describe('sessionMaxAgeSeconds', () => {
  it('derives the remaining lifetime', () => {
    expect(sessionMaxAgeSeconds(new Date(NOW.getTime() + 3_600_000), NOW)).toBe(3600);
  });

  it('never returns a negative Max-Age', () => {
    // A negative Max-Age is a same-request cookie deletion — the difference between
    // "already expired" and "delete this now" is not one to leave to the browser.
    expect(sessionMaxAgeSeconds(secondsBefore(10), NOW)).toBe(0);
  });

  it('floors partial seconds rather than rounding up', () => {
    expect(sessionMaxAgeSeconds(new Date(NOW.getTime() + 1_999), NOW)).toBe(1);
  });

  it('matches the absolute TTL for a session issued now', () => {
    expect(sessionMaxAgeSeconds(sessionExpiryFrom(NOW), NOW)).toBe(SESSION_ABSOLUTE_TTL_SECONDS);
  });
});

describe('truncateForStorage', () => {
  it('passes short values through', () => {
    expect(truncateForStorage('Mozilla/5.0', MAX_USER_AGENT_LENGTH)).toBe('Mozilla/5.0');
  });

  it('bounds a hostile header', () => {
    const result = truncateForStorage('x'.repeat(10_000), MAX_USER_AGENT_LENGTH);
    expect(result).toHaveLength(MAX_USER_AGENT_LENGTH);
  });

  it('normalises absent and blank input to null', () => {
    expect(truncateForStorage(null, 10)).toBeNull();
    expect(truncateForStorage(undefined, 10)).toBeNull();
    expect(truncateForStorage('   ', 10)).toBeNull();
  });

  it('trims before measuring', () => {
    expect(truncateForStorage('  Chrome  ', 10)).toBe('Chrome');
  });
});
