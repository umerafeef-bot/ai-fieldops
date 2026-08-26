import { Prisma } from '@prisma/client';
import { ZodError } from 'zod';
import {
  AppError,
  conflictError,
  dependencyUnavailableError,
  internalError,
  notFoundError,
  validationError,
  type FieldErrors,
} from '../errors';

/**
 * Converts anything thrown into an AppError.
 *
 * Server-only: it knows about Prisma. Keeping that knowledge here rather than in
 * `errors.ts` is what lets client components import the error taxonomy without
 * pulling the Prisma runtime into the browser bundle.
 *
 * The principle throughout is that database errors must be translated, never
 * forwarded. A raw Prisma message names tables, columns and constraints — an
 * accurate map of the schema, handed to whoever is probing the API.
 */

/** Turns a ZodError into per-field messages the UI can render beside inputs. */
export function fieldErrorsFromZod(error: ZodError): FieldErrors {
  const output: Record<string, string[]> = {};

  for (const issue of error.issues) {
    // Empty path means the whole object failed (e.g. a refinement across fields).
    const key = issue.path.length > 0 ? issue.path.join('.') : '_form';
    (output[key] ??= []).push(issue.message);
  }

  return output;
}

function humaniseTarget(target: unknown): string | null {
  if (typeof target === 'string') return target;
  if (Array.isArray(target)) {
    const fields = target.filter((entry): entry is string => typeof entry === 'string');
    return fields.length > 0 ? fields.join(', ') : null;
  }
  return null;
}

function fromPrismaKnownError(error: Prisma.PrismaClientKnownRequestError): AppError {
  switch (error.code) {
    // Unique constraint violation.
    case 'P2002': {
      const target = humaniseTarget(error.meta?.['target']);
      return conflictError(
        target
          ? `Another record already uses that ${target}.`
          : 'That value is already in use.',
        target ? { fields: target } : undefined,
      );
    }

    // Foreign key constraint failed.
    case 'P2003':
      return conflictError('That change references something that no longer exists.');

    // Delete blocked by a dependent record (onDelete: Restrict).
    case 'P2014':
      return conflictError('Other records depend on this, so it cannot be removed.');

    // Record required by the operation was not found.
    case 'P2025':
      return notFoundError();

    // Value too long for the column.
    case 'P2000':
      return validationError('One of those values is too long.');

    // Write conflict or deadlock — genuinely transient, safe to retry.
    case 'P2034':
      return conflictError('That was updated at the same time by someone else. Try again.');

    // Cannot reach the database server.
    case 'P1001':
    case 'P1002':
      return dependencyUnavailableError('database', error);

    // Database does not exist / authentication failed: an operator problem.
    case 'P1003':
    case 'P1000':
      return internalError(`Database configuration problem (${error.code})`, error);

    default:
      return internalError(`Unhandled Prisma error ${error.code}: ${error.message}`, error);
  }
}

export function normalizeError(thrown: unknown): AppError {
  if (AppError.is(thrown)) return thrown;

  if (thrown instanceof ZodError) {
    return validationError('Some of those details need attention.', fieldErrorsFromZod(thrown));
  }

  if (thrown instanceof Prisma.PrismaClientKnownRequestError) {
    return fromPrismaKnownError(thrown);
  }

  if (thrown instanceof Prisma.PrismaClientInitializationError) {
    return dependencyUnavailableError('database', thrown);
  }

  if (thrown instanceof Prisma.PrismaClientValidationError) {
    // A malformed query is our bug, not the caller's: never expose it.
    return internalError('Malformed database query', thrown);
  }

  if (thrown instanceof Error) {
    return internalError(thrown.message, thrown);
  }

  return internalError(`Non-error value thrown: ${String(thrown)}`, thrown);
}
