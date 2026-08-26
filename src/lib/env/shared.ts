import { z } from 'zod';

/**
 * `.env` files cannot express "absent" — an unset optional variable is almost
 * always present as an empty string. Treating `''` as `undefined` is what makes
 * `DIFY_API_KEY=""` mean "AI not configured" rather than "AI configured with an
 * empty key", which would fail much later and far less clearly.
 */
export const emptyToUndefined = <T extends z.ZodTypeAny>(schema: T) =>
  z.preprocess((value) => (typeof value === 'string' && value.trim() === '' ? undefined : value), schema);

/** A URL that must be absolute, with no trailing slash, so joins are predictable. */
export const originSchema = z
  .string()
  .url('must be an absolute URL, for example http://localhost:3000')
  .transform((value) => value.replace(/\/+$/, ''));

export type EnvValidationIssue = { readonly key: string; readonly messages: readonly string[] };

/**
 * Renders Zod issues as an operator-readable report. This is deliberately
 * verbose: a misconfigured environment is the single most common reason a fresh
 * checkout fails to boot, and a good message here saves real debugging time.
 */
export function formatEnvIssues(scope: string, issues: readonly EnvValidationIssue[]): string {
  const lines = issues.map(({ key, messages }) => `  • ${key}: ${messages.join('; ')}`);

  return [
    '',
    `Invalid ${scope} environment configuration:`,
    '',
    ...lines,
    '',
    'Fix your .env file, then restart. See .env.example for the full reference',
    'and docs/SETUP.md for a step-by-step walkthrough.',
    '',
  ].join('\n');
}

export function toIssues(error: z.ZodError): EnvValidationIssue[] {
  return Object.entries(error.flatten().fieldErrors).map(([key, messages]) => ({
    key,
    messages: messages ?? ['invalid value'],
  }));
}
