import '@testing-library/jest-dom/vitest';

// Deterministic, obviously-fake configuration for the test environment. Real values
// are never required to run unit tests, which keeps CI free of secrets.
process.env.DATABASE_URL = 'postgresql://fieldops:fieldops@localhost:5432/fieldops_test?schema=public';
process.env.REDIS_URL = 'redis://localhost:6379';
process.env.AUTH_SECRET = 'test-auth-secret-value-that-is-long-enough-1234567890';
process.env.APP_URL = 'http://localhost:3000';
(process.env as Record<string, string | undefined>).NODE_ENV = 'test';

// Optional integrations are explicitly unset rather than merely unmentioned. A stray
// SMTP_HOST or DIFY_API_KEY in a developer's shell would otherwise flip a capability
// flag mid-suite and, worse, point a test at a real service.
for (const key of [
  'DIFY_API_URL',
  'DIFY_API_KEY',
  'DIFY_WORKFLOW_COMPLAINT_ANALYSIS',
  'DIFY_WORKFLOW_TECHNICIAN_RECOMMENDATION',
  'DIFY_WORKFLOW_JOB_SUMMARY',
  'DIFY_WORKFLOW_BUSINESS_ANALYST',
  'SMTP_HOST',
  'SMTP_PORT',
  'SMTP_USER',
  'SMTP_PASSWORD',
  'SMTP_FROM',
  'VAPID_PRIVATE_KEY',
  'VAPID_SUBJECT',
]) {
  delete process.env[key];
}
