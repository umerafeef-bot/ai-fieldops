# AI FieldOps

Field-service management for teams whose work does not happen where the wifi is.
Customers report problems, requests are triaged and queued by urgency,
technicians are dispatched and complete the work — including with no signal at
all — and managers see where the time actually went.

An AI layer advises throughout: it reads a complaint and proposes a category,
priority, required skills and duration; it recommends a technician; it drafts a
job summary; it answers questions about the business in plain language. It
advises and never decides. Every value the system acts on is validated
server-side first.

> **Status: Day 1 of 7 complete — foundation and interface.**
> The database schema, configuration, domain libraries, design system,
> application shell and error handling are in place, with unit tests. There is no
> authentication yet, so no live screens: the interface can be reviewed at
> `/preview` in development, which renders every component against clearly
> labelled sample data. Nothing in the tree pretends to work when it does not.
> See [`docs/reports/day-1.md`](docs/reports/day-1.md).

---

## Quick start

Detailed, assumes-nothing instructions — including Docker from scratch — are in
[`docs/SETUP.md`](docs/SETUP.md). The short version:

```bash
cp .env.example .env          # then set AUTH_SECRET to 32+ random characters
docker compose up -d          # PostgreSQL 16 + Redis 7
npm install
npm run db:setup              # migrate, apply SQL constraints, seed demo data
npm run dev                   # http://localhost:3000
```

Requires Node 20.11+ and Docker Desktop. Nothing else is installed on your
machine.

## Verifying

```bash
npm run verify                # typecheck → lint → test → production build
```

That gate must pass before any change is considered done. Individual steps are
`npm run typecheck`, `npm run lint`, `npm test`, `npm run build`.

---

## The four roles

**Administrator** manages users, organisation settings, security and audit. Does
not dispatch work — that separation of duties is deliberate and tested.

**Manager** owns customers, requests, the queue, technicians, assignments and
analytics. This is the dispatcher's seat.

**Technician** works from a phone: accept, travel, start, note, record parts,
photograph, complete. Mobile-first and fully usable offline.

**Customer** raises requests, tracks progress, sees history, leaves feedback.

## The queue

Five priorities — CRITICAL, URGENT, HIGH, NORMAL, LOW. Inside a priority, work is
served strictly in arrival order. Across priorities, urgency wins: a CRITICAL
request that arrives at 16:00 is dispatched before a NORMAL one that arrived at
09:00. Higher priorities preempt what has not started; they never interrupt a
technician already on site.

Ordering is `(priorityRank, sequence)` — two integers, index-backed, no
timestamps. It is therefore deterministic, reproducible and unit-testable, which
matters because "why was this job picked next?" must have an answer.

## Offline

Reads are served from an IndexedDB cache. Writes queue locally and replay when
signal returns, made safe by client-generated idempotency keys (a retried request
cannot double-apply) and row versions (a stale write is reported as a conflict,
not silently accepted). Append-only data merges; conflicting scalars are surfaced
with both values rather than resolved by whoever synced last.

---

## Layout

```
prisma/          schema, SQL constraints Prisma cannot express, seed data
src/app/         routes, layouts, route handlers (the HTTP API)
src/components/  ui/ primitives · domain/ · layout/ · feedback/ · preview/
src/lib/         domain logic and platform services — imports nothing above it
  api/           response envelope, handler wrapper, error normalisation
  auth/          password hashing, viewer resolution
  domain/        priority ordering and SLA, status vocabulary
  env/           validated configuration, split server/client
  ui/            contracts shared by client writers and server readers
src/hooks/       client-side hooks
docs/            specification, architecture, setup, ADRs, daily reports
```

## Documentation

| Document | What it covers |
| --- | --- |
| [`docs/SPEC.md`](docs/SPEC.md) | The brief this is built against |
| [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) | How the system fits together, and why |
| [`docs/SETUP.md`](docs/SETUP.md) | Running it locally, from zero |
| [`docs/adr/`](docs/adr/) | Decisions worth being able to revisit |
| [`docs/reports/`](docs/reports/) | What changed each day |

## Security posture

Secrets are server-only and enforced as such: `src/lib/env/server.ts` throws if
imported into a browser bundle, and a static checker walks the import graph from
every client entry point to prove it never is. Passwords use scrypt with
versioned parameters and constant-time verification. Sessions are server-side
records, so they can be revoked. Authorisation is permission-based and checked on
every request, never inferred from the UI. Cross-tenant reads return 404 rather
than 403, so identifiers cannot be enumerated. Client-facing error detail and
operator-only detail are separate fields by construction, and the tests assert
that the operator channel is never serialised.

## Stack

Next.js 14 (App Router) · TypeScript strict · Tailwind CSS · Radix primitives ·
PostgreSQL 16 with Prisma · Redis 7 · Dify for AI orchestration · Vitest.
Everything runs on free and open-source components; the only external service is
Dify, and the product works without it.

---

Internal operations tool. Not public, not indexed.
