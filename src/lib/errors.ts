/**
 * Application error taxonomy.
 *
 * The central rule: an error carries a stable machine-readable `code`, an HTTP
 * status, and a message whose audience is explicit. `expose: true` means the
 * message was written for an end user and may cross the network. `expose: false`
 * means it may contain internal detail and must be replaced with a generic
 * message at the boundary, leaving only the request id to correlate with logs.
 *
 * That distinction is what prevents the two classic failure modes: leaking
 * database internals or stack traces to users, and showing users a useless
 * "something went wrong" for problems they could have fixed themselves.
 *
 * There are two detail channels and the split is load-bearing. `details` is
 * written for the client and is serialised onto the wire verbatim. `internalDetails`
 * is written for operators, goes only to logs, and never leaves the server. Any
 * context that describes our infrastructure belongs in the second one.
 *
 * This module is deliberately dependency-free (no Prisma, no Next) so it can be
 * imported from client components to render errors. Provider-specific mapping
 * lives in `src/lib/api/normalize-error.ts`, which is server-only.
 */

export const ERROR_CODES = [
  'VALIDATION_FAILED',
  'UNAUTHENTICATED',
  'TWO_FACTOR_REQUIRED',
  'FORBIDDEN',
  'NOT_FOUND',
  'CONFLICT',
  'VERSION_CONFLICT',
  'RATE_LIMITED',
  'PAYLOAD_TOO_LARGE',
  'UNSUPPORTED_MEDIA_TYPE',
  'DEPENDENCY_UNAVAILABLE',
  'AI_OUTPUT_REJECTED',
  'INTERNAL',
] as const;

export type ErrorCode = (typeof ERROR_CODES)[number];

/** Field-level validation messages, keyed by form field path. */
export type FieldErrors = Readonly<Record<string, readonly string[]>>;

export type AppErrorOptions = {
  /** Structured detail safe to send to the client. Never put secrets here. */
  readonly details?: Readonly<Record<string, unknown>>;
  /** Operator-only context. Logged, never serialised to a response. */
  readonly internalDetails?: Readonly<Record<string, unknown>>;
  readonly fieldErrors?: FieldErrors;
  readonly cause?: unknown;
  /** Seconds until a rate-limited or unavailable operation may be retried. */
  readonly retryAfterSeconds?: number;
};

export class AppError extends Error {
  readonly code: ErrorCode;
  readonly httpStatus: number;
  readonly expose: boolean;
  readonly details?: Readonly<Record<string, unknown>>;
  readonly internalDetails?: Readonly<Record<string, unknown>>;
  readonly fieldErrors?: FieldErrors;
  readonly retryAfterSeconds?: number;

  constructor(
    code: ErrorCode,
    httpStatus: number,
    message: string,
    expose: boolean,
    options: AppErrorOptions = {},
  ) {
    super(message, options.cause === undefined ? undefined : { cause: options.cause });
    this.name = 'AppError';
    this.code = code;
    this.httpStatus = httpStatus;
    this.expose = expose;
    this.details = options.details;
    this.internalDetails = options.internalDetails;
    this.fieldErrors = options.fieldErrors;
    this.retryAfterSeconds = options.retryAfterSeconds;
  }

  /** Distinguishes our errors from arbitrary thrown values across module boundaries. */
  static is(value: unknown): value is AppError {
    return value instanceof AppError;
  }
}

/**
 * Input failed validation. Always exposed — the user needs to know what to fix.
 * Messages are written as sentence fragments completing "<field> …", so the UI
 * can render them beside the field.
 */
export function validationError(message: string, fieldErrors?: FieldErrors): AppError {
  const options: AppErrorOptions = fieldErrors ? { fieldErrors } : {};
  return new AppError('VALIDATION_FAILED', 400, message, true, options);
}

/** No valid session. The client should redirect to sign-in. */
export function unauthenticatedError(message = 'Sign in to continue.'): AppError {
  return new AppError('UNAUTHENTICATED', 401, message, true);
}

/**
 * Password accepted but the second factor has not been satisfied. A distinct code
 * rather than a 401 so the client can route to the 2FA challenge instead of
 * restarting sign-in.
 */
export function twoFactorRequiredError(): AppError {
  return new AppError('TWO_FACTOR_REQUIRED', 401, 'Enter your authentication code to continue.', true);
}

/**
 * Authenticated but not permitted.
 *
 * Note this is used for cross-tenant access too, and the message deliberately
 * does not distinguish "does not exist" from "not yours" — that difference is an
 * enumeration oracle. See `notFoundError` for the counterpart rule.
 */
export function forbiddenError(message = 'You do not have access to this.'): AppError {
  return new AppError('FORBIDDEN', 403, message, true);
}

/**
 * Resource absent, or present but belonging to another tenant. Returning 404 in
 * both cases is intentional: a 403 for another tenant's record would confirm
 * that the record exists.
 */
export function notFoundError(what = 'That record'): AppError {
  return new AppError('NOT_FOUND', 404, `${what} could not be found.`, true);
}

/** The request conflicts with current state — for example a duplicate. */
export function conflictError(message: string, details?: Readonly<Record<string, unknown>>): AppError {
  const options: AppErrorOptions = details ? { details } : {};
  return new AppError('CONFLICT', 409, message, true, options);
}

/**
 * Optimistic-concurrency failure: the client's `version` is stale.
 *
 * Central to offline sync. The current server state is included so the client can
 * show a real comparison and let the technician decide, rather than silently
 * discarding somebody's work.
 */
export function versionConflictError(
  message = 'This record changed while you were offline.',
  details?: Readonly<Record<string, unknown>>,
): AppError {
  const options: AppErrorOptions = details ? { details } : {};
  return new AppError('VERSION_CONFLICT', 409, message, true, options);
}

export function rateLimitError(retryAfterSeconds: number): AppError {
  return new AppError(
    'RATE_LIMITED',
    429,
    'Too many attempts. Wait a moment and try again.',
    true,
    { retryAfterSeconds },
  );
}

export function payloadTooLargeError(limitBytes: number): AppError {
  const limitMb = Math.round((limitBytes / (1024 * 1024)) * 10) / 10;
  return new AppError('PAYLOAD_TOO_LARGE', 413, `That file is over the ${limitMb} MB limit.`, true, {
    details: { limitBytes },
  });
}

export function unsupportedMediaTypeError(accepted: readonly string[]): AppError {
  return new AppError(
    'UNSUPPORTED_MEDIA_TYPE',
    415,
    `That file type is not accepted. Allowed: ${accepted.join(', ')}.`,
    true,
    { details: { accepted } },
  );
}

/**
 * A dependency we do not control is unavailable (database, Redis, Dify).
 *
 * `dependency` is recorded for logs but the exposed message stays generic: which
 * internal systems exist, and which are currently down, is not information to
 * hand out freely.
 */
export function dependencyUnavailableError(dependency: string, cause?: unknown): AppError {
  return new AppError(
    'DEPENDENCY_UNAVAILABLE',
    503,
    'That feature is temporarily unavailable. Try again shortly.',
    true,
    { internalDetails: { dependency }, cause, retryAfterSeconds: 30 },
  );
}

/**
 * A model responded but its output failed schema validation, so it was discarded.
 *
 * Exists as a first-class error because "the AI returned something unusable" is a
 * normal, expected condition that must be handled explicitly — never papered over
 * by acting on unvalidated output.
 *
 * `reason` is operator-only: it can quote raw model output, which is untrusted text
 * and has no business being reflected back through our own API.
 */
export function aiOutputRejectedError(
  reason: string,
  internalDetails?: Readonly<Record<string, unknown>>,
): AppError {
  return new AppError(
    'AI_OUTPUT_REJECTED',
    422,
    'Automatic analysis could not be completed. A person will review this.',
    true,
    { internalDetails: { reason, ...internalDetails } },
  );
}

/**
 * Unexpected failure. Never exposed: `message` is for operators, and the boundary
 * substitutes a generic message plus the request id.
 */
export function internalError(message: string, cause?: unknown): AppError {
  return new AppError('INTERNAL', 500, message, false, { cause });
}

/** The generic text shown to users in place of a non-exposable message. */
export const GENERIC_ERROR_MESSAGE =
  'Something went wrong on our side. The problem has been logged.';

/** Message safe to display for any error, exposed or not. */
export function clientSafeMessage(error: AppError): string {
  return error.expose ? error.message : GENERIC_ERROR_MESSAGE;
}
