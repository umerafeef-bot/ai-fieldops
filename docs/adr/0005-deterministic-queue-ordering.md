# 0005 — Queue ordering by `(priorityRank, sequence)`, never by timestamp

- **Status:** Accepted
- **Date:** 2026-08-26

## Context

The brief requires five priorities, strict FIFO within NORMAL, preemption by
higher priorities, and — stated explicitly — that the queue algorithm be
**deterministic and unit-testable**.

That last requirement rules out the obvious implementation. `ORDER BY priority,
createdAt` looks deterministic and is not: two rows created in the same
millisecond have no defined relative order, so the same query can return two
different sequences on two runs. Worse, `createdAt` is not a reliable clock. NTP
correction moves it backwards. A request captured offline on a technician's phone
carries that device's idea of the time, which may be minutes or days wrong.

A queue that cannot explain why it chose one job over another is not auditable,
and "why was I not next?" is a question this product must be able to answer.

## Decision

Two integer columns on `QueueItem`.

`priorityRank` — `CRITICAL = 0`, `URGENT = 1`, `HIGH = 2`, `NORMAL = 3`,
`LOW = 4`. Denormalised from the request's priority, so ordering never joins.

`sequence` — a monotonic counter, unique per organisation, assigned on entry to
the queue. Not a timestamp. Not global, so one busy tenant cannot punch gaps in
another's ordering.

The queue is `ORDER BY priorityRank ASC, sequence ASC`, backed by the index
`(organizationId, state, priorityRank, sequence)`.

The pair is unique, so the order is total: there is exactly one correct next item,
and it is the same on every machine, on every rerun, and in every test.
Renumbering a priority changes ranks, not the algorithm, which is why the tests
assert the *properties* of the ordering — monotonic, antisymmetric, transitive,
stable under shuffling — rather than the literal numbers.

**Preemption applies to what has not started.** A CRITICAL request placed at 16:00
is dispatched before a NORMAL one placed at 09:00, but it does not interrupt a
technician already on site: abandoning half-finished work costs more than it saves,
and the second visit is time nobody recovers.

**`QueueItemState.RESERVED`** holds an item for the duration of an assignment, so
two dispatchers acting at the same moment cannot both claim it. The reservation is
released if the assignment fails.

## Consequences

The ordering is reproducible in a test with no clock, no sleeping and no
flakiness, which is what makes the queue's behaviour specifiable at all.
Explaining a decision to a customer or an auditor reduces to reading two integers.

The costs are real. `priorityRank` is denormalised and must be updated whenever a
request's priority changes — enforced by putting that change behind a single domain
function rather than allowing direct updates. The per-tenant counter needs a safe
allocation strategy under concurrency: a counter row locked for the increment, not
`MAX(sequence) + 1` read outside a transaction. And `sequence` is not a time, so
anything reporting on *waiting time* uses the timestamps, which stay on the row for
exactly that purpose.

Ageing — where a long-waiting NORMAL item eventually outranks a newer HIGH one — is
deliberately not implemented. It would make the next item a function of the current
time, which is the property being avoided here. If it is ever wanted, it belongs in
a scheduled job that *raises the stored priority* and records why, so the ordering
stays a pure function of stored values and the change stays visible in the audit
log.

## Alternatives considered

**`ORDER BY priority, createdAt`.** Non-deterministic on ties and dependent on
untrustworthy clocks, as above.

**A Redis sorted set as the queue of record.** Fast, and BullMQ already brings
Redis. Rejected as the source of truth because the queue is business state that
must survive a Redis flush and be auditable in SQL alongside everything else.
Redis stays for background jobs and rate limiting, where losing state is
acceptable.

**A single computed `score` column.** Collapses both dimensions into one number
and is tempting for indexing. Rejected because it makes "which rule put this item
here?" unanswerable, and because rebalancing the weights silently reorders
history.
