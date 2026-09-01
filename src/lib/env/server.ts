import { z } from 'zod';
import { emptyToUndefined, formatEnvIssues, originSchema, toIssues } from './shared';

/**
 * Server-only configuration.
 *
 * Importing this module from client code is a security bug, not a style problem:
 * it would inline database credentials and API keys into the browser bundle. The
 * guard below turns that mistake into an immediate, obvious failure rather than
 * a silent leak. Client-safe values live in `./client`.
 */
if (typeof window !== 'undefined') {
  throw new Error(
    "'@/lib/env/server' was imported from client code, which would leak secrets " +
      "into the browser bundle. Import '@/lib/env/client' instead, or move this " +
      'logic into a server component, route handler, or server action.',
  );
}

const serverEnvSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),

  // --- Core, always required -----------------------------------------------
  DATABASE_URL: z
    .string()
    .min(1, 'is required')
    .refine(
      (value) => value.startsWith('postgresql://') || value.startsWith('postgres://'),
      'must be a PostgreSQL connection string starting with postgresql://',
    ),

  REDIS_URL: z
    .string()
    .min(1, 'is required')
    .refine(
      (value) => value.startsWith('redis://') || value.startsWith('rediss://'),
      'must be a Redis connection string starting with redis://',
    ),

  AUTH_SECRET: z
    .string()
    .min(
      32,
      'must be at least 32 characters — generate one with: ' +
        `node -e "console.log(require('crypto').randomBytes(32).toString('base64url'))"`,
    ),

  APP_URL: originSchema,

  // --- Dify AI orchestration, optional until Day 4 -------------------------
  DIFY_API_URL: emptyToUndefined(originSchema.optional()),
  DIFY_API_KEY: emptyToUndefined(z.string().min(8, 'looks too short to be a real key').optional()),
  // Per-workflow IDs: each identifies a specific Dify workflow by its UUID.
  // Obtainable from Dify Dashboard → Workflow → Settings → API Access.
  DIFY_WORKFLOW_COMPLAINT_ANALYSIS: emptyToUndefined(z.string().optional()),
  DIFY_WORKFLOW_TECHNICIAN_RECOMMENDATION: emptyToUndefined(z.string().optional()),
  DIFY_WORKFLOW_JOB_SUMMARY: emptyToUndefined(z.string().optional()),
  DIFY_WORKFLOW_BUSINESS_ANALYST: emptyToUndefined(z.string().optional()),
  // Per-workflow API keys: each Udify/Dify app has its own key.
  DIFY_API_KEY_COMPLAINT_ANALYSIS: emptyToUndefined(z.string().optional()),
  DIFY_API_KEY_TECHNICIAN_RECOMMENDATION: emptyToUndefined(z.string().optional()),
  DIFY_API_KEY_JOB_SUMMARY: emptyToUndefined(z.string().optional()),
  DIFY_API_KEY_BUSINESS_ANALYST: emptyToUndefined(z.string().optional()),
  // --- Google Gemini (free tier) — replaces Dify when credits run out ------
  GEMINI_API_KEY: emptyToUndefined(z.string().min(10, 'looks too short to be a real key').optional()),

  // --- Email, optional until Day 2 -----------------------------------------
  SMTP_HOST: emptyToUndefined(z.string().min(1).optional()),
  SMTP_PORT: emptyToUndefined(z.coerce.number().int().positive().max(65535).optional()),
  SMTP_USER: emptyToUndefined(z.string().min(1).optional()),
  SMTP_PASSWORD: emptyToUndefined(z.string().min(1).optional()),
  SMTP_FROM: emptyToUndefined(z.string().min(1).optional()),

  // --- Web Push, optional until Day 5 --------------------------------------
  VAPID_PRIVATE_KEY: emptyToUndefined(z.string().min(1).optional()),
  VAPID_SUBJECT: emptyToUndefined(z.string().min(1).optional()),
});

type RawServerEnv = z.infer<typeof serverEnvSchema>;

function loadServerEnv(): RawServerEnv {
  const parsed = serverEnvSchema.safeParse(process.env);

  if (!parsed.success) {
    // Thrown, not logged-and-continued: booting with invalid configuration is
    // never the safer option.
    throw new Error(formatEnvIssues('server', toIssues(parsed.error)));
  }

  return parsed.data;
}

const raw = loadServerEnv();

/**
 * Capability flags, derived once. Call sites ask "is email configured?" rather
 * than re-deriving that from four separate variables, so the definition of
 * "configured" cannot drift between features.
 */  const features = {
  ai: Boolean(raw.GEMINI_API_KEY || (raw.DIFY_API_URL && (
    raw.DIFY_API_KEY_COMPLAINT_ANALYSIS ||
    raw.DIFY_API_KEY_TECHNICIAN_RECOMMENDATION ||
    raw.DIFY_API_KEY_JOB_SUMMARY ||
    raw.DIFY_API_KEY_BUSINESS_ANALYST
  ))),
  email: Boolean(raw.SMTP_HOST && raw.SMTP_PORT && raw.SMTP_FROM),
  webPush: Boolean(raw.VAPID_PRIVATE_KEY && raw.VAPID_SUBJECT),
} as const;

export const serverEnv = Object.freeze({
  ...raw,
  isProduction: raw.NODE_ENV === 'production',
  isDevelopment: raw.NODE_ENV === 'development',
  isTest: raw.NODE_ENV === 'test',
  features,
});

export type ServerEnv = typeof serverEnv;
export { serverEnvSchema };
