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
