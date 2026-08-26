# Day 1 — Foundation and interface

**Date:** 2026-08-26
**Scope:** project foundation, data model, platform libraries, design system,
application shell, state and error handling, tests, documentation.

---

## What exists now

Eighty-three files under `src/`, about 7,900 lines, plus a 971-line Prisma schema,
93 lines of SQL constraints, a 544-line seed script and 1,460 lines of
documentation.

**Configuration.** `docker-compose.yml` provisions PostgreSQL 16 and Redis 7 with
health checks, deterministic collation (`--lc-collate=C`, so `ORDER BY` is stable
across machines — the queue tests depend on it) and named volumes. Configuration is
validated at boot by a Zod schema split across `src/lib/env/server.ts` and
`src/lib/env/client.ts`, with a runtime guard that throws if the server module is
ever imported into a browser bundle. Strict TypeScript, ESLint with zero tolerated
warnings, Prettier, Vitest, a CI workflow, and an `npm run verify` gate that chains
typecheck, lint, test and build.

**Data model.** Twenty-three models and nineteen enums, against a required minimum
of thirteen entities. `Organization` is the tenant boundary and leads every
composite index. `ServiceRequest` and `Job` are separate lifecycles.
`QueueItem` carries the two integers the queue orders by. Invariants Prisma cannot
express — partial unique indexes, range checks, one active job per technician —
are applied as raw SQL by `npm run db:constraints`. The seed produces a coherent
tenant: an organisation, users in all four roles, technicians with skills,
customers, requests spread across the five priorities, and a queue whose order
demonstrates the algorithm.

**Platform libraries.** Twenty modules under `src/lib/`: the error taxonomy and its
two-channel exposure model, the `Result` type for expected failure, the API response
envelope and handler wrapper, structured JSON logging with key-name redaction,
scrypt password hashing with versioned self-describing records, the permission
table and data-scope axis, navigation derived from that same permission table, the
priority ordering with SLA targets, and the status vocabulary for four lifecycle
enums.

**Interface.** Twenty-one UI primitives on Radix, plus domain components (priority
rail, priority badge, status badge, sync indicator), the responsive shell (sidebar
with server-read collapse state, topbar, breadcrumbs, mobile sheet, bottom tab bar
capped per role), and the full set of state components: empty, error, loading
skeletons, confirmation dialog, toasts. Route-level `loading`, `error`,
`global-error` and `not-found` boundaries are all in place, including a
`global-error` that renders its own `<html>` with inline styles because the failure
it catches may be in a provider above it.

**Tests.** Nine files, 134 assertions across 33 groups, covering priority ordering,
permissions, navigation, the error taxonomy, password hashing, response
serialisation, environment validation, the status tables and the sidebar cookie
contract. They assert invariants rather than examples: that the priority comparator
is a strict total order, that no permission is granted to nobody, that navigation
visibility and API authorisation cannot disagree, that no error factory leaks its
operator-only channel.

**Documentation.** `README.md`, `docs/SPEC.md` (the brief, recorded in the
repository), `docs/ARCHITECTURE.md`, `docs/SETUP.md` (assumes-nothing setup
including Docker from scratch) and seven ADRs.

---

## Decisions that materially affect the architecture

Each is recorded in full, with the alternatives considered, in `docs/adr/`.

**One Next.js application rather than a split front end and API**
([0001](../adr/0001-single-nextjs-application.md)). One consumer, one type system,
one place to enforce authorisation. The layer boundary is enforced by a static
import checker instead of a network hop.

**Two-channel errors** ([0002](../adr/0002-error-model.md)). `details` is
client-facing and serialised verbatim; `internalDetails` is operator-only and never
leaves the server. Exposure is decided by whether the sentence was written for a
person, not by the status code.

**Requests and jobs are separate tables** ([0003](../adr/0003-data-model.md)). One
request can produce several visits, and a customer and a technician must not be
editing the same row.

**Queue ordering by `(priorityRank, sequence)`, never by timestamp**
([0005](../adr/0005-deterministic-queue-ordering.md)). Timestamps tie, drift
backwards under NTP correction, and mean nothing at all when they come from an
offline device's clock. Two integers make the ordering a total order that is
reproducible in a test with no clock. Ageing is deliberately excluded for the same
reason.

**Offline safety is two mechanisms, not one**
([0006](../adr/0006-offline-sync-contract.md)). Idempotency keys handle ambiguous
delivery; row versions handle divergence. Conflict rules are stated per field
class, and last-write-wins is rejected because "last" means "whose signal came
back first".

**Cross-tenant reads return 404, not 403.** A 403 confirms that a record exists,
which is an enumeration oracle. The 404 page's wording is deliberately ambiguous
between "gone" and "not yours".

**ADMIN cannot dispatch work.** Administrators manage users, security and
configuration; dispatch belongs to managers. This is asserted in a test so that
undoing it requires changing a stated policy rather than deleting a condition.

---

## Defects found and fixed during the day

Worth recording because each one argues for the practice that caught it.

**Administrators had an unreachable home page.** `ROLE_HOME.ADMIN` pointed at
`/admin`, which no navigation item served. Signing in as an administrator would
have landed on a 404 — a bad first thirty seconds and an awkward thing to debug.
Found by writing a test asserting that every role's home route is a navigation item
that role can see. Fixed by pointing administrators at `/dashboard`, and the
invariant is now permanent.

**A test asserted a false invariant.** "Never expose a 5xx message" — but
`dependencyUnavailableError` is a 503 whose message ("That feature is temporarily
unavailable. Try again shortly.") is both safe and useful. The rule was wrong, not
the code. Replaced with three narrower tests and a comment: status code is not the
test; whether the sentence was written for a reader is.

**The priority rail's height was ambiguous inside table cells.** Its vertical
variant sized itself from its parent, which is unreliable in a baseline-aligned
flex row. Now given an explicit height at each call site.

**A comment described a class that does not exist.** `app-shell.tsx` referred to a
`pb-mobilenav` utility; the code uses an arbitrary-value calculation. A comment that
lies is worse than no comment, so it was rewritten to describe what is there.

---

## Verification: what passed, and what I could not run

This must be stated plainly, because the brief's Rule 24 requires the full gate to
pass before a task is called done.

**I could not run the toolchain.** The environment this was built in has no access
to the npm registry — every install attempt returns HTTP 403 — so `npm install`
never completed, and therefore `tsc`, `eslint`, `next build`, `vitest` and
`prisma validate` were never executed. The code was written without a compiler.

**What I did run**, in place of it:

| Check | Result |
| --- | --- |
| Prisma schema structure: relation graph, back-references, index and enum consistency | 23 models, 19 enums, 92 relation fields, no structural errors |
| Import boundaries: no `src/lib` → `src/app`, no client path reaching `env/server` | 82 files, clean |
| Import resolution: every local import resolves, every named import exists in its module | 82 files, 57 local modules, clean |
| Seed and constraints cross-checked against the schema: model names, enum literals, SQL table names | Clean |
| Configuration files parse: `package.json`, `tsconfig.json`, ESLint, Prettier, `docker-compose.yml`, CI workflow | All parse |
| Tailwind: every custom class used in `src/` exists in `tailwind.config.ts` | Clean |
| Documentation: every relative link resolves | Clean |

Both static checkers were validated against deliberately broken inputs first, so
neither is reporting success vacuously.

**What this does and does not mean.** The classes of error I am most exposed to when
writing this volume of code without a compiler are misspelled imports, imports of
things that were never exported, and schema references that do not exist — and
those are exactly what the checkers cover. What they cannot catch is a type error:
a wrong prop type, a narrowing mistake, an incompatible generic. **Expect the first
`npm run verify` to surface some.** They will be mechanical, they will be in
TypeScript rather than in the design, and they are the reason the very first thing
to do with this code is run the gate:

```powershell
npm install
npm run verify
```

Anything it reports is a Day 2 opening task, ahead of new features.

---

## Deliberately not present

No authentication, so no signed-in screens. The interface is reviewable at
`/preview/{admin|manager|technician|customer}`, which refuses to render in
production, carries a banner on every page, and states that its content is sample
data. The single link to a page that does not exist yet — sign-in — says so in
plain text beside the button. No feature is presented as working when it is not,
and the sync indicator reads "Live" rather than "Synced" precisely because there is
no queue behind it yet.

---

## Day 2

Authentication and security: sessions with server-side records and revocation,
sign-in and sign-out, email verification, password reset, TOTP two-factor with
recovery codes, rate limiting on the credential endpoints, secure headers, the
audit log wired to real events, and the `requirePermission` guard applied across the
first real route handlers. Followed by the same closing ritual — verify, test, fix,
build, document, commit, report.
