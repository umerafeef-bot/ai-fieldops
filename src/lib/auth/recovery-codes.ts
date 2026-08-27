import { randomBytes } from 'node:crypto';
import { hashToken } from './tokens';

/**
 * Single-use recovery codes — the way back in when a phone is lost.
 *
 * Without these, enabling 2FA on a field-service tool means a technician who drops
 * their phone on site is locked out until an administrator intervenes. That is the
 * reason 2FA adoption stalls in operational software, so recovery codes are part of
 * the feature, not an extra.
 *
 * Sizing, since it determines whether the storage hash may be fast:
 *
 *   30-character alphabet, 16 characters → 30^16 ≈ 4.3 × 10^23 ≈ 78 bits.
 *
 * 78 bits puts an offline attack against a stolen hash out of reach, which is what
 * makes a single SHA-256 the right choice here rather than scrypt. Had these been
 * eight characters (~39 bits), a fast hash would have been a real weakness — the
 * entropy is doing the work, so it is stated rather than assumed.
 */

/**
 * Ten codes. Enough to survive several incidents without the user deciding the list
 * is too long to store safely, which is when people photograph it and lose the
 * benefit entirely.
 */
export const RECOVERY_CODE_COUNT = 10;

export const RECOVERY_CODE_LENGTH = 16;

/** Displayed and accepted in groups of four, which is the width people can copy accurately. */
export const RECOVERY_CODE_GROUP_SIZE = 4;

/**
 * Thirty characters: digits 2–9 and lowercase a–z without `i`, `l`, `o` or `u`.
 *
 * `0`/`o`, `1`/`l`/`i` are the transcription errors people actually make when
 * copying a code off a screen onto paper and back. Excluding both members of each
 * pair is better than trying to repair the confusion on input, because a fold like
 * `0 → o` would quietly accept a code the user never held. `u` is dropped so the
 * generator cannot produce an unfortunate word.
 */
export const RECOVERY_CODE_ALPHABET = '23456789abcdefghjkmnpqrstvwxyz';

/** 256 mod 30 = 16, so bytes ≥ 240 must be discarded rather than folded. */
const REJECTION_CEILING =
  Math.floor(256 / RECOVERY_CODE_ALPHABET.length) * RECOVERY_CODE_ALPHABET.length;

/**
 * Draws `count` uniformly distributed characters.
 *
 * Rejection sampling rather than `byte % 30`. The modulo shortcut is subtly biased —
 * with a 30-character alphabet the first sixteen characters would come up roughly
 * 6.7% more often than the rest, which shaves entropy off every code for no reason
 * beyond saving four lines.
 */
function randomCharacters(count: number): string {
  let output = '';

  while (output.length < count) {
    // Over-draw: with ~6% of bytes rejected, requesting exactly what remains would
    // usually need another round trip to the CSPRNG.
    for (const byte of randomBytes(count * 2)) {
      if (byte >= REJECTION_CEILING) continue;
      output += RECOVERY_CODE_ALPHABET[byte % RECOVERY_CODE_ALPHABET.length];
      if (output.length === count) break;
    }
  }

  return output;
}

/** Inserts the display separators: `abcd-efgh-jkmn-pqrs`. */
export function formatRecoveryCode(unformatted: string): string {
  const groups: string[] = [];
  for (let index = 0; index < unformatted.length; index += RECOVERY_CODE_GROUP_SIZE) {
    groups.push(unformatted.slice(index, index + RECOVERY_CODE_GROUP_SIZE));
  }
  return groups.join('-');
}

/** One formatted recovery code. */
export function generateRecoveryCode(): string {
  return formatRecoveryCode(randomCharacters(RECOVERY_CODE_LENGTH));
}

/** A fresh set. Generating replaces the previous set wholesale — never partially. */
export function generateRecoveryCodes(count = RECOVERY_CODE_COUNT): readonly string[] {
  return Array.from({ length: count }, () => generateRecoveryCode());
}

/**
 * Reduces user input to canonical form before hashing or comparing.
 *
 * People retype these from paper, so separators, stray spaces and capitals are all
 * expected. Normalising means `ABCD EFGH-JKMN pqrs` matches the stored hash of
 * `abcdefghjkmnpqrs`, which is the same code as far as the user is concerned.
 */
export function normalizeRecoveryCode(input: string): string {
  return input.replace(/[\s-]+/g, '').toLowerCase();
}

/**
 * Whether input could be a recovery code at all.
 *
 * Used to reject obvious rubbish before a database round trip. It is not an
 * authorisation check — a well-formed code is still only valid if its hash matches
 * an unused row.
 */
export function isWellFormedRecoveryCode(input: string): boolean {
  const normalized = normalizeRecoveryCode(input);
  if (normalized.length !== RECOVERY_CODE_LENGTH) return false;

  for (const char of normalized) {
    if (!RECOVERY_CODE_ALPHABET.includes(char)) return false;
  }
  return true;
}

/**
 * Hashes a code for storage or comparison.
 *
 * Always normalises first, so the same function serves both writing a new set and
 * checking a submission. Two code paths that had to remember to normalise
 * identically would eventually stop doing so.
 */
export function hashRecoveryCode(input: string): string {
  return hashToken(normalizeRecoveryCode(input));
}
