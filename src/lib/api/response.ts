import { NextResponse } from 'next/server';
import { type AppError, clientSafeMessage, type ErrorCode, type FieldErrors } from '../errors';

/**
 * The wire format for every API route.
 *
 * A single discriminated envelope means clients have exactly one shape to handle,
 * and `code` — not a human-readable string — is what they branch on. Messages are
 * free to be rewritten for clarity without breaking a caller.
 */
export type ApiSuccess<T> = { readonly ok: true; readonly data: T };

export type ApiFailure = {
  readonly ok: false;
  readonly error: {
    readonly code: ErrorCode;
    readonly message: string;
    readonly fieldErrors?: FieldErrors;
    readonly details?: Readonly<Record<string, unknown>>;
    /** Always present, so a user can quote it and an operator can find the log line. */
    readonly requestId: string;
  };
};

export type ApiResponse<T> = ApiSuccess<T> | ApiFailure;

export function successResponse<T>(data: T, status = 200, headers?: HeadersInit): NextResponse {
  return NextResponse.json<ApiSuccess<T>>({ ok: true, data }, { status, headers });
}

/**
 * Serialises an AppError.
 *
 * Only `expose: true` messages survive; everything else becomes the generic
 * message plus the request id. `details` is forwarded unconditionally because the
 * type guarantees it is client-safe by construction — operator context lives in
 * `internalDetails`, which this function deliberately never reads.
 */
export function errorResponse(error: AppError, requestId: string): NextResponse {
  const headers = new Headers();

  if (error.retryAfterSeconds !== undefined) {
    headers.set('Retry-After', String(error.retryAfterSeconds));
  }

  // Never let an error response be cached: a 403 or 429 cached at a CDN would
  // outlive the condition that caused it.
  headers.set('Cache-Control', 'no-store');

  const body: ApiFailure = {
    ok: false,
    error: {
      code: error.code,
      message: clientSafeMessage(error),
      ...(error.fieldErrors ? { fieldErrors: error.fieldErrors } : {}),
      ...(error.details ? { details: error.details } : {}),
      requestId,
    },
  };

  return NextResponse.json<ApiFailure>(body, { status: error.httpStatus, headers });
}
