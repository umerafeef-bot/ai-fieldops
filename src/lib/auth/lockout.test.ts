// @vitest-environment node
//
// Node, not jsdom: this module reaches `env/server` through `../db`.

import { describe, expect, it } from 'vitest';
import {
  LOCKOUT_DURATION_SECONDS,
  LOCKOUT_THRESHOLD,
  type LockoutState,
  attemptsRemaining,
  isLocked,
  lockoutRetryAfterSeconds,
} from './lockout';

// Only the decision functions are covered here. The three writers are a single Prisma
// statement each and need a live database to say anything true about; they belong in an
// integration test against a real schema, not in a unit test with a mocked client that
// would only assert that the code calls the mock.

const NOW = new Date('2026-08-27T12:00:00.000Z');

function state(overrides: Partial<LockoutState> = {}): LockoutState {
  return { failedLoginAttempts: 0, lockedUntil: null, ...overrides };
}

function secondsFromNow(seconds: number): Date {
  return new Date(NOW.getTime() + seconds * 1000);
}

describe('lockout thresholds', () => {
  it('tolerates enough mistakes to be usable and few enough to be a control', () => {
    expect(LOCKOUT_THRESHOLD).toBeGreaterThanOrEqual(5);
    expect(LOCKOUT_THRESHOLD).toBeLessThanOrEqual(10);
  });

  it('lifts on its own, so the lock cannot be used as a denial of service', () => {
    expect(LOCKOUT_DURATION_SECONDS).toBeGreaterThan(0);
    expect(LOCKOUT_DURATION_SECONDS).toBeLessThanOrEqual(60 * 60);
  });
});

describe('isLocked', () => {
  it('is false for an account that has never been locked', () => {
    expect(isLocked(state(), NOW)).toBe(false);
  });

  it('is false while attempts accumulate below the threshold', () => {
    // Counting is not locking: `lockedUntil` is the only thing that bars entry.
    expect(isLocked(state({ failedLoginAttempts: LOCKOUT_THRESHOLD - 1 }), NOW)).toBe(false);
  });

  it('is true while the lock is in the future', () => {
    expect(isLocked(state({ lockedUntil: secondsFromNow(60) }), NOW)).toBe(true);
  });

  it('is false once the lock instant has arrived', () => {
    // The boundary is inclusive in the user's favour: at exactly `lockedUntil` the
    // fifteen minutes have been served.
    expect(isLocked(state({ lockedUntil: NOW }), NOW)).toBe(false);
  });

  it('is false for a lock that has elapsed', () => {
    expect(isLocked(state({ lockedUntil: secondsFromNow(-1) }), NOW)).toBe(false);
  });

  it('stays locked even after the counter was reset', () => {
    // This is the state `recordFailedAttempt` leaves behind when it locks an account,
    // and the pair has to be read correctly: attempts 0, but still barred.
    expect(isLocked(state({ failedLoginAttempts: 0, lockedUntil: secondsFromNow(900) }), NOW)).toBe(
      true,
    );
  });
});

describe('lockoutRetryAfterSeconds', () => {
  it('is zero when there is no lock', () => {
    expect(lockoutRetryAfterSeconds(state(), NOW)).toBe(0);
  });

  it('reports the seconds left', () => {
    expect(lockoutRetryAfterSeconds(state({ lockedUntil: secondsFromNow(300) }), NOW)).toBe(300);
  });

  it('rounds a part-second up', () => {
    // Rounding down would tell the client to retry at an instant that is still locked.
    const lockedUntil = new Date(NOW.getTime() + 1500);
    expect(lockoutRetryAfterSeconds(state({ lockedUntil }), NOW)).toBe(2);
  });

  it('never reports a negative delay', () => {
    expect(lockoutRetryAfterSeconds(state({ lockedUntil: secondsFromNow(-3600) }), NOW)).toBe(0);
  });

  it('agrees with isLocked at every boundary', () => {
    for (const offset of [-3600, -1, 0, 1, 900]) {
      const facts = state({ lockedUntil: secondsFromNow(offset) });
      expect(isLocked(facts, NOW), `offset ${String(offset)}`).toBe(
        lockoutRetryAfterSeconds(facts, NOW) > 0,
      );
    }
  });
});

describe('attemptsRemaining', () => {
  it('starts at the full threshold', () => {
    expect(attemptsRemaining(state())).toBe(LOCKOUT_THRESHOLD);
  });

  it('counts down', () => {
    expect(attemptsRemaining(state({ failedLoginAttempts: 3 }))).toBe(LOCKOUT_THRESHOLD - 3);
  });

  it('floors at zero rather than going negative', () => {
    // Reachable by lowering LOCKOUT_THRESHOLD while accounts hold higher counts.
    expect(attemptsRemaining(state({ failedLoginAttempts: LOCKOUT_THRESHOLD + 5 }))).toBe(0);
  });
});
