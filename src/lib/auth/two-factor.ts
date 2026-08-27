import { prisma } from '../db';
import { logger } from '../logger';
import { decryptSecret, encryptSecret } from './crypto';
import { consumeRecoveryCode, countUnusedRecoveryCodes } from './recovery-code-store';
import { generateRecoveryCodes, hashRecoveryCode, isWellFormedRecoveryCode } from './recovery-codes';
import { generateTotpSecret, totpAuthUri, verifyTotpCode } from './totp';

/**
 * The second factor, as an account-level feature.
 *
 * `./totp` computes codes and `./recovery-codes` generates codes; this module owns the
 * lifecycle — enrol, confirm, challenge, disable — and the three rules that make the
 * feature real rather than decorative:
 *
 * 1. A secret is not trusted until a code derived from it has been submitted, so a
 *    mis-scanned QR code cannot lock anyone out.
 * 2. Recovery codes are issued in the same transaction that enables 2FA, because
 *    enabling it without a way back in is the failure mode that makes people disable
 *    2FA across an organisation after the first lost phone.
 * 3. An accepted code cannot be accepted twice.
 *
 * Server-only: reaches `env/server` through `../db` and `./crypto`.
 */

/** Shown in the authenticator app's account list. */
export const TOTP_ISSUER = 'AI FieldOps';

export type TwoFactorEnrolment = {
  /** Base32, for manual entry when a camera is unavailable. */
  readonly secret: string;
  /** `otpauth://` URI, rendered as a QR code by the client. */
  readonly uri: string;
};

export type BeginEnrolmentResult =
  | { readonly status: 'ok'; readonly enrolment: TwoFactorEnrolment }
  /** Already on. Disabling first is deliberate — see below. */
  | { readonly status: 'rejected'; readonly reason: 'already-enabled' };

/**
 * Starts enrolment: mints a secret, stores it encrypted, leaves 2FA off.
 *
 * The pending secret sits in `twoFactorSecret` with `twoFactorEnabled` still false. That
 * is safe — the challenge only runs for enabled accounts, so a half-finished enrolment
 * grants nothing and blocks nothing — and it avoids the alternative, which is to hand the
 * secret to the client and accept it back on confirmation. Round-tripping it would mean
 * trusting a client-supplied secret at the moment 2FA is switched on.
 *
 * Restarting enrolment overwrites a pending secret, which is correct: a user who
 * abandoned a scan and started again wants the code their app is showing now.
 *
 * Enrolling over an *enabled* second factor is refused rather than allowed to overwrite.
 * That path would replace a working secret — one the user's app still holds and their
 * recovery codes still match — with a new one, and if the new scan failed they would be
 * locked out with codes that no longer apply. Rotating means disabling first, which
 * requires re-authentication and reissues the recovery codes.
 */
export async function beginTwoFactorEnrolment(user: {
  readonly id: string;
  readonly email: string;
}): Promise<BeginEnrolmentResult> {
  const current = await prisma.user.findUnique({
    where: { id: user.id },
    select: { twoFactorEnabled: true },
  });

  if (current?.twoFactorEnabled === true) {
    return { status: 'rejected', reason: 'already-enabled' };
  }

  const secret = generateTotpSecret();

  await prisma.user.update({
    where: { id: user.id },
    data: {
      twoFactorSecret: encryptSecret(secret),
      twoFactorEnabled: false,
      // A previous enrolment's replay watermark says nothing about this secret's steps.
      twoFactorLastUsedStep: null,
    },
    select: { id: true },
  });

  return {
    status: 'ok',
    enrolment: {
      secret,
      uri: totpAuthUri({ secret, accountName: user.email, issuer: TOTP_ISSUER }),
    },
  };
}

export type ConfirmEnrolmentResult =
  | { readonly status: 'ok'; readonly recoveryCodes: readonly string[] }
  | {
      readonly status: 'rejected';
      readonly reason: 'not-started' | 'already-enabled' | 'unreadable-secret' | 'invalid-code';
    };

/**
 * Completes enrolment: verifies one code, switches 2FA on, issues recovery codes.
 *
 * The three writes share a transaction. A partial commit here is the one outcome worth
 * engineering against: 2FA enabled with no recovery codes is an account that a lost phone
 * takes away permanently.
 *
 * Recovery codes are generated inline rather than through `replaceRecoveryCodes` because
 * that helper opens its own transaction, and enabling the factor must be atomic *with*
 * issuing the codes rather than merely adjacent to it.
 */
export async function confirmTwoFactorEnrolment(
  userId: string,
  submittedCode: string,
  now = new Date(),
): Promise<ConfirmEnrolmentResult> {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { twoFactorEnabled: true, twoFactorSecret: true },
  });

  if (!user || user.twoFactorSecret === null) return { status: 'rejected', reason: 'not-started' };
  if (user.twoFactorEnabled) return { status: 'rejected', reason: 'already-enabled' };

  const secret = decryptSecret(user.twoFactorSecret);
  if (secret === null) {
    // Wrong AUTH_SECRET or a tampered row. Operators need to see this: it means stored
    // secrets are unreadable, which will also break every existing sign-in challenge.
    logger.error('two-factor secret could not be decrypted', undefined, { userId });
    return { status: 'rejected', reason: 'unreadable-secret' };
  }

  const verification = verifyTotpCode(secret, submittedCode, {
    atSeconds: Math.floor(now.getTime() / 1000),
  });
  if (!verification.valid) return { status: 'rejected', reason: 'invalid-code' };

  const codes = generateRecoveryCodes();

  await prisma.$transaction([
    prisma.user.update({
      where: { id: userId },
      data: {
        twoFactorEnabled: true,
        twoFactorEnrolledAt: now,
        // Seed the watermark with the step just consumed, so the code the user typed to
        // finish enrolment cannot immediately be replayed against the sign-in challenge.
        twoFactorLastUsedStep: verification.step,
      },
      select: { id: true },
    }),
    prisma.recoveryCode.deleteMany({ where: { userId } }),
    prisma.recoveryCode.createMany({
      data: codes.map((code) => ({ userId, codeHash: hashRecoveryCode(code) })),
    }),
  ]);

  return { status: 'ok', recoveryCodes: codes };
}

/**
 * Switches the second factor off and discards everything tied to it.
 *
 * The secret, the watermark and the recovery codes all go. Leaving any of them behind
 * would mean re-enabling 2FA silently restored an old secret, or that codes printed a
 * year ago still opened the account.
 *
 * Sessions are *not* revoked here. That is the caller's decision, made in the route
 * alongside the audit entry, because "disable 2FA" and "sign out everywhere" are separate
 * user-visible consequences.
 */
export async function disableTwoFactor(userId: string): Promise<void> {
  await prisma.$transaction([
    prisma.user.update({
      where: { id: userId },
      data: {
        twoFactorEnabled: false,
        twoFactorSecret: null,
        twoFactorEnrolledAt: null,
        twoFactorLastUsedStep: null,
      },
      select: { id: true },
    }),
    prisma.recoveryCode.deleteMany({ where: { userId } }),
  ]);
}

export type SecondFactorResult =
  | { readonly status: 'ok'; readonly method: 'totp' }
  | { readonly status: 'ok'; readonly method: 'recovery-code'; readonly remaining: number }
  | {
      readonly status: 'rejected';
      readonly reason: 'not-enrolled' | 'unreadable-secret' | 'invalid-code' | 'code-already-used';
    };

/**
 * Answers the sign-in challenge with either an authenticator code or a recovery code.
 *
 * One entry point for both, because the caller's obligations are identical — rate limit,
 * count the failure toward lockout, audit the outcome — and a second function would
 * eventually be given only some of them. Which kind of credential arrived is decided by
 * shape: recovery codes are sixteen characters from a known alphabet and TOTP codes are
 * six digits, so the two cannot be confused.
 *
 * **Replay defence.** RFC 6238 §5.2 requires that an accepted code be refused if
 * submitted again, and the ±1-step window this implementation allows means a captured
 * code stays arithmetically valid for up to ninety seconds. The watermark write is a
 * single conditional update — the step is stored only where the stored value is null or
 * lower — so two requests carrying the same code cannot both succeed regardless of how
 * they interleave. A read-then-write would leave exactly the race that makes the guard
 * ornamental.
 */
export async function verifySecondFactor(
  userId: string,
  submitted: string,
  now = new Date(),
): Promise<SecondFactorResult> {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { twoFactorEnabled: true, twoFactorSecret: true },
  });

  if (!user || !user.twoFactorEnabled || user.twoFactorSecret === null) {
    return { status: 'rejected', reason: 'not-enrolled' };
  }

  if (isWellFormedRecoveryCode(submitted)) {
    const consumed = await consumeRecoveryCode(userId, submitted, now);
    return consumed.status === 'ok'
      ? { status: 'ok', method: 'recovery-code', remaining: consumed.remaining }
      : { status: 'rejected', reason: 'invalid-code' };
  }

  const secret = decryptSecret(user.twoFactorSecret);
  if (secret === null) {
    logger.error('two-factor secret could not be decrypted', undefined, { userId });
    return { status: 'rejected', reason: 'unreadable-secret' };
  }

  const verification = verifyTotpCode(secret, submitted, {
    atSeconds: Math.floor(now.getTime() / 1000),
  });
  if (!verification.valid) return { status: 'rejected', reason: 'invalid-code' };

  const claimed = await prisma.user.updateMany({
    where: {
      id: userId,
      OR: [{ twoFactorLastUsedStep: null }, { twoFactorLastUsedStep: { lt: verification.step } }],
    },
    data: { twoFactorLastUsedStep: verification.step },
  });

  if (claimed.count !== 1) {
    // Arithmetically valid, already spent. Distinguished from `invalid-code` for the
    // audit trail: a replayed code is a different event from a guessed one.
    return { status: 'rejected', reason: 'code-already-used' };
  }

  return { status: 'ok', method: 'totp' };
}

/** For the account security screen: how much of the safety net is left. */
export async function twoFactorStatus(userId: string): Promise<{
  readonly enabled: boolean;
  readonly enrolmentPending: boolean;
  readonly enrolledAt: Date | null;
  readonly recoveryCodesRemaining: number;
}> {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { twoFactorEnabled: true, twoFactorSecret: true, twoFactorEnrolledAt: true },
  });

  return {
    enabled: user?.twoFactorEnabled ?? false,
    enrolmentPending: user?.twoFactorEnabled === false && user.twoFactorSecret !== null,
    enrolledAt: user?.twoFactorEnrolledAt ?? null,
    recoveryCodesRemaining:
      user?.twoFactorEnabled === true ? await countUnusedRecoveryCodes(userId) : 0,
  };
}
