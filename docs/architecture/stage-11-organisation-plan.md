# Stage 11 plan — Organisation masters and employee HR profile

Status: **APPROVED by the product owner on 2026-11-26** (tables #90–100 in [schema-blueprint.md](../database/schema-blueprint.md)).

Source: `OlivePulse_HRMS_Functional_Requirements.xlsx`, section 03 (organisation and general masters, rows 13–20, 22,
23), and the parts of section 04 that use them (rows 25–27, 29, 30, 35, 36). Row 21 (request type master) belongs to
the request centre and is left for that stage. Section 02 leftovers (group profile, entity statutory profile,
financial year, group overview — rows 7, 9, 10, 12) are a small sub-stage at the end.

The existing employee master stays the only employee record (row 24): no second employee table; `employees.id`,
`users.employee_id`, the reporting tree and Task Management keep working as today.

## Sub-stages

| Sub-stage | What you get | Rows |
|---|---|---|
| **11A** Organisation masters ✅ built 2026-11-26 | One **Organisation** page per entity with tabs: locations / branches, departments (tree with a parent and an optional manager; loops refused), designations, employee types, grades, cost centres, document types; plus the company-wide employment statuses. Search, filter, edit, activate / deactivate; records in use are never deleted. | 13–20, 22 |
| **11B** Employee HR profile ✅ built 2026-11-26 | On the employee page, an **HR profile** tab: personal and contact details with emergency contact (private), and the **employment record** per entity — joining date, location, department, designation, employee type, grade, cost centre, employment status, probation end, notice period, relieving date — kept as dated history (confirmation, promotion, transfer, separation each a new dated entry with a reason). Shown in employee lists, attendance and payroll filters. | 25–27, 29, 30 |
| **11C** Employee documents ✅ built 2026-11-26 | Document centre per employee: upload by document type, issue / expiry dates, HR-only or employee-visible, version history; employees see and (where allowed) upload their own; expiring documents listed for HR. | 35, 36 |
| **11D** Group, entity profile, import ✅ built 2026-11-26 | Group profile; entity statutory profile (registration and tax numbers, private); financial year; group overview with headcount per entity; Excel import of masters and employees with a preview and error report. | 7, 9, 10, 12, 23 |

## Proposed new tables (90–101)

| # | Table | Key columns | Notes | Sub-stage |
|---|---|---|---|---|
| 90 | `org_locations` | `entity_id`, `code`, `name`, `address` NULL, `status`, UQ(`entity_id`,`code`) | row 13 | 11A |
| 91 | `departments` | `entity_id`, `code`, `name`, `parent_department_id` NULL, `manager_employee_id` NULL, `status`, UQ(`entity_id`,`code`) | no loops; an inactive department cannot be a parent (row 14) | 11A |
| 92 | `designations` | `entity_id`, `code`, `name`, `department_id` NULL, `status`, UQ(`entity_id`,`code`) | row 15 | 11A |
| 93 | `employee_types` | `entity_id`, `code`, `name`, `status`, UQ(`entity_id`,`code`) | row 16 | 11A |
| 94 | `employment_statuses` | `code` UQ, `label`, `counts_as_active` (maps to today's ACTIVE / INACTIVE), `is_system`, `status` | company-wide (row 17) | 11A |
| 95 | `grades` | `entity_id`, `code`, `name`, `description` NULL, `status`, UQ(`entity_id`,`code`) | never changes a salary (row 18) | 11A |
| 96 | `cost_centers` | `entity_id`, `code`, `name`, `status`, UQ(`entity_id`,`code`) | row 19 (add-on) | 11A |
| 97 | `document_types` | `code` UQ, `name`, `hr_only`, `required`, `has_expiry`, `employee_can_upload`, `status` | company-wide (row 20) | 11A |
| 98 | `employee_personal_profiles` | PK `employee_id`, `date_of_birth` NULL, `gender` NULL, `personal_email` NULL, `personal_phone` NULL, `address` NULL, `emergency_name` NULL, `emergency_relation` NULL, `emergency_phone` NULL, `updated_by_user_id`, `updated_at` | private (row 25) | 11B |
| 99 | `employee_employment_records` | `employee_id`, `entity_id`, `effective_from`, `effective_to` NULL, `change_type` (JOINING/CONFIRMATION/PROMOTION/DEMOTION/TRANSFER/CHANGE/SEPARATION), `location_id` NULL, `department_id` NULL, `designation_id` NULL, `employee_type_id` NULL, `grade_id` NULL, `cost_center_id` NULL, `employment_status_id`, `probation_end` NULL, `notice_days` NULL, `relieving_date` NULL, `reason`, `created_by_user_id`, `created_at` | dated history, never rewritten; one record in force per person, entity and date (rows 26, 27, 29, 30) | 11B |
| 100 | `employee_documents` | `employee_id`, `document_type_id`, `title` NULL, `issue_date` NULL, `expiry_date` NULL, `visibility` (HR_ONLY/EMPLOYEE), `review_status` (APPROVED/PENDING/REJECTED), `replaces_document_id` NULL, `storage_key` UQ, `original_name`, `mime_type`, `byte_size`, `checksum`, `uploaded_by_user_id`, `created_at`, `deleted_at` NULL, `deleted_by_user_id` NULL | versions point to the one they replace (rows 35, 36) | 11C |
| 101 | `group_profile` | `code`, `name`, `address`, `email`, `phone`, `status` | one group (row 7) | 11D |
| 102 | `entity_statutory_profiles` | PK `entity_id`, legal name, registered address, jurisdiction, registration no, PAN, TAN, GSTIN, PF code, ESI code, PT registration | private (row 9) | 11D |
| 103 | `entity_financial_years` | `entity_id`, `start_month`, `effective_from` | dated (row 10) | 11D |

## Decisions (answered 2026-11-26)

1. **Starter lists:** seed employee types (Permanent, Contract, Temporary, Probation, Intern — per entity) and employment statuses (Active, On probation, Notice period, Resigned, Relieved, Terminated, each mapped to active / inactive). They can be edited or switched off. Locations, departments, designations, grades, cost centres and document types start empty.
2. **Separation:** when an employment record has a status that counts as inactive, the employee becomes INACTIVE on the relieving date (sign-in stops; history, attendance and payslips stay). Before that date nothing changes.
3. **Job title:** a designation in the employment record fills the employee's job title; people without a designation keep their typed job title.
4. **Scope:** all four sub-stages, one by one (11A → 11B → 11C → 11D), each tested before the next.

## Notes from 11A

- New permissions `org_masters.view` / `org_masters.manage` (Admin; viewing grantable to Managers). Page **HRMS → Organisation**, one tab per list, with search and an active / inactive / all filter.
- One API for all lists: `/org/:kind`. Per-entity lists (locations, departments, designations, employee types, grades, cost centres) need the entity; employment statuses and document types are company-wide.
- Codes are unique within an entity (company-wide for statuses and document types) and saved in capitals. Nothing is ever deleted: records are switched off.
- Departments: optional parent (same entity, active, never a loop — checked up the whole chain) and optional manager (must be assigned to the entity); a department with active sub-departments cannot be switched off. Designations may belong to a department of the same entity.
- Starter lists (decision 1): employment statuses Active, On probation, Notice period, Resigned, Relieved, Terminated — built in: their code cannot change, Active cannot be switched off; employee types Permanent, Contract, Temporary, Probation, Intern for every entity, also for new entities.
- "In use" checks against employee records come with 11B, when employees start pointing at these lists.

## Notes from 11B

- New permissions `employee_hr.view_own` (all roles), `employee_hr.view` (Admin; grantable to Managers for their scope) and `employee_hr.manage` (Admin). Shown on the employee page (HR) and on My profile (the person).
- Personal details are private; the person may change their personal email, phone, address and emergency contact; date of birth and gender are HR only. The audit log records which fields changed, never their values.
- Employment record per entity: the first is the joining; each later record starts after the current one, ends the current one the day before and carries over everything not changed (a promotion only needs the new designation). Masters must belong to that entity and be active. A probation that ended before the new record is not carried over.
- Job title (decision 3): the designation of the record in force (primary entity first) becomes the employee's job title.
- Separation (decision 2): a status that does not count as active needs a relieving date; from that date the person becomes inactive (account disabled, sessions ended) — applied straight away when the date has come, otherwise by the daily worker job. Same rules as a manual deactivation: someone with direct reports, or the last Admin, is not deactivated automatically; the answer (and the worker log) says why.

## Notes from 11C

- New permissions `employee_documents.view_own` (all roles), `employee_documents.view` (Admin; grantable to Managers for their scope) and `employee_documents.manage` (Admin). Shown on the employee page (HR) and on My profile (the person); the expiring list is on HRMS → Organisation → Expiring documents.
- Document types decide the rules: an HR-only type is never shown to the person; a type with an expiry needs an expiry date; only types marked "employee can upload" (and not HR-only) can be uploaded by the person.
- HR uploads are approved straight away; the person's uploads wait for HR to approve or reject (a rejection needs a reason, kept in the audit log). The person can remove their own upload until it is approved.
- Versions: "Replace" uploads a new version of an approved document of the same type; once the new version is approved, the old one moves to the history. Removing hides a document and keeps the file for the record.
- Expiring documents: approved, current documents of active people that have expired or expire within 30 days (the number of days can be changed on the page). Required types without a current document are listed as missing on the person's documents.

## Decisions for 11D (answered 2026-11-26)

5. **Tables 101–103** approved as drafted (group profile; statutory profile with PAN, TAN, GSTIN, PF, ESI and PT references; dated financial-year start month).
6. **Import** covers the organisation lists (locations, departments, designations, employee types, grades, cost centres) and employees.
7. **Group overview** is a new permission `group_overview.view` (Admin; can be granted to Managers); payroll totals also need `payroll_runs.view`.

## Notes from 11D

- Group profile (row 7): HRMS → Group, one group, edited with `entities.manage`.
- Statutory profile (row 9): on each entity, `entity_statutory.view` / `manage`; references saved in capitals; PAN, TAN and GSTIN checked against their format; the audit log names the changed fields, never the numbers.
- Financial year (row 10): a dated start month per entity (e.g. April = April–March); a new setting starts on the first of a later month and never changes the earlier ones. Payroll frequency and cut-off stay in Payroll setup (10B); the time zone stays on the entity.
- Group overview (row 12): headcount, present today, on leave today per entity the user may open; with payroll access also the people, gross and net of the last locked payroll month.
- Import (row 23): download the template, upload an .xlsx or UTF-8 CSV, read the preview (one result per row), then import. Each row runs through the same checks as the screens inside one transaction; the preview always rolls back and the import saves only when every row is valid. Rows may refer to rows earlier in the same file (a parent department, a manager). Employees are created with an INVITED login and a primary assignment to the entity from the joining date; invitations are sent from each employee page.
