import {
  createCipheriv,
  createDecipheriv,
  hkdfSync,
  randomBytes,
} from 'node:crypto';
import { serverEnv } from '../env/server';

/**
 * Keyed cryptography — the parts that need AUTH_SECRET.
 *
 * Keys are derived per purpose with HKDF, never used raw. That containment is the
 * point: reusing one secret across unrelated primitives turns a single exposure
 * into a total compromise, so the key that encrypts a TOTP secret is mathematically
 * unrelated to any other key the application derives.
 *
 * Unkeyed token hashing lives in `./tokens`, which needs no configuration.
 *
 * This module is server-only by construction — importing `env/server` throws if it
 * is ever pulled into a browser bundle.
 */

/**
 * Fixed, non-secret salt. HKDF's salt need not be secret; it needs to be distinct
 * per application, so two systems that accidentally share a secret do not also
 * share derived keys. Versioned so a rotation can be deliberate rather than an
 * accident that invalidates every stored ciphertext.
 */
const HKDF_SALT = 'ai-fieldops/hkdf/v1';

const KEY_LENGTH = 32;

/**
 * Purposes are constants rather than caller-supplied strings: a typo'd purpose
 * silently derives a different key, which surfaces much later as "everyone's 2FA
 * secret is corrupt".
 */
export const KEY_PURPOSE = {
  totpSecret: 'totp-secret-encryption',
} as const;

export type KeyPurpose = (typeof KEY_PURPOSE)[keyof typeof KEY_PURPOSE];

/** HKDF is fast, but this runs on every 2FA verification. Derive once. */
const keyCache = new Map<string, Buffer>();

function deriveKey(purpose: KeyPurpose): Buffer {
  const cached = keyCache.get(purpose);
  if (cached) return cached;

  const key = Buffer.from(
    hkdfSync('sha256', serverEnv.AUTH_SECRET, HKDF_SALT, purpose, KEY_LENGTH),
  );
  keyCache.set(purpose, key);
  return key;
}

/**
 * A TOTP shared secret cannot be hashed — verification must recompute the code from
 * the original value — so it is encrypted instead. AES-256-GCM rather than CBC
 * because GCM authenticates the ciphertext: a tampered row fails to decrypt rather
 * than decrypting to attacker-influenced bytes.
 */
const CIPHER = 'aes-256-gcm';
const IV_LENGTH = 12; // 96 bits, the GCM-recommended nonce size.
const TAG_LENGTH = 16;
const CIPHERTEXT_VERSION = 'v1';

/**
 * Bound into the GCM tag as additional authenticated data. It ties a ciphertext to
 * its intended use, so a value lifted from this column cannot be replayed into a
 * future column that shares the key derivation.
 */
const AAD = Buffer.from('ai-fieldops/totp-secret', 'utf8');

/**
 * Encrypts a secret for storage.
 *
 * Format: `v1.<iv>.<ciphertext>.<tag>`, all base64url. Self-describing and versioned
 * so a cipher or key change can be rolled out by reading both formats for a period,
 * rather than by a flag day that locks every user out of their second factor.
 */
export function encryptSecret(plaintext: string): string {
  const iv = randomBytes(IV_LENGTH);
  const cipher = createCipheriv(CIPHER, deriveKey(KEY_PURPOSE.totpSecret), iv);
  cipher.setAAD(AAD);

  const ciphertext = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();

  return [
    CIPHERTEXT_VERSION,
    iv.toString('base64url'),
    ciphertext.toString('base64url'),
    tag.toString('base64url'),
  ].join('.');
}

/**
 * Decrypts a stored secret, or returns null.
 *
 * Null rather than throwing, for the same reason `verifyPassword` returns false on a
 * malformed hash: the correct handling of "this value is unusable" is to treat the
 * second factor as unsatisfied, not to surface a 500 from inside a login route.
 */
export function decryptSecret(stored: string): string | null {
  const parts = stored.split('.');
  if (parts.length !== 4) return null;

  const [version, rawIv, rawCiphertext, rawTag] = parts;
  if (version !== CIPHERTEXT_VERSION) return null;

  try {
    const iv = Buffer.from(rawIv ?? '', 'base64url');
    const ciphertext = Buffer.from(rawCiphertext ?? '', 'base64url');
    const tag = Buffer.from(rawTag ?? '', 'base64url');

    if (iv.length !== IV_LENGTH || tag.length !== TAG_LENGTH || ciphertext.length === 0) {
      return null;
    }

    const decipher = createDecipheriv(CIPHER, deriveKey(KEY_PURPOSE.totpSecret), iv);
    decipher.setAAD(AAD);
    decipher.setAuthTag(tag);

    return Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString('utf8');
  } catch {
    // Wrong key, tampered ciphertext, or malformed base64 all land here.
    return null;
  }
}
