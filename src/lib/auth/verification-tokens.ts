import type { TokenPurpose } from '@prisma/client';
import { prisma } from '../db';
import { generateToken, hashToken } from './tokens';

/**
 * One-time links: email verification and password reset.
 *
 * Both are the same primitive — a random token whose hash is stored with a purpose, a
 * deadline and a single-use marker — so they share one implementation. Keeping them
 * together is what stops the two from drifting into different security properties, and
 * `purpose` is part of every lookup so a verification link can never be redeemed as a
 * password reset.
 *
 * As with sessions, only the hash is persisted. A reset token *is* a temporary
 * credential: read access to this table would otherwise be enough to take over every
 * account with an outstanding link.
 */

/** 256 bits. Unguessable, and the reason a fast hash is sufficient — see `./tokens`. */
export const VERIFICATION_TOKEN_BYTES = 32;

/**
 * How long each kind of link lives.
 *
 * A password reset is short — it is a live credential sitting in a mailbox, and the
 * window in which a compromised mailbox yields an account should be small. Email
 * verification is long: nobody is harmed by an old verification link, and expiring it
 * overnight just means an invited technician who signs up on Monday morning has to ask
 * for another one.
 */
export const TOKEN_TTL_SECONDS: Readonly<Record<TokenPurpose, number>> = {
  PASSWORD_RESET: 60 * 60,
  EMAIL_VERIFICATION: 60 * 60 * 24 * 3,
};

export type IssuedVerificationToken = {
  /** Plaintext, for the email body. Never retrievable again. */
  readonly token: string;
  readonly expiresAt: Date;
};

/**
 * Issues a link, superseding any outstanding one of the same purpose.
 *
 * Superseding matters: "I never got the email, send another" is the common case, and if
 * every request left a live token behind then a year of forgotten resets would all
 * still open the account. Old rows are deleted rather than marked used — they were not
 * used, and pretending otherwise would make the audit trail lie.
 */
export async function issueVerificationToken(
  userId: string,
  purpose: TokenPurpose,
  now = new Date(),
): Promise<IssuedVerificationToken> {
  const token = generateToken(VERIFICATION_TOKEN_BYTES);
  const expiresAt = new Date(now.getTime() + TOKEN_TTL_SECONDS[purpose] * 1000);

  await prisma.$transaction([
    prisma.verificationToken.deleteMany({ where: { userId, purpose, usedAt: null } }),
    prisma.verificationToken.create({
      data: { userId, purpose, tokenHash: hashToken(token), expiresAt },
      select: { id: true },
    }),
  ]);

  return { token, expiresAt };
}

/**
 * Why a token was refused.
 *
 * Separate reasons so the UI can be helpful — "this link has expired, request another"
 * is actionable where "invalid link" is not. None of them says whether the token ever
 * existed for a *particular account*, so nothing here is an enumeration oracle.
 */
export type VerificationRejection = 'unknown' | 'expired' | 'used' | 'purpose-mismatch';

export type ConsumeResult =
  | { readonly status: 'ok'; readonly userId: string }
  | { readonly status: 'rejected'; readonly reason: VerificationRejection };

/**
 * Redeems a token, exactly once.
 *
 * The redemption is a single conditional update — `usedAt` is set only where it is still
 * null and the deadline is still ahead — so two requests carrying the same token cannot
 * both succeed. That is not a theoretical concern: mail clients and link scanners
 * routinely fetch a URL before the human clicks it, and a reset flow that let the
 * second request through would hand the account to whichever fetch arrived last.
 *
 * The preceding read exists only to explain the refusal. The write is what decides.
 */
export async function consumeVerificationToken(
  rawToken: string,
  purpose: TokenPurpose,
  now = new Date(),
): Promise<ConsumeResult> {
  if (rawToken.length === 0) return { status: 'rejected', reason: 'unknown' };

  const tokenHash = hashToken(rawToken);
  const existing = await prisma.verificationToken.findUnique({
    where: { tokenHash },
    select: { userId: true, purpose: true, usedAt: true, expiresAt: true },
  });

  if (!existing) return { status: 'rejected', reason: 'unknown' };
  if (existing.purpose !== purpose) return { status: 'rejected', reason: 'purpose-mismatch' };
  if (existing.usedAt !== null) return { status: 'rejected', reason: 'used' };
  if (existing.expiresAt.getTime() <= now.getTime()) return { status: 'rejected', reason: 'expired' };

  const claimed = await prisma.verificationToken.updateMany({
    where: { tokenHash, purpose, usedAt: null, expiresAt: { gt: now } },
    data: { usedAt: now },
  });

  // Zero rows after a healthy read means a concurrent request claimed it first.
  if (claimed.count !== 1) return { status: 'rejected', reason: 'used' };

  return { status: 'ok', userId: existing.userId };
}

/** Housekeeping. Uses the `expiresAt` index. */
export async function deleteExpiredVerificationTokens(before = new Date()): Promise<number> {
  const result = await prisma.verificationToken.deleteMany({
    where: { expiresAt: { lte: before } },
  });
  return result.count;
}
