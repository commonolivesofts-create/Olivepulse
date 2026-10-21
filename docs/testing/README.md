# Testing

## Server tests (`server/`)

```
cd server
npm test
```

- Uses a **separate database**, `olivepulse_test` (the `TEST_DB_NAME` setting). It is created automatically on the first run, then migrated and seeded before every run.
- Test data is **deleted** between tests. The setup refuses to run against any database whose name does not end in `_test`, so `olivepulse_dev` is never touched.
- MySQL must be running in XAMPP. Credentials come from `server/.env` (`DB_HOST`, `DB_USER`, `DB_PASSWORD`).
- Test files run one after another (they share the database).

| File | What it checks |
|---|---|
| `tests/system.test.js` | `/health`, `/ready`, 404 and invalid JSON responses |
| `tests/auth.login.test.js` | Sign-in success and failures, identical error for unknown email and wrong password, disabled/inactive accounts (AC-02), rate limiting, CSRF |
| `tests/auth.session.test.js` | Logout, idle and absolute timeouts, disabled account ends sessions, sign out other devices, cannot revoke another user's session, password change, profile safe fields |
| `tests/auth.activate.test.js` | `admin:create` bootstrap rules, activation link single-use and expiry, password policy |
| `tests/access.test.js` | Reporting-tree scope (recursive CTE), role → data scope, `requirePermission`, password policy |
| `tests/database.dates.test.js` | Times in hand-written SQL are written as UTC with milliseconds whatever the computer's time zone (India on the VPS and laptops, UTC in CI): named, positional and IN-list values, same-second comparisons, other values unchanged |
| `tests/projects.leads.test.js` | Project Leads and sub-projects (D-93 … D-102): a Lead (also an Employee) gives tasks to anyone and outsiders become members; only inside the led, unarchived project; the Lead counts as creator; grouped assignee options; who may be added; Lead notifications with a link; sub-projects one level, led by anyone, owner = parent owner; who may create them; parent Leads see and manage them within the permission matrix; archiving cascades and restoring waits for the parent; list and filter by parent |
| `tests/attachments.test.js` | Attachments (D-103 … D-111): types checked by content, names cleaned, 10 MB; task files seen by everyone who sees the task, never by others or through another task; inline pictures in a sandbox, PDFs downloaded with a safe UTF-8 name; 10 per task, closed tasks, read-only members, the permission; removing hides at once, shows in the activity, Admins need a reason; report files: draft first, private until submitted, never via project membership, revisions after submitting, locked after the edit window, Admin removal as a correction, 5 per report; removed files deleted from disk after 30 days |
| `tests/monitor.test.js` | Server monitor (5E, `npm run monitor`): when to email (at once; API and website only after 2 failed runs; again after 6 hours; once when fixed); the API, worker, email, disk (80% or under 10 GB free), certificate, backup and room-for-backups checks; one email per active Admin, no personal data in the subject |
| `tests/auth.throttle.test.js` | Per-account sign-in slowdown (A-1, 5E): 5 free wrong passwords, then the account waits — also from other computers; the right password works after the wait and clears the count; waiting attempts never check the password; the wait doubles up to 15 minutes; unknown addresses behave the same; other accounts unaffected; a capped memory |
| `tests/auth.mfa.test.js` | Two-step sign-in (5D-1): codes match the RFC 6238 test values, one step of clock difference, no reuse; set-up for Admins only with a password confirmation, stored encrypted and hashed, recovery codes shown once, security email without codes; sign-in asks for a code before any session, wrong codes logged and rate-limited, the same code never twice, forged or expired challenges refused, recovery codes once each; turning off and new codes need password + code; another Admin can remove it (never for themselves, never non-Admins); the emergency `mfa:reset` command |
| `tests/auth.reset.test.js` | Forgot/reset password: same answer for any email, hashed single-use expiring link, all sessions revoked, no email flood, rate limit (AC-13) |
| `tests/employees.create.test.js` | Create employee + invitation email that activates the account, duplicate email/code (409), manager rules, forbidden for non-Admins, resend invitation (AC-01) |
| `tests/employees.scope.test.js` | Admin/Manager/Employee see exactly their scope in list, search, dropdown, tree and summary; out-of-scope IDs give 404; managers cannot change records (AC-03) |
| `tests/access.permissions.test.js` | Password confirmation (valid, wrong, expired, forged, other session), permission matrix changes take effect, locked/protected permissions, role changes and their guards |
| `tests/access.negative.test.js` | Every Admin-only route refused for Manager and Employee (403), out-of-scope IDs (404), signed-out callers (401) |
| `tests/audit.sessions.test.js` | Audit list, filters and one employee's history; admin listing and revoking of sessions |
| `tests/projects.test.js` | Project create (code, owner rules, Lead owner), who sees which project (D-27), owner-only editing, owner change, archive/restore read-only, members (own team only, no duplicates, owner protected), project history |
| `tests/tasks.test.js` | Task create (TSK number; self-only for Employees even with forged input — AC-04; matrix 3.3), project link rules (member, archived, not visible), move/detach history, who sees which task (D-30, D-10), filters (status, search, project, overdue, due range), D-8 workflow with reasons, closed tasks read-only, row_version conflicts, reassignment, assignee options |
| `tests/tasks.views.test.js` | Comments (who may comment, edit, delete; soft delete; audit without text), board columns (14-day Completed, no Cancelled), home summary reconciles with the list filters, project task list and counts scoped to the viewer, recent updates, members with open tasks (D-42), project visible through tasks (D-41) |
| `tests/dailyReports.test.js` | Work-day rules (weekends, holidays, working-day overrides, cutoff + grace in a time zone, edit window), calendar set-up and policy with history, Admin-only settings, drafts and submission rules (entries or "no work", time spent, 24 h limit), task entries and visibility, lateness of backfills, future/before-start dates, revisions, stale tabs, locked reports, my days (missing / excused / day off / exempt), excused days (working days only, no duplicates, Managers own team only) |
| `tests/dailyReports.team.test.js` | Team monitor for one day and a period (tree only, never yourself, drafts hidden, most urgent first, search, 31-day limit), home summary, a person's days in and out of scope, reading others' submitted reports, Admin correction (reason required, submission time and late flag kept, shown as a correction, stale versions, drafts private, tasks checked against the author) |
| `tests/dailyReports.freeze.test.js` | Saved finished days (4E, R-21): only finished days, from the calendar start, once, never beyond the real time, in batches, part of the worker round; **time travel** — exempting, deactivating, a late holiday, policy and working-day changes leave saved days (and the monitor numbers) unchanged while today follows the new rules; late reports and excuses still update the saved day; saved results match the screens; recalculation is Admin only with reason and password, matches its preview, is audited; range limits |
| `tests/reports.test.js` | Stage 5A reports: date presets in the company time zone (Monday weeks, last month, custom limits); who is in a report (Admin all, Manager tree, Employee self; peer filters return nothing, peer drill-downs 404; employees cannot download); inactive people kept for past periods; register counts on saved days (on time, late, missing, excused, exempt, rate, live days) and totals = sum of rows; drill-down days match the numbers; server sorting and stable paging; work summary from task history (assigned, completed while assigned, overdue at the end of the period, reassignment), logged minutes (unknown ≠ 0), blockers; only visible tasks count; CSV = screen rows, BOM, formula-safe cells, audited, rate-limited, 100,000-row limit |
| `tests/reports.work.test.js` | Stage 5B reports: task performance from the status history (cycle time, unavailable without In progress, time in status, on time / late, reopens, filters, tasks closed before the period left out unless "any time", only visible tasks, CSV); project progress (cancelled not counted, completion %, status mix, overdue, due soon, remaining estimate, unestimated never 0, drill-down to exactly those tasks, hidden and archived projects); team capacity (tree only, blocked, overdue, estimates, shares); activity report (Admin only, task, event and period filters, CSV) |
| `tests/dashboard.test.js` | Stage 5C dashboards: 8 Monday weeks ending today; **every dashboard number equals its report** for Admin, Manager and Employee (weekly rate and completed tasks, tasks by status, open, overdue, active projects, compliance per team); urgent overdue most urgent first; scope (Managers see only their tree; Employees get no team blocks); not set up |
| `tests/notifications.test.js` | Outbox written with the change; assignment, completion, reopening and comment notifications to the right people (never the actor, never inactive people, off rules skipped); no duplicates when dispatched twice; due soon / overdue (once a day, optional manager); missing daily update after deadline + grace (submitted, exempt, excused not reminded; nothing without a deadline); escalation off by default, then once; scheduler slots run once; worker rounds; inbox, unread count, mark read, rules (Admin only, audited), worker status |
| `tests/email.test.js` | SMTP password encrypted, needs password confirmation, never returned or audited; test email to yourself only; email health; notification emails to one person with no private details, once; skipped when off (rule or personal choice); retries 1/5/30/120 min then gave up; no double sending; Admin alert when the last 3 attempts failed; safe template placeholders, edit and reset; email log Admin-only |
| `tests/security.routes.test.js` | Route walker (5D-2): lists all routes; none unguarded; 401 for every non-public route signed out; every change refuses a missing CSRF token; a person without the route's permission gets 403 before any input is read; every route is in the API inventory |
| `tests/security.headers.test.js` | API headers (CSP, nosniff, frame options, referrer policy, HSTS, no X-Powered-By), session cookie HttpOnly + SameSite, 1 MB body limit, CORS answers only name the own app, changes from another site refused |
| `tests/reports.reconcile.test.js` | Reconciliation (5D-3, AC-12): for Admin, Manager and Employee, every report's CSV has exactly as many rows as the screen's total; smaller roles get smaller totals (company → tree → self) |
| `tests/retention.test.js` | Housekeeping (5D-3, D-92): read notifications older than 12 months removed with their email-log rows; ended sessions and used or expired links removed after 30 days; active ones kept; a pretended future time never deletes early; the audit log is never touched |
| `tests/database.json.test.js` | JSON columns read back unchanged on MariaDB and MySQL 8 (text, numbers, true/false, empty, lists, objects; model and plain SQL); a reporting cutoff time saves and shows (the 5D-3 CI failure); MySQL 8's strict SQL mode is on for every connection |
| `tests/schema.test.js` | Every unique constraint from the blueprint exists in the database; automatic created_at / updated_at keep milliseconds (DATETIME(3)) |
| `tests/employees.hierarchy.test.js` | Manager changes with loop protection, deactivation moves direct reports and signs the person out, reactivation, reporting requirement, profile edits (AC-02) |

`resetData()` also restores the default permission grants, because some tests change the matrix.

Helpers in `tests/helpers.js`: `resetData()`, `createPerson({ role, managerEmployeeId, ... })`, `createCompany()` (a small 7-person company), `signIn(app, { user })`, `send(session, method, url)`, `tokenFromLastEmail()`.

Emails: tests run with `MAIL_TRANSPORT=memory`, so nothing is written or sent; tests read the captured emails from `sentMail`.

## Background worker

Reminders and notifications are sent by the worker (`npm run worker`, a third terminal). How it works and how to test reminders without waiting for the real time: [worker guide](../deployment/worker.md).

## Manual end-to-end checks

Never point a manual test at `olivepulse_dev` (see CLAUDE.md). Run a second API and web app on other ports against the test database:

```
# PowerShell, inside server/
$env:DB_NAME='olivepulse_test'; $env:PORT='4100'; $env:CLIENT_ORIGIN='http://localhost:5199'; $env:APP_URL='http://localhost:5199'
node src/index.js
# second terminal, inside client/
$env:VITE_API_PROXY_TARGET='http://localhost:4100'; npx vite --port 5199
```

## Browser tests (`e2e/`, Stage 5D-3)

The master prompt's acceptance flows in a real browser, plus the accessibility scan (axe) of the main pages for each role. They start **their own** API (port 4100) and built web app (port 5199, with the production security headers) against `olivepulse_test` only, with test-only secrets. They never reuse a running server, so your dev servers on 4000/5173 and `olivepulse_dev` are not touched.

```
cd e2e
npm install        # first time only
npm test           # about 2–3 minutes
```

- MySQL must be running in XAMPP, and the server tests must have run at least once (they create and migrate `olivepulse_test`).
- On your computer the tests use **Microsoft Edge** (already installed). In CI they use Chromium (the *Browser tests* job).
- If a test fails, the screenshot and a trace are in `e2e/test-results/` (`npx playwright show-trace <file>`).

| File | What it checks |
|---|---|
| `tests/01-onboarding.spec.js` | Admin creates an employee with a manager and an Exempt override; the invitation email has a one-time link and no password; activating works once; the new person signs in and sees an employee's menu (AC-01, AC-08) |
| `tests/02-scope.spec.js` | A Manager sees only their tree, also when typing a peer's address; an Employee cannot assign a task to someone else, even with a forged request; a Manager can assign within their tree but not to a peer's employee (AC-03, AC-04) |
| `tests/03-tasks-projects.spec.js` | A task without a project is created, worked on and completed; a project task appears in its project, and archiving the project keeps it (AC-05, AC-06) |
| `tests/04-daily-reports.spec.js` | Missing-update reminder: one per day even when the worker runs twice, none for someone exempt; a submitted update appears in the manager's team monitor (AC-09, AC-10) |
| `tests/05-reports.spec.js` | A Manager's report and its CSV show the same people, only their tree; an Employee sees only their own row and cannot download (AC-12) |
| `tests/06-two-step.spec.js` | An Admin turns on two-step sign-in and signs in with a code; a wrong code is refused (5D-1) |
| `tests/07-accessibility.spec.js` | axe scan (WCAG 2.0–2.2 A/AA) of the main pages for Admin, Manager and Employee, in **both themes** (light and dark, Stage 5G): no serious or critical problems (D-91) |
| `tests/08-theme.spec.js` | Light/dark theme (Stage 5G): follows the system setting until the person chooses, the sun/moon choice is remembered after a reload, and the theme is set before the app runs (no flash) |
| `tests/09-navigation.spec.js` | Top bar (Stage 5G): Admin groups, keyboard dropdown (Enter, arrows, Escape back to the button), current page in amber on sub-pages, Ctrl K lists only allowed pages (an Employee cannot find Settings), the full-screen phone menu (44px rows, focus kept inside, Escape), Skip to content and Sign out; accessibility scan with the menus, palette and phone menu open, in both themes |
| `tests/10-task-cards.spec.js` | Cards / Table switch on the task list (Stage 5G): the same task as a card with the same link, the choice remembered after a reload, accessibility scan of the cards view in both themes |
| `tests/11-sizes.spec.js` | Exact sizes (Stage 5G size audit): measures buttons and inputs (38px), tabs and menu items (36px), the Segmented switch (32px), the checkbox (20px) and table rows (44px) on the style guide, and that every tap target on a phone is at least 44px |
| `tests/12-leads-and-files.spec.js` | Stage 6 in a real browser: an Employee Lead gives a task with a file to a Manager outside the project (who joins it) and the file downloads unchanged; a sub-project led by someone from another team, with its notification; a file on the daily update (saved as a draft first); the new screens pass the accessibility scan in both themes |
| `deploy/tests/backup-sim.sh` | A dry run of the real `backup.sh` and `restore-test.sh` with a MySQL stand-in (D-111): every snapshot is complete; a file already in the previous snapshot is the same file on disk (hard link), so 3 snapshots take about one extra copy; the restore test fails on a wrong checksum or a missing file; snapshots older than 14 days go and the newer ones keep the shared files. CI job "Deploy scripts (dry run)" |
| `deploy/tests/deploy-sim.sh` | A dry run of the real `deploy.sh` in a temporary folder with stand-ins for systemd, sudo and npm (incident 2026-10-20): a missing setting stops the update before anything stops; a version that does not answer is switched back and systemd's restart block is cleared first; a newer `deploy.sh` takes over once; a normal update. CI job "Deploy scripts (dry run)" |

## Speed test

See [speed test](performance.md): `npm run perf:seed` and `npm run perf:measure` (test database only).

## Security and accessibility reviews

See [security review](../security/review.md) and [accessibility review](accessibility.md) (Stage 5D-2).

## Client tests (`client/`)

```
cd client
npm test
```

Component tests with Vitest, Testing Library and jsdom. No server or database needed.

| File | What it checks |
|---|---|
| `src/features/auth/LoginPage.test.jsx` | Required fields, server error display, session-ended message, safe redirect after sign-in |
| `src/features/access/access.test.jsx` | Checkbox (locked/toggle), audit action labels and change lists, password-confirmation token lifetime |
| `src/components/ui/Button.test.jsx` | Button keyboard use, loading, icon-only label, touch size |
| `src/hooks/useApiData.test.jsx` | Loads once, reloads on new filters, shows errors |
| `src/features/projects/projects.test.jsx` | Project status/priority/role labels, archived badge, TextAreaField |
| `src/features/tasks/tasks.test.jsx` | Status and move labels, estimate format, due date/time conversion (D-34), Tabs, StatGrid links and tones, Board columns |
| `src/features/dailyReports/dailyReports.test.jsx` | Day-state, entry-type and excuse labels, days off, read-only report view, report form state (editor and correction) |
| `src/features/notifications/notifications.test.jsx` | Inbox list (unread for screen readers, keyboard), rule texts, email log labels |
| `src/features/employees/employees.test.jsx` | Reporting tree builder; daily-report requirement field shows the effective result |

## Continuous integration (GitHub Actions)

[`.github/workflows/ci.yml`](../../.github/workflows/ci.yml) runs on every push and pull request:

| Job | Steps |
|---|---|
| **Server (MySQL 8)** | `npm ci` → lint → format check → migrations on a clean **MySQL 8.4** database (up, seed, full rollback, up again, seed) → all server tests against MySQL 8 |
| **Client** | `npm ci` → lint → format check → tests → production build |

This is the "test migrations on a clean MySQL 8 database" step required before launch (risk R-02, AC-14), now done automatically on every push. The MySQL password in the workflow is for a throwaway database inside the CI machine, not a real secret.

See the results on GitHub: repository → **Actions** tab → the latest run. A green tick next to a commit means both jobs passed.

## Before committing

Run in both `server/` and `client/`: `npm test`, `npm run lint`, `npm run format:check`.
