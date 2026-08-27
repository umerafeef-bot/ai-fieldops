import { hashToken } from '../auth/tokens';
import { rateLimitError } from '../errors';
import { logger } from '../logger';
import { tryGetRedis } from '../redis';

/**
 * Rate limiting.
 *
 * A fixed-window counter in Redis: `INCR` a per-window key, set its expiry on first
 * use, refuse once it passes the limit. One round trip on the common path.
 *
 * The known weakness of a fixed window is the boundary — a caller can spend a full
 * allowance at the end of one window and another at the start of the next, so the
 * true worst case is twice the limit across a narrow straddle. A sliding window over
 * a sorted set removes that, at the cost of member bookkeeping, compensating writes
 * on rejection, and code whose correctness is much harder to see. For throttling
 * credential attempts the trade is clearly worth taking: twenty password guesses in
 * fifteen minutes instead of ten is no more useful to an attacker than ten, and the
 * account lockout in `../auth/lockout` is a second, independent barrier that does not
 * care how the window is shaped.
 *
 * Identifiers are hashed into the key. Redis would otherwise hold a plain list of the
 * email addresses currently attempting to sign in, which is user data sitting in a
 * cache that is rarely treated as a database. Hashing does not stop somebody with
 * Redis access from confirming an address they already suspect, but it does stop the
 * keyspace from reading as a directory.
 */

export type RateLimitPolicy = {
  readonly limit: number;
  readonly windowSeconds: number;
  /**
   * What to do when Redis cannot be reached.
   *
   * This is a policy decision per limiter, not a global one, because the two wrong
   * answers fail in opposite directions. Denying every sign-in during a Redis
   * outage takes the whole organisation offline — a self-inflicted outage, in a tool
   * technicians depend on in the field. Allowing password-reset emails without a
   * limiter turns our SMTP relay into someone's spam cannon.
   *
   * So: `allow` where a durable database-backed control already covers the risk, and
   * `deny` where the limiter is the only control. Every degraded decision is logged.
   */
  readonly onUnavailable: 'allow' | 'deny';
};

/**
 * Every limiter in the system, named by what it protects.
 *
 * `allow` on the sign-in and two-factor limiters is safe specifically because
 * `failedLoginAttempts` and `lockedUntil` live in PostgreSQL and are incremented on
 * every failed attempt of either factor. Those two limiters are throughput control;
 * the lockout is the security boundary.
 *
 * `deny` on the mail-sending limiters, which have no such backstop.
 */
export const RATE_LIMITS = {
  /** Per account. The one that actually resists guessing a single password. */
  'auth:sign-in:account': { limit: 10, windowSeconds: 900, onUnavailable: 'allow' },
  /**
   * Per source address, deliberately looser: it exists to blunt a spray across many
   * accounts, and a shared depot NAT can legitimately put a dozen technicians behind
   * one address.
   */
  'auth:sign-in:ip': { limit: 40, windowSeconds: 900, onUnavailable: 'allow' },
  /** Six digits is a million-code space; unlimited attempts would make it a formality. */
  'auth:two-factor': { limit: 10, windowSeconds: 300, onUnavailable: 'allow' },
  'auth:recovery-code': { limit: 10, windowSeconds: 900, onUnavailable: 'allow' },
  'auth:password-reset': { limit: 5, windowSeconds: 3600, onUnavailable: 'deny' },
  'auth:email-verification': { limit: 5, windowSeconds: 3600, onUnavailable: 'deny' },
  'auth:two-factor-enrol': { limit: 10, windowSeconds: 900, onUnavailable: 'deny' },
} as const satisfies Record<string, RateLimitPolicy>;

export type RateLimitScope = keyof typeof RATE_LIMITS;

export type RateLimitResult = {
  readonly allowed: boolean;
  readonly limit: number;
  readonly remaining: number;
  /** Zero when allowed. Always at least 1 when refused, so a client never busy-loops. */
  readonly retryAfterSeconds: number;
  /** True when the decision was made without Redis, per the policy's `onUnavailable`. */
  readonly degraded: boolean;
};

/**
 * The Redis surface this module uses, and the seam its tests substitute.
 *
 * Three commands, named structurally rather than by importing ioredis's client type.
 * That keeps the unit tests free of a Redis server without resorting to module
 * mocking, and it documents exactly how much of Redis this feature depends on.
 */
export type CounterStore = {
  incr(key: string): Promise<number>;
  pexpire(key: string, milliseconds: number): Promise<unknown>;
  pttl(key: string): Promise<number>;
};

/** Namespaced so `redis-cli --scan --pattern 'rl:*'` shows exactly the limiter keys. */
export function rateLimitKey(scope: string, identifier: string): string {
  return `rl:${scope}:${hashToken(identifier.trim().toLowerCase()).slice(0, 32)}`;
}

async function resolveStore(): Promise<CounterStore | null> {
  const redis = await tryGetRedis();
  if (!redis) return null;

  // Adapted explicitly rather than passing the client through. ioredis's command
  // signatures are heavily overloaded, and three one-line arrows are cheaper than
  // depending on how those overloads happen to resolve.
  return {
    incr: (key) => redis.incr(key),
    pexpire: (key, milliseconds) => redis.pexpire(key, milliseconds),
    pttl: (key) => redis.pttl(key),
  };
}

function degradedResult(policy: RateLimitPolicy): RateLimitResult {
  const allowed = policy.onUnavailable === 'allow';
  return {
    allowed,
    limit: policy.limit,
    remaining: allowed ? policy.limit : 0,
    retryAfterSeconds: allowed ? 0 : policy.windowSeconds,
    degraded: true,
  };
}

/**
 * Records an attempt and reports whether it is permitted.
 *
 * Pass `store: null` to force the degraded path (which is how the tests exercise it);
 * omit it to use Redis.
 */
export async function checkRateLimit(
  scope: RateLimitScope,
  identifier: string,
  options: { readonly store?: CounterStore | null } = {},
): Promise<RateLimitResult> {
  const policy: RateLimitPolicy = RATE_LIMITS[scope];
  const store = options.store === undefined ? await resolveStore() : options.store;

  if (!store) {
    logger.warn('rate limiter unavailable', {
      scope,
      decision: policy.onUnavailable,
      dependency: 'redis',
    });
    return degradedResult(policy);
  }

  const key = rateLimitKey(scope, identifier);
  const windowMs = policy.windowSeconds * 1000;

  try {
    const count = await store.incr(key);

    if (count === 1) {
      // First attempt in this window: arm the expiry. A counter without a TTL never
      // resets, which is a permanent lockout rather than a rate limit.
      await store.pexpire(key, windowMs);
    }

    if (count <= policy.limit) {
      return {
        allowed: true,
        limit: policy.limit,
        remaining: policy.limit - count,
        retryAfterSeconds: 0,
        degraded: false,
      };
    }

    let ttlMs = await store.pttl(key);
    if (ttlMs < 0) {
      // -1 is a key with no expiry (a PEXPIRE that never landed), -2 a key that
      // expired between our two commands. Re-arming is the safe reading of both:
      // erring towards a window that resets beats one that cannot.
      await store.pexpire(key, windowMs);
      ttlMs = windowMs;
    }

    return {
      allowed: false,
      limit: policy.limit,
      remaining: 0,
      retryAfterSeconds: Math.max(1, Math.ceil(ttlMs / 1000)),
      degraded: false,
    };
  } catch (cause) {
    // A command that times out mid-flight is the same situation as no Redis at all,
    // and must not become a 500 from inside a sign-in.
    logger.warn('rate limiter failed', { scope, err: cause, dependency: 'redis' });
    return degradedResult(policy);
  }
}

/**
 * As {@link checkRateLimit}, but throws the 429 for you.
 *
 * The form route handlers use, so that forgetting to check the boolean is not
 * something a route can do.
 */
export async function enforceRateLimit(
  scope: RateLimitScope,
  identifier: string,
  options: { readonly store?: CounterStore | null } = {},
): Promise<RateLimitResult> {
  const result = await checkRateLimit(scope, identifier, options);
  if (!result.allowed) throw rateLimitError(result.retryAfterSeconds);
  return result;
}
