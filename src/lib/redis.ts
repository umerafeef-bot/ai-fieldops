import Redis, { type RedisOptions } from 'ioredis';
import { serverEnv } from './env/server';
import { logger } from './logger';

/**
 * Redis client singleton.
 *
 * Two decisions worth stating:
 *
 * 1. `lazyConnect`. The module must not open a socket when it is imported.
 *    `next build` imports every route module to collect metadata, so an eager
 *    connection would make the production build depend on a running Redis — the
 *    build would fail on any CI machine without one.
 *
 * 2. Redis is treated as optional infrastructure. It backs rate limiting and
 *    background jobs, both of which have defined degraded behaviour. A Redis
 *    outage must not take the whole application down, so callers get `null` from
 *    `tryGetRedis()` and decide what to do — rate limiting, for instance, fails
 *    closed on writes and open on reads.
 */
const globalForRedis = globalThis as unknown as { fieldopsRedis?: Redis };

const options: RedisOptions = {
  lazyConnect: true,
  // BullMQ requires this to be null; keeping it consistent avoids surprises when
  // the queue lands on Day 3.
  maxRetriesPerRequest: null,
  enableOfflineQueue: false,
  connectTimeout: 5_000,
  retryStrategy(attempt) {
    // Exponential backoff capped at 5s. Returning a number keeps retrying;
    // returning null would give up permanently, which is wrong for a service
    // that may simply be restarting.
    return Math.min(attempt * 200, 5_000);
  },
};

function createClient(): Redis {
  const client = new Redis(serverEnv.REDIS_URL, options);

  // Without a listener, ioredis emits 'error' as an unhandled event and crashes
  // the process. Logging and continuing is the correct behaviour for optional
  // infrastructure.
  client.on('error', (error: Error) => {
    logger.warn('Redis connection error', { error, dependency: 'redis' });
  });

  client.on('connect', () => {
    logger.debug('Redis connected');
  });

  return client;
}

export function getRedis(): Redis {
  const existing = globalForRedis.fieldopsRedis ?? createClient();
  if (!serverEnv.isProduction) globalForRedis.fieldopsRedis = existing;
  return existing;
}

/**
 * Returns a connected client, or null if Redis cannot be reached.
 *
 * Callers must handle null. That is the point: it makes the degraded path
 * explicit at every call site instead of throwing from deep inside a feature.
 */
export async function tryGetRedis(): Promise<Redis | null> {
  const client = getRedis();

  if (client.status === 'ready') return client;

  try {
    if (client.status === 'end' || client.status === 'wait') {
      await client.connect();
    }
    await client.ping();
    return client;
  } catch (error) {
    logger.warn('Redis unavailable, continuing in degraded mode', {
      error,
      dependency: 'redis',
    });
    return null;
  }
}
