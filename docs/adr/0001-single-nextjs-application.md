# 0001 — One Next.js application, not a split front end and API

- **Status:** Accepted
- **Date:** 2026-08-26

## Context

The brief mandates Next.js with its server and API architecture, PostgreSQL with
Prisma, and Redis. It does not say whether the server half should be a separate
deployable. The default instinct on a "production" build is to split: an API
service and a web client, each independently deployable.

The consumers of this API are the four first-party interfaces of this product.
There is no third-party integration in scope, no mobile app built on a different
stack, and no team boundary that a service boundary would mirror.

## Decision

One Next.js application containing both the interface and the server. Route
handlers under `src/app/api/` are the HTTP API, used by client components and by
the offline sync engine. Everything that does not need to be callable over the
network — initial page data, form submissions — uses server components and server
actions instead of a round trip through an endpoint that exists only for the
front end to call.

Layering is enforced inside the one application rather than by network topology:
`src/lib/` holds domain logic and platform services and may not import from
`src/app/` or `src/components/`. That rule is checked by a static import-graph
checker, not by review habit.

## Consequences

Types are shared rather than duplicated or generated: a Prisma model, a Zod
schema and the component that renders it are checked against each other by one
`tsc` run. Authorisation is enforced in one place. There is no serialisation
boundary to keep in sync, no internal API versioning, and no cross-service latency
on the page's critical path.

The costs are real and accepted. The interface and the server scale together, so
a traffic spike on one scales both. A single deployment means a bad release
affects both halves at once. Long-running work cannot live in a request handler,
which is why Redis and a worker queue are part of the design from the start rather
than an afterthought. And because the boundary is a lint rule rather than a
network hop, it is easier to violate: hence the mechanical check.

If a second consumer ever appears — a native app, a customer-facing integration —
the route handlers are already the API, and extracting them is a refactor rather
than a rewrite.

## Alternatives considered

**Separate API service (NestJS, Express, Fastify).** Buys independent scaling and
a hard boundary. Costs a duplicated type system, a second authorisation
implementation, a second deployment, and a network hop on every page load — for a
system with exactly one consumer. Rejected as complexity without a current
beneficiary.

**tRPC between the halves.** Solves type sharing elegantly, but the offline sync
engine needs plain, replayable HTTP requests with idempotency keys, and the
brief's PWA requirement makes that non-negotiable. A conventional REST surface is
a better fit for a queue of stored mutations.
