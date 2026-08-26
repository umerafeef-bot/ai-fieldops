# Architecture decision records

One file per decision that was expensive enough to be worth revisiting later, in
the format: what forced the decision, what was decided, what it costs, and what
was rejected.

An ADR is not documentation of how the code works — that is
[`../ARCHITECTURE.md`](../ARCHITECTURE.md). An ADR exists so that a future
maintainer who disagrees with a choice can see whether they have new information
or are simply rediscovering the original trade-off.

Records are immutable once accepted. A reversal is a new record that supersedes
the old one; the old one stays, marked as superseded.

| # | Decision | Status |
| --- | --- | --- |
| [0001](0001-single-nextjs-application.md) | One Next.js application, not a split front end and API | Accepted |
| [0002](0002-error-model.md) | Two-channel error model, with `Result` for expected failure | Accepted |
| [0003](0003-data-model.md) | Domain model: tenancy, requests versus jobs, database-level invariants | Accepted |
| [0004](0004-design-language.md) | Design language: dense, quiet, priority-led | Accepted |
| [0005](0005-deterministic-queue-ordering.md) | Queue ordering by `(priorityRank, sequence)`, never by timestamp | Accepted |
| [0006](0006-offline-sync-contract.md) | Offline sync: idempotency keys plus optimistic concurrency | Accepted |
| [0007](0007-configuration-and-secrets.md) | Configuration validated at boot, secrets structurally server-only | Accepted |
