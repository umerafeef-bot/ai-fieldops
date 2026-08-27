import { z } from 'zod';
import { PASSWORD_MAX_LENGTH, passwordSchema } from './password-policy';

/**
 * Input shapes for the authentication routes.
 *
 * Collected here rather than beside each handler because several of them must agree —
 * the reset form and the change form both take a new password, and a divergence between
 * them would be a policy that applies on one screen and not the other.
 *
 * Pure by construction: this module and everything it imports are free of `node:` and
 * Prisma, so the forms can validate with the same schemas the routes enforce. That is why
 * `passwordSchema` comes from `./password-policy` rather than `./password` — the latter
 * imports `node:crypto` and would break a client bundle.
 */

/** RFC 5321's limit on a forward path. Longer input is not a real address. */
export const MAX_EMAIL_LENGTH = 254;

/**
 * Canonical form for storage and lookup.
 *
 * Addresses are persisted lowercase (see the `User.email` comment in the schema) because
 * the uniqueness constraint is a plain B-tree — without normalising at this edge,
 * `Lena@northwind.test` and `lena@northwind.test` would be two accounts. Only case and
 * surrounding whitespace are folded; the local part is otherwise left alone, since
 * stripping dots or `+tags` is a provider-specific convention and guessing wrong means
 * refusing someone their own address.
 */
export function normalizeEmail(input: string): string {
  return input.trim().toLowerCase();
}

/**
 * An email address, normalised.
 *
 * `.toLowerCase()` inside the schema, so every route that accepts an address gets the
 * canonical form without remembering to call `normalizeEmail`. Zod's `.email()` is
 * permissive by design and that is appropriate — the authoritative test of an address is
 * whether mail to it arrives, which is what email verification is for.
 */
export const emailSchema = z
  .string()
  .trim()
  .min(1, 'is required')
  .max(MAX_EMAIL_LENGTH, 'is too long')
  .email('does not look like an email address')
  .toLowerCase();

/**
 * A password being *submitted for checking*, not chosen.
 *
 * Deliberately not `passwordSchema`. Applying the strength policy at sign-in would
 * reject an existing account whose password predates a tightening — locking out a user
 * whose password is, as far as the system is concerned, correct — and it would leak the
 * policy to anyone probing the endpoint. Length is bounded only to refuse input that
 * cannot be a password and to keep scrypt from being handed a megabyte.
 */
const submittedPasswordSchema = z.string().min(1, 'is required').max(PASSWORD_MAX_LENGTH, 'is too long');

/**
 * An organisation slug, used only to disambiguate.
 *
 * Optional, because it is needed exactly when one address exists in more than one
 * organisation — see `findSignInCandidate`.
 */
const organizationSlugSchema = z
  .string()
  .trim()
  .toLowerCase()
  .max(64)
  .regex(/^[a-z0-9-]*$/, 'is not a valid organisation')
  .optional();

/**
 * A one-time link token.
 *
 * Bounded well above the 43 characters a 32-byte base64url token produces, so a future
 * change of token size does not silently start rejecting valid links, but low enough that
 * the endpoint is not a hashing oracle for arbitrary input.
 */
const linkTokenSchema = z.string().trim().min(1, 'is required').max(256, 'is not a valid token');

export const signInSchema = z.object({
  email: emailSchema,
  password: submittedPasswordSchema,
  organizationSlug: organizationSlugSchema,
});
export type SignInInput = z.infer<typeof signInSchema>;

/**
 * A second-factor submission: either six digits or a sixteen-character recovery code.
 *
 * One field for both, matching `verifySecondFactor`. The bound accommodates a recovery
 * code typed with its separators; the shape is not validated here because the two formats
 * are told apart downstream, and a schema that rejected one of them would turn "you typed
 * a recovery code into the code box" into a validation error rather than a working
 * sign-in.
 */
export const twoFactorCodeSchema = z.object({
  code: z.string().trim().min(1, 'is required').max(64, 'is too long'),
});
export type TwoFactorCodeInput = z.infer<typeof twoFactorCodeSchema>;

export const requestPasswordResetSchema = z.object({
  email: emailSchema,
  organizationSlug: organizationSlugSchema,
});

export const confirmPasswordResetSchema = z.object({
  token: linkTokenSchema,
  password: passwordSchema,
});

export const changePasswordSchema = z
  .object({
    currentPassword: submittedPasswordSchema,
    newPassword: passwordSchema,
  })
  .refine((value) => value.currentPassword !== value.newPassword, {
    message: 'must be different from your current password',
    path: ['newPassword'],
  });

export const verifyEmailSchema = z.object({ token: linkTokenSchema });

/** Disabling a factor re-checks the password: it is a downgrade of the account's security. */
export const disableTwoFactorSchema = z.object({ password: submittedPasswordSchema });

/** Same reasoning — a fresh set invalidates the old one, so prove it is you. */
export const regenerateRecoveryCodesSchema = z.object({ password: submittedPasswordSchema });

export const sessionIdSchema = z.object({
  sessionId: z.string().trim().min(1, 'is required').max(64, 'is not a valid session'),
});
