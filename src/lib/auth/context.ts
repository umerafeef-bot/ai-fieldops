import { cache } from 'react';
import { twoFactorRequiredError, unauthenticatedError } from '../errors';
import { type Permission, requirePermission } from '../rbac';
import { readSessionCookie } from './cookies';
import {
  type ActiveSession,
  type SessionLookup,
  isFullyAuthenticated,
  resolveSessionToken,
  createSession,
  elevateSession,
  revokeSession,
  revokeSessionsForUser,
  listSessionsForUser,
  deleteExpiredSessions,
} from './session';
import type { Viewer } from './viewer';

export {
  type ActiveSession,
  type SessionLookup,
  createSession,
  elevateSession,
  revokeSession,
  revokeSessionsForUser,
  listSessionsForUser,
  deleteExpiredSessions,
};

/**
 * Who is making this request.
 *
 * The one place server code asks "who is this". Everything else — layouts, pages,
 * route handlers, server actions — calls a function here rather than reading the
 * cookie itself, so the cookie name, the rejection rules and the two-factor gate
 * have exactly one implementation to get right.
 *
 * `cache()` is React's per-request memoiser, and it is what makes this affordable.
 * A single page render can ask for the viewer from the layout, the sidebar, the
 * topbar and the page body; without memoisation that is four identical session
 * lookups and four `lastUsedAt` writes per navigation. With it, the first call does
 * the work and the rest are free, and the memo is discarded when the request ends —
 * so there is no cross-request leakage of one user's session into another's render.
 *
 * Outside a server render — in a Route Handler, say — React has no cache dispatcher
 * and `cache()` degrades to calling straight through. That is the documented
 * behaviour and it is the right one here: route handlers resolve the session once
 * anyway, so there is nothing to deduplicate and nothing that silently breaks.
 */

/** The raw lookup, memoised per request. Prefer the helpers below. */
export const getSessionLookup = cache(async (): Promise<SessionLookup> => {
  return await resolveSessionToken(readSessionCookie());
});

/**
 * The session if one is live, elevated or not.
 *
 * Callers that use this must handle the un-elevated case themselves. Almost nothing
 * should: the two-factor challenge needs it, and everything else wants
 * {@link requireViewer}.
 */
export async function getActiveSession(): Promise<ActiveSession | null> {
  const lookup = await getSessionLookup();
  return lookup.status === 'active' ? lookup.session : null;
}

/**
 * The session part-way through sign-in: password accepted, second factor outstanding.
 *
 * Returned only in that specific state, so the challenge screen cannot be reached by
 * an already-elevated session (which would let a signed-in user re-run the challenge
 * for no reason) or by no session at all.
 */
export async function getPendingTwoFactorSession(): Promise<ActiveSession | null> {
  const session = await getActiveSession();
  if (!session) return null;
  return session.twoFactorEnabled && !session.twoFactorSatisfied ? session : null;
}

/**
 * The signed-in user, or null.
 *
 * Null for an un-elevated session as well as for no session: a viewer is someone who
 * finished signing in. Anything that renders a viewer is showing tenant data, and a
 * half-authenticated session must not see any.
 */
export async function getViewer(): Promise<Viewer | null> {
  const session = await getActiveSession();
  if (!session || !isFullyAuthenticated(session)) return null;
  return session.viewer;
}

/**
 * The session, insisting it be fully authenticated.
 *
 * Throws two distinguishable errors on purpose. `UNAUTHENTICATED` means start over at
 * sign-in; `TWO_FACTOR_REQUIRED` means the password was already accepted and only the
 * code is missing, so the client can send the user to the challenge instead of making
 * them retype a password they already got right.
 */
export async function requireSession(): Promise<ActiveSession> {
  const lookup = await getSessionLookup();

  if (lookup.status !== 'active') throw unauthenticatedError();
  if (!isFullyAuthenticated(lookup.session)) throw twoFactorRequiredError();

  return lookup.session;
}

export async function requireViewer(): Promise<Viewer> {
  return (await requireSession()).viewer;
}

/**
 * The signed-in user, insisting their role holds `permission`.
 *
 * The standard opening line of a protected route handler. Note what it does *not*
 * establish: that this user may touch a particular record. Row-level authorisation is
 * tenancy and ownership, and belongs in the query — see the note on `scopeForRole` in
 * `../rbac`.
 */
export async function requireViewerCan(permission: Permission): Promise<Viewer> {
  const viewer = await requireViewer();
  requirePermission(viewer.role, permission);
  return viewer;
}
