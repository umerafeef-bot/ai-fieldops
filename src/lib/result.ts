import { type AppError } from './errors';

/**
 * Explicit success/failure type for operations whose failure is an expected part
 * of the domain rather than an exception.
 *
 * Used where a caller must be forced to consider failure — validating AI output,
 * applying an offline mutation that may conflict, reserving a queue item another
 * dispatcher may already hold. Genuinely unexpected conditions still throw;
 * wrapping everything in a Result just relocates the problem.
 */
export type Result<T, E = AppError> =
  | { readonly ok: true; readonly value: T }
  | { readonly ok: false; readonly error: E };

export function ok<T>(value: T): Result<T, never> {
  return { ok: true, value };
}

export function err<E>(error: E): Result<never, E> {
  return { ok: false, error };
}

export function isOk<T, E>(result: Result<T, E>): result is { ok: true; value: T } {
  return result.ok;
}

export function isErr<T, E>(result: Result<T, E>): result is { ok: false; error: E } {
  return !result.ok;
}

/** Maps the success value, leaving a failure untouched. */
export function mapResult<T, U, E>(result: Result<T, E>, fn: (value: T) => U): Result<U, E> {
  return result.ok ? ok(fn(result.value)) : result;
}

/** Returns the value, or `fallback` on failure. */
export function unwrapOr<T, E>(result: Result<T, E>, fallback: T): T {
  return result.ok ? result.value : fallback;
}

/**
 * Returns the value or throws the error.
 *
 * Use only where failure genuinely is exceptional — the point of Result is to
 * make handling deliberate, and reaching for this everywhere defeats it.
 */
export function unwrapOrThrow<T>(result: Result<T, AppError>): T {
  if (result.ok) return result.value;
  throw result.error;
}
