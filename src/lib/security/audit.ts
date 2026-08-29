import type { Prisma, UserRole } from '@prisma/client';
import {
  MAX_IP_ADDRESS_LENGTH,
  MAX_USER_AGENT_LENGTH,
  truncateForStorage,
} from '../auth/session-policy';
import type { Viewer } from '../auth/viewer';
import { prisma } from '../db';
import { logger, redact } from '../logger';

/**
 * The audit trail.
 *
 * Separate from application logging, and answering a different question. Logs are for
 * operators debugging behaviour and are expected to roll over; this table is the record
 * of who did what to which record, and it is the thing you read months later when a
 * customer asks why a job was reassigned or a manager asks who suspended an account.
 * That is why it lives in PostgreSQL alongside the data it describes, and why entries
 * are appended and never edited.
 *
 * Actor identity is denormalised into `actorLabel` on purpose. The `actorUser` relation
 * is `onDelete: SetNull`, so a deleted user takes their name out of every entry they
 * ever produced — and an audit trail that reads "someone changed this" is not one.
 */

/**
 * Every action the application may record, enumerated.
 *
 * A closed union rather than a free string. `action` is indexed and queried, so
 * "auth.signin.failed" and "auth.sign_in.failed" existing side by side would quietly
 * split the very history someone is trying to read. Adding an action means editing this
 * list, which is a code review — the intended friction.
 *
 * Named `domain.subject.event`, past tense, so `action LIKE 'auth.%'` is a useful query.
 */
export const AUDIT_ACTIONS = [
  // --- Day 2: authentication and account security ---
  'auth.sign_in.succeeded',
  'auth.sign_in.failed',
  'auth.sign_in.blocked',
  'auth.sign_out',
  'auth.sign_out.all',
  'auth.session.revoked',
  'auth.account.locked',
  'auth.password.reset_requested',
  'auth.password.reset_completed',
  'auth.password.changed',
  'auth.email.verification_sent',
  'auth.email.verified',
  'auth.two_factor.challenge_failed',
  'auth.two_factor.enabled',
  'auth.two_factor.disabled',
  'auth.recovery_code.used',
  'auth.recovery_codes.regenerated',
  // --- Day 4: AI workflows ---
  'ai.complaint_analysis',
  'ai.technician_recommended',
  'ai.job_summary',
  'ai.business_analyst',
] as const;

export type AuditAction = (typeof AUDIT_ACTIONS)[number];

export type AuditActor = {
  readonly userId?: string | null;
  readonly role?: UserRole | null;
  /** Human-readable and permanent, so the entry survives the account being deleted. */
  readonly label?: string | null;
};

export type AuditEntry = {
  readonly action: AuditAction;
  /**
   * A Prisma model name, taken from the generated client rather than typed by hand.
   * `entityType` plus `entityId` is an index, and it is only navigable if the type
   * names match the schema exactly.
   */
  readonly entityType: Prisma.ModelName;
  readonly entityId?: string | null;
  /** One line, written for a person reading a timeline. */
  readonly summary?: string | null;
  readonly organizationId?: string | null;
  readonly actor?: AuditActor | null;
  /** State before and after. Both pass through {@link redactForAudit}. */
  readonly before?: unknown;
  readonly after?: unknown;
  readonly ipAddress?: string | null;
  readonly userAgent?: string | null;
  /** From `defineRoute`, so an entry can be tied back to its log lines. */
  readonly requestId?: string | null;
};

/**
 * Prepares a value for the `before`/`after` columns.
 *
 * The function the schema comment on `AuditLog.before` names. It delegates to the
 * logger's redactor, which is the point: two independent redaction rules would
 * eventually disagree, and the one that drifted would be the one nobody was watching.
 * One key-name blocklist, applied to both sinks.
 *
 * The redactor also bounds depth, string length and array size, which matters more here
 * than in logs — a careless `after: user` on a record holding a base64 avatar would
 * otherwise commit that payload to permanent storage on every write.
 *
 * Returns `undefined` for nothing-to-store, which Prisma reads as "leave the column
 * alone". `null` is deliberately not used: a nullable `Json` column needs
 * `Prisma.JsonNull` to store a JSON null, and "not recorded" is what we mean anyway.
 */
export function redactForAudit(value: unknown): Prisma.InputJsonValue | undefined {
  if (value === undefined || value === null) return undefined;

  const redacted = redact(value);
  if (redacted === undefined || redacted === null) return undefined;

  try {
    // The round trip is what guarantees the result is storable JSON: it drops
    // `undefined` members, and would surface anything unserialisable as a throw rather
    // than as a failed insert. `redact` caps depth at six, so the input is acyclic and
    // this cannot recurse away.
    return JSON.parse(JSON.stringify(redacted)) as Prisma.InputJsonValue;
  } catch (cause) {
    logger.warn('audit payload could not be serialised', { err: cause });
    return { unserialisable: true };
  }
}

/** The actor fields for a signed-in user. */
export function actorFromViewer(viewer: Viewer): AuditActor {
  return { userId: viewer.id, role: viewer.role, label: `${viewer.name} <${viewer.email}>` };
}

/**
 * The actor for work with no user behind it — queue workers, scheduled cleanups.
 *
 * Explicit rather than left null, so "the system did this" and "we failed to record who
 * did this" are distinguishable in the trail.
 */
export const SYSTEM_ACTOR: AuditActor = { userId: null, role: null, label: 'system' };

/**
 * Appends an entry.
 *
 * Never throws. A failed audit insert must not roll back the operation it describes:
 * refusing a completed password change because the trail could not be written is a
 * worse outcome than a gap in the trail, and the entry is not lost either way — the
 * catch re-emits it at `error` level, so it survives in the log stream where it can be
 * reconciled.
 *
 * Deliberately not inside the caller's transaction. An audit row for an operation that
 * later rolled back is confusing but harmless; the alternative couples the durability
 * of real work to the durability of its description.
 */
export async function writeAuditLog(entry: AuditEntry): Promise<void> {
  try {
    await prisma.auditLog.create({
      data: {
        organizationId: entry.organizationId ?? null,
        actorUserId: entry.actor?.userId ?? null,
        actorRole: entry.actor?.role ?? null,
        actorLabel: entry.actor?.label ?? null,
        action: entry.action,
        entityType: entry.entityType,
        entityId: entry.entityId ?? null,
        summary: entry.summary ?? null,
        before: redactForAudit(entry.before),
        after: redactForAudit(entry.after),
        ipAddress: truncateForStorage(entry.ipAddress, MAX_IP_ADDRESS_LENGTH),
        userAgent: truncateForStorage(entry.userAgent, MAX_USER_AGENT_LENGTH),
        requestId: entry.requestId ?? null,
      },
      select: { id: true },
    });
  } catch (cause) {
    logger.error('audit write failed', cause, {
      action: entry.action,
      entityType: entry.entityType,
      entityId: entry.entityId,
      actorUserId: entry.actor?.userId,
      organizationId: entry.organizationId,
      requestId: entry.requestId,
    });
  }
}
