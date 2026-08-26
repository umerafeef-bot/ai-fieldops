# Architecture

How AI FieldOps is put together, and why. Where a decision was contentious enough
to need its own record, this document links to an ADR in `docs/adr/` rather than
re-arguing it here.

---

## 1. The shape of the system

One Next.js application, deployed as one unit, containing both the user interface
and the whole of the server. Route handlers under `src/app/api/` are the HTTP API;
server components and server actions cover everything that does not need to be
called by a client over the network. PostgreSQL holds all durable state. Redis
holds only what is allowed to be lost: rate-limit counters and background job
queues.

There is no separate backend service. A field-service tool of this size has one
consumer of its API — its own front end — and splitting it across two deployables
would buy independent scaling nobody needs, in exchange for a network hop, a
duplicated type system and two places to enforce authorisation. See
[ADR 0001](adr/0001-single-nextjs-application.md).

The client is deliberately thin on business rules. Priority ordering, permission
checks and status transitions are decided on the server, because a technician's
phone is the least trustworthy and most out-of-date participant in the system. The
client's job is to render, to capture intent, and — when offline — to remember
that intent faithfully until it can be replayed.

---

## 2. Layers, and the direction dependencies point

```
src/app/          routes, layouts, route handlers        may import anything below
src/components/   presentational and interactive UI      may import lib, not app
src/lib/          domain logic, platform services        may import lib only
src/hooks/        client-side React hooks                may import lib
prisma/           schema, migrations, seed               imported by lib/db only
```

Two rules matter more than the rest, and both are checked mechanically rather than
by review habit:

**`src/lib/` never imports from `src/app/` or `src/components/`.** Domain logic
that reaches back into a route or a component cannot be tested in isolation, and
in Next.js it also risks pulling a server module into a client bundle.

**`src/lib/env/server.ts` is never reachable from client code.** It reads database
credentials and API keys. If it were bundled for the browser those values would
ship inside the JavaScript any visitor can read. The module therefore throws at
import time if `window` exists, converting a silent leak into a loud crash, and a
static checker walks the import graph from every `'use client'` entry point to
prove no such path exists. Client-safe values live in `src/lib/env/client.ts` and
are limited to `NEXT_PUBLIC_*` variables.

Shared contracts between a client writer and a server reader — the sidebar
collapse cookie is the current example — live in their own module with no
`'use client'` directive and no React import, so that either runtime may import
them without dragging the other's dependencies along.

---

## 3. Multi-tenancy

`Organization` is the tenant boundary. Every business table carries
`organizationId`, and every composite index leads with it, because the first
predicate of essentially every query is "in this tenant".

Isolation is enforced in the data access layer, not left to individual queries: a
request's tenant comes from the authenticated session, never from a parameter the
client can set. A read for a record belonging to another tenant returns **404, not
403**. Distinguishing "does not exist" from "exists but is not yours" tells an
attacker which record identifiers are real, and a tenant should not be able to
learn that another tenant exists at all. The 404 page's wording — "The link may be
out of date, or you may not have access to it" — is deliberately ambiguous for
exactly this reason.

---

## 4. The domain model

Twenty-three tables and nineteen enums, defined in `prisma/schema.prisma`. The full
justification for each is in [ADR 0003](adr/0003-data-model.md); the shape worth
understanding before reading any feature code is this:

**`ServiceRequest` and `Job` are different things.** A service request is what a
customer asks for. A job is a unit of field work dispatched to a technician. They
are separated because they have different lifecycles, different audiences and
different edit rights, and because one request can legitimately produce more than
one job — a first visit that diagnoses and a second that fixes. Collapsing them
into a single table with a longer status enum is the shortcut this schema
deliberately does not take: it would mean a customer and a technician editing the
same row, and it would make "how many visits did this take?" unanswerable.

**`QueueItem` is a position, not a copy.** It holds a reference to the request plus
the two integers that determine ordering, so the queue can be read and reordered
without touching request rows.

Around that core: `User`, `Session`, `RecoveryCode` and `VerificationToken` for
identity; `Customer`, `Technician`, `Skill`, `TechnicianSkill` and
`ServiceRequestSkill` for the people, what they can do and what a request needs;
`JobNote`, `JobPart`, `Attachment` and `Feedback` for what happened;
`AiAnalysis` for what the model said; `Notification` and `Device` for telling
people about it; `SyncOperation` for offline replay; `AuditLog` for who did
what; `SlaPolicy` for how quickly it should have happened.

Some invariants cannot be expressed in Prisma's schema language and are applied as
raw SQL in `prisma/sql/001_constraints.sql` via `npm run db:constraints` — partial
unique indexes, check constraints on ranges, and the guarantee that a technician
cannot hold two active jobs. They live in the database because that is the only
place a constraint cannot be bypassed by a new code path.

---

## 5. Determinism in the queue

The queue is the product's thesis, so its ordering is a specified algorithm rather
than an emergent property of a `SELECT`.

`QueueItem.priorityRank` is a denormalised integer (`CRITICAL = 0` … `LOW = 4`) and
`QueueItem.sequence` is a per-tenant monotonic counter assigned on entry. The
queue is `ORDER BY priorityRank ASC, sequence ASC`. Within one priority that is
strict FIFO by arrival; across priorities, a higher priority arriving later is
served first. Both columns are in one index with `organizationId`, so the ordering
the tests assert is the ordering the database produces.

Timestamps are explicitly **not** the tiebreaker. Two rows inserted in the same
millisecond would order arbitrarily; clocks move backwards under NTP correction;
and an offline client's clock is not comparable to the server's at all. An integer
counter has none of those problems. See
[ADR 0005](adr/0005-deterministic-queue-ordering.md).

Preemption applies to what has not started. A CRITICAL request jumps ahead of
everything waiting, but it does not interrupt a technician already on site, because
abandoning half-finished work costs more than it saves. `QueueItemState.RESERVED`
exists so that two dispatchers assigning at the same moment cannot both claim the
same item: the item is held for the duration of the assignment and released if it
fails.

`src/lib/domain/priority.ts` holds the ordering, the SLA targets and the display
metadata for the five priorities in one frozen table. `priority.test.ts` asserts
the *properties* of that ordering — monotonic, antisymmetric, transitive, stable
under shuffling — rather than hard-coding the numbers, so the invariants survive a
future renumbering.

---

## 6. Offline-first, and what happens when two truths disagree

A technician in a plant room has no signal. The product treats that as the normal
case rather than an error state.

Reads come from an IndexedDB cache populated when last online. Writes go into a
local mutation queue and are applied optimistically to the local view. A service
worker plus a background sync loop drains that queue when connectivity returns.

Two mechanisms make replay safe:

**Idempotency.** Every queued mutation carries a client-generated
`SyncOperation.idempotencyKey`, unique in the database. A retry after an ambiguous
failure — request sent, response lost — is recognised as the same operation and
acknowledged rather than applied twice. Without this, a flaky tunnel produces
duplicate parts, duplicate notes and duplicate notifications.

**Optimistic concurrency.** `Job.version` increments on every write. An offline
client submits the version it last saw; if the row has moved on, the server returns
a version conflict carrying both versions rather than overwriting. Conflict
resolution is then explicit per field class: append-only data (notes, parts,
photos) merges, because two people adding notes both meant it; scalar fields
(status, scheduled time) surface to the user with both values rather than
last-write-wins. Resolutions are recorded in `SyncOperation.conflictResolution` so
the history of a disputed row is reconstructable.

The sync indicator in the UI reports the real state of that queue — synced,
pending with a count, offline, or failed. It is gated behind a feature flag and
reads "Live" until the queue exists, because an indicator that always claims
success is worse than no indicator at all.

---

## 7. The AI trust boundary

Four Dify workflows: complaint analysis, technician recommendation, job summary,
and a business-analyst query. All of them are advisory.

The rule the code is built around is that **AI output is recorded, not trusted.**
Every call is made server-side with the key held server-side. The raw response is
persisted to `AiAnalysis` along with the workflow, model, latency and token counts.
The response is then parsed against a Zod schema, and only values that survive
validation — a category that is a real category, a priority that is a real
priority, a duration inside plausible bounds — are copied into the columns the rest
of the system acts on. Anything else is stored, flagged, and the request falls back
to the deterministic default.

The model never issues database writes and never receives credentials. It proposes
a priority; a human or a validated rule sets one. It suggests a technician; the
assignment is still an authorised action by a dispatcher. When Dify is not
configured the affected features are visibly unavailable rather than silently
degraded, and the queue works exactly as before, because nothing load-bearing was
delegated to a model in the first place.

---

## 8. Errors, logging and the API envelope

There are two audiences for a failure and they must never be served the same text.

`AppError` carries a machine-readable `code`, an `httpStatus`, a `message`, an
`expose` flag, a client-facing `details` object, and an operator-only
`internalDetails` object. `details` is serialised into the response verbatim.
`internalDetails` — the failing dependency, the driver's error string, the raw
model output, the internal identifier — is logged and never leaves the server. Nor
is a `cause` chain or a stack trace ever serialised. When `expose` is false the
client receives a generic sentence and the correlation id; the specifics stay in
the log.

Every API response uses one envelope: `{ ok: true, data }` or
`{ ok: false, error: { code, message, requestId, ... } }`. Error responses always
carry `Cache-Control: no-store` and a request id that also appears in the log line,
so a screenshot from a user is enough to find the incident. `api/response.test.ts`
asserts the exact key set of the failure envelope and walks every operator-only
value to prove it is absent from what the client sees — the highest-value test in
the suite, because this is the boundary where a careless refactor leaks
infrastructure detail.

Logs are JSON lines with a redaction pass over key names (`password`, `token`,
`secret`, `authorization` and relatives), so a future `logger.info('login', body)`
cannot print a credential.

`src/lib/result.ts` provides a `Result` type for expected failures — validation
that did not pass, a conflict, a rule that says no. Exceptions are for the
unexpected. This keeps the difference between "this cannot happen" and "this
happens fifty times a day" visible in the type signature.

---

## 9. Identity, authorisation and the UI's relationship to both

Passwords are hashed with scrypt from Node's own `crypto` module — no native
build step, no dependency to audit — using a versioned, self-describing record
(`scrypt$N$r$p$salt$hash`, base64url) so parameters can be raised later and
existing hashes upgraded on next successful login via `needsRehash`. Verification
is constant-time. Candidate passwords are NFC-normalised, because a password typed
on macOS and the same password typed on Windows can differ byte-for-byte while
looking identical. Over-long candidates are rejected before hashing, so an
attacker cannot turn the login endpoint into a CPU exhaustion tool.

Authorisation is permission-based, not role-based, at the point of enforcement.
`src/lib/rbac.ts` maps each of the four roles to an explicit permission set, and
call sites ask `can(role, 'job:assign')` rather than `role === 'MANAGER'`. Adding a
role then means adding a row, not auditing every conditional. A separate `DataScope`
axis (`ALL`, `ASSIGNED`, `OWN`) answers the different question of *which rows*:
a manager reads every job in the tenant, a technician only their own assignments, a
customer only their own requests.

Notably, ADMIN cannot dispatch work. Administrators manage users, security and
configuration; dispatch belongs to managers. That is a deliberate separation of
duties rather than an oversight, and it is asserted in a test so that "fixing" it
requires changing a policy statement rather than deleting a condition.

Navigation is generated from the same permission table the API authorises against.
This closes a whole class of bug where the menu offers a page the server refuses,
and it makes the sidebar an accurate description of what a role can do. A test
additionally requires every role's post-login home route to be a navigation item
that role can see, which caught a real defect during Day 1: administrators were
being sent to a page that did not exist for them.

Two-factor authentication is TOTP with single-use recovery codes, stored hashed.
Sessions are server-side records with an opaque cookie identifier — revocable,
unlike a self-contained token.

---

## 10. Interface

The visual target is a working enterprise tool: dense enough to show a day's work
on one screen, quiet enough to look at for eight hours. Near-neutral greys, a single
deep-teal accent reserved for interactive elements, priority colour used only where
priority is the subject, hairline borders instead of drop shadows, and no
decorative gradients or animation. Motion is limited to state changes the user
caused. [ADR 0004](adr/0004-design-language.md) records the palette, the type
scale and what was deliberately left out.

The signature element is the **priority rail**: a four-segment vertical meter whose
filled length encodes urgency. Length is legible in peripheral vision and survives
both colour blindness and a cracked phone screen in direct sunlight, neither of
which a colour-only badge does.

Responsiveness is structural, not a set of breakpoint patches. The shell is CSS
grid with `md:` and `lg:` variants; there are no resize listeners, so no layout
depends on JavaScript having run. Below `lg` the sidebar becomes a sheet and a
bottom tab bar appears, capped at four destinations chosen per role — a technician
gets My Work first, because that is the only screen they open while standing on a
ladder. Touch targets meet 44 px on interactive rows. Tables that cannot compress
honestly scroll horizontally inside a bordered container rather than being
crammed. The verified viewports are 1920×1080, 1440×900, 1366×768, 1024×768 and
390×844.

The sidebar's collapsed state is stored in a cookie rather than `localStorage`
specifically so the server can read it while rendering; otherwise the first paint
is the wrong width and the page visibly jumps.

---

## 11. Testing strategy

Tests assert invariants, not examples. `priority.test.ts` does not check that
CRITICAL is 0; it checks that the ordering is a strict total order and that the
comparator agrees with `outranks`. `rbac.test.ts` does not list the permissions; it
checks that no permission is granted to nobody, that navigation visibility and API
authorisation cannot disagree, and that the separation of duties above still holds.
`errors.test.ts` enumerates all thirteen error factories and proves that no
operator-only channel is exposed by any of them.

Pure domain logic is covered first because it is where a subtle mistake is most
expensive and hardest to notice: ordering, permissions, error exposure, password
handling, response serialisation, configuration validation. Interface tests follow
once there is behaviour worth asserting rather than markup worth freezing.

Two static checkers run alongside: one verifies the import boundaries in section 2,
the other verifies that every local import resolves and every named import actually
exists in the module it comes from. Both were validated against deliberately
broken inputs, because a checker that reports success on a broken tree is worse
than no checker.

---

## 12. What is not built yet

Day 1 delivered the foundation and the interface: configuration, schema, domain
libraries, design system, shell, state and error handling, and a preview harness
for reviewing the interface before authentication exists.

Still to come: authentication and security hardening (Day 2), the field-service
workflow and the live queue (Day 3), the Dify workflows (Day 4), offline sync and
notifications (Day 5), analytics and polish (Day 6), deployment and final QA
(Day 7). The abstractions those days need — `Result`, `AppError`, the response
envelope, the permission table, the priority table, the sync-status contract —
already exist and are tested, which is the point of building in this order.

Nothing in the current tree presents an unimplemented feature as working. The
preview routes are labelled as previews, refuse to render in production, and state
on the page that their content is sample data. The one link to a page that does not
exist yet — sign-in — says so in plain text next to the button.
