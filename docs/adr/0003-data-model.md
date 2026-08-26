# 0003 — Domain model: tenancy, requests versus jobs, database-level invariants

- **Status:** Accepted
- **Date:** 2026-08-26

## Context

The brief requires a minimum of thirteen entities and a multi-organisation
product. Schema mistakes are the most expensive kind: they outlive the code that
reads them, and correcting one after data exists means a migration plus a
backfill plus every query that assumed the old shape.

## Decision

**`Organization` is the tenant boundary.** Every business table carries
`organizationId`, and every composite index leads with it, because the first
predicate of nearly every query is "in this tenant". Tenant identity comes from
the session, never from a client-supplied parameter. Cross-tenant reads return 404
rather than 403, so identifiers cannot be probed for existence.

**`ServiceRequest` and `Job` are separate tables.** A request is what a customer
asked for; a job is a unit of field work dispatched to a technician. They have
different lifecycles, different audiences, and different edit rights, and one
request can legitimately produce several jobs — diagnose today, repair on
Thursday. A single table with a longer status enum would put a customer and a
technician editing the same row, and would make "how many visits did this take?"
unanswerable.

**`QueueItem` is a position, not a copy.** It references the request and holds the
two integers that determine order, so the queue can be read and reordered without
touching request rows. `priorityRank` is denormalised from the request's priority
precisely so that ordering is one index scan.

**Invariants live in the database when they can.** Prisma's schema language cannot
express a partial unique index, a range check, or "a technician may hold at most
one active job". Those are applied as raw SQL from
`prisma/sql/001_constraints.sql` by `npm run db:constraints`. A constraint in the
database cannot be bypassed by a new code path, a background worker, or a
migration script written in a hurry.

**AI output is stored beside the values acted upon, never in place of them.**
`AiAnalysis` holds the raw response, the workflow, the model, latency and token
counts. Validated fields are copied onto the request only after passing a schema.
The two are separate columns so that "what did the model say?" and "what is the
system acting on?" remain answerable independently.

## Consequences

Twenty-one tables and eighteen enums — more than the brief's minimum, and more
than a demo needs. Queries are more verbose than a flatter schema would require,
and the seed script is longer.

In exchange, the reporting the analytics day depends on is possible without
reconstructing history from an audit trail: first-visit resolution rate,
utilisation, SLA attainment against `SlaPolicy`, and queue wait times all fall out
of the shape. Tenant isolation is a property of the indexes rather than a
convention. And the constraints that protect the queue's integrity hold even
against code that has not been written yet.

## Alternatives considered

**One `Ticket` table with a long status enum.** Fewer joins, faster to build,
loses multi-visit history and mixes audiences on one row.

**Schema-per-tenant isolation.** Stronger isolation, but migrations then run N
times and cross-tenant analytics become painful. Disproportionate at this scale.

**Enforcing everything in application code.** Every constraint then depends on
every future code path remembering it. The database is the only place a rule
cannot be forgotten.
