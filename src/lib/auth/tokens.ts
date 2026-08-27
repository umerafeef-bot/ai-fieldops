import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';

/**
 * Unkeyed token handling: generation, hashing at rest, and safe comparison.
 *
 * Deliberately separate from `./crypto`, which derives keys from AUTH_SECRET.
 * Nothing in this module needs a secret, so keeping it here means session tokens,
 * verification tokens and recovery codes can all be hashed by modules that never
 * import server configuration — a narrower blast radius, and testable without a
 * Node-only environment.
 */

/**
 * A URL-safe random token.
 *
 * 32 bytes = 256 bits, which is generous on purpose. Session and reset tokens are
 * the credentials that travel in cookies and email links, and the cost of a wide
 * margin is a few extra characters.
 */
export function generateToken(byteLength = 32): string {
  return randomBytes(byteLength).toString('base64url');
}

/**
 * Hashes a high-entropy token for storage.
 *
 * A single SHA-256 pass, deliberately — not scrypt. This looks inconsistent beside
 * `password.ts` and is not: slow hashing exists to make guessing a low-entropy
 * human-chosen secret expensive. Every value passed here is either CSPRNG output or
 * a recovery code with ~78 bits of entropy, so there is nothing worth guessing, and
 * a slow KDF would add latency to every authenticated request for no gain.
 *
 * Hashing at rest still matters: a database disclosure yields no usable session
 * cookies and no live password-reset links.
 */
export function hashToken(rawToken: string): string {
  return createHash('sha256').update(rawToken, 'utf8').digest('base64url');
}

/**
 * Compares two strings without leaking their relationship through timing.
 *
 * Both sides are hashed to a fixed 32 bytes first. That is not belt-and-braces:
 * `timingSafeEqual` throws when lengths differ, so comparing raw user input would
 * either throw or need a length guard — and either path leaks the length. Hashing
 * normalises it away.
 */
export function constantTimeEquals(a: string, b: string): boolean {
  const digestA = createHash('sha256').update(a, 'utf8').digest();
  const digestB = createHash('sha256').update(b, 'utf8').digest();
  return timingSafeEqual(digestA, digestB);
}
