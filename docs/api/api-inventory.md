# API inventory

Source: requirements Section 8.4 (indicative list), 3.2, 10.1, 10.3. The formal contract is [openapi.yaml](openapi.yaml), which grows each stage.

## Rules for every route

- Base path `/api/v1`. JSON in, JSON out. Success `{ success, data, meta, message }`; error `{ success: false, error: { code, message, details? }, requestId }`.
- **Auth:** 🔓 public · 🔒 signed-in session cookie required.
- **CSRF:** every non-GET 🔒 route needs the `X-CSRF-Token` header. Public POST routes check the `Origin` header and are rate-limited.
- **Scope** (see [roles-and-access.md](../architecture/roles-and-access.md)): `ALL` Admin · `TREE` self + descendants · `SELF` · `MEMBER` project membership · `—` not record-based. Out-of-scope IDs return `404 NOT_FOUND`.
- **Lists** accept `page`, `limit` (max 100), `sort`, `order` and return `meta: { page, limit, total }`, with a stable tie-breaker on `id`.
- **Source:** "spec" = listed in Section 8.4 · "added" = added in Stage 0 because a requirement needs it.

Common errors: `400 VALIDATION_ERROR` (with `details` per field), `401 UNAUTHENTICATED`, `403 FORBIDDEN` (missing permission), `403 CSRF_INVALID`, `404 NOT_FOUND`, `409 CONFLICT` (duplicate or stale `row_version`), `429 RATE_LIMITED`, `500 INTERNAL_ERROR`, `503 DATABASE_UNAVAILABLE`.

## System — Stage 1 ✅

| Method | Path | Auth | Permission | Scope | Source |
|---|---|---|---|---|---|
| GET | `/health` | 🔓 | — | — | added (Stage 1) |
| GET | `/branding` | 🔓 | — | the company colour (preset and custom colour), readable before sign-in so the sign-in page uses it too | added (company colour) |
| GET | `/ready` | 🔓 | — | — | added (Stage 1) |

## Auth — Stage 2 (✅ built in 2A)

| Method | Path | Auth | Permission | Scope | Notes | Source |
|---|---|---|---|---|---|---|
| GET | `/auth/csrf` | 🔓 | — | — | Sets CSRF cookie, returns token | added |
| POST | `/auth/login` | 🔓 | — | — | Rate-limited; generic failure message; sets session cookie; audited | spec |
| POST | `/auth/logout` | 🔒 | — | SELF | Revokes current session | spec |
| POST | `/auth/logout-all` | 🔒 | — | SELF | Revokes all own sessions | added |
| GET | `/auth/me` | 🔒 | — | SELF | User, employee, role, permission keys (drives the menu) | spec |
| POST | `/auth/activate` | 🔓 | — | — | Token + new password; single use; rate-limited | spec |
| POST | `/auth/forgot-password` | 🔓 | — | — | Always the same response; work done after the reply; 5 per IP / 15 min (2B ✅) | spec |
| POST | `/auth/reset-password` | 🔓 | — | — | Token + new password; revokes all sessions; 10 per IP / 15 min (2B ✅) | spec |
| GET | `/auth/sessions` | 🔒 | `sessions.view_own` | SELF | Own active sessions | spec |
| DELETE | `/auth/sessions/:id` | 🔒 | `sessions.revoke_own` | SELF | Sign out one device | added |
| POST | `/auth/sessions/revoke-others` | 🔒 | `sessions.revoke_own` | SELF | Sign out all other devices, keep this one | added (2A) |
| POST | `/auth/change-password` | 🔒 | — | SELF | Requires current password; revokes other sessions | added |
| POST | `/auth/mfa/verify` | public | — | — | Second sign-in step: `challenge` from `/auth/login` (when it answered `mfaRequired`) + a 6-digit code or a recovery code → session cookie; wrong codes rate-limited (10 per IP per 15 min) | added (5D-1) |
| GET | `/auth/mfa` | 🔒 | — | SELF | Your two-step sign-in: available, key configured, on, since, recovery codes left | added (5D-1) |
| POST | `/auth/mfa/setup` | 🔒 | Admin role + password confirmation | SELF | New secret: QR code (SVG) and the key as text; not on until confirmed | added (5D-1) |
| POST | `/auth/mfa/confirm` | 🔒 | — | SELF | First code → on; returns the 10 recovery codes once | added (5D-1) |
| POST | `/auth/mfa/disable` | 🔒 | password confirmation + a code | SELF | Turns it off | added (5D-1) |
| POST | `/auth/mfa/recovery-codes` | 🔒 | password confirmation + a code | SELF | New recovery codes (the old ones stop working) | added (5D-1) |
| POST | `/auth/reauth` | 🔒 | — | SELF | Confirm password → 15-minute `X-Reauth-Token` for role and permission changes (D-15); failed attempts rate-limited | added (2C) |

## Profile — Stage 2 (✅ built in 2A)

| Method | Path | Auth | Permission | Scope | Source |
|---|---|---|---|---|---|
| GET | `/me/profile` | 🔒 | — | SELF | added |
| PATCH | `/me/profile` | 🔒 | `profile.update_own` | SELF (safe fields only) | added |

## Employees — Stage 2 (✅ built in 2B, except `/role` and `/audit` → 2C)

| Method | Path | Auth | Permission | Scope | Notes | Source |
|---|---|---|---|---|---|---|
| GET | `/employees` | 🔒 | `employees.view` | ALL / TREE / SELF | Search (`q`), `status` (ACTIVE default / INACTIVE / ALL), `role`, `managerId`, `account`, `noManager`, `sort`, `order`, `page`, `limit` | spec |
| GET | `/employees/summary` | 🔒 | `employees.view` | ALL / TREE | Home-page counts and the caller's direct reports (D-11) | added (2B) |
| GET | `/employees/form-options` | 🔒 | `employees.create` | — | Next employee code, roles the caller may give, company reporting default | added (2B) |
| GET | `/employees/options` | 🔒 | `employees.view` | ALL / TREE | Lightweight list for dropdowns (manager / assignee pickers) — same scope filter | added |
| GET | `/employees/tree` | 🔒 | `employees.view_tree` | ALL / TREE | Nested reporting tree | added |
| GET | `/employees/:id` | 🔒 | `employees.view` | ALL / TREE / SELF | Includes effective reporting requirement | spec |
| GET | `/employees/:id/reports-policy` | 🔒 | `employees.view` | ALL / TREE / SELF | Override + effective value + reason | spec |
| POST | `/employees` | 🔒 | `employees.create` | ALL | Creates employee + user + invitation in one transaction | spec |
| PATCH | `/employees/:id` | 🔒 | `employees.update` | ALL (TREE if granted) | Profile fields; code and email Admin-only, email only before activation | spec |
| PATCH | `/employees/:id/manager` | 🔒 | `employees.change_manager` | ALL (TREE if granted) | Loop check; audited | spec |
| PATCH | `/employees/:id/status` | 🔒 | `employees.change_status` | ALL | Deactivation revokes sessions and open links; direct reports must be moved (`moveReportsToEmployeeId`); not self | spec |
| PATCH | `/employees/:id/reports-policy` | 🔒 | `employees.set_report_policy` | ALL (TREE if granted) | INHERIT / REQUIRED / EXEMPT | added |
| PATCH | `/employees/:id/role` | 🔒 | `users.change_role` + password confirmation | ALL | Not your own role; not the last Admin; only Admins give/remove Admin; no Employee role while managing people (D-17); audited (2C ✅) | added |
| POST | `/employees/:id/resend-invite` | 🔒 | `employees.resend_invite` | ALL | Invalidates older links | added |
| GET | `/employees/:id/mfa` | 🔒 | `users.reset_mfa` | ALL | Whether the person uses two-step sign-in | added (5D-1) |
| DELETE | `/employees/:id/mfa` | 🔒 | `users.reset_mfa` + password confirmation | ALL, never yourself | Removes it after a lost phone (optional `reason`); audited, the person is emailed | added (5D-1) |
| GET | `/employees/:id/audit` | 🔒 | `audit.view` | ALL | History of this employee (employee record + login) (2C ✅) | added |
| POST | `/employees/:id/revoke-sessions` | 🔒 | `sessions.manage` | ALL | Sign a person out of every device (not yourself) (2C ✅) | added |

## Access control and audit — Stage 2 (✅ built in 2C)

| Method | Path | Auth | Permission | Scope | Source |
|---|---|---|---|---|---|
| GET | `/access/roles` | 🔒 | `access.view` | — | spec |
| GET | `/access/resources` | 🔒 | `access.view` | — | spec |
| GET | `/access/permissions` | 🔒 | `access.view` | — | spec |
| PATCH | `/access/roles/:id/permissions` | 🔒 | `access.configure` + password confirmation | — (only cells marked editable; see roles-and-access.md) | spec |
| GET | `/admin/audit` | 🔒 | `audit.view` | ALL (filters: `action`, `resourceType`, `employeeId`, `actorUserId`, `from`, `to`, `page`, `limit`) | spec |
| GET | `/admin/audit/actions` | 🔒 | `audit.view` | — (list for the filter) | added (2C) |
| GET | `/admin/sessions` | 🔒 | `sessions.manage` | ALL | added |
| DELETE | `/admin/sessions/:id` | 🔒 | `sessions.manage` | ALL | added |

## Projects — Stage 3 (✅ 3A built; task views ✅ 3C)

Scope rule (D-27, D-41): Admin all; everyone else sees projects **owned by or including anyone in their employee scope**, or containing a task assigned to anyone in it. Out-of-scope IDs → 404. Changes need the owner or an Admin; archived projects → 409 `PROJECT_ARCHIVED`.

| Method | Path | Auth | Permission | Scope | Source |
|---|---|---|---|---|---|
| GET | `/projects` | 🔒 | `projects.view` | ALL / D-27 (filters `q`, `status`, `archived` = active · archived · all, `ownerId`, `mine`, `sort`, `order`, `page`, `limit`) | spec |
| GET | `/projects/next-code` | 🔒 | `projects.create` | — (suggested `PRJ-####`, D-22) | added (3A) |
| GET | `/projects/:id` | 🔒 | `projects.view` | same; includes members and `can` (what the viewer may do) | spec |
| GET | `/projects/:id/tasks` | 🔒 | `tasks.view` + `projects.view` | project scope ∩ task scope (D-10, D-40); same filters as `/tasks` (no `view`, `projectId`); `meta.summary` = counts | spec |
| GET | `/projects/:id/updates` | 🔒 | `tasks.view` + `projects.view` | latest 10 status changes and comments on visible tasks (PRJ-003) | added (3C) |
| POST | `/projects` | 🔒 | `projects.create` | — | spec |
| PATCH | `/projects/:id` | 🔒 | `projects.update` | ALL / owner; code and owner Admin-only | spec |
| POST | `/projects/:id/archive` | 🔒 | `projects.archive` | ALL / owner | added |
| POST | `/projects/:id/restore` | 🔒 | `projects.archive` | ALL / owner | added (3A) |
| GET | `/projects/:id/member-options` | 🔒 | `projects.manage_members` | who may be added: anyone for Admins and the project's Leads (D-93), the own TREE for others | added (D-93) |
| POST | `/projects/:id/members` | 🔒 | `projects.manage_members` | ALL / owner / Leads (anyone, D-93); `memberRole: LEAD` only by Admins or the parent's Leads (D-94) | spec |
| PATCH | `/projects/:id/members/:employeeId` | 🔒 | `projects.manage_members` | Admins, and the parent's Leads for a sub-project (Lead / Member; owner stays Lead; D-94); becoming Lead sends a notification (D-102) | added (3A) |
| DELETE | `/projects/:id/members/:employeeId` | 🔒 | `projects.manage_members` | ALL / owner (not the owner; a Lead only by Admins, D-94; not while they have open tasks there → 409 `MEMBER_HAS_OPEN_TASKS`, D-42) | added |
| GET | `/projects/:id/sub-project-lead-options` | 🔒 | `projects.view` | every active employee, for those who may create a sub-project (D-99) | added (D-99) |
| POST | `/projects/:id/sub-projects` | 🔒 | `projects.view` | the project's Leads, its owner, Admins; one level only (400 `SUB_PROJECT_DEPTH`); `leadEmployeeIds` (1–20, any active employee) become Leads and are notified; owner = the parent's owner (D-98, D-99, D-102) | added (D-98) |

## Tasks — Stage 3 (✅ 3B and 3C built; attachments ✅ D-103)

Scope rule (D-30): Admin all; everyone else tasks assigned to or created by anyone in their scope, plus all tasks of projects they belong to. Out-of-scope IDs → 404. Every change sends `rowVersion`; a stale one → 409 `TASK_CHANGED`. Closed tasks → 409 `TASK_CLOSED`. A status move not in D-8 → 409 `INVALID_TRANSITION`; not your move → 403.

| Method | Path | Auth | Permission | Scope | Source |
|---|---|---|---|---|---|
| GET | `/tasks` | 🔒 | `tasks.view` | D-30 (`view` = all · mine · team; filters `q`, `status` = open (default) · closed · all · one status, `priority`, `projectId` (or `none`), `assigneeId`, `creatorId`, `due` = overdue · next7 · none, `dueFrom`, `dueTo`, `createdFrom`, `createdTo`, `sort`, `order`, `page`, `limit`) | spec |
| GET | `/tasks/assignee-options` | 🔒 | `tasks.view` | matrix 3.3 ∩ project members (`projectId`) | added (3B) |
| GET | `/tasks/project-options` | 🔒 | `tasks.view` | visible and not archived (D-33) | added (3B) |
| GET | `/tasks/:id` | 🔒 | `tasks.view` | same; includes `can` (update, assign, allowed status moves) | spec |
| POST | `/tasks` | 🔒 | `tasks.create` (+ `tasks.assign` for others) | assignment matrix; `assigneeEmployeeIds` = one task per person, all or nothing (D-115); an Employee's task waits only if they give `approverEmployeeId` (none = Self, D-132) | spec |
| PATCH | `/tasks/:id` | 🔒 | `tasks.update` | scoped; `row_version` required | spec |
| POST | `/tasks/:id/assign` | 🔒 | `tasks.assign` | assignment matrix | added |
| POST | `/tasks/:id/transition` | 🔒 | `tasks.transition` | scoped; transition rules (D-8); a waiting task can only be withdrawn by its creator (D-122) | spec |
| GET | `/tasks/approver-options` | 🔒 | `tasks.create` | `{ available, options }`: managers, the project's Leads, Admins only if nobody else (D-120) | added (D-119) |
| POST | `/tasks/:id/approve` | 🔒 | `tasks.view` | the approver or an Admin; task waiting (D-121, D-123) | added (D-119) |
| POST | `/tasks/:id/reject` | 🔒 | `tasks.view` | the approver or an Admin; reason required (D-124) | added (D-119) |
| POST | `/tasks/:id/resubmit` | 🔒 | `tasks.create` | the creator; rejected or withdrawn before approval (D-124) | added (D-119) |
| GET | `/tasks/:id/activity` | 🔒 | `tasks.view` | scoped (created, edits, assignments, status moves; comments have their own list) | added |
| GET | `/tasks/board` | 🔒 | `tasks.view` | D-30; columns by status (D-39); filters `view`, `q`, `priority`, `projectId`, `assigneeId`, `creatorId`, `due` | added (3C) |
| GET | `/tasks/summary` | 🔒 | `tasks.view` | D-30; my counts, team counts (null for Employees), next 5 due (D-43) | added (3C) |
| GET | `/tasks/:id/comments` | 🔒 | `tasks.view` | scoped; oldest first; deleted ones without text | added (3C) |
| POST | `/tasks/:id/comments` | 🔒 | `tasks.comment` | scoped (D-38) | spec |
| PATCH | `/tasks/:id/comments/:commentId` | 🔒 | `tasks.comment` | author only | added (3C) |
| DELETE | `/tasks/:id/comments/:commentId` | 🔒 | `tasks.view` | author, or any Admin (soft delete) | added (3C) |
| GET | `/tasks/:id/attachments` | 🔒 | `tasks.view` | scoped (D-30); files not removed; `meta.can.attach` | added (D-103) |
| POST | `/tasks/:id/attachments` | 🔒 | `tasks.attach` | whoever may edit the task, the project's Lead included, while it is open (D-109); multipart, one file `file`, 10 MB, allowed types checked by content (D-104), at most 10 per task; 60 uploads per user per 15 min; `?copies=all` also adds it to the task's other copies the caller may add files to (D-118) | added (D-103) |
| GET | `/tasks/:id/attachments/:fileId/download` | 🔒 | `tasks.view` | scoped (D-107); pictures inline in a sandbox, everything else downloaded; `nosniff`, `no-store` (D-108) | added (D-103) |
| DELETE | `/tasks/:id/attachments/:fileId` | 🔒 | `tasks.view` | the uploader while they may edit the task, or an Admin (`reason` required for someone else's file); hidden at once, file deleted from disk after 30 days (D-110) | added (D-103) |

## Daily reports — Stage 4 (✅ 4A: own reports and excused days; team, viewing others and corrections → 4B)

Reports are addressed by **work date** (one report per employee per date, DAY-004), so the spec's `mine`, `expected`, `draft` and `submit` routes became the "days" routes below. Saving sends `updatedAt` (the version you loaded); a stale one → 409 `REPORT_CHANGED`. After the edit window → 409 `REPORT_LOCKED`. Before the calendar is set up → 409 `CALENDAR_NOT_SET_UP`.

| Method | Path | Auth | Permission | Scope | Source |
|---|---|---|---|---|---|
| GET | `/daily-reports/days` | 🔒 | `daily_reports.submit_own` | SELF; `from`, `to` (default last 30 days, max 92); each day's state (D-47) and a summary | spec (mine + expected) |
| GET | `/daily-reports/days/:date` | 🔒 | `daily_reports.submit_own` | SELF; `:date` or `today`; state, report, deadline, edit window, `can` | spec |
| PUT | `/daily-reports/days/:date` | 🔒 | `daily_reports.submit_own` | SELF; save the draft, or a change within the edit window (stores a revision) | spec (draft) |
| POST | `/daily-reports/days/:date/submit` | 🔒 | `daily_reports.submit_own` | SELF; save and submit (DAY-004 checks; lateness stored, D-49) | spec |
| GET | `/daily-reports/task-options` | 🔒 | `daily_reports.submit_own` | my tasks, open or completed in 14 days (D-52) | added (4A) |
| GET | `/daily-reports/:id` | 🔒 | `daily_reports.submit_own` or `daily_reports.view` | own; others' **submitted** reports in scope (D-54); revisions marked as corrections | added |
| GET | `/daily-reports/team/day` | 🔒 | `daily_reports.view_compliance` | ALL / TREE, never yourself (D-53); `date`, `state`, `q` | spec (✅ 4B) |
| GET | `/daily-reports/team/period` | 🔒 | `daily_reports.view_compliance` | same; `from`, `to` (≤ 31 days), `q` | added (4B) |
| GET | `/daily-reports/team/summary` | 🔒 | `daily_reports.view_compliance` | same; today + last 7 days (D-57) | added (4B) |
| GET | `/daily-reports/people/:employeeId/days` | 🔒 | `daily_reports.view_compliance` | same; one person's days, drafts hidden | added (4B) |
| GET | `/daily-reports/:id/task-options` | 🔒 | `daily_reports.correct` | the author's tasks, for the correction form | added (4B) |
| PATCH | `/daily-reports/:id/correct` | 🔒 | `daily_reports.correct` | ALL; submitted reports only; `changeReason` required; stale `updatedAt` → 409 (D-55) | spec (✅ 4B) |
| POST | `/daily-reports/days/:date/attachments` | 🔒 | `daily_reports.submit_own` + `daily_reports.attach` | SELF; the saved report of that date (409 `REPORT_NOT_SAVED` before the first save), while it may be edited (409 `REPORT_LOCKED`); at most 5 files; after submitting it is a revision (D-109, D-110) | added (D-103) |
| GET | `/daily-reports/:id/attachments/:fileId/download` | 🔒 | `daily_reports.submit_own` or `daily_reports.view` | like reading the report (D-54: drafts only by the author; never through project membership, D-107) | added (D-103) |
| DELETE | `/daily-reports/:id/attachments/:fileId` | 🔒 | `daily_reports.attach` or `daily_reports.correct` | the author while it may be edited, or an Admin on a submitted report with a `reason` (a correction, D-55) | added (D-103) |
| GET / POST | `/daily-reports/exceptions` | 🔒 | `daily_reports.manage_exceptions` | ALL; Managers if granted: own team, not themselves (D-51); POST takes a date range, working days only | added |
| DELETE | `/daily-reports/exceptions/:id` | 🔒 | `daily_reports.manage_exceptions` | same | added |

## Notifications — Stage 4 (✅ 4C in-app, ✅ 4D email)

Notifications are created only by the **worker** (`npm run worker`), from outbox events and scheduled reminders; the API never sends them directly. See the [worker guide](../deployment/worker.md).

| Method | Path | Auth | Permission | Scope | Source |
|---|---|---|---|---|---|
| GET | `/notifications/mine` | 🔒 | `notifications.view_own` | SELF; `unread`, `page`, `limit`; each item has a safe relative `link` | spec |
| GET | `/notifications/unread-count` | 🔒 | `notifications.view_own` | SELF | added |
| PATCH | `/notifications/:id/read` | 🔒 | `notifications.view_own` | SELF | spec |
| POST | `/notifications/read-all` | 🔒 | `notifications.view_own` | SELF | added |
| GET | `/notifications/settings/rules` | 🔒 | `notifications.configure_rules` | — | spec |
| PATCH | `/notifications/settings/rules/:eventCode` | 🔒 | `notifications.configure_rules` | — (`enabled`, `leadMinutes`, `escalationMinutes`, `notifyManager`, and 4D `email`, `emailSubject`, `emailBody`, `resetEmail`; safe placeholders only, D-66; audited) | spec |
| GET | `/admin/worker-status` | 🔒 | `system.view_status` | — (last reminder run, waiting events, failures in 24 h) | added (4C) |
| GET | `/notifications/deliveries` | 🔒 | `notifications.view_deliveries` | ALL (`status`, `page`, `limit`) | added (✅ 4D) |
| GET / PUT | `/notifications/preferences` | 🔒 | `notifications.view_own` | SELF (email on/off per notification, D-67) | added (4D) |

## Reports — Stage 5

| Method | Path | Auth | Permission | Scope | Source |
|---|---|---|---|---|---|
| GET | `/reports/dashboard` | 🔒 | `reports.view` | ALL / TREE / SELF — home page blocks from the same report functions: this week, 8 weekly trends (register rate + completed tasks), teams (compliance this month per direct report's tree), work by status + most urgent overdue (not for Employees), active projects; **18E:** `tasks.resolution` = average hours from creation to completion of tasks completed in the last 30 days and the 30 before (`days`, `completed`, `avgHours`, `priorAvgHours`); **21B:** `throughput` = the last 12 weeks `{from, to, created, completed, withDue, onTime}` (tasks created, tasks completed, completed ones with a due date, completed on or before the due time; same visibility as `tasks`; `null` for SELF scope) | added (✅ 5C, D-86; 18E read-only field) |
| GET | `/reports/options` | 🔒 | `reports.view` | ALL / TREE / SELF — the people and managers the filters offer (also inactive people), and the visible projects (5B) | added (5A) |
| GET | `/reports/daily-compliance` | 🔒 | `reports.view` (+ `reports.export` for CSV) | ALL / TREE / SELF; `period` (today, this_week, this_month, last_month, custom + `from`/`to`), `managerId`, `employeeId`, `sort`, `order`, `page`, `limit` (25/50/100), `format=csv` | spec (✅ 5A, D-77) |
| GET | `/reports/daily-compliance/days` | 🔒 | `reports.view` (+ `reports.export` for CSV) | same, plus `group` (all, expected, submitted, on_time, late, missing, due, excused, exempt) — the days behind a number | added (5A, D-80) |
| GET | `/reports/employees` | 🔒 | `reports.view` (+ `reports.export` for CSV) | ALL / TREE / SELF; `period` (today, this_week, this_month, last_month, custom + `from`/`to`), `managerId`, `employeeId`, `sort`, `order`, `page`, `limit` (25/50/100), `format=csv` | spec (✅ 5A, D-78) |
| GET | `/reports/employees/:employeeId/tasks` | 🔒 | `reports.view` (+ export) | the person must be in scope (else 404); `kind` = assigned / completed / overdue; only tasks the viewer may see | added (5A) |
| GET | `/reports/employees/:employeeId/blockers` | 🔒 | `reports.view` (+ export) | the person must be in scope (else 404); the text only with `daily_reports.view` or for yourself | added (5A) |
| GET | `/reports/tasks` | 🔒 | `reports.view` (+ export) | only tasks the viewer may see (D-30); `projectId` (or `none`), people filters = assignee, `status` (open, closed or a status), `priority`, `due` (overdue, next7, none), `estimate=none`, `dueFrom`/`dueTo`, `when` (period = active in the period, any) | spec (✅ 5B, D-81) |
| GET | `/reports/projects` | 🔒 | `reports.view` (+ export) | visible projects (D-27), counting only visible tasks; `projectId`, `ownerId`, `memberId`, `archived` (active, archived, all) | spec (✅ 5B, D-82) |
| GET | `/reports/team-capacity` | 🔒 | `reports.view` (+ export) | ALL / TREE / SELF (people filters); open work now + assigned in the period | added (✅ 5B, D-83) |
| GET | `/reports/activity` | 🔒 | `audit.view` (+ `reports.export` for CSV) | Admin; the audit log by period, `employeeId` (about), `actorEmployeeId` (done by), `taskId` / `projectId`, `action`; paged by the database, newest first | added (✅ 5B, D-84) |
| POST | `/reports/daily-compliance/email`, `/reports/daily-compliance/days/email`, `/reports/employees/email`, `/reports/employees/:employeeId/tasks/email`, `/reports/employees/:employeeId/blockers/email`, `/reports/tasks/email`, `/reports/projects/email`, `/reports/team-capacity/email`, `/reports/activity/email` | 🔒 | the report's own permission + `reports.export` | the same query string as the CSV download, body `{ to }`; the attached CSV is built by the same function, so it equals the download (D-134); `to` = someone on the Admin's list or an address in an allowed domain (D-135); sent at once (D-136); 5 MB at most (D-138); counts against the download limit (D-139); audited as `REPORT_EMAILED` (D-140) | added (D-133) |
| GET | `/reports/email-options` | 🔒 | `reports.view` + `reports.export` | `{ recipients: [{ name, email }], allowedDomains }` for the dialog | added (D-135) |
| GET / PUT | `/admin/settings/reports` | 🔒 | `settings.view` / `settings.configure` | `{ emailRecipients, allowedDomains }` (up to 20 people, 5 domains); audited as `REPORT_SETTINGS_CHANGED`; starts empty / `olivesofts.com` | added (D-135) |

**Exports (D-79):** instead of the spec's `POST /reports/exports`, every report GET accepts `format=csv` and returns **the same rows** (all pages) as a download — one query for screen, totals and file (AC-12). Needs `reports.export`; rate-limited to 30 downloads per user per 15 minutes; each download is audited (`REPORT_EXPORTED`, resource type `report`, with the filters and row count — never the data); at most 100,000 rows (`EXPORT_TOO_LARGE`). A GET needs no CSRF token and changes nothing except the audit row.

## Administration — Stage 4

| Method | Path | Auth | Permission | Scope | Source |
|---|---|---|---|---|---|
| GET / PUT | `/admin/settings/tasks` | 🔒 | `settings.view` / `settings.configure` | `employeeTasksNeedApproval` (D-129); changes audited | added (D-129) |
| GET / PUT | `/admin/settings/branding` | 🔒 | `settings.view` / `settings.configure` | company colour: `{ preset: DEFAULT \| NAVY \| ROYAL \| TEAL \| EMERALD \| INDIGO \| PLUM \| GRAPHITE \| CRIMSON \| CUSTOM, color }`; a custom colour must give white text at least 4.5:1; changes audited (`SETTING_CHANGED`) | added (company colour) |
| GET / PUT | `/admin/settings/reporting-policy` | 🔒 | `settings.view` / `settings.configure` | — (D-46; changes audited as the policy history) | spec (✅ 4A) |
| GET | `/admin/email-settings` | 🔒 | `email_settings.configure` | — (password never returned: only `hasPassword`; also where emails go now) | spec (✅ 4D) |
| PUT | `/admin/email-settings` | 🔒 | `email_settings.configure` + password confirmation (`X-Reauth-Token`) | — (`password` only when changed; empty keeps it; audited without the password) | spec (✅ 4D) |
| POST | `/admin/email-settings/test` | 🔒 | `email_settings.configure` | — (to the Admin's own address only) | added (✅ 4D) |
| GET | `/admin/email-status` | 🔒 | `system.view_status` | — (email health for System status and the Admin home: newest result of notification emails **and** test emails sent through SMTP — up / down / unknown) | added (4D); test emails counted since 2026-10-20 |
| GET / PUT | `/admin/work-calendar` | 🔒 | `settings.view` / `work_calendar.configure` | — (D-44, D-45; the first PUT creates the calendar) | spec (✅ 4A) |
| POST | `/admin/work-calendar/holidays` | 🔒 | `work_calendar.configure` | — | added (4A) |
| DELETE | `/admin/work-calendar/holidays/:id` | 🔒 | `work_calendar.configure` | — | added (4A) |
| GET | `/admin/compliance-days` | 🔒 | `daily_reports.recalculate` | — (which finished days are saved, by source, last worker round) | added (4E) |
| GET | `/admin/compliance-days/recalculate/preview` | 🔒 | `daily_reports.recalculate` | — (`from`, `to`: finished days, at most 366; nothing is saved) | added (4E, D-73) |
| POST | `/admin/compliance-days/recalculate` | 🔒 | `daily_reports.recalculate` + password confirmation (`X-Reauth-Token`, 15 minutes) | — (`from`, `to`, `reason` required; audited) | added (4E, D-73) |

## HRMS foundation — Stage 7A

All HRMS permissions disappear for a person whose HRMS access is off (`employee_module_access`, Admins always on); the same happens to `projects.*`, `tasks.*` and `daily_reports.*` when Tasks access is off. `GET /auth/me` returns `modules: { tasks, hrms }`.

| Method | Path | Auth | Permission | Notes | Source |
|---|---|---|---|---|---|
| GET | `/hrms/context` | 🔒 | `hrms.view` | `{ entities: [{ id, code, name, timezone }], defaultEntityId, groupView }` — the entity selector; all active entities for `entities.view`, otherwise the person's own current assignments | added (7A, rows 1–4) |
| GET | `/hrms/home` | 🔒 | `hrms.view` | `entityId` required and must be one the person may use (else 404); `summary` (assigned, with HRMS access, unassigned employees) only for `entities.view` | added (7A, row 5) |
| GET | `/entities` | 🔒 | `entities.view` | optional `status`; each with `assignedCount` | added (7A, row 8) |
| GET | `/entities/:id` | 🔒 | `entities.view` | — | added (7A) |
| POST | `/entities` | 🔒 | `entities.view` + `entities.manage` | code unique (stored upper-case); audited `ENTITY_CREATED` | added (7A) |
| PATCH | `/entities/:id` | 🔒 | `entities.view` + `entities.manage` | deactivation refused (409 `ENTITY_IN_USE`) while employee assignments are active; audited `ENTITY_UPDATED` | added (7A) |
| GET | `/employees/:id/hrms` | 🔒 | `module_access.manage` or `entities.manage` | module access and entity assignment history; employee scope applies (out of scope = 404) | added (7A, rows 3, 29) |
| PUT | `/employees/:id/module-access` | 🔒 | `module_access.manage` | `{ tasksEnabled, hrmsEnabled }`, at least one on; Admins fixed (409); audited `MODULE_ACCESS_CHANGED` | added (7A, row 3) |
| POST | `/employees/:id/entity-assignments` | 🔒 | `entities.view` + `entities.manage` | `{ entityId, isPrimary, effectiveFrom, effectiveTo? }`; no overlap in one entity, one primary at a time (409); audited `ENTITY_ASSIGNMENT_ADDED` | added (7A, row 29) |
| POST | `/entity-assignments/:id/end` | 🔒 | `entities.view` + `entities.manage` | `{ effectiveTo }`; history kept; audited `ENTITY_ASSIGNMENT_ENDED` | added (7A) |

## Shifts, weekly offs and holidays — Stage 7B

Every request names an `entityId` the person may use (else 404). Times are `HH:MM` in the entity's time zone; an overnight shift ends on the next day.

| Method | Path | Auth | Permission | Notes | Source |
|---|---|---|---|---|---|
| GET | `/shifts` | 🔒 | `shifts.view` | `entityId`, optional `status`; each with `weekdays` and `isDefault` | added (7B, rows 39–40) |
| GET | `/shifts/:id` | 🔒 | `shifts.view` | — | added (7B) |
| POST | `/shifts` | 🔒 | `shifts.view` + `shifts.manage` | code unique per entity; timing checked (overnight, break); `expectedMinutes` defaults to span − break; `weekdays` = per-day timing and weekly off; the first shift becomes the entity default; audited `SHIFT_CREATED` | added (7B, rows 39, 40, 45) |
| PATCH | `/shifts/:id` | 🔒 | `shifts.view` + `shifts.manage` | deactivation refused while it is the default or has current/future assignments; audited `SHIFT_UPDATED` | added (7B) |
| POST | `/shifts/:id/make-default` | 🔒 | `shifts.view` + `shifts.manage` | the entity's default shift (used without an assignment); audited `DEFAULT_SHIFT_CHANGED` | added (7B, row 11) |
| GET | `/shift-assignments` | 🔒 | `shift_assignments.view` | `entityId`, optional `employeeId`, `current`; people in scope only | added (7B, row 41) |
| POST | `/shift-assignments` | 🔒 | `shift_assignments.view` + `shift_assignments.manage` | `{ entityId, employeeId, shiftId, assignmentType, effectiveFrom, effectiveTo?, reason? }`; period must lie in an entity assignment; no overlap per type (409 `ASSIGNMENT_CONFLICT`), except that a new REGULAR ends the open-ended earlier one; TEMPORARY needs an end date and a reason; audited `SHIFT_ASSIGNED` | added (7B, rows 41, 43) |
| POST | `/shift-assignments/bulk` | 🔒 | `shift_assignments.view` + `shift_assignments.manage` | same fields with `employeeIds` (≤ 200) and `preview` (default true: nothing saved); per-person result `OK` / `SAVED` / `CONFLICT` / `FAILED`; each person saved on its own | added (7B, row 42) |
| POST | `/shift-assignments/:id/end` | 🔒 | `shift_assignments.view` + `shift_assignments.manage` | `{ effectiveTo }`, only earlier; audited `SHIFT_ASSIGNMENT_ENDED` | added (7B) |
| POST | `/shift-assignments/:id/cancel` | 🔒 | `shift_assignments.view` + `shift_assignments.manage` | only before it starts; kept as cancelled; audited `SHIFT_ASSIGNMENT_CANCELLED` | added (7B) |
| GET | `/holidays` | 🔒 | `holidays.manage` | `entityId`, `year` | added (7B, row 46) |
| POST | `/holidays` | 🔒 | `holidays.manage` | one per entity and date (409); audited `HOLIDAY_ADDED` | added (7B) |
| PATCH | `/holidays/:id` | 🔒 | `holidays.manage` | audited `HOLIDAY_UPDATED` | added (7B) |
| DELETE | `/holidays/:id` | 🔒 | `holidays.manage` | audited `HOLIDAY_REMOVED` | added (7B) |
| GET | `/hrms/schedule` | 🔒 | `work_schedule.view_own` or `work_schedule.view_team` | `entityId`, `month` (YYYY-MM), optional `employeeId` (others need `view_team` + scope); each day: `dayType` WORKDAY / WEEK_OFF / HOLIDAY / NO_SHIFT / NOT_ASSIGNED, `source` TEMPORARY / REGULAR / DEFAULT, shift, timing with UTC `startAt` / `endAt` | added (7B, rows 48, 91, 133) |
| GET | `/hrms/schedule/team` | 🔒 | `work_schedule.view_team` | the month grid of people in scope | added (7B, row 48) |
| GET | `/hrms/entity-employees` | 🔒 | `shift_assignments.manage` or `work_schedule.view_team` | active people in scope assigned to the entity today or later (pickers) | added (7B) |

## Attendance policies — Stage 7C

| Method | Path | Auth | Permission | Notes | Source |
|---|---|---|---|---|---|
| GET | `/attendance-statuses` | 🔒 | `attendance_policies.view` | the seeded statuses with their pay category | added (7C, row 49) |
| GET | `/attendance-policies` | 🔒 | `attendance_policies.view` | `entityId`; entity policies and employee overrides | added (7C, row 50) |
| GET | `/attendance-policies/:id` | 🔒 | `attendance_policies.view` | — | added (7C) |
| POST | `/attendance-policies` | 🔒 | `attendance_policies.view` + `attendance_policies.manage` | method FIRST_LAST / PAIRS, break FIXED / ACTUAL (FIRST_LAST needs FIXED), full/half-day minutes (empty = from the shift), grace in/out, punch window, dates; optional `employeeId` = override; one active policy per scope and date (409 `POLICY_OVERLAP`); audited `ATTENDANCE_POLICY_CREATED` | added (7C, rows 50–54, 57) |
| PATCH | `/attendance-policies/:id` | 🔒 | `attendance_policies.view` + `attendance_policies.manage` | calculated days keep their rule snapshot; audited `ATTENDANCE_POLICY_UPDATED` | added (7C) |
| POST | `/attendance-policies/simulate` | 🔒 | `attendance_policies.view` | `{ entityId, shiftId, date, policy, punches: [{ time, nextDay, type }] }`; the real calculation, nothing saved | added (7C, row 58) |

## Attendance days — Stage 7D

Punches are never edited: a correction voids the active punches (kept, with the reason) and adds new MANUAL ones. Every change of a day is written to `attendance_day_revisions` (before / after / reason / who).

| Method | Path | Auth | Permission | Notes | Source |
|---|---|---|---|---|---|
| GET | `/attendance/register` | 🔒 | `attendance.view_team` | `entityId`, `date`; everyone in scope in the entity that day, with the plan (shift / week-off / holiday) and the calculated day or `null` | added (7D, row 86) |
| GET | `/attendance/day` | 🔒 | `attendance.view_own` or `attendance.view_team` | `entityId`, `employeeId`, `date`; day, punches (voided too), revisions; own day or in scope | added (7D, rows 97, 102) |
| GET | `/attendance/month` | 🔒 | `attendance.view_own` or `attendance.view_team` | `entityId`, `month`, optional `employeeId`; one person's month with totals (My Attendance) | added (7D, row 132) |
| GET | `/attendance/team-month` | 🔒 | `attendance.view_team` | `entityId`, `month`; people × days; **21D:** each day also has `inTime` ('HH:MM' local first check-in, or null) and `late` (past the grace period) | added (7D, row 87) |
| PUT | `/attendance/day/punches` | 🔒 | `attendance.view_team` + `attendance.manage` | `{ entityId, employeeId, date, punches: [{ time, nextDay, type }], reason }` (reason required; no future dates; the person must be in the entity that day); recalculates, marks the day manually corrected, revision + audit `ATTENDANCE_ENTERED` / `ATTENDANCE_CORRECTED`; 409 `NO_CHANGE` | added (7D, rows 100, 101) |
| POST | `/attendance/recalculate` | 🔒 | `attendance.view_team` + `attendance.recalculate` | `{ entityId, from, to, employeeId? }`, at most 31 days, not past today; a revision only where the result changed; audited `ATTENDANCE_RECALCULATED` | added (7D, row 96) |

## Excel attendance import — Stage 7E

Flow: template → upload (every row checked, nothing applied: VALIDATED) → submit (SUBMITTED) → approve (valid rows applied one by one: APPLIED) or reject (REJECTED). Rows are kept with their result.

| Method | Path | Auth | Permission | Notes | Source |
|---|---|---|---|---|---|
| GET | `/attendance-imports/template` | 🔒 | `attendance_imports.manage` | `entityId`; .xlsx with the Attendance sheet (code, date, in, out, out next day, reason), "How to fill" and the People of the entity in scope | added (7E, row 103) |
| GET | `/attendance-imports` | 🔒 | `attendance_imports.manage` | `entityId`; import history (newest 200) | added (7E, row 106) |
| POST | `/attendance-imports` | 🔒 | `attendance_imports.manage` | query `entityId`, `reason` (required); multipart `file` (.xlsx, ≤ 2 MB, ≤ 2000 rows); each row VALID / INVALID / DUPLICATE / CONFLICT (day already has attendance); audited `ATTENDANCE_IMPORT_UPLOADED` | added (7E, row 104) |
| GET | `/attendance-imports/:id` | 🔒 | `attendance_imports.manage` | the batch with every row | added (7E) |
| GET | `/attendance-imports/:id/problems` | 🔒 | `attendance_imports.manage` | .xlsx of the rows not applied, in the template layout plus the problem | added (7E, row 106) |
| POST | `/attendance-imports/:id/submit` | 🔒 | `attendance_imports.manage` | VALIDATED → SUBMITTED; needs at least one valid row; audited | added (7E, row 105) |
| POST | `/attendance-imports/:id/decide` | 🔒 | `attendance_imports.manage` + `attendance_imports.approve` | `{ decision: APPROVE / REJECT, remark }` (remark required to reject); approving applies valid rows as IMPORT punches through the same calculation as manual entry (history entry, marked corrected); a day that got attendance meanwhile becomes CONFLICT; audited | added (7E, row 105) |

## Month approval, processing and attendance reports — Stage 7F

| Method | Path | Auth | Permission | Notes | Source |
|---|---|---|---|---|---|
| GET | `/attendance/months` | 🔒 | `attendance_months.approve` | `entityId`, `year`; the 12 months with their status | added (7F, row 98) |
| GET | `/attendance/months/status` | 🔒 | `attendance_months.approve` | `entityId`, `month`; status, who/when, and what is unresolved (days to check, workdays not calculated) | added (7F) |
| POST | `/attendance/months/approve` | 🔒 | `attendance_months.approve` | `{ entityId, month }`; only after the month's last day and with nothing unresolved (409 `UNRESOLVED_DAYS`); audited | added (7F) |
| POST | `/attendance/months/lock` | 🔒 | `attendance_months.approve` | APPROVED → LOCKED; audited | added (7F) |
| POST | `/attendance/months/reopen` | 🔒 | `attendance_months.approve` | `{ entityId, month, reason }` → OPEN; audited with the reason | added (7F, row 108) |
| GET | `/attendance/processing` | 🔒 | `attendance.recalculate` | nightly switch and the last 30 runs (`job_executions`, `ATTENDANCE_DAILY`) | added (7F, row 99) |
| PUT | `/attendance/processing/settings` | 🔒 | `attendance.recalculate` | `{ nightlyEnabled }` (setting `attendance.nightly_calculation`, off by default); audited `SETTING_CHANGED` | added (7F) |
| GET | `/attendance/reports/days` | 🔒 | `attendance_reports.view` | `entityId`, `from`, `to` (≤ 62 days), optional `type` late / early / short / missing / review, `format` json / xlsx; people in scope; stored results only | added (7F, rows 173, 174, 182) |
| GET | `/attendance/reports/corrections` | 🔒 | `attendance_reports.view` | same period and format; manual entries, corrections and imports with who, when, why, before → after | added (7F, row 181) |

Approved and locked months refuse every change to their days (409 `MONTH_LOCKED`): corrections, imports (row → FAILED) and recalculation (counted as skipped).

## Leave setup and balances — Stage 8A

Balances are sums of `leave_ledger_entries` per person, leave type and calendar year; nothing is overwritten.

| Method | Path | Auth | Permission | Notes | Source |
|---|---|---|---|---|---|
| GET | `/leave/types` | 🔒 | `leave_setup.view` or `leave_requests.apply` | `entityId`, optional `status` (applicants need the list to choose a type) | added (8A, row 109) |
| POST | `/leave/types` | 🔒 | `leave_setup.view` + `leave_setup.manage` | code unique per entity; paid, half day allowed, counts weekly offs / holidays, negative allowed; audited `LEAVE_TYPE_CREATED` | added (8A) |
| PATCH | `/leave/types/:id` | 🔒 | `leave_setup.view` + `leave_setup.manage` | incl. status; audited `LEAVE_TYPE_UPDATED` | added (8A) |
| GET | `/leave/policies` | 🔒 | `leave_setup.view` | `entityId`; entity policies and employee overrides | added (8A, rows 110–112) |
| POST | `/leave/policies` | 🔒 | `leave_setup.view` + `leave_setup.manage` | `leaveTypeId`, optional `employeeId` (override), entitlement (half days), cycle YEARLY / MONTHLY / NONE, max balance, carry-forward max, paid override (person only), min service days, dates; one active per type and scope (409 `POLICY_OVERLAP`); audited | added (8A) |
| PATCH | `/leave/policies/:id` | 🔒 | `leave_setup.view` + `leave_setup.manage` | audited `LEAVE_POLICY_UPDATED` | added (8A) |
| GET | `/leave/balances` | 🔒 | `leave_balances.view_own` or `leave_balances.view_team` | `entityId`, `year`, optional `employeeId` (others: `view_team` + scope); per type entitlement, used, pending, remaining (enhancement 3), opening, carried, accrued, adjusted, used, expired, balance | added (8A, row 134) |
| GET | `/leave/balances/team` | 🔒 | `leave_balances.view_team` | people in scope × active types | added (8A, row 121) |
| GET | `/leave/ledger` | 🔒 | `leave_balances.view_own` or `leave_balances.view_team` | the entries behind one balance | added (8A, row 116) |
| POST | `/leave/balances/opening` | 🔒 | `leave_balances.view_team` + `leave_balances.adjust` | once per person, type and year (409 `OPENING_EXISTS`); reason required; audited `LEAVE_OPENING_SET` | added (8A, row 114) |
| POST | `/leave/balances/adjust` | 🔒 | `leave_balances.view_team` + `leave_balances.adjust` | ± half days with a reason; no negative balance unless the type allows it (409 `NEGATIVE_BALANCE`); audited `LEAVE_BALANCE_ADJUSTED` | added (8A, row 120) |

## Leave credits and year end — Stage 8B

Every posting has a period key and a unique index: running a period twice never credits twice.

| Method | Path | Auth | Permission | Notes | Source |
|---|---|---|---|---|---|
| POST | `/leave/credits/run` | 🔒 | `leave_balances.view_team` + `leave_balances.adjust` | `{ entityId, period }`: `YYYY` = yearly policies (pro-rata for joiners by months left, half days down), `YYYY-MM` = monthly (a twelfth; any day in the month counts); capped by the maximum balance; not for a future period; audited `LEAVE_CREDITS_POSTED` | added (8B, rows 114, 115) |
| POST | `/leave/credits/year-end` | 🔒 | `leave_balances.view_team` + `leave_balances.adjust` | `{ entityId, year }` after the year ended: carry up to the policy maximum (empty = all), the rest expires; audited `LEAVE_YEAR_END_POSTED` | added (8B, row 115) |
| GET | `/leave/annual` | 🔒 | `leave_balances.view_team` + `leave_balances.adjust` + `leave_setup.manage` | `?entityId&year`; Annual Paid Leave preview: type and entity policy (existing or to be created), per person entitlement, source (entity / override / new), already allocated, would add (pro-rata), entitlement / used / pending / remaining; auto-credit switch state | added (enhancement 3) |
| POST | `/leave/annual/allocate` | 🔒 | same | `{ entityId, year, confirm }`; without `confirm: true` only previews. Creates the ANNUAL type (paid, no negative balance) and the entity policy (5 days, yearly, carry-forward 0) only when missing, then posts the year's credits once (unique period key: never duplicated); audit `ANNUAL_LEAVE_ALLOCATED` | added (enhancement 3) |
| POST | `/leave/annual/entitlement` | 🔒 | same | `{ entityId, year, employeeId, entitlementDays, reason, confirm }`; preview without `confirm`. Override policy (new, updated, or an earlier one ended) and, if the year's credit is posted, an adjustment for the difference (negative balance refused); audit `ANNUAL_LEAVE_ENTITLEMENT_SET` | added (enhancement 3) |
| GET | `/leave/credits/settings` | 🔒 | `leave_balances.view_team` + `leave_balances.adjust` | automatic switch and the last 30 runs (`LEAVE_CREDITS`) | added (8B) |
| PUT | `/leave/credits/settings` | 🔒 | `leave_balances.view_team` + `leave_balances.adjust` | `{ autoEnabled }` (setting `leave.auto_credit`, off by default); audited | added (8B) |

## Leave requests — Stage 8C

| Method | Path | Auth | Permission | Notes | Source |
|---|---|---|---|---|---|
| POST | `/leave/requests/preview` | 🔒 | `leave_requests.apply` | the days, units, paid / unpaid and balance an application would give; nothing saved | added (8C, row 117) |
| POST | `/leave/requests` | 🔒 | `leave_requests.apply` | own leave: `{ entityId, leaveTypeId, fromDate, toDate, fromPart FULL / SECOND_HALF, toPart FULL / FIRST_HALF, reason }`; one calendar year, ≤ 62 days; units from the schedule (weekly offs / holidays only if the type counts them); minimum service; no overlap with own pending / approved leave (409 `LEAVE_OVERLAP`); enough available balance (balance − pending) unless the type allows negative (409 `INSUFFICIENT_BALANCE`); request no. `LV-000001`; audited `LEAVE_APPLIED` | added (8C, rows 117, 134) |
| GET | `/leave/requests/mine` | 🔒 | `leave_requests.apply` | `entityId`, `year` | added (8C, row 134) |
| GET | `/leave/requests/approvals` | 🔒 | `leave_requests.approve` or `leave_requests.approve_all` | pending requests this person may decide: direct reports, or anyone in scope with `approve_all`; never own | added (8C, row 118) |
| GET | `/leave/requests` | 🔒 | `leave_requests.view_team` or `leave_requests.approve_all` | `entityId`, `from`, `to`, optional `status`; people in scope | added (8C, row 121) |
| GET | `/leave/requests/:id` | 🔒 | any leave request permission | own, decidable or in scope (else 404); days, history, files, `can` | added (8C) |
| POST | `/leave/requests/:id/decide` | 🔒 | `leave_requests.approve` or `leave_requests.approve_all` | `{ decision, remark }` (remark required to reject); approve re-checks the balance and writes a USE entry; audited `LEAVE_APPROVED` / `LEAVE_REJECTED` | added (8C, row 118) |
| POST | `/leave/requests/:id/cancel` | 🔒 | any leave request permission | `{ reason }`; applicant: pending, or approved and not started; approver / HR: any pending or approved; approved leave gets a REVERSAL entry; audited `LEAVE_CANCELLED` | added (8C, row 119) |
| POST | `/leave/requests/:id/attachments` | 🔒 | `leave_requests.apply` | applicant, while pending; multipart `file` (10 MB, same types as task files, content checked); audited | added (8C, decision 3) |
| GET | `/leave/requests/:id/attachments/:fileId` | 🔒 | any leave request permission | download (always as a file) | added (8C) |
| DELETE | `/leave/requests/:id/attachments/:fileId` | 🔒 | `leave_requests.apply` | own file while pending (hidden, kept); audited | added (8C) |

## Leave calendar and reports — Stage 8E

| Method | Path | Auth | Permission | Notes | Source |
|---|---|---|---|---|---|
| GET | `/leave/calendar` | 🔒 | `leave_requests.view_team` or `leave_requests.approve_all` | `entityId`, `month`; people in scope × days with approved and pending leave (code, part, request) | added (8E, row 121) |
| GET | `/leave/reports/balances` | 🔒 | `leave_balances.view_team` | `entityId`, `year`, `format` json / xlsx; per person and type: opening, carried, credited, adjusted, taken, expired, balance, waiting, available | added (8E, row 176) |
| GET | `/leave/reports/register` | 🔒 | `leave_requests.view_team` or `leave_requests.approve_all` | `entityId`, `from`, `to` (≤ a year), optional `status`; Excel of the requests | added (8E, row 121) |

## Biometric setup — Stage 9A

Collector keys: `opc_…`, shown once on create / rotate; only the SHA-256 hash is stored; never in logs or the audit trail.

| Method | Path | Auth | Permission | Notes | Source |
|---|---|---|---|---|---|
| GET | `/biometric/collectors` | 🔒 | `biometric.view` | key hint (last 4), status, last heartbeat, device count | added (9A, row 60) |
| POST | `/biometric/collectors` | 🔒 | `biometric.view` + `biometric.manage` | `{ code, machineLabel }`; returns `{ collector, key }` once; audited `COLLECTOR_CREATED` | added (9A, rows 60, 187) |
| PATCH | `/biometric/collectors/:id` | 🔒 | `biometric.view` + `biometric.manage` | `{ machineLabel }`; audited | added (9A) |
| POST | `/biometric/collectors/:id/rotate-key` | 🔒 | `biometric.view` + `biometric.manage` | new key (old one stops working), re-activates a revoked collector; audited `COLLECTOR_KEY_ROTATED` | added (9A, rows 70, 187) |
| POST | `/biometric/collectors/:id/revoke` | 🔒 | `biometric.view` + `biometric.manage` | audited `COLLECTOR_REVOKED` | added (9A) |
| GET | `/biometric/devices` | 🔒 | `biometric.view` | `entityId` | added (9A, row 59) |
| POST | `/biometric/devices` | 🔒 | `biometric.view` + `biometric.manage` | code unique; IP + port unique; collector; optional go-live instant (ISO with offset); audited `DEVICE_CREATED` | added (9A, rows 59, 85) |
| PATCH | `/biometric/devices/:id` | 🔒 | `biometric.view` + `biometric.manage` | incl. status and go-live; audited `DEVICE_UPDATED` / `DEVICE_GO_LIVE_CHANGED` | added (9A) |
| PUT | `/biometric/devices/:id/entities` | 🔒 | `biometric.view` + `biometric.manage` | shared device: the entities it serves (owner always kept, same timezone); owner-entity access; audited `DEVICE_ENTITIES_CHANGED` | added (shared devices) |
| GET | `/biometric/mappings` | 🔒 | `biometric.view` | `entityId`, optional `deviceId`, `employeeId`; people in scope | added (9A, row 32) |
| POST | `/biometric/mappings` | 🔒 | `biometric.view` + `biometric.manage` | `{ deviceId, employeeId, deviceUserId, effectiveFrom, effectiveTo? }`; the person must be in the device's entity; one person per ID and one ID per person on a device at a time (409 `MAPPING_OVERLAP`); audited `BIOMETRIC_ID_MAPPED` | added (9A, row 32) |
| POST | `/biometric/mappings/:id/end` | 🔒 | `biometric.view` + `biometric.manage` | `{ effectiveTo }`; audited `BIOMETRIC_ID_ENDED` | added (9A) |

## Biometric intake — Stage 9B

Collector routes are authenticated with the collector key (`Authorization: Bearer opc_…`, compared by hash), use no cookies and therefore no CSRF token, and are limited to 120 uploads per collector per minute.

| Method | Path | Auth | Permission | Notes | Source |
|---|---|---|---|---|---|
| POST | `/collector/v1/punches` | 🔑 collector key | — | `{ batchKey, records: [{ observationKey, deviceCode, deviceEventKey?, deviceUserId, deviceTime 'YYYY-MM-DD HH:MM:SS' (device clock), punchCode?, verifyMode? }] }` (1–500); per record `ACCEPTED` (with result MAPPED / UNMAPPED / BEFORE_GO_LIVE / REPEAT / CONFLICT), `ALREADY_STORED`, `INVALID` (permanent) or `RETRY`; acknowledged only after commit; matched punches become BIOMETRIC attendance punches and their days are recalculated | added (9B, rows 71–77) |
| GET | `/biometric/raw-punches` | 🔒 | `biometric.view` | `entityId`, `from`, `to`, optional `deviceId`, `deviceUserId`, `result`, paged; the raw punch register | added (9B, rows 73, 76, 84) |
| POST | `/biometric/raw-punches/reprocess` | 🔒 | `biometric.view` + `biometric.manage` | `{ entityId, deviceId? }`; matches UNMAPPED and BEFORE_GO_LIVE observations again (also done automatically after a mapping is added or a go-live changes) | added (9B, rows 76, 79) |

## Biometric monitoring — Stage 9C

| Method | Path | Auth | Permission | Notes | Source |
|---|---|---|---|---|---|
| POST | `/collector/v1/heartbeat` | 🔑 collector key | — | `{ version, uptimeSeconds, queue: { pending, failed }, lastUploadAt?, recovering?, errorCount?, devices: [{ deviceCode, connected, error?, retainedCount?, clockOffsetSeconds? }] }`; answers `{ serverTime, settings, devices, recoveryRequests }`; no attendance records | added (9C, rows 65, 67–69) |
| POST | `/collector/v1/recovery/:id/start` | 🔑 collector key | — | QUEUED → IN_PROGRESS; only for the collector's own devices | added (9C, row 83) |
| POST | `/collector/v1/recovery/:id/finish` | 🔑 collector key | — | `{ status DONE / FAILED, result? }` | added (9C, rows 81, 83) |
| GET | `/collector/v1/employees` | 🔑 collector key | — | `?cursor&limit` (1–500, default 200); employees mapped to this collector's devices, minimal fields, `action` UPSERT / REMOVE; full sync without cursor, incremental after it; keyset paging, `meta { fullSync, count, hasMore, nextCursor, serverTime }`; heartbeat now also returns `employeeSync { latestChangeAt, scopeCount }`. See `collector-employee-sync.md` | added (employee sync) |
| GET | `/biometric/health` | 🔒 | `biometric.view` | `entityId`; collectors (ONLINE within 3 min of a heartbeat / OFFLINE / NEVER / REVOKED) and devices (CONNECTED within 15 min / DISCONNECTED / UNKNOWN when the collector is offline) with warnings: clock off by > 2 min, no go-live, unmapped scans, unsent scans | added (9C, rows 65–68) |
| GET | `/biometric/recovery` | 🔒 | `biometric.view` | `entityId`; the last 50 re-read requests | added (9C) |
| POST | `/biometric/recovery` | 🔒 | `biometric.view` + `biometric.manage` | `{ deviceId, fromAt, toAt }` (≤ 31 days; starts at go-live at the earliest); queued for the collector; audited `RECOVERY_REQUESTED` | added (9C, row 83) |
| GET | `/biometric/batches` | 🔒 | `biometric.view` | `entityId`, `from`, `to`, paged; the sync history | added (9C, row 78) |
| GET / PUT | `/biometric/settings` | 🔒 | `biometric.view` / + `biometric.manage` | `{ repeatMinutes }` (0–30) plus the fixed upload settings; audited `SETTING_CHANGED` | added (9C, row 189) |
| GET | `/biometric/reports/sync` | 🔒 | `biometric.view` | `entityId`, `from`, `to` (≤ 93 days), `format` json / xlsx; per device and day: received, used, not mapped, repeats, kept only, before go-live | added (9C, row 180) |

## Salary setup — Stage 10A

Salaries are confidential: `salaries.*` routes answer 404 for employees outside the user's data scope, amounts never reach the audit log, and the bank account number is write-only (stored encrypted with `PAYROLL_SECRET_KEY`; only the last 4 digits are returned).

| Method | Path | Auth | Permission | Notes | Source |
|---|---|---|---|---|---|
| GET | `/payroll/components` | 🔒 | `payroll_setup.view` | `entityId`, `status?` | added (10A, row 140) |
| POST | `/payroll/components` | 🔒 | `payroll_setup.view` + `payroll_setup.manage` | `{ entityId, code, name, kind EARNING / DEDUCTION / EMPLOYER_CONTRIBUTION, nature?, isTaxable?, affectedByLop?, displayOrder? }`; code starts with a letter (letters, digits, underscore) so it can be used in formulas; unique per entity; audited | added (10A, row 140) |
| PATCH | `/payroll/components/:id` | 🔒 | `payroll_setup.view` + `payroll_setup.manage` | code and type are fixed once the component is used in a structure; audited | added (10A) |
| GET | `/payroll/structures` | 🔒 | `payroll_setup.view` | `entityId`, `status?`; with their lines | added (10A, row 141) |
| GET | `/payroll/structures/:id` | 🔒 | `payroll_setup.view` | one structure with its lines | added (10A) |
| POST | `/payroll/structures` | 🔒 | `payroll_setup.view` + `payroll_setup.manage` | `{ entityId, code, name, applicableCategory?, effectiveFrom, effectiveTo?, lines: [{ componentId, calcMethod FIXED / PERCENT / FORMULA / BALANCE, amount?, percent?, percentOfComponentId?, formula? }] }`; refuses unknown codes, loops and a second balance; audited | added (10A, row 141) |
| PATCH | `/payroll/structures/:id` | 🔒 | `payroll_setup.view` + `payroll_setup.manage` | same fields, partial; `lines` replaces all lines; audited | added (10A) |
| GET | `/payroll/structures/:id/preview` | 🔒 | `payroll_setup.view` | `gross`; monthly amount of each component, totals and warnings | added (10A, row 141) |
| GET | `/payroll/salaries` | 🔒 | `salaries.view` | `entityId`, `date?`; everyone in the entity (in scope) with current salary, upcoming revision, pending count, hold and profile completeness | added (10A, row 142) |
| GET | `/payroll/salaries/pending` | 🔒 | `salaries.view` | `entityId`; salary changes waiting for approval with the old amount and the change in % | added (10A, row 143) |
| GET | `/payroll/salaries/:employeeId` | 🔒 | `salaries.view` | `entityId`, `date?`; history (old / new / %), current breakdown, holds, payroll profile (masked) | added (10A, rows 142, 143) |
| POST | `/payroll/salaries` | 🔒 | `salaries.view` + `salaries.manage` | `{ entityId, employeeId, structureId, baseAmount, effectiveFrom, changeType INITIAL / INCREASE / DECREASE / PROMOTION / CORRECTION, reason }` → PENDING; one pending change per person; a revision starts after the current salary; audited `SALARY_PROPOSED` (without amounts) | added (10A, rows 142, 143) |
| POST | `/payroll/salaries/:id/decision` | 🔒 | `salaries.view` + `salaries.approve` | `{ decision APPROVE / REJECT, remark? }` (remark required to reject); never for your own salary (403 `SELF_APPROVAL`); approving ends the previous salary the day before; audited | added (10A, rows 142, 143) |
| POST | `/payroll/holds` | 🔒 | `salaries.view` + `salaries.manage` | `{ entityId, employeeId, fromMonth YYYY-MM, reason }`; one active hold per person; audited `SALARY_HELD` | added (10A, row 143) |
| POST | `/payroll/holds/:id/release` | 🔒 | `salaries.view` + `salaries.manage` | `{ reason }`; audited `SALARY_RELEASED` | added (10A, row 143) |
| PUT | `/payroll/profiles/:employeeId` | 🔒 | `salaries.view` + `salaries.manage` | `{ entityId, pan?, uan?, esicNo?, pfApplicable, esicApplicable, ptApplicable, bankName?, bankAccount? (write-only; null removes), ifsc?, accountHolder? }`; audited `PAYROLL_PROFILE_UPDATED` (last 4 digits only) | added (10A) |

## Payroll rules — Stage 10B

All four lists take `entityId` (and `status?`); create needs `payroll_setup.view` + `payroll_setup.manage`, reading `payroll_setup.view`. Every change is audited. Nothing is pre-filled: rates are entered by the user (row 146).

| Method | Path | Auth | Permission | Notes | Source |
|---|---|---|---|---|---|
| GET / POST | `/payroll/settings` | 🔒 | `payroll_setup.view` / + `payroll_setup.manage` | `{ entityId, periodStartDay 1–28, attendanceCutoffDay?, paymentDay?, divisorMethod CALENDAR_DAYS / FIXED_DAYS / WORKING_DAYS, fixedDivisor? (required for FIXED_DAYS), rounding NONE / NEAREST_RUPEE, effectiveFrom, effectiveTo? }`; one setting per entity and date; audited `PAYROLL_SETTING_CREATED` | added (10B, rows 144, 145) |
| PATCH | `/payroll/settings/:id` | 🔒 | `payroll_setup.view` + `payroll_setup.manage` | same fields, partial; audited `PAYROLL_SETTING_UPDATED` | added (10B) |
| GET / POST | `/payroll/statutory-rules` | 🔒 | `payroll_setup.view` / + `payroll_setup.manage` | `{ entityId, ruleType PF / ESIC / PT / LWF / OTHER, name, employeeRate?, employerRate?, baseComponentIds (earnings), baseCeiling?, eligibilityMaxGross?, deductionComponentId (a deduction), employerComponentId? (an employer contribution; required with an employer rate), slabs? [{ fromAmount, toAmount?, amount, month? }] (PT / LWF), effectiveFrom, effectiveTo? }`; one active rule per type and date (OTHER per name); overlapping slabs refused; audited | added (10B, row 146) |
| PATCH | `/payroll/statutory-rules/:id` | 🔒 | `payroll_setup.view` + `payroll_setup.manage` | same fields and `status`, partial; the type never changes; `slabs` replaces all slabs; audited | added (10B) |
| GET / POST | `/payroll/penalty-rules` | 🔒 | `payroll_setup.view` / + `payroll_setup.manage` | `{ entityId, employeeId? (override), penaltyType LATE / EARLY / SHORT_HOURS, method NONE / PER_MINUTE / FIXED_PER_DAY / HALF_DAY_AFTER_N / FULL_DAY_AFTER_N, value?, freeOccurrences?, afterN?, effectiveFrom, effectiveTo? }`; PER_MINUTE without a value = the person's own pay per minute; one active rule per type, scope and date; audited | added (10B, row 147) |
| PATCH | `/payroll/penalty-rules/:id` | 🔒 | `payroll_setup.view` + `payroll_setup.manage` | same fields and `status`, partial; audited | added (10B) |
| GET / POST | `/payroll/adjustment-types` | 🔒 | `payroll_setup.view` / + `payroll_setup.manage` | `{ entityId, code, name, kind EARNING / DEDUCTION, componentId? (same kind), reasonRequired? }`; code unique per entity; e.g. TDS (decision 3); audited | added (10B, row 149) |
| PATCH | `/payroll/adjustment-types/:id` | 🔒 | `payroll_setup.view` + `payroll_setup.manage` | same fields and `status`, partial; audited | added (10B) |

## Payroll processing — Stage 10C

Payroll reads the stored attendance results (payable units, late / early / short minutes); it never recalculates attendance. Amounts never reach the audit log; people outside the data scope are left out of every answer.

| Method | Path | Auth | Permission | Notes | Source |
|---|---|---|---|---|---|
| GET | `/payroll/runs` | 🔒 | `payroll_runs.view` | `entityId`; payroll months with people and total net pay | added (10C, row 150) |
| POST | `/payroll/runs` | 🔒 | `payroll_runs.view` + `payroll_runs.process` | `{ entityId, periodMonth YYYY-MM }`; dates from the payroll setting (calendar month, or from the start day of the month before); one per entity and month; 409 `NO_PAYROLL_SETTING` without a setting; audited `PAYROLL_MONTH_CREATED` | added (10C, rows 144, 150) |
| GET | `/payroll/runs/:id` | 🔒 | `payroll_runs.view` | the month with each person's payable days, loss of pay, gross, deductions, employer contributions, net, hold and exceptions, plus totals | added (10C, row 152) |
| GET | `/payroll/runs/:id/readiness` | 🔒 | `payroll_runs.view` | month checks (payroll setting, attendance months not locked) and per person: no salary, missing attendance days, days needing review, pending leave, no payroll profile, on hold, negative net; nothing is saved | added (10C, row 151) |
| POST | `/payroll/runs/:id/calculate` | 🔒 | `payroll_runs.view` + `payroll_runs.process` | DRAFT only; replaces all previous draft results (never adds to them); earnings at full monthly amount (weighted by days for a mid-month revision), loss of pay for absent days / unpaid leave / unpaid holidays / days not employed, attendance penalties, statutory deductions and employer contributions; audited `PAYROLL_CALCULATED` (counts only) | added (10C, rows 152–154, 161) |
| GET | `/payroll/runs/:id/employees/:employeeId` | 🔒 | `payroll_runs.view` | one person's lines with their source and basis (dates, minutes, rule, base, rate), daily rate and exceptions | added (10C, rows 152, 153) |

## Penalties, adjustments and loans — Stage 10D

Entries are charged by the payroll calculation once approved, each by its own source (`P:id`, `A:id`, `L:id`), and marked as charged when the payroll is locked (10E). Nobody decides an entry about themselves (403 `SELF_APPROVAL`). People outside the data scope answer 404.

| Method | Path | Auth | Permission | Notes | Source |
|---|---|---|---|---|---|
| GET | `/payroll/penalties` | 🔒 | `payroll_entries.view` | `entityId`, `status?`, `from?`, `to?`; with kind PENALTY / AMENDMENT / REVERSAL, files | added (10D, row 155) |
| POST | `/payroll/penalties` | 🔒 | `payroll_entries.view` + `payroll_entries.manage` | `{ entityId, employeeId, penaltyDate, category, amount, reason, policyBasis }` → PROPOSED; the same person, date, category and amount twice → 409 `DUPLICATE`; audited | added (10D, row 155) |
| POST | `/payroll/penalties/:id/decision` | 🔒 | `payroll_entries.view` + `payroll_entries.approve` | `{ decision APPROVE / REJECT, remark? }` (remark to reject); approving an amendment reverses the penalty it replaces; audited | added (10D, row 156) |
| POST | `/payroll/penalties/:id/amend` | 🔒 | `payroll_entries.view` + `payroll_entries.manage` | `{ amount, reason }`; a new PROPOSED entry with the old amount; refused once the penalty was charged in a locked payroll | added (10D, row 156) |
| POST | `/payroll/penalties/:id/reverse` | 🔒 | `payroll_entries.view` + `payroll_entries.approve` | `{ reason }`; a separate REVERSAL entry, the penalty is no longer charged; refused once charged in a locked payroll | added (10D, row 156) |
| POST | `/payroll/penalties/:id/attachments` | 🔒 | `payroll_entries.view` + `payroll_entries.manage` | multipart `file` (10 MB, checked by content) while PROPOSED; audited | added (10D, row 155) |
| GET | `/payroll/penalties/:id/attachments/:fileId` | 🔒 | `payroll_entries.view` | download, `no-store`, sandboxed | added (10D) |
| GET | `/payroll/adjustments` | 🔒 | `payroll_entries.view` | `entityId`, `periodMonth?`, `status?` | added (10D, row 157) |
| POST | `/payroll/adjustments` | 🔒 | `payroll_entries.view` + `payroll_entries.manage` | `{ entityId, employeeId, periodMonth, adjustmentTypeId, amount, explanation? }` (required when the type says so) → PENDING; refused for a month whose payroll is approved or locked (409 `PAYROLL_CLOSED`); audited | added (10D, row 157) |
| POST | `/payroll/adjustments/decision` | 🔒 | `payroll_entries.view` + `payroll_entries.approve` | `{ ids, decision APPROVE / REJECT }` (e.g. a month's imported TDS); audited per entry | added (10D, row 157) |
| POST | `/payroll/adjustments/:id/cancel` | 🔒 | `payroll_entries.view` + `payroll_entries.manage` | `{ reason }`; pending or approved and not yet charged | added (10D) |
| POST | `/payroll/adjustments/import` | 🔒 | `payroll_entries.view` + `payroll_entries.manage` | multipart `file` (.xlsx: Employee code, Amount, Explanation) + `entityId`, `adjustmentTypeId`, `periodMonth`; all rows checked first, nothing saved when a row is wrong (`{ saved, errors[] }`); audited `ADJUSTMENTS_IMPORTED` | added (10D, decision 3) |
| GET | `/payroll/loans` | 🔒 | `payroll_entries.view` | `entityId`, `status?`; with recovered amount and balance (from locked payrolls) | added (10D, row 148) |
| POST | `/payroll/loans` | 🔒 | `payroll_entries.view` + `payroll_entries.manage` | `{ entityId, employeeId, loanType LOAN / ADVANCE, principal, instalment (≤ principal), startMonth, reason }` → PENDING; audited | added (10D, row 148) |
| POST | `/payroll/loans/:id/decision` | 🔒 | `payroll_entries.view` + `payroll_entries.approve` | `{ decision APPROVE / REJECT / CANCEL, remark? }`; cancel only before any instalment was recovered; audited | added (10D, row 148) |

## Payroll review, approval and register — Stage 10E

No new tables. Audited: `PAYROLL_APPROVED`, `PAYROLL_LOCKED`, `PAYROLL_REOPENED` (no amounts).

| Method | Path | Auth | Permission | Notes | Source |
|---|---|---|---|---|---|
| GET | `/payroll/runs/:id/compare` | 🔒 | `payroll_runs.view` | each person's gross and net against the previous payroll month of the entity, difference and %, new / missing people; sorted by the biggest difference | added (10E, row 158) |
| POST | `/payroll/runs/:id/approve` | 🔒 | `payroll_runs.view` + `payroll_runs.approve` | `{ rowVersion, remark? }`; DRAFT → APPROVED only when calculated, every attendance month of the period is LOCKED and nobody has a blocking exception (409 `NOT_READY` with the list); 409 `STALE` when it was recalculated after the approver opened it | added (10E, row 159) |
| POST | `/payroll/runs/:id/lock` | 🔒 | `payroll_runs.view` + `payroll_runs.approve` | `{ remark? }`; APPROVED → LOCKED; the penalties and adjustments it charged get `charged_run_id`, fully recovered loans are CLOSED | added (10E, row 160) |
| POST | `/payroll/runs/:id/reopen` | 🔒 | `payroll_runs.view` + `payroll_runs.approve` | `{ reason }`; APPROVED / LOCKED → DRAFT; a locked one releases its charged entries and reopens the loans it closed; refused while a later month is locked | added (10E, row 160) |
| GET | `/payroll/runs/:id/register` | 🔒 | `payroll_runs.view` + `payroll_runs.export` | `format` json / xlsx; one row per person in scope, one column per earning, deduction and employer contribution of the month, plus totals | added (10E, row 162) |

## Payslips, payments and my payroll — Stage 10F

Payslips are PDFs (pdfkit 0.20.2) built only from an APPROVED or LOCKED payroll and kept in the file storage. Employees see only their own PUBLISHED versions; drafts and withdrawn versions are never shown (rows 136–138). Reopening a payroll withdraws its published payslips.

| Method | Path | Auth | Permission | Notes | Source |
|---|---|---|---|---|---|
| PUT | `/entities/:id/logo` | 🔒 | `entities.manage` | multipart `file`: PNG or JPEG, at most 1 MB, checked by content; replaces the old logo; audited `ENTITY_LOGO_CHANGED` | added (10F, row 163) |
| GET | `/entities/:id/logo` | 🔒 | `entities.view` or `payslips.publish` | the logo picture | added (10F) |
| GET | `/payroll/runs/:id/payslips` | 🔒 | `payroll_runs.view` | everyone in the month (in scope) with net pay, hold, payslip versions and payment status | added (10F, rows 164, 165) |
| POST | `/payroll/runs/:id/payslips/publish` | 🔒 | `payroll_runs.view` + `payslips.publish` | `{ employeeIds? }`; approved / locked payroll only; a new PDF version for each person without a published one; salaries on hold left out; audited `PAYSLIP_PUBLISHED` per payslip | added (10F, rows 163, 164) |
| POST | `/payroll/payslips/:id/withdraw` | 🔒 | `payroll_runs.view` + `payslips.publish` | `{ reason }`; audited `PAYSLIP_WITHDRAWN`; publish again for a new version | added (10F, row 164) |
| GET | `/payroll/payslips/:id/file` | 🔒 | `payroll_runs.view` | the PDF (any version, people in scope) | added (10F) |
| PUT | `/payroll/runs/:id/payments` | 🔒 | `payroll_runs.view` + `payroll_payments.manage` | `{ employeeIds, status PENDING / PAID / ON_HOLD, paidOn? (required for PAID), paidAmount? (default net pay), reference?, remarks? }`; approved / locked payroll only; a salary on hold cannot be marked paid; never changes the calculated salary; audited `SALARY_PAYMENT_UPDATED` | added (10F, row 165) |
| GET | `/me/payroll` | 🔒 | `payslips.view_own` | my months with a published payslip: gross, deductions, net, days, payslip, payment status | added (10F, row 136) |
| GET | `/me/payroll/:id` | 🔒 | `payslips.view_own` | one of my months: every earning and deduction with its basis (dates, minutes, rule), totals by deduction type; 404 for anyone else's or an unpublished month | added (10F, rows 136, 137) |
| GET | `/me/payslips/:id/file` | 🔒 | `payslips.view_own` | my published payslip PDF; 404 otherwise | added (10F, row 138) |

## Payroll add-ons — Stage 10G

| Method | Path | Auth | Permission | Notes | Source |
|---|---|---|---|---|---|
| GET / POST | `/me/payroll-queries` | 🔒 | `payroll_queries.raise_own` (+ `payslips.view_own` to ask) | my questions / `{ payrollEmployeeId, payrollLineId?, issueType WRONG_AMOUNT / MISSING_ITEM / DEDUCTION / OTHER, description }` about my own month with a published payslip; audited | added (10G, row 139) |
| GET | `/payroll/queries` | 🔒 | `payroll_queries.respond` | `entityId`, `status?`; people in scope | added (10G, row 139) |
| POST | `/payroll/queries/:id/respond` | 🔒 | `payroll_queries.respond` | `{ status IN_REVIEW / RESOLVED / REJECTED, response? (required to close), adjustmentId? }`; never your own query; a change to pay is an approved adjustment linked here; audited | added (10G, row 139) |
| POST | `/payroll/queries/:id/attachments` | 🔒 | `payroll_queries.raise_own` | multipart `file`; by the person who asked, while OPEN | added (10G, row 139) |
| GET | `/payroll/queries/:id/attachments/:fileId` | 🔒 | `payroll_queries.raise_own` | the asker, or a responder with the person in scope | added (10G) |
| GET / POST | `/payroll/runs/:id/bank-exports` | 🔒 | `payroll_runs.view` + `payroll_payments.export_bank` | list / `{ format XLSX / CSV }`; LOCKED payroll only; people not on hold, not already paid, net above 0, with account number and IFSC; others listed as skipped; the file is not stored; audited `BANK_EXPORT_CREATED` (counts and total only) | added (10G, row 166) |
| GET | `/payroll/bank-exports/:id/file` | 🔒 | `payroll_runs.view` + `payroll_payments.export_bank` | made again from the payroll; 409 `CHANGED` when anything changed since the export; audited | added (10G, row 166) |
| POST | `/payroll/bank-exports/:id/cancel` | 🔒 | `payroll_runs.view` + `payroll_payments.export_bank` | audited | added (10G) |
| GET | `/payroll/runs/:id/reconciliation` | 🔒 | `payroll_runs.view` | per person: payable (net), paid, difference, reason (payment remarks), result MATCHED / UNPAID / DIFFERENCE / ON_HOLD; flagged first | added (10G, row 167) |
| GET | `/payroll/settlements` | 🔒 | `final_settlements.view` | `entityId`; people in scope | added (10G, row 168) |
| GET | `/payroll/settlements/balances` | 🔒 | `final_settlements.view` | `entityId`, `employeeId`, `exitDate`; paid leave balances that can be encashed | added (10G, decision 7) |
| POST | `/payroll/settlements` | 🔒 | `final_settlements.view` + `final_settlements.manage` | `{ entityId, employeeId, exitDate, reason, encash? [{ leaveTypeId, days }], otherEarnings?, otherDeductions?, otherNote? }` → DRAFT: salary up to the exit date (payroll calculation), encashment days × Basic ÷ 26, open loan balances recovered; one open settlement per person; audited | added (10G, row 168) |
| PUT | `/payroll/settlements/:id` | 🔒 | `final_settlements.view` + `final_settlements.manage` | same fields, partial; worked out again; DRAFT only | added (10G) |
| POST | `/payroll/settlements/:id/decision` | 🔒 | `final_settlements.view` + `final_settlements.approve` | `{ decision APPROVE / PAID / CANCEL, paidOn? (PAID), remark? (CANCEL) }`; approve: no blocking exceptions, not already paid in that month's approved payroll, encashed days leave the leave balance; the person is then left out of that month's payroll; paid closes the loans; cancel returns the encashed days; never your own | added (10G, row 168) |

## Organisation masters — Stage 11A

`:kind` is one of `locations`, `departments`, `designations`, `employee-types`, `grades`, `cost-centers` (per entity: `entityId` required) or `employment-statuses`, `document-types` (company-wide). Records are deactivated, never deleted. Audited `ORG_MASTER_CREATED` / `ORG_MASTER_UPDATED`.

| Method | Path | Auth | Permission | Notes | Source |
|---|---|---|---|---|---|
| GET | `/org/:kind` | 🔒 | `org_masters.view` | `entityId` (per-entity lists), `status?`, `q?` (code or name); with parent / manager (departments) and department (designations) | added (11A, rows 13–20, 22) |
| POST | `/org/:kind` | 🔒 | `org_masters.view` + `org_masters.manage` | fields of the list: `code`, `name` (statuses: `label`, `countsAsActive`), `address?` (locations), `parentDepartmentId?` / `managerEmployeeId?` (departments: same entity, active parent, no loop, manager assigned to the entity), `departmentId?` (designations), `description?` (grades), `hrOnly` / `required` / `hasExpiry` / `employeeCanUpload` (document types); code unique per entity (or company-wide) | added (11A) |
| PATCH | `/org/:kind/:id` | 🔒 | `org_masters.view` + `org_masters.manage` | same fields and `status`, partial; a department with active sub-departments cannot be switched off; built-in statuses keep their code; the Active status stays on | added (11A) |

## Employee HR profile — Stage 11B

The person sees their own profile (`employee_hr.view_own`); HR sees people in scope (`employee_hr.view`), anyone else gets 404. Private values never reach the audit log.

| Method | Path | Auth | Permission | Notes | Source |
|---|---|---|---|---|---|
| GET | `/employees/:id/hr-profile` | 🔒 | `employee_hr.view` or `employee_hr.view_own` (self) | personal details (with the fields the caller may edit), employment record per entity: the one in force and the history | added (11B, rows 25–27, 29) |
| PUT | `/employees/:id/personal-profile` | 🔒 | `employee_hr.manage` (HR) or `employee_hr.view_own` (self) | `{ dateOfBirth?, gender?, personalEmail?, personalPhone?, address?, emergencyName?, emergencyRelation?, emergencyPhone? }`; the person may change only contact and emergency details; audited `PERSONAL_PROFILE_UPDATED` (field names only) | added (11B, row 25) |
| POST | `/employees/:id/employment-records` | 🔒 | `employee_hr.view` + `employee_hr.manage` | `{ entityId, effectiveFrom, changeType JOINING / CONFIRMATION / PROMOTION / DEMOTION / TRANSFER / CHANGE / SEPARATION, locationId?, departmentId?, designationId?, employeeTypeId?, gradeId?, costCenterId?, employmentStatusId?, probationEnd?, noticeDays?, relievingDate?, reason }`; the first record is the joining; later ones start after the current one, carry unchanged fields over and end the previous one the day before; masters of the same entity and active; an inactive status needs a relieving date; answers with what was applied (job title, deactivation or the reason it could not be done); audited `EMPLOYMENT_RECORD_ADDED` | added (11B, rows 26, 27, 29, 30) |
| GET | `/employees/:id/documents` | 🔒 | `employee_documents.view` or `employee_documents.view_own` (self) | document centre grouped by document type: current documents, history (older versions, pending, rejected), missing required types, the types the caller may upload; the person never sees HR-only documents | added (11C, row 35) |
| POST | `/employees/:id/documents` | 🔒 | `employee_documents.manage` (HR) or `employee_documents.view_own` (self, types employees may upload) | multipart: `file` + `documentTypeId, title?, issueDate?, expiryDate?, visibility? HR_ONLY / EMPLOYEE, replacesDocumentId?`; HR uploads are approved, the person's wait for review; an HR-only type is always HR-only; expiry date required only for types with an expiry; a new version must be of the same type; audited `EMPLOYEE_DOCUMENT_UPLOADED` | added (11C, rows 35, 36) |
| GET | `/employee-documents/:id/file` | 🔒 | `employee_documents.view` or `employee_documents.view_own` | downloads the file (always as an attachment, sandboxed) | added (11C) |
| POST | `/employee-documents/:id/review` | 🔒 | `employee_documents.manage` | `{ decision APPROVE / REJECT, reason? }` (reason required to reject); only pending documents; audited | added (11C, row 36) |
| DELETE | `/employee-documents/:id` | 🔒 | `employee_documents.manage` (any) or `employee_documents.view_own` (own upload not yet approved) | `{ reason }`; hidden, kept for the record; audited `EMPLOYEE_DOCUMENT_REMOVED` | added (11C) |
| GET | `/employee-documents/expiring` | 🔒 | `employee_documents.view` | `?days=` (default 30): approved, current documents of active people in scope that have expired or expire within the days | added (11C, row 35) |
| GET | `/group/profile` | 🔒 | `entities.view` | the group profile, or null when not set yet | added (11D, row 7) |
| PUT | `/group/profile` | 🔒 | `entities.view` + `entities.manage` | `{ code, name, address?, email?, phone?, status? }`; one group, saved in place; audited `GROUP_PROFILE_UPDATED` | added (11D, row 7) |
| GET | `/group/overview` | 🔒 | `group_overview.view` | per permitted entity: headcount (active, assigned today), present today, on leave today; with `payroll_runs.view` also the last locked payroll month (people, gross, net) | added (11D, row 12) |
| GET | `/entities/:id/statutory` | 🔒 | `entity_statutory.view` | registration and tax references of the entity (private) | added (11D, row 9) |
| PUT | `/entities/:id/statutory` | 🔒 | `entity_statutory.view` + `entity_statutory.manage` | `{ legalName?, registeredAddress?, jurisdiction?, registrationNo?, pan?, tan?, gstin?, pfCode?, esiCode?, ptRegistration? }`; references in capitals, PAN / TAN / GSTIN format checked; audited `ENTITY_STATUTORY_UPDATED` (field names only) | added (11D, row 9) |
| GET | `/entities/:id/financial-years` | 🔒 | `entities.view` | the financial year in force (start month, from, to) and the dated history | added (11D, row 10) |
| POST | `/entities/:id/financial-years` | 🔒 | `entities.view` + `entities.manage` | `{ startMonth 1–12, effectiveFrom }`; first day of a month, after the latest setting; earlier settings are never changed; audited `FINANCIAL_YEAR_SET` | added (11D, row 10) |
| GET | `/org-imports/template` | 🔒 | `org_masters.manage` (lists) or `employees.create` + `entities.manage` (employees) | `?type=locations / departments / designations / employee-types / grades / cost-centers / employees`; .xlsx with the headings and a "How to fill" sheet | added (11D, row 23) |
| POST | `/org-imports` | 🔒 | same as the template | multipart: `file` (.xlsx or UTF-8 .csv, at most 5 MB, 1000 rows) + `type, entityId, mode PREVIEW / IMPORT`; every row is created inside one transaction: PREVIEW always rolls back, IMPORT commits only when every row is valid; answers with one result per row (error report); employees are created INVITED with a primary assignment to the entity, without invitation emails; audited `ORG_IMPORT_APPLIED` | added (11D, row 23) |
| GET | `/hrms/dashboard` | 🔒 | `attendance.view_team` | `?entityId`; today for the people in scope: active / inactive, present, half day, absent, on leave, late, missing punch, pending review; requests and leave waiting; holidays of the next 30 days; with `payroll_runs.view` the latest payroll month (status, people, gross, net); **18E:** `trend` = the last 14 days (today included) with present, half day, absent, on leave and late per date; **21A:** `today.lateAvgMinutes` (average minutes past grace of the late), `today.arrivals` (first check-ins in 15-minute buckets, local time, `{from, onTime, late}`, at most 24), `today.graceCutoff` ('HH:MM' shift start + grace, most common), `recentPunches` (today's latest 20 punches of the viewer's people, newest first: `{id, employee {id, displayName}, at, time, kind IN/OUT/PUNCH}`) | added (14A, row 170; 18E, 21A read-only fields) |
| GET | `/hrms/dashboard/month` | 🔒 | `attendance.view_team` | `?entityId&year&month`; admin dashboard "This month": totals (working, present, absent, leave, to review, late days, missed minutes), attendance rate, per-date people lists (present / absent / leave / review / late), top absent and late, headcount (joiners, leavers); deductions (absence, time, total, basis, top 5) only with `payroll_runs.view`. Same counting as the attendance summary; **21E:** `punctuality` = check-ins `{onTime, lateUnder15, lateOver15}` (minutes past the grace period) | added (dashboard enhancement) |
| GET | `/hrms/reports/people` | 🔒 | `employee_hr.view` | `?entityId&status=ACTIVE / INACTIVE / ALL&departmentId&locationId&designationId&format=json / xlsx`; people in scope with the employment record in force (designation, department, location, type, grade, cost centre, employment status), manager and joining date; no personal, statutory or salary fields | added (14A, row 172) |
| GET | `/attendance/reports/monthly` | 🔒 | `attendance_reports.view` | `?entityId&month=YYYY-MM&format=json / xlsx / pdf`; per person in scope: present, half day, absent, leave, holiday, week off, to review, worked hours, late / early / short minutes, payable days — from the calculated days | added (14B, row 173) |
| GET | `/attendance/reports/employees` | 🔒 | `attendance_reports.view` | `?entityId&year`; employees of the entity in the user's scope during the year (employee filter of the attendance reports) | added (enhancement 1) |
| GET | `/attendance/reports/summary` | 🔒 | `attendance_reports.view` | `?entityId (one, required)&year&month (1–12, empty = all)&employeeId&groupBy=employee/month&sort=name/code&order&page&pageSize (≤ 100)&format=json / xlsx / pdf`; per person and month: working, present, absent, leave, to-review days; groups with subtotals, grand total over the whole selection; paged by employee | added (enhancement 1) |
| GET | `/attendance/reports/daily` | 🔒 | `attendance_reports.view` | same query as summary; every counted day per employee (status, punch in/out, total hours, missed minutes), month subgroups, per-employee totals, entity grand total | added (enhancement 1) |
| GET | `/me/attendance-reports/summary` | 🔒 | `attendance.view_own` | `?year&month&format=json / xlsx / pdf`; own records only, grouped by month, one section per own entity (identity from the session) | added (enhancement 1) |
| GET | `/me/attendance-reports/daily` | 🔒 | `attendance.view_own` | `?year&month&format=json / xlsx / pdf`; own days only, one section per own entity | added (enhancement 1) |
| GET | `/attendance/reports/deductions` | 🔒 | `payroll_runs.view` (files: + `payroll_runs.export`) | same query as the attendance summary; per person and payroll month: absent days, missed minutes, absence deduction (loss of pay: absent, unpaid leave, unpaid holiday), time deduction (late / early / short-hours penalties), total, basis FINAL (approved/locked payroll lines) / ESTIMATE (payroll calculation, nothing saved) / NO_SETUP, drill-down items with dates and calculation; groups, subtotals, grand total | added (enhancement 2) |
| GET | `/me/deduction-reports` | 🔒 | `payslips.view_own` | `?year&month&format=json / xlsx / pdf`; own deductions only, one section per own entity, plus `total` (the dashboard card reads the same) | added (enhancement 2) |
| GET | `/attendance/reports/off-day-work` | 🔒 | `attendance_reports.view` | `?entityId&from&to (≤ 93 days)&format=json / xlsx`; days worked on a weekly off or holiday with the approved overtime of that day | added (14B, row 175) |
| GET | `/payroll/reports/deductions` | 🔒 | `payroll_runs.view` (+ `payroll_runs.export` for files) | `?entityId&from=YYYY-MM&to=YYYY-MM&format=json / xlsx / pdf`; approved and locked payroll only; per person and month by type (loss of pay, attendance penalties, manual penalties, adjustments, loans, statutory, fixed deductions) with totals; the Excel file adds a detail sheet with each line and its source | added (14B, row 178) |
| GET | `/payroll/reports/statutory` | 🔒 | `payroll_runs.view` (+ `payroll_runs.export` for files) | same query; per month, rule and person: base, employee share, employer share; summary per month and rule | added (14B, row 179) |
| GET | `/alerts` | 🔒 | `alerts.view` | `?status=OPEN / RESOLVED / ALL` (default OPEN); alerts of the entities the user may open and alerts without an entity (Admins: all) | added (13B, row 191) |
| GET | `/alerts/settings` | 🔒 | `alerts.view` | the thresholds `{ collectorOfflineMinutes, recoveryLookbackDays, backlogDays, backlogCount }` | added (13B) |
| PUT | `/alerts/settings` | 🔒 | `alerts.view` + `alerts.configure` | any of the thresholds; audited `SETTING_CHANGED` | added (13B) |
| POST | `/alerts/check` | 🔒 | `alerts.view` + `alerts.configure` | runs the checks now (the worker runs them every 15 minutes); answers `{ opened, stillOpen, resolved }` | added (13B) |
| POST | `/alerts/:id/acknowledge` | 🔒 | `alerts.view` | records who is handling an open alert (once); audited `ALERT_ACKNOWLEDGED` | added (13B) |

> Stage 15A: `POST /attendance/months/reopen` now needs `attendance_months.reopen`; `GET /biometric/raw-punches` needs `biometric.view` + `biometric.view_raw`, and its reprocessing also `biometric.manage`. Roles accepted by `/access/users/:id/role`, employee create / list filters and the employee import: ADMIN, MANAGER, EMPLOYEE, HR_ADMIN, PAYROLL_ADMIN.

> Stage 13A: no new routes. `/notifications/settings/rules` now also lists the HRMS rules (HR_REQUEST_WAITING, HR_REQUEST_DECIDED, HR_REQUEST_REMINDER, DOCUMENT_REVIEW_WAITING, DOCUMENT_EXPIRING); `leadMinutes` / `escalationMinutes` accept up to 129600 (90 days); `/notifications/preferences` takes up to 60 events.

| GET | `/request-types` | 🔒 | `request_setup.view` or `approval_delegations.manage_own` | `?status=`; all request types | added (12A, row 21) |
| POST | `/request-types` | 🔒 | `request_setup.view` + `request_setup.manage` | `{ code, name, needsAttachment? }`; new types are GENERAL; audited | added (12A, row 21) |
| PATCH | `/request-types/:id` | 🔒 | `request_setup.view` + `request_setup.manage` | `{ code?, name?, needsAttachment?, status? }`; the code of a built-in type cannot change; audited | added (12A, row 21) |
| GET | `/approval-steps` | 🔒 | `request_setup.view` | `?entityId&requestTypeId`; the steps in order, or `usesDefault` (reporting manager) | added (12A, row 126) |
| PUT | `/approval-steps` | 🔒 | `request_setup.view` + `request_setup.manage` | `{ entityId, requestTypeId, steps: [{ approverKind REPORTING_MANAGER / ROLE / EMPLOYEE, approverRoleCode?, approverEmployeeId? }] }`; replaces the steps (at most 5; empty = default); named approvers must be active Managers or Admins; audited `APPROVAL_STEPS_SAVED` | added (12A, row 126) |
| GET | `/approval-delegations` | 🔒 | `approval_delegations.manage_own` or `request_setup.manage` | own delegations (given or received); all with `request_setup.manage` | added (12A, row 128) |
| GET | `/approval-delegations/candidates` | 🔒 | `approval_delegations.manage_own` or `request_setup.view` | active Managers and Admins (name, code, role): the choice of delegate or named approver | added (12A, row 128) |
| POST | `/approval-delegations` | 🔒 | same | `{ delegatorEmployeeId? (others only with request_setup.manage), delegateEmployeeId, fromDate, toDate, requestTypeId? (empty = all), reason }`; the delegate must be an active Manager or Admin; audited `APPROVAL_DELEGATED` | added (12A, row 128) |
| POST | `/approval-delegations/:id/revoke` | 🔒 | same | stops a delegation that has not ended; audited | added (12A, row 128) |
| GET | `/my-requests` | 🔒 | `hr_requests.submit_own` | `?status=`; my requests of the last 400 days: the new requests and my leave requests (`source` HR / LEAVE), newest first | added (12B, rows 122, 135) |
| GET | `/my-approvals` | 🔒 | `hr_requests.approve` or a leave approval permission | `?entityId&kind=`; every pending request I may decide now (as the approver of its current step or as a delegate, `onBehalfOf`), leave included; oldest first | added (12B, row 125) |
| GET | `/hr-requests` | 🔒 | `hr_requests.view_all` | `?status&entityId&requestTypeId&from&to`; requests of people in scope | added (12B) |
| POST | `/hr-requests` | 🔒 | `hr_requests.submit_own` | `{ requestTypeId, entityId, fromDate, toDate?, details, reason }`; details per kind: REGULARIZATION `{ inTime?, outTime?, outNextDay? }`, SHIFT_CHANGE `{ shiftId }` (≤ 31 days), OVERTIME `{ minutes 15–720 }`, COMP_OFF `{ days 0.5 / 1 }`, GENERAL `{}`; regularization, overtime and comp-off are one past day; must be assigned to the entity on that date; no overlapping pending / approved request of the same type; number `RQ-000001`; approvers notified; audited `HR_REQUEST_SUBMITTED` | added (12B, rows 122–124) |
| GET | `/hr-requests/form-options` | 🔒 | `hr_requests.submit_own` | `?entityId` (one I am assigned to); active request types and the active shifts of the entity, for the New request form | added (12B) |
| GET | `/hr-requests/overtime` | 🔒 | `hr_requests.view_all` | `?entityId&month=YYYY-MM`; approved overtime per person in scope (minutes and days) — recorded, not paid (decision 2) | added (12C) |
| POST | `/hr-requests/bulk-decide` | 🔒 | `hr_requests.approve` or a leave approval permission | `{ items: [{ source HR / LEAVE, id }] (1–100), decision, remark? }` (remark required to reject); each request decided on its own with the normal checks; answers with a result per request | added (12C, row 127) |
| POST | `/hr-requests/:id/apply` | 🔒 | `request_setup.manage` | applies an approved request again after it could not be applied (e.g. locked month, missing COMP_OFF leave type, overlapping temporary shift) | added (12C) |
| GET | `/hr-requests/:id` | 🔒 | the person, an approver or delegate who may decide it, someone who acted on it, or `hr_requests.view_all` in scope | the request, its steps, history (row 129), files and what the viewer may do | added (12B, row 129) |
| POST | `/hr-requests/:id/decide` | 🔒 | `hr_requests.approve` + approver of the current step (or delegate) | `{ decision APPROVE / REJECT, remark? }` (remark required to reject); never one's own request; a type needing an attachment cannot be approved without one; the last step makes it APPROVED and applies it (12C: regularization → manual punches and recalculation, shift change → temporary shift, compensatory off → leave credit, overtime / general → recorded; a failure is kept in the history and never undoes the approval); next approvers or the person are notified; audited | added (12B, rows 125, 129) |
| POST | `/hr-requests/:id/cancel` | 🔒 | `hr_requests.submit_own` (own, pending) | `{ reason }`; audited `HR_REQUEST_CANCELLED` | added (12B) |
| POST | `/hr-requests/:id/attachments` | 🔒 | `hr_requests.submit_own` (own, pending) | multipart `file` (like task files, at most 10 MB); audited | added (12B) |
| GET | `/hr-requests/:id/attachments/:fileId` | 🔒 | anyone who may see the request | downloads the file (attachment, sandboxed) | added (12B) |
| DELETE | `/hr-requests/:id/attachments/:fileId` | 🔒 | `hr_requests.submit_own` (own file, pending) | hidden, kept for the record; audited | added (12B) |

