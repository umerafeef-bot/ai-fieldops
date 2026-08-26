# 0006 — Offline sync: idempotency keys plus optimistic concurrency

- **Status:** Accepted
- **Date:** 2026-08-26

## Context

The brief requires the technician interface to work with no connectivity: local
reads, queued writes, synchronisation on reconnection, idempotency where
appropriate, and documented conflict-resolution rules.

Offline is not an edge case in this product. Plant rooms, basements, lift shafts
and rural sites are where the work happens. Two problems follow, and they are
different problems that are easy to conflate.

The first is *ambiguous delivery*. A phone sends a mutation as the signal drops.
The request arrived; the response did not. The client cannot tell whether the write
happened, and a naive retry books the same part twice.

The second is *divergence*. A technician edits a job from a cached copy that is
four hours old while a dispatcher edits the same job from the office. Both writes
are valid; they disagree.

## Decision

**Idempotency for the first problem.** Every queued mutation carries a
client-generated `SyncOperation.idempotencyKey`, unique in the database. A replay
of the same operation is recognised and acknowledged with the original outcome
rather than applied again. The key is generated when the intent is recorded on the
device, not when it is sent, so a retry after any kind of failure carries the same
key.

**Optimistic concurrency for the second.** `Job.version` increments on every
write. A client submits the version it last saw. If the stored version has moved
on, the server rejects the write and returns a conflict carrying both versions,
rather than overwriting.

**Conflict resolution is then per field class, and stated rather than implied.**

*Append-only data merges.* Notes, parts, photographs. Two people adding notes both
meant to add a note; nothing is lost by keeping both, and the timeline reads
correctly either way.

*Scalar fields surface to a person.* Status, scheduled time, assignee. Both values
are shown and the user chooses. Last-write-wins is rejected here because "last" is
decided by whose signal returned first, which is not a fact about the work.

*Completion is special.* A technician's account of a job they attended is the
authority, and the resolution reflects that rather than treating the office copy as
equal.

Every resolution is recorded in `SyncOperation.conflictResolution`, so the history
of a disputed row is reconstructable afterwards.

**The sync indicator tells the truth.** Synced, pending with a count, offline, or
failed with a reason. It is gated behind a capability flag and reads "Live" until
the queue exists, because an indicator that always claims success is worse than no
indicator: it teaches the technician to trust it, and then costs them a day's
notes.

## Consequences

Replay is safe, so the client can retry aggressively without a human deciding
whether it is safe to press the button again. Divergence becomes a visible,
resolvable event instead of silent data loss.

The costs: every mutating endpoint must accept and honour an idempotency key, and
every job write must carry a version, which means both are part of the API's shape
rather than a later addition. The `SyncOperation` table grows and needs a retention
policy. And conflict resolution needs interface work — a screen that shows two
values and asks — which is more expensive than dropping one of them.

`Job.version` covers the row that actually gets edited in two places at once. Other
entities are append-only or single-audience and do not need it; adding version
columns everywhere would be ceremony without a corresponding risk.

## Alternatives considered

**Last-write-wins by timestamp.** One line of code, and wrong: it resolves by whose
connection recovered first, using device clocks that are not comparable. It also
fails silently, which is the worst property a data-loss bug can have.

**CRDTs.** Correct by construction for concurrent editing and genuinely appealing.
Rejected as disproportionate: this domain has a handful of concurrently editable
scalars per row, not collaborative documents, and the operational cost of a CRDT
store plus the difficulty of auditing "who set this status?" outweigh the
elegance.

**Server-authoritative with offline reads only.** Simple and safe, and it fails the
brief: a technician who cannot record work while offline has to remember it and
type it up later, which is exactly the workflow the product exists to remove.
