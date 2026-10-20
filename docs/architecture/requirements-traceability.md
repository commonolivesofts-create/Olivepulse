# Requirements traceability matrix

Every requirement from the [requirements document](../requirements/OlivePulse_Requirements.md), the stage that delivers it, and its status.

- IDs like `EMP-001` and `AC-01` come from the spec.
- IDs marked † (e.g. `ACC-01†`) are **derived** in Stage 0 for spec sections that list rules without IDs, so they can be tracked too.
- **Status:** ✅ Done · 🟡 Partly done · ⬜ Planned · ⏸ Deferred (needs approval) · ⬜ (decided: D-x) = planned, shaped by an approved [decision](open-decisions.md)
- **Priority** from spec Section 2.3: P0 launch-critical, P1 desirable, P2 later.

Update the Status column at the end of every stage.

## Functional requirements

| ID | Requirement (short) | Spec | Priority | Stage | Status |
|---|---|---|---|---|---|
| EMP-001 | Admin creates employee + linked login in one transaction | 4.1 | P0 | 2 | ✅ (2B) |
| EMP-002 | Activation link to set password; no plaintext passwords emailed; verify/resend/expiry | 4.1 | P0 | 2 | ✅ (2A + 2B) |
| EMP-003 | Admin edits data, manager, status, reporting override without losing history; revoke sessions on deactivation | 4.1 | P0 | 2 | ✅ (2B) |
| EMP-004 | Employees edit safe profile fields only; manager editing only if explicitly granted | 4.1 | P0 | 2 | ✅ (2A + 2B) |
| EMP-005 | Employee list/search/filter, detail, reporting-tree selector | 4.1 | P0 | 2 | ✅ (2B) |
| EMP-005b | Safe bulk import | 4.1 | P1 | — | ⏸ only if approved |
| AUTH-001 | Login, logout, idle/absolute expiry, password change, session revocation, secure cookies, hashing, audit, rate limits | 4.2 | P0 | 2 | ✅ (2A) |
| AUTH-002 | Forgot/reset password: uniform response, hashed single-use short-lived tokens, sessions invalidated | 4.2 | P0 | 2 | ✅ (2B) |
| AUTH-003 | Role changes and sensitive updates: server-side authZ, old/new logged, optional reauth/MFA | 4.2 | P0 | 2 | ✅ (2C: password confirmation; 5D-1: optional authenticator-app two-step sign-in for Admins, D-90) |
| AUTH-004 | SMTP credentials encrypted, never revealed; test email; health visibility | 4.2 | P0 | 4 | ✅ (4D, D-69) |
| PRJ-001 | Create/view/edit/archive projects | 4.3 | P0 | 3 | ✅ (3A) |
| PRJ-002 | Project members and member roles, separate from company RBAC | 4.3 | P0 | 3 | ✅ (3A) |
| PRJ-003 | Project screen: tasks, counts, due workload, recent updates (scoped) | 4.3 | P0 | 3 | ✅ (3A screen; 3C task list, counts, due workload, recent updates — D-40) |
| PRJ-004 | No deleting projects with tasks; archive; detach/move tasks with history | 4.3 | P0 | 3 | ✅ archive/restore, no delete (3A, D-28); move/detach tasks with history (3B, D-33) |
| TSK-001 | Create task: title, details, assignee, optional project/priority/dates/estimate | 4.4 | P0 | 3 | ✅ (3B; tags not phase-approved) |
| TSK-002 | Create from project (prefilled) or directly (project or No Project); one validation service | 4.4 | P0 | 3 | ✅ (3B) |
| TSK-003 | Status workflow with transition checks, timestamps, blocker reason, completion/reopen history | 4.4 | P0 | 3 | ✅ (3B, D-8) |
| TSK-004 | View, edit, comment, activity, reassignment, progress note, attachment permissions | 4.4 | P0/P1 | 3, 6 | ✅ view, edit, activity, reassignment, status notes (3B); comments (3C, D-38); attachments brought forward from P1 by the product owner (Stage 6, D-103 … D-112) |
| TSK-005 | Task list filters, search, sorting, pagination, scoping | 4.4 | P0 | 3 | ✅ (3B) |
| TSK-006 | Task completion ≠ daily report; completed task can be a report entry | 4.4 | P0 | 3–4 | ⬜ |
| DAY-001 | Admin policy: default requirement, time zone, workdays, holidays, reminder time, grace, escalation; versioned | 5.1 | P0 | 4 | ✅ (4A policy, calendar, holidays; 4C escalation rule — all audited) |
| DAY-002 | Per-employee override INHERIT/REQUIRED/EXEMPT; effective value shown | 5.1 | P0 | 2 (field) + 4 (effect) | ✅ (2B shown; 4A expected days; 4C reminders) |
| DAY-003 | Applicability by status, requirement, calendar, excused date | 5.1 | P0 | 4 | ✅ (4A, D-47) |
| DAY-004 | One report per employee per work date; entries; submit needs entry or "no work" statement | 5.1 | P0 | 4 | ✅ (4A, D-48) |
| DAY-005 | Task-linked or ad-hoc entries | 5.1 | P0 | 4 | ✅ (4A, D-48, D-52) |
| DAY-006 | Draft/submitted, timestamps, lateness, revisions; edit window; admin correction with reason | 5.1 | P0 | 4 | ✅ (4A, D-49, D-50; Admin correction 4B, D-55) |
| DAY-007 | Missing computed per expected work date; excused/non-working excluded | 5.1 | P0 | 4 | ✅ (4A own days; 4B team monitor and person days — one shared rule; 4E finished days saved, R-21) |
| NOT-001 | Background worker, persistent run records, idempotent scheduling | 5.2 | P0 | 4 | ✅ (4C, D-62: `npm run worker`, `job_executions`, outbox, idempotency keys) |
| NOT-002 | In-app inbox, unread counts, deep links, mark read, email channel, preferences, templates | 5.2 | P0/P1 | 4 | ✅ (4C in-app; 4D email, templates, personal email choices) |
| NOT-003 | Delivery failures logged and retried; admin health alerts; no private data in subjects | 5.2 | P0 | 4 | ✅ (4D, D-66, D-68, D-69) |
| NOT-EVT† | Event table: assigned, completed/reopened, due soon, overdue, missing report, escalation — with dedup keys | 5.2 | P0/P1 | 3–4 | ⬜ (decided: D-5) |
| RPT-001 | Date presets with consistent time-zone boundaries | 6.3 | P0 | 5 | ✅ (5A: today, this week, this month, last month, custom — company time zone, Monday weeks, D-76) |
| RPT-002 | Drill-down, sorting, stable pagination, CSV export (XLSX/PDF P1) | 6.3 | P0/P1 | 5 | ✅ all six reports (5A–5B, D-79, D-80); no XLSX for now (D-88) |
| RPT-003 | No opaque productivity score; explained indicators only | 6.3 | P0 | 5 | ✅ every report explains its numbers; no score or ranking anywhere (D-83, D-85) |

## Access control (Section 3)

| ID | Requirement (short) | Spec | Stage | Status |
|---|---|---|---|---|
| ACC-01† | Action permissions (resource + action) combined with data scope ALL / SELF_AND_DESCENDANTS / SELF / PROJECT_MEMBER | 3.2 | 2 | 🟡 done incl. permission matrix (2C); PROJECT_MEMBER in Stage 3 |
| ACC-02† | Seed modules, resources, permissions and default role mappings | 3.2 | 2 | ✅ (2A) |
| ACC-03† | Same scope logic on detail, count, dropdown, search and export endpoints | 3.2 | 2–5 | 🟡 employees: list, detail, count, dropdown, search, tree share one filter (2B) |
| ACC-04† | Adjacency hierarchy, recursive CTE, no self-management or loops | 3.2 | 2 | ✅ (2A + 2B) |
| ACC-05† | Visibility follows current hierarchy; manager changes audited | 3.2 | 2 | ✅ (2B) |
| ACC-06† | Project membership never exposes unrelated employees' daily reports | 3.2 | 3–4 | ⬜ (decided: D-10) |
| ACC-07† | Assignment matrix (Admin any; Manager self + descendants; Employee self only); active assignee and task | 3.3 | 3 | ⬜ |

## Dashboards and reports (Section 6)

| ID | Requirement (short) | Spec | Stage | Status |
|---|---|---|---|---|
| DSH-01† | Admin dashboard | 6.1 | 5 (shell in 2) | ✅ (5C, D-86): headcount, active projects, work by status, most urgent overdue, compliance by team, 8-week trends, worker and email health |
| DSH-02† | Manager dashboard | 6.1 | 5 (shell in 2) | ✅ team tasks (3C), team daily updates (4B); 5C: this week, 8-week trends, compliance by team, work by status, urgent overdue, project progress |
| DSH-03† | Employee "My dashboard" | 6.1 | 3–4 (shell in 2) | ✅ My tasks and next due (3C); Today's update (4A); notifications (4C); 5C: recent days (submission history), your projects, this week, own 8-week trends |
| REP-01† | Employee work summary report | 6.2 | 5 | ✅ (5A, D-78) |
| REP-02† | Daily submission register | 6.2 | 4–5 | ✅ (5A, D-77, on the saved finished days of 4E) |
| REP-03† | Task performance report | 6.2 | 5 | ✅ (5B, D-81) |
| REP-04† | Project progress report | 6.2 | 5 | ✅ (5B, D-82) |
| REP-05† | Team capacity signal | 6.2 | 5 | ✅ (5B, D-83, no score) |
| REP-06† | Activity/audit report | 6.2 | 2 (log) + 5 (report) | ✅ audit log screen (2C); activity report with period, people, project, event filters and CSV (5B, D-84) |
| MET-01† | Metric definitions (on-time rate, compliance, cycle time, project completion, hours as self-reported) | 6.3 | 5 | ✅ (5A–5B: "How these numbers are calculated" on every report, D-85) |
| MET-02† | Dashboards, tables and exports share one scoped query layer | 6.3 | 5 | ✅ reports (5A–5B) and dashboards (5C) call the same report functions; `tests/dashboard.test.js` checks every dashboard number against its report for each role |

## UI / UX (Section 7)

| ID | Requirement (short) | Spec | Stage | Status |
|---|---|---|---|---|
| UI-01† | Navigation and screen inventory | 7.1 | 2–5 | ⬜ see [site map](sitemap.md) |
| UI-02† | Design tokens as CSS variables (colors, radius, shadowless) | 7.2 | 1 | ✅ |
| UI-03† | Responsive sidebar / collapsible mobile nav; 36–40px controls; 44px touch targets | 7.2 | 2 | ✅ (2A); navigation replaced by the top bar and full-screen phone menu in 5G-2 (Amendment 7.2-B), control sizes corrected to 38 / 44px |
| UI-04† | No placeholder names, fake stats, dead buttons | 7.2 | all | 🟡 ongoing |
| UI-05† | Focus rings, labels, keyboard paths, screen-reader notices, reduced motion | 7.2 | 1–5 | 🟡 base styles done |

## Architecture, data and security (Sections 8–10)

| ID | Requirement (short) | Spec | Stage | Status |
|---|---|---|---|---|
| ARC-01† | Modular monolith: React SPA + Express `/api/v1` + separate worker | 8.1 | 1 + 4 | 🟡 API done, worker Stage 4 |
| ARC-02† | Transactional outbox for notifications | 8.1 | 4 | ⬜ |
| ARC-03† | Required folder layout | 8.2 | 1 | ✅ |
| ARC-04† | JS/JSX only, ES modules, feature modules | 8.3 | 1 | ✅ |
| ARC-05† | Standard success/error JSON envelope | 8.3, 10.3 | 1 | ✅ |
| ARC-06† | Request validation, error middleware, OpenAPI docs, deterministic pagination | 8.3 | 1–5 | 🟡 error middleware + OpenAPI started |
| ARC-07† | Validate environment variables at startup; `.env.example`; no secrets committed | 8.3 | 1 | ✅ |
| ARC-08† | Migrations, seeders, rollback planning; no sync() | 8.3, 10.2 | 1 | ✅ infrastructure |
| DB-01† | 33-table normalized schema, BIGINT PKs, UTC DATETIME(3), DATE work dates | 9 | 2–4 | ⬜ see [blueprint](../database/schema-blueprint.md) |
| DB-02† | Essential indexes, FKs with RESTRICT, no cascade-delete of audit/security records | 9.3 | 2–4 | 🟡 Stage 2 tables complete; missing unique constraints added in 2C and guarded by a schema test |
| SEC-01† | Argon2id hashing, invitation/reset security, session invalidation, rate limiting | 10.1 | 2 | ✅ (2A + 2B) |
| SEC-02† | Permission + scope on every path incl. lookups, KPIs, exports, downloads, deep links; deny by default | 10.1 | 2–5 | ✅ route walker over all 125 routes (5D-2, `tests/security.routes.test.js`); scope tests per module |
| SEC-03† | Validation, parameterized queries, CSP, CORS allowlist, CSRF | 10.1 | 1–2 | ✅ (CSRF + validation in 2A; 5D-2: web-app CSP and headers, CORS test, raw SQL reviewed) |
| SEC-04† | Secrets encrypted / not in Git, logs, web storage or email; least-privilege SQL user; TLS | 10.1 | 1–5 | 🟡 secrets encrypted or hashed, Git history clean, logs redacted (5D-2); least-privilege SQL user and TLS in 5E |
| SEC-05† | File upload controls, private storage, signed downloads | 10.1 | 3 (P1) | — not applicable in V1 (no uploads; 5D-2 review) |
| SEC-06† | Audit login and sensitive actions; request correlation; backups | 10.1 | 2 + 5 | 🟡 audit of all Stage 2 actions + audit screen (2C); backups Stage 5 |
| NFR-01† | p95 list/report latency < 2 s at 500 employees / 50 users | 10.2 | 5 | 🟡 5D-3: realistic use p97.5 1.3 s (Manager) / 1.1 s (Admin) at 501 people, 20,000 tasks, 50 users; stress finding P-1 accepted for V1, revisit in 5E ([performance.md](../testing/performance.md)) |
| NFR-02† | Monitoring, restartable worker, backup/restore docs | 10.2 | 4–5 | 🟡 restartable worker (4A–4E), retention in housekeeping (5D-3); monitoring and backup/restore in 5E |
| NFR-03† | WCAG 2.2 AA-oriented review | 10.2 | 5 | ✅ (5D-2: axe 0 findings on 43 page states, keyboard pass, contrast, phones — [accessibility.md](../testing/accessibility.md)) |
| NFR-04† | Idempotent reference seeds | 10.2 | 2 | ✅ (2A) |
| NFR-05† | English UI, i18n-ready labels, time-zone-aware dates | 10.2 | 2–5 | ⬜ |
| OPS-01† | Health/readiness endpoints | Master prompt | 1 | ✅ |
| OPS-02† | ESLint, Prettier, automated tests | Master prompt | 1 | ✅ |
| OPS-03† | CI checks | Master prompt | 2C+ | ✅ GitHub Actions: lint, format, tests, build; server on MySQL 8.4 with migration round trip |
| OPS-04† | Logging without secrets | Master prompt | 1 | ✅ |

## Acceptance tests (Section 11.4)

| ID | Scenario | Stage | Status |
|---|---|---|---|
| AC-01 | Admin creates employee + secure invite; unique fields; no plaintext password emailed | 2 | ✅ tested (2B) |
| AC-02 | Inactive employee cannot log in; deactivation kills sessions, keeps history | 2 | ✅ tested (2A + 2B) |
| AC-03 | Manager sees/assigns own + descendants only; peer IDs denied | 2 (view) + 3 (assign) | 🟡 view part tested (2B); assignment in Stage 3 |
| AC-04 | Employee can only self-assign, even with forged API input | 3 | ✅ (3B tests) |
| AC-05 | Tasks without a project work end-to-end | 3–4 | 🟡 create/edit/complete (3B); reporting in Stage 4 |
| AC-06 | Project-linked tasks in project views; unlinking keeps history | 3 | ✅ (3B history; 3C project task list) |
| AC-07 | Due/overdue/complete notifications once per event key | 4 | ✅ (4C in-app, 4D email — tests) |
| AC-08 | Admin sets cutoff/workdays/time zone and employee override (create + edit) | 2 (override) + 4 | ✅ (2B override; 4A policy and calendar) |
| AC-09 | Missing-report alert; duplicate scheduler run never duplicates | 4 | ✅ (4C tests) |
| AC-10 | Submitted/exempt/excused/non-working days not counted as missing | 4 | ✅ (4A tests) |
| AC-11 | Late reports, edits and exceptions keep revision/audit history | 4 | ✅ (4A late flag, revisions, audited exceptions; 4B audited corrections with reasons) |
| AC-12 | Reports reconcile to source and honor scope on screen and export | 5 | ✅ one query for screen, totals and CSV (5A); dashboard = report tests (5C); CSV rows = screen total for every report and role (`tests/reports.reconcile.test.js`) and in the browser (`e2e/tests/05-reports.spec.js`) (5D-3) |
| AC-13 | Reset token hashed, single-use, expiring, no account enumeration | 2 | ✅ tested (2B) |
| AC-14 | Clean MySQL migration + upgrade without data loss; only reference data seeded | 2–5 (+ MySQL 8 check before launch) | ⬜ |
| AC-15 | Compact, readable, shadowless UI on desktop/tablet/mobile | 2–5 | ⬜ |

## Out of scope for V1 (Section 2.2)

Departments, designations master, attendance, GPS, activity monitoring, salary, payroll, leave, expenses, recruitment, appraisals, invoicing, multi-company, AI scoring — **not built** without a separate approved change request.

## Stage 6 — requested after go-live (2026-10-20)

| Request | Decisions | Status |
|---|---|---|
| A project's Lead assigns its tasks to anyone; people outside the project join it | D-93 … D-97 | ✅ built — `tests/projects.leads.test.js`, `tests/tasks.test.js` |
| Sub-projects created by Leads and assigned to anyone, with a notification | D-98 … D-102 | ✅ built — `tests/projects.leads.test.js` |
| Attachments on tasks and daily reports, seen like the task or report | D-103 … D-112 (spec 2.3 P1, TSK-004, 9.x files rules) | ✅ built — `tests/attachments.test.js` |
