import { serverEnv } from '../env/server';
import { TOKEN_TTL_SECONDS } from '../auth/verification-tokens';
import {
  passwordChangedBody,
  resetPasswordBody,
  twoFactorChangedBody,
  verifyEmailBody,
} from './templates';
import { type MailDelivery, sendMail } from './transport';

/**
 * The authentication emails, as the routes need them.
 *
 * Composes a template with a transport and, importantly, builds the links in one place.
 * A reset link assembled ad hoc in a route handler is how a deployment ends up mailing
 * `http://localhost:3000/reset-password` to real customers.
 *
 * Server-only: reaches `env/server`.
 */

/** Paths, kept next to the emails that link to them so a rename breaks both together. */
const PATHS = {
  signIn: '/sign-in',
  verifyEmail: '/verify-email',
  resetPassword: '/reset-password',
} as const;

/**
 * Absolute URL for an emailed link.
 *
 * Always built from `APP_URL` — a request's own `Host` header is caller-controlled, and
 * using it here would let an attacker who can reach the reset endpoint have the link
 * point at their own host.
 */
function appUrl(path: string, token?: string): string {
  const url = new URL(path, serverEnv.APP_URL);
  if (token !== undefined) url.searchParams.set('token', token);
  return url.toString();
}

export function signInUrl(): string {
  return appUrl(PATHS.signIn);
}

export function emailVerificationUrl(token: string): string {
  return appUrl(PATHS.verifyEmail, token);
}

export function passwordResetUrl(token: string): string {
  return appUrl(PATHS.resetPassword, token);
}

export async function sendVerificationEmail(recipient: {
  readonly to: string;
  readonly name: string;
  readonly organizationName: string;
  readonly token: string;
}): Promise<MailDelivery> {
  return await sendMail({
    to: recipient.to,
    ...verifyEmailBody({
      name: recipient.name,
      organizationName: recipient.organizationName,
      url: emailVerificationUrl(recipient.token),
      expiresInSeconds: TOKEN_TTL_SECONDS.EMAIL_VERIFICATION,
    }),
  });
}

export async function sendPasswordResetEmail(recipient: {
  readonly to: string;
  readonly name: string;
  readonly token: string;
}): Promise<MailDelivery> {
  return await sendMail({
    to: recipient.to,
    ...resetPasswordBody({
      name: recipient.name,
      url: passwordResetUrl(recipient.token),
      expiresInSeconds: TOKEN_TTL_SECONDS.PASSWORD_RESET,
    }),
  });
}

export async function sendPasswordChangedEmail(recipient: {
  readonly to: string;
  readonly name: string;
  readonly changedAt?: Date;
}): Promise<MailDelivery> {
  return await sendMail({
    to: recipient.to,
    ...passwordChangedBody({
      name: recipient.name,
      changedAt: recipient.changedAt ?? new Date(),
      signInUrl: signInUrl(),
    }),
  });
}

export async function sendTwoFactorChangedEmail(recipient: {
  readonly to: string;
  readonly name: string;
  readonly enabled: boolean;
  readonly changedAt?: Date;
}): Promise<MailDelivery> {
  return await sendMail({
    to: recipient.to,
    ...twoFactorChangedBody({
      name: recipient.name,
      enabled: recipient.enabled,
      changedAt: recipient.changedAt ?? new Date(),
      signInUrl: signInUrl(),
    }),
  });
}
