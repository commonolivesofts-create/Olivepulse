# Roles, permissions and data scope

Source: requirements Section 3, Section 4 (EMP/AUTH), Section 10.1 and master prompt "Identity, organization and access".

Access is checked in **two layers**, and both must pass:

1. **Action permission** — *may this role do this kind of thing?* e.g. `employees.update`. Checked by middleware before the controller runs.
2. **Data scope** — *on which records?* e.g. only yourself and the people below you. Enforced inside the service/query, so lists, counts, dropdowns, search and exports all use the same filter.

Everything not explicitly allowed is denied.

## Roles

| Role | Code | Default data scope | Summary |
|---|---|---|---|
| Admin | `ADMIN` | `ALL` | Everything: employees, policies, permissions, settings, all work and reports |
| Manager | `MANAGER` | `SELF_AND_DESCENDANTS` | Own record plus direct and indirect reports; permitted projects/tasks; no global security settings |
| Employee | `EMPLOYEE` | `SELF` | Own profile, tasks, daily reports, notifications; projects they are a member of |

Decided ([D-9](open-decisions.md#d-9), [D-16](open-decisions.md#d-16)): each user has **one role in V1**, and the role's default data scope is stored in `roles.data_scope`. The `user_roles` table still allows several roles later.

## Data-scope rules

| Scope | Meaning | How it is computed |
|---|---|---|
| `ALL` | Every record | No filter |
| `SELF_AND_DESCENDANTS` | The user's own employee record plus everyone below them in the reporting tree | Recursive CTE on `employees.manager_employee_id` (works on MariaDB 10.4 and MySQL 8) |
| `SELF` | Only the user's own employee record and records owned by / assigned to them | `employee_id = me` |
| `PROJECT_MEMBER` | Extra access to a project, and to tasks inside it, when the user is in `project_members` | Added on top of the role scope for **project and project-task** resources only ([D-10](open-decisions.md#d-10)) |

Rules that apply everywhere:

- **Current hierarchy wins.** If an employee moves to another manager, visibility follows the new tree immediately; the change is audited (3.2).
- **No loops.** An employee cannot be their own manager, and cannot be given a manager who is one of their own descendants. Checked inside the same transaction as the update.
- **Project membership never opens personal data.** Being in the same project does not let anyone read another employee's daily reports, profile details or unrelated tasks (3.2).
- **Out-of-scope = not found.** Asking for a record outside your scope by ID returns `404 NOT_FOUND`, the same as a record that does not exist.
- **Inactive users** cannot log in, and their sessions are revoked on deactivation (AC-02).

## Task assignment matrix (Section 3.3)

| Actor ↓ / Assignee → | Self | Direct report | Indirect report | Unrelated employee |
|---|---|---|---|---|
| Admin | ✅ | ✅ | ✅ | ✅ |
| Manager | ✅ | ✅ | ✅ | ❌ |
| Employee | ✅ | ❌ | ❌ | ❌ |

Also required: the assignee is active, the task is not closed, and if the task is in a project the assignee is allowed in that project. Reassignment writes `task_assignment_history` and notifies the new assignee.

## Permission catalog

Permission key format: `<resource>.<action>`. Resources are grouped into modules (Section 3.2: modules → resources → permissions). Resource type is one of `PAGE`, `FORM`, `REPORT`, `WIDGET`, `API`, `ACTION`.

Legend: ✅ allowed (within that role's scope) · ❌ denied · **S** = self only · **G** = can be granted by Admin in the permission matrix (off by default)

### Module: Employees (Stage 2)

| Permission | Meaning | Admin | Manager | Employee |
|---|---|---|---|---|
| `employees.view` | List/search/view employees | ✅ all | ✅ self + descendants | S |
| `employees.create` | Create employee + login invitation | ✅ | ❌ (G) | ❌ |
| `employees.update` | Edit employee fields (not manager/status/role) | ✅ | ❌ (G) | ❌ |
| `employees.change_manager` | Change reporting manager | ✅ | ❌ (G) | ❌ |
| `employees.change_status` | Activate / deactivate | ✅ | ❌ | ❌ |
| `employees.set_report_policy` | Set INHERIT / REQUIRED / EXEMPT | ✅ | ❌ (G) | ❌ |
| `employees.resend_invite` | Resend activation link | ✅ | ❌ | ❌ |
| `employees.view_tree` | See the reporting tree | ✅ whole tree | ✅ own subtree | ❌ |
| `profile.update_own` | Edit own safe profile fields (display name, phone) | ✅ | ✅ | ✅ |

Manager editing powers come only from explicit grants, never from visibility (EMP-004).

### Module: Access control and audit (Stage 2)

| Permission | Meaning | Admin | Manager | Employee |
|---|---|---|---|---|
| `access.view` | View roles, resources, permission matrix | ✅ | ❌ | ❌ |
| `access.configure` | Change role permissions | ✅ | ❌ | ❌ |
| `users.change_role` | Change a user's role | ✅ | ❌ | ❌ |
| `users.reset_mfa` | Remove another person's two-step sign-in after a lost phone (5D-1; password confirmation; never your own) | ✅ | ❌ (not grantable) | ❌ |
| `audit.view` | View audit log | ✅ | ❌ | ❌ |
| `sessions.view_own` / `sessions.revoke_own` | Own sessions | ✅ | ✅ | ✅ |
| `sessions.manage` | View/revoke anyone's sessions | ✅ | ❌ | ❌ |
| `system.view_status` | System status page (API and database check) | ✅ | ❌ | ❌ |

Rules enforced by the server (built in 2C):

- **Protected Admin permissions:** `access.view`, `access.configure` and `users.change_role` cannot be removed from the Admin role (lock-out protection, risk R-04).
- **Grantable permissions:** only the cells marked **G** above (plus each role's defaults) can be switched on for Managers; Employee can only have its defaults. Everything else is Admin-only and shown locked in the matrix.
- **Role changes:** not your own role; not the last Admin; only an Admin gives or removes the Admin role (or creates an Admin); a person who manages others cannot become an Employee (D-17).
- **Password confirmation (D-15):** changing permissions or roles needs the password re-entered within the last 15 minutes.
- Every role and permission change is audited with old and new values (AUTH-003).

### Module: Projects (Stage 3)

| Permission | Meaning | Admin | Manager | Employee |
|---|---|---|---|---|
| `projects.view` | View projects | ✅ all | ✅ projects owned by or including anyone in their team, or containing their team's tasks (D-27, D-41) | ✅ projects they own or belong to, or that contain their tasks |
| `projects.create` | Create project | ✅ | ❌ (G) — [D-4](open-decisions.md#d-4) | ❌ |
| `projects.update` | Edit project details (code and owner: Admin only) | ✅ | ✅ if owner | ❌ |
| `projects.archive` | Archive and restore project | ✅ | ✅ if owner | ❌ |
| `projects.manage_members` | Add/remove members | ✅ | ✅ if owner — anyone, since the owner is a Lead (D-93); Leads chosen by Admins only (D-94) | ❌ |

**Project Leads (D-93 … D-97):** in a project they lead (not archived), a Lead — whatever their role — may give its tasks to any active employee (people outside the project become Members), counts as the creator of all its tasks (edit, reassign, cancel, approve, reopen, files) and may add sub-projects (D-98). Only Admins make someone a Lead; for a sub-project also the Leads of its parent (D-99). A parent's Leads see its sub-projects and their tasks (D-100).

### Module: Tasks (Stage 3)

| Permission | Meaning | Admin | Manager | Employee |
|---|---|---|---|---|
| `tasks.view` | View tasks | ✅ all | ✅ created by / assigned to self + descendants; all tasks of projects they belong to (D-10, D-30) | ✅ created by / assigned to self; all tasks of projects they belong to (D-10, D-30) |
| `tasks.create` | Create task | ✅ | ✅ | ✅ (assignee = self) |
| `tasks.update` | Edit task fields (open tasks only, D-32) | ✅ | ✅ creator, assignee or assignee's manager (D-31) | ✅ creator or assignee |
| `tasks.assign` | Choose / change assignee | ✅ anyone | ✅ self + descendants | S |
| `tasks.transition` | Change status (moves per D-8, D-37) | ✅ | ✅ as assignee, creator or manager of the assignee | ✅ as assignee or creator |
| `tasks.comment` | Comment on visible tasks; edit/delete own (Admin: delete any) — D-38 | ✅ | ✅ visible tasks | ✅ visible tasks |
| `tasks.attach` | Add and remove files on tasks (D-109): whoever may edit the task, while it is open; Admins remove anyone's file with a reason | ✅ | ✅ | ✅ |

### Module: Daily reports (Stage 4)

| Permission | Meaning | Admin | Manager | Employee |
|---|---|---|---|---|
| `daily_reports.submit_own` | Draft/submit/edit own report | ✅ | ✅ | ✅ |
| `daily_reports.attach` | Add and remove files on own reports while they may be edited (D-109); others see them like the report (D-54, D-107) | ✅ | ✅ | ✅ |
| `daily_reports.view` | Read others' submitted reports (drafts stay private, D-54) | ✅ all | ✅ descendants | ❌ |
| `daily_reports.correct` | Correct a submitted report with a visible reason (D-55) | ✅ | ❌ (not grantable) | ❌ |
| `daily_reports.recalculate` | Recalculate saved past days with today's rules (D-73; password confirmation, 15 minutes) | ✅ | ❌ (not grantable) | ❌ |
| `daily_reports.manage_exceptions` | Excuse work dates (D-51) | ✅ | ❌ (G: own team, never themselves) | ❌ |
| `daily_reports.view_compliance` | Team monitor and a person's days (D-53, D-56) | ✅ all | ✅ descendants | ❌ |

### Module: Notifications (Stage 4)

| Permission | Meaning | Admin | Manager | Employee |
|---|---|---|---|---|
| `notifications.view_own` | Own inbox, mark read, own email choices | ✅ | ✅ | ✅ |
| `notifications.configure_rules` | Reminder rules and email templates | ✅ | ❌ | ❌ |
| `notifications.view_deliveries` | Email log (every send attempt) | ✅ | ❌ | ❌ |

### Module: Reports and analytics (Stage 5)

| Permission | Meaning | Admin | Manager | Employee |
|---|---|---|---|---|
| `reports.view` | Reports (5A: daily submission register, employee work summary) — always within the data scope (D-75) | ✅ all | ✅ self + descendants | ✅ S (only themselves) |
| `reports.export` | CSV download of the same rows (D-79; audited, rate-limited; no XLSX for now, D-88) | ✅ all | ✅ self + descendants | ❌ (G) |

### Module: Administration (Stages 2 and 4)

| Permission | Meaning | Admin | Manager | Employee |
|---|---|---|---|---|
| `settings.view` / `settings.configure` | Company profile, reporting policy | ✅ | ❌ | ❌ |
| `work_calendar.configure` | Workdays, holidays, time zone | ✅ | ❌ | ❌ |
| `email_settings.configure` | SMTP setup (password confirmation to save) and test email to yourself | ✅ | ❌ | ❌ |

### Module: HRMS (Stage 7A)

Module access (spreadsheet row 3): each employee has **Tasks**, **HRMS** or both (`employee_module_access`). No row = Tasks only. When a group is off, every permission of its permission modules is dropped when the session loads, so the API refuses it, not just the menu. Tasks = the `projects`, `tasks` and `daily_reports` modules; HRMS = the `hrms` module. **Admins always have both.**

| Permission | Meaning | Admin | Manager | Employee |
|---|---|---|---|---|
| `hrms.view` | Open HRMS and the HRMS home (only when HRMS is on for the person) | ✅ | ✅ | ✅ |
| `entities.view` | See all entities; group-wide entity selector | ✅ | ❌ (G) | ❌ |
| `entities.manage` | Create/edit entities; assign employees to entities | ✅ | ❌ | ❌ |
| `module_access.manage` | Turn Tasks / HRMS on or off for an employee | ✅ | ❌ | ❌ |

| `shifts.view` / `shifts.manage` | View / create and edit shifts, weekly offs, the default shift (7B) | ✅ | view ✅ | ❌ |
| `shift_assignments.view` / `shift_assignments.manage` | View / assign, end, cancel shifts of people in scope (7B) | ✅ | view ✅, manage ❌ (G) | ❌ |
| `holidays.manage` | Holidays of an entity (7B) | ✅ | ❌ | ❌ |
| `work_schedule.view_own` / `work_schedule.view_team` | Own shift calendar / calendar of people in scope (7B) | ✅ | ✅ | own ✅ |
| `attendance_policies.view` / `attendance_policies.manage` | View statuses and policies, try a policy / create and edit policies and overrides (7C) | ✅ | ❌ (G view) | ❌ |
| `attendance.view_own` / `attendance.view_team` | My attendance / register, month grid and days of people in scope (7D) | ✅ | ✅ | own ✅ |
| `attendance.manage` | Manage Attendance: enter and correct punches, reason required (7D, row 108) | ✅ | ❌ | ❌ |
| `attendance.recalculate` | Calculate an entity's days for a period (7D) | ✅ | ❌ | ❌ |
| `attendance_imports.manage` / `attendance_imports.approve` | Template, upload, submit, history / approve or reject submitted files (7E) | ✅ | ❌ | ❌ |
| `attendance_months.approve` | Approve, lock and reopen attendance months (7F) | ✅ | ❌ | ❌ |
| `attendance_reports.view` | Attendance reports and Excel downloads for people in scope (7F) | ✅ | ✅ | ❌ |
| `leave_setup.view` / `leave_setup.manage` | Leave types and policies / create and edit them (8A) | ✅ | ❌ (G view) | ❌ |
| `leave_balances.view_own` / `leave_balances.view_team` | My leave / balances of people in scope (8A) | ✅ | ✅ | own ✅ |
| `leave_balances.adjust` | Opening balances and manual adjustments with a reason (8A, row 120); posting credits, year end, automatic credits (8B) | ✅ | ❌ | ❌ |
| `leave_requests.apply` | Apply for and cancel own leave, attach files (8C) | ✅ | ✅ | ✅ |
| `leave_requests.view_team` | Leave requests of people in scope (8C) | ✅ | ✅ | ❌ |
| `leave_requests.approve` | Decide the leave of direct reports (8C) | ✅ | ✅ | ❌ |
| `leave_requests.approve_all` | Decide or cancel the leave of anyone in scope — HR (8C) | ✅ | ❌ | ❌ |
| `biometric.view` / `biometric.manage` | Biometric devices, collectors, device IDs / add, change, keys, mapping (9A) | ✅ | ❌ | ❌ |
| `payroll_setup.view` / `payroll_setup.manage` | Salary components and structures / create and edit them (10A) | ✅ | ❌ (G) | ❌ |
| `salaries.view` | Employees' salaries, revisions, holds and payroll profiles — confidential, people in scope only (10A) | ✅ | ❌ (G) | ❌ |
| `salaries.manage` | Propose salaries and revisions, hold / release salary, edit payroll profiles and bank details (10A) | ✅ | ❌ (G) | ❌ |
| `salaries.approve` | Approve or reject proposed salaries — never one's own (10A) | ✅ | ❌ (G) | ❌ |
| `payroll_entries.view` / `payroll_entries.manage` / `payroll_entries.approve` | Penalties, adjustments (incl. TDS import) and loans of people in scope / propose and enter them / approve, reject, reverse — never about oneself (10D) | ✅ | ❌ (G) | ❌ |
| `employee_hr.view_own` | My HR profile; edit my contact and emergency details (11B) | ✅ | ✅ | ✅ |
| `employee_hr.view` / `employee_hr.manage` | HR profiles of people in scope / edit personal details, add employment records (11B) | ✅ | ❌ (G view) | ❌ |
| `employee_documents.view_own` | My documents; upload the types employees may upload (reviewed by HR) (11C) | ✅ | ✅ | ✅ |
| `employee_documents.view` / `employee_documents.manage` | Documents of people in scope and the expiring list / upload, replace, review, remove (11C) | ✅ | ❌ (G view) | ❌ |
| `entity_statutory.view` / `entity_statutory.manage` | Registration and tax references of the entities (private) (11D) | ✅ | ❌ (G view) | ❌ |
| `group_overview.view` | Headcount, present and on leave per entity; payroll totals also need `payroll_runs.view` (11D) | ✅ | ❌ (G) | ❌ |
| `hr_requests.submit_own` | Make my own requests and follow them in My requests (12B) | ✅ | ✅ | ✅ |
| `hr_requests.approve` | Decide the requests waiting for me as an approver or delegate (12B) | ✅ | ✅ | ❌ |
| `hr_requests.view_all` | See the requests of people in scope (12B) | ✅ | ❌ (G) | ❌ |
| `alerts.view` / `alerts.configure` | Operational alerts of my entities and acknowledging them / thresholds and "Check now" (13B) | ✅ | ❌ (G view) | ❌ |
| `request_setup.view` / `request_setup.manage` | Request types and approval steps; manage everyone's delegations (12A) | ✅ | ❌ (G view) | ❌ |
| `approval_delegations.manage_own` | Let someone else decide my approvals for a period (12A) | ✅ | ✅ | ❌ |
| `org_masters.view` / `org_masters.manage` | Organisation lists: locations, departments, designations, employee types, grades, cost centres, employment statuses, document types / create, edit, switch on and off (11A) | ✅ | ❌ (G view) | ❌ |
| `payroll_queries.raise_own` / `payroll_queries.respond` | Ask payroll about my own published month / answer queries of people in scope, never one's own (10G) | ✅ | ✅ / ❌ (G) | ✅ / ❌ |
| `payroll_payments.export_bank` | Make and download the bank payment file (holds account numbers) (10G) | ✅ | ❌ (G) | ❌ |
| `final_settlements.view` / `manage` / `approve` | Full and final settlements of people in scope / work them out / approve, mark paid, cancel — never one's own (10G) | ✅ | ❌ (G) | ❌ |
| `payslips.view_own` | My payroll: my own published months, deductions and payslip PDFs (10F) | ✅ | ✅ | ✅ |
| `payslips.publish` | Publish and withdraw payslips of approved payroll (10F) | ✅ | ❌ (G) | ❌ |
| `payroll_payments.manage` | Record salary as paid / pending / on hold with date and reference (10F) | ✅ | ❌ (G) | ❌ |
| `payroll_runs.approve` / `payroll_runs.export` | Approve, lock and reopen payroll months / download the payroll and deduction register (10E) | ✅ | ❌ (G) | ❌ |
| `payroll_runs.view` / `payroll_runs.process` | Payroll months, readiness and calculated pay of people in scope / create months and calculate or recalculate drafts (10C) | ✅ | ❌ (G) | ❌ |

Entity scope: without `entities.view`, a person works only in the entities they are assigned to today; any other entity id answers 404.

## What gets audited

Every one of these writes an `audit_logs` row with actor, old value, new value, reason (if given) and request ID:

login success/failure, logout, password change/reset, session revocation, employee create/update/deactivate/reactivate, manager change, reporting-policy change, role change, permission change, invite sent/resent, account activated — and from later stages: project/task changes, daily-report submissions/corrections/exceptions, settings changes; HRMS: `ENTITY_CREATED`, `ENTITY_UPDATED`, `MODULE_ACCESS_CHANGED`, `ENTITY_ASSIGNMENT_ADDED`, `ENTITY_ASSIGNMENT_ENDED`, `SHIFT_CREATED`, `SHIFT_UPDATED`, `DEFAULT_SHIFT_CHANGED`, `SHIFT_ASSIGNED`, `SHIFT_ASSIGNMENT_ENDED`, `SHIFT_ASSIGNMENT_CANCELLED`, `HOLIDAY_ADDED`, `HOLIDAY_UPDATED`, `HOLIDAY_REMOVED`, `ATTENDANCE_POLICY_CREATED`, `ATTENDANCE_POLICY_UPDATED`, `ATTENDANCE_ENTERED`, `ATTENDANCE_CORRECTED`, `ATTENDANCE_RECALCULATED` `ATTENDANCE_IMPORT_UPLOADED`, `ATTENDANCE_IMPORT_SUBMITTED`, `ATTENDANCE_IMPORT_APPROVED`, `ATTENDANCE_IMPORT_REJECTED`, `ATTENDANCE_MONTH_APPROVED`, `ATTENDANCE_MONTH_LOCKED`, `ATTENDANCE_MONTH_REOPENED`, `LEAVE_TYPE_CREATED`, `LEAVE_TYPE_UPDATED`, `LEAVE_POLICY_CREATED`, `LEAVE_POLICY_UPDATED`, `LEAVE_OPENING_SET`, `LEAVE_BALANCE_ADJUSTED`, `LEAVE_CREDITS_POSTED`, `LEAVE_YEAR_END_POSTED`, `LEAVE_APPLIED`, `LEAVE_APPROVED`, `LEAVE_REJECTED`, `LEAVE_CANCELLED`, `LEAVE_FILE_ADDED`, `LEAVE_FILE_REMOVED`, `COLLECTOR_CREATED`, `COLLECTOR_UPDATED`, `COLLECTOR_KEY_ROTATED`, `COLLECTOR_REVOKED`, `DEVICE_CREATED`, `DEVICE_UPDATED`, `DEVICE_GO_LIVE_CHANGED`, `BIOMETRIC_ID_MAPPED`, `BIOMETRIC_ID_ENDED`, `RECOVERY_REQUESTED` (plus the per-day history in `attendance_day_revisions`).

Audit rows are append-only: no update or delete endpoint exists, and FKs never cascade-delete them.

## HRMS staff roles (Stage 15A, row 184)

Two more roles, set by an Admin (Access → a person's role) like the others:

| Role | Data | What they get | Never |
|---|---|---|---|
| **HR Admin** | everyone (company-wide) | an employee's own rights plus: employees, entities and module access, organisation masters, HR profiles and documents, shifts, holidays, attendance (including corrections, months, imports, reports, raw punches), leave, requests and request setup, alerts (view), group overview, statutory profile (view) | payroll and salaries; Tasks, Projects, Daily updates, task reports; access, users' roles, settings, system, audit log, email |
| **Payroll Admin** | everyone (company-wide) | an employee's own rights plus: payroll setup, salaries, payroll months, entries, payslips, payments, queries, final settlements, statutory profile; reading employees, HR profiles, attendance and leave; alerts (view), group overview | HR masters and attendance changes; Tasks, Projects, Daily updates; security and system settings |

- Their HRMS is always on and Tasks always off (their data is company-wide, so Tasks would show everyone's work).
- The permission matrix may add or remove any HRMS permission for them, never a security or system one.
- They are not reporting managers and are not in the "any Admin" approval step; give them approval work through a named approval step or a delegation.

## Split rights (Stage 15A, row 186)

| Permission | Before | Now |
|---|---|---|
| `attendance_months.reopen` | part of `attendance_months.approve` | its own right; everyone who could approve could reopen and still can |
| `biometric.view_raw` | part of `biometric.view` | its own right for raw punches and their reprocessing; everyone who had `biometric.view` keeps it |
