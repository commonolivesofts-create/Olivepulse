# Stage 4 plan — Daily reporting and alerts

Source: requirements 5.1 (DAY-001…007), 5.2 (reminder rules, NOT-001…003), 5.3 (workday logic), 4.2 AUTH-004, 6.1, AC-07…AC-10; decisions D-1, D-2, D-3, D-5, D-6, D-11, D-12.

## Split into checkpoints

| Part | Contents | Tables |
|---|---|---|
| **4A — Policy, calendar and my daily report** | Reporting policy settings with change history (DAY-001), the company work calendar (time zone, working weekdays, holidays — D-1), excused days register, which dates are expected (DAY-003, DAY-007, 5.3), Today's report with entries / "no work" / submit (DAY-004, DAY-005), lateness, edit window and revisions (DAY-006, D-3), my history with missing days, home "Today's update" widget | `work_calendars`, `work_calendar_days`, `calendar_holidays`, `daily_reports`, `daily_report_entries`, `daily_report_revisions`, `daily_report_exceptions` |
| **4B — Team oversight** | Team submission monitor (missing / late / excused / submitted, scoped), managers and Admins reading reports in scope, Admin correction after the edit window with a visible reason (D-3), manager and Admin home compliance widgets | — (uses 4A tables) |
| **4C — Notifications** | Background worker (separate process), `job_executions` scheduler lock and idempotency (NOT-001), transactional outbox, in-app inbox with unread count and bell (NOT-002), task events (assigned, reassigned, completed, reopened, due soon, overdue — D-35), missing-report reminder and optional escalation (5.3, D-2, D-5), reminder rules screen | `notification_rules`, `notifications`, `notification_outbox`, `job_executions` |
| **4E — Saved finished days** | Each finished day's result saved by the worker so past compliance never changes with later rule changes (risk R-21); late reports and excuses still update the day; Admin *Recalculate these dates* with preview, reason, password and audit | `daily_compliance_days` |
| **4D — Email** | SMTP settings stored encrypted in the database, never shown again, with a test email (AUTH-004, D-6); email channel with retries and backoff, delivery monitor, configuration health alerts (NOT-003), templates | `notification_deliveries`, `email_settings` |

Each part ends with a test stop and a commit. Missing-report reminders (4C) can only be correct once 4A defines exactly which dates are expected, which is why 4A comes first.

## 4A decisions (✅ confirmed 2026-10-16; D-45 accepted as a known limitation — risk R-21)

All seven tables are in the approved blueprint (tables 21–27); no table or column was added. Policy values are rows in the existing `system_settings` table.

<a id="d-44"></a>
**D-44 · Setting up the work calendar** — nothing is guessed in code (like D-2): no calendar is seeded. The Admin chooses the **time zone, working weekdays and the date reporting starts** once on Administration → Work calendar (the form suggests the browser's time zone and Monday–Friday). Until then, Today's report says "Daily reporting is not set up yet" and the Admin home page shows a reminder.

<a id="d-45"></a>
**D-45 · One calendar, current rules** — V1 has one company calendar (D-1). Changing the time zone, weekdays or holidays applies to every date, including past ones; submitted reports keep the cutoff and lateness stored when they were submitted. An employee's requirement and active status are also taken as they are now. ("As of that date" history is a future enhancement, as spec 3.2 says for managers.) Reports are never expected before the calendar's start date. **Accepted for now as a known limitation ([R-21](risk-log.md)): decide before the Stage 5 reports whether past compliance must be frozen.** → **Changed in 4E:** finished days are saved and keep their rules ([D-70](#d-70)); today's rules apply only to days that are not finished yet, or through an Admin recalculation ([D-73](#d-73)).

<a id="d-46"></a>
**D-46 · Reporting policy (DAY-001)** — Administration → Settings holds: the company default (required or not, from Stage 2), the **daily cutoff time** (optional; empty = not set, so no reminders, D-2), a **grace period** (default 0 minutes), the **edit window** in working days after the work date (default 1 = until the end of the next working day, D-3) and whether **time spent is required** (default optional). Every change is audited and shown as the policy's history.

<a id="d-47"></a>
**D-47 · Which dates are expected (DAY-003, 5.3)** — a date is expected from an employee when it is a working day in the calendar (a working weekday that is not a holiday, or a holiday marked "working day"), the employee is active and **required** to report, the date is not **excused**, and it is on or after both the calendar start date and the employee's joining date (or account creation date). It counts as **missing** only after that day's cutoff plus grace (or after the end of the day when no cutoff is set); before that it is "due today".

<a id="d-48"></a>
**D-48 · What a report contains (DAY-004, DAY-005)** — optional summary, blockers and plan for the next day, plus up to 50 entries. Entry types: **Task** (a task you can see; its project is filled in automatically), **Project work** (a project you can see, no task), **Meeting**, **Support**, **Admin**, **Learning**, **Other**. Each entry needs a description; time spent (0–1440 minutes, at most 1440 per day) is optional unless the policy requires it; a progress note is optional. To submit you need at least one entry **or** tick "No work to report" and write why.

<a id="d-49"></a>
**D-49 · Report dates and lateness** — you can report for any date from the calendar start to today (not the future), also non-working days (optional). A report is **late** when it is first submitted after that day's cutoff plus grace (after the end of the day when no cutoff is set), so backfilled days are marked late (D-3). Lateness and the cutoff used are saved at first submission and never recalculated.

<a id="d-50"></a>
**D-50 · Editing and revisions (DAY-006, D-3)** — drafts can be changed freely. After submitting, you can still edit until the end of the edit window (counted in working days after the work date, in the company time zone); every such edit saves a **revision** with the before and after versions and an optional reason. After the window the report is read-only for you (Admin correction with a reason comes in 4B). Reports are never deleted or un-submitted. Two tabs editing the same report: the second save is refused with "changed elsewhere — reload".

<a id="d-51"></a>
**D-51 · Excused days** — an Admin records for one employee a single date or a date range with a reason (**Leave, Sick, Business trip, Training, Other**) and an optional note; one row per date (dates already excused are skipped). Excused dates are never missing. Removing an excused day is allowed and audited. A Manager can be granted this permission in the matrix; then only for their own team.

<a id="d-52"></a>
**D-52 · Choosing tasks for entries (TSK-006)** — the picker lists tasks **assigned to you** that are open or were completed in the last 14 days; the server accepts any task you can see (D-30). Reporting on a task never changes the task's status — completing a task and reporting work are separate (TSK-006).

**Time zones on MariaDB and MySQL** — all "local date in the company time zone" calculations happen in Node with the built-in `Intl` time-zone data, not in SQL (`CONVERT_TZ` needs time-zone tables that XAMPP's MariaDB does not load by default). Dates are stored as `DATE` (local work date) and instants as UTC `DATETIME(3)`, so both databases behave the same.

## 4B decisions (✅ confirmed 2026-10-16)

No table or column was added; 4B reads the 4A tables. The "expected / missing" rules come from one shared module (`compliance.js`) used by My history, the team views and — in 4C — the reminders (risk R-09).

<a id="d-53"></a>
**D-53 · Who is in the team monitor** — Managers: everyone below them in the reporting tree (direct and indirect). Admins: every active employee. **Never yourself** (your own days are in My history), and inactive people are not listed. Project membership never gives access (D-10, spec 3.2).

<a id="d-54"></a>
**D-54 · Reading other people's reports** — Managers read the **submitted** reports of people in their tree; Admins of everyone. **Drafts stay private**, even from Admins: in the monitor a person with only a draft shows as "Due" or "Missing". Anything else is "not found" (404).

<a id="d-55"></a>
**D-55 · Admin correction (D-3)** — an Admin can correct any submitted report at any time (also after the edit window) and must give a reason. The correction is saved as a revision (before / after, who, why) and shown on the report as "Corrected by an Admin … reason" to the author and everyone who can read it. It never changes the work date, the submission time or the late flag. Task and project entries are checked against what the **author** can see. Managers cannot correct, and the permission cannot be granted to them.

<a id="d-56"></a>
**D-56 · Monitor views** — **One day** (default today): everyone's state for that date, most urgent first (missing, due, late, submitted, excused, optional, day off), with entry count and time spent for submitted reports. **Period** (up to 31 days, default the last 7): counts per person — expected, submitted, late, missing, excused — most missing first. Each person opens their own 30-day list.

<a id="d-57"></a>
**D-57 · Home widget for Managers and Admins** — "Team daily updates": submitted today, still due today, missing today and missing in the last 7 days. Every number opens the monitor with the same filter.

## 4E decisions (✅ confirmed 2026-10-16 — risk R-21)

<a id="d-70"></a>
**D-70 · When a day is saved** — once a day's deadline plus grace has passed (or midnight in the company time zone when no deadline is set), the worker saves one row in `daily_compliance_days` for **every** employee, including inactive people (their days are *Optional*) and people who had not started yet (*Before start*). It runs in every 5-minute round and catches up on missed days after a restart (at most 50,000 rows per round). `worker:once --now` can pretend an earlier time, but never saves a day that has not really finished. Saved: the day kind, required, active, started, the deadline, the result and the linked report. Later changes to the calendar, the policy, someone's requirement or status do **not** change saved days. A **late report** (Missing → Late) or an **excuse added or removed** works the result out again from the saved rules (`source` LATE_REPORT / EXCUSE). Today is never saved.

<a id="d-71"></a>
**D-71 · Days before 4E** — the first worker run saves every finished day since the calendar start with the rules of that moment. Any day saved more than 48 hours after its deadline (the first run, a long worker stop, a new employee with an earlier hiring date) is marked `BACKFILL`, because its rules may already have changed.

<a id="d-72"></a>
**D-72 · Screens** — My history, the team monitor, a person's days, the home widgets and the reminders use the saved rules for saved days and today's rules for the rest; they look the same as before. Admins see what is saved on **Administration → Finished days**.

<a id="d-73"></a>
**D-73 · Recalculate these dates** — Admin only (`daily_reports.recalculate`, never grantable). Choose a range of finished days (at most 366, before today), click *Show what would change* (how many days and people change, from → to, examples; nothing is saved), write a **reason**, then confirm with your **password** — the same confirmation as role changes (D-15), valid for **15 minutes**. The days get today's rules (`source` RECALCULATED). The audit log records the range, the reason, the number of changed days and people, and the changes ("MISSING → NOT_REQUIRED: 9").

<a id="d-74"></a>
**D-74 · Time-travel tests** — `tests/dailyReports.freeze.test.js` saves days, then exempts and deactivates people, adds a holiday and changes the policy and working days, and checks that the past does not move; late reports and excuses still update the right day; the saved result always matches the screens; recalculation changes exactly what the preview said. All on `olivepulse_test`.

## Who may do what (4E)

| Action | Admin | Manager | Employee |
|---|---|---|---|
| See saved days, preview and recalculate (`daily_reports.recalculate`) | ✅ (password confirmation to recalculate) | ❌ (not grantable) | ❌ |

## 4D decisions (✅ confirmed 2026-10-16)

Tables: `email_settings` and `notification_deliveries` exactly as in the blueprint, and **`notification_preferences`** — a new table, **approved by the product owner on 2026-10-16** for NOT-002 personal preferences. Email templates live in the existing `notification_rules.channel_config_json` (no new column). Two rules on existing columns: one email attempt row per notification and attempt number (unique), and CHECK lists for statuses and connection security.

<a id="d-64"></a>
**D-64 · Where emails go** — checked for every email, so a change applies at once (also in the worker): (1) `MAIL_TRANSPORT=memory` (the tests) always wins; (2) otherwise the SMTP server an Admin saved **and switched on** in Administration → Email; (3) otherwise `MAIL_TRANSPORT` from `server/.env` — in development `file`, so emails are only **saved in `server/.mail`** and nothing is sent. This also applies to invitation and password-reset emails.

<a id="d-65"></a>
**D-65 · Which notifications are emailed** — by default: new task, task due soon, task overdue, daily update missing and the manager escalation. Not by default (in the app only): task completed, reopened and comments. Per notification the Admin can switch email on or off and edit its subject and text, or reset them to the default.

<a id="d-66"></a>
**D-66 · Privacy in emails (NOT-003)** — subjects may only use `{{appName}}`; texts may use `{{firstName}}`, `{{link}}`, `{{appName}}` and `{{workDate}}`. Task titles, other people's names, comments and report contents are **never** put in an email — the link opens them after signing in. Each email goes to **one person** (only "To", never a list, never CC/BCC). A fixed footer says why it was sent and links to Email choices.

<a id="d-67"></a>
**D-67 · Personal email choices (NOT-002)** — My account → Email choices: each person can turn off the email of any notification for themselves (default: on). In-app notifications always stay on. An email the Admin switched off for everyone cannot be switched on by a person.

<a id="d-68"></a>
**D-68 · Sending and retries (NOT-003)** — the worker sends the emails (every 30 s). A failed email is tried again after **1, 5, 30 and 120 minutes**; after 5 failed tries it is marked *Gave up*. Every try is logged (Administration → Email → Email log). Emails not sent on purpose are logged as *Not sent* with the reason. Only notifications from the last 48 hours are emailed, so switching email on never sends a backlog. Two workers can never send the same email twice.

<a id="d-69"></a>
**D-69 · Email security and health (AUTH-004)** — the SMTP password is encrypted (AES-256-GCM) with `EMAIL_SECRET_KEY` from `server/.env`, never sent back to the browser, never logged or audited. Saving the email settings needs a **password confirmation** (as D-15). *Send test email* goes to the Admin's **own** address only. System status shows email as *Sending*, *Failing* or *No emails yet* with the last success and failure. When the **last 3 attempts all failed**, every Admin gets an in-app alert (at most once every 6 hours) — not an email, because email is what is broken.

## Who may do what (4D)

| Action | Admin | Manager | Employee |
|---|---|---|---|
| Email server, test email (`email_settings.configure`) | ✅ (password confirmation to save) | ❌ | ❌ |
| Email log (`notifications.view_deliveries`) | ✅ | ❌ | ❌ |
| Email health on System status (`system.view_status`) | ✅ | ❌ | ❌ |
| Email templates (`notifications.configure_rules`) | ✅ | ❌ | ❌ |
| Own email choices (`notifications.view_own`) | ✅ | ✅ | ✅ |

## 4C decisions (✅ confirmed 2026-10-16)

Four blueprint tables are added exactly as listed (`notification_rules`, `notifications`, `notification_outbox`, `job_executions`); no column was added. `notification_rules.grace_minutes` stays unused: the grace period already lives in the reporting policy (D-46), so there is one place to set it. How the worker works and how to test it: [worker guide](../deployment/worker.md).

<a id="d-58"></a>
**D-58 · What creates a notification, and for whom (5.2)** — *New or reassigned task* → the new assignee (not when you give a task to yourself). *Task completed* and *Task reopened* (with the reason) → the creator and the assignee. *New comment* → the creator and the assignee. Never to the person who did it, and only to active people. In-app only in 4C; email comes in 4D. (Comments are added to the 5.2 list because the master prompt lists "mentions/comments" among notifications.)

<a id="d-59"></a>
**D-59 · Task reminders** — *Due soon*: once per task and due time, when an open task is within the lead time (default **24 hours**; a new due time gives a new reminder). *Overdue*: **once a day** (company date) while an open task is past due; optionally also to the assignee's direct manager (off by default). Completed and cancelled tasks never get reminders.

<a id="d-60"></a>
**D-60 · Reminder rules** — Administration → Reminders lets an Admin switch each of the eight notifications on or off and set its timing; every change is audited. While a rule is off, matching events are marked as handled and are **not** sent later when it is switched back on.

<a id="d-61"></a>
**D-61 · Missing daily update and escalation (5.3, D-2, D-5)** — only while a **daily deadline is set**. After the deadline plus grace, each person whose day is *Missing* (same rules as the monitor) gets one reminder per date. The worker looks back two days, so if it was stopped in the evening it still reminds people the next morning. The **escalation** to the person's **direct manager** is off by default; when on, it is sent once per missing date, a set time after the deadline (default 24 h). One escalation level only.

<a id="d-62"></a>
**D-62 · The worker** — a separate program (`npm run worker`). It sends queued events every 30 seconds and checks reminders once per **5-minute slot**, so a reminder can arrive up to 5 minutes after its moment. Job records and sent events are deleted after 30 days; notifications are kept. Several workers can run at once without duplicates. System status shows it as *Running* when it has done a round in the last 15 minutes. `npm run worker:once` (with `--now` in development) is for testing.

<a id="d-63"></a>
**D-63 · Inbox and bell (NOT-002)** — the bell in the top bar shows the unread count, refreshed every minute and on every page change. The inbox lists notifications newest first (20 per page) with an "unread only" filter; opening one marks it read and goes to the task or day; "Mark all as read". Notifications cannot be deleted. Personal notification preferences and email templates come with email in 4D.

## Who may do what (4C)

| Action | Admin | Manager | Employee |
|---|---|---|---|
| Own inbox and bell (`notifications.view_own`) | ✅ | ✅ | ✅ |
| Reminder rules (`notifications.configure_rules`) | ✅ | ❌ | ❌ |
| Worker status on System status (`system.view_status`) | ✅ | ❌ | ❌ |

## Who may do what (4B)

| Action | Admin | Manager | Employee |
|---|---|---|---|
| Team monitor and a person's days (`daily_reports.view_compliance`) | everyone | their tree | ❌ |
| Read others' submitted reports (`daily_reports.view`) | everyone | their tree | ❌ |
| Correct a submitted report (`daily_reports.correct`) | ✅ (reason required) | ❌ (not grantable) | ❌ |

## Who may do what (4A)

| Action | Admin | Manager | Employee |
|---|---|---|---|
| Own reports: draft, submit, edit in window (`daily_reports.submit_own`) | ✅ | ✅ | ✅ |
| Reporting policy (`settings.view` / `settings.configure`) | ✅ | ❌ | ❌ |
| Work calendar (`work_calendar.configure`) | ✅ | ❌ | ❌ |
| Excused days (`daily_reports.manage_exceptions`) | ✅ all | G (own team) | ❌ |
