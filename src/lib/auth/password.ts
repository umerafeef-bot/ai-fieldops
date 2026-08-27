import { randomBytes, scrypt as scryptCallback, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import { PASSWORD_MAX_LENGTH, passwordSchema } from './password-policy';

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
 * Defined in `./password-policy`, which has no Node dependencies so the forms can apply
 * the same rules client-side, and re-exported here so server code has one import for
 * "everything about passwords". Two of the names are also imported above, because a
 * re-export creates no local binding and this module validates against them itself.
 */
export {
  PASSWORD_MAX_LENGTH,
  PASSWORD_MIN_LENGTH,
  type PasswordRequirement,
  passwordRequirements,
  passwordSchema,
} from './password-policy';

function encode(buffer: Buffer): string {
  return buffer.toString('base64url');
}

async function derive(password: string, salt: Buffer, N: number, r: number, p: number): Promise<Buffer> {
  const normalized = password.normalize('NFC');

  // eslint-disable-next-line @typescript-eslint/no-unsafe-call, @typescript-eslint/no-explicit-any
  return (await (scrypt as any)(normalized, salt, KEY_LENGTH, {
    N,
    r,
    p,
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
  const hash = await derive(parsed.data, salt, PARAMS.N, PARAMS.r, PARAMS.p);

  return [ALGORITHM, PARAMS.N, PARAMS.r, PARAMS.p, encode(salt), encode(hash)].join('$');
}

type ParsedHash = {
  readonly N: number;
  readonly r: number;
  readonly p: number;
  readonly salt: Buffer;
  readonly hash: Buffer;
};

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

  if (128 * N * r > MAX_MEMORY) return null;

  try {
    const salt = Buffer.from(rawSalt ?? '', 'base64url');
    const hash = Buffer.from(rawHash ?? '', 'base64url');
    if (salt.length === 0 || hash.length === 0) return null;
    return { N, r, p, salt, hash };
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

  const candidate = await derive(password, parsed.salt, parsed.N, parsed.r, parsed.p);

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
    parsed.N < PARAMS.N || parsed.r < PARAMS.r || parsed.p < PARAMS.p
  );
}

/** Current parameters, exposed for diagnostics and tests. */
export const passwordHashingParameters = Object.freeze({ algorithm: ALGORITHM, ...PARAMS });
