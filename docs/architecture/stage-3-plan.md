# Stage 3 plan — Projects and tasks

Source: requirements 4.3 (PRJ-001…004), 4.4 (TSK-001…006), 3.3 (assignment matrix), 11.2, AC-03…AC-06; decisions D-4, D-8, D-10.

## Split into checkpoints

| Part | Contents | Tables |
|---|---|---|
| **3A — Projects** | Project list / detail / create / edit, owner, status and priority, archive and restore (no delete, PRJ-004), project members with Lead/Member roles, scoped visibility, permissions seed, audit and history | `projects`, `project_members` |
| **3B — Tasks** | Task create (standalone or from a project, TSK-002), edit with `row_version`, assignment matrix (3.3, AC-04), status workflow (D-8) with status and assignment history, My tasks / Team tasks / All tasks lists with filters (TSK-005), task detail | `tasks`, `task_status_history`, `task_assignment_history` |
| **3C — Collaboration and views** | Comments, activity stream, board view, project task list with open/completed counts and due workload (PRJ-003), home-page task widgets, manager visibility extended to "projects containing their team's tasks" | `task_comments` (`task_attachments` is P1, later) |

Each part ends with a test stop and a commit, as in Stage 2.

## 3A decisions (✅ confirmed 2026-10-16)

The spec leaves these points open. They follow the patterns already approved for employees (D-17, D-18).

<a id="d-22"></a>
**D-22 · Project code** — suggested automatically as `PRJ-0001`, `PRJ-0002`, … and editable when creating; afterwards only an Admin can change it (audited). Codes are never reused.

<a id="d-23"></a>
**D-23 · Project status** — `PLANNED`, `ACTIVE`, `ON_HOLD`, `COMPLETED`, `CANCELLED`. **Archive is separate** (`archived_at`): an archived project is read-only and hidden from the default list; it can be restored.

<a id="d-24"></a>
**D-24 · Priority** — `LOW`, `MEDIUM`, `HIGH`, `CRITICAL` (tasks in 3B will use the same scale).

<a id="d-25"></a>
**D-25 · Owner** — must be an active **Manager or Admin**. The owner is always a member (as Lead). A Manager who creates a project (only if granted `projects.create`, D-4) becomes its owner; only an Admin can hand a project to another owner.

<a id="d-26"></a>
**D-26 · Member roles** — `LEAD` and `MEMBER`. In V1 the role is informational (shown on the project); editing rights come from being the owner or an Admin, not from being Lead.

<a id="d-27"></a>
**D-27 · Who sees a project** — Admin: all. Everyone else: projects **owned by or including anyone in their scope** — so an Employee sees projects they are a member of, and a Manager sees projects that they or anyone in their team owns or belongs to. Membership never opens anyone's profile or daily reports (D-10, ACC-06).

<a id="d-28"></a>
**D-28 · No deleting projects** — archive only. PRJ-004 forbids deleting projects with tasks; never deleting keeps history simple and safe.

## 3B decisions (✅ confirmed 2026-10-16)

The spec and D-8 leave these points open. All tables and columns used are in the approved blueprint (tables 16–18); nothing was added.

<a id="d-29"></a>
**D-29 · Task number** — `TSK-0001`, `TSK-0002`, … made from the record's ID, so two people creating tasks at the same moment never get the same number. Not editable, never reused.

<a id="d-30"></a>
**D-30 · Who sees a task** — Admin: all. Everyone else: tasks **assigned to or created by anyone in their scope**, plus **every task of a project they are a member of** (D-10; read-only unless they are related to the task). Out-of-scope IDs → 404.

<a id="d-31"></a>
**D-31 · Who edits and reassigns** — editing details: Admin, the creator, the assignee, or the assignee's manager (direct or indirect). Reassigning: the same people with `tasks.assign`; the new assignee must fit the assignment matrix (3.3). New tasks always start as **To do**.

<a id="d-32"></a>
**D-32 · Closed tasks are read-only** — Completed and Cancelled tasks cannot be edited or reassigned (`409 TASK_CLOSED`); they can only be reopened or restored (D-8).

<a id="d-33"></a>
**D-33 · Project link** — a task can be linked to a project you can see that is **not archived**, and its assignee must be a **member of that project** ("add them to the project first"). Moving or detaching a task is an edit, saved in its history with project names. Archiving a project does **not** freeze its tasks; it only stops new tasks being added to it.

<a id="d-34"></a>
**D-34 · Due date and time** — the form asks for a due date and an optional time in the user's own time zone; no time means **end of that day (23:59)**. Overdue = the due time has passed and the task is not completed or cancelled. (A company time zone comes with the Stage 4 work calendar.)

<a id="d-35"></a>
**D-35 · Assignment notifications** — 3B saves every assignment in `task_assignment_history`. **Sending** the "you have a new task" notification starts in Stage 4, where the notification tables and worker are built.

<a id="d-36"></a>
**D-36 · Cancelling a task that has started** — ✅ decided 16 Oct 2026: the **creator, the assignee's manager and Admins** may cancel a task that is In progress, Blocked or In review (the assignee alone may not). A **reason is required** for every cancellation and is shown in the Activity list. D-8 is updated to match.

<a id="d-37"></a>
**D-37 · "Manager in scope" in D-8** — means the assignee's manager (direct or indirect), **never the assignee themself**. A Manager working on their own task cannot approve their own review; the task's creator, their own manager or an Admin does.

**Concurrent edits** — every change (edit, reassign, status) sends the `row_version` the person loaded. If someone else changed the task in between, the save is refused with "Someone else changed this task … Reload" (`409 TASK_CHANGED`), as the blueprint requires.

## Who may do what (3B)

| Action | Admin | Manager | Employee |
|---|---|---|---|
| See (`tasks.view`) | all | D-30 (team + created + own projects) | D-30 (own + created + own projects) |
| Create (`tasks.create`) | ✅ for anyone | ✅ for self and team | ✅ for self only (AC-04) |
| Edit (`tasks.update`) | ✅ | creator / assignee / assignee's manager | creator / assignee |
| Reassign (`tasks.assign`) | ✅ anyone | to self and team | — (self only) |
| Change status (`tasks.transition`) | ✅ | D-8 as assignee, creator or manager | D-8 as assignee or creator |

## Who may do what (3A)

| Action | Admin | Manager | Employee |
|---|---|---|---|
| View (`projects.view`) | all | scope rule D-27 | scope rule D-27 |
| Create (`projects.create`) | ✅ | only if granted (D-4); becomes owner | ❌ |
| Edit details (`projects.update`) | ✅ | own projects | ❌ |
| Change owner / project code | ✅ | ❌ | ❌ |
| Archive / restore (`projects.archive`) | ✅ | own projects | ❌ |
| Add / remove members, set Lead (`projects.manage_members`) | ✅ any active employee | own projects, people from their own team only | ❌ |
