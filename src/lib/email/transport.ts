import { serverEnv } from '../env/server';
import { logger } from '../logger';
import type { MailBody } from './templates';

/**
 * Where email goes.
 *
 * A narrow port with two adapters. Everything above this line — the auth flows — knows
 * only `sendMail`, so swapping SMTP for a provider API later is one new file, and the
 * development experience does not depend on having credentials for a mail service.
 *
 * Server-only: reaches `env/server`.
 */

export type MailMessage = { readonly to: string } & MailBody;

/**
 * The port.
 *
 * `send` may throw; `sendMail` is what callers use, and it does not.
 */
export type MailTransport = {
  /** Appears in logs and in the delivery result, so a failure names its adapter. */
  readonly name: string;
  send(message: MailMessage): Promise<void>;
};

export type MailDelivery =
  | { readonly status: 'sent'; readonly transport: string }
  | { readonly status: 'failed'; readonly transport: string };

/**
 * Writes the message to the log instead of sending it.
 *
 * This is the development path, and it is deliberately honest about being one: the
 * subject line says `not sent`, and the full plain-text body — including the
 * verification or reset link — goes to the log so the flow can be completed end to end
 * by copying the URL out of the terminal. That is a real, working development loop
 * rather than a stub that pretends to have delivered something.
 *
 * It is refused in production by {@link resolveTransport}. Writing password-reset links
 * into a production log is a credential leak, and an operator who forgot to configure
 * SMTP needs to find out from a failing send, not from users who never got an email.
 */
export const logTransport: MailTransport = {
  name: 'log',
  send(message: MailMessage): Promise<void> {
    logger.info('email not sent — SMTP is not configured, logging instead', {
      to: message.to,
      subject: message.subject,
      body: message.text,
    });
    return Promise.resolve();
  },
};

/** Fails every send, loudly. Used when production has no mail configuration. */
const unconfiguredTransport: MailTransport = {
  name: 'unconfigured',
  send(): Promise<void> {
    return Promise.reject(
      new Error(
        'Email is not configured. Set SMTP_HOST, SMTP_PORT and SMTP_FROM (and SMTP_USER / ' +
          'SMTP_PASSWORD if the relay requires authentication).',
      ),
    );
  },
};

/**
 * Chosen once per process.
 *
 * Memoised as a promise so concurrent first sends share one adapter — and, for SMTP, one
 * transporter — rather than racing to build several.
 */
let transportPromise: Promise<MailTransport> | null = null;

async function resolveTransport(): Promise<MailTransport> {
  if (serverEnv.features.email) {
    // Loaded on demand: a deployment running without SMTP never pulls nodemailer into
    // memory, and the dependency stays confined to the one adapter that needs it.
    const { createSmtpTransport } = await import('./smtp');
    return createSmtpTransport();
  }

  if (serverEnv.isProduction) {
    logger.error('email is not configured in production', undefined, {
      hint: 'set SMTP_HOST, SMTP_PORT and SMTP_FROM',
    });
    return unconfiguredTransport;
  }

  return logTransport;
}

export function getMailTransport(): Promise<MailTransport> {
  transportPromise ??= resolveTransport();
  return transportPromise;
}

/** Test seam, and the escape hatch if a future flow needs a different adapter. */
export function setMailTransport(transport: MailTransport | null): void {
  transportPromise = transport === null ? null : Promise.resolve(transport);
}

/**
 * Sends a message, reporting rather than throwing.
 *
 * Mail delivery is not part of the transaction that preceded it. A password reset whose
 * token was issued successfully has changed state; turning a downstream SMTP timeout into
 * a 500 would tell the user to try again, and the retry would issue a second token and
 * invalidate the first. So the failure is logged with everything needed to diagnose it,
 * and the caller decides what to say.
 */
export async function sendMail(message: MailMessage): Promise<MailDelivery> {
  const transport = await getMailTransport();

  try {
    await transport.send(message);
    logger.info('email sent', { to: message.to, subject: message.subject, transport: transport.name });
    return { status: 'sent', transport: transport.name };
  } catch (cause) {
    logger.error('email delivery failed', cause, {
      to: message.to,
      subject: message.subject,
      transport: transport.name,
    });
    return { status: 'failed', transport: transport.name };
  }
}
