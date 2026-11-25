# Site map and page list

Source: requirements Section 7.1 (navigation and forms inventory), 6.1 (dashboards), 11 (user flows).

Every page lives in `client/src/features/<feature>/` and has loading, empty and error states. Pages hidden by permission are also blocked by the API — the menu is convenience, not security.

## Navigation structure

```mermaid
flowchart TB
  Public["Public pages<br/>(signed out)"] --> Login["/login"]
  Public --> Activate["/activate"]
  Public --> Forgot["/forgot-password"]
  Public --> Reset["/reset-password"]

  App["App shell<br/>(signed in: floating top bar)"] --> Home["Home /"]
  App --> Emp["Employees"]
  App --> Prj["Projects"]
  App --> Tsk["Tasks"]
  App --> Day["Daily Updates"]
  App --> Ana["Analytics"]
  App --> Ntf["Notifications"]
  App --> Adm["Administration"]
  App --> Me["My account"]
```

Top bar menu (Stage 5G part 2, HRMS groups since Stages 7–8): Home · Work (Tasks, Daily updates, Projects) · People (Employees, Reporting tree) · HRMS (HRMS home, Shift calendar, Shifts, Shift assignments, Holidays, Entities) · Attendance (My attendance, Attendance, Attendance month, Attendance import, Month approval, Attendance reports, Attendance processing, Attendance policies) · Leave (My leave, Leave approvals, Leave calendar, Leave reports, Leave balances, Leave setup) · Reports · Admin. Each person sees only the items their permissions and module access allow; HRMS, Attendance and Leave disappear for people without HRMS. Then search (Ctrl K), the theme switch, the notification bell and the avatar menu (My account pages, Sign out). Below 1024px a menu button opens the same groups full screen. Earlier stages used a sidebar.

## Page list

Access: **A** Admin · **M** Manager (own + descendants) · **E** Employee (self) · **All** = any signed-in user. "Perm" is the permission key from [roles-and-access.md](roles-and-access.md).

### Public (signed out) — Stage 2 (✅ built in 2A + 2B)

| Page | URL | Purpose |
|---|---|---|
| Sign in | `/login` | Email + password; generic error message (no hint whether the email exists) |
| Activate account | `/activate?token=…` | New employee sets their password from the invitation link |
| Forgot password | `/forgot-password` | Request a reset link; always shows the same confirmation |
| Reset password | `/reset-password?token=…` | Set a new password from the link |
| Not found | `*` | 404 page (exists from Stage 1) |

### Home — dashboards

| Page | URL | Access | Perm | Stage |
|---|---|---|---|---|
| Admin dashboard | `/` | A | `reports.view` | ✅ 5C |
| Manager dashboard | `/` | M | `reports.view` | ✅ 5C |
| My dashboard | `/` | E | — (report blocks with `reports.view`) | ✅ 5C |

One URL; the content depends on the role. What the Stage 2 "shell" contains is [D-11](open-decisions.md#d-11).

### Reports — Stage 5 (✅ 5A: register and work summary; ✅ 5B: task, project, team and activity reports)

| Page | URL | Access | Perm |
|---|---|---|---|
| Daily submission register (counts per person) | `/reports/daily-compliance` | A, M, E (own) | `reports.view` |
| The days behind a register number | `/reports/daily-compliance/days` | A, M, E (own) | `reports.view` |
| Employee work summary | `/reports/employees` | A, M, E (own) | `reports.view` |
| Tasks behind a summary number | `/reports/employees/:id/tasks?kind=…` | A, M, E (own) | `reports.view` |
| Daily updates with blockers | `/reports/employees/:id/blockers` | A, M, E (own) | `reports.view` |
| Task performance (also the drill-down for project and capacity numbers) | `/reports/tasks` | A, M, E (visible tasks) | `reports.view` |
| Project progress | `/reports/projects` | A, M, E (visible projects) | `reports.view` |
| Team capacity signal | `/reports/team-capacity` | A, M, E (own) | `reports.view` |
| Activity (audit log as a report, with CSV) | `/reports/activity` | A | `audit.view` |

Filters live in the URL, so every drill-down link and bookmark keeps the period and people. *Download CSV* (with `reports.export`) downloads the rows of the page you are on.

### Employees — Stage 2 (✅ built in 2B)

| Page | URL | Access | Perm |
|---|---|---|---|
| Employee list (search, filter by status/manager/role, pagination) | `/employees` | A, M | `employees.view` |
| New employee (profile, manager, role, daily-report override, sends invitation) | `/employees/new` | A | `employees.create` |
| Employee detail (profile, manager chain, direct reports, account status, effective reporting requirement, audit history) | `/employees/:id` | A, M | `employees.view` |
| Edit employee | `/employees/:id/edit` | A (M if granted) | `employees.update` |
| Reporting tree | `/employees/tree` | A (whole), M (own subtree) | `employees.view_tree` |

Reporting-requirement controls (INHERIT / REQUIRED / EXEMPT with the effective result) appear on New, Edit and Detail.

### Projects — Stage 3 (✅ list, new, detail, edit and members built in 3A; project tasks, counts and recent updates in 3C)

| Page | URL | Access | Perm |
|---|---|---|---|
| Project list | `/projects` | A, M, E (scoped) | `projects.view` |
| New project | `/projects/new` | A (M if granted) | `projects.create` |
| Project detail (overview, counts, recent updates) | `/projects/:id` | scoped | `projects.view` |
| Edit project | `/projects/:id/edit` | A, owner | `projects.update` |
| Members | `/projects/:id/members` | scoped (edit: A, owner) | `projects.manage_members` |
| Project tasks | `/projects/:id/tasks` | scoped | `tasks.view` |

### Tasks — Stage 3 (✅ lists, new, detail and edit built in 3B; board and comments in 3C)

| Page | URL | Access | Perm |
|---|---|---|---|
| All authorized tasks | `/tasks` | A, M | `tasks.view` |
| My tasks | `/tasks/mine` | All | `tasks.view` |
| Team tasks | `/tasks/team` | A, M | `tasks.view` |
| Board (columns by status) | `/tasks/board` | All (scoped) | `tasks.view` |
| New task (optional project; assignee limited by matrix) | `/tasks/new` | All | `tasks.create` |
| Task detail (activity, comments, history, attachments P1) | `/tasks/:id` | scoped | `tasks.view` |
| Edit task | `/tasks/:id/edit` | scoped | `tasks.update` |

### Daily Updates — Stage 4 (✅ today / any day, history, report detail and excused days built in 4A; team monitor, person days and correction in 4B)

| Page | URL | Access | Perm |
|---|---|---|---|
| Today's report (draft, entries, submit, "no work" option) | `/daily-updates/today` | All | `daily_reports.submit_own` |
| Report for an earlier day (backfill, marked late) | `/daily-updates/day/:date` | All | `daily_reports.submit_own` |
| My history | `/daily-updates/history` | All | `daily_reports.submit_own` |
| Report detail (with revisions) | `/daily-updates/:id` | own; A, M scoped | `daily_reports.view` |
| Team submission monitor, one day (missing / late / excused) | `/daily-updates/team` | A, M | `daily_reports.view_compliance` |
| Team monitor, period (counts per person) | `/daily-updates/team/period` | A, M | `daily_reports.view_compliance` |
| One person's days | `/daily-updates/people/:employeeId` | A, M (scoped) | `daily_reports.view_compliance` |
| Correct a report (reason required) | `/daily-updates/:id/correct` | A | `daily_reports.correct` |
| Exception register (excused days) | `/daily-updates/exceptions` | A | `daily_reports.manage_exceptions` |

### Analytics — Stage 5

| Page | URL | Access | Perm |
|---|---|---|---|
| Employee work summary | `/analytics/employees` | A, M | `reports.view` |
| Task performance | `/analytics/tasks` | A, M | `reports.view` |
| Project progress | `/analytics/projects` | A, M | `reports.view` |
| Team capacity | `/analytics/team` | A, M | `reports.view` |
| Daily compliance register | `/analytics/daily-compliance` | A, M | `reports.view` |
| Date-wise / monthly report | `/analytics/periods` | A, M | `reports.view` |

All analytics pages share the date presets (Today, This Week, This Month, Last Month, Custom) and export to CSV with `reports.export`.

### Notifications — Stage 4 (✅ inbox, bell and rules in 4C; email log, templates and email choices in 4D)

| Page | URL | Access | Perm |
|---|---|---|---|
| My notifications | `/notifications` | All | `notifications.view_own` |
| Rules and email templates | `/admin/notifications/rules` | A | `notifications.configure_rules` |
| My email choices | `/me/notifications` | All | `notifications.view_own` |
| Email log (delivery monitor) | `/admin/notifications/deliveries` | A | `notifications.view_deliveries` |

### Administration

| Page | URL | Access | Perm | Stage |
|---|---|---|---|---|
| Permission matrix (roles × resources × actions) | `/admin/permissions` | A | `access.view` / `access.configure` | 2 ✅ |
| Audit log | `/admin/audit` | A | `audit.view` | 2 ✅ |
| Session management (all users) | `/admin/sessions` | A | `sessions.manage` | 2 ✅ |
| System status (API + database) | `/system/status` | A | `system.view_status` | 2 ✅ |
| Company settings and reporting policy | `/admin/settings` | A | `settings.view` / `settings.configure` | 4 ✅ |
| Work calendar (workdays, holidays, time zone) | `/admin/work-calendar` | A | `work_calendar.configure` | 4 ✅ |
| Finished days (saved results, recalculate) | `/admin/finished-days` | A | `daily_reports.recalculate` | 4E ✅ |
| Mail setup + test email | `/admin/email` | A | `email_settings.configure` | 4 ✅ |

### My account — Stage 2

| Page | URL | Access | Perm |
|---|---|---|---|
| My profile (safe fields only) | `/me/profile` | All | `profile.update_own` |
| Change password | `/me/password` | All | — |
| Two-step sign-in (authenticator app, recovery codes) | `/me/two-step` | A (optional, D-90) | — |
| My sessions (sign out other devices) | `/me/sessions` | All | `sessions.view_own` |
| Preferences (notification preferences) | `/me/preferences` | All | — (Stage 4) |
