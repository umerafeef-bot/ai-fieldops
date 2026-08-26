import { describe, expect, it } from 'vitest';
import {
  AppError,
  ERROR_CODES,
  GENERIC_ERROR_MESSAGE,
  aiOutputRejectedError,
  clientSafeMessage,
  conflictError,
  dependencyUnavailableError,
  forbiddenError,
  internalError,
  notFoundError,
  payloadTooLargeError,
  rateLimitError,
  twoFactorRequiredError,
  unauthenticatedError,
  unsupportedMediaTypeError,
  validationError,
  versionConflictError,
} from './errors';

/**
 * The error taxonomy has one job beyond classification: keep operator context out of
 * responses. `details` is client-facing and `internalDetails` is not, and the whole
 * arrangement is only as good as the discipline of the factories — so the factories
 * are what these tests examine.
 */
const factories = (): AppError[] => [
  validationError('Check the highlighted fields.', { email: ['Enter an email address.'] }),
  unauthenticatedError(),
  twoFactorRequiredError(),
  forbiddenError(),
  notFoundError('That job'),
  conflictError('A customer with that name already exists.', { field: 'name' }),
  versionConflictError('This job changed while you were offline.', {
    expectedVersion: 4,
    actualVersion: 5,
  }),
  rateLimitError(30),
  payloadTooLargeError(1_048_576),
  unsupportedMediaTypeError(['application/json']),
  dependencyUnavailableError('redis', new Error('ECONNREFUSED 127.0.0.1:6379')),
  aiOutputRejectedError('model returned priority "IMMEDIATELY", which is not in the enum'),
  internalError('queue counter advanced past its ceiling'),
];

describe('AppError', () => {
  it('is recognisable across module boundaries', () => {
    expect(AppError.is(forbiddenError())).toBe(true);
    expect(AppError.is(new Error('plain'))).toBe(false);
    expect(AppError.is('a string')).toBe(false);
    expect(AppError.is(undefined)).toBe(false);
  });

  it('remains a real Error, so logging and stack traces still work', () => {
    const error = internalError('boom');
    expect(error).toBeInstanceOf(Error);
    expect(error.name).toBe('AppError');
    expect(typeof error.stack).toBe('string');
  });

  it('preserves the cause without folding it into the message', () => {
    const cause = new Error('ECONNREFUSED');
    const error = dependencyUnavailableError('postgres', cause);
    expect(error.cause).toBe(cause);
    expect(error.message).not.toContain('ECONNREFUSED');
  });

  it('uses a declared code and a plausible status for every factory', () => {
    for (const error of factories()) {
      expect(ERROR_CODES).toContain(error.code);
      expect(error.httpStatus).toBeGreaterThanOrEqual(400);
      expect(error.httpStatus).toBeLessThan(600);
      expect(error.message.length).toBeGreaterThan(0);
    }
  });
});

describe('exposure', () => {
  it('never exposes an unexpected failure', () => {
    // `internalError`'s message is written for whoever is debugging it and routinely
    // quotes internal state, so it is the one message that must never reach a client.
    const error = internalError('queue counter advanced past its ceiling');
    expect(error.expose).toBe(false);
    expect(clientSafeMessage(error)).toBe(GENERIC_ERROR_MESSAGE);
    expect(clientSafeMessage(error)).not.toContain('queue counter');
  });

  it('exposes a message only when that message was written for a person', () => {
    // Note that a 503 *is* exposed: "temporarily unavailable, try again shortly" is
    // useful and says nothing about what is down. Status code is not the test —
    // whether the sentence was written for a reader is.
    for (const error of factories().filter((e) => e.expose)) {
      expect(clientSafeMessage(error)).toBe(error.message);
      expect(error.message).toMatch(/^[A-Z"“]/);
      expect(error.message).toMatch(/[.?]$/);
      // No enum names, no snake_case, no stack fragments, no leaked undefined.
      expect(error.message).not.toMatch(/[A-Z]{4,}_[A-Z]+|\bat \w+\.\w+|undefined|null/);
    }
  });

  it('leaks neither the operator channel nor the cause into what the client is shown', () => {
    // The single most important property in this file.
    for (const error of factories()) {
      const shown = `${clientSafeMessage(error)} ${JSON.stringify(error.details ?? {})}`;
      for (const value of Object.values(error.internalDetails ?? {})) {
        expect(shown).not.toContain(String(value));
      }
      if (error.cause instanceof Error) {
        expect(shown).not.toContain(error.cause.message);
      }
    }
  });
});

describe('the two detail channels', () => {
  it('keeps infrastructure names out of the client-facing channel', () => {
    // The specific leak this prevents: telling the world we run Redis, and where.
    const error = dependencyUnavailableError('redis', new Error('ECONNREFUSED 127.0.0.1:6379'));
    expect(JSON.stringify(error.details ?? {})).not.toContain('redis');
    expect(error.internalDetails).toMatchObject({ dependency: 'redis' });
    expect(error.retryAfterSeconds).toBe(30);
  });

  it('keeps rejected model output on the operator side only', () => {
    // Raw model output is untrusted text. Reflecting it back through our own API
    // would make us the delivery mechanism for whatever it contains.
    const reason = 'model returned priority "IMMEDIATELY", which is not in the enum';
    const error = aiOutputRejectedError(reason);
    expect(JSON.stringify(error.details ?? {})).not.toContain('IMMEDIATELY');
    expect(JSON.stringify(error.internalDetails ?? {})).toContain('IMMEDIATELY');
    // Exposed, but only as the sentence a customer should read: the request is not
    // lost, a person will look at it.
    expect(error.expose).toBe(true);
    expect(error.message).not.toContain('IMMEDIATELY');
  });

  it('uses the client-facing channel only for things the client needs', () => {
    const conflict = conflictError('A customer with that name already exists.', { field: 'name' });
    expect(conflict.details).toEqual({ field: 'name' });

    const version = versionConflictError('This job changed while you were offline.', {
      expectedVersion: 4,
      actualVersion: 5,
    });
    expect(version.details).toMatchObject({ expectedVersion: 4, actualVersion: 5 });
    // An offline client replaying a mutation needs both numbers to decide what to do.
    expect(version.httpStatus).toBe(409);
  });

  it('never populates both channels with the same value', () => {
    for (const error of factories()) {
      const client = new Set(Object.keys(error.details ?? {}));
      const operator = Object.keys(error.internalDetails ?? {});
      for (const key of operator) {
        expect(client.has(key)).toBe(false);
      }
    }
  });
});

describe('specific factories', () => {
  it('reports a rate limit with the wait carried separately from the message', () => {
    // The number belongs in `Retry-After`, where a client can act on it, rather than
    // in prose a client would have to parse.
    const error = rateLimitError(45);
    expect(error.httpStatus).toBe(429);
    expect(error.retryAfterSeconds).toBe(45);
    expect(error.message).toBe('Too many attempts. Wait a moment and try again.');
  });

  it('carries field errors for a validation failure', () => {
    const error = validationError('Check the highlighted fields.', {
      email: ['Enter an email address.'],
    });
    expect(error.httpStatus).toBe(400);
    expect(error.fieldErrors?.email).toEqual(['Enter an email address.']);
  });

  it('states the limit in a size rejection, so the caller can retry correctly', () => {
    const error = payloadTooLargeError(1_048_576);
    expect(error.httpStatus).toBe(413);
    expect(error.message).toMatch(/1|MB/);
  });

  it('lists what it would have accepted in a media type rejection', () => {
    const error = unsupportedMediaTypeError(['application/json']);
    expect(error.httpStatus).toBe(415);
    expect(error.message).toContain('application/json');
  });

  it('answers a missing record and another tenant’s record identically', () => {
    // 404 both ways on purpose: a 403 would confirm the record exists, which is an
    // enumeration oracle.
    const error = notFoundError('That job');
    expect(error.httpStatus).toBe(404);
    expect(error.code).toBe('NOT_FOUND');
  });

  it('distinguishes two-factor from plain unauthenticated, so the client can branch', () => {
    expect(unauthenticatedError().code).not.toBe(twoFactorRequiredError().code);
    expect(twoFactorRequiredError().httpStatus).toBe(401);
  });
});
