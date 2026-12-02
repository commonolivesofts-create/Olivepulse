# Open decisions

Status: **all 21 decisions approved on 15 October 2026** (recommended defaults accepted). Any later change is recorded here with its date and reflected in the other Stage 0 documents.

- **D-1 to D-8** are the open decisions listed in requirements Section 12.2. The spec asks for them to be settled before Stage 4, but approving them now avoids rework.
- **D-9 to D-21** are gaps or ambiguities found while writing Stage 0. D-9 to D-21 affect Stage 2 and must be settled **before Stage 2 starts**.

## Section 12.2 decisions

<a id="d-1"></a>
### D-1 · Work calendar scope
**Recommended:** One company-wide work calendar in V1 (one time zone, one set of working weekdays, one holiday list), set by the Admin. The tables already allow more calendars later (e.g. per office) without redesign.
**In simple words:** everyone follows the same work week and holidays for now.
**Decision:** ✅ Approved 15 Oct 2026 — recommended default.

<a id="d-2"></a>
### D-2 · Daily reminder time
**Recommended:** No time is built into the code. The Admin chooses the cutoff time (for example 18:00) and an optional grace period (for example 30 minutes) in Settings. Until the Admin sets it, reminders stay **off** and the Admin home page shows "Daily reminder time is not set".
**In simple words:** nothing is sent until the Admin decides when.
**Decision:** ✅ Approved 15 Oct 2026 — recommended default.

<a id="d-3"></a>
### D-3 · Editing a report after submitting
**Recommended:** The Admin sets the edit window; starting value **until the end of the next working day**. Every edit is saved as a revision (old and new version kept). Reports for earlier dates (backfill) are allowed without approval but are marked **late**. After the window closes, only an Admin can correct a report, and must type a reason that stays visible.
**In simple words:** people can fix mistakes for a short time; nothing is ever silently overwritten.
**Decision:** ✅ Approved 15 Oct 2026 — recommended default.

<a id="d-4"></a>
### D-4 · Who can create projects
**Recommended:** Admin only by default. The Admin can grant `projects.create` to Managers in the permission matrix; a Manager-created project can only include people from their own team tree.
**Decision:** ✅ Approved 15 Oct 2026 — recommended default. **Changed 2026-10-20:** a project's Leads (the owner is always one) may add anyone, and create sub-projects without `projects.create` — [D-93](stage-6-plan.md#d-93), [D-98](stage-6-plan.md#d-98).

<a id="d-5"></a>
### D-5 · Escalating missing reports to the manager
**Recommended:** **Off** by default. The Admin can turn it on and choose how long after the employee's reminder the manager is told (for example 24 hours). Each missing day escalates at most once per level.
**Decision:** ✅ Approved 15 Oct 2026 — recommended default.

<a id="d-6"></a>
### D-6 · Email provider
**Recommended:** Standard SMTP in V1 (works with Microsoft 365, Google Workspace and most providers). Settings entered by the Admin in Stage 4, password stored encrypted and never shown again. During development, emails go to a local mail folder instead of real inboxes (see D-12).
**Decision:** ✅ Approved 15 Oct 2026 — recommended default.

<a id="d-7"></a>
### D-7 · Export format
**Recommended:** CSV in V1 (opens directly in Excel). XLSX later as P1 if needed; PDF later. Every export uses exactly the same filters and access rules as the screen it came from.
**Decision:** ✅ Approved 15 Oct 2026 — recommended default.

<a id="d-8"></a>
### D-8 · Task review step and who can complete a task
**Recommended:** `IN_REVIEW` is **optional** — a task can go straight from `IN_PROGRESS` to `COMPLETED`. Allowed moves:

| From → To | Who |
|---|---|
| TODO → IN_PROGRESS, BLOCKED, CANCELLED | assignee, creator, manager in scope, Admin |
| IN_PROGRESS, BLOCKED, IN_REVIEW → CANCELLED (added by D-36) | creator, manager in scope, Admin — **not** the assignee alone |
| IN_PROGRESS → IN_REVIEW, BLOCKED, COMPLETED | assignee, manager in scope, Admin |
| BLOCKED → TODO, IN_PROGRESS | assignee, manager in scope, Admin |
| IN_REVIEW → COMPLETED, IN_PROGRESS | creator, manager in scope, Admin (and the assignee, if they created the task themselves) |
| COMPLETED → IN_PROGRESS (reopen, reason required) | creator, manager in scope, Admin |
| CANCELLED → TODO (restore) | creator, manager in scope, Admin |

A **reason is required** when blocking, when cancelling (from any status) and when reopening a completed task; it is shown in the task's Activity list. "Manager in scope" = the assignee's direct or indirect manager, never the assignee themself (D-37).

Every move is saved in the status history with who, when and why.
**Decision:** ✅ Approved 15 Oct 2026 — recommended default. **Changed 16 Oct 2026 (D-36):** started tasks can be cancelled, with a reason.

## Stage 3 decisions

**D-22 to D-28** (project code, statuses, priority, owner, member roles, visibility, no delete) are listed in [stage-3-plan.md](stage-3-plan.md#d-22). ✅ Confirmed by the product owner on 2026-10-16, as built in 3A.

**D-29 to D-37** (task number, task visibility, editing and reassigning, closed tasks, project link, due time, notifications, cancelling, "manager in scope") are listed in [stage-3-plan.md](stage-3-plan.md#d-29). ✅ Confirmed by the product owner on 2026-10-16; D-36 changed D-8 (see above).

**D-38 to D-43** (comments, board, project task counts, project visibility through tasks, members with open tasks, home task widgets) are listed in [stage-3-plan.md](stage-3-plan.md#d-38). ✅ Confirmed by the product owner on 2026-10-16, as built in 3C.

## Stage 4 decisions

**D-44 to D-52** (setting up the work calendar, one calendar with current rules, reporting policy, which dates are expected, report contents, dates and lateness, editing and revisions, excused days, choosing tasks) are listed in [stage-4-plan.md](stage-4-plan.md#d-44). ✅ Confirmed by the product owner on 2026-10-16. D-45 is accepted for now as a known limitation (risk [R-21](risk-log.md)); the unique rule on report revisions is approved.

**D-53 to D-57** (who is in the team monitor, reading others' reports, Admin correction, monitor views, home widget) are listed in [stage-4-plan.md](stage-4-plan.md#d-53). ✅ Confirmed by the product owner on 2026-10-16, as built in 4B.

**D-58 to D-63** (what creates notifications, task reminders, reminder rules, missing-update reminder and escalation, the worker, inbox and bell) are listed in [stage-4-plan.md](stage-4-plan.md#d-58). ✅ Confirmed by the product owner on 2026-10-16, as built in 4C.

**D-64 to D-69** (where emails go, which notifications are emailed, privacy in emails, personal email choices, sending and retries, email security and health) are listed in [stage-4-plan.md](stage-4-plan.md#d-64). ✅ Confirmed by the product owner on 2026-10-16, as built in 4D. The new table `notification_preferences` was approved on 2026-10-16.

## Gaps found in Stage 0

<a id="d-9"></a>
### D-9 · Where each role's data scope is stored
**Problem:** Section 3.2 defines scopes (ALL, SELF_AND_DESCENDANTS, SELF, PROJECT_MEMBER) but the table dictionary has no column for them.
**Recommended:** Add `roles.data_scope`: Admin = ALL, Manager = SELF_AND_DESCENDANTS, Employee = SELF. Project membership is added on top for project and project-task screens only (D-10).
**In simple words:** the role decides *whose* records you see; permissions decide *what* you can do with them.
**Decision:** ✅ Approved 15 Oct 2026 — recommended default.

<a id="d-10"></a>
### D-10 · What project members can see
**Problem:** The spec says membership "governs collaboration" but also "must not bypass employee restrictions". It does not say whether a member can see tasks in the project that are assigned to someone outside their own team.
**Recommended:** Project members can see **all tasks in that project** (title, status, assignee's display name, due date) and comment on them. They **cannot** see other people's daily reports, profiles (beyond display name), or tasks outside the project, and cannot reassign tasks unless the assignment matrix already allows it.
**Decision:** ✅ Approved 15 Oct 2026 — recommended default.

<a id="d-11"></a>
### D-11 · "Dashboard shells" in Stage 2 vs "no placeholder dashboards"
**Problem:** The master prompt asks for dashboard shells in Stage 2; CLAUDE.md and spec 7.2 forbid placeholder dashboards and fake numbers.
**Recommended:** Stage 2 builds the real **app layout** (sidebar, top bar, mobile menu, role-based navigation). The home page shows only what real Stage 2 data can support:
- everyone: welcome, your role, your manager, your account security (sessions, last login);
- Manager: your direct reports with links;
- Admin: real employee counts (active / invited / inactive) and employees without a manager.

Menu items for features not yet built are **hidden**, not shown as dead links. Widgets are added in the stage that produces their data.
**Decision:** ✅ Approved 15 Oct 2026 — recommended default.

<a id="d-12"></a>
### D-12 · Sending invitation and reset emails in Stage 2
**Problem:** Stage 2 needs activation and password-reset emails, but mail setup (SMTP in the database, templates, retries) is Stage 4.
**Recommended:** Stage 2 adds a small mail service with two modes chosen in `server/.env`:
- `MAIL_TRANSPORT=file` (development default): each email is saved as an `.eml` file in `server/.mail/` (git-ignored) and the link is also printed in the API terminal. Double-click the file to open it in Outlook/Mail. Nothing to install.
- `MAIL_TRANSPORT=smtp`: real sending using `SMTP_*` settings in `.env`, for testing with a real inbox.

Stage 4 then moves SMTP settings into the Admin screen (encrypted) and adds queueing and retries. There is **no** "copy activation link" button for Admins, because that would let an Admin activate someone else's account.
**Decision:** ✅ Approved 15 Oct 2026 — recommended default.

<a id="d-13"></a>
### D-13 · Creating the very first Admin
**Problem:** The master prompt requires a "secure first-admin bootstrap path" and forbids seeding passwords.
**Recommended:** A terminal command, run once inside `server/`: `npm run admin:create`. It asks for first name, last name and email, creates the Admin employee and user in one transaction, and prints a one-time activation link (valid 24 hours) where you set your own password. It refuses to run if an active Admin already exists, unless you add `--force` (for recovery after a lock-out), and every run is audited.
**Decision:** ✅ Approved 15 Oct 2026 — recommended default.

<a id="d-14"></a>
### D-14 · How long people stay signed in
**Recommended:** Signed out after **2 hours of inactivity** (idle timeout) and after **12 hours** at most (absolute timeout), so everyone signs in once per working day. Both are values in `server/.env` (`SESSION_IDLE_MINUTES`, `SESSION_ABSOLUTE_HOURS`) so they can be changed without code changes.
**Decision:** ✅ Approved 15 Oct 2026 — recommended default.

<a id="d-15"></a>
### D-15 · Two-factor authentication (MFA) and re-entering the password
**Recommended:** No MFA in Stage 2. Plan optional authenticator-app MFA for Admin accounts in Stage 5 hardening. In Stage 2, Admins must **re-enter their password** before changing someone's role or the permission matrix (valid for 15 minutes), as the spec's "optional reauthentication".
**Decision:** ✅ Approved 15 Oct 2026 — recommended default.

<a id="d-16"></a>
### D-16 · One role per user
**Problem:** `user_roles` allows many roles per user, but the spec's rules all assume one.
**Recommended:** Exactly **one role per user in V1**, enforced in the service. The table stays many-to-many so multiple roles can be enabled later without a migration.
**Decision:** ✅ Approved 15 Oct 2026 — recommended default.

<a id="d-17"></a>
### D-17 · Who can be a manager, and deactivating managers
**Recommended:**
- Only an **active** employee whose role is **Manager or Admin** can be chosen as someone's reporting manager. (An Employee-role person with reports would have no way to see them.)
- An employee with direct reports **cannot be deactivated or changed to the Employee role** until their reports are moved to another manager. The screen offers "Move all direct reports to…" in the same step.
- Employees with no manager (top of the tree) are allowed — typically the CEO/Admin.
**Decision:** ✅ Approved 15 Oct 2026 — recommended default.

<a id="d-18"></a>
### D-18 · Employee code
**Recommended:** The form suggests the next code automatically (`EMP-0001`, `EMP-0002`, …). The Admin may change it before saving (to match existing company codes). After creation it can be edited only by an Admin and the change is audited. Codes are never reused.
**Decision:** ✅ Approved 15 Oct 2026 — recommended default.

<a id="d-19"></a>
### D-19 · Sign-in name and password rules
**Recommended:** Sign in with **email only** (not case-sensitive). Passwords: at least **12 characters**, at most 128, no forced symbol/number rules (current NIST guidance), and common passwords from a built-in list are rejected. Old passwords are never shown or emailed.
**Decision:** ✅ Approved 15 Oct 2026 — recommended default.

<a id="d-20"></a>
### D-20 · Split Stage 2 into three checkpoints
**Problem:** Stage 2 is large (about 80 files). Testing it all at once is hard for a beginner.
**Recommended:** Build Stage 2 in three parts, stopping after each for you to test and commit:

| Part | Contents |
|---|---|
| **2A — Sign-in foundation** | Stage 2 tables + seeds, `admin:create`, activate, login/logout, sessions, CSRF, `GET /auth/me`, app layout + navigation, profile, change password, my sessions |
| **2B — Employees** | Employee list/detail/create/edit, manager change with loop protection, status, reporting override, reporting tree, invitation emails, forgot/reset password |
| **2C — Access control and audit** | Permission matrix screen, role changes, audit log screen, admin session management, completing the negative-permission test suite |

**Decision:** ✅ Approved 15 Oct 2026 — recommended default.

<a id="d-21"></a>
### D-21 · Columns added to the spec's table dictionary
**Recommended:** Approve these additions (details in the [database blueprint](../database/schema-blueprint.md)):
- `roles.data_scope` — see D-9.
- `auth_sessions.last_seen_at` — needed for the idle timeout.
- `daily_reports.is_late` and `daily_reports.cutoff_at` — store lateness at submission time so later policy changes don't rewrite history.
- `system_settings` is created in Stage 2 (spec lists it without a stage) so the effective reporting requirement can be shown on the employee screens.

**Decision:** ✅ Approved 15 Oct 2026 — recommended default.

## Later decisions

<a id="people-visibility-2026-12-02"></a>
### 2 Dec 2026 · Who appears where (Task Operations, entity switch, inactive people)
Approved by the product owner on 2 Dec 2026 (all three recommended options). No table or column was added.

1. **Task Operations is for the company's own staff.** People whose only entities are schools (`entities.entity_type = 'SCHOOL'`, today Olive English School) never appear in Tasks, Projects, Daily updates, task reports, the Task Operations home or its reminders and jobs. Someone in both a school and a company stays. Admins always count; HR / Payroll Admins never (they have no Tasks module). People with the Tasks module turned off are left out too. School-only people never get the Tasks module at sign-in, even if it is switched on. One rule for all of it: `taskPeopleSql` / `getTaskScope` in `server/src/services/scope.service.js`.
2. **One global entity switch in Attendance & HR.** It sits in the header (from 1024px) and every attendance, leave, payroll and employee screen follows it. On phones each page keeps its own copy of the same switch. The choice is one value for the whole app, remembered per browser (`client/src/features/hrms/useActiveEntity.js`).
3. **Employees are made inactive, never deleted.** The Employees list has a "Make inactive" / "Reactivate" button on each row. An inactive person appears **only in the Employees module** (list with the status filter, profile, reporting tree). They are not in any other list, picker, count, dashboard, register, approval inbox, reminder, biometric attendance or **new** payroll run. Their history is kept (old tasks, past attendance and payroll runs, audit), and Full & final settlement can still choose them.

The Employees list, its counts and the reporting tree follow the workspace: Task Operations people in Task Operations, and the people of the chosen entity in Attendance & HR (`?workspace=tasks` / `?entityId=` on `/employees`, `/employees/summary`, `/employees/tree`, `/employees/options`).
