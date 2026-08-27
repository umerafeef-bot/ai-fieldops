import { randomUUID } from 'node:crypto';
import type { NextRequest } from 'next/server';
import type { z } from 'zod';
import { AppError, payloadTooLargeError, unsupportedMediaTypeError, validationError } from '../errors';
import { logger as rootLogger, type Logger } from '../logger';
import { assertSameOrigin } from '../security/origin';
import { fieldErrorsFromZod, normalizeError } from './normalize-error';
import { errorResponse } from './response';

/**
 * The single entry point for every API route.
 *
 * Routes get one guarantee: by the time the handler body runs, inputs are parsed
 * and typed, and by the time it returns, any failure has become a correct status
 * code with a logged, correlatable error. Nothing about that is optional per route,
 * because "the one endpoint that forgot to validate" is how these systems break.
 *
 * Responsibilities, in order: assign a request id, refuse cross-origin state changes,
 * guard the body (content type, declared size, actual size), parse params/query/body
 * through Zod, run the handler, and translate anything thrown. Timing and outcome are
 * logged once per request at a single place.
 */

/** 1 MiB. Generous for JSON; file uploads go through their own multipart route. */
export const DEFAULT_MAX_BODY_BYTES = 1024 * 1024;

/** Methods where a request body is meaningful. */
const BODY_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

const JSON_CONTENT_TYPES = ['application/json'];

export type RouteContext<TParams, TQuery, TBody> = {
  readonly request: NextRequest;
  readonly params: TParams;
  readonly query: TQuery;
  readonly body: TBody;
  readonly requestId: string;
  /** Pre-bound with requestId, method and path so route logs correlate for free. */
  readonly logger: Logger;
};

export type RouteConfig<TParams, TQuery, TBody> = {
  /** Schema for dynamic path segments. Coerce here; segments arrive as strings. */
  readonly params?: z.ZodType<TParams>;
  /** Schema for the query string, given as a flat record of the first value per key. */
  readonly query?: z.ZodType<TQuery>;
  /** Schema for the JSON body. Its presence is what makes a body required. */
  readonly body?: z.ZodType<TBody>;
  readonly maxBodyBytes?: number;
  /**
   * Cross-site request forgery policy. Defaults to `same-origin`.
   *
   * On by default and opted out of per route, rather than the reverse. An endpoint that
   * forgets to opt *in* is silently unprotected and looks fine in review; an endpoint
   * that writes `csrf: 'exempt'` has to say so in a diff, next to a reason.
   *
   * `exempt` is for callers that legitimately are not our origin and authenticate some
   * other way — a signed webhook, say. It must never be used to quiet a failing
   * browser request: that failure is the check working.
   */
  readonly csrf?: 'same-origin' | 'exempt';
};

export type RouteHandler<TParams, TQuery, TBody> = (
  context: RouteContext<TParams, TQuery, TBody>,
) => Promise<Response> | Response;

/** What Next passes as the second argument to a route handler. */
type NextRouteArgs = { readonly params?: Record<string, string | string[]> };

/**
 * Flattens URLSearchParams to a record.
 *
 * Repeated keys collapse to the first value. That is a deliberate simplification:
 * no endpoint in this system takes a repeated query parameter, and silently
 * accepting arrays would let a caller smuggle an unexpected shape past a schema
 * written for scalars. An endpoint that genuinely needs a list takes a
 * comma-separated string and splits it in its own schema.
 */
function searchParamsToRecord(url: URL): Record<string, string> {
  const record: Record<string, string> = {};
  for (const [key, value] of url.searchParams) {
    if (!(key in record)) record[key] = value;
  }
  return record;
}

function parseWith<T>(schema: z.ZodType<T>, value: unknown, label: string): T {
  const result = schema.safeParse(value);
  if (result.success) return result.data;

  throw validationError(
    label === 'body'
      ? 'Some of those details need attention.'
      : `The request ${label} was not valid.`,
    fieldErrorsFromZod(result.error),
  );
}

async function readJsonBody(request: NextRequest, maxBytes: number): Promise<unknown> {
  const contentType = request.headers.get('content-type');
  const mediaType = contentType?.split(';')[0]?.trim().toLowerCase() ?? '';

  if (!JSON_CONTENT_TYPES.includes(mediaType)) {
    throw unsupportedMediaTypeError(JSON_CONTENT_TYPES);
  }

  // Cheap rejection first: trust the declared length enough to refuse early, but
  // never enough to skip measuring what actually arrived.
  const declaredLength = request.headers.get('content-length');
  if (declaredLength !== null) {
    const declared = Number(declaredLength);
    if (Number.isFinite(declared) && declared > maxBytes) {
      throw payloadTooLargeError(maxBytes);
    }
  }

  const raw = await request.text();
  if (Buffer.byteLength(raw, 'utf8') > maxBytes) {
    throw payloadTooLargeError(maxBytes);
  }

  if (raw.length === 0) {
    throw validationError('A request body is required.');
  }

  try {
    return JSON.parse(raw) as unknown;
  } catch {
    throw validationError('The request body was not valid JSON.');
  }
}

export function defineRoute<TParams = undefined, TQuery = undefined, TBody = undefined>(
  config: RouteConfig<TParams, TQuery, TBody>,
  handler: RouteHandler<TParams, TQuery, TBody>,
): (request: NextRequest, args?: NextRouteArgs) => Promise<Response> {
  return async function route(request: NextRequest, args?: NextRouteArgs): Promise<Response> {
    // Honour an upstream id so a request can be traced across services, but fall
    // back to generating one. Length-capped because it is echoed to clients and
    // written to logs, and neither should accept unbounded caller-controlled text.
    const inboundId = request.headers.get('x-request-id');
    const requestId =
      inboundId && inboundId.length > 0 && inboundId.length <= 200 ? inboundId : randomUUID();

    const url = new URL(request.url);
    const log = rootLogger.child({
      requestId,
      method: request.method,
      path: url.pathname,
    });
    const startedAt = Date.now();

    try {
      // First, and before the body is read: a forged request should be refused without
      // this process spending work on its payload.
      if (config.csrf !== 'exempt') assertSameOrigin(request);

      const params = config.params
        ? parseWith(config.params, args?.params ?? {}, 'URL')
        : (undefined as TParams);

      const query = config.query
        ? parseWith(config.query, searchParamsToRecord(url), 'query')
        : (undefined as TQuery);

      let body = undefined as TBody;
      if (config.body) {
        if (!BODY_METHODS.has(request.method)) {
          // A GET with a body is a programming error on our side, not the caller's.
          throw new AppError('INTERNAL', 500, `${request.method} route declared a body schema`, false);
        }
        const parsed = await readJsonBody(request, config.maxBodyBytes ?? DEFAULT_MAX_BODY_BYTES);
        body = parseWith(config.body, parsed, 'body');
      }

      const response = await handler({ request, params, query, body, requestId, logger: log });

      // Let clients correlate a support conversation with a log line.
      response.headers.set('x-request-id', requestId);
      log.info('request completed', {
        status: response.status,
        durationMs: Date.now() - startedAt,
      });
      return response;
    } catch (thrown) {
      const error = normalizeError(thrown);
      const durationMs = Date.now() - startedAt;

      // 5xx is our fault and gets the stack; 4xx is expected traffic and would
      // drown real problems if logged at the same level.
      const context = {
        code: error.code,
        status: error.httpStatus,
        durationMs,
        ...(error.internalDetails ?? {}),
      };

      if (error.httpStatus >= 500) {
        log.error('request failed', error, context);
      } else {
        log.warn('request rejected', context);
      }

      const response = errorResponse(error, requestId);
      response.headers.set('x-request-id', requestId);
      return response;
    }
  };
}
