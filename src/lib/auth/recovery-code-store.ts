import { prisma } from '../db';
import {
  RECOVERY_CODE_COUNT,
  generateRecoveryCodes,
  hashRecoveryCode,
  isWellFormedRecoveryCode,
} from './recovery-codes';

/**
 * Storage for recovery codes.
 *
 * Split from `./recovery-codes` — generation, formatting and hashing are pure and
 * testable without a database; this half is the persistence, and keeping the two apart
 * is what let the entropy argument in that module be verified by unit tests.
 *
 * Server-only: reaches `env/server` through `../db`.
 */

/**
 * Replaces a user's entire set, returning the plaintext codes once.
 *
 * Wholesale replacement, never a top-up. A partial refresh would leave the user holding
 * two printouts with no way to tell which codes are still live, and "regenerate" exists
 * precisely for the case where the old list may have been seen by someone else — so any
 * survivor of the previous set would defeat the point.
 *
 * The delete and the inserts share a transaction: a failure between them would leave an
 * account with 2FA enabled and no way back in.
 */
export async function replaceRecoveryCodes(
  userId: string,
  count = RECOVERY_CODE_COUNT,
): Promise<readonly string[]> {
  const codes = generateRecoveryCodes(count);

  await prisma.$transaction([
    prisma.recoveryCode.deleteMany({ where: { userId } }),
    prisma.recoveryCode.createMany({
      data: codes.map((code) => ({ userId, codeHash: hashRecoveryCode(code) })),
    }),
  ]);

  return codes;
}

/** Discards every code, used when 2FA is switched off. */
export async function deleteRecoveryCodes(userId: string): Promise<void> {
  await prisma.recoveryCode.deleteMany({ where: { userId } });
}

/** How many are left, for the "3 remaining — regenerate" prompt. Uses `[userId, usedAt]`. */
export async function countUnusedRecoveryCodes(userId: string): Promise<number> {
  return await prisma.recoveryCode.count({ where: { userId, usedAt: null } });
}

export type RecoveryCodeConsumption =
  | { readonly status: 'ok'; readonly remaining: number }
  | { readonly status: 'rejected' };

/**
 * Spends a recovery code, exactly once.
 *
 * Like session tokens, codes are looked up by hash — there is no "fetch the user's codes
 * and compare" path, so a submitted code either hashes to an unused row or it does not.
 * The claim is a single conditional update rather than a read followed by a write:
 * without that, two simultaneous submissions of the same code would both find it unused
 * and both succeed, which turns a single-use credential into a reusable one.
 *
 * `userId` is in the predicate as well as the hash. A hash collision is not the concern;
 * a bug that passed the wrong user's code is, and this makes that fail closed.
 */
export async function consumeRecoveryCode(
  userId: string,
  submitted: string,
  now = new Date(),
): Promise<RecoveryCodeConsumption> {
  // Cheap shape check first, so malformed input costs no database round trip.
  if (!isWellFormedRecoveryCode(submitted)) return { status: 'rejected' };

  const claimed = await prisma.recoveryCode.updateMany({
    where: { userId, codeHash: hashRecoveryCode(submitted), usedAt: null },
    data: { usedAt: now },
  });

  if (claimed.count !== 1) return { status: 'rejected' };

  return { status: 'ok', remaining: await countUnusedRecoveryCodes(userId) };
}
