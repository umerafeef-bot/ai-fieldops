/* eslint-disable no-console -- this module is the single sanctioned console boundary */
import { serverEnv } from './env/server';

/**
 * Structured logging.
 *
 * One place in the codebase writes to stdout; everywhere else calls this. That
 * matters for two reasons: log output stays machine-parseable in production
 * (JSON lines, ready for any aggregator), and every field passes through
 * redaction on the way out.
 *
 * Redaction is a security control, not a convenience. Passwords, tokens, session
 * cookies and hashes reach log call sites constantly — usually inside a spread
 * request body or a caught database error — and a log file is a far softer target
 * than a database. The default is therefore to redact by key name, so a new
 * sensitive field is protected before anyone remembers to think about it.
 */

export type LogLevel = 'debug' | 'info' | 'warn' | 'error';

const LEVEL_SEVERITY: Readonly<Record<LogLevel, number>> = {
  debug: 10,
  info: 20,
  warn: 30,
  error: 40,
};

/** Debug output is noise in production and useful everywhere else. */
const MINIMUM_LEVEL: LogLevel = serverEnv.isProduction ? 'info' : 'debug';

/**
 * Keys whose values are replaced with `[redacted]`, matched case-insensitively
 * anywhere in the key. Broad by design: a false positive costs a little
 * debugging convenience, a false negative writes a credential to disk.
 */
const REDACTED_KEY_PATTERN =
  /pass(word|hash)?|secret|token|authorization|cookie|apikey|api_key|credential|privatekey|private_key|otp|totp|recoverycode|sessionid|refresh/i;

const REDACTED = '[redacted]';
const MAX_DEPTH = 6;
const MAX_STRING_LENGTH = 2000;
const MAX_ARRAY_ITEMS = 50;

export type LogContext = Record<string, unknown>;

/**
 * Recursively redacts sensitive keys and bounds output size.
 *
 * Size bounding is not cosmetic: a logged base64 photo upload or a full Prisma
 * error containing an entire result set can push a log line into the megabytes
 * and take an aggregator down with it.
 */
export function redact(value: unknown, depth = 0): unknown {
  if (value === null || value === undefined) return value;

  if (typeof value === 'string') {
    return value.length > MAX_STRING_LENGTH
      ? `${value.slice(0, MAX_STRING_LENGTH)}…[${value.length} chars truncated]`
      : value;
  }

  if (typeof value === 'number' || typeof value === 'boolean') return value;
  if (typeof value === 'bigint') return value.toString();
  if (typeof value === 'function' || typeof value === 'symbol') return `[${typeof value}]`;

  if (value instanceof Date) return value.toISOString();

  if (value instanceof Error) {
    return {
      name: value.name,
      message: value.message,
      // Kept in production too. Log output never reaches a client, and a 500
      // without a stack is a 500 nobody can fix. Length is bounded above.
      stack: value.stack,
      cause: value.cause === undefined ? undefined : redact(value.cause, depth + 1),
    };
  }

  if (depth >= MAX_DEPTH) return '[max depth]';

  if (Array.isArray(value)) {
    const items = value.slice(0, MAX_ARRAY_ITEMS).map((item) => redact(item, depth + 1));
    return value.length > MAX_ARRAY_ITEMS
      ? [...items, `…[${value.length - MAX_ARRAY_ITEMS} more]`]
      : items;
  }

  if (typeof value === 'object') {
    const output: Record<string, unknown> = {};
    for (const [key, nested] of Object.entries(value as Record<string, unknown>)) {
      output[key] = REDACTED_KEY_PATTERN.test(key) ? REDACTED : redact(nested, depth + 1);
    }
    return output;
  }

  return '[unserialisable]';
}

function write(level: LogLevel, message: string, context: LogContext): void {
  if (LEVEL_SEVERITY[level] < LEVEL_SEVERITY[MINIMUM_LEVEL]) return;

  const safeContext = redact(context) as LogContext;

  if (serverEnv.isProduction) {
    // One JSON object per line: the format every log aggregator understands.
    console.log(
      JSON.stringify({ level, time: new Date().toISOString(), message, ...safeContext }),
    );
    return;
  }

  // Development: readable first, parseable second.
  const detail = Object.keys(safeContext).length > 0 ? ` ${JSON.stringify(safeContext)}` : '';
  const line = `${level.toUpperCase().padEnd(5)} ${message}${detail}`;

  if (level === 'error') console.error(line);
  else if (level === 'warn') console.warn(line);
  else console.log(line);
}

export type Logger = {
  readonly debug: (message: string, context?: LogContext) => void;
  readonly info: (message: string, context?: LogContext) => void;
  readonly warn: (message: string, context?: LogContext) => void;
  /**
   * `cause` accepts anything that was thrown, not just an Error — a rejected
   * promise can carry any value at all, and the one time it is a string is
   * exactly the time you need it logged.
   */
  readonly error: (message: string, cause?: unknown, context?: LogContext) => void;
  /** Returns a logger that stamps every entry with `bindings`. */
  readonly child: (bindings: LogContext) => Logger;
};

function createLogger(bindings: LogContext = {}): Logger {
  return {
    debug: (message, context) => write('debug', message, { ...bindings, ...context }),
    info: (message, context) => write('info', message, { ...bindings, ...context }),
    warn: (message, context) => write('warn', message, { ...bindings, ...context }),
    error: (message, cause, context) =>
      write('error', message, {
        ...bindings,
        ...context,
        ...(cause === undefined ? {} : { err: cause }),
      }),
    child: (extra) => createLogger({ ...bindings, ...extra }),
  };
}

export const logger = createLogger();
