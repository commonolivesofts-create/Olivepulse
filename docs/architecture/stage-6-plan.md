# Stage 6 plan — Project Leads, sub-projects and attachments

Requested by the product owner on 2026-10-20, after V1 went live on the VPS (Stage 5E). Three features, planned
first and approved with **every recommended option** ("implement all at once … start it", 2026-10-20). Built on the
developer's computer; committed, pushed and deployed only when the product owner says so.

| Feature | Decisions | Tables and columns (approved) |
|---|---|---|
| 1 — A project's Lead assigns its tasks to anyone | D-93 … D-97 | — |
| 2 — Sub-projects | D-98 … D-102 | `projects.parent_project_id` (migration `20261020100000-add-project-parent.js`) |
| 3 — Attachments on tasks and daily reports | D-103 … D-112 | `task_attachments` (blueprint table 20, was P1), `daily_report_attachments` (table 37) — migration `20261020110000-create-attachments.js` |

Seeded data (no new structure): the permissions `tasks.attach` and `daily_reports.attach` (Managers and Employees
by default), and the notification rule `PROJECT_LEAD_ASSIGNED` with its default email — seeder
`20261020100100-lead-attachments-catalog.js`.

## Earlier decisions this changes

| Decision | What changes |
|---|---|
| Spec 3.3 matrix, [D-31](stage-3-plan.md#d-31) | Inside a project they lead, a Lead may give its tasks to any active employee (D-93). Elsewhere the matrix is unchanged. |
| [D-26](stage-3-plan.md#d-26) | Lead is no longer only a label: it gives the rights of D-93 and D-97, so only Admins choose Leads (D-94). |
| [D-33](stage-3-plan.md#d-33) | A Lead's (or an Admin's) choice of someone outside the project adds them as a Member automatically (D-95); others still "add them to the project first". |
| [D-4](open-decisions.md#d-4), [D-25](stage-3-plan.md#d-25) | Leads create sub-projects without `projects.create` (D-98). The owner is always a Lead, so an owner may now add **anyone** as a member, not only their own team (D-93). A sub-project's owner is its parent's owner, so D-25 (owner = Manager or Admin) still holds. |
| [D-10](open-decisions.md#d-10), [D-27](stage-3-plan.md#d-27), [D-30](stage-3-plan.md#d-30) | More people become members, and so see the project's tasks. A parent project's Leads also see its sub-projects and their tasks (D-100). Membership still never opens daily reports (D-107). |
| [D-28](stage-3-plan.md#d-28) | Archiving a project also archives its sub-projects (D-101). |
| [D-58](stage-4-plan.md#d-58), [D-65](stage-4-plan.md#d-65) | A ninth notification, "You are now a project Lead" (D-102). |
| Spec 2.3 (attachments P1), blueprint table 20 (P1), risk R-15, security review "Files: not applicable" | Attachments are brought forward (D-103 … D-112). |
| [D-50](stage-4-plan.md#d-50), [D-55](stage-4-plan.md#d-55) | Adding or removing a file on a submitted report is a revision; an Admin removes someone's file as a correction (D-110). |
| Backups (Stage 5E-8) | The nightly backup also packs the attached files; the restore test checks them (D-111). |

## Feature 1 — Project Leads (✅ confirmed 2026-10-20)

<a id="d-93"></a>
**D-93 · What a Lead may do** — in a project they lead that is **not archived**, a Lead may create tasks for, and
reassign tasks to, **any active employee**, Managers and Admins included. Outside that project the assignment matrix
(spec 3.3) applies as before. A Lead may also add anyone to the project as a Member (owners included, since the owner
is always a Lead). Editing the project's details still needs `projects.update` (Employees do not have it by default),
so an Employee who is a Lead plans tasks and sub-projects but does not rename the project.

<a id="d-94"></a>
**D-94 · Who chooses Leads** — **Admins only** (and, for a sub-project, the Leads of its parent, D-99): making someone
a Lead, making a Lead a Member again, and removing a Lead. The owner becomes and stays a Lead automatically.

<a id="d-95"></a>
**D-95 · Assigning someone outside the project** — the assignee list shows **Team members** (the project's members)
and **All employees** (everyone else) to a Lead or an Admin. Choosing someone from "All employees" says "This person
will be added to the project as a member"; saving adds them as a **Member** in the same step, records it in the audit
log ("Added automatically: a task of this project was given to them") and shows it in the member list and the save
message. They get the usual "new task" notification. As members they see all of the project's tasks (D-10).

<a id="d-96"></a>
**D-96 · No extra notification to the assignee's manager** — the manager already sees the task under Team tasks
(it is assigned to someone in their team).

<a id="d-97"></a>
**D-97 · A Lead counts as the creator of every task in the project** — they may edit, reassign, cancel, approve a
review and reopen it (D-8, D-31), and add files (D-109). An ordinary member keeps read-only access (D-10).

The assignee list is a new shared **PersonPicker**: one real `<select>` with groups, and a search box above it once the
list is longer than 8 people.

## Feature 2 — Sub-projects (✅ confirmed 2026-10-20)

<a id="d-98"></a>
**D-98 · One level** — a sub-project cannot have sub-projects (`400 SUB_PROJECT_DEPTH`). Created by the parent's
**Leads, its owner or an Admin**, without `projects.create`, while the parent is not archived. It gets the next
normal code (PRJ-0012) and shows its parent. The parent cannot be changed later.

<a id="d-99"></a>
**D-99 · Who leads it** — the chosen people (1 to 20, any active employee) become its **Leads**, and so does the
person who creates it (an Admin who is not part of the parent project is not added). Its **owner is the parent's
owner**. The parent's Leads manage the sub-project like its owner (details within the permission matrix, members,
Leads).

<a id="d-100"></a>
**D-100 · Who sees it** — like any project (D-27), plus the **parent's Leads** (and Managers of those Leads), who also
see its tasks. Ordinary members of the parent do not see a sub-project they are not part of.

<a id="d-101"></a>
**D-101 · Archiving** — archiving a project also archives its sub-projects (one audited entry each, "Its parent
project … was archived"). Restoring restores only that project; a sub-project can be restored once its parent is
(`409 PARENT_ARCHIVED`).

<a id="d-102"></a>
**D-102 · "You are now a project Lead"** — a new notification, in the app and by email (email on by default; Admins
can switch it off, people can opt out, D-67). Sent when someone else makes you a Lead: of a new sub-project, by an
Admin on any project, or as the new owner. The email names no project (D-66); the link opens it.

Reports list sub-projects as projects of their own; there are no totals combining a parent with its sub-projects yet.

## Feature 3 — Attachments (✅ confirmed 2026-10-20)

<a id="d-103"></a>
**D-103 · Where** — on **tasks** (in the New task form — uploaded right after the task is created — and on the task
page) and on **daily reports** (the whole report, not one entry; entries are replaced on every save). Not on comments.

<a id="d-104"></a>
**D-104 · Allowed types, checked by content** — PDF, PNG, JPG, WEBP, GIF, DOCX, XLSX, PPTX, TXT, CSV. The server
checks the extension **and** the file's real content (`file-type`), so a program renamed to `.pdf` is refused; text
and CSV must be valid UTF-8 without NUL bytes. Refused: SVG and HTML (scripts in a browser), programs and scripts,
archives, old Office files (macros). Names are cleaned (no folders or reserved characters, at most 200 characters).

<a id="d-105"></a>
**D-105 · Size** — **10 MB per file**, at most **10 files per task** and **5 per daily report**, one file per request,
**60 uploads per person per 15 minutes**. Nginx allows 11 MB only on the two upload addresses.

<a id="d-106"></a>
**D-106 · Storage** — `UPLOAD_DIR`: on the server `/opt/olivepulse/shared/uploads` (outside the web root and the
release folders, so updates and rollbacks keep the files; owner `olivepulse`, mode 700; production refuses to start
without a full path); on the computer `server/.uploads` (tests `.uploads-test`, browser tests `.uploads-e2e`, all
git-ignored). A file is stored under a random 32-character key in a two-character sub-folder, never under its name;
the row keeps the name, type, size and SHA-256.

<a id="d-107"></a>
**D-107 · Who opens files** — **task files: everyone who can see the task** (D-30: the assignee, the creator, their
managers, the project's members including its Lead, Admins). **Report files: like the report** (D-54): the author,
their managers once it is submitted, Admins — never through project membership, so a project's Lead does not see them.

<a id="d-108"></a>
**D-108 · How access is checked** — every download goes through the API with the session and the same check as
opening the task or report; anything else is "not found". No public links. Pictures open in the browser inside a
locked-down sandbox (CSP `sandbox`); **everything else, PDFs included, is downloaded** (browsers cannot show a PDF
inside such a sandbox, and showing it without one was not wanted). Our own content type, `nosniff`, `no-store`.

<a id="d-109"></a>
**D-109 · Who adds and removes** — tasks: whoever may edit the task (D-31, the Lead included), while it is open
(D-32), with `tasks.attach`. Reports: only the author, while they may still edit it (a draft, or inside the edit
window, D-50), with `daily_reports.attach`; a day without a report is saved as a draft first. Removing: the person who
added the file (while they may still work on it), or an **Admin**, who gives a **reason** for someone else's file.

<a id="d-110"></a>
**D-110 · Edits and deletes** — tasks and reports are never deleted, so their files stay. Removing a file hides it at
once (`deleted_at`), shows in the task's activity or the report's changes (file name, and the reason), and the worker
deletes the file itself from disk **30 days later**. Adding or removing a file on a submitted report is a revision
("File added: …"); an Admin's removal is shown as a correction. Uploads and removals are audited, downloads are not.

<a id="d-111"></a>
**D-111 · Backups** — `backup.sh` also makes a **file snapshot** `olivepulse_uploads-<date>-<label>/` after the
database dump (nightly and before every update, kept 14 days). **Changed 2026-10-21 (option A, product owner):** instead
of a full archive each night, a snapshot hard-links the files that were already in the previous snapshot
(`rsync --link-dest`) and copies only new ones — attached files never change — so each file is stored about twice in
total (the live copy and the backups) instead of about 17 times, while every snapshot is still a complete folder to
restore from. `restore-test.sh` checks that every file the restored database still needs is in the snapshot of the
same backup with the same SHA-256 checksum; the weekly download includes the newest snapshot. Proved by
`deploy/tests/backup-sim.sh` (CI).

<a id="d-112"></a>
**D-112 · No virus scanning for now** — the type check, forced downloads and never running files are the protection.
ClamAV can be added later (about 1 GB of memory). Recorded as risk R-28.

## Server changes on deployment day (OlivePulse only)

`deploy.sh` does these itself: creates `/opt/olivepulse/shared/uploads`, adds `UPLOAD_DIR` to `server.env` if it is
missing, installs the API and worker service files from `deploy/systemd/` (write access to the uploads folder) before
the restart. By hand, once, with a check first: the Nginx upload limit for the two upload addresses
([runbook](../deployment/runbook.md#attachments-uploads)).

## Task changes — searchable people fields, several assignees, approval (D-113 to D-131)

Approved by the product owner on 2026-10-22 ("all recommended, including D-120 A", plus the approver reminder D-131).
Built in three separate changes, each tested and committed on its own: **Change 1** (D-113, D-114), **Change 2**
(D-115 to D-118), **Change 3** (D-119 to D-131). The requirements document and the user-guide texts are not changed;
the guide-picture script is kept working, the guide pictures are not retaken. The schema blueprint gets the new
columns when Changes 2 and 3 add them.

### Earlier decisions this changes

| Earlier | Changed by |
|---|---|
| D-8 / D-36 task workflow | Change 3 adds the statuses **Waiting for approval** (`PENDING_APPROVAL`) and **Rejected** (`REJECTED`) with their own moves |
| D-32 closed tasks are read-only | **Rejected** also counts as closed, until it is sent again (D-124) |
| D-30 who sees a task | The chosen approver also sees a task waiting for them (D-128) |
| D-31 and spec 3.3 who assigns | Change 2: several assignees, each checked by the same rules; Change 3: an Employee's task waits for approval |
| D-29 one task number per task | Unchanged: every copy gets its own TSK number |
| D-35, D-58, D-65 notifications | Approval requested, approved, rejected, and the approver reminder (D-126, D-131) |
| D-59 due-date reminders | None while a task waits for approval |
| D-39 board columns | Waiting and rejected tasks are not on the board |
| D-52 tasks in the daily update | Waiting and rejected tasks are not listed |
| D-78 / D-79 reports and CSV | Waiting and rejected tasks don't count; an "Assigned by" column is added (D-125) |
| D-93 what a Lead may do | A Lead's tasks in their own project need no approval (D-119) |
| Stage 6 `PersonPicker` | Replaced by `SearchSelect` (D-113) |

### Change 1 — searchable people fields

<a id="d-113"></a>
**D-113 · `SearchSelect`** (`client/src/components/ui/SearchSelect.jsx`) — a shared dropdown with the **search inside
the list**, following the WAI-ARIA "select-only combobox" pattern. The field is a button with `role="combobox"`;
clicking it, or Enter, Space, Arrow down (or typing a letter, which starts the search with it) opens a panel with a
search box at the top and the options below in their groups ("Team members" / "All employees"). Typing filters at once
(every word must appear in the name or the description; accents are ignored) and empty groups disappear. Arrow up/down
and Home/End move while the typing stays in the search box (`aria-activedescendant`); Enter chooses, Escape closes and
gives the focus back to the field (without closing a surrounding dialog), Tab leaves. Screen readers hear the field
name, the group, "N of M results" and the chosen option. On phones the panel sits across the bottom of the screen with
44px rows; **inside a dialog** it opens in place and the dialog grows (dialogs scroll their own content, so a floating
list would be cut off). Only colour tokens, both themes. `multiple`: an array value, the list stays open, the chosen
ones are listed as pills with a remove button (used by sub-project Leads, and by Change 2).

<a id="d-114"></a>
**D-114 · Where it is used** — every place a person is **picked**: New task (Assignee; later "Assigned by"), Reassign,
Add member, sub-project Leads. The people **filters** above lists and reports stay ordinary selects (they filter, and
they are short). No new tables or columns.

### Change 2 — several assignees, one task each

New column (approved): `tasks.group_task_id` — optional, indexed, a foreign key to the first task of the group (the same
value on every copy, the first included). Works on MariaDB 10.4 and MySQL 8.

<a id="d-115"></a>
**D-115 · Who may pick several people** — anyone allowed to pick one: a Manager (their own team), a Lead (anyone, in
their project), an Admin (anyone). Every person is checked on its own; if one is not allowed, **nothing** is created and
the form names who. Employees still pick only themselves. At most **25 people** per task. The **Assignees** field
starts empty for anyone who may choose others (so choosing someone never also creates a copy for yourself by
mistake); an Employee who may only choose themselves still sees themselves, as before.

<a id="d-116"></a>
**D-116 · Every copy is independent after creating** — its own number, status, history, comments and files. Editing,
reassigning or cancelling one does not change the others.

<a id="d-117"></a>
**D-117 · "Also assigned to…"** — the task page lists the other copies with each person's name and status, but **only
the copies the viewer may see** (D-30), plus "and N more" for the rest. The creator and their managers see every copy.

<a id="d-118"></a>
**D-118 · Files, notifications, members** — files chosen in the form are attached to **each** copy (stored once per
task, so removing one from a copy leaves the others). Every person gets their own "new task" notification. In a project
the creator leads, people outside it become members one by one. In lists and reports each copy counts for its own
person. The form uploads each file once (`POST /tasks/:id/attachments?copies=all`); the server stores it on every copy
the uploader may add files to. Who has finished their copy is shown in "Also assigned to" (each copy with its status);
a separate "copies of this task" list filter was not built: the existing "Created by" filter already lists one row per
person with its status (also people outside the creator's team when they lead the project), which the product owner
confirmed is enough (2026-10-22).

### Change 3 — approval for tasks created by Employees

New columns (approved): `tasks.approver_employee_id` (the person chosen in "Assigned by", optional, foreign key to
`employees`), `tasks.approved_at`, `tasks.approved_by_user_id` (who actually approved: the approver or an Admin). New
status values `PENDING_APPROVAL` and `REJECTED` in the existing status column; the rejection reason goes into the status
history. Data only: the notification rules and one company setting (D-129).

<a id="d-119"></a>
**D-119 · Which tasks need approval** — tasks an **Employee** creates, except in a project they lead (they act as the
Lead there). Managers and Admins never need approval. Existing tasks are unchanged.

<a id="d-120"></a>
**D-120 · Who appears in "Assigned by" (option A)** — the employee's own managers (direct and higher up) plus the Leads
of the project chosen in the form. Admins appear only if the employee has neither.

<a id="d-121"></a>
**D-121 · Who may approve or reject** — the chosen approver, or any Admin (standing in). Nobody else.

<a id="d-122"></a>
**D-122 · Before approval** — the employee cannot start the work (no status buttons, not in the daily-update task list)
but can edit the task (title, details, dates, the approver) and withdraw it (Cancelled). Their list shows "Waiting for
approval".

<a id="d-123"></a>
**D-123 · Approving** — the task moves to **To do**; the task page, lists, reports and CSV show "Assigned by: <approver>".
The employee is notified in the app and by email.

<a id="d-124"></a>
**D-124 · Rejecting** — the task moves to **Rejected** with a required reason and is read-only; the employee is notified
with the reason. They can **edit and send it again** (same or another approver) and it waits again; the history keeps
every round.

<a id="d-125"></a>
**D-125 · Reports** — waiting and rejected tasks don't count; an approved task counts as assigned from the moment it is
approved. Task reports and their CSV get an "Assigned by" column: the approver for approved tasks, the creator for all
others.

<a id="d-126"></a>
**D-126 · Notifications** — "Task waiting for your approval" to the approver; "Task approved" and "Task rejected" to the
employee; each in the app and by email (on by default), switchable by Admins like the other rules.

<a id="d-127"></a>
**D-127 · Where approvers find waiting tasks** — a home-page panel "Waiting for your approval" with a count, a **Waiting
for approval** filter in the task list, and Approve / Reject buttons on the task page.

<a id="d-128"></a>
**D-128 · Visibility** — the approver sees a task waiting for them even when the employee is not in their team. After
the decision normal visibility applies, plus the approver of an approved task.

<a id="d-129"></a>
**D-129 · Company setting** — "Tasks created by Employees need approval", on by default, so an Admin can switch the
feature off without a new version.

<a id="d-130"></a>
**D-130 · Several assignees and approval** — they don't overlap: Employees cannot pick several people (D-115), so a task
waiting for approval always has one person.

<a id="d-131"></a>
**D-131 · Approver reminder** — if a task is still waiting after **2 working days** (the company's working days and
holidays), the approver is reminded **once**, in the app and by email; a rule Admins can switch on or off like the
others.

### How Change 3 is built (notes for later work)

- **Statuses.** `REJECTED` counts as closed (`CLOSED_STATUSES`). `PENDING_APPROVAL` is open in its creator's lists
  (the "Open" filter and the home count), but never overdue or due soon, gets no due-date reminders, is not on the board
  and cannot be chosen in the daily update (`INACTIVE_STATUSES`). Reports and dashboards leave out both
  (`UNREPORTED_STATUSES`, `reportedTaskSql`).
- **Assignment starts with the approval.** A waiting task has no `task_assignment_history` row and sends no "new task"
  notice; approving writes the first assignment row and the move `PENDING_APPROVAL → TODO`. So the reports, which
  read the history, count the task from its approval without special cases (D-125).
- **Moves.** Withdraw = `PENDING_APPROVAL → CANCELLED` by its creator, no reason needed. Approve, reject (reason
  required) and send again are separate routes (`/tasks/:id/approve`, `/reject`, `/resubmit`). A task withdrawn or
  rejected before approval is sent again, never just restored to To do.
- **Who may approve.** The person in `approver_employee_id` or any Admin. A Lead of the task's project who is the
  approver may also edit the task, as Leads may (D-97).
- **"Assigned by"** in lists, reports and CSV: the approver once approved, otherwise the creator.
- **Reminder (D-131).** In the reminder job: tasks waiting 2 working days after they were last sent (the company
  calendar; Monday to Friday until one is set up), once per sending and approver.

<a id="d-132"></a>
**D-132 · "Assigned by: Self" (changes D-119 and D-129; product owner, 2026-10-23)** — an Employee's own task needs
approval only when they say someone gave it to them:
- "Assigned by" has a first option **"Self (no approval needed)"**, chosen by default. With Self the task is an
  ordinary To do task, exactly as before approval existed (assignment history, no notification to anyone). Only
  choosing a manager, a project Lead or (when there is nobody else) an Admin starts the approval (D-120 … D-124).
- **No way back to Self:** once a task was sent for approval (waiting, rejected, or withdrawn before approval),
  changing "Assigned by" or sending it again needs an approver; otherwise the Employee withdraws it. The server refuses
  an empty approver there.
- **The setting (D-129)** now means: on — Employees see "Assigned by" with Self chosen; off — the field is hidden and
  every Employee task is Self. Tasks already waiting still need a decision.
- **"Assigned by" for a Self task** is the employee's own name, in the task page, lists, reports and CSVs.
- `GET /tasks/approver-options` answers `{ available, options }` (was `required`); `approverEmployeeId` on
  `POST /tasks` is optional (none = Self).

## Email report (D-133 to D-141)

Approved by the product owner on 2026-10-23 (D-135 B, D-136 A, D-137 yes, D-138 5 MB, the rest as recommended).

<a id="d-133"></a>
**D-133 · Who sees "Email report"** — on every report tab, next to "Download CSV", for the same people
(`reports.export`); the server checks it again.

<a id="d-134"></a>
**D-134 · Always the downloaded CSV** — `POST /reports/<report>/email` takes the download's query string; the
route table in `reports.routes.js` gives every report its GET (page and CSV) and POST …/email, built by the same
report function, `sortedRows` and `csvFile` — same tab, filters, period, sorting and the sender's scope. Tests
compare the files byte for byte.

<a id="d-135"></a>
**D-135 · Who may receive it (option B)** — Settings → Reports: a list of people (name, email; starts empty, the
Admin adds them) and the domains "Other…" accepts (starts as `olivesofts.com`). Two rows in `system_settings`
(`reports.email_recipients`, `reports.email_allowed_domains`) — no table or column. The server refuses anyone else.

<a id="d-136"></a>
**D-136 · Sent at once (option A)** — with the existing email settings (Admin → Email; development: server/.mail;
tests: memory). Nothing is queued or stored; on failure the dialog shows the reason and the person tries again or
downloads. Not in the email log (that log is for notifications to people with a login).

<a id="d-137"></a>
**D-137 · The email** — subject `OlivePulse: <report> report`; plain text with the report, period, filters in words
(project and people names — allowed for this email only; every other email keeps D-66), rows and sender. The data is
only in the CSV attachment.

<a id="d-138"></a>
**D-138 · 5 MB** — a larger CSV is not emailed: "too large to email … Download the CSV instead."

<a id="d-139"></a>
**D-139 · Rate limit** — an email counts against the same per-person limit as downloads.

<a id="d-140"></a>
**D-140 · Audit** — `REPORT_EMAILED`: report, recipient, filters in words, period, rows, sent or failed. Never the
data. Changes to the list: `REPORT_SETTINGS_CHANGED`.

<a id="d-141"></a>
**D-141 · Whose data** — built with the sender's own access, like the download; the recipient may get rows they
could not open themselves. The dialog says so ("They will see the same rows you see").

## Auto-fill and auto-submit of daily reports (D-142 to D-147)

<a id="d-142"></a>
**D-142 · Times** — two Admin settings: `daily_reporting.autofill_time` (default 19:30) and
`daily_reporting.auto_submit_enabled` (default on). The auto-fill time must be before the deadline. Nothing runs
while no deadline (`cutoff_time`) is set (D-2). Times are in the work calendar's time zone.

<a id="d-143"></a>
**D-143 · Which tasks** — the employee's own tasks that are In progress or In review, Blocked, Completed that day,
or created that day (not before their start date). Never Cancelled, Rejected or Waiting for approval. The latest
"Blocked" reason goes into the Blockers field.

<a id="d-144"></a>
**D-144 · Auto lines** — `daily_report_entries.source` AUTO/MANUAL. A line the employee changes becomes MANUAL.
The fill runs once per report (`daily_reports.auto_filled_at`), keeps every line already written and never adds a
task twice.

<a id="d-145"></a>
**D-145 · Long tasks** — the estimate ÷ working days from start to due date (weekends, holidays and excused days
skipped), remainder on the last day. No estimate, not started, or overdue: time Unknown (null), never 0.
More than 24 h in a day: times are scaled down with a note.

<a id="d-146"></a>
**D-146 · Auto-submit** — at the deadline, a draft with valid content is submitted with
`daily_reports.submit_source = AUTO`, submitted at the deadline, on time. Shown as "Submitted automatically".
Audit: `DAILY_REPORT_AUTO_SUBMITTED` (no actor). Still editable in the edit window.

<a id="d-147"></a>
**D-147 · Missing** — an empty day (no tasks, nothing written), or a draft that fails the submit rules (e.g. time
required but unknown), is not submitted and becomes Missing as before. The job runs before the reminders and the
saving of finished days, and looks back two days, so a stopped worker still submits on time.

<a id="d-148"></a>
**D-148 · Time is always calculated** (replaces the "Unknown" part of D-145, 25 Nov 2026) — each auto line gets a
time, in this order: (1) estimate minus time reported on earlier days, ÷ working days left to the due date;
(2) no estimate (or overdue / used up): the average time per day reported on this task before; (3) otherwise a share
of what is left of a normal workday (`daily_reporting.workday_minutes`, Admin setting, default 480), at least 15
minutes. At the deadline, auto lines still without a time get rule 3, so "time required" no longer blocks the
auto-submit. Lines the employee wrote are never changed.
