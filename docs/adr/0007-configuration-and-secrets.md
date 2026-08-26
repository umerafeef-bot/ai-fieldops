# 0007 — Configuration validated at boot, secrets structurally server-only

- **Status:** Accepted
- **Date:** 2026-08-26

## Context

The brief forbids exposing database credentials, API keys or Dify secrets to the
browser, and forbids secrets in client-side code. In Next.js this is easier to get
wrong than it sounds: server and client code live in the same repository, import
from the same paths, and a single import in a `'use client'` component is enough to
inline a value into JavaScript that any visitor can read. The mistake produces no
error and no warning — the app works perfectly, with the secret in the bundle.

Separately, a misconfigured `.env` is the single most common reason a fresh
checkout fails to boot, and the default symptom is an exception from deep inside a
driver, thrown at the first query rather than at startup.

## Decision

**Two modules, one boundary.** `src/lib/env/server.ts` holds everything secret and
is validated by a Zod schema. `src/lib/env/client.ts` holds only `NEXT_PUBLIC_*`
values. Nothing imports across the line.

**A runtime guard that fails loudly.** `server.ts` throws at import time if
`window` is defined, with a message naming the correct alternative. That converts a
silent leak into an immediate crash in development, which is the only way this
class of mistake gets noticed.

**A static check as well.** A checker walks the import graph from every
`'use client'` entry point and fails if `env/server` is reachable, because the
runtime guard only fires on a code path someone actually executed.

**Validation at boot, not at first use.** `loadServerEnv()` parses `process.env`
once, at module load, and throws a formatted report listing every offending
variable with a reason and a pointer to `.env.example` and `docs/SETUP.md`. It
throws rather than logging and continuing: starting with invalid configuration is
never the safer option, and a process that half-works is harder to diagnose than
one that refuses.

**Empty means absent.** A `.env` file cannot express "unset" — an unused optional
variable is almost always present as an empty string. `emptyToUndefined` maps `''`
to `undefined`, so `DIFY_API_KEY=""` reads as "AI is not configured" rather than
"AI is configured with an empty key", which would otherwise fail much later and far
less clearly.

**Capability flags, derived once.** `serverEnv.features` exposes `ai`, `email` and
`webPush`, each derived from all the variables that capability needs. Call sites ask
"is email configured?" rather than re-deriving it from four variables, so the
definition of "configured" cannot drift between features — and an unconfigured
capability is *visibly unavailable* rather than silently broken.

**Semantic validation, not just presence.** `DATABASE_URL` must be a PostgreSQL
connection string; `REDIS_URL` must be a Redis one; `AUTH_SECRET` must be at least
32 characters and the failure message includes the exact command to generate one;
`APP_URL` must be absolute and is normalised to have no trailing slash so that
every URL join in the codebase behaves the same way.

## Consequences

A wrong `.env` produces one complete list of problems at startup instead of a
sequence of individual failures. A secret cannot reach the browser without
tripping either the guard or the checker. Feature availability is a boolean the
whole codebase agrees on.

The costs are minor and worth naming: the two-module split means occasionally
adding a variable in two places when a value must be known on both sides, and
`process.env` cannot be read ad hoc — anything new has to be added to the schema
first. That friction is the point.

## Alternatives considered

**`process.env` directly, with `??` defaults at each use.** No boot-time report, no
type safety, and a typo silently becomes a default. This is how configuration bugs
survive to production.

**One module for all configuration, with discipline about imports.** Discipline is
not a mechanism. The whole value of the split is that the failure mode becomes a
crash rather than a leak.

**`@t3-oss/env-nextjs`.** Does very nearly this, and well. Rejected because the
implementation is about eighty lines of Zod, and this project prefers owning the
boundary where secrets are concerned over adding a dependency that has to be
audited and tracked.
