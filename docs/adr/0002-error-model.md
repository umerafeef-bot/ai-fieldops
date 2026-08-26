# 0002 — Two-channel error model, with `Result` for expected failure

- **Status:** Accepted
- **Date:** 2026-08-26

## Context

Two things routinely go wrong in error handling on projects like this. The first
is that the same string is shown to the user and written to the log, which means
either the user reads about a Redis connection refusal or the operator reads
"Something went wrong". The second is that expected outcomes — validation failed,
this record moved on, you may not do that — are thrown as exceptions, which makes
them invisible in type signatures and easy to swallow.

The brief requires safe error handling that does not leak internals, and forbids
exposing infrastructure detail to the browser.

## Decision

**Two channels, separated by construction.** `AppError` carries `code`,
`httpStatus`, `message`, an `expose` flag, a client-facing `details` object and an
operator-only `internalDetails` object. `details` is serialised verbatim into the
response. `internalDetails` is logged and never serialised — nor is the `cause`
chain, nor a stack. When `expose` is false the client gets a generic sentence plus
the correlation id, and the specifics stay in the log.

Whether a message is exposed is decided by whether the sentence was written for a
person to read, not by the status code. A 503 saying "That feature is temporarily
unavailable. Try again shortly." is safe and useful; a 500 carrying a driver's
error string is neither.

**`Result<T, E>` for expected failure.** Domain functions that can fail in a
routine way return a result rather than throwing. Exceptions are reserved for the
genuinely unexpected. This keeps "cannot happen" and "happens fifty times a day"
distinguishable at the call site.

**One response envelope.** `{ ok: true, data }` or
`{ ok: false, error: { code, message, requestId, ... } }`, with
`Cache-Control: no-store` on every error and a request id that also appears in the
log line.

## Consequences

A screenshot from a user contains the request id, which is enough to find the
incident. Client code can branch on a stable `code` rather than parsing prose.
Adding a new failure mode means adding a factory with an explicit exposure
decision, which makes the decision visible in review.

The cost is discipline: every error must choose a channel, and it is possible to
put something in `details` that belongs in `internalDetails`. That is why
`response.test.ts` walks every operator-only value and every `cause.message` and
asserts their absence from the serialised body, and why the failure envelope's
exact key set is asserted — so a well-meant refactor that spreads the error object
into the response fails a test instead of shipping.

## Alternatives considered

**One message field with sanitisation at the edge.** Sanitising means guessing,
and a redaction pass over prose either removes useful detail or misses something.
Separating the channels at the point of construction means nothing needs guessing
later.

**Exceptions for everything, with a global handler.** Simpler to write, but
expected failures then have no presence in the type system, and a missing `catch`
turns a validation error into a 500.

**`neverthrow` or a similar library.** The `Result` type needed here is a few
lines. A dependency for it would have to be audited and kept current for no gain.
