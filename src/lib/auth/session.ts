import type { Prisma } from '@prisma/client';
import { prisma } from '../db';
import { logger } from '../logger';
import {
  MAX_IP_ADDRESS_LENGTH,
  MAX_USER_AGENT_LENGTH,
  SESSION_TOKEN_BYTES,
  type SessionRejection,
  classifySession,
  sessionExpiryFrom,
  sessionMaxAgeSeconds,
  shouldTouchSession,
  truncateForStorage,
} from './session-policy';
import { generateToken, hashToken } from './tokens';
import { type Viewer, toViewer } from './viewer';

/**
 * Session storage.
 *
 * Sessions are rows in our own database rather than signed stateless tokens, and that
 * choice drives the rest of this module. A JWT cannot be withdrawn: "sign out
 * everywhere", "an administrator suspended this account", and "the password just
 * changed, invalidate everything" are all central to a multi-tenant operations tool,
 * and all of them require a server-side record to revoke. The cost is one indexed
 * lookup per request, which is the same lookup the request needs anyway to know who
 * the user is.
 *
 * The raw token exists in exactly two places: the client's cookie, and the return
 * value of {@link createSession}. Only its SHA-256 digest is stored, so reading the
 * `Session` table does not yield a single usable session — see `./tokens` for why a
 * fast hash is the right one for a value with 256 bits of entropy.
 *
 * Server-only: importing `../db` reaches `env/server`, which throws in a browser.
 */

const SESSION_WITH_USER = {
  id: true,
  userId: true,
  twoFactorSatisfied: true,
  createdAt: true,
  expiresAt: true,
  lastUsedAt: true,
  revokedAt: true,
  user: {
    select: {
      id: true,
      name: true,
      email: true,
      role: true,
      status: true,
      organizationId: true,
      twoFactorEnabled: true,
      organization: { select: { name: true } },
    },
  },
} as const satisfies Prisma.SessionSelect;

/** A session as the rest of the application sees it — no hashes, no raw user row. */
export type ActiveSession = {
  readonly id: string;
  readonly userId: string;
  readonly viewer: Viewer;
  /** Whether the account requires a second factor at all. */
  readonly twoFactorEnabled: boolean;
  /** Whether this particular session has satisfied it. */
  readonly twoFactorSatisfied: boolean;
  readonly createdAt: Date;
  readonly expiresAt: Date;
};

/**
 * The outcome of presenting a cookie.
 *
 * Three states rather than a nullable session, because the correct handling differs.
 * `anonymous` means no cookie arrived: normal for a first visit, and nothing to
 * clean up. `rejected` means a token arrived and is not usable: the cookie must be
 * cleared, or the browser presents it on every subsequent request forever.
 */
export type SessionLookup =
  | { readonly status: 'anonymous' }
  | { readonly status: 'rejected'; readonly reason: SessionRejection }
  | { readonly status: 'active'; readonly session: ActiveSession };

const ANONYMOUS: SessionLookup = { status: 'anonymous' };

/** A newly issued or rotated session. The token is returned once and never retrievable again. */
export type IssuedSession = {
  readonly token: string;
  readonly sessionId: string;
  readonly expiresAt: Date;
  /** For the cookie's `Max-Age`, derived from `expiresAt` so the two cannot drift. */
  readonly maxAgeSeconds: number;
};

export type CreateSessionInput = {
  readonly userId: string;
  /**
   * Explicit, never defaulted. A caller that forgets this argument would silently
   * create an elevated session, which is precisely the bug that makes 2FA
   * decorative — so the type refuses to let it be forgotten.
   */
  readonly twoFactorSatisfied: boolean;
  readonly ipAddress?: string | null;
  readonly userAgent?: string | null;
  readonly now?: Date;
};

export async function createSession(input: CreateSessionInput): Promise<IssuedSession> {
  const now = input.now ?? new Date();
  const token = generateToken(SESSION_TOKEN_BYTES);
  const expiresAt = sessionExpiryFrom(now);

  const created = await prisma.session.create({
    data: {
      userId: input.userId,
      tokenHash: hashToken(token),
      twoFactorSatisfied: input.twoFactorSatisfied,
      ipAddress: truncateForStorage(input.ipAddress, MAX_IP_ADDRESS_LENGTH),
      userAgent: truncateForStorage(input.userAgent, MAX_USER_AGENT_LENGTH),
      expiresAt,
      lastUsedAt: now,
    },
    select: { id: true },
  });

  return {
    token,
    sessionId: created.id,
    expiresAt,
    maxAgeSeconds: sessionMaxAgeSeconds(expiresAt, now),
  };
}

/**
 * Resolves a cookie value to a session.
 *
 * Also slides `lastUsedAt`, at most once per touch interval — the write is awaited
 * but conditional, so an idle-tracking update costs one write per minute per active
 * session rather than one per request. A failed touch is logged and ignored: losing
 * a minute of idle precision is not a reason to fail a request that is otherwise
 * perfectly authenticated.
 */
export async function resolveSessionToken(
  rawToken: string | null | undefined,
  options: { readonly now?: Date; readonly touch?: boolean } = {},
): Promise<SessionLookup> {
  if (rawToken === null || rawToken === undefined || rawToken.length === 0) return ANONYMOUS;

  const now = options.now ?? new Date();

  const record = await prisma.session.findUnique({
    where: { tokenHash: hashToken(rawToken) },
    select: SESSION_WITH_USER,
  });

  if (!record) return { status: 'rejected', reason: 'unknown' };

  const rejection = classifySession(
    {
      expiresAt: record.expiresAt,
      lastUsedAt: record.lastUsedAt,
      revokedAt: record.revokedAt,
      userStatus: record.user.status,
    },
    now,
  );

  if (rejection !== null) {
    // Debug, not warn: an expired cookie is the normal end of a session, and logging
    // it at warning level would bury the rejections that do deserve attention.
    logger.debug('session rejected', { sessionId: record.id, userId: record.userId, reason: rejection });
    return { status: 'rejected', reason: rejection };
  }

  if (options.touch !== false && shouldTouchSession(record.lastUsedAt, now)) {
    await touchSession(record.id, now);
  }

  return {
    status: 'active',
    session: {
      id: record.id,
      userId: record.userId,
      viewer: toViewer(record.user),
      twoFactorEnabled: record.user.twoFactorEnabled,
      twoFactorSatisfied: record.twoFactorSatisfied,
      createdAt: record.createdAt,
      expiresAt: record.expiresAt,
    },
  };
}

/**
 * Whether a session may act, as opposed to merely exist.
 *
 * A session created by a correct password but awaiting its second factor is `active`
 * — it is a real session, and the 2FA challenge needs it to know whose codes to
 * check — but it must not be able to do anything else. Keeping "exists" and "may
 * act" as separate questions is what stops a half-authenticated session from
 * leaking through a route that only checked for a session's presence.
 */
export function isFullyAuthenticated(session: ActiveSession): boolean {
  return !session.twoFactorEnabled || session.twoFactorSatisfied;
}

async function touchSession(sessionId: string, now: Date): Promise<void> {
  try {
    // `updateMany` with the revocation guard, so a session revoked between the read
    // and this write is not quietly resurrected into looking recently used.
    await prisma.session.updateMany({
      where: { id: sessionId, revokedAt: null },
      data: { lastUsedAt: now },
    });
  } catch (cause) {
    logger.warn('session touch failed', { sessionId, err: cause });
  }
}

/**
 * Marks the second factor satisfied and issues a new token for the same session.
 *
 * The rotation is the point. Elevating a session in place leaves whatever token
 * existed before the privilege change still valid afterwards; rotating means the
 * only cookie that carries the elevated session is the one handed to the browser
 * that actually passed the challenge. `expiresAt` is deliberately not extended —
 * the absolute deadline is a property of the sign-in, not of the last thing the
 * user proved.
 *
 * Returns null if the session disappeared mid-challenge, which the caller should
 * treat as "start again", not as an error.
 */
export async function elevateSession(sessionId: string, now = new Date()): Promise<IssuedSession | null> {
  const token = generateToken(SESSION_TOKEN_BYTES);

  try {
    const updated = await prisma.session.update({
      where: { id: sessionId },
      data: { tokenHash: hashToken(token), twoFactorSatisfied: true, lastUsedAt: now },
      select: { expiresAt: true },
    });

    return {
      token,
      sessionId,
      expiresAt: updated.expiresAt,
      maxAgeSeconds: sessionMaxAgeSeconds(updated.expiresAt, now),
    };
  } catch (cause) {
    logger.warn('session elevation failed', { sessionId, err: cause });
    return null;
  }
}

/**
 * Ends a session.
 *
 * Revoked rather than deleted: `revokedAt` is evidence, and "when did this session
 * end" is a question incident review actually asks. Rows are removed later by
 * {@link deleteExpiredSessions}.
 */
export async function revokeSession(sessionId: string, now = new Date()): Promise<void> {
  await prisma.session.updateMany({
    where: { id: sessionId, revokedAt: null },
    data: { revokedAt: now },
  });
}

/** Sign-out, given only the cookie. Silent when the token is already invalid. */
export async function revokeSessionByToken(rawToken: string, now = new Date()): Promise<void> {
  await prisma.session.updateMany({
    where: { tokenHash: hashToken(rawToken), revokedAt: null },
    data: { revokedAt: now },
  });
}

/**
 * Revokes every live session for a user, optionally sparing one.
 *
 * Used by "sign out everywhere", and — more importantly — required after a password
 * change, a password reset, and disabling 2FA. A credential change that leaves old
 * sessions alive does not actually evict anyone who already got in, which is the
 * whole reason the user changed it.
 *
 * Sparing the current session is what makes "sign out my other devices" usable
 * without signing the user out of the device they are asking from.
 */
export async function revokeSessionsForUser(
  userId: string,
  options: { readonly exceptSessionId?: string; readonly now?: Date } = {},
): Promise<number> {
  const result = await prisma.session.updateMany({
    where: {
      userId,
      revokedAt: null,
      ...(options.exceptSessionId ? { id: { not: options.exceptSessionId } } : {}),
    },
    data: { revokedAt: options.now ?? new Date() },
  });

  return result.count;
}

/** One signed-in device, for the account security screen. */
export type SessionSummary = {
  readonly id: string;
  readonly ipAddress: string | null;
  readonly userAgent: string | null;
  readonly createdAt: Date;
  readonly lastUsedAt: Date;
  readonly expiresAt: Date;
};

/** Bounded: this list is rendered, and a scripted client could create thousands of sessions. */
const SESSION_LIST_LIMIT = 50;

export async function listSessionsForUser(
  userId: string,
  now = new Date(),
): Promise<readonly SessionSummary[]> {
  return await prisma.session.findMany({
    where: { userId, revokedAt: null, expiresAt: { gt: now } },
    orderBy: { lastUsedAt: 'desc' },
    take: SESSION_LIST_LIMIT,
    select: {
      id: true,
      ipAddress: true,
      userAgent: true,
      createdAt: true,
      lastUsedAt: true,
      expiresAt: true,
    },
  });
}

/**
 * Removes sessions past their absolute deadline. For the scheduled cleanup job.
 *
 * Only the absolute deadline is used, which is why the idle rule is enforced at read
 * time rather than trusted to housekeeping: a session that went idle three weeks ago
 * is still refused by {@link resolveSessionToken} whether or not this ever runs.
 * Uses the `expiresAt` index.
 */
export async function deleteExpiredSessions(before = new Date()): Promise<number> {
  const result = await prisma.session.deleteMany({ where: { expiresAt: { lte: before } } });
  return result.count;
}
