// @vitest-environment node
//
// Node, not jsdom: this module reaches `env/server` through `../redis`, which refuses
// to load where a `window` exists.

import { describe, expect, it } from 'vitest';
import {
  type CounterStore,
  RATE_LIMITS,
  checkRateLimit,
  enforceRateLimit,
  rateLimitKey,
} from './rate-limit';

/**
 * An in-memory stand-in for the three Redis commands the limiter uses.
 *
 * Written by hand rather than mocked, which is the payoff of the `CounterStore` port:
 * the tests drive the same code path production does, including the expiry handling,
 * with no Redis and no module interception. `expire` and `vanish` reproduce the two
 * awkward states — a counter that lost its TTL, and a key that disappeared between
 * commands — that are otherwise a race condition nobody can reproduce on purpose.
 */
function createStore(): CounterStore & {
  readonly ttlOf: (key: string) => number;
  readonly countOf: (key: string) => number;
  readonly dropTtl: (key: string) => void;
  readonly vanish: (key: string) => void;
  readonly calls: string[];
} {
  const counts = new Map<string, number>();
  const ttls = new Map<string, number>();
  const calls: string[] = [];

  return {
    calls,
    incr(key) {
      calls.push('incr');
      const next = (counts.get(key) ?? 0) + 1;
      counts.set(key, next);
      return Promise.resolve(next);
    },
    pexpire(key, milliseconds) {
      calls.push('pexpire');
      ttls.set(key, milliseconds);
      return Promise.resolve(1);
    },
    pttl(key) {
      calls.push('pttl');
      if (!counts.has(key)) return Promise.resolve(-2);
      return Promise.resolve(ttls.get(key) ?? -1);
    },
    ttlOf: (key) => ttls.get(key) ?? -1,
    countOf: (key) => counts.get(key) ?? 0,
    dropTtl: (key) => ttls.delete(key),
    vanish: (key) => {
      counts.delete(key);
      ttls.delete(key);
    },
  };
}

const failingStore: CounterStore = {
  incr: () => Promise.reject(new Error('connection reset')),
  pexpire: () => Promise.reject(new Error('connection reset')),
  pttl: () => Promise.reject(new Error('connection reset')),
};

describe('RATE_LIMITS', () => {
  it('gives every policy a usable limit and window', () => {
    for (const [scope, policy] of Object.entries(RATE_LIMITS)) {
      expect(policy.limit, scope).toBeGreaterThanOrEqual(1);
      expect(policy.windowSeconds, scope).toBeGreaterThan(0);
      expect(Number.isInteger(policy.limit), scope).toBe(true);
    }
  });

  it('only fails open where the database-backed lockout is the real control', () => {
    // The pairing is the whole argument for `allow`, so it is asserted rather than
    // left as a comment: if someone adds a fail-open limiter to a flow with no
    // lockout behind it, this list stops matching and the test says so.
    const failOpen = Object.entries(RATE_LIMITS)
      .filter(([, policy]) => policy.onUnavailable === 'allow')
      .map(([scope]) => scope)
      .sort();

    expect(failOpen).toEqual([
      'auth:recovery-code',
      'auth:sign-in:account',
      'auth:sign-in:ip',
      'auth:two-factor',
    ]);
  });

  it('keeps the per-address limit looser than the per-account limit', () => {
    // A shared depot NAT puts many legitimate technicians on one address; the account
    // limiter is the one that should bite first.
    expect(RATE_LIMITS['auth:sign-in:ip'].limit).toBeGreaterThan(
      RATE_LIMITS['auth:sign-in:account'].limit,
    );
  });
});

describe('rateLimitKey', () => {
  it('namespaces by scope and does not contain the identifier', () => {
    const key = rateLimitKey('auth:sign-in:account', 'tech@example.com');

    expect(key.startsWith('rl:auth:sign-in:account:')).toBe(true);
    expect(key).not.toContain('tech@example.com');
    expect(key).not.toContain('example');
  });

  it('treats case and surrounding whitespace as the same identifier', () => {
    // Otherwise `Tech@Example.com ` gets its own fresh allowance, and the limiter is
    // bypassed by pressing shift.
    const canonical = rateLimitKey('auth:sign-in:account', 'tech@example.com');

    expect(rateLimitKey('auth:sign-in:account', 'TECH@EXAMPLE.COM')).toBe(canonical);
    expect(rateLimitKey('auth:sign-in:account', '  tech@example.com  ')).toBe(canonical);
  });

  it('separates identical identifiers used in different scopes', () => {
    expect(rateLimitKey('auth:sign-in:account', 'a@b.c')).not.toBe(
      rateLimitKey('auth:password-reset', 'a@b.c'),
    );
  });

  it('separates different identifiers in the same scope', () => {
    expect(rateLimitKey('auth:two-factor', 'user-1')).not.toBe(
      rateLimitKey('auth:two-factor', 'user-2'),
    );
  });
});

describe('checkRateLimit', () => {
  it('allows exactly the limit and refuses the next attempt', async () => {
    const store = createStore();
    const { limit } = RATE_LIMITS['auth:password-reset'];

    for (let attempt = 1; attempt <= limit; attempt += 1) {
      const result = await checkRateLimit('auth:password-reset', 'a@b.c', { store });
      expect(result.allowed, `attempt ${String(attempt)}`).toBe(true);
      expect(result.remaining).toBe(limit - attempt);
      expect(result.retryAfterSeconds).toBe(0);
      expect(result.degraded).toBe(false);
    }

    const refused = await checkRateLimit('auth:password-reset', 'a@b.c', { store });
    expect(refused.allowed).toBe(false);
    expect(refused.remaining).toBe(0);
    expect(refused.limit).toBe(limit);
    expect(refused.degraded).toBe(false);
  });

  it('arms the expiry on the first attempt only', async () => {
    const store = createStore();
    const key = rateLimitKey('auth:two-factor', 'user-1');

    await checkRateLimit('auth:two-factor', 'user-1', { store });
    expect(store.ttlOf(key)).toBe(RATE_LIMITS['auth:two-factor'].windowSeconds * 1000);
    expect(store.calls).toEqual(['incr', 'pexpire']);

    // A window that re-arms on every attempt would never elapse while an attacker
    // keeps trying — the counter would be permanent, not periodic.
    await checkRateLimit('auth:two-factor', 'user-1', { store });
    expect(store.calls).toEqual(['incr', 'pexpire', 'incr']);
  });

  it('costs one round trip while under the limit', async () => {
    const store = createStore();
    await checkRateLimit('auth:sign-in:ip', '203.0.113.7', { store });
    store.calls.length = 0;

    await checkRateLimit('auth:sign-in:ip', '203.0.113.7', { store });

    expect(store.calls).toEqual(['incr']);
  });

  it('reports the remaining window as the retry delay', async () => {
    const store = createStore();
    const { limit, windowSeconds } = RATE_LIMITS['auth:two-factor'];

    for (let attempt = 0; attempt <= limit; attempt += 1) {
      await checkRateLimit('auth:two-factor', 'user-1', { store });
    }

    const refused = await checkRateLimit('auth:two-factor', 'user-1', { store });
    expect(refused.allowed).toBe(false);
    expect(refused.retryAfterSeconds).toBe(windowSeconds);
  });

  it('never reports a retry delay below one second', async () => {
    const store = createStore();
    const key = rateLimitKey('auth:two-factor', 'user-1');
    const { limit } = RATE_LIMITS['auth:two-factor'];

    for (let attempt = 0; attempt <= limit; attempt += 1) {
      await checkRateLimit('auth:two-factor', 'user-1', { store });
    }

    // 300ms left: rounding this down to 0 would tell the client to retry immediately,
    // and it would spin.
    await store.pexpire(key, 300);
    const refused = await checkRateLimit('auth:two-factor', 'user-1', { store });

    expect(refused.retryAfterSeconds).toBe(1);
  });

  it('re-arms a counter that lost its expiry', async () => {
    const store = createStore();
    const key = rateLimitKey('auth:password-reset', 'a@b.c');
    const { limit, windowSeconds } = RATE_LIMITS['auth:password-reset'];

    for (let attempt = 0; attempt <= limit; attempt += 1) {
      await checkRateLimit('auth:password-reset', 'a@b.c', { store });
    }

    // The state a crashed PEXPIRE leaves behind: a counter above the limit with no
    // TTL. Without recovery this address could never sign in again.
    store.dropTtl(key);
    const refused = await checkRateLimit('auth:password-reset', 'a@b.c', { store });

    expect(refused.allowed).toBe(false);
    expect(refused.retryAfterSeconds).toBe(windowSeconds);
    expect(store.ttlOf(key)).toBe(windowSeconds * 1000);
  });

  it('starts a fresh window once the key expires', async () => {
    const store = createStore();
    const key = rateLimitKey('auth:password-reset', 'a@b.c');
    const { limit } = RATE_LIMITS['auth:password-reset'];

    for (let attempt = 0; attempt < limit; attempt += 1) {
      await checkRateLimit('auth:password-reset', 'a@b.c', { store });
    }
    expect((await checkRateLimit('auth:password-reset', 'a@b.c', { store })).allowed).toBe(false);

    store.vanish(key);
    const afterWindow = await checkRateLimit('auth:password-reset', 'a@b.c', { store });

    expect(afterWindow.allowed).toBe(true);
    expect(afterWindow.remaining).toBe(limit - 1);
  });

  it('counts identifiers independently', async () => {
    const store = createStore();
    const { limit } = RATE_LIMITS['auth:sign-in:account'];

    for (let attempt = 0; attempt <= limit; attempt += 1) {
      await checkRateLimit('auth:sign-in:account', 'victim@example.com', { store });
    }

    expect((await checkRateLimit('auth:sign-in:account', 'victim@example.com', { store })).allowed).toBe(
      false,
    );
    // One account exhausting its allowance must not lock out everybody else — that
    // would be a denial-of-service anyone could trigger with a known address.
    expect((await checkRateLimit('auth:sign-in:account', 'other@example.com', { store })).allowed).toBe(
      true,
    );
  });

  describe('when Redis is unreachable', () => {
    it('allows the flows the account lockout also protects', async () => {
      const result = await checkRateLimit('auth:sign-in:account', 'a@b.c', { store: null });

      expect(result.allowed).toBe(true);
      expect(result.degraded).toBe(true);
      expect(result.retryAfterSeconds).toBe(0);
    });

    it('refuses the flows it is the only control for', async () => {
      const result = await checkRateLimit('auth:password-reset', 'a@b.c', { store: null });

      expect(result.allowed).toBe(false);
      expect(result.degraded).toBe(true);
      expect(result.retryAfterSeconds).toBe(RATE_LIMITS['auth:password-reset'].windowSeconds);
    });

    it('treats a command that throws the same as no Redis at all', async () => {
      // A connection that drops mid-command must degrade, not surface as a 500 from
      // inside a sign-in.
      const allowed = await checkRateLimit('auth:two-factor', 'user-1', { store: failingStore });
      expect(allowed).toMatchObject({ allowed: true, degraded: true });

      const denied = await checkRateLimit('auth:password-reset', 'a@b.c', { store: failingStore });
      expect(denied).toMatchObject({ allowed: false, degraded: true });
    });
  });
});

describe('enforceRateLimit', () => {
  it('returns the result while under the limit', async () => {
    const store = createStore();
    const result = await enforceRateLimit('auth:two-factor', 'user-1', { store });

    expect(result.allowed).toBe(true);
  });

  it('throws a 429 carrying the retry delay', async () => {
    const store = createStore();
    const { limit, windowSeconds } = RATE_LIMITS['auth:two-factor'];

    for (let attempt = 0; attempt <= limit; attempt += 1) {
      await checkRateLimit('auth:two-factor', 'user-1', { store });
    }

    await expect(enforceRateLimit('auth:two-factor', 'user-1', { store })).rejects.toMatchObject({
      code: 'RATE_LIMITED',
      httpStatus: 429,
      retryAfterSeconds: windowSeconds,
    });
  });

  it('does not throw for a degraded fail-open policy', async () => {
    await expect(
      enforceRateLimit('auth:sign-in:account', 'a@b.c', { store: null }),
    ).resolves.toMatchObject({ degraded: true });
  });
});
