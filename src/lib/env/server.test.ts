// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { serverEnv, serverEnvSchema } from './server';
import { emptyToUndefined, formatEnvIssues, originSchema, toIssues } from './shared';
import { z } from 'zod';

/**
 * Node environment is mandatory here, not a preference: `./server` throws on import
 * if `window` exists, which is the guard that stops secrets reaching the browser
 * bundle. Under jsdom this file would fail at the import line — and that is the guard
 * working, not a broken test.
 *
 * A misconfigured `.env` is the most common reason a fresh checkout will not boot, so
 * these tests care as much about the quality of the failure message as about the
 * validation itself.
 */
const VALID = {
  NODE_ENV: 'test',
  DATABASE_URL: 'postgresql://fieldops:fieldops@localhost:5432/fieldops?schema=public',
  REDIS_URL: 'redis://localhost:6379',
  AUTH_SECRET: 'a'.repeat(32),
  APP_URL: 'http://localhost:3000',
} as const;

const parse = (overrides: Record<string, unknown> = {}) =>
  serverEnvSchema.safeParse({ ...VALID, ...overrides });

describe('server env schema', () => {
  it('accepts the smallest configuration that can actually run', () => {
    const result = parse();
    expect(result.success).toBe(true);
  });

  it('ignores the hundreds of unrelated variables a real process carries', () => {
    // Not `.strict()`: PATH, HOME and CI runner noise must not fail the boot.
    expect(parse({ PATH: '/usr/bin', SOME_CI_TOKEN: 'x' }).success).toBe(true);
  });

  it('requires the four things without which nothing works', () => {
    for (const key of ['DATABASE_URL', 'REDIS_URL', 'AUTH_SECRET', 'APP_URL'] as const) {
      const result = parse({ [key]: undefined });
      expect(result.success).toBe(false);
      if (!result.success) {
        expect(Object.keys(result.error.flatten().fieldErrors)).toContain(key);
      }
    }
  });

  it('rejects a connection string for the wrong database', () => {
    // The failure otherwise surfaces as an opaque Prisma error at the first query.
    expect(parse({ DATABASE_URL: 'mysql://root@localhost:3306/db' }).success).toBe(false);
    expect(parse({ DATABASE_URL: 'localhost:5432' }).success).toBe(false);
    expect(parse({ DATABASE_URL: 'postgres://u:p@localhost:5432/db' }).success).toBe(true);
  });

  it('rejects a Redis URL that is not one', () => {
    expect(parse({ REDIS_URL: 'http://localhost:6379' }).success).toBe(false);
    expect(parse({ REDIS_URL: 'rediss://localhost:6380' }).success).toBe(true);
  });

  it('refuses a session secret short enough to brute force', () => {
    expect(parse({ AUTH_SECRET: 'too-short' }).success).toBe(false);
    expect(parse({ AUTH_SECRET: 'a'.repeat(31) }).success).toBe(false);
    expect(parse({ AUTH_SECRET: 'a'.repeat(32) }).success).toBe(true);
  });

  it('tells the operator how to generate a secret instead of just saying no', () => {
    const result = parse({ AUTH_SECRET: 'nope' });
    expect(result.success).toBe(false);
    if (!result.success) {
      const message = result.error.flatten().fieldErrors.AUTH_SECRET?.join(' ') ?? '';
      expect(message).toContain('randomBytes');
    }
  });

  it('insists on an absolute APP_URL and normalises the trailing slash away', () => {
    expect(parse({ APP_URL: '/app' }).success).toBe(false);
    const result = parse({ APP_URL: 'https://fieldops.example.com///' });
    expect(result.success).toBe(true);
    if (result.success) {
      // Every URL join in the app assumes no trailing slash.
      expect(result.data.APP_URL).toBe('https://fieldops.example.com');
    }
  });

  it('defaults NODE_ENV rather than failing on a bare shell', () => {
    const result = parse({ NODE_ENV: undefined });
    expect(result.success).toBe(true);
    if (result.success) expect(result.data.NODE_ENV).toBe('development');
    expect(parse({ NODE_ENV: 'staging' }).success).toBe(false);
  });
});

describe('optional integrations', () => {
  it('reads an empty string as "not configured"', () => {
    // `DIFY_API_KEY=""` in a .env file means absent, not "configured with nothing".
    const result = parse({ DIFY_API_URL: '', DIFY_API_KEY: '   ', SMTP_HOST: '' });
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.DIFY_API_URL).toBeUndefined();
      expect(result.data.DIFY_API_KEY).toBeUndefined();
      expect(result.data.SMTP_HOST).toBeUndefined();
    }
  });

  it('still validates an optional value once it is present', () => {
    expect(parse({ DIFY_API_URL: 'not-a-url' }).success).toBe(false);
    expect(parse({ DIFY_API_KEY: 'short' }).success).toBe(false);
    expect(
      parse({ DIFY_API_URL: 'http://localhost/v1', DIFY_API_KEY: 'app-1234567890' }).success,
    ).toBe(true);
  });

  it('accepts Dify workflow IDs as optional strings', () => {
    const result = parse({
      DIFY_API_URL: 'http://localhost/v1',
      DIFY_API_KEY: 'app-1234567890',
      DIFY_WORKFLOW_COMPLAINT_ANALYSIS: 'wf-aaa',
      DIFY_WORKFLOW_TECHNICIAN_RECOMMENDATION: 'wf-bbb',
      DIFY_WORKFLOW_JOB_SUMMARY: 'wf-ccc',
      DIFY_WORKFLOW_BUSINESS_ANALYST: 'wf-ddd',
    });
    expect(result.success).toBe(true);
  });

  it('treats empty workflow IDs as absent', () => {
    const result = parse({
      DIFY_WORKFLOW_COMPLAINT_ANALYSIS: '',
      DIFY_WORKFLOW_TECHNICIAN_RECOMMENDATION: '  ',
    });
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.DIFY_WORKFLOW_COMPLAINT_ANALYSIS).toBeUndefined();
      expect(result.data.DIFY_WORKFLOW_TECHNICIAN_RECOMMENDATION).toBeUndefined();
    }
  });

  it('coerces a port from the string a shell always gives us', () => {
    const result = parse({ SMTP_PORT: '1025' });
    expect(result.success).toBe(true);
    if (result.success) expect(result.data.SMTP_PORT).toBe(1025);
    expect(parse({ SMTP_PORT: '0' }).success).toBe(false);
    expect(parse({ SMTP_PORT: '99999' }).success).toBe(false);
    expect(parse({ SMTP_PORT: 'smtp' }).success).toBe(false);
  });
});

describe('the loaded singleton', () => {
  it('reports the test environment and no configured integrations', () => {
    // Unit tests must never require real credentials, so every feature flag is off.
    expect(serverEnv.isTest).toBe(true);
    expect(serverEnv.isProduction).toBe(false);
    expect(serverEnv.features).toEqual({ ai: false, email: false, webPush: false });
  });

  it('is frozen, so nothing can reconfigure the process at runtime', () => {
    expect(Object.isFrozen(serverEnv)).toBe(true);
  });

  it('includes workflow IDs in the parsed schema when provided', () => {
    // emptyToUndefined strips absent values, so the keys are not on the
    // frozen singleton when the env vars are deleted. Test the schema instead.
    const result = parse({
      DIFY_WORKFLOW_COMPLAINT_ANALYSIS: 'wf-aaa',
      DIFY_WORKFLOW_TECHNICIAN_RECOMMENDATION: 'wf-bbb',
      DIFY_WORKFLOW_JOB_SUMMARY: 'wf-ccc',
      DIFY_WORKFLOW_BUSINESS_ANALYST: 'wf-ddd',
    });
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.DIFY_WORKFLOW_COMPLAINT_ANALYSIS).toBe('wf-aaa');
      expect(result.data.DIFY_WORKFLOW_TECHNICIAN_RECOMMENDATION).toBe('wf-bbb');
      expect(result.data.DIFY_WORKFLOW_JOB_SUMMARY).toBe('wf-ccc');
      expect(result.data.DIFY_WORKFLOW_BUSINESS_ANALYST).toBe('wf-ddd');
    }
  });
});

describe('shared helpers', () => {
  it('reports every offending key at once, and says where to look', () => {
    const result = parse({ DATABASE_URL: 'mysql://x', AUTH_SECRET: 'nope' });
    expect(result.success).toBe(false);
    if (!result.success) {
      const report = formatEnvIssues('server', toIssues(result.error));
      // One boot, one complete list — not a game of fix-one-restart-repeat.
      expect(report).toContain('DATABASE_URL');
      expect(report).toContain('AUTH_SECRET');
      expect(report).toContain('.env.example');
      expect(report).toContain('docs/SETUP.md');
    }
  });

  it('names a key even when Zod offers no message of its own', () => {
    const result = z.object({ A: z.string() }).safeParse({});
    expect(result.success).toBe(false);
    if (!result.success) {
      const issues = toIssues(result.error);
      expect(issues.map((issue) => issue.key)).toEqual(['A']);
      // A key with an empty message list would print `• A:` and help nobody.
      expect(issues[0]?.messages.length).toBeGreaterThan(0);
    }
  });

  it('leaves a genuinely absent value absent rather than inventing one', () => {
    const schema = emptyToUndefined(z.string().min(2).optional());
    expect(schema.safeParse(undefined).success).toBe(true);
    expect(schema.parse('  ')).toBeUndefined();
    expect(schema.parse('ok')).toBe('ok');
  });

  it('strips trailing slashes from an origin but keeps the path', () => {
    expect(originSchema.parse('https://example.com/')).toBe('https://example.com');
    expect(originSchema.parse('https://example.com/v1/')).toBe('https://example.com/v1');
  });
});
