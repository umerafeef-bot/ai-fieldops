import { z } from 'zod';
import { emptyToUndefined, formatEnvIssues, toIssues } from './shared';

/**
 * Client-safe configuration.
 *
 * Every value here is compiled into the browser bundle and is therefore public.
 * Adding anything sensitive to this file exposes it to every visitor.
 *
 * Note the explicit property access below: Next.js replaces `process.env.NEXT_PUBLIC_*`
 * at build time by static text substitution, so it cannot see dynamic lookups
 * like `process.env[key]`. Spreading `process.env` would silently yield undefined
 * in the browser.
 */
const clientEnvSchema = z.object({
  NEXT_PUBLIC_VAPID_PUBLIC_KEY: emptyToUndefined(z.string().min(1).optional()),
});

const parsed = clientEnvSchema.safeParse({
  NEXT_PUBLIC_VAPID_PUBLIC_KEY: process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY,
});

if (!parsed.success) {
  throw new Error(formatEnvIssues('client', toIssues(parsed.error)));
}

export const clientEnv = Object.freeze({
  ...parsed.data,
  /** Whether the browser can subscribe to push notifications at all. */
  webPushAvailable: Boolean(parsed.data.NEXT_PUBLIC_VAPID_PUBLIC_KEY),
});

export type ClientEnv = typeof clientEnv;
export { clientEnvSchema };
