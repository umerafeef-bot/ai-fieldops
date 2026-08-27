import { createTransport, type Transporter } from 'nodemailer';
import { serverEnv } from '../env/server';
import type { MailMessage, MailTransport } from './transport';

/**
 * The SMTP adapter.
 *
 * Isolated in its own module so `nodemailer` is imported only when SMTP is actually
 * configured — see the dynamic import in `./transport`.
 *
 * SMTP rather than a provider SDK: it is the one interface every mail service accepts, so
 * the same code path serves a local catcher during development, a company relay, and a
 * transactional provider, with no vendor library and nothing to pay for. The credentials
 * it needs are documented in `.env.example` and validated at boot by `env/server`.
 */

/**
 * One transporter per process.
 *
 * nodemailer opens a connection per send unless pooling is on; either way, rebuilding the
 * transporter for every email would discard its DNS and TLS work.
 */
let transporter: Transporter | null = null;

function getTransporter(): Transporter {
  if (transporter !== null) return transporter;

  const port = serverEnv.SMTP_PORT ?? 587;

  transporter = createTransport({
    host: serverEnv.SMTP_HOST,
    port,
    // 465 is implicit TLS; 587 and 25 start in the clear and upgrade with STARTTLS.
    // Deriving this from the port is what the port numbers mean, and getting it wrong
    // produces a connection that hangs rather than an error that explains itself.
    secure: port === 465,
    // Omitted entirely when absent: a local catcher such as MailHog or Mailpit accepts
    // no authentication, and offering empty credentials makes it refuse the session.
    ...(serverEnv.SMTP_USER !== undefined && serverEnv.SMTP_PASSWORD !== undefined
      ? { auth: { user: serverEnv.SMTP_USER, pass: serverEnv.SMTP_PASSWORD } }
      : {}),
  });

  return transporter;
}

export function createSmtpTransport(): MailTransport {
  return {
    name: 'smtp',
    async send(message: MailMessage): Promise<void> {
      await getTransporter().sendMail({
        // Non-null: `features.email` requires all three, and that flag is what selects
        // this adapter.
        from: serverEnv.SMTP_FROM ?? '',
        to: message.to,
        subject: message.subject,
        text: message.text,
        html: message.html,
      });
    },
  };
}
