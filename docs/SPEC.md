# Specification

The brief this project is built against, recorded in the repository so that the
requirements outlive any one conversation about them.

> **On fidelity.** This is a restatement of the client's brief, reorganised under
> headings for reference. It is intended to be faithful in substance and in
> constraint, but it is not the original wording. Where this document and the
> brief as delivered disagree, **the brief is the authority** and this file should
> be corrected. Two instructions are reproduced verbatim below because their exact
> wording carries the intent.

---

## Verbatim instructions

> "Do not implement this like a university CRUD project. Implement it with the
> architecture, UX, security, error handling, validation, documentation, and
> maintainability expected from a professional commercial SaaS product. Prioritize
> depth and reliability over unnecessary features."

> "Do not ask unnecessary questions. If something can be reasonably decided from
> this specification, decide it and proceed." — paired with: "When a decision
> could materially affect the architecture, explain the decision briefly before
> implementing it."

---

## 1. Objective

An AI-powered, responsive, offline-first field-service management platform. A
customer reports a problem; the system analyses it, assigns it a priority, places
it in a queue, dispatches a technician, supports that technician while they work —
online or offline — records what happened, notifies the customer, and feeds the
result into analytics.

Every feature must have a stated business purpose. Depth and reliability are
preferred over breadth.

## 2. Roles

Four roles, with distinct interfaces rather than one interface with hidden
buttons.

**ADMIN** — users, organisation, security, configuration, audit, AI settings.

**MANAGER** — customers, service requests, jobs, technicians, queues,
assignments, analytics.

**TECHNICIAN** — mobile-first: accept, start, update and complete jobs; add notes,
parts and photographs; work offline.

**CUSTOMER** — create and track requests, view history, leave feedback.

## 3. Workflow

Customer submits a request → AI analysis proposes category, priority, required
skills and estimated duration → the request enters the queue → a manager assigns
it, or the recommendation engine proposes an assignment → the technician performs
the work, online or offline → completion is recorded → the customer is notified →
analytics update.

## 4. Priority and queueing

Five levels: CRITICAL, URGENT, HIGH, NORMAL, LOW.

NORMAL priority work is served first-in, first-out. Higher priorities may preempt
lower ones. **The queue algorithm must be deterministic and unit-testable.**

## 5. Offline requirements

The technician interface must remain usable with no connectivity. Reads come from
a local cache; writes are queued locally and synchronised on reconnection.
Replayed mutations must be idempotent where appropriate, and conflict-resolution
rules must be documented rather than implicit.

Implemented with IndexedDB, a service worker, an outbound mutation queue and a
sync engine.

## 6. Security requirements

Password hashing. Secure session management. Role-based access control. TOTP
two-factor authentication with recovery codes. Password reset and email
verification. Input validation on every boundary. Authorisation checked on every
API route. Rate limiting. Secure HTTP headers. File-upload validation including
type and size restrictions. Audit logging. Secret management. Safe error handling
that does not leak internals. Database access control.

Specific prohibitions, which are treated as hard constraints:

- Never expose API keys, database credentials or Dify secrets to the browser.
- No secrets in client-side code.
- Never allow an LLM to perform privileged database operations directly.
- AI output must always be validated before the backend trusts it. Never trust AI
  output blindly.
- Do not implement fake functionality while presenting it as production
  functionality.
- If an external service requires credentials, document the requirement clearly.
- Prefer free and open-source solutions; do not introduce unnecessary paid
  infrastructure.

## 7. Data model

At minimum thirteen entities: User, Organization, Customer, Technician,
ServiceRequest, Job, QueueItem, Notification, Device, SyncOperation, AuditLog,
Attachment, Feedback.

## 8. Interface requirements

The product must read as a modern enterprise SaaS application — Linear and Stripe
are the stated references. Explicitly to be avoided: excessive gradients, oversized
buttons, unnecessary animation, and dashboards that look amateur.

## 9. Responsive requirements

Verified at 1920×1080, 1440×900, 1366×768, 1024×768 and 390×844. Technician
interfaces are designed mobile-first rather than adapted down.

## 10. Analytics

A dashboard of named metrics with charts: request volume, resolution times, SLA
attainment, technician utilisation and workload, queue depth and wait times,
priority mix, and customer satisfaction.

## 11. AI features

Dify is the orchestration layer, with four workflows:

1. **Complaint analysis** — category, priority, required skills, estimated
   duration.
2. **Technician recommendation** — ranked candidates with reasoning.
3. **Job summary** — a readable account of what was done.
4. **Business analyst** — natural-language questions about the data.

All four are advisory. Their output is recorded and validated; it is never
executed directly.

## 12. Required technology

Next.js, TypeScript in strict mode, Tailwind CSS, shadcn/ui, React, TanStack Query
where appropriate, Recharts, PWA. Next.js server and API architecture.
PostgreSQL with Prisma. Redis and BullMQ where appropriate, alongside the
product's own business-level priority queue. IndexedDB, a service worker, an
offline mutation queue and a sync engine. Secure authentication with sessions,
RBAC, TOTP 2FA, recovery codes, password reset and email verification. Dify for AI
orchestration. Web push, in-app and email notifications.

## 13. Engineering rules

The brief sets out twenty-four numbered rules. In substance they require:
architecture before speed; no unmarked placeholders for critical features; every
feature justified by a business purpose; strict typing with no escape hatches;
validation at every boundary; errors handled deliberately rather than swallowed;
security treated as a default rather than a later pass; documentation kept current
with the code; deterministic, testable domain logic; consistent interface
patterns; accessibility and responsiveness as requirements rather than polish; and
**a verification gate — typecheck, lint, tests, build — that must pass before any
task is called done.**

## 14. Method

Seven days, each ending with verification, tests, fixes, a build check, updated
documentation, a commit and a report.

1. Foundation and interface
2. Authentication and security
3. Field-service workflow and the FIFO queue
4. Dify integration and AI features
5. Offline, sync and notifications
6. Analytics, polish and testing
7. Deployment, documentation and final QA

---

## Traceability

Where each requirement currently stands is recorded in the daily reports under
[`docs/reports/`](reports/), and the reasoning behind the choices made in service
of these requirements is in [`ARCHITECTURE.md`](ARCHITECTURE.md) and the ADRs.
