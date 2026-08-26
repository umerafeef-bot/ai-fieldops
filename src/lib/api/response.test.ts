// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { errorResponse, successResponse, type ApiFailure, type ApiSuccess } from './response';
import {
  GENERIC_ERROR_MESSAGE,
  aiOutputRejectedError,
  conflictError,
  dependencyUnavailableError,
  internalError,
  notFoundError,
  rateLimitError,
  validationError,
  versionConflictError,
} from '../errors';

/**
 * Node environment: this exercises real `Response` objects, headers and JSON bodies.
 *
 * The point of these tests is the boundary itself. Everything a client ever sees goes
 * through `errorResponse`, so if operator context can escape anywhere, it escapes
 * here — which makes this the highest-value file in the suite.
 */
const REQUEST_ID = 'req_0f7a21c4';

async function body(response: Response): Promise<ApiFailure> {
  return (await response.json()) as ApiFailure;
}

describe('successResponse', () => {
  it('wraps data in a discriminated envelope', async () => {
    const response = successResponse({ id: 'job_1' });
    expect(response.status).toBe(200);
    const payload = (await response.json()) as ApiSuccess<{ id: string }>;
    expect(payload).toEqual({ ok: true, data: { id: 'job_1' } });
  });

  it('honours a caller-supplied status and headers', async () => {
    const response = successResponse({ id: 'job_1' }, 201, { Location: '/jobs/job_1' });
    expect(response.status).toBe(201);
    expect(response.headers.get('Location')).toBe('/jobs/job_1');
  });

  it('can carry null data, for a delete that returns nothing', async () => {
    const response = successResponse(null, 200);
    expect(await response.json()).toEqual({ ok: true, data: null });
  });
});

describe('errorResponse', () => {
  it('always includes a code and the request id, so a report is actionable', async () => {
    const response = errorResponse(notFoundError('That job'), REQUEST_ID);
    expect(response.status).toBe(404);
    const payload = await body(response);
    expect(payload.ok).toBe(false);
    expect(payload.error.code).toBe('NOT_FOUND');
    expect(payload.error.requestId).toBe(REQUEST_ID);
    expect(payload.error.message).toBe('That job could not be found.');
  });

  it('substitutes the generic message for anything not exposable', async () => {
    const response = errorResponse(
      internalError('queue counter for org_3 advanced past sequence 918'),
      REQUEST_ID,
    );
    expect(response.status).toBe(500);
    const payload = await body(response);
    expect(payload.error.message).toBe(GENERIC_ERROR_MESSAGE);
    expect(JSON.stringify(payload)).not.toContain('org_3');
    expect(JSON.stringify(payload)).not.toContain('918');
  });

  it('never serialises the operator channel', async () => {
    // The reason this channel exists. `dependency: "redis"` and raw model output are
    // both logged; neither may appear on the wire.
    const cases = [
      dependencyUnavailableError('redis', new Error('ECONNREFUSED 127.0.0.1:6379')),
      aiOutputRejectedError('model returned priority "IMMEDIATELY", which is not in the enum'),
    ];

    for (const error of cases) {
      const serialised = JSON.stringify(await body(errorResponse(error, REQUEST_ID)));
      for (const value of Object.values(error.internalDetails ?? {})) {
        expect(serialised).not.toContain(String(value));
      }
      expect(serialised).not.toContain('ECONNREFUSED');
      expect(serialised).not.toContain('127.0.0.1');
    }
  });

  it('never serialises a cause or a stack', async () => {
    const response = errorResponse(
      internalError('unexpected', new Error('inner failure at Object.handler')),
      REQUEST_ID,
    );
    const serialised = JSON.stringify(await body(response));
    expect(serialised).not.toContain('inner failure');
    expect(serialised).not.toContain('stack');
    expect(serialised).not.toContain('at Object.handler');
  });

  it('forwards field errors, because a form needs them to mark its inputs', async () => {
    const response = errorResponse(
      validationError('Check the highlighted fields.', {
        email: ['Enter an email address.'],
        priority: ['Choose a priority.'],
      }),
      REQUEST_ID,
    );
    expect(response.status).toBe(400);
    const payload = await body(response);
    expect(payload.error.fieldErrors).toEqual({
      email: ['Enter an email address.'],
      priority: ['Choose a priority.'],
    });
  });

  it('forwards client-safe details, and omits the key entirely when there are none', async () => {
    const withDetails = await body(
      errorResponse(conflictError('That name is taken.', { field: 'name' }), REQUEST_ID),
    );
    expect(withDetails.error.details).toEqual({ field: 'name' });

    const withoutDetails = await body(errorResponse(notFoundError(), REQUEST_ID));
    expect('details' in withoutDetails.error).toBe(false);
    expect('fieldErrors' in withoutDetails.error).toBe(false);
  });

  it('gives an offline client both versions of a concurrency conflict', async () => {
    // Sync needs to show a real comparison rather than silently discarding work.
    const payload = await body(
      errorResponse(
        versionConflictError('This job changed while you were offline.', {
          expectedVersion: 4,
          actualVersion: 5,
        }),
        REQUEST_ID,
      ),
    );
    expect(payload.error.code).toBe('VERSION_CONFLICT');
    expect(payload.error.details).toMatchObject({ expectedVersion: 4, actualVersion: 5 });
  });

  it('sets Retry-After when, and only when, the error says when to retry', () => {
    expect(errorResponse(rateLimitError(45), REQUEST_ID).headers.get('Retry-After')).toBe('45');
    expect(
      errorResponse(dependencyUnavailableError('postgres'), REQUEST_ID).headers.get('Retry-After'),
    ).toBe('30');
    expect(errorResponse(notFoundError(), REQUEST_ID).headers.get('Retry-After')).toBeNull();
  });

  it('forbids caching every error response', () => {
    // A 403 or 429 cached at a CDN would outlive the condition that caused it.
    for (const error of [notFoundError(), rateLimitError(10), internalError('x')]) {
      expect(errorResponse(error, REQUEST_ID).headers.get('Cache-Control')).toBe('no-store');
    }
  });

  it('keeps the failure envelope to a fixed shape', async () => {
    const payload = await body(errorResponse(notFoundError(), REQUEST_ID));
    expect(Object.keys(payload).sort()).toEqual(['error', 'ok']);
    // No extra keys sneaking in over time: every addition is a deliberate change to
    // the public contract.
    for (const key of Object.keys(payload.error)) {
      expect(['code', 'message', 'fieldErrors', 'details', 'requestId']).toContain(key);
    }
  });
});
