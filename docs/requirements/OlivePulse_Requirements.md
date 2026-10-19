  
  


__OLIVESOFT  /  PRODUCT DESIGN BASELINE__

OlivePulse

Employee Task, Project & Productivity Management System

Master Requirements, Functional Specification & Development Blueprint

  


__DOCUMENT__

__DETAIL__

Version

1\.0 — baseline for implementation

Prepared for

OliveSoft

Document date

15 October 2026

Release focus

Employee tasks, optional projects, daily reporting, notifications and productivity analytics

Future roadmap

HRMS modules \(not included in Release 1\)

Application structure

olivepulse/client \+ olivepulse/server \+ olivepulse/docs

Status

Proposed requirements for stakeholder review

Design intent: compact, accessible, modern, richly colored but restrained, shadowless enterprise UI\.

# Document guide

The following sections form the complete Release 1 product and technical baseline\. Detailed development instructions are supplied in the separately editable master prompt\.

•  1  Executive definition — business problem and product vision

•  2  Scope and delivery boundaries — launch versus deferred modules

•  3  Personas, organization structure and access — role/data\-scope rules

•  4  Functional requirements — employee identity, projects and tasks

•  5  Daily work reports and scheduled reminders — central business workflow

•  6  Dashboards, reporting and productivity rules — metrics and filters

•  7  Navigation, UI/UX and master screens — page inventory and design tokens

•  8  Technical architecture and project structure — React/Express organization

•  9  MySQL normalized data model — 33 proposed tables, FKs and indexes

•  10  API security, reliability and operational readiness — non\-functional rules

•  11  Core user flows and acceptance criteria — verifiable scenarios

•  12  Release plan, artifacts and quality gates — implementation phases

•  13  Master implementation prompt reference — binding engineering rules

Document status: Proposed requirements; confirm any open decisions in Section 12\.2 before implementing schedule\-dependent behavior\.

# 1  Executive definition

## 1\.1  Problem statement

OliveSoft needs one trusted operational system to know what employees are assigned, what work they completed, what remains blocked or overdue, and what they worked on each working day\. Without a consistent employee hierarchy, transparent task history, mandatory daily updates and timely alerts, progress is difficult to compare across individuals, teams, dates and projects\. Fragmented spreadsheets, chats and personal task lists make reporting incomplete and accountability inconsistent\.

## 1\.2  Product vision and measurable outcomes

OlivePulse will combine employee identity, hierarchical visibility, task assignment, optional project linkage, daily work reporting, automated reminders and trustworthy business reporting in a single\-company platform\. The product must help managers remove blockers and plan work, not act as hidden staff surveillance or replace HR judgment\.

•  Every active employee can log in through a secure account tied one\-to\-one to an employee profile\.

•  Every task has an accountable assignee and auditable progress/status history; linking a project is optional\.

•  Required employees can submit one honest daily progress report per applicable workday; missed submissions are detected reliably\.

•  Managers see their own and reporting\-descendant records, never peers or other branches\.

•  Admin and Manager dashboards have explainable metrics and export data consistently scoped to authorized records\.

•  Future HRMS modules can extend employee records without redesigning the existing work\-management database\.

## 1\.3  Assumptions and decisions

__AREA__

__V1 BASELINE / PROPOSED ASSUMPTION__

Company model

One company, not multi\-tenant SaaS; no billing plans or external client portals\.

Backend

Node\.js LTS \+ Express 5; JavaScript/ES modules only\.

Frontend

React 19\.3 \+ Vite; JavaScript/JSX; Tailwind CSS 4; Lucide\.

Database/ORM

MySQL 8\.x \+ InnoDB, Sequelize 6 and JavaScript migrations \(not Prisma 8, whose present documentation excludes MySQL\)\.

Workdays and cutoff

Configured by Admin; no notification cutoff time is hardcoded in source\.

Task assignment

One primary assignee per task in V1; history tracks reassignment\. Task creators and project owners can differ from assignees\.

Daily reporting

Unique employee \+ local work date\. Exemptions and non\-working days are excluded from expected submissions\.

Performance

Explainable workload/timeliness/compliance indicators; no secret numeric employee ranking\.

# 2  Scope and delivery boundaries

## 2\.1  In\-scope Release 1 modules

•  Authentication, secure invitation/set password, forgot/reset password, profile and session controls\.

•  Employee master, reporting line, employment status, Admin/Manager/Employee RBAC and permission resources\.

•  Project master, optional project membership and project\-linked or standalone task management\.

•  Task lifecycle, assignment, activity, comments, priority, due dates and progress history\.

•  Daily work updates, employee reporting policy and exceptions, scheduler\-driven reminders and escalations\.

•  Notification center, email delivery configuration/templates and operational delivery status\.

•  Role\-sensitive dashboards, task/employee/project/date\-range reports, exports, settings and audit log\.

•  Responsive design system, test suite, migration/seed/release and recovery documents\.

## 2\.2  Deliberately out of scope

Departments, designations master \(beyond free\-text job title\), attendance devices, GPS, keystroke/activity monitoring, salary data, payroll, leave balances and leave approvals, expenses, recruitment, appraisal workflow, client invoicing, invoicing time sheets, multi\-company tenancy and AI productivity scoring are not part of V1\. These may be delivered only through later approved work\.

## 2\.3  Suggested two\-layer priorities

__PRIORITY__

__REQUIREMENTS__

P0 — launch\-critical

Secure access and data scope; employee onboarding; task/project CRUD; daily\-report policy, submission and reminder; basic analytics; migrations and audit\.

P1 — desirable for polished release

Comments, attachments, richer filters, templates, report exports, weekly trends, manager escalation, self\-service profiles, email delivery dashboard\.

P2 — subsequent work

Recurring tasks, complex dependencies, multi\-assignee workflow, advanced workload forecasting, manager report signoff and custom scorecards\.

# 3  Personas, organization structure and access

## 3\.1  Role definitions

__ROLE__

__DATA VISIBILITY__

__ALLOWED OPERATIONS__

Admin

All employee, team, task, project, report and settings records\.

Create/edit/deactivate employees; set managers, policies and permissions; assign anyone; all project/task/report administration\.

Manager

Own profile, work, and direct/indirect subordinate records; authorized project data\.

Assign tasks to self or descendants; view their scoped daily reports; manage permitted projects/tasks; cannot edit global security configuration\.

Employee

Own employee, tasks, daily reports, notifications; project information authorized by membership\.

Create and self\-assign tasks; update owned/assigned work; submit own daily reports; edit profile fields permitted by policy\.

## 3\.2  Authorization model

•  Combine action permissions \(resource \+ action\) with relational data scope \(ALL, SELF\_AND\_DESCENDANTS, SELF, PROJECT\_MEMBER when applicable\)\.

•  Seed modules, resources \(PAGE, FORM, REPORT, WIDGET, API, ACTION\), permissions and default role mappings\. Resources represent permission\-bearing areas; they do not eliminate backend API checks\.

•  Backend middleware checks coarse permissions, while query/service layer enforces ownership, reporting tree and project membership\. Apply same logic to detail, count, dropdown, search and export endpoints\.

•  Store employee\.manager\_employee\_id as adjacency relationship; use recursive MySQL CTE for descendant scopes; prevent self\-management and loops in update transactions\.

•  If manager of Employee A is changed, future visibility follows current hierarchy; preserve the event in audit log\. Historical\-as\-of manager reports are a future enhancement unless specifically requested\.

•  Project membership alone never authorizes reading an unrelated employee’s private daily reports; explicit project\-scoped task access must not bypass employee restrictions\.

## 3\.3  Task assignment decision matrix

__ACTOR__

__SELF__

__DIRECT REPORT__

__INDIRECT REPORT__

__UNRELATED EMPLOYEE__

Admin

Yes

Yes

Yes

Yes

Manager

Yes

Yes

Yes

No

Employee

Yes

No

No

No

Assignments also require that both assignee and task are active and that project scope and membership rules are satisfied\. Reassignment sends a notification and records old/new assignees\.

# 4  Functional requirements — identity and work

## 4\.1  Employee master and user accounts

__EMP\-001   __Admin shall create a person record and linked login identity in one controlled action\. Fields: employee code, first/last/display name, unique email, optional phone, optional title, joining date, status, manager and reporting policy override\.

__EMP\-002   __An activation link shall let the employee set a password; the application shall never email plaintext passwords\. Email verification, resend, expiry and account activation shall be supported\.

__EMP\-003   __Admin shall change employee data, manager, status, and Inherit/Required/Exempt daily reporting policy without deleting historical tasks/reports\. Existing user sessions may be revoked on deactivation\.

__EMP\-004   __Employees may edit safe profile fields only\. Managers may view descendants; manager editing powers must be explicitly granted per permission, not implied by visibility\.

__EMP\-005   __Provide employee list/search/filter, detail, reporting\-tree selector and safe bulk import only if explicitly approved as P1\.

## 4\.2  Authentication, account recovery and identity

__AUTH\-001   __Login, logout, idle/absolute session expiry, profile/password change and session revocation; secure cookies, password hashing, audit and rate limits\.

__AUTH\-002   __Forgot\-password request shall return a uniform response; reset links shall use cryptographically random, hashed, single\-use short\-lived tokens and invalidate relevant sessions after reset\.

__AUTH\-003   __Admin role changes and sensitive account updates require server\-side authorization, logged old/new values, and optional reauthentication or MFA\.

__AUTH\-004   __Store only encrypted/reference email credentials; reveal no existing SMTP password in UI\. Provide test email and service health visibility\.

## 4\.3  Project management

__PRJ\-001   __Authorized users can create/view/edit/archive projects with code, name, owner, optional description, status, dates and priority\.

__PRJ\-002   __Define project members and member roles separately from company RBAC; membership governs collaboration, not general employee visibility\.

__PRJ\-003   __A project screen lists associated tasks, open/complete counts, due workload and recent updates based on the viewer’s scope\.

__PRJ\-004   __Deleting a project with tasks is prohibited; use archive\. Authorized users may detach/move tasks based on business rules with history\.

## 4\.4  Task lifecycle

__TSK\-001   __Authorized actors can create a task with title, details, primary assignee, optional project, priority, optional start/due dates, optional estimated minutes and tags \(if phase\-approved\)\.

__TSK\-002   __Task creation from a project prefills project; direct task creation allows project selection or No Project\. Both routes use one backend validation service\.

__TSK\-003   __Default states are TODO, IN\_PROGRESS, BLOCKED, IN\_REVIEW, COMPLETED and CANCELLED; require transition checks, timestamping, blocker reason where relevant and completion/reopen event history\.

__TSK\-004   __Support view, edit, comment, activity stream, reassignment, progress note and attachment permission controls\. Preserve task author and change actor\.

__TSK\-005   __Task list supports assignee, creator, project, status, priority, overdue, due range, created range and full\-text\-like title search, sorting, cursor/offset pagination and scoping\.

__TSK\-006   __Task complete is not equivalent to employee daily\-report submission\. A completed task may appear as an entry in that workday’s report\.

# 5  Daily work reports and scheduled reminders

## 5\.1  Daily\-report policy rules

__DAY\-001   __Admin configures default daily reporting requirement, work time zone, working weekdays, holiday exclusions, reminder time, grace period and optional escalation\. Store policy version/change history\.

__DAY\-002   __Each employee has a reporting override: INHERIT, REQUIRED or EXEMPT\. The final/effective requirement is computed and shown in Employee Create, Employee Edit and reporting administration\.

__DAY\-003   __Determine applicability by employee active status, effective requirement, configured work calendar, holiday/excused date and actual work date, not simply whether the clock reaches 18:00\.

__DAY\-004   __Create one report per employee/local work date with zero or more report detail items while drafting\. Submission requires a meaningful entry or an explicit No work/No assigned tasks statement with notes\.

__DAY\-005   __Allow task\-linked or ad\-hoc work items: task\_id nullable; project\_id nullable when the work item is not task\-linked; minutes, narrative, achievements and blockers optional/required as configured\.

__DAY\-006   __Store draft/submitted state, timestamps, lateness and audit/revision history\. Configurable edit window controls late edits; admins may correct with visible reason rather than silently overwriting\.

__DAY\-007   __Required\-but\-not\-submitted is computed for each expected work date; excused and non\-working days do not create compliance failures\. Future Leave integration may populate excused days\.

## 5\.2  Reminder/alert rules

__EVENT__

__RECIPIENT__

__TRIGGER__

__DEDUPLICATION__

Task assigned/reassigned

New assignee

After committed assignment

Once per task \+ assignment version

Task completed/reopened

Creator/assignee/relevant watcher

After status event

Once per task \+ transition

Task due soon

Assignee

Configurable lead time

Once per task \+ rule \+ due date

Task overdue

Assignee; optionally manager

Past due and still open

Daily or configured interval with key

Daily report missing

Required employee only

After admin\-set cutoff/grace on workday

Once per employee \+ work\_date \+ rule

Escalated missing update

Scope manager

After separate escalation window

Once per employee \+ work\_date \+ level

__NOT\-001   __Use a background worker/queue and persistent run/attempt record\. Scheduled execution must be idempotent, distributed\-safe where required and not rely on a user opening the browser\.

__NOT\-002   __Provide in\-app notification inbox, unread counts, safe deep links, mark read, retryable email channel, preferences and admin\-configured email templates\.

__NOT\-003   __Delivery failure shall be logged and retried with backoff; configuration health alerts must reach Admin\. Reminders must not expose private data in recipients or email subject\.

## 5\.3  Example workday decision logic

eligible = active && effective\_required && is\_workday && \!is\_excused

missing = eligible && \!has\_submitted\_report\(employee\_id, local\_work\_date\)

notify = missing && now >= cutoff\_plus\_grace && \!already\_sent\(reminder\_key\)

reminder\_key = employee\_id \+ work\_date \+ rule\_code \+ escalation\_level

# 6  Dashboards, reporting and productivity rules

## 6\.1  Role\-sensitive dashboards

•  Admin: headcount, active projects, all work status, urgent overdue work, compliance by team, trends, delivery/job failures, quick employee/task/project navigation\.

•  Manager: scoped team workload, direct/indirect employee task queues, blocked/overdue tasks, missing daily updates, project progress, daily/weekly summary\.

•  Employee: My Tasks, Today’s Update, Due Soon, Recently Completed, project assignments, notifications and reporting submission history\.

## 6\.2  Reports and dimensions

__REPORT__

__SLICING / FILTERS__

__KEY COLUMNS OR METRICS__

Employee work summary

Employee, team subtree, day/week/month/custom dates

Tasks assigned/completed/overdue, logged work, report compliance, blockers

Daily submission register

Period, manager, employee, status

Expected days, submitted, on\-time, late, missing, excused, exempt

Task performance

Project, assignee, status, priority, deadline

Cycle time, status aging, completion timeliness, reopen count

Project progress

Project, owner, members, date range

Task status mix, due risk, completion percent, remaining effort

Team capacity signal

Manager subtree, time period

Open workload, estimate where provided, overdue exposure, assignment distribution

Activity/audit

Employee/task/project, date range, event type

Change actor, original/new value, timestamp and reason

## 6\.3  Metric definitions and safeguards

•  On\-time completion rate = completed tasks with recorded completion on/before due instant ÷ completed tasks with due dates \(exclude tasks without a due date from this denominator\)\.

•  Daily compliance rate = submitted report days ÷ expected reporting days; show late submissions separately and exclude excused/non\-working dates\.

•  Task cycle time = completed\_at minus start\-of\-work timestamp if available; display unavailable rather than fabricate dates\.

•  Project completion = completed non\-cancelled tasks ÷ non\-cancelled tasks; project weighting may be added later if estimates are complete\.

•  Hours logged reflect self\-reported work, not screen tracking; missing estimated hours are Unknown, never zero\.

•  Dashboard totals, report tables and exports must use the same filtered, scoped backend query logic\.

__RPT\-001   __Provide presets Today, This Week, This Month, Last Month and custom date range with consistent timezone boundaries\.

__RPT\-002   __Allow drill\-down, sorting, stable pagination and CSV export as minimum\. XLSX/PDF export may be released as P1 if implemented without sacrificing scope protections\.

__RPT\-003   __No opaque single\-number employee productivity score in V1; show objective indicators and explanatory definitions\. Never auto\-trigger employment/pay decisions\.

# 7  Navigation, UI/UX and master screens

## 7\.1  Main navigation / forms inventory

__MODULE__

__SCREENS / MASTER FORMS__

__ROLE / SCOPE__

Home

Admin dashboard; Manager dashboard; My dashboard

Role\-specific

Employees

Employee list; create/edit employee; employee detail; manager tree; reporting requirement controls

Admin; Manager scoped view

Projects

Project list; create/edit; project detail; members; project task list

Permission \+ membership

Tasks

All Authorized Tasks; My Tasks; Team Tasks; Board; task create/edit/details/activity

Role/data\-scope filtered

Daily Updates

Today’s report; draft/submission/history; team submission monitor; exception register

Self; Manager scoped; Admin all

Analytics

Employee, Task, Project, Team, Daily Compliance, Date\-wise/Monthly Reports

Permission \+ row\-level scope

Notifications

My notifications; template/rules manager; delivery monitoring

Self; Admin settings

Administration

Role/resource permission matrix; mail setup; work calendar; policy; audit; session management

Admin

Personal

My profile; change password; security/session page; preferences

Self

## 7\.2  Design system specification

__TOKEN__

__BASELINE__

__USAGE__

Primary evergreen

\#136C65

Navigation active, primary buttons, links and selected states

Deep ink

\#223848

Headings, standard text emphasis, strong contrasts

Information blue

\#3663A4

Informational statuses and chart series

Success jade

\#2F8767

Completion and positive feedback

Warning ochre

\#A66D24

Due/at risk without alarming neon color

Error terracotta

\#BD5552

Overdue, validation and destructive actions

App background

\#F4F7F8

Soft cool\-gray neutral; not pure white

Surface

\#FFFFFF / \#F9FBFA

Panels, drawers, tables; thin borders and no shadows

•  Use CSS variables/design tokens and Tailwind semantic utilities; theme styling belongs to shared components, not copied inline across views\.

•  All cards, menus and modals are shadowless: use hairline borders, gentle separation, accessible contrast and a conservative 6–10px radius\.

•  Provide responsive sidebar/collapsible mobile navigation, compact 36–40px controls, data tables with fixed headers where helpful, and at least a 44px interactive touch target on mobile where appropriate\.

•  Do not use placeholder names, fake performance statistics, dead buttons, decorative charts without source data or oversized empty whitespace\.

•  Use accessible focus rings, labels, keyboard paths, screen reader notices for async actions and reduced\-motion preference\.

> **Amendment 7.2‑A (approved 15 October 2026 — UI refresh, direction "Field Studio with the deep‑ink sidebar") — replaced by Amendment 7.2‑B on 19 October 2026**
>
> 1. **Radius exception:** status badges are fully rounded **pills** and person initials are **circles**. All other elements keep the 6–10px radius (chips 6, tiles 8, controls and panels 10).
> 2. **Surfaces:** the app background is warm sand `#F5F2EA` (instead of cool gray `#F4F7F8`) and surfaces are warm white `#FFFDF8` / `#F8F4EA` (instead of `#FFFFFF` / `#F9FBFA`). Primary evergreen `#136C65`, the semantic colours and the shadowless, thin‑border rules are unchanged.
> 3. **Navigation:** the sidebar is deep ink `#14242F` with a teal `#4FB3A6` active icon.
> 4. **Accessibility additions:** darker text shades for small status text on light backgrounds (`#23704F`, `#85561A`, `#A0403D`, all ≥ 5:1) and a 3:1 input border `#8F8672`.
>
> Full token list and usage rules: `docs/architecture/design-system.md`; live reference: the Admin style guide at `/style-guide`.

> **Amendment 7.2‑B (approved 19 October 2026 — Stage 5G "New visual identity"; replaces Amendment 7.2‑A and the colour, radius and navigation rules of Section 7.2)**
>
> Reference: `docs/design/reference-dark.png`. Approved from the `/design-preview` page in both themes, on desktop and phone.
>
> 1. **Two themes.** *Dark* (the reference look: warm near‑black charcoal) and *Light* (the same character on warm off‑white). A sun/moon switch in the top bar changes the theme instantly. Until a person chooses, the theme follows their system setting; their choice is remembered in that browser (local storage — no database change). The page never shows the wrong theme while loading.
> 2. **Colours** (every colour is a token in `client/src/styles/index.css`, one set per theme; no screen hard‑codes a colour):
>
>    | Token | Dark | Light | Use |
>    |---|---|---|---|
>    | app | `#121110` | `#F5F2EB` | Page background |
>    | surface | `#191816` | `#FCFAF6` | Panels, tables, dialogs |
>    | surface‑alt | `#201E1B` | `#F0ECE3` | Table headers, hover, subtle fills |
>    | raised | `#1C1B18` | `#FCFAF6` | Floating top bar, menus, command palette |
>    | line / line‑strong | `#2A2825` / `#3A3732` | `#E5DFD3` / `#D2CABB` | Thin borders / stronger dividers |
>    | field | `#77726A` | `#8A8273` | Input and control borders (≥ 3:1) |
>    | ink / ink‑muted | `#F3F0EA` / `#A39E93` | `#1C1A16` / `#615B50` | Text / secondary text |
>    | fill (amber) | `#F5A83A` | `#F2A33A` | The one accent as a fill: primary buttons, the highlighted chart value — always with on‑fill text `#1B1305` |
>    | primary (amber text) | `#F5A83A` | `#8F5300` | Links, icons, the active menu item and the focus ring. The light theme uses a darker amber because plain amber on off‑white is only about 2:1 |
>    | primary‑soft | `#2C2416` | `#F7EAD3` | Background of the active item |
>    | teal | `#5D807E` | `#4F7573` | Secondary data (normal chart bars, progress) |
>    | success / warning / danger / info text | `#6CC79A` / `#F2955A` / `#F2837A` / `#8AB2E8` | `#23704F` / `#96480F` / `#A0403D` / `#3663A4` | Status text on the matching soft background |
>
>    *Warning* becomes orange (instead of ochre) so it cannot be mistaken for the amber accent.
> 3. **Grid texture:** a faint graph‑paper grid (white 3.5% / ink 5%) on the page background, inside large panels and in empty areas — never behind text‑dense content in a way that distracts.
> 4. **Type:** **Geist** for headings and text, **Geist Mono** for codes (TSK‑0001), numbers, tags and small labels; both self‑hosted with @fontsource (no outside requests).
> 5. **Shape:** large panels and dialogs have **16px** corners; number tiles and cards 12–14px; inputs keep 10px. Buttons, tags, chips, badges, the segmented switches and the navigation bar are **pills**; icon‑only buttons and initials are circles. Still **shadowless** with thin, low‑contrast borders.
> 6. **Navigation (option B):** a floating pill top bar with grouped menus — Home · Work · People · Reports · Admin — plus search with **Ctrl K** (⌘ K on Mac), the theme switch, notifications and an avatar menu with the "My account" pages and Sign out. The **Ctrl K command palette** lists, and searches with the keyboard, only the pages the person may open. Below 1024px the groups move into a full‑screen menu. This replaces the deep‑ink sidebar of 7.2‑A.
> 7. **Charts:** rounded bars, teal for normal values and amber for the highlighted one; trends as a thin amber line with a soft fill; values always written as text too. **Illustrations:** simple line‑and‑node drawings in the same colours for empty states and the sign‑in page.
> 8. **Unchanged from Section 7.2:** compact 38px controls (44px touch targets on phones), visible keyboard focus, labels and keyboard paths, screen‑reader notices, reduced motion respected, no fake data or decorative charts without source data. Both themes must meet **WCAG 2.2 AA** contrast and pass the accessibility scan with zero serious problems.
>
> Full token list and usage rules: `docs/architecture/design-system.md`; live reference: the Admin style guide at `/style-guide` (both themes).

# 8  Technical architecture and project structure

## 8\.1  Platform architecture

A modular monolith is recommended for initial delivery: a React SPA communicates with versioned Express REST routes; a separate worker process handles email/scheduler deliveries but shares validated business services and MySQL storage\. Split deployments/services later only with demonstrated scaling needs\. Use a transactional outbox or equivalent reliable enqueue\-after\-commit method for important notifications\.

## 8\.2  Required folder layout

olivepulse/

  client/

    src/app/ src/components/ src/features/ src/hooks/

    src/lib/ src/services/ src/styles/ src/utils/

    public/ package\.json

  server/

    src/config/ src/database/models/ src/database/migrations/

    src/database/seeders/ src/modules/ src/middleware/

    src/services/ src/jobs/ src/queues/ src/validators/ src/utils/

    src/app\.js src/index\.js tests/ package\.json

  docs/requirements/ docs/architecture/ docs/api/ docs/database/

  docs/testing/ docs/deployment/

  \.env\.example README\.md

## 8\.3  Coding standards

•  JavaScript and JSX only in application source\. ES modules in Express; no \.ts/\.tsx files\. Use JSDoc selectively for public functions and complex service contracts\.

•  Per feature create routes, controller, service, model/repository and validation boundaries as needed; do not introduce needless microservices, global spaghetti contexts or massive controllers\.

•  Standard JSON response: \{ success, data, meta, message \} for success and \{ success:false, error:\{ code,message,details? \}, requestId \} for errors\. Avoid returning raw SQL errors\.

•  Use request payload validation, error middleware, OpenAPI/Swagger docs and deterministic API pagination/sorting\.

•  Use date/time libraries with explicit zones for reminders, persist UTC timestamps with locale\-specific work\_date, and index frequently used date/status/assignee fields\.

•  Separate \.env\.local development configurations from deployment secrets; use \.env\.example but never commit real secrets; validate required environment variables at startup\.

•  Integrate migrations, seeders and rollback planning into delivery\. Local phpMyAdmin is for inspection, not manual drift\-inducing schema authoring\.

## 8\.4  REST API inventory \(indicative\)

__PREFIX__

__SAMPLE ENDPOINTS__

/api/v1/auth

POST /login, /logout, /forgot\-password, /reset\-password, /activate; GET /me, /sessions

/api/v1/employees

GET /, /:id, /:id/reports\-policy; POST /; PATCH /:id, /:id/manager, /:id/status

/api/v1/access

GET /roles, /resources, /permissions; PATCH /roles/:id/permissions

/api/v1/projects

GET /, /:id, /:id/tasks; POST /; PATCH /:id; POST /:id/members

/api/v1/tasks

GET /, /:id; POST /; PATCH /:id; POST /:id/transition, /:id/comments

/api/v1/daily\-reports

GET /mine, /expected, /team; POST /draft; POST /:id/submit; PATCH /:id

/api/v1/notifications

GET /mine; PATCH /:id/read; GET/PATCH /settings/rules \(Admin\)

/api/v1/reports

GET /employees, /tasks, /projects, /daily\-compliance; POST /exports

/api/v1/admin

GET/PATCH /settings, /email\-settings, /work\-calendar; GET /audit

The final REST contract must specify each route’s permission key, data\-scope rule, request/response schema, pagination and error cases\. Sensitive writes require CSRF protection when using cookies\.

# 9  MySQL normalized data model

## 9\.1  Relational principles

The proposed schema targets 3NF for transactional data: employee attributes are separate from account credentials, roles from users, resources from permissions, tasks from their change events, project links from standalone tasks, and daily report headers from task\-level report entries\. Use MySQL 8\.x InnoDB and utf8mb4, FK indexes, non\-null attributes where appropriate, unique identifiers, deliberate cascades/restricts and seed data only for foundational definitions\.

Use BIGINT UNSIGNED auto\-increment primary keys consistently for easy MySQL/phpMyAdmin management; add unique externally visible codes/task numbers\. UTC DATETIME\(3\) for instants; DATE for local work dates\. Project\_id and task\_id fields in daily items may be NULL; service validation guards mismatches\. Avoid storing calculated monthly totals in transactional tables\.

## 9\.2  Core table dictionary and relationships

__TABLE__

__IMPORTANT COLUMNS / KEYS__

__REASON / RELATIONSHIP__

employees

id PK; employee\_code UQ; first\_name; last\_name; display\_name; phone; job\_title; hired\_on; status; manager\_employee\_id FK→employees\.id NULL; daily\_requirement\_override; created\_at; updated\_at

Self\-referencing hierarchy; employee data separated from credentials\.

users

id PK; employee\_id UQ/FK→employees\.id; email UQ; password\_hash; status; email\_verified\_at; password\_changed\_at; last\_login\_at; created\_at; updated\_at

One employee and one login identity; initial Admin seeded securely\.

roles

id PK; code UQ; name; is\_system; created\_at

Seed ADMIN, MANAGER, EMPLOYEE\.

user\_roles

user\_id FK; role\_id FK; PK\(user\_id,role\_id\)

Many\-to\-many for future flexibility\.

modules

id PK; code UQ; title; sort\_order; active

Top\-level feature registry\.

resources

id PK; module\_id FK; parent\_resource\_id FK NULL; code UQ; type; label; active

PAGE/FORM/WIDGET/REPORT/API/ACTION permission targets\.

permissions

id PK; resource\_id FK; action\_code; UQ\(resource\_id,action\_code\)

VIEW, CREATE, UPDATE, DELETE, ASSIGN, EXPORT, APPROVE, CONFIGURE etc\.

role\_permissions

role\_id FK; permission\_id FK; PK\(role\_id,permission\_id\)

Action rights separate from row\-level scope\.

projects

id PK; project\_code UQ; name; description; owner\_employee\_id FK; status; priority; planned\_start\_on; due\_on; archived\_at; timestamps

May exist without tasks; archive rather than delete\.

__TABLE__

__IMPORTANT COLUMNS / KEYS__

__REASON / RELATIONSHIP__

project\_members

project\_id FK; employee\_id FK; member\_role; joined\_at; PK\(project\_id,employee\_id\)

Independent of company RBAC role\.

tasks

id PK; task\_no UQ; project\_id FK NULL; title; description; creator\_user\_id FK; assignee\_employee\_id FK; status; priority; start\_on; due\_at NULL; estimated\_minutes NULL; completed\_at NULL; row\_version; timestamps

One primary assignee\. Nullable project\. No denormalized assignee name\.

task\_status\_history

id PK; task\_id FK; from\_status; to\_status; changed\_by\_user\_id FK; reason; changed\_at

Immutable transition ledger\.

task\_comments

id PK; task\_id FK; author\_user\_id FK; body; created\_at; edited\_at NULL; deleted\_at NULL

Visibility inherits task permission\.

task\_attachments

id PK; task\_id FK; uploaded\_by\_user\_id FK; storage\_key; original\_name; mime\_type; byte\_size; checksum; created\_at

Store object path/metadata, not untrusted file path\.

task\_assignment\_history

id PK; task\_id FK; from\_employee\_id FK NULL; to\_employee\_id FK; actor\_user\_id FK; changed\_at

Tracks reassignment and notifications\.

daily\_reports

id PK; employee\_id FK; work\_date; status; summary; blockers; next\_plan; no\_work\_reason; submitted\_at NULL; first\_submitted\_at NULL; timestamps; UQ\(employee\_id,work\_date\)

One report per employee/local workday\.

daily\_report\_entries

id PK; daily\_report\_id FK; task\_id FK NULL; project\_id FK NULL; work\_type; description; minutes\_spent NULL; progress\_note; sort\_order

Multiple actual work entries; ad\-hoc work supported\.

daily\_report\_revisions

id PK; daily\_report\_id FK; actor\_user\_id FK; revision\_no; changed\_at; change\_reason; before\_json; after\_json

Audit changed/late submissions and Admin corrections\.

__TABLE__

__IMPORTANT COLUMNS / KEYS__

__REASON / RELATIONSHIP__

work\_calendars

id PK; name; timezone; active\_from; active\_to NULL; is\_default

Initially single default calendar; extensible for future departments\.

work\_calendar\_days

calendar\_id FK; weekday\_iso; is\_working; PK\(calendar\_id,weekday\_iso\)

1–7 ISO weekdays; defined work schedule\.

calendar\_holidays

id PK; calendar\_id FK; holiday\_date; name; is\_working\_override; UQ\(calendar\_id,holiday\_date\)

Exclude public holidays; override workday semantics\.

daily\_report\_exceptions

id PK; employee\_id FK; work\_date; reason\_code; note; approved\_by\_user\_id FK; created\_at; UQ\(employee\_id,work\_date\)

Excused day overrides pending future Leave module\.

system\_settings

setting\_key PK; value\_json; changed\_by\_user\_id FK NULL; updated\_at

Non\-secret settings such as reporting policy and cutoff\.

notification\_rules

id PK; event\_code UQ; enabled; lead\_minutes; grace\_minutes; escalation\_minutes; channel\_config\_json; updated\_at

Admin\-managed reminder rules\.

notifications

id PK; recipient\_user\_id FK; event\_code; entity\_type; entity\_id; title; body; read\_at NULL; idempotency\_key UQ; created\_at

In\-app inbox and event idempotency\.

notification\_deliveries

id PK; notification\_id FK; channel; attempt\_no; status; error\_code; sent\_at NULL; attempted\_at

Delivery history and failure diagnostics\.

notification\_outbox

id PK; event\_type; aggregate\_type; aggregate\_id; event\_payload\_json; event\_key UQ; available\_at; dispatched\_at NULL

Reliable delayed processing after transaction commit\.

__TABLE__

__IMPORTANT COLUMNS / KEYS__

__REASON / RELATIONSHIP__

job\_executions

id PK; job\_code; logical\_key UQ; scheduled\_for; started\_at; finished\_at; status; detail\_json

Scheduler lock/idempotency and run monitoring\.

email\_settings

id PK; provider; from\_name; from\_address; host; port; username; encrypted\_secret\_ref; tls\_mode; active; updated\_at

Never store an unencrypted SMTP password\.

auth\_sessions

id PK; user\_id FK; session\_token\_hash UQ; expires\_at; revoked\_at NULL; created\_at; user\_agent\_hash; ip\_hash

Manage secure sessions without exposing tokens\.

password\_reset\_tokens

id PK; user\_id FK; token\_hash UQ; expires\_at; used\_at NULL; created\_at

Single\-use short\-lived reset links\.

email\_verification\_tokens

id PK; user\_id FK; token\_hash UQ; expires\_at; used\_at NULL; created\_at

Activation and verified email\.

audit\_logs

id PK; actor\_user\_id FK NULL; action; resource\_type; resource\_id; old\_value\_json; new\_value\_json; reason; request\_id; created\_at

Append\-only operational security and history evidence\.

## 9\.3  Essential indexes and integrity rules

•  employees\(employee\_code UNIQUE\), employees\(manager\_employee\_id,status\), users\(email UNIQUE\), users\(employee\_id UNIQUE\), user\_roles\(user\_id,role\_id UNIQUE\)\.

•  tasks\(task\_no UNIQUE\), tasks\(assignee\_employee\_id,status,due\_at\), tasks\(project\_id,status\), tasks\(creator\_user\_id,created\_at\); a monotonically updated row\_version supports safe concurrent edit checks\.

•  daily\_reports\(employee\_id,work\_date UNIQUE\), daily\_reports\(work\_date,status\), daily\_report\_entries\(daily\_report\_id,task\_id\), daily\_report\_exceptions\(employee\_id,work\_date UNIQUE\)\.

•  notifications\(recipient\_user\_id,read\_at,created\_at\), notifications\(idempotency\_key UNIQUE\), job\_executions\(logical\_key UNIQUE\), notification\_outbox\(event\_key UNIQUE\)\.

•  Use FKs with RESTRICT for employees/tasks/projects used in history; never cascade\-delete audit/security event records\. For task comments/attachments, archive/soft\-delete if required and follow retention policy\.

•  Add DB\-level uniqueness/check constraints supported by chosen MySQL version, with application\-level validation and tests for cross\-table invariants\.

## 9\.4  ER relationship summary

employees 1──1 users                 users N──M roles via user\_roles

employees 1──N employees \(manager\)    roles N──M permissions via role\_permissions

modules 1──N resources               resources 1──N permissions

projects 1──N tasks \(optional link\)   projects N──M employees via project\_members

employees 1──N tasks \(assignee\)       tasks 1──N status/assignment histories

employees 1──N daily\_reports         daily\_reports 1──N daily\_report\_entries

tasks 1──N daily\_report\_entries \(optional\)  users 1──N notifications

users 1──N auth\_sessions             users 1──N audit\_logs

# 10  API security, reliability and operational readiness

## 10\.1  Mandatory security controls

•  Authentication: Argon2id \(preferred\) or tuned bcrypt password hashing, secure invitation/verification/reset, session invalidation, rate limiting and optional MFA for privileged accounts\.

•  Authorization: permission \+ data scope checks on every API path including lookup, aggregated KPI, exports, file download and notification deep link; deny by default\.

•  Input/output: schema validation, prepared ORM queries/parameterized SQL, output encoding, Content Security Policy where feasible, CORS allowlist and appropriate CSRF protection for cookie\-authenticated mutations\.

•  Secrets: encrypted at rest or stored in secret manager; no real passwords in Git, logs, web storage or email; SQL account with least privilege; production TLS\.

•  Files: type/size checks, sanitized names, private object storage, signed downloads, optional malware scanning; never execute or directly serve uploads from source tree\.

•  Operational: audit login and sensitive actions, trusted proxy and client IP validation, logging with request correlation, encryption in transit, retention policy, secure backups and restore drills\.

•  Abuse/resilience: throttled password reset and login, email provider outage retries, concurrency/duplicate request safety, notification outbox, worker health and a recovery plan for stale jobs\.

## 10\.2  Non\-functional quality targets \(proposed\)

__ATTRIBUTE__

__INITIAL PRODUCTION TARGET__

Performance

For a baseline of up to 500 employees and 50 concurrent users, aim for p95 API list/report latency under 2 seconds under representative indexed queries; revisit with load testing\.

Availability

Operational monitoring, error reporting, restartable worker and documented backup/restore\. Availability SLA to be agreed separately\.

Accessibility

Keyboard\-compatible interactions, field labels, visible focus, sufficient contrast and WCAG 2\.2 AA\-oriented review\.

Browser

Current evergreen Chrome/Edge/Firefox/Safari and responsive web widths; confirm exact support at implementation time\.

Observability

Server exception/error log, structured request logs, scheduler/job failures, email delivery status and security\-audit events\.

Migration

Idempotent seeds for reference data; reviewed version\-controlled schema migrations; no production force\-sync or destructive clean installs\.

Localization

Timezone\-aware dates/reminders, stored UTC instants; English UI in V1; internationalization\-ready labels\.

## 10\.3  Proposed API response contract

Success: \{ "success": true, "data": \{\.\.\.\}, "meta": \{"page":1,"limit":20,"total":120\} \}

Error:   \{ "success": false, "error": \{"code":"FORBIDDEN", "message":"Access denied"\}, "requestId":"\.\.\." \}

# 11  Core user flows and acceptance criteria

## 11\.1  Employee onboarding

Admin selects Employees → New Employee, enters profile and reporting manager, chooses daily reporting override and role\. Backend checks uniqueness/hierarchy/scope, transactionally creates employee and user, generates an expiring invitation and attempts queued email\. Employee activates password/identity, signs in and sees role\-specific navigation; all steps are auditable\.

## 11\.2  Manager assigns task

Manager opens a task or project task form, enters details and selects themselves or descendant employee\. Backend evaluates permissions, assignee membership and hierarchy; on successful commit it writes assignment history and an outbox notification\. Attempting a peer/unrelated employee fails even if the ID is supplied directly\.

## 11\.3  Employee daily reporting

Employee reviews My Tasks and Today’s Update, saves draft work entries \(task\-linked or stand\-alone\) and submits for the current local work date\. The system records time/status, recalculates missing status and makes it visible to their manager\. If already submitted, the reminder scheduler does not send a missing\-report alert\. If exempt, the employee sees that reporting is optional and is not included in compliance denominators\.

## 11\.4  Acceptance test matrix

__AC\-01   __Admin creates employee and invites secure login; unique fields verified; no plaintext password is emailed\.

__AC\-02   __Inactive employee cannot login; deactivation invalidates sessions and preserves history\.

__AC\-03   __Manager can view/assign own \+ descendant records only; peer/unrelated ID requests denied\.

__AC\-04   __Employee can create/self\-assign but cannot assign to another employee even by forged API input\.

__AC\-05   __Tasks without project can be created, edited, completed and reported; linking one is optional\.

__AC\-06   __Project\-linked tasks appear in authorized project views; removing/archiving links preserves history\.

__AC\-07   __Task due/overdue/complete events create correct in\-app/email notifications only once per event key\.

__AC\-08   __Admin sets cutoff/workdays/timezone and employee override in create and later edit forms\.

__AC\-09   __Required non\-submitter gets missing report alert; duplicate scheduler run never duplicates notice\.

__AC\-10   __Submitted, exempt, excused and calendar non\-working days do not count as missing\.

__AC\-11   __Late report, edit and exception changes preserve revision/audit provenance\.

__AC\-12   __Employee/month/task/project reports reconcile to source and honor scope on screen and export\.

__AC\-13   __Forgot\-password reset token is hashed, single\-use, expires and does not enumerate accounts\.

__AC\-14   __Clean MySQL migration and second upgrade work without losing data; only reference data seeded\.

__AC\-15   __Desktop, tablet and mobile UI are compact, readable, shadowless and fully functional\.

# 12  Release plan, artifacts and quality gates

__STAGE__

__FOCUS__

__EXIT ARTIFACTS__

0  Architecture baseline

Confirm rules, milestones, reporting metrics, screens, ERD and API shape\.

Requirements matrix, roles/data\-scope, schema blueprint, sitemap, risk log\.

1  Foundation

Client/server setup, base UI tokens, Express skeleton, DB/ORM, migrations, environments, CI\.

Running Vite\+API; lint/tests; migration/seed; docs/readme\.

2  Identity and employees

Onboarding, sessions, reset, RBAC resources, employee hierarchy\.

Secure login; employee CRUD; permission negative tests; audit\.

3  Projects and tasks

Project access, task workflow, status history and relevant notifications\.

Project/task CRUD; filtering; assignment tests; real UI\.

4  Daily reporting and alerts

Policies, calendar exceptions, reports, scheduler and mail configuration\.

Submissions; idempotent missing reminders; scoped compliance view\.

5  Reporting and launch

Employee/project/task/time analytics, exports, hardening, deployment\.

Verified KPI reconciliation, E2E, security checks, ops runbook\.

Later  HRMS

Departments, leaves, salary/payroll, etc\. after approval\.

Separate change request and migration roadmap\.

## 12\.1  Required deliverables for each coding stage

•  Complete runnable JavaScript source code, all new/changed files in exact client/server paths and an explicit changed\-files list\.

•  SQL migrations, Sequelize models and JavaScript seed scripts with development and production commands, including rollback cautions\.

•  API endpoints and example requests/responses, authorization maps, functional tests and negative\-permission tests\.

•  Screens and responsive states; live\-data integration without placeholder dashboards; validation, loading and empty state coverage\.

•  Environment variable documentation, deployment commands, alerting/backup procedures and manual verification checklist\.

## 12\.2  Open decisions to finalize before Stage 4

__DECISION__

__RECOMMENDED DEFAULT__

Employee work\-calendar scope

One Admin\-defined company work calendar for V1; preserve ability to assign more calendars later\.

Daily reminder clock time

Admin must set; do not hard\-code an hour\. Choose cutoff and optional grace in Settings\.

Submission edit window

Admin\-configured; preserve revision history\. Decide whether past\-date backfills need approval\.

Project creation permissions

Admin by default; Manager only if granted permission and project visibility is scoped\.

Manager escalation timing

Disabled by default until Admin sets an escalation interval\.

Email provider

SMTP in V1; add provider adapters later if required\. Local dev mail sink required\.

Export format

CSV required; XLSX optional P1; PDF optional later\.

Task completion review

IN\_REVIEW optional transition; owner or authorized manager can complete under explicit transition rules\.

# 13  Master implementation prompt — reference

The full copy\-ready development prompt has been supplied as OlivePulse\_Development\_Master\_Prompt\_v1\.md\. It is intentionally maintained as a separate editable file to use in subsequent development sessions\. This section captures the binding instructions that must not be lost:

•  Build OlivePulse as a single\-company React \+ Express \+ MySQL system with JavaScript only\.

•  Use the confirmed relational schema and Sequelize JS migrations; never substitute a different database or a TypeScript\-only implementation without approval\.

•  Enforce both resource action permission and backend row\-level employee hierarchy scope\.

•  Treat employee daily\-report policy, work calendar, cutoff and idempotent reminders as primary business logic, not optional UI\.

•  Keep all user\-supplied production data real; no fake dashboards, invented metrics or premature HRMS modules\.

•  Deliver implementation by stages with working files, tests, docs and without changing unrelated modules\.

## 13\.1  References and version guardrails

Official documentation reviewed as of 15 October 2026: React version list \(react\.dev/versions\); Express 5 migration guide \(expressjs\.com/en/guide/migrating\-5/\); Tailwind CSS Vite instructions \(tailwindcss\.com/docs/installation/using\-vite\); Sequelize v6 stability and migrations \(sequelize\.org/docs/v6/ and /docs/v6/other\-topics/migrations/\); OWASP Forgot Password Cheat Sheet\. The Prisma ORM 8 documentation currently notes MySQL is not supported in that major version; this baseline intentionally selects Sequelize 6 for a MySQL and JavaScript\-only build\. Validate dependency patch versions at coding time and freeze a lockfile\.

