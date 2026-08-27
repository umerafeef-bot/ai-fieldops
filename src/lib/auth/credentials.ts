import type { UserRole, UserStatus } from '@prisma/client';
import { prisma } from '../db';
import { logger } from '../logger';
import { hashPassword, needsRehash, verifyPassword } from './password';
import { MAX_EMAIL_LENGTH, normalizeEmail } from './schemas';

/**
 * Resolving an email address and password to an account.
 *
 * This is the one place that turns "what the sign-in form sent" into "which user row",
 * and it carries the two properties that make sign-in safe: it does not disclose whether
 * an address is registered, and it spends comparable time whether or not it found
 * anything.
 *
 * Address normalisation lives in `./schemas` with the input validation, so the form and
 * this lookup cannot disagree about what `lena@northwind.test` means.
 *
 * Server-only: reaches `env/server` through `../db`.
 */

/**
 * Everything sign-in needs about a user, in one read.
 *
 * Includes the password hash and the lockout counters, so this type must never reach a
 * response or a component. Routes convert it with `toViewer` — which is structurally
 * satisfied by this shape — and send that instead.
 */
export type SignInCandidate = {
  readonly id: string;
  readonly name: string;
  readonly email: string;
  readonly role: UserRole;
  readonly status: UserStatus;
  readonly passwordHash: string;
  readonly emailVerifiedAt: Date | null;
  readonly twoFactorEnabled: boolean;
  readonly failedLoginAttempts: number;
  readonly lockedUntil: Date | null;
  readonly organizationId: string;
  readonly organization: { readonly name: string; readonly slug: string };
};

const SIGN_IN_SELECT = {
  id: true,
  name: true,
  email: true,
  role: true,
  status: true,
  passwordHash: true,
  emailVerifiedAt: true,
  twoFactorEnabled: true,
  failedLoginAttempts: true,
  lockedUntil: true,
  organizationId: true,
  organization: { select: { name: true, slug: true } },
} as const;

export type CandidateLookup =
  | { readonly status: 'found'; readonly candidate: SignInCandidate }
  | { readonly status: 'not-found' }
  /** The address exists in more than one organisation and none was named. */
  | { readonly status: 'ambiguous' };

/**
 * Finds the account to authenticate against.
 *
 * **`User.email` is unique per organisation, not globally** — the schema constrains
 * `@@unique([organizationId, email])` and indexes `email` on its own. That is the right
 * model for a multi-tenant operations tool, where the same contractor may hold accounts
 * with two customers under one address, but it means a sign-in form carrying only an
 * address is not necessarily an unambiguous question.
 *
 * So the lookup takes two rows and decides:
 *
 * - none: no such account here. The caller must still verify a password against
 *   {@link equalizeMissingAccount} before answering, or the response time tells an
 *   attacker which addresses are registered.
 * - one: the ordinary case, and the only one the seeded data exercises.
 * - two or more: ask for the organisation. The prompt names no organisation and lists
 *   none, because "which of these three companies do you mean" would confirm both the
 *   address and its tenants to anyone who typed it — an enumeration oracle wearing the
 *   costume of a helpful error message.
 *
 * `take: 2` rather than fetching all matches: the third row would not change the answer,
 * and an address shared across hundreds of tenants should not become a large read.
 */
export async function findSignInCandidate(
  email: string,
  organizationSlug?: string | null,
): Promise<CandidateLookup> {
  const normalized = normalizeEmail(email);
  if (normalized.length === 0 || normalized.length > MAX_EMAIL_LENGTH) {
    return { status: 'not-found' };
  }

  if (organizationSlug !== undefined && organizationSlug !== null && organizationSlug.length > 0) {
    const scoped = await prisma.user.findFirst({
      where: { email: normalized, organization: { slug: organizationSlug.trim().toLowerCase() } },
      select: SIGN_IN_SELECT,
    });
    return scoped ? { status: 'found', candidate: scoped } : { status: 'not-found' };
  }

  const matches = await prisma.user.findMany({
    where: { email: normalized },
    select: SIGN_IN_SELECT,
    take: 2,
    orderBy: { createdAt: 'asc' },
  });

  const [first] = matches;
  if (first === undefined) return { status: 'not-found' };
  if (matches.length > 1) return { status: 'ambiguous' };

  return { status: 'found', candidate: first };
}

/**
 * A hash of a password nobody holds.
 *
 * Computed once per process, on first need, and only ever used as the target of a
 * deliberately failing verification. Deriving it at runtime rather than pasting a
 * constant means it always matches the current cost parameters — a hardcoded hash from
 * an older `PARAMS` would verify faster than a real one and quietly reintroduce the
 * timing difference this exists to remove.
 */
let dummyHashPromise: Promise<string> | null = null;

function dummyHash(): Promise<string> {
  dummyHashPromise ??= hashPassword('placeholder-for-constant-time-sign-in');
  return dummyHashPromise;
}

/**
 * Spends sign-in's usual CPU when there is no account to check.
 *
 * Without this, a missing address returns in a millisecond and a real one takes as long
 * as scrypt does — a difference large enough to read over the network, and enough to
 * enumerate a customer list. The generic "those details did not match" message is only
 * generic if the clock agrees with it.
 */
export async function equalizeMissingAccount(): Promise<void> {
  try {
    await verifyPassword('placeholder-for-constant-time-sign-in-attempt', await dummyHash());
  } catch (cause) {
    // Never fail a sign-in because the equalising work failed; the caller is about to
    // reject this attempt regardless.
    logger.warn('sign-in timing equalisation failed', { err: cause });
  }
}

/**
 * Checks a submitted password, and upgrades the stored hash when the cost has moved.
 *
 * The rehash is opportunistic and best-effort: a correct password is the only moment we
 * ever hold the plaintext, so it is the only moment an upgrade is possible, but a failed
 * write must not turn a successful sign-in into an error. It is also the reason this
 * returns a plain boolean — the caller's decision does not depend on whether the upgrade
 * happened.
 */
export async function verifyCandidatePassword(
  candidate: Pick<SignInCandidate, 'id' | 'passwordHash'>,
  password: string,
): Promise<boolean> {
  const valid = await verifyPassword(password, candidate.passwordHash);
  if (!valid) return false;

  if (needsRehash(candidate.passwordHash)) {
    try {
      // `hashPassword` refuses a password the current policy would reject, which is
      // reachable here: an account created under a shorter minimum still has a valid
      // password. Catching means such a user signs in normally and keeps their old hash.
      await prisma.user.update({
        where: { id: candidate.id },
        data: { passwordHash: await hashPassword(password) },
        select: { id: true },
      });
    } catch (cause) {
      logger.warn('password rehash skipped', { userId: candidate.id, err: cause });
    }
  }

  return true;
}
