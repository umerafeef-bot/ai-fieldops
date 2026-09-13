# Plan — Notifications, Real Job-Accept Flow & Activity Timeline (for tomorrow)

> Saved from the session of 2026-09-03. Task spec: "Notifications + Technician Job Activity".
> Rule of the day: extend what exists — do not rebuild. Inspect before writing.

## Audit summary (already done — verified against source)

Good news: **a large part of the required infrastructure already exists but is not wired in.**

1. **Notification model + API + UI exist and work**
   - Prisma `Notification` model (schema.prisma): `organizationId, userId, type, channel, status,
     title, body, data(Json), dedupeKey(unique), readAt, sentAt, createdAt`. Already matches the
     spec's required shape.
   - `src/lib/notifications/service.ts` — `createNotification()` (dedupe-aware, IN_APP/EMAIL/WEB_PUSH)
     plus typed helpers `notifyJobAssigned`, `notifyRequestTriaged`, `notifySlabreach`.
     **BUT: these helpers have ZERO call sites** — nothing in the request/job lifecycle ever calls them.
   - UI: `NotificationBell` (badge with unread count) in the topbar, `NotificationList`, polling hook
     `use-notifications.ts` (30s poll), `PATCH /api/notifications/[id]/read`. GET `/api/notifications`
     returns list + `unreadCount`. Only missing: **click → mark read → navigate to the request/job**,
     and a mark-all-read call (hook has it, bell may not expose it — check `notification-list.tsx`).
   - Server logs show `/api/notifications` being polled repeatedly → bell is mounted on the shared app
     layout. Verify it is also mounted in the **customer** layout (customer may use a different shell).

2. **Job lifecycle already distinguishes accept vs start at the DB level**
   - `Job` has `PENDING → ACCEPTED → TRAVELING → IN_PROGRESS → …` plus `assignedAt / acceptedAt /
     startedAt / completedAt` timestamps. `JobActions` (My Work) already shows **Accept** (PENDING) →
     **Start** (ACCEPTED) → **Complete** (IN_PROGRESS). Nothing new to build here.
   - **The bug the user reports**: `src/app/api/jobs/route.ts` PATCH maps job `ACCEPTED` → service
     request status `IN_PROGRESS` (line ~113: `ACCEPTED: 'IN_PROGRESS'`). So the moment the tech merely
     *accepts*, the customer-facing request turns "In progress" ("A technician is working on it now",
     `src/lib/domain/status.ts`) — i.e. it looks like the tech "picked up / started the job" when they
     have only accepted it. That is exactly the complaint in section 2/3 of the spec.

3. **Request status enum has no ACCEPTED state** — `ServiceRequestStatus` = SUBMITTED, TRIAGED, QUEUED,
   ASSIGNED, IN_PROGRESS, ON_HOLD, COMPLETED, CANCELLED. Decision (recommended): **do NOT add a DB
   enum value.** Keep the request at `ASSIGNED` until the job actually starts, and let the new activity
   events (TECHNICIAN_ACCEPTED) carry the "accepted" stage. Request `IN_PROGRESS` only when the job is
   `IN_PROGRESS`/`TRAVELING`. This keeps migration scope to one additive table.

4. **No activity/event table exists.** Staff request page, job page, customer request page and the
   public `/track/[token]` page all render timelines *derived from SLA timestamps + fixed step arrays*
   (`TIMELINE_STEPS = SUBMITTED→TRIAGED→ASSIGNED→IN_PROGRESS→COMPLETED`, no per-step timestamps, no AI
   analysis step, no accept step). Spec section 7 needs a real persisted activity log.

5. **Gemini 429**: `callGemini` in `src/lib/ai/dify-client.ts` already treats quota/4xx as **fatal**
   (no retry) — good, spec §1 is mostly about not looping (it doesn't) and surfacing a friendly error.
   Model in use: `gemini-3.5-flash` via `GEMINI_API_KEY` (server-side env). Verify key exists in `.env`
   and that the model name is valid for the key's project on the day of implementation. Analyze runs
   against the free tier and earlier today hit genuine `429 RESOURCE_EXHAUSTED` rate limits — a real
   quota ceiling, not a config error. Recommend-technician already has a deterministic no-AI fallback
   (matching.ts) so assignment keeps working during quota exhaustion; keep that.

6. **Duplicate-assignment guard missing**: the manager can click Recommend repeatedly → each call may
   create a second Job for the same request. Spec §1 says no duplicate assignments. Recommend should be
   idempotent: if the request already has an active (non-terminal) Job, return that instead of creating
   another.

## Work items (in implementation order)

### 1. Activity table (foundation for timeline + honest status wording)
- Prisma: new model `RequestActivity`:
  `id, organizationId, serviceRequestId, jobId?, actorUserId?, type (enum RequestActivityType:
  REQUEST_CREATED, REQUEST_TRIAGED, AI_ANALYZED, TECHNICIAN_ASSIGNED, TECHNICIAN_ACCEPTED, JOB_STARTED,
  JOB_COMPLETED, JOB_PAUSED, JOB_CANCELLED), summary/message String?, metadata Json?, createdAt`
  + indexes `[organizationId, serviceRequestId, createdAt]`, `[jobId]`. Enum addition requires a
  migration: `npx prisma migrate dev --name request_activity` (Postgres is in Docker — start with
  `docker compose up -d` first).
- New `src/lib/activities.ts`: `recordActivity(input)` — created **inside the same transaction** as the
  domain action (pass the `tx` client), never fire-and-forget, so timeline = real events.
- Writers (wire at the true action points):
  - REQUEST_CREATED — customer submit route, admin/manager create route, public submit route (3 files).
  - REQUEST_TRIAGED + AI_ANALYZED — analyze route after persisted triage.
  - TECHNICIAN_ASSIGNED — recommend route / workflows.ts where the Job is created + request set ASSIGNED.
  - TECHNICIAN_ACCEPTED / JOB_STARTED / JOB_COMPLETED (+ PAUSED/CANCELLED for completeness) — jobs PATCH.
- Readers (replace the derived/fixed step UI with DB-driven activity, keep visual design):
  - Staff request detail `(app)/requests/[id]` — replace/augment "Timeline" card.
  - `(app)/jobs/[id]` timeline card, dispatch view as needed.
  - Customer request detail `customer/requests/[id]` and public `track/[token]` — show real events
    ("09:40 — Technician accepted the job") and keep the big progress stepper as an overview.
  - Public track API must only ever expose customer-safe activity rows (never audit/AI internals).

### 2. Fix "accept ≠ started" semantics
- In `src/app/api/jobs/route.ts` PATCH mapping: job `ACCEPTED` must **leave the request at ASSIGNED**
  (currently forces IN_PROGRESS). Request becomes IN_PROGRESS only for job `TRAVELING`/`IN_PROGRESS`.
- Technician availability: unchanged rule is correct (BUSY while holding PENDING..PAUSED, AVAILABLE when
  none). Keep.
- Ensure no UI string anywhere claims the tech is working unless `job.startedAt`/IN_PROGRESS/TRAVELING —
  check `dispatch`, job list cards, request page Jobs list, and the `AiAnalysis`/status copy for the
  request page. PENDING job label is already "Assigned"/"Not accepted" — good.

### 3. Idempotent assignment (no duplicate jobs)
- recommend route: before creating a Job, query for an existing active job on the request
  (`status in PENDING/ACCEPTED/TRAVELING/IN_PROGRESS/PAUSED`); if found return it (200) instead of
  assigning again. Only create when none exists.

### 4. Wire real notifications (backend events → rows)
- In `src/lib/notifications/service.ts` add helpers mirroring the spec event names
  (`request.submitted`, `job.assigned`, `job.accepted`, `job.started`, `job.completed` already in the
  NotificationType union) with correct `data` deep links (`requestReference`, `jobReference`,
  `requestId`, `jobId`) so the bell can navigate.
- Call sites (inside the same transactions as the actions, dedupe keys per event instance):
  - **Request created** (customer/public/admin submit): notify every ACTIVE MANAGER in the org —
    "New Service Request … REF (category/title)". Helper must loop managers.
  - **Job assigned** (recommend): notify the technician's user — reuse `notifyJobAssigned`; also notify
    the customer that a technician was assigned? (spec example only lists technician — optional).
  - **Job accepted**: notify all managers — "Technician X accepted REF".
  - **Job started**: notify managers AND the customer (customer only if they have a user account) —
    "Your technician has started working on REF".
  - **Job completed**: notify managers AND customer.
  - Triage/AI-analyzed: notify customer (existing `notifyRequestTriaged` is unused — wire it).
- Guard: customer notifications only when `Customer.userId` exists (guest submissions have none).
- Never notify the actor themself (tech accepting → skip notifying the tech).

### 5. Notification UX on click
- In `notification-list` / bell: clicking a row calls `markRead(id)` then navigates to the deep link in
  `data` (`/requests/<id>`, `/jobs/<id>`, or `/track/…` for customers). Ensure the customer layout has
  the bell and that its links are customer-appropriate.
- Verify unread badge updates after markRead (hook already decrements) and persists (readAt in DB).

### 6. Friendly Gemini-quota handling (no crash, no fake AI)
- Analyze endpoint (`api/ai/requests/[id]/analyze`): on 429/quota failure, **record an AiAnalysis row
  with status FAILED (or UNAVAILABLE) + a human-readable message**, return a friendly structured error
  ("AI is temporarily unavailable — quota exceeded. Please try again later.") that the Analyze button
  renders in its modal; the request row must stay untouched (no partial triage), no duplicate rows.
- Analyze button client: surface that message; allow the manager to retry whenever they want; never
  auto-retry in a loop.
- Confirm `callGemini`'s fatal-429 path and confirm model/key validity once quota resets
  (one probe: `curl … generateContent` with the key from `.env`).

### 7. Verify + test end-to-end (spec §9) and persist checks
Run typecheck + full vitest suite (currently 420 tests) + eslint on changed files; add unit tests for
the activity recorder, the status-mapping change, and idempotent assignment.
Then live-flow test through the preview with the seeded accounts
(password `FieldOps-Dev-2026`; customer account credentials redacted for publication):
1. Ahmed submits a request → new RequestActivity row; managers' bell unread count goes up with
   "New Service Request".
2. Manager opens dispatch → AI Analyze (if quota OK) → activity REQUEST_TRIAGED/AI_ANALYZED.
3. Manager Recommend → request ASSIGNED + job PENDING; technician bell shows "New Job Assigned";
   refresh → still there (DB).
4. Technician (e.g. priya@northwind.test) sees NEW JOB (PENDING/Not accepted) → **Accept** → request
   status must stay ASSIGNED (or show accepted via activity), activity TECHNICIAN_ACCEPTED, manager
   notified. Customer tracking must NOT say "working" yet.
5. Technician **Start** → job IN_PROGRESS, request IN_PROGRESS, activity JOB_STARTED, manager +
   customer notified.
6. Technician **Complete** → job COMPLETED, request COMPLETED, activity JOB_COMPLETED, manager +
   customer notified, technician → AVAILABLE (after last active job).
7. Customer `/track/<token>` shows real event timeline with times and no "started working" entry before
   JOB_STARTED. Every step re-verified after full page reload. No duplicate jobs on double-click
   Recommend. Admin has no AI buttons and API returns 403 (regression).

## Files likely touched
- `prisma/schema.prisma` + one new migration
- new `src/lib/activities.ts` (+ test)
- `src/lib/notifications/service.ts` (+ call sites in submit ×3 routes, analyze route,
  recommend route / `src/lib/ai/workflows.ts`, `src/app/api/jobs/route.ts`)
- `src/app/api/jobs/route.ts` (accept→keep ASSIGNED mapping, activity + notifications)
- request pages: `(app)/requests/[id]`, `(app)/jobs/[id]`, `customer/requests/[id]`, `track/[token]`
  + public track API (activity rows)
- `notification-list.tsx` / `notification-bell.tsx` (click → read + navigate)
- analyze route + analyze-button (friendly 429)
- unit tests for the above

## Account / env reminders
- Docker DB must be up (`docker compose up -d`) before `prisma migrate dev`.
- `.env`: `GEMINI_API_KEY` set (Gemini is the AI provider; Dify keys were overwritten earlier — ignore).
- IPv4-first fix already applied in `next.config.mjs` (do not remove).
