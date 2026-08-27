import type { UserStatus } from '@prisma/client';

/**
 * Session lifetime policy.
 *
 * The rules about when a session is still good, expressed with no database and no
 * configuration, so they can be tested directly rather than through a mock. The
 * Prisma-facing store in `./session` reads its decisions from here.
 *
 * Two independent deadlines, because they defend against different things:
 *
 *   Absolute (`expiresAt`) — a hard ceiling set at sign-in and never extended. A
 *   stolen cookie stops working on a known date no matter how busy the thief keeps
 *   it. A purely sliding window has no such ceiling; an attacker with a live token
 *   can keep it alive forever.
 *
 *   Idle (`lastUsedAt`) — a shorter window since the last use, which is what
 *   catches the abandoned session on a shared depot tablet.
 *
 * Thirty days absolute is long, and deliberately so: a technician mid-shift with no
 * signal cannot re-authenticate, so an aggressive expiry in a field tool means lost
 * work rather than better security. The second factor and the idle window carry the
 * risk that a shorter absolute window would.
 */

/** 256 bits. The token is the entire secret guarding a session; nothing is saved by trimming it. */
export const SESSION_TOKEN_BYTES = 32;

export const SESSION_ABSOLUTE_TTL_SECONDS = 60 * 60 * 24 * 30;

export const SESSION_IDLE_TTL_SECONDS = 60 * 60 * 24 * 14;

/**
 * How stale `lastUsedAt` may get before a request writes it.
 *
 * Without a threshold, every authenticated request becomes a database write —
 * including the ones this application makes constantly, like queue polling and sync
 * checks. That is row churn and WAL traffic bought for nothing: a minute of
 * granularity against a fourteen-day window is far more precision than the idle
 * rule needs.
 */
export const SESSION_TOUCH_INTERVAL_SECONDS = 60;

/**
 * Client-supplied strings are recorded for the "signed-in devices" list, so they are
 * bounded before storage. A `User-Agent` header has no length limit a client is
 * obliged to respect.
 */
export const MAX_USER_AGENT_LENGTH = 512;
export const MAX_IP_ADDRESS_LENGTH = 64;

/**
 * Why a presented token was refused.
 *
 * Recorded for operators, never returned to the client. All five look identical from
 * outside — "you are signed out" — because distinguishing "no such session" from
 * "revoked" tells an attacker holding a stale token whether it was ever real.
 */
export type SessionRejection = 'unknown' | 'revoked' | 'expired' | 'idle' | 'user-inactive';

/** The facts a lifetime decision needs, and nothing else. */
export type SessionFacts = {
  readonly expiresAt: Date;
  readonly lastUsedAt: Date;
  readonly revokedAt: Date | null;
  readonly userStatus: UserStatus;
};

/**
 * Returns why the session is unusable, or null if it is still good.
 *
 * The order is not arbitrary. Revocation is checked first because it is a decision
 * somebody made — a sign-out, a password change, an administrator ending a session —
 * and that is the reason worth seeing in a log when it applies. Expiry and idleness
 * follow, most-final first. Account status is last: it is the one condition that can
 * be true of a session that is otherwise perfectly healthy, and reading
 * `user-inactive` in a log should mean exactly that.
 */
export function classifySession(facts: SessionFacts, now: Date): SessionRejection | null {
  if (facts.revokedAt !== null) return 'revoked';

  // `<=` so the stored deadline is the first instant at which the session is gone,
  // matching the cookie's Max-Age rather than trailing it by a millisecond.
  if (facts.expiresAt.getTime() <= now.getTime()) return 'expired';

  if (idleSeconds(facts.lastUsedAt, now) > SESSION_IDLE_TTL_SECONDS) return 'idle';

  // A suspended or deactivated account loses access immediately, without waiting for
  // its sessions to be revoked one by one — the status check is the backstop that
  // makes "deactivate this user" mean something even if a revocation write failed.
  if (facts.userStatus !== 'ACTIVE') return 'user-inactive';

  return null;
}

/** Seconds since last use. Negative values (clock skew) are clamped to zero. */
export function idleSeconds(lastUsedAt: Date, now: Date): number {
  return Math.max(0, (now.getTime() - lastUsedAt.getTime()) / 1000);
}

export function shouldTouchSession(lastUsedAt: Date, now: Date): boolean {
  return idleSeconds(lastUsedAt, now) >= SESSION_TOUCH_INTERVAL_SECONDS;
}

/** The absolute deadline for a session issued at `issuedAt`. */
export function sessionExpiryFrom(issuedAt: Date): Date {
  return new Date(issuedAt.getTime() + SESSION_ABSOLUTE_TTL_SECONDS * 1000);
}

/**
 * `Max-Age` for the cookie, derived from the stored deadline rather than restated.
 *
 * Deriving it means the browser drops the cookie at the same instant the row stops
 * validating. Two independently written constants would drift, and the failure mode
 * — a cookie the server rejects, presented on every request — looks to the user like
 * a sign-in loop with no error.
 */
export function sessionMaxAgeSeconds(expiresAt: Date, now: Date): number {
  return Math.max(0, Math.floor((expiresAt.getTime() - now.getTime()) / 1000));
}

/** Bounds a client-supplied string for storage, or returns null if it is absent or blank. */
export function truncateForStorage(value: string | null | undefined, maxLength: number): string | null {
  if (value === null || value === undefined) return null;
  const trimmed = value.trim();
  if (trimmed.length === 0) return null;
  return trimmed.length > maxLength ? trimmed.slice(0, maxLength) : trimmed;
}
