# AI FieldOps — 4-Day Build Plan (Days 6–9)

> **Status:** Approved. Start Date: Tomorrow.
> **Goal:** Transform from working prototype → outstanding commercial SaaS product.

---

## Current State Audit (as of Day 5)

### What works today:
- Auth system (sign-in, 2FA, sessions, password reset, email verification)
- List pages with real data (requests, jobs, customers, technicians, queue)
- Notification bell + notifications page (empty state)
- Sync status indicator + offline infrastructure (IndexedDB, sync engine)
- PWA service worker + manifest
- All 4 Dify AI workflows via API (tested working)
- Sidebar navigation, theme toggle, responsive shell

### Pages that are placeholders (fake text, no content):
- /analytics — "Volumes, SLA performance and utilisation"
- /admin/users — "Accounts, roles and access"
- /admin/security — "Sessions, two-factor policy and sign-in rules"
- /admin/ai — "Analysis workflows and confidence thresholds"
- /admin/audit — "Who changed what, and when"

### What's missing entirely:
- Zero detail pages (no /requests/[id], /jobs/[id], etc.)
- Zero AI frontend UI (no chat, no analysis buttons)
- Zero charts (Recharts not even installed)
- Zero forms (no create/edit dialogs for anything)
- No file upload UI
- No loading skeletons on data pages
- No confirmation dialogs for destructive actions

---

## Day 6 — Detail Pages + AI UI (The Core Experience)

**Goal:** Every list item is clickable. AI is usable from the browser.

### Detail Pages
1. Request Detail /requests/[id] — Full request view with status timeline, customer info, AI analysis section, assign button
2. Job Detail /jobs/[id] — Job view with notes list, parts used, photo uploads, status transition buttons, AI job summary button
3. Customer Detail /customers/[id] — Customer profile, contact info, service history timeline
4. Technician Detail /technicians/[id] — Profile, skills with proficiency bars, workload, availability toggle

### AI Frontend UI
5. Business Analyst Chat /admin/ai — Chat interface with text input, message history, streaming responses
6. "Analyze" button on Request Detail — Triggers complaint analysis, shows results in a card
7. "Recommend Technician" button on dispatch — Shows ranked technicians with scores
8. "Generate Summary" button on Job Detail — Shows customer-facing report

### Supporting work
9. Install Recharts
10. Loading skeleton components for detail pages
11. Error boundary for AI responses

---

## Day 7 — Analytics Dashboard + Charts

**Goal:** Managers see operational data at a glance.

### Analytics Dashboard
12. KPI Cards — Total jobs, active, pending, urgent, completed, avg times, SLA %
13. Jobs Over Time — Line chart showing job volume
14. Priority Distribution — Donut chart of requests by priority
15. Job Status Funnel — Requests → queued → assigned → completed
16. Technician Performance — Bar chart of jobs per technician
17. Category Breakdown — Horizontal bar chart
18. Filters — Date range, technician, priority, status

### Admin Pages
19. People Management /admin/users — User list, role badges, invite, edit, deactivate
20. Audit Log /admin/audit — Searchable table of system actions
21. Security Settings /admin/security — 2FA policy, session timeout, password policy

### UI Polish
22. Dark/light mode persistence (localStorage)
23. Toast notifications for all actions
24. Confirmation dialogs for destructive actions
25. Empty state illustrations

---

## Day 8 — Forms + CRUD + Mobile Polish

**Goal:** Users can create and manage everything from the UI.

### Forms
26. Create Request dialog
27. Assign Technician dialog
28. Add Job Note form
29. Record Parts form
30. Upload Photos (drag-and-drop / camera)
31. Customer Feedback form

### Mobile Experience
32. Technician mobile layout — Bottom tab bar, larger touch targets
33. Offline indicator banner
34. Pull-to-refresh on lists
35. Camera integration for photo upload

### Data Quality
36. Skeleton loaders on all pages
37. Search on all list pages
38. Pagination or infinite scroll

---

## Day 9 — Polish + Testing + Deployment Ready

**Goal:** Ship-quality product.

### Visual Polish
39. Consistent spacing audit
40. Typography scale
41. Color system harmonized
42. Hover/focus states on every element
43. Page transitions and animations

### Testing
44. E2E smoke test — Full flow from sign-in to job completion
45. Unit tests for new components
46. API integration tests

### Deployment
47. Docker Compose production config
48. Complete .env.example documentation
49. Deployment guide (Railway/Render/VPS)
50. README overhaul with screenshots

### Final QA
51. Responsive audit at all breakpoints
52. Accessibility audit
53. Performance check
54. Console error sweep
55. Git tag v1.0.0

---

## Priority Order (if time runs short)

### Must-have (Days 6-7):
- Detail pages for requests and jobs
- Business Analyst chat
- Analytics dashboard with charts
- AI buttons on detail pages

### Should-have (Day 8):
- Create request form
- Assign technician dialog
- Job note/parts forms
- Search on lists

### Nice-to-have (Day 9):
- Photo upload
- Mobile gestures
- E2E tests
- Deployment config

### Deferred (future):
- Real-time WebSocket updates
- Multi-organization support
- Custom report builder
- AI auto-assignment
