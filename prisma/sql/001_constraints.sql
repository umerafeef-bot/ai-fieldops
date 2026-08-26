-- =============================================================================
-- Domain invariants that Prisma's schema language cannot express.
-- =============================================================================
-- These are enforced in the database as well as at the application edge. The
-- application validates so users get good errors; the database validates so a
-- bug, a migration script or a manual query cannot persist nonsense.
--
-- Idempotent: safe to re-run. Applied with `npm run db:constraints`.
--
-- Table and column identifiers are quoted because Prisma's default naming keeps
-- PascalCase model names and camelCase field names, which PostgreSQL would
-- otherwise fold to lowercase.
-- =============================================================================

DO $$
DECLARE
  c RECORD;
BEGIN
  FOR c IN
    SELECT * FROM (VALUES
      -- Customer satisfaction is reported as an average; an out-of-range rating
      -- would silently corrupt that metric.
      ('Feedback',        'feedback_rating_range',        '"rating" BETWEEN 1 AND 5'),

      -- Proficiency weights the technician recommendation. Out-of-range values
      -- would distort ranking rather than fail loudly.
      ('TechnicianSkill', 'techskill_proficiency_range',  '"proficiency" BETWEEN 1 AND 5'),

      -- A capacity of zero would make a technician permanently ineligible while
      -- still appearing available.
      ('Technician',      'technician_capacity_positive', '"maxConcurrentJobs" >= 1'),

      -- priorityRank is the queue sort key. Anything outside the enum's range
      -- would order unpredictably against real items.
      ('QueueItem',       'queueitem_rank_range',         '"priorityRank" BETWEEN 0 AND 4'),
      ('QueueItem',       'queueitem_sequence_positive',  '"sequence" >= 1'),

      ('JobPart',         'jobpart_quantity_positive',    '"quantity" >= 1'),
      ('JobPart',         'jobpart_unitcost_nonneg',      '"unitCost" IS NULL OR "unitCost" >= 0'),

      ('Job',             'job_worked_minutes_nonneg',    '"workedMinutes" IS NULL OR "workedMinutes" >= 0'),
      ('Job',             'job_version_positive',         '"version" >= 1'),

      ('ServiceRequest',  'request_duration_positive',    '"estimatedDurationMinutes" IS NULL OR "estimatedDurationMinutes" > 0'),

      ('SlaPolicy',       'sla_respond_positive',         '"respondWithinMinutes" > 0'),
      ('SlaPolicy',       'sla_resolve_positive',         '"resolveWithinMinutes" > 0'),
      -- You cannot be required to resolve before you are required to respond.
      ('SlaPolicy',       'sla_resolve_after_respond',    '"resolveWithinMinutes" >= "respondWithinMinutes"'),

      ('Attachment',      'attachment_size_positive',     '"sizeBytes" > 0'),

      ('User',            'user_email_lowercase',         '"email" = lower("email")'),
      ('User',            'user_failed_attempts_nonneg',  '"failedLoginAttempts" >= 0'),

      ('AiAnalysis',      'ai_confidence_range',          '"confidence" IS NULL OR ("confidence" >= 0 AND "confidence" <= 1)'),

      ('Organization',    'org_slug_format',              '"slug" ~ ''^[a-z0-9]+(-[a-z0-9]+)*$''')
    ) AS t(tbl, name, expr)
  LOOP
    IF NOT EXISTS (
      SELECT 1 FROM pg_constraint WHERE conname = c.name
    ) THEN
      EXECUTE format('ALTER TABLE %I ADD CONSTRAINT %I CHECK (%s)', c.tbl, c.name, c.expr);
      RAISE NOTICE 'added constraint % on %', c.name, c.tbl;
    END IF;
  END LOOP;
END $$;

-- -----------------------------------------------------------------------------
-- Partial indexes. Narrow, high-selectivity indexes for the hot paths; kept out
-- of schema.prisma because Prisma cannot express a WHERE clause on an index.
-- -----------------------------------------------------------------------------

-- Unread notification badge: read rows vastly outnumber unread ones.
CREATE INDEX IF NOT EXISTS notification_unread_idx
  ON "Notification" ("userId", "createdAt" DESC)
  WHERE "readAt" IS NULL;

-- Sync drain loop only ever looks at operations still needing work.
CREATE INDEX IF NOT EXISTS syncop_outstanding_idx
  ON "SyncOperation" ("deviceId", "clientCreatedAt")
  WHERE "status" IN ('PENDING', 'PROCESSING');

-- Dispatch board only reads live queue items.
CREATE INDEX IF NOT EXISTS queueitem_live_idx
  ON "QueueItem" ("organizationId", "priorityRank", "sequence")
  WHERE "state" = 'WAITING';

-- Sessions are looked up constantly; expired and revoked rows are dead weight.
CREATE INDEX IF NOT EXISTS session_active_idx
  ON "Session" ("userId", "expiresAt")
  WHERE "revokedAt" IS NULL;
