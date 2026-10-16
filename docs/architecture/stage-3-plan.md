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

## Who may do what (3A)

| Action | Admin | Manager | Employee |
|---|---|---|---|
| View (`projects.view`) | all | scope rule D-27 | scope rule D-27 |
| Create (`projects.create`) | ✅ | only if granted (D-4); becomes owner | ❌ |
| Edit details (`projects.update`) | ✅ | own projects | ❌ |
| Change owner / project code | ✅ | ❌ | ❌ |
| Archive / restore (`projects.archive`) | ✅ | own projects | ❌ |
| Add / remove members, set Lead (`projects.manage_members`) | ✅ any active employee | own projects, people from their own team only | ❌ |
