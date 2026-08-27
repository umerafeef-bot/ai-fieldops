import {
  MAX_IP_ADDRESS_LENGTH,
  MAX_USER_AGENT_LENGTH,
  truncateForStorage,
} from '../auth/session-policy';

/**
 * Facts about where a request came from, for session records, audit entries and
 * per-address rate limiting.
 *
 * **These values are hints, not identity.** `X-Forwarded-For` is a header, and any
 * client can put anything in it; it becomes trustworthy only when a reverse proxy we
 * control overwrites it, and only for the hop that proxy added. Nothing here is
 * therefore allowed to carry a security decision on its own:
 *
 * - The per-address rate limiter (`auth:sign-in:ip`) is best-effort by design. An
 *   attacker who rotates this header rotates their own bucket. That is acceptable
 *   because the per-account limiter and the database-backed lockout in
 *   `../auth/lockout` key on the account, which the attacker cannot vary while still
 *   attacking it.
 * - Session rows record the address for a human to read on the account security screen.
 *   A session is never authorised by its address.
 *
 * Values are validated and truncated before storage. An unvalidated header lands in
 * PostgreSQL, in the audit trail, and on a screen — so a 40KB `User-Agent` or an
 * `X-Forwarded-For` full of markup is untrusted input arriving by the back door.
 */

/** In order of preference. Both are set by the proxies this application deploys behind. */
const FORWARDED_FOR = 'x-forwarded-for';
const REAL_IP = 'x-real-ip';

/**
 * Reduces one candidate to a storable address, or rejects it.
 *
 * Exported for its tests: the parsing is small but every branch of it exists because
 * some real proxy emits that shape.
 */
export function normalizeIpCandidate(value: string): string | null {
  let candidate = value.trim();
  if (candidate.length === 0 || candidate.length > MAX_IP_ADDRESS_LENGTH) return null;

  // `[2001:db8::1]:443` — the bracketed form, with or without a port.
  const bracketed = /^\[([^\]]+)\](?::\d+)?$/.exec(candidate)?.[1];
  if (bracketed !== undefined) {
    candidate = bracketed;
  } else if (candidate.split(':').length === 2) {
    // Exactly one colon means IPv4 with a port. Two or more means IPv6, whose colons
    // are part of the address — splitting there would corrupt it.
    candidate = candidate.slice(0, candidate.indexOf(':'));
  }

  // Zone index (`fe80::1%eth0`): meaningful only on the machine that produced it.
  const zone = candidate.indexOf('%');
  if (zone !== -1) candidate = candidate.slice(0, zone);

  if (candidate.length === 0) return null;
  // Hex digits, dots and colons only. Rejects hostnames, `unknown` (which some proxies
  // send), and anything that could be mistaken for markup or an injection attempt.
  if (!/^[0-9a-fA-F:.]+$/.test(candidate)) return null;
  // Must actually look like an address rather than a bare number.
  if (!candidate.includes('.') && !candidate.includes(':')) return null;

  return candidate.toLowerCase();
}

/**
 * The client address, as far as it can be known.
 *
 * `X-Forwarded-For` is a chain, appended to by each hop: `client, proxy1, proxy2`. The
 * leftmost entry is the original client — and also the only entry the client itself
 * could have written. Taking it is right for identifying a user and wrong for trusting
 * one, which is the trade this module documents rather than hides.
 */
export function clientIpFrom(headers: Headers): string | null {
  const forwarded = headers.get(FORWARDED_FOR);
  if (forwarded !== null) {
    for (const hop of forwarded.split(',')) {
      const normalized = normalizeIpCandidate(hop);
      // Skip unusable hops rather than giving up: a chain beginning `unknown, 1.2.3.4`
      // is a real thing some proxies produce.
      if (normalized !== null) return normalized;
    }
  }

  const realIp = headers.get(REAL_IP);
  return realIp === null ? null : normalizeIpCandidate(realIp);
}

/** Truncated, never parsed. User-agent strings are for a human reading a device list. */
export function userAgentFrom(headers: Headers): string | null {
  return truncateForStorage(headers.get('user-agent'), MAX_USER_AGENT_LENGTH);
}

export type RequestActorInfo = {
  readonly ipAddress: string | null;
  readonly userAgent: string | null;
};

/** Both fields at once — the shape `createSession` and `writeAuditLog` both take. */
export function requestActorInfo(request: { readonly headers: Headers }): RequestActorInfo {
  return {
    ipAddress: clientIpFrom(request.headers),
    userAgent: userAgentFrom(request.headers),
  };
}

/**
 * The identifier the per-address rate limiter keys on.
 *
 * Falls back to a fixed string when the address is unknown, so those requests share one
 * bucket instead of bypassing the limiter entirely. That bucket is shared, which is
 * exactly why the fallback is a marker and not a guess: if it starts filling up, the
 * proxy configuration is wrong and the logs will show it.
 */
export function rateLimitIdentity(request: { readonly headers: Headers }): string {
  return clientIpFrom(request.headers) ?? 'unknown-address';
}
