import { prisma } from '../db';
import { logger } from '../logger';

/**
 * Account lockout.
 *
 * The durable half of our brute-force defence. The Redis limiter in
 * `../security/rate-limit` is faster and cheaper, but it is a cache: flush it, restart
 * it, or lose it to a network partition and every counter it held is gone. This one is
 * two columns on `User`, so it survives all of that — which is exactly why the sign-in
 * and two-factor limiters are allowed to fail open when Redis is missing.
 *
 * The counter deliberately covers **both** factors. A failed six-digit code increments
 * it just as a wrong password does, because otherwise an attacker holding a stolen
 * password gets unlimited attempts at the second factor, and the second factor stops
 * meaning anything. For the same reason the counter is cleared only when a sign-in
 * completes in full — see {@link recordSuccessfulLogin}.
 */

/**
 * Failures tolerated before the account is locked.
 *
 * Eight, not three. A locked account is a support call and a technician stuck outside
 * a job, and people genuinely do fumble a password several times — especially on a
 * phone keyboard in the rain, which is the actual operating environment here. Eight is
 * still far below what guessing a real password needs, and the per-account rate limiter
 * has already slowed an automated attacker to a crawl long before this trips.
 */
export const LOCKOUT_THRESHOLD = 8;

/**
 * How long a lock lasts.
 *
 * A timed lock rather than one needing an administrator to clear it. Permanent locks
 * turn a trivially mountable attack — send eight wrong passwords for a known address —
 * into a denial of service against a named user, and they make the support queue the
 * attacker's payload.
 */
export const LOCKOUT_DURATION_SECONDS = 15 * 60;

/** The two `User` columns this module reasons about. */
export type LockoutState = {
  readonly failedLoginAttempts: number;
  readonly lockedUntil: Date | null;
};

export function isLocked(state: LockoutState, now: Date): boolean {
  return state.lockedUntil !== null && state.lockedUntil.getTime() > now.getTime();
}

/** Seconds until the lock lifts; 0 when not locked. Never negative, never fractional. */
export function lockoutRetryAfterSeconds(state: LockoutState, now: Date): number {
  if (state.lockedUntil === null) return 0;
  const remainingMs = state.lockedUntil.getTime() - now.getTime();
  return remainingMs <= 0 ? 0 : Math.ceil(remainingMs / 1000);
}

/** Failures left before the next lock. Clamped, since the threshold can be lowered later. */
export function attemptsRemaining(state: LockoutState): number {
  return Math.max(0, LOCKOUT_THRESHOLD - state.failedLoginAttempts);
}

export type FailedAttemptOutcome = {
  /** The count this attempt reached — the count that tripped the lock, when it did. */
  readonly attempts: number;
  readonly locked: boolean;
  readonly lockedUntil: Date | null;
  readonly retryAfterSeconds: number;
};

const NO_LOCK: FailedAttemptOutcome = {
  attempts: 0,
  locked: false,
  lockedUntil: null,
  retryAfterSeconds: 0,
};

/**
 * Counts one failed credential attempt, locking the account if it reaches the threshold.
 *
 * The increment is delegated to PostgreSQL (`failedLoginAttempts: { increment: 1 }`)
 * rather than read-modify-written here. Concurrent attempts are the normal case for
 * an attacker — the whole point is parallelism — and a read-then-write would let ten
 * simultaneous guesses all read 7 and all write 8, so the counter would drift
 * arbitrarily far behind reality under exactly the load it exists to detect.
 *
 * The follow-up write that sets `lockedUntil` is not in a transaction with the
 * increment, and that is safe: if it fails, the attempt is still counted and the very
 * next failure locks the account. The interleaving that loses a lock cannot lose an
 * attempt.
 */
export async function recordFailedAttempt(
  userId: string,
  now = new Date(),
): Promise<FailedAttemptOutcome> {
  try {
    const incremented = await prisma.user.update({
      where: { id: userId },
      data: { failedLoginAttempts: { increment: 1 } },
      select: { failedLoginAttempts: true, lockedUntil: true },
    });

    if (incremented.failedLoginAttempts < LOCKOUT_THRESHOLD) {
      return {
        attempts: incremented.failedLoginAttempts,
        locked: false,
        lockedUntil: incremented.lockedUntil,
        retryAfterSeconds: lockoutRetryAfterSeconds(incremented, now),
      };
    }

    const lockedUntil = new Date(now.getTime() + LOCKOUT_DURATION_SECONDS * 1000);

    // The counter is reset as the lock is applied, so each lock cycle starts from a
    // full allowance. Leaving it at the threshold would mean the first failure after
    // the lock expired locked the account again immediately — a lifetime total of
    // eight mistakes would amount to a permanent lock, which is not what a fifteen
    // minute lock is supposed to be.
    await prisma.user.update({
      where: { id: userId },
      data: { lockedUntil, failedLoginAttempts: 0 },
      select: { id: true },
    });

    logger.warn('account locked', {
      userId,
      attempts: incremented.failedLoginAttempts,
      lockedUntil: lockedUntil.toISOString(),
    });

    return {
      attempts: incremented.failedLoginAttempts,
      locked: true,
      lockedUntil,
      retryAfterSeconds: LOCKOUT_DURATION_SECONDS,
    };
  } catch (cause) {
    // The row disappeared between the credential lookup and here. The caller is about
    // to answer "invalid credentials" regardless, so losing the count is not worth
    // turning into a 500.
    logger.warn('failed attempt not recorded', { userId, err: cause });
    return NO_LOCK;
  }
}

/**
 * Clears the counter and stamps the sign-in. Call only once **every** factor has passed.
 *
 * Clearing it after the password alone would hand anyone with a stolen password an
 * unlimited budget of second-factor guesses, one reset per password submission. So the
 * counter deliberately stays warm through the two-factor challenge and is only wiped
 * when the session is fully elevated.
 */
export async function recordSuccessfulLogin(userId: string, now = new Date()): Promise<void> {
  await prisma.user.update({
    where: { id: userId },
    data: { failedLoginAttempts: 0, lockedUntil: null, lastLoginAt: now },
    select: { id: true },
  });
}

/**
 * Lifts a lock without a sign-in.
 *
 * Two callers. An administrator unlocking someone who called the office, and the
 * completion of a password reset — a user who has just proved control of their mailbox
 * and chosen a new password has answered the question the lock was asking, and making
 * them wait out the remaining minutes afterwards would be pure friction with no
 * security behind it.
 */
export async function unlockAccount(userId: string): Promise<void> {
  await prisma.user.update({
    where: { id: userId },
    data: { failedLoginAttempts: 0, lockedUntil: null },
    select: { id: true },
  });
}
