import { PrismaClient } from '@prisma/client';
import { serverEnv } from './env/server';

/**
 * Prisma client singleton.
 *
 * Next.js hot-reloads modules on every edit in development, which without this
 * cache creates a fresh PrismaClient — and a fresh connection pool — each time,
 * until PostgreSQL starts refusing connections. Stashing the instance on
 * `globalThis` survives module reloads; production creates exactly one and does
 * not need the cache.
 */
const globalForPrisma = globalThis as unknown as { fieldopsPrisma?: PrismaClient };

function createClient(): PrismaClient {
  return new PrismaClient({
    // Query logging in development only: it is genuinely useful for spotting N+1
    // access patterns, and far too noisy (and slow) in production.
    log: serverEnv.isProduction
      ? [{ emit: 'stdout', level: 'error' }]
      : [
          { emit: 'stdout', level: 'warn' },
          { emit: 'stdout', level: 'error' },
        ],
  });
}

export const prisma: PrismaClient = globalForPrisma.fieldopsPrisma ?? createClient();

if (!serverEnv.isProduction) {
  globalForPrisma.fieldopsPrisma = prisma;
}
