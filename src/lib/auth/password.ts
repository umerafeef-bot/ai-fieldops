import { randomBytes, scrypt as scryptCallback, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import { z } from 'zod';

const scrypt = promisify(scryptCallback);

/**
 * Password hashing built on Node's built-in scrypt.
 *
 * Why scrypt from `node:crypto` rather than Argon2id or bcrypt:
 *  - It is memory-hard, which is the property that makes GPU cracking expensive.
 *  - It ships with Node, so there is no native module to compile. Native
 *    postinstall builds are the most common cause of a broken `npm install`,
 *    especially on Windows, and this project must install cleanly first time.
 *  - bcrypt silently truncates at 72 bytes, which is a genuine correctness bug
 *    with passphrases.
 *
 * Argon2id remains the stronger primitive. The stored format below is versioned
 * and self-describing precisely so a migration is possible without invalidating
 * anyone's password: `needsRehash` reports when a stored hash predates the
 * current parameters, and the login path can upgrade it transparently.
 *
 * Stored format:  scrypt$<N>$<r>$<p>$<salt-base64url>$<hash-base64url>
 */

const ALGORITHM = 'scrypt';

/** ~32 MiB and roughly 100 ms per hash on commodity hardware in 2026. */
const PARAMS = { N: 32768, r: 8, p: 1 } as const;
const KEY_LENGTH = 64;
const SALT_LENGTH = 16;

/** scrypt needs ~128·N·r bytes; Node's 32 MiB default would reject these params. */
const MAX_MEMORY = 96 * 1024 * 1024;

/**
 * Password policy.
 *
 * Follows NIST SP 800-63B: length is what matters, and mandatory composition
 * rules ("must contain a symbol") measurably push people toward predictable
 * substitutions. So: a real minimum length, no composition theatre, and an
 * upper bound.
 *
 * The 200-character ceiling is a denial-of-service control, not a security
 * theatre limit — every submitted password costs ~100 ms of deliberate CPU work,
 * so unbounded input is a cheap way to exhaust the server.
 */
export const PASSWORD_MIN_LENGTH = 12;
export const PASSWORD_MAX_LENGTH = 200;

/**
 * Rejected outright regardless of length. Deliberately short: a token blocklist
 * is worth having, but pretending a hardcoded list is real breach-corpus
 * checking would be dishonest. Wiring up a Have-I-Been-Pwned range query is
 * tracked for Day 2.
 */
const OBVIOUSLY_WEAK = new Set([
  'password',
  'password1',
  'password123',
  'passw0rd',
  '123456789012',
  'qwertyuiop',
  'administrator',
  'letmein12345',
  'aifieldops',
  'fieldops123',
]);

export const passwordSchema = z
  .string()
  .min(PASSWORD_MIN_LENGTH, `must be at least ${PASSWORD_MIN_LENGTH} characters`)
  .max(PASSWORD_MAX_LENGTH, `must be at most ${PASSWORD_MAX_LENGTH} characters`)
  .refine((value) => value.trim().length >= PASSWORD_MIN_LENGTH, {
    message: 'cannot be mostly whitespace',
  })
  .refine((value) => !OBVIOUSLY_WEAK.has(value.toLowerCase()), {
    message: 'is too common — choose something less predictable',
  });

function encode(buffer: Buffer): string {
  return buffer.toString('base64url');
}

async function derive(password: string, salt: Buffer, params: typeof PARAMS): Promise<Buffer> {
  // Normalising to NFC means a password typed with composed vs decomposed
  // accents verifies consistently across operating systems.
  const normalized = password.normalize('NFC');

  return (await scrypt(normalized, salt, KEY_LENGTH, {
    N: params.N,
    r: params.r,
    p: params.p,
    maxmem: MAX_MEMORY,
  })) as Buffer;
}

/** Hashes a password for storage. Throws if it violates the policy. */
export async function hashPassword(password: string): Promise<string> {
  const parsed = passwordSchema.safeParse(password);
  if (!parsed.success) {
    throw new Error(`Refusing to hash an unacceptable password: ${parsed.error.issues[0]?.message ?? 'invalid'}`);
  }

  const salt = randomBytes(SALT_LENGTH);
  const hash = await derive(parsed.data, salt, PARAMS);

  return [ALGORITHM, PARAMS.N, PARAMS.r, PARAMS.p, encode(salt), encode(hash)].join('$');
}

type ParsedHash = { params: typeof PARAMS; salt: Buffer; hash: Buffer };

function parseStored(stored: string): ParsedHash | null {
  const parts = stored.split('$');
  if (parts.length !== 6) return null;

  const [algorithm, rawN, rawR, rawP, rawSalt, rawHash] = parts;
  if (algorithm !== ALGORITHM) return null;

  const N = Number(rawN);
  const r = Number(rawR);
  const p = Number(rawP);
  if (!Number.isInteger(N) || !Number.isInteger(r) || !Number.isInteger(p)) return null;
  if (N <= 1 || r < 1 || p < 1) return null;

  // Guard against a hostile stored value demanding absurd memory.
  if (128 * N * r > MAX_MEMORY) return null;

  try {
    const salt = Buffer.from(rawSalt ?? '', 'base64url');
    const hash = Buffer.from(rawHash ?? '', 'base64url');
    if (salt.length === 0 || hash.length === 0) return null;
    return { params: { N, r, p }, salt, hash };
  } catch {
    return null;
  }
}

/**
 * Verifies a password against a stored hash.
 *
 * Returns false rather than throwing on a malformed stored value: a corrupt row
 * must read as "authentication failed", never as an unhandled error that could
 * reveal account state or crash the login route.
 */
export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  // Reject over-long input before spending CPU on it.
  if (password.length > PASSWORD_MAX_LENGTH) return false;

  const parsed = parseStored(stored);
  if (!parsed) return false;

  const candidate = await derive(password, parsed.salt, parsed.params);

  // Length must match before timingSafeEqual, which throws on differing lengths.
  if (candidate.length !== parsed.hash.length) return false;

  return timingSafeEqual(candidate, parsed.hash);
}

/**
 * True when a stored hash was produced with weaker parameters than current
 * policy. Call after a successful login to upgrade the hash in place.
 */
export function needsRehash(stored: string): boolean {
  const parsed = parseStored(stored);
  if (!parsed) return true;

  return (
    parsed.params.N < PARAMS.N || parsed.params.r < PARAMS.r || parsed.params.p < PARAMS.p
  );
}

/** Current parameters, exposed for diagnostics and tests. */
export const passwordHashingParameters = Object.freeze({ algorithm: ALGORITHM, ...PARAMS });
