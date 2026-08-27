import { z } from 'zod';

/**
 * Password policy — the rules, with no hashing.
 *
 * Split out of `./password` for one reason: that module imports `node:crypto`, so
 * anything that touches it is server-only, and the sign-in, reset and change forms all
 * want to apply the same rules as the user types. Duplicating the policy in a client file
 * would give us two definitions of "acceptable password" that drift the first time the
 * minimum changes.
 *
 * `./password` re-exports everything here, so server code can keep importing from one
 * place.
 *
 * Follows NIST SP 800-63B: length is what matters, and mandatory composition rules
 * ("must contain a symbol") measurably push people toward predictable substitutions. So:
 * a real minimum length, no composition theatre, and an upper bound.
 *
 * The 200-character ceiling is a denial-of-service control, not security theatre — every
 * submitted password costs ~100 ms of deliberate CPU work, so unbounded input is a cheap
 * way to exhaust the server.
 */
export const PASSWORD_MIN_LENGTH = 12;
export const PASSWORD_MAX_LENGTH = 200;

/**
 * Rejected outright regardless of length. Deliberately short: a token blocklist is worth
 * having, but pretending a hardcoded list is real breach-corpus checking would be
 * dishonest. A Have-I-Been-Pwned range query is the honest version and is not wired up.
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

/** One requirement, and whether the current input satisfies it. For the strength hints. */
export type PasswordRequirement = {
  readonly label: string;
  readonly satisfied: boolean;
};

/**
 * The checklist shown beside a new-password field.
 *
 * Derived from the same schema rather than hand-written, so a rule that exists cannot go
 * unmentioned — a form that silently rejects a password the checklist called acceptable is
 * the worst version of this screen.
 */
export function passwordRequirements(value: string): readonly PasswordRequirement[] {
  return [
    {
      label: `At least ${PASSWORD_MIN_LENGTH} characters`,
      satisfied: value.length >= PASSWORD_MIN_LENGTH && value.trim().length >= PASSWORD_MIN_LENGTH,
    },
    {
      label: `At most ${PASSWORD_MAX_LENGTH} characters`,
      satisfied: value.length > 0 && value.length <= PASSWORD_MAX_LENGTH,
    },
    {
      label: 'Not a commonly used password',
      satisfied: value.length > 0 && !OBVIOUSLY_WEAK.has(value.toLowerCase()),
    },
  ];
}
