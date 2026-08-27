/**
 * Transactional email bodies.
 *
 * Pure: every template takes data and returns a subject, a plain-text body and an HTML
 * body. No transport, no environment, no database — so the wording, the links and the
 * escaping are all unit-testable without sending anything.
 *
 * Both bodies, always. A text/plain alternative is not a courtesy: HTML-only mail scores
 * worse with spam filters, and a password reset that lands in a junk folder is a support
 * ticket at best and a locked-out technician at worst.
 */

/** What a template produces. */
export type MailBody = {
  readonly subject: string;
  readonly text: string;
  readonly html: string;
};

/**
 * Escapes text for interpolation into HTML.
 *
 * Names and organisation names reach these bodies from the database, which means they
 * reached the database from a form. An apostrophe in `O'Brien Plumbing` is harmless; a
 * `<script>` in a display name is what this is for. Ampersand first, or the escapes
 * themselves get re-escaped.
 */
export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/** How long a link is good for, in words a person can act on. */
function describeDuration(seconds: number): string {
  if (seconds >= 86_400) {
    const days = Math.round(seconds / 86_400);
    return days === 1 ? '24 hours' : `${days} days`;
  }
  if (seconds >= 3_600) {
    const hours = Math.round(seconds / 3_600);
    return hours === 1 ? '1 hour' : `${hours} hours`;
  }
  return `${Math.max(1, Math.round(seconds / 60))} minutes`;
}

/**
 * The shared frame.
 *
 * Inline styles and a single centred column, because email clients strip `<style>`
 * blocks, ignore most selectors and — in Outlook's case — render through Word. A
 * stylesheet here would look correct in exactly one client. The layout degrades to a
 * readable single column when every style is discarded, which is the actual requirement.
 *
 * `max-width: 560px` with `width: 100%` gives the same body a sensible measure on a
 * desktop client and full width on a phone without a media query.
 */
function layout(options: {
  readonly heading: string;
  readonly bodyHtml: string;
  readonly action?: { readonly label: string; readonly url: string };
  readonly footerHtml: string;
}): string {
  const button =
    options.action === undefined
      ? ''
      : `
      <tr>
        <td style="padding: 8px 0 24px;">
          <a href="${escapeHtml(options.action.url)}"
             style="display: inline-block; padding: 12px 20px; background-color: #0f172a; color: #ffffff; font-weight: 600; text-decoration: none; border-radius: 8px;">
            ${escapeHtml(options.action.label)}
          </a>
        </td>
      </tr>
      <tr>
        <td style="padding: 0 0 24px; font-size: 13px; line-height: 20px; color: #64748b;">
          If the button does not work, copy this address into your browser:<br />
          <span style="word-break: break-all; color: #334155;">${escapeHtml(options.action.url)}</span>
        </td>
      </tr>`;

  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>${escapeHtml(options.heading)}</title>
  </head>
  <body style="margin: 0; padding: 24px 12px; background-color: #f1f5f9; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; color: #0f172a;">
    <table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="max-width: 560px; margin: 0 auto; background-color: #ffffff; border-radius: 12px; border: 1px solid #e2e8f0;">
      <tr>
        <td style="padding: 28px 28px 0; font-size: 13px; font-weight: 600; letter-spacing: 0.08em; text-transform: uppercase; color: #64748b;">
          AI FieldOps
        </td>
      </tr>
      <tr>
        <td style="padding: 12px 28px 0;">
          <table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%">
            <tr>
              <td style="padding: 0 0 12px; font-size: 20px; line-height: 28px; font-weight: 700;">
                ${escapeHtml(options.heading)}
              </td>
            </tr>
            <tr>
              <td style="padding: 0 0 20px; font-size: 15px; line-height: 24px; color: #334155;">
                ${options.bodyHtml}
              </td>
            </tr>${button}
          </table>
        </td>
      </tr>
      <tr>
        <td style="padding: 0 28px 28px; border-top: 1px solid #e2e8f0;">
          <p style="margin: 20px 0 0; font-size: 13px; line-height: 20px; color: #64748b;">
            ${options.footerHtml}
          </p>
        </td>
      </tr>
    </table>
  </body>
</html>`;
}

export type VerifyEmailData = {
  readonly name: string;
  readonly organizationName: string;
  readonly url: string;
  readonly expiresInSeconds: number;
};

export function verifyEmailBody(data: VerifyEmailData): MailBody {
  const validFor = describeDuration(data.expiresInSeconds);

  return {
    subject: 'Confirm your email address',
    text: [
      `Hello ${data.name},`,
      '',
      `Confirm this address to finish setting up your AI FieldOps account for ${data.organizationName}.`,
      '',
      data.url,
      '',
      `This link works for ${validFor} and can be used once.`,
      '',
      'If you were not expecting this, you can ignore it — nothing changes until the link is used.',
    ].join('\n'),
    html: layout({
      heading: 'Confirm your email address',
      bodyHtml: `Hello ${escapeHtml(data.name)}, confirm this address to finish setting up your AI FieldOps account for <strong>${escapeHtml(data.organizationName)}</strong>.`,
      action: { label: 'Confirm email address', url: data.url },
      footerHtml: `This link works for ${escapeHtml(validFor)} and can be used once. If you were not expecting it, you can ignore this message — nothing changes until the link is used.`,
    }),
  };
}

export type ResetPasswordData = {
  readonly name: string;
  readonly url: string;
  readonly expiresInSeconds: number;
};

export function resetPasswordBody(data: ResetPasswordData): MailBody {
  const validFor = describeDuration(data.expiresInSeconds);

  return {
    subject: 'Reset your AI FieldOps password',
    text: [
      `Hello ${data.name},`,
      '',
      'Someone asked to reset the password for this account. Use the link below to choose a new one.',
      '',
      data.url,
      '',
      `This link works for ${validFor} and can be used once. Using it signs you out of every device.`,
      '',
      'If this was not you, no action is needed — your password has not changed. If you get these',
      'repeatedly, please tell your administrator.',
    ].join('\n'),
    html: layout({
      heading: 'Reset your password',
      bodyHtml: `Hello ${escapeHtml(data.name)}, someone asked to reset the password for this account. Choose a new one using the button below.`,
      action: { label: 'Choose a new password', url: data.url },
      // Stated plainly, because the surprising consequence is the one people report as a
      // bug: a reset revokes every session, including on devices they still trust.
      footerHtml: `This link works for ${escapeHtml(validFor)} and can be used once. Using it signs you out of every device. If this was not you, no action is needed — your password has not changed.`,
    }),
  };
}

export type PasswordChangedData = {
  readonly name: string;
  readonly changedAt: Date;
  readonly signInUrl: string;
};

/**
 * Sent after every successful password change or reset.
 *
 * This is a security control rather than a notification. It is the only signal a user
 * gets that someone else changed their password, and it is what turns a silent account
 * takeover into a reported one — so it is sent even though the person who just changed
 * their own password does not need telling.
 */
export function passwordChangedBody(data: PasswordChangedData): MailBody {
  const when = data.changedAt.toISOString().replace('T', ' ').slice(0, 16);

  return {
    subject: 'Your AI FieldOps password was changed',
    text: [
      `Hello ${data.name},`,
      '',
      `The password on your AI FieldOps account was changed on ${when} UTC.`,
      'All other devices have been signed out.',
      '',
      'If you made this change, nothing more is needed.',
      '',
      'If you did not, your account may be compromised. Reset your password immediately and',
      'contact your administrator:',
      '',
      data.signInUrl,
    ].join('\n'),
    html: layout({
      heading: 'Your password was changed',
      bodyHtml: `Hello ${escapeHtml(data.name)}, the password on your AI FieldOps account was changed on <strong>${escapeHtml(when)} UTC</strong>. All other devices have been signed out.`,
      action: { label: 'Go to sign in', url: data.signInUrl },
      footerHtml:
        'If you made this change, nothing more is needed. If you did not, your account may be compromised — reset your password immediately and contact your administrator.',
    }),
  };
}

export type TwoFactorChangedData = {
  readonly name: string;
  readonly enabled: boolean;
  readonly changedAt: Date;
  readonly signInUrl: string;
};

/** Same reasoning as {@link passwordChangedBody}: turning off a factor must be visible. */
export function twoFactorChangedBody(data: TwoFactorChangedData): MailBody {
  const when = data.changedAt.toISOString().replace('T', ' ').slice(0, 16);
  const what = data.enabled
    ? 'Two-step verification was turned on'
    : 'Two-step verification was turned off';

  return {
    subject: `${what} for your AI FieldOps account`,
    text: [
      `Hello ${data.name},`,
      '',
      `${what} for your AI FieldOps account on ${when} UTC.`,
      '',
      data.enabled
        ? 'Keep your recovery codes somewhere safe — they are how you get back in if you lose your phone.'
        : 'Your account is now protected by your password alone.',
      '',
      'If you did not make this change, reset your password immediately and contact your',
      'administrator:',
      '',
      data.signInUrl,
    ].join('\n'),
    html: layout({
      heading: what,
      bodyHtml: `Hello ${escapeHtml(data.name)}, ${escapeHtml(what.toLowerCase())} for your AI FieldOps account on <strong>${escapeHtml(when)} UTC</strong>. ${
        data.enabled
          ? 'Keep your recovery codes somewhere safe — they are how you get back in if you lose your phone.'
          : 'Your account is now protected by your password alone.'
      }`,
      footerHtml:
        'If you did not make this change, reset your password immediately and contact your administrator.',
    }),
  };
}
