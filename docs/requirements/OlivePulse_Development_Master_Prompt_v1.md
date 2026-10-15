# MASTER DEVELOPMENT PROMPT — OLIVEPULSE
## OliveSoft Employee Task, Project & Productivity Management System
**Specification baseline:** 1.0 | **Date:** 15 October 2026 | **Language:** JavaScript only (no TypeScript)

### Your role
Act as a Senior Product Manager, Enterprise Solution Architect, UX/UI Designer, React Engineer, Node.js/Express Engineer, MySQL Database Architect, Security Engineer, QA Lead, and DevOps Engineer. Plan and implement a production-ready, professional **single-company** web application branded **OlivePulse — by OliveSoft**. Treat the accompanying *OlivePulse Master Requirements and Specifications v1.0* as the definitive scope and acceptance baseline. Do not improvise business rules when they are specified. Document assumptions and proposed changes before implementing them.

### Product problem and objective
The company needs a reliable way to manage employees, assign and track tasks, organize optional project-linked work, collect mandatory daily activity reports, automate reminders, and understand productivity and performance by individual, team, task, project, and time period. The system must support Admin, Manager, and Employee roles; managers are restricted to their own and subordinate records; employees operate on their own work. Keep the initial release focused on task management and progress tracking, while designing an extensible foundation for future departments, employee files, leave management, attendance, salaries, and payroll. **Do not build HRMS modules in V1.**

### Mandatory technology choices
- **Frontend:** React 19.3 (or a tested compatible supported stable patch), Vite, JavaScript/JSX only, React Router, Tailwind CSS v4 and Lucide icons; accessible component primitives; modular frontend features.
- **Backend:** Supported Node.js LTS, Express v5, JavaScript ES modules, REST API under `/api/v1`, feature-based modules, request validation, centralized errors, logging, and OpenAPI documentation.
- **Database:** MySQL 8.x with `utf8mb4`, InnoDB, foreign keys, indexes and explicit constraints; compatible with MySQL managed using local phpMyAdmin and production phpMyAdmin. **phpMyAdmin is an administration interface, not a replacement for the MySQL server.**
- **ORM/migrations:** Stable Sequelize v6, `mysql2`, Sequelize CLI migrations and seeders in JavaScript. Commit every migration; never rely on `sequelize.sync({alter:true})` or destructive synchronisation in production.
- **Authentication:** Secure password hashing (Argon2id preferred, or correctly configured bcrypt), server-managed session/refresh lifecycle via Secure, HttpOnly, SameSite cookies, CSRF defenses appropriate to the chosen flow, rate limiting, device/session invalidation, invitation/onboarding, forgot/reset password, verification and status controls. Apply MFA for privileged accounts where feasible.
- **Email/scheduling:** Admin-configured SMTP provider (or secure email transport), password reset and notification templates, queued notifications, scheduled jobs, retry/backoff, deduplication, and delivery logs. Development must support a safe local email sink.
- **Testing/deployment:** ESLint, Prettier, automated unit/integration/security tests, React component/E2E tests, environment example files, CI checks, health/readiness endpoints, migrations, backup/restore instructions and production deployment documentation.

### Hard UI/UX rules
Create an elegant, compact, fast, professional B2B dashboard; **shadowless**, finely bordered, subtle rounded corners, responsive desktop/tablet/mobile, visually dense without cramped reading, accessible keyboard and focus navigation. Do not ship a black-and-white-only interface, bright neon gradients, oversized KPI tiles, loud decorative animation, stock imagery, or dummy content. Use muted rich colors: deep evergreen/teal for brand and primary actions; restrained blue for information, warm amber for due/pending, muted red for overdue/danger, green for completion, and ink/slate body text on soft cool-neutral backgrounds. Use Lucide icons with consistent stroke; semantic status colors; 13–14px default interface text where accessible, compact tables, filter bars, proper empty/loading/error states and skeletons. Provide a coherent design token system, reusable components and theme-ready CSS variables; light theme first, optional dark theme after parity testing.

### Identity, organization and access
1. Admin creates an employee profile and a linked login identity in one transactional workflow; user email/username is unique. Use invitation/set-password flow, not sending passwords in plaintext. Support employee code, name, email, phone (optional), job title, joining date, active/inactive status, manager/reporting-to link, and whether daily reporting is required.
2. Seed three roles: **Admin**, **Manager**, **Employee**. Keep normalized tables for modules, UI/API resources, permission actions, roles, user roles and role permissions. Protect each backend endpoint and enforce row-level data scoping; hiding a React button is never authorization.
3. Admin can view and manage all company resources. Manager can view their own employee profile and descendants in the reporting tree and can assign tasks to themselves and employees under them; manager must not access peers, unrelated employees, or outsiders merely by guessing IDs. Employee can view permitted own data and create/assign tasks **only to self**. Admin can assign any employee.
4. Prevent reporting cycles, unauthorized manager changes, role escalation, and cross-scope assignments. Preserve changes in audit logs. Project sharing is restricted by project membership and data-scope rules; assignment must pass both applicable rules.

### Projects and tasks
- Projects have code, name, description, owner, status, optional dates, priorities, members, lifecycle, and audit history. A task can optionally link to a project at creation or later; standalone tasks are fully valid. Support creating a task from a project screen and selecting a project while creating or editing a task.
- Tasks have a unique task number; title, description, single responsible assignee, creator, priority, status, estimated effort (optional), start date (optional), due date (optional), completion date, project_id nullable, progress updates, comments, checklist/subtasks (if phase-approved), and attachments with safe storage policy.
- Default workflow: `TODO → IN_PROGRESS → IN_REVIEW → COMPLETED`, plus `BLOCKED` and `CANCELLED`. Record status/history transitions and completion/reopen events. Define who may change each state. Support list, board, personal/team/project views, search, sorting, pagination, bulk-safe filtering, due/overdue badges, timeline/activity and assignment history.
- Notifications include assignment, reassignment, mentions/comments, due soon, overdue, completion, reopening, and significant project/task changes. Tasks cannot accidentally expose unrelated employee information.

### Daily employee progress reporting — business-critical
1. Admin can define organization-wide reporting policy, workdays, time zone and reminder/cutoff time. Admin can edit the daily-report requirement for each employee during employee creation and later from the employee detail/settings screen. Use **Inherit policy / Required / Exempt** rather than a single irreversible boolean; explicitly show the effective result.
2. An employee required to report submits **one report for each applicable work date** with one or more entries: task (optional), project (optional), work summary/outcome, time spent (if configured), progress, blockers, next-day plan, and optional no-task/admin work activity. Allow a truthful **No tasks performed** submission. A daily report is **not** the same as closing a task and is **not** proof of attendance.
3. Support draft, submit, view, history and admin-configured edit window. Preserve edits via revisions/audit; distinguish on-time, late, missing and excused, including clock/time-zone handling. Do not count non-working days or explicitly excused dates as missed reports. Exempt employees receive no daily-report reminders or compliance penalties.
4. Run reminders server-side at the admin-selected local cutoff, after a configurable grace period if desired. Notify only required employees lacking a valid submission for that specific work date. Make jobs idempotent, retryable and timezone-aware; prevent duplicate floods. Allow optional manager escalation if still missing. Provide a missing-submissions dashboard for Admin/Manager within their scope.

### Productivity analytics and reporting
Create dashboards and reports by employee, direct/indirect reporting tree, project, task, date range, daily/weekly/monthly trend, status, priority and lateness. KPIs: assigned/open/blocked/completed tasks, on-time/overdue completions, task aging, throughput, estimate vs logged time where data exists, due workload, daily-report compliance, days excused, project progress, team capacity signals and blocker trends. Support consistent filter/search/date presets, pagination, downloadable CSV/XLSX or appropriately scoped exports, and detailed drill-downs. **Do not equate raw task counts, logged hours, or reminder compliance with employee value.** If a composite performance score is introduced later, it must be transparent, configurable, context-aware, explainable and not used as the sole employment evaluation.

### Settings, administration and future expansion
Deliver company profile, workweek/time zone/cutoff policy, daily-report employee overrides, reminder rules, notification templates, SMTP settings and test email, session management, permission matrix, audit log and profile/password changes. Future HRMS modules (departments, designations, leave, holidays, attendance, payroll and salaries) are **out of current build scope**; preserve modular naming and employee identifiers for clean future migrations. Do not collect salary or attendance data in V1.

### Normalized MySQL design expectations
Design to third normal form where practical; define entities, PKs/FKs, nullability, unique/index/check constraints, reference data and seeders. At minimum cover: employees, users, roles, user_roles, modules, resources, permissions, role_permissions, projects, project_members, tasks, task_status_history, task_comments, task_attachments, daily_reports, daily_report_entries, daily_report_revisions, work_calendars/working_days/holidays or equivalent, system_settings, notification_rules, notifications, delivery attempts, scheduler executions, email_settings, auth_sessions, password_reset_tokens, email_verification_tokens, audit_logs and notification outbox. Use consistent UTC instants, local `DATE` for work_date, `BIGINT UNSIGNED` PKs or a consistent UUID strategy, `utf8mb4`, and non-destructive migrations. Add pagination indexes and uniqueness for `(employee_id, work_date)` and delivery idempotency. Never mix unrelated values in comma-separated DB columns.

### Proposed project structure (create these folders)
```text
olivepulse/
  client/
    src/app/               # app/router/providers
    src/assets/
    src/components/        # shared UI, layout, tables, charts
    src/features/          # auth, employees, projects, tasks, daily-reports,
                           # notifications, reports, settings, permissions
    src/hooks/
    src/lib/
    src/services/
    src/styles/
    src/utils/
    public/
    package.json
  server/
    src/app.js
    src/index.js
    src/config/
    src/database/models/
    src/database/migrations/
    src/database/seeders/
    src/modules/           # auth, employees, hierarchy, access-control,
                           # projects, tasks, daily-reports, notifications,
                           # reports, settings, audit
    src/middleware/
    src/services/
    src/jobs/
    src/queues/
    src/utils/
    src/validators/
    tests/
    package.json
  docs/
    requirements/
    architecture/
    api/
    database/
    testing/
    deployment/
  .env.example
  README.md
```

### Engineering and security acceptance rules
- Use a consistent JSON API response/error structure, validated payloads, pagination, safe file upload controls, centralized correlation IDs, structured logs without passwords/secrets, and least-privilege MySQL accounts.
- Implement service/controller/repository separation pragmatically, reusable filters, transactions where operations must be atomic, concurrency safety for task updates and daily-report submissions, and server-side permission filters on every report and export.
- Treat inactive users, reassignment, employee-manager hierarchy changes, time zone and daylight-saving changes, missing email transport, duplicate scheduled runs, and edited/submitted report disputes as first-class test scenarios.
- Never seed production with demo tasks or fake analytics. Seed only system roles, permissions, status/config definitions and the secure first-admin bootstrap path.
- Clearly separate MVP commitments, Phase 2 enhancements and future HRMS scope. No hard-coded passwords, arbitrary job cutoff, misleading productivity rankings or insecure admin overrides.

### Required delivery sequence
**Stage 0 — Baseline:** Present the confirmed functional matrix, screen inventory, assumptions/open decisions, roles/data-scope matrix, architecture and milestone plan.
**Stage 1 — Foundation:** Initialize `olivepulse/client` and `olivepulse/server` with supported versions, JS lint/format/test tools, design system, environment validation, MySQL connection, Sequelize migrations and seeders, secure configuration, logging and health endpoints.
**Stage 2 — Core security and employee management:** RBAC resources and backend permission middleware, Admin/Manager/Employee dashboard shells, employees/reporting hierarchy, secure login/onboarding/reset/session flows, audit logging.
**Stage 3 — Work management:** Projects, membership, tasks, transitions, history, comments, optional project association, role-scoped search, dashboards.
**Stage 4 — Daily reporting and notifications:** Daily-report policies and exemptions, reports/entries, scheduler, queued reminders, email settings/templates, escalation and notification center.
**Stage 5 — Analytics and stabilization:** Employee/team/project/task/time reports, exports, data correctness, E2E/permission regression tests, accessibility/performance/security hardening, deployment and recovery guides.
**Stage 6 — Deferred roadmap:** New HRMS modules only after explicit approval.

For each stage deliver **real runnable complete source files** (not pseudocode), migration + seed instructions, API contracts with request/response examples, tests, configuration documentation, screen/component inventory, changed file summary and a manual verification checklist. Do not modify unrelated modules. Do not silently expand scope. Prioritize correct data access, daily-report compliance and real business data over cosmetic dashboards.

### V1 acceptance scenarios (must pass)
1. Admin creates employee with login invitation, manager and reporting-policy override; employee activates account securely.
2. Manager sees own/descendant data only; attempts to fetch unrelated employee/tasks/reports by direct API ID return forbidden or concealed not-found.
3. Manager may assign to self/direct/indirect subordinate but not another manager's employee; employee may only self-assign; admin may assign any employee.
4. Project can be absent for a task; task can be linked/removed (subject to business access rules); project membership and hierarchy controls apply.
5. Required employee without a submitted daily report receives one due reminder according to configured work calendar and cutoff; re-run does not duplicate; submitted/exempt/excused/non-working-day users do not receive the wrong alert.
6. Status changes, edits, daily revisions, manager reassignment, resets and permission changes are auditable.
7. All role-scoped analytics, CSV/XLSX exports and detail views show only authorized records; KPI values reconcile to source records.
8. Migrations work on a clean local MySQL database and upgrade an existing test database without wiping records; production deployment uses migration commands rather than sync/force.
9. UI consistently uses compact, rich, muted, shadowless design and behaves on desktop/tablet/mobile, with meaningful error/empty/loading states.

### Expected first implementation response
Start with an implementation-ready architecture review derived from the requirements document, including a definitive V1 backlog, database ERD/table dictionary, permission/data-scope matrix, navigation sitemap, notification decision table, API module list, key security decisions and a detailed Stage 1 file plan. Then implement in the agreed sequence. Keep JavaScript everywhere—no `.ts` or `.tsx` application files.
