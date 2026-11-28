# Database blueprint

Source: requirements Section 9 (33 tables), master prompt "Normalized MySQL design expectations". Status: **approved 15 October 2026** (including the additions in D-21).

## Conventions (all tables)

| Rule | Value |
|---|---|
| Engine / charset / collation | InnoDB, `utf8mb4`, `utf8mb4_unicode_ci` (works on MariaDB 10.4 and MySQL 8) |
| Primary keys | `id BIGINT UNSIGNED AUTO_INCREMENT` (join tables use a composite PK) |
| Naming | `snake_case` tables and columns, plural table names; FK columns end in `_id` |
| Instants | `DATETIME(3)`, always UTC (`created_at`, `updated_at`, `*_at`) |
| Local work dates | `DATE` in the company time zone (`work_date`, `hired_on`, `due_on`) |
| Enums | `VARCHAR` + `CHECK` constraint (easier to extend by migration than `ENUM`); values in UPPER_SNAKE_CASE |
| JSON columns (`*_json`) | Declared `JSON`. MariaDB stores it as `LONGTEXT` with a validity check and returns a **string**, so models parse it in a getter. Never queried inside SQL. |
| Foreign keys | `ON DELETE RESTRICT` by default; never cascade-delete history, audit or security rows |
| Deletes | Business records are deactivated/archived/cancelled, not deleted |
| Tokens | Only SHA-256 hashes are stored, never raw tokens |

## Table list

**Stage** = the stage whose migrations create the table.

### Identity and access — Stage 2

| # | Table | Key columns | Relationships |
|---|---|---|---|
| 1 | `employees` | `employee_code` UQ, `first_name`, `last_name`, `display_name`, `phone` NULL, `job_title` NULL, `hired_on`, `status` (ACTIVE/INACTIVE), `manager_employee_id` NULL, `daily_requirement_override` (INHERIT/REQUIRED/EXEMPT) | self-FK `manager_employee_id → employees.id` (reporting tree) |
| 2 | `users` | `employee_id` UQ, `email` UQ, `password_hash` NULL until activated, `status` (INVITED/ACTIVE/DISABLED), `email_verified_at`, `password_changed_at`, `last_login_at` | 1–1 with `employees` |
| 3 | `roles` | `code` UQ (ADMIN/MANAGER/EMPLOYEE), `name`, `is_system`, **`data_scope`** ➕ | — |
| 4 | `user_roles` | PK(`user_id`,`role_id`) | users N–M roles |
| 5 | `modules` | `code` UQ, `title`, `sort_order`, `active` | — |
| 6 | `resources` | `module_id`, `parent_resource_id` NULL, `code` UQ, `type` (PAGE/FORM/WIDGET/REPORT/API/ACTION), `label`, `active` | module 1–N resources; self-FK parent |
| 7 | `permissions` | `resource_id`, `action_code`, **`description`** ➕, UQ(`resource_id`,`action_code`) | resource 1–N permissions |
| 8 | `role_permissions` | PK(`role_id`,`permission_id`) | roles N–M permissions |
| 9 | `auth_sessions` | `user_id`, `session_token_hash` UQ, `expires_at`, **`last_seen_at`** ➕, `revoked_at` NULL, **`revoked_reason`** ➕, **`device_label`** ➕, `user_agent_hash`, `ip_hash` | user 1–N sessions |
| 10 | `password_reset_tokens` | `user_id`, `token_hash` UQ, `expires_at`, `used_at` NULL | user 1–N |
| 11 | `email_verification_tokens` | `user_id`, `token_hash` UQ, `expires_at`, `used_at` NULL | user 1–N (activation links) |
| 36 ➕ | `user_mfa` | PK `user_id`, `secret_encrypted` (AES-256-GCM, `MFA_SECRET_KEY`), `enabled_at` NULL (empty = set-up not finished), `last_used_step` NULL (no code works twice), `recovery_codes_json` ([{ hash, usedAt }], hashes only), `created_at`, `updated_at` | 1–0..1 with `users` (Stage 5D-1, migration `20261017120000-create-user-mfa.js`) |
| 12 | `audit_logs` | `actor_user_id` NULL, `action`, `resource_type`, `resource_id`, `old_value_json`, `new_value_json`, `reason`, `request_id`, `created_at` | user 1–N (append-only) |
| 13 | `system_settings` | `setting_key` PK, `value_json`, `changed_by_user_id` NULL, `updated_at` | Created in Stage 2 so the effective daily-report requirement can be shown; filled out in Stage 4 |

### Projects and tasks — Stage 3 (projects and project_members built in 3A — migration `20261016110000-create-projects.js`; tasks, task_status_history and task_assignment_history built in 3B exactly as listed — migration `20261016150000-create-tasks.js`; task_comments built in 3C exactly as listed — migration `20261016170000-create-task-comments.js`; task_attachments and `projects.parent_project_id` built 2026-10-20 — [stage-6-plan.md](../architecture/stage-6-plan.md))

| # | Table | Key columns | Relationships |
|---|---|---|---|
| 14 | `projects` | `project_code` UQ, `name`, `description`, `owner_employee_id`, `status`, `priority`, `planned_start_on`, `due_on`, `archived_at` NULL, **`parent_project_id`** NULL ➕ (sub-projects, one level, D-98; FK RESTRICT; migration `20261020100000-add-project-parent.js`) | employee 1–N owned projects; self-FK parent 1–N sub-projects |
| 15 | `project_members` | PK(`project_id`,`employee_id`), `member_role` (LEAD/MEMBER), `joined_at` | projects N–M employees |
| 16 | `tasks` | `task_no` UQ, `project_id` NULL, `title`, `description`, `creator_user_id`, `assignee_employee_id`, `status`, `priority`, `start_on` NULL, `due_at` NULL, `estimated_minutes` NULL, `completed_at` NULL, `row_version`, `group_task_id` NULL (added 2026-10-22, D-115), `approver_employee_id` NULL, `approved_at` NULL, `approved_by_user_id` NULL (added 2026-10-22, D-119 … D-123) | project 1–N (optional); employee 1–N assigned; user 1–N created; the copies of a task given to several people share `group_task_id` = the first copy's id (self-reference); an Employee's task waits for `approver_employee_id` ("Assigned by") with `status` `PENDING_APPROVAL`, then `TODO` (approved: `approved_at`, `approved_by_user_id`) or `REJECTED` — both statuses also allowed in `task_status_history` |
| 17 | `task_status_history` | `task_id`, `from_status`, `to_status`, `changed_by_user_id`, `reason`, `changed_at` | task 1–N (immutable) |
| 18 | `task_assignment_history` | `task_id`, `from_employee_id` NULL, `to_employee_id`, `actor_user_id`, `changed_at` | task 1–N |
| 19 | `task_comments` | `task_id`, `author_user_id`, `body`, `created_at`, `edited_at` NULL, `deleted_at` NULL | task 1–N |
| 20 | `task_attachments` | `task_id`, `uploaded_by_user_id`, `storage_key` UQ (random 32 hex, the file name on disk), `original_name`, `mime_type`, `byte_size`, `checksum` (SHA-256 hex), `created_at`, **`deleted_at`** NULL ➕, **`deleted_by_user_id`** NULL ➕ (removed = hidden; file deleted from disk after 30 days, D-110) | task 1–N (built 2026-10-20, D-103 — migration `20261020110000-create-attachments.js`) |

### Daily reporting and calendar — Stage 4 (all seven built in 4A exactly as listed — migration `20261016190000-create-daily-reporting.js`; policy values are rows in `system_settings`)

| # | Table | Key columns | Relationships |
|---|---|---|---|
| 21 | `work_calendars` | `name`, `timezone`, `active_from`, `active_to` NULL, `is_default` | — |
| 22 | `work_calendar_days` | PK(`calendar_id`,`weekday_iso` 1–7), `is_working` | calendar 1–7 days |
| 23 | `calendar_holidays` | `calendar_id`, `holiday_date`, `name`, `is_working_override`, UQ(`calendar_id`,`holiday_date`) | calendar 1–N |
| 24 | `daily_reports` | `employee_id`, `work_date`, `status` (DRAFT/SUBMITTED), `summary`, `blockers`, `next_plan`, `no_work_reason`, `submitted_at`, `first_submitted_at`, **`is_late`** ➕, **`cutoff_at`** ➕, **`submit_source`** (MANUAL/AUTO, D-146) ➕, **`auto_filled_at`** NULL (D-144) ➕, UQ(`employee_id`,`work_date`) | employee 1–N |
| 25 | `daily_report_entries` | `daily_report_id`, `task_id` NULL, `project_id` NULL, `work_type`, `description`, `minutes_spent` NULL, `progress_note`, `sort_order`, **`source`** (MANUAL/AUTO, D-144) ➕ | report 1–N; task/project optional |
| 37 ➕ | `daily_report_attachments` | `daily_report_id`, `uploaded_by_user_id`, `storage_key` UQ, `original_name`, `mime_type`, `byte_size`, `checksum`, `created_at`, `deleted_at` NULL, `deleted_by_user_id` NULL — like table 20 | report 1–N (D-103 — migration `20261020110000-create-attachments.js`) |
| 26 | `daily_report_revisions` | `daily_report_id`, `actor_user_id`, `revision_no`, `changed_at`, `change_reason`, `before_json`, `after_json` | report 1–N |
| 27 | `daily_report_exceptions` | `employee_id`, `work_date`, `reason_code`, `note`, `approved_by_user_id`, UQ(`employee_id`,`work_date`) | employee 1–N excused days |
| 35 ➕ | `daily_compliance_days` | `employee_id`, `work_date`, `day_kind` (WORKING/WEEKEND/HOLIDAY), `was_required`, `was_active`, `had_started`, `cutoff_at`, `state` (SUBMITTED/SUBMITTED_LATE/MISSING/EXCUSED/NON_WORKING/NOT_REQUIRED/BEFORE_START), `expected`, `daily_report_id` NULL, `source` (AUTO/BACKFILL/LATE_REPORT/EXCUSE/RECALCULATED), `frozen_at`, `created_at`, `updated_at`, UQ(`employee_id`,`work_date`) | employee 1–N saved finished days; report 0–1 |

Built in 4E (migration `20261017090000-create-daily-compliance-days.js`): `daily_compliance_days` — one row per employee per **finished** work date, with the rules of that day and the result (risk R-21, D-70 … D-73). Index (`work_date`,`state`) for the Stage 5 reports; CHECK constraints on `day_kind`, `state` and `source`; `daily_report_id` is set to NULL if a report is ever deleted.

### Notifications and operations — Stage 4 (notification_rules, notifications, notification_outbox and job_executions built in 4C exactly as listed — migration `20261016230000-create-notifications.js`; notification_deliveries and email_settings in 4D)

| # | Table | Key columns | Relationships |
|---|---|---|---|
| 28 | `notification_rules` | `event_code` UQ, `enabled`, `lead_minutes`, `grace_minutes`, `escalation_minutes`, `channel_config_json` | — |
| 29 | `notifications` | `recipient_user_id`, `event_code`, `entity_type`, `entity_id`, `title`, `body`, `read_at` NULL, `idempotency_key` UQ | user 1–N |
| 30 | `notification_deliveries` | `notification_id`, `channel`, `attempt_no`, `status`, `error_code`, `sent_at`, `attempted_at` | notification 1–N |
| 31 | `notification_outbox` | `event_type`, `aggregate_type`, `aggregate_id`, `event_payload_json`, `event_key` UQ, `available_at`, `dispatched_at` NULL | written in the same transaction as the business change |
| 32 | `job_executions` | `job_code`, `logical_key` UQ, `scheduled_for`, `started_at`, `finished_at`, `status`, `detail_json` | scheduler lock + idempotency |
| 33 | `email_settings` | `provider`, `from_name`, `from_address`, `host`, `port`, `username`, `encrypted_secret_ref`, `tls_mode`, `active` | — |
| 34 ➕ | `notification_preferences` | PK(`user_id`,`event_code`), `email_enabled`, `updated_at` | user 1–N; no row = email on (D-67) |

Built in 4D (migration `20261016235000-create-email.js`): `email_settings`, `notification_deliveries` (UQ(`notification_id`,`channel`,`attempt_no`) so two workers cannot send one email twice) and `notification_preferences`. Email templates are stored in `notification_rules.channel_config_json` (`email`, `emailSubject`, `emailBody`). `encrypted_secret_ref` holds the AES-256-GCM-encrypted SMTP password (`v1:iv:tag:data`); the key is `EMAIL_SECRET_KEY` in `server/.env`, never in the database.

➕ = column **added** to the spec's table dictionary in Stage 0 — approved in ([D-21](../architecture/open-decisions.md#d-21)):

- `roles.data_scope` — the spec defines scopes (3.2) but no column to store them.
- `auth_sessions.last_seen_at` — needed to enforce the idle timeout (AUTH-001).
- `auth_sessions.revoked_reason`, `auth_sessions.device_label`, `permissions.description` — small additions made while building Stage 2A (see [stage-2-tables.md](stage-2-tables.md)).
- `notification_preferences` (table 34) — NOT-002 asks for personal notification preferences and the spec has no table for them; approved by the product owner on 2026-10-16.
- `user_mfa` (table 36) — optional two-step sign-in for Admins (D-90, AUTH-003, spec 10.1 "optional MFA for privileged accounts"); approved by the product owner on 2026-10-17, recovery codes as a JSON list of hashes.
- `daily_compliance_days` (table 35) — risk R-21: without it, past compliance is re-judged with today's rules; approved by the product owner on 2026-10-16 (Stage 4E).
- `daily_reports.is_late`, `daily_reports.cutoff_at` — DAY-006 says "store lateness"; saving the cutoff that applied at submission keeps old reports correct if the Admin later changes the cutoff time.

### HRMS Attendance — Stage 7

> **Approved by the product owner on 2026-11-25.** Plan and decisions: [stage-7-attendance-plan.md](../architecture/stage-7-attendance-plan.md).
>
> **Built:** 38–40 in 7A (migration `20261125100000-create-hrms-foundation.js`, seeder `20261125100100-hrms-foundation-catalog.js` with the entities OES and OSPL). `entities.default_shift_id` / `default_attendance_policy_id` are added in 7B / 7C together with the tables they point to; `logo_storage_key` exists but the logo upload comes with payslips.
> 41–44 and `entities.default_shift_id` built in 7B (migration `20261125120000-create-shifts-holidays.js`, seeder `20261125120100-shifts-holidays-catalog.js`). Weekly offs live in `shift_weekdays.is_week_off` (plan decision 3). `employee_shift_assignments.ended_at` marks an assignment cancelled before it started.
> 45, 46 and 48 built in 7C (migration `20261125140000-create-attendance-core.js`, seeder `20261125140100-attendance-catalog.js` with the 8 statuses). Changes made in 7C, reported to the product owner: `attendance_policies.absent_below_minutes` dropped (below the half-day minutes is absent, so it had no effect); `full_day_minutes` / `half_day_minutes` nullable = taken from the shift (minimum minutes / half of it); added `overnight_window_minutes` default 240 and `created_by_user_id`; `attendance_statuses` got `is_system`. `entities.default_attendance_policy_id` is **not** added: entity policies are effective-dated versions, so the version in force on a date is the default. `attendance_days.status_code` is a foreign key to `attendance_statuses.code`.
> 47 and 49 built in 7D (migration `20261125160000-create-attendance-punches.js`, seeder `20261125160100-attendance-days-catalog.js`). `attendance_punches` has no `updated_at` (rows are never edited, only voided); `attendance_day_revisions` is append-only.
> 51 and 52 built in 7E (migration `20261125180000-create-attendance-imports.js`, seeder `20261125180100-attendance-imports-catalog.js`); the same migration adds the foreign key `attendance_punches.import_row_id → attendance_import_rows.id`.
> 50 built in 7F (migration `20261125200000-create-attendance-month-locks.js`, seeder `20261125200100-attendance-months-catalog.js`). The nightly switch is the `system_settings` row `attendance.nightly_calculation` (off by default); the processing history uses `job_executions` (`ATTENDANCE_DAILY`). **All Stage 7 tables (38–52) are now built.**

| # | Table | Key columns | Relationships | Sub-stage |
|---|---|---|---|---|
| 38 | `entities` | `code` UQ, `name`, `entity_type` (SCHOOL/COMPANY/OTHER), `timezone`, `address` NULL, `email` NULL, `phone` NULL, `logo_storage_key` NULL, `status` (ACTIVE/INACTIVE), `default_attendance_policy_id` NULL, `default_shift_id` NULL | — | 7A |
| 39 | `employee_entity_assignments` | `employee_id`, `entity_id`, `is_primary`, `effective_from` DATE, `effective_to` DATE NULL, `created_by_user_id` | employee 1–N, entity 1–N; one primary assignment at a time (checked in the service; there is no portable partial unique index) | 7A |
| 40 | `employee_module_access` | PK `employee_id`, `tasks_enabled`, `hrms_enabled`, `effective_from`, `updated_by_user_id`, `updated_at` | 1–0..1 with `employees`; no row = Tasks only (today's behaviour) | 7A |
| 41 | `shifts` | `entity_id`, `code`, `name`, `start_time` TIME, `end_time` TIME, `break_minutes`, `expected_minutes`, `min_minutes`, `is_overnight`, `status`, UQ(`entity_id`,`code`) | entity 1–N | 7B |
| 42 | `shift_weekdays` | PK(`shift_id`,`weekday_iso` 1–7), `start_time` NULL, `end_time` NULL, `break_minutes` NULL, `is_week_off` | shift 1–7; NULL time = use the shift default; this table also holds the weekly offs (question 3) | 7B |
| 43 | `employee_shift_assignments` | `employee_id`, `entity_id`, `shift_id`, `assignment_type` (REGULAR/TEMPORARY), `effective_from`, `effective_to` NULL, `reason` NULL, `created_by_user_id`, `ended_at` NULL | employee 1–N; no overlapping assignments of the same type (checked in the service); TEMPORARY beats REGULAR | 7B |
| 44 | `entity_holidays` | `entity_id`, `holiday_date`, `name`, `holiday_type` (PUBLIC/OPTIONAL/COMPULSORY), `is_paid`, `overrides_week_off`, `status`, UQ(`entity_id`,`holiday_date`) | entity 1–N (question 1) | 7B |
| 45 | `attendance_statuses` | `code` UQ (PRESENT/ABSENT/HALF_DAY/LEAVE/HOLIDAY/WEEK_OFF/MISSING_PUNCH/PENDING), `label`, `pay_category` (PAID/UNPAID/NONE), `active` | seeded; the codes the engine uses cannot be deactivated | 7C |
| 46 | `attendance_policies` | `entity_id`, `employee_id` NULL (employee override), `name`, `method` (FIRST_LAST/PAIRS), `full_day_minutes` NULL, `half_day_minutes` NULL, `break_method` (FIXED/ACTUAL), `max_break_minutes` NULL, `grace_in_minutes`, `grace_out_minutes`, `overnight_window_minutes`, `effective_from`, `effective_to` NULL, `status` | entity 1–N; optional employee 1–N; validation: half-day ≤ full-day; FIRST_LAST needs FIXED breaks; one active policy per scope and date | 7C |
| 47 | `attendance_punches` | `employee_id`, `entity_id`, `attendance_date`, `punch_at` DATETIME(3) UTC, `punch_type` (IN/OUT/UNKNOWN), `source` (MANUAL/IMPORT/BIOMETRIC), `import_row_id` NULL, `created_by_user_id` NULL, `voided_at` NULL, `voided_by_user_id` NULL, `void_reason` NULL, `created_at` | employee 1–N; never edited — a correction voids a punch and adds a new one; biometric raw evidence gets its own table in the later biometric build | 7D |
| 48 | `attendance_days` | `employee_id`, `entity_id`, `attendance_date`, `shift_id` NULL, `policy_id` NULL, `scheduled_start_at` NULL, `scheduled_end_at` NULL, `effective_in_at` NULL, `effective_out_at` NULL, `break_minutes`, `expected_minutes`, `worked_minutes`, `late_minutes`, `late_applicable_minutes`, `early_minutes`, `early_applicable_minutes`, `short_minutes`, `payable_units` DECIMAL(4,2), `status_code`, `needs_review`, `review_reason` NULL, `has_manual_override`, `rule_snapshot_json`, `calculated_at`, `row_version`, UQ(`employee_id`,`entity_id`,`attendance_date`) | employee 1–N; status → `attendance_statuses.code`; replaced (not added to) on each recalculation | 7C/7D |
| 49 | `attendance_day_revisions` | `attendance_day_id`, `actor_user_id` NULL (NULL = system recalculation), `action` (CREATE/CORRECT/RECALCULATE/LOCK/REOPEN), `before_json`, `after_json`, `reason`, `request_id`, `created_at` | day 1–N (append-only) | 7D |
| 50 | `attendance_month_locks` | `entity_id`, `period_month` CHAR(7) 'YYYY-MM', `status` (OPEN/APPROVED/LOCKED), `unresolved_count`, `approved_by_user_id` NULL, `approved_at` NULL, `locked_by_user_id` NULL, `locked_at` NULL, `reopen_reason` NULL, `reopened_by_user_id` NULL, `reopened_at` NULL, UQ(`entity_id`,`period_month`) | entity 1–N | 7F |
| 51 | `attendance_import_batches` | `entity_id`, `uploaded_by_user_id`, `original_name`, `status` (VALIDATED/SUBMITTED/APPROVED/REJECTED/APPLIED), `upload_reason`, `total_rows`, `valid_rows`, `invalid_rows`, `duplicate_rows`, `conflict_rows`, `decided_by_user_id` NULL, `decided_at` NULL, `decision_remark` NULL, `created_at` | entity 1–N | 7E |
| 52 | `attendance_import_rows` | `batch_id`, `row_no`, `employee_code`, `employee_id` NULL, `attendance_date` NULL, `in_at` NULL, `out_at` NULL, `reason` NULL, `result` (VALID/INVALID/DUPLICATE/CONFLICT/APPLIED/FAILED), `error_message` NULL | batch 1–N | 7E |

Reused, not new: the processing history (row 99) uses the existing `job_executions` table; the audit (row 190) uses `audit_logs`; the new permissions are rows in `modules`/`resources`/`permissions`.

MariaDB 10.4 / MySQL 8 notes: `TIME`, `DECIMAL` and `CHECK` work the same on both (CHECK is enforced since MariaDB 10.2). There are no partial or functional indexes (MySQL 8 only), so the "one primary entity" and "no overlapping assignment" rules are checked in a transaction with `SELECT … FOR UPDATE`.

### HRMS Leave — Stage 8

> **Approved by the product owner on 2026-11-25.** Plan and decisions: [stage-8-leave-plan.md](../architecture/stage-8-leave-plan.md).
>
> **Built:** 53–55 in 8A (migration `20261125220000-create-leave-setup.js`, seeder `20261125220100-leave-setup-catalog.js`; no leave types seeded). `leave_ledger_entries.leave_request_id` gets its foreign key in 8C with `leave_requests`.
> 56–59 built in 8C (migration `20261126090000-create-leave-requests.js`, seeder `20261126090100-leave-requests-catalog.js`). Who cancelled a request is kept in `leave_request_history` (no extra column).

| # | Table | Key columns | Relationships | Sub-stage |
|---|---|---|---|---|
| 53 | `leave_types` | `entity_id`, `code`, `name`, `is_paid`, `allows_half_day`, `counts_non_working_days` (weekly offs / holidays inside a leave count as leave), `allow_negative_balance`, `status`, UQ(`entity_id`,`code`) | entity 1–N | 8A |
| 54 | `leave_policies` | `entity_id`, `leave_type_id`, `employee_id` NULL (override), `entitlement_days` DECIMAL(5,2), `accrual_cycle` (YEARLY/MONTHLY/NONE), `max_balance` NULL, `carry_forward_max` NULL (0 = none), `is_paid_override` NULL (row 112), `min_service_days` NULL, `effective_from`, `effective_to` NULL, `status`, `created_by_user_id` | type 1–N; optional employee 1–N; one active per scope and date | 8A |
| 55 | `leave_ledger_entries` | `employee_id`, `entity_id`, `leave_type_id`, `entry_type` (OPENING/ACCRUAL/CARRY_FORWARD/EXPIRY/USE/REVERSAL/ADJUSTMENT), `units` DECIMAL(6,2) signed, `effective_date`, `period_key` NULL (e.g. `2026` / `2026-11`), `leave_request_id` NULL, `reason`, `created_by_user_id` NULL, `created_at`; UQ(`employee_id`,`leave_type_id`,`entry_type`,`period_key`) for accrual / carry / expiry postings | append-only; balance = SUM(units) | 8A/8B |
| 56 | `leave_requests` | `request_no` UQ, `employee_id`, `entity_id`, `leave_type_id`, `from_date`, `to_date`, `from_part` (FULL/SECOND_HALF), `to_part` (FULL/FIRST_HALF), `units` DECIMAL(5,2), `is_paid` (resolved when applied), `reason`, `status` (PENDING/APPROVED/REJECTED/CANCELLED), `approver_user_id` NULL, `decided_at`, `decision_remark`, `cancelled_at`, `cancel_reason`, `row_version` | employee 1–N | 8C |
| 57 | `leave_request_days` | `leave_request_id`, `employee_id`, `leave_date`, `part` (FULL/FIRST_HALF/SECOND_HALF), `units` (1 / 0.5 / 0 for non-counted days), `active` (false after reject / cancel) | request 1–N; overlap check per person, date and half | 8C |
| 58 | `leave_request_history` | `leave_request_id`, `from_status` NULL, `to_status`, `actor_user_id`, `remark`, `created_at` | request 1–N (append-only, row 129) | 8C |
| 59 | `leave_request_attachments` | `leave_request_id`, `uploaded_by_user_id`, `storage_key` UQ, `original_name`, `mime_type`, `byte_size`, `checksum`, `created_at`, `deleted_at` NULL, `deleted_by_user_id` NULL — like table 20 | request 1–N (question 3: yes) | 8C |

Attendance link (8D): no new table. `attendance_days` gets its LEAVE status from `leave_request_days` during the calculation, so recalculating a day always reflects the approved leave.

### HRMS Biometric — Stage 9

> **Approved by the product owner on 2026-11-26.** Plan and decisions: [stage-9-biometric-plan.md](../architecture/stage-9-biometric-plan.md).
>
> **Built:** 60–62 in 9A (migration `20261126120000-create-biometric-setup.js`, seeder `20261126120100-biometric-catalog.js`), with a unique key on `biometric_devices` (`ip_address`, `port`) so one device cannot be registered twice.
> 63 and 64 built in 9B (migration `20261126140000-create-biometric-intake.js`). `biometric_raw_punches.device_time` is the device's own text (VARCHAR(19)), never changed; the repeat window is the `system_settings` row `biometric.repeat_minutes` (default 2).
> 65 built in 9C (migration `20261126160000-create-biometric-recovery.js`). **All Stage 9 tables (60–65) are now built.**
> 61a approved by the product owner on 2026-11-28 and built (migration `20261130090000-create-biometric-device-entities.js`): one physical device can serve several entities. The migration adds one row per existing device for its owner entity, so single-entity devices behave as before. A punch is counted in the entity that employs the person on its attendance date; a person in two served entities goes by the shift window that contains the punch, otherwise the raw punch is kept as CONFLICT with the note "Needs entity review:" (no attendance) and is picked up again by reprocess.

| # | Table | Key columns | Relationships | Sub-stage |
|---|---|---|---|---|
| 60 | `biometric_collectors` | `code` UQ, `machine_label`, `credential_hash` UQ (SHA-256 of the key; the key is shown once), `credential_hint` (last 4), `credential_rotated_at`, `status` (ACTIVE/REVOKED), `last_heartbeat_at` NULL, `heartbeat_json` NULL (queue size, failed, version, uptime), `created_by_user_id` | — | 9A |
| 61 | `biometric_devices` | `entity_id`, `collector_id`, `code` UQ, `name`, `model`, `serial_no` NULL, `ip_address`, `port`, `location_label` NULL, `go_live_at` NULL (no ingestion before it, row 85), `status` (ACTIVE/INACTIVE), `last_connected_at`, `last_event_at`, `last_error` NULL, `retained_count` NULL, `clock_offset_seconds` NULL, `clock_checked_at` NULL | owner entity 1–N (its timezone reads the device clock); collector 1–N (one owner per device); serves entities through 61a | 9A |
| 61a | `biometric_device_entities` | `device_id`, `entity_id`, `created_by_user_id` NULL, `created_at`; UQ(`device_id`,`entity_id`) | every entity a device serves, the owner included (shared device); all must use the owner's timezone | 9 add-on |
| 62 | `employee_biometric_ids` | `employee_id`, `device_id`, `device_user_id` VARCHAR(32), `effective_from`, `effective_to` NULL, `created_by_user_id` | employee 1–N, device 1–N; the same device user ID may repeat on other devices; no overlap per device + ID (row 32) | 9A |
| 63 | `biometric_upload_batches` | `collector_id`, `batch_key` (the collector's id), `received_at`, `record_count`, `accepted`, `duplicate`, `invalid`, `unmapped`, `skipped_before_go_live`, `failed`, UQ(`collector_id`,`batch_key`) | collector 1–N | 9B |
| 64 | `biometric_raw_punches` | `device_id`, `collector_id`, `observation_key` (the collector's record id), `device_event_key` NULL, `device_user_id`, `device_time` (the device's own date-time text, unchanged), `punch_at` UTC, `punch_code` NULL, `verify_mode` NULL, `batch_id`, `received_at`, `result` (MAPPED/UNMAPPED/BEFORE_GO_LIVE/INVALID/REPEAT/CONFLICT), `employee_id` NULL, `attendance_punch_id` NULL, `note` NULL; UQ(`collector_id`,`observation_key`); UQ(`device_id`,`device_event_key`) | device 1–N; batch 1–N; append-only except the mapping result | 9B |
| 65 | `biometric_recovery_requests` | `device_id`, `from_at`, `to_at`, `status` (QUEUED/IN_PROGRESS/DONE/FAILED), `requested_by_user_id` NULL (NULL = automatic), `picked_at`, `finished_at`, `result_json` NULL | device 1–N (row 83: the collector polls the queue) | 9C |

Attendance link: a matched raw punch creates one `attendance_punches` row (`source` BIOMETRIC) and points to it, so the evidence and the punch used for the calculation stay connected.

### HRMS Payroll — Stage 10

> **Approved by the product owner on 2026-11-26.** Plan and decisions: [stage-10-payroll-plan.md](../architecture/stage-10-payroll-plan.md). The add-on tables of 10G (payroll queries, full and final settlements) are drafted separately later.
>
> **Built:** 66–71 in 10A (migration `20261127090000-create-salary-setup.js`, seeder `20261127090100-salary-setup-catalog.js`; no components or rates seeded). The approval remark of a salary change is kept in the audit log (no extra column). Amounts never reach the audit log; the bank account number is AES-256-GCM encrypted with `PAYROLL_SECRET_KEY`.
> 86–89 approved 2026-11-26 and built in 10G (migration `20261127210000-create-payroll-addons.js`, seeder `20261127210100-payroll-addons-catalog.js`). `payroll_queries.payroll_line_id` has no foreign key (lines are rebuilt when a reopened payroll is recalculated). Reconciliation uses `salary_payments` (no table). **All Stage 10 tables (66–89) are built.**
> 84, 85 built in 10F (migration `20261127190000-create-payslips-payments.js`, seeder `20261127190100-payslips-catalog.js`). Recalculating a draft now keeps each person's `payroll_employees` row (payslips and payments point to it) and replaces only its results and lines. The entity logo upload uses the existing `entities.logo_storage_key`.
> 80–83 built in 10D (migration `20261127150000-create-payroll-entries.js`, seeder `20261127150100-payroll-entries-catalog.js` with `payroll_entries.view` / `manage` / `approve`). A reversal is its own `employee_penalties` row (status REVERSED, `reverses_penalty_id` set, no `previous_amount`); an amendment has `previous_amount`.
> 77–79 built in 10C (migration `20261127130000-create-payroll-runs.js`, seeder `20261127130100-payroll-runs-catalog.js` with `payroll_runs.view` / `payroll_runs.process`). Net rounding is kept in `payroll_employees.snapshot_json` (no extra line type).
> 72–76 built in 10B (migration `20261127110000-create-payroll-rules.js`; no new permissions — they use `payroll_setup.*`; nothing seeded). `statutory_rules.base_component_ids` is a JSON column read through the shared JSON getter (MariaDB returns JSON as text).

| # | Table | Key columns | Notes | Sub-stage |
|---|---|---|---|---|
| 66 | `salary_components` | `entity_id`, `code`, `name`, `kind` (EARNING/DEDUCTION/EMPLOYER_CONTRIBUTION), `nature` (FIXED/VARIABLE), `is_taxable`, `affected_by_lop` (reduced for absent / unpaid days), `display_order`, `status`, UQ(`entity_id`,`code`) | row 140 | 10A |
| 67 | `salary_structures` | `entity_id`, `code`, `name`, `applicable_category` NULL, `effective_from`, `effective_to` NULL, `status`, UQ(`entity_id`,`code`) | row 141 | 10A |
| 68 | `salary_structure_components` | `structure_id`, `component_id`, `calc_method` (FIXED/PERCENT/FORMULA/BALANCE), `amount` NULL, `percent` NULL, `percent_of_component_id` NULL, `formula` NULL, `sequence`, UQ(`structure_id`,`component_id`) | BALANCE = whatever is left of the base amount (e.g. "Special allowance"); formulas are checked for loops when saved | 10A |
| 69 | `employee_salary_assignments` | `employee_id`, `entity_id`, `structure_id`, `base_amount` DECIMAL(12,2) (monthly gross), `effective_from`, `effective_to` NULL, `change_type` (INITIAL/INCREASE/DECREASE/PROMOTION/CORRECTION), `reason`, `status` (PENDING/APPROVED/REJECTED), `approved_by_user_id` NULL, `approved_at` NULL, `created_by_user_id` | a revision is a new row; old rows are never rewritten; no overlapping approved rows (rows 142, 143) | 10A |
| 70 | `salary_holds` | `employee_id`, `entity_id`, `from_month`, `reason`, `created_by_user_id`, `released_at` NULL, `released_by_user_id` NULL, `release_reason` NULL | held salary is calculated but not paid / exported (row 143) | 10A |
| 71 | `employee_payroll_profiles` | PK `employee_id`, `pan` NULL, `uan` NULL, `esic_no` NULL, `pf_applicable`, `esic_applicable`, `pt_applicable`, `bank_name` NULL, `bank_account_enc` NULL (encrypted), `bank_account_hint` NULL (last 4), `ifsc` NULL, `account_holder` NULL, `updated_by_user_id`, `updated_at` | bank account stored encrypted with a key from `.env` (rows 146, 166) | 10A |
| 72 | `payroll_settings` | `entity_id`, `period_start_day` (1 = calendar month), `attendance_cutoff_day` NULL, `payment_day` NULL, `divisor_method` (CALENDAR_DAYS/FIXED_DAYS/WORKING_DAYS), `fixed_divisor` NULL, `rounding` (NONE/NEAREST_RUPEE), `effective_from`, `effective_to` NULL | rows 144, 145 (cycle and proration in one place) | 10B |
| 73 | `statutory_rules` | `entity_id`, `rule_type` (PF/ESIC/PT/LWF/OTHER), `name`, `employee_rate` NULL, `employer_rate` NULL, `base_component_ids` JSON, `base_ceiling` NULL, `eligibility_max_gross` NULL, `deduction_component_id`, `employer_component_id` NULL, `effective_from`, `effective_to` NULL, `status` | rates entered by you, nothing pre-filled (row 146) | 10B |
| 74 | `statutory_slabs` | `rule_id`, `from_amount`, `to_amount` NULL, `amount`, `month` NULL (a different amount in one month, e.g. February) | Professional Tax / LWF slabs | 10B |
| 75 | `payroll_penalty_rules` | `entity_id`, `employee_id` NULL (override), `penalty_type` (LATE/EARLY/SHORT_HOURS), `method` (NONE/PER_MINUTE/FIXED_PER_DAY/HALF_DAY_AFTER_N/FULL_DAY_AFTER_N), `value` NULL, `free_occurrences` NULL, `after_n` NULL, `effective_from`, `effective_to` NULL, `status` | employee rule wins over the entity rule (row 147); uses the minutes attendance already worked out | 10B |
| 76 | `payroll_adjustment_types` | `entity_id`, `code`, `name`, `kind` (EARNING/DEDUCTION), `component_id` NULL, `reason_required`, `status`, UQ(`entity_id`,`code`) | row 149 | 10B |
| 77 | `payroll_runs` | `entity_id`, `period_month` CHAR(7), `from_date`, `to_date`, `status` (DRAFT/APPROVED/LOCKED), `calculated_at` NULL, `approved_by_user_id`, `approved_at`, `locked_by_user_id`, `locked_at`, `reopen_reason`, `reopened_by_user_id`, `reopened_at`, `row_version`, UQ(`entity_id`,`period_month`) | one run per entity and month (row 150) | 10C |
| 78 | `payroll_employees` | `run_id`, `employee_id`, `salary_assignment_id` NULL, `period_days`, `payable_days`, `lop_days`, `gross`, `total_deductions`, `employer_contributions`, `net_pay`, `on_hold`, `exceptions_json` NULL, `snapshot_json`, `calculated_at`, UQ(`run_id`,`employee_id`) | one row per person per month; replaced while DRAFT | 10C |
| 79 | `payroll_lines` | `payroll_employee_id`, `component_id` NULL, `line_type` (EARNING/DEDUCTION/EMPLOYER), `source_type` (STRUCTURE/LOP/ATTENDANCE_PENALTY/STATUTORY/PENALTY/ADJUSTMENT/LOAN), `source_ref`, `label`, `amount` DECIMAL(12,2), `basis_json` NULL (dates, minutes, rule), UQ(`payroll_employee_id`,`source_type`,`source_ref`) | the unique key is what makes "charged only once" hold (rows 153, 157) | 10C |
| 80 | `employee_penalties` | `employee_id`, `entity_id`, `penalty_date`, `category`, `amount`, `reason`, `policy_basis`, `status` (PROPOSED/APPROVED/REJECTED/REVERSED), `proposed_by_user_id`, `decided_by_user_id` NULL, `decided_at` NULL, `decision_remark` NULL, `reverses_penalty_id` NULL, `previous_amount` NULL, `charged_run_id` NULL | amend / reverse are new rows pointing back (rows 155, 156) | 10D |
| 81 | `employee_penalty_attachments` | like the leave attachments table (59) | supporting file (row 155) | 10D |
| 82 | `payroll_adjustments` | `employee_id`, `entity_id`, `period_month`, `adjustment_type_id`, `amount`, `explanation`, `status` (PENDING/APPROVED/REJECTED/CANCELLED), `created_by_user_id`, `approved_by_user_id` NULL, `approved_at` NULL, `charged_run_id` NULL | incentive, bonus, arrears, recovery (row 157) | 10D |
| 83 | `employee_loans` | `employee_id`, `entity_id`, `loan_type` (LOAN/ADVANCE), `principal`, `instalment`, `start_month`, `status` (PENDING/ACTIVE/CLOSED/CANCELLED), `reason`, `approved_by_user_id` NULL, `approved_at` NULL, `created_by_user_id` | balance = principal − instalments in **locked** payrolls; never deducts more than the balance (row 148) | 10D |
| 84 | `payslips` | `payroll_employee_id`, `version`, `status` (PUBLISHED/WITHDRAWN), `storage_key`, `published_by_user_id`, `published_at`, `withdrawn_by_user_id` NULL, `withdrawn_at` NULL, `withdraw_reason` NULL | PDF file kept in the existing file storage (rows 163, 164) | 10F |
| 85 | `salary_payments` | `payroll_employee_id` UQ, `status` (PENDING/PAID/ON_HOLD), `paid_amount` NULL, `paid_on` NULL, `reference` NULL, `remarks` NULL, `updated_by_user_id`, `updated_at` | payment never changes the calculated salary (row 165) | 10F |
| 86 | `payroll_queries` | `employee_id`, `entity_id`, `payroll_employee_id` (the approved month asked about), `payroll_line_id` NULL (the item), `issue_type` (WRONG_AMOUNT/MISSING_ITEM/DEDUCTION/OTHER), `description`, `status` (OPEN/IN_REVIEW/RESOLVED/REJECTED), `response` NULL, `adjustment_id` NULL (when resolved with an adjustment), `responded_by_user_id` NULL, `responded_at` NULL, `created_at`, `updated_at` | only for a month with a published payslip; any change to pay goes through an approved adjustment (row 139) | 10G |
| 87 | `payroll_query_attachments` | like the leave attachments table (59) | the attachment of row 139 | 10G |
| 88 | `bank_payment_exports` | `entity_id`, `run_id`, `format`, `employee_count`, `total_amount`, `checksum`, `created_by_user_id`, `created_at`, `status` (GENERATED/CANCELLED) | the file itself is **not stored** (it holds full account numbers); it is produced again on download, from approved amounts only (row 166) | 10G |
| 89 | `final_settlements` | `employee_id`, `entity_id`, `exit_date`, `status` (DRAFT/APPROVED/PAID/CANCELLED), `salary_due`, `leave_encashment_days`, `leave_encashment_amount`, `loan_recovery`, `other_earnings`, `other_deductions`, `net_amount`, `lines_json`, `reason`, `created_by_user_id`, `approved_by_user_id` NULL, `approved_at` NULL, `paid_on` NULL, `created_at`, `updated_at` | row 168; separation history is kept | 10G |

### HRMS Organisation and employee HR profile — Stage 11

> **Approved by the product owner on 2026-11-26.** Plan and decisions: [stage-11-organisation-plan.md](../architecture/stage-11-organisation-plan.md). The few columns of 11D (group profile, entity statutory profile) are drafted separately.
>
> **Built:** 90–97 in 11A (migration `20261128090000-create-org-masters.js`, seeder `20261128090100-org-masters-catalog.js` with `org_masters.view` / `org_masters.manage`, the 6 starter employment statuses and 5 starter employee types per entity; a new entity gets the starter types too).
> 101–103 built in 11D (migration `20261128150000-create-group-entity-profile.js`, seeder `20261128150100-group-entity-catalog.js` with `entity_statutory.view` / `manage` and `group_overview.view`). The import needs no table: it checks by creating the rows in a transaction that is rolled back.
> 100 built in 11C (migration `20261128130000-create-employee-documents.js`, seeder `20261128130100-employee-documents-catalog.js` with `employee_documents.view_own` / `view` / `manage`). Files are stored like task attachments (random key under UPLOAD_DIR, checked by content).
> 98, 99 built in 11B (migration `20261128110000-create-employee-hr-profile.js`, seeder `20261128110100-employee-hr-catalog.js` with `employee_hr.view_own` / `view` / `manage`). The daily worker job `HR_EFFECTIVE_CHANGES` applies records that became due (job title, separation).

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
| 101 | `group_profile` | `code`, `name`, `address` NULL, `email` NULL, `phone` NULL, `status`, `updated_by_user_id`, `updated_at` | one group (row 7) | 11D |
| 102 | `entity_statutory_profiles` | PK `entity_id`, `legal_name` NULL, `registered_address` NULL, `jurisdiction` NULL, `registration_no` NULL, `pan` NULL, `tan` NULL, `gstin` NULL, `pf_code` NULL, `esi_code` NULL, `pt_registration` NULL, `updated_by_user_id`, `updated_at` | private (row 9) | 11D |
| 103 | `entity_financial_years` | `entity_id`, `start_month` (1–12), `effective_from`, `created_by_user_id`, `created_at`, UQ(`entity_id`,`effective_from`) | dated, never rewritten (row 10); payroll cycle and cut-off stay in `payroll_settings` | 11D |

### Employee requests and approvals — Stage 12 (approved 2026-11-26, plan `docs/architecture/stage-12-requests-plan.md`)

> 107–109 built in 12B (migration `20261129110000-create-hr-requests.js`, seeder `20261129110100-hr-requests-catalog.js` with `hr_requests.submit_own` / `approve` / `view_all`). `leave_requests` got a model association to `entities` (no column change).
> 104–106 built in 12A (migration `20261129090000-create-request-setup.js`, seeder `20261129090100-request-setup-catalog.js` with the four built-in request types and `request_setup.view` / `manage`, `approval_delegations.manage_own`).

| # | Table | Key columns | Relationships / notes | Sub-stage |
|---|---|---|---|---|
| 104 | `request_types` | `code` UQ, `name`, `kind` (REGULARIZATION/SHIFT_CHANGE/OVERTIME/COMP_OFF/GENERAL), `needs_attachment`, `is_system`, `status` | company-wide (row 21); the four built-in kinds seeded | 12A |
| 105 | `approval_steps` | `entity_id`, `request_type_id`, `step_order`, `approver_kind` (REPORTING_MANAGER/ROLE/EMPLOYEE), `approver_role_code` NULL, `approver_employee_id` NULL, `status`, UQ(`entity_id`,`request_type_id`,`step_order`) | row 126; no steps = reporting manager | 12A |
| 106 | `approval_delegations` | `delegator_employee_id`, `delegate_employee_id`, `from_date`, `to_date`, `request_type_id` NULL (all), `reason`, `created_by_user_id`, `revoked_at` NULL, `created_at` | row 128 | 12A |
| 107 | `hr_requests` | `request_no` UQ, `entity_id`, `employee_id`, `request_type_id`, `from_date`, `to_date`, `details_json`, `reason`, `status` (PENDING/APPROVED/REJECTED/CANCELLED), `current_step`, `applied_at` NULL, `apply_result_json` NULL, `submitted_by_user_id`, `created_at`, `updated_at` | row 122 | 12B |
| 108 | `hr_request_actions` | `request_id`, `step_order` NULL, `action` (SUBMITTED/APPROVED/REJECTED/CANCELLED/APPLIED/APPLY_FAILED), `actor_user_id` NULL, `on_behalf_of_employee_id` NULL, `remark` NULL, `created_at` | append-only (row 129) | 12B |
| 109 | `hr_request_attachments` | `request_id`, `uploaded_by_user_id`, `storage_key` UQ, `original_name`, `mime_type`, `byte_size`, `checksum`, `created_at`, `deleted_at` NULL, `deleted_by_user_id` NULL — like table 59 | request 1–N | 12B |

### Notifications and operational alerts — Stage 13 (approved 2026-11-26, plan `docs/architecture/stage-13-alerts-plan.md`)

> 110 built in 13B (migration `20261129150000-create-operational-alerts.js`, seeder `20261129150100-alerts-catalog.js` with `alerts.view` / `configure` and the OPERATIONAL_ALERT notification rule). Thresholds: `system_settings` key `alerts.thresholds`.

| # | Table | Key columns | Relationships / notes | Sub-stage |
|---|---|---|---|---|
| 110 | `operational_alerts` | `alert_type` (COLLECTOR_OFFLINE/UPLOAD_FAILED/RECOVERY_FAILED/APPROVAL_BACKLOG/ATTENDANCE_NOT_LOCKED/PAYROLL_NOT_LOCKED), `entity_id` NULL, `subject_key`, `severity` (INFO/WARNING/CRITICAL), `status` (OPEN/RESOLVED), `title`, `details_json`, `first_seen_at`, `last_seen_at`, `resolved_at` NULL, `acknowledged_by_user_id` NULL, `acknowledged_at` NULL, `open_key` NULL UQ | one open alert per problem (row 191); thresholds in `system_settings` | 13B |

## ER diagrams

### Identity and access (Stage 2)

```mermaid
erDiagram
  employees ||--o{ employees : "manages"
  employees ||--|| users : "has login"
  users ||--o{ user_roles : ""
  roles ||--o{ user_roles : ""
  roles ||--o{ role_permissions : ""
  permissions ||--o{ role_permissions : ""
  modules ||--o{ resources : "contains"
  resources ||--o{ resources : "parent of"
  resources ||--o{ permissions : "has actions"
  users ||--o{ auth_sessions : "signs in"
  users ||--o{ password_reset_tokens : ""
  users ||--o{ email_verification_tokens : ""
  users ||--o| user_mfa : "two-step sign-in"
  users |o--o{ audit_logs : "acts"
  users |o--o{ system_settings : "changes"

  employees {
    bigint id PK
    varchar employee_code UK
    varchar display_name
    varchar status
    bigint manager_employee_id FK "NULL = top of tree"
    varchar daily_requirement_override
  }
  users {
    bigint id PK
    bigint employee_id FK,UK
    varchar email UK
    varchar password_hash "NULL until activated"
    varchar status
  }
  roles {
    bigint id PK
    varchar code UK
    varchar data_scope
  }
  user_roles {
    bigint user_id PK,FK
    bigint role_id PK,FK
  }
  modules {
    bigint id PK
    varchar code UK
  }
  resources {
    bigint id PK
    bigint module_id FK
    bigint parent_resource_id FK
    varchar code UK
    varchar type
  }
  permissions {
    bigint id PK
    bigint resource_id FK
    varchar action_code
  }
  role_permissions {
    bigint role_id PK,FK
    bigint permission_id PK,FK
  }
  auth_sessions {
    bigint id PK
    bigint user_id FK
    char session_token_hash UK
    datetime expires_at
    datetime last_seen_at
    datetime revoked_at
  }
  password_reset_tokens {
    bigint id PK
    bigint user_id FK
    char token_hash UK
    datetime expires_at
    datetime used_at
  }
  email_verification_tokens {
    bigint id PK
    bigint user_id FK
    char token_hash UK
    datetime expires_at
    datetime used_at
  }
  user_mfa {
    bigint user_id PK
    text secret_encrypted
    datetime enabled_at
    bigint last_used_step
    json recovery_codes_json
  }
  audit_logs {
    bigint id PK
    bigint actor_user_id FK
    varchar action
    varchar resource_type
    varchar resource_id
    varchar request_id
  }
  system_settings {
    varchar setting_key PK
    json value_json
    bigint changed_by_user_id FK
  }
```

### Projects and tasks (Stage 3)

```mermaid
erDiagram
  employees ||--o{ projects : "owns"
  projects ||--o{ project_members : ""
  employees ||--o{ project_members : ""
  projects |o--o{ tasks : "optional link"
  employees ||--o{ tasks : "assigned"
  users ||--o{ tasks : "created"
  tasks ||--o{ task_status_history : ""
  tasks ||--o{ task_assignment_history : ""
  tasks ||--o{ task_comments : ""
  tasks ||--o{ task_attachments : ""
  tasks |o--o{ tasks : "copies (group_task_id)"
  employees |o--o{ tasks : "approves (approver_employee_id)"

  projects {
    bigint id PK
    varchar project_code UK
    bigint owner_employee_id FK
    varchar status
    datetime archived_at
  }
  project_members {
    bigint project_id PK,FK
    bigint employee_id PK,FK
    varchar member_role
  }
  tasks {
    bigint id PK
    varchar task_no UK
    bigint project_id FK "NULL = standalone"
    bigint creator_user_id FK
    bigint assignee_employee_id FK
    bigint group_task_id FK "NULL = one person"
    bigint approver_employee_id FK "Assigned by; NULL = no approval"
    datetime approved_at
    bigint approved_by_user_id FK
    varchar status
    datetime due_at
    int row_version
  }
  task_status_history {
    bigint id PK
    bigint task_id FK
    varchar from_status
    varchar to_status
    bigint changed_by_user_id FK
  }
  task_assignment_history {
    bigint id PK
    bigint task_id FK
    bigint from_employee_id FK
    bigint to_employee_id FK
    bigint actor_user_id FK
  }
  task_comments {
    bigint id PK
    bigint task_id FK
    bigint author_user_id FK
  }
  task_attachments {
    bigint id PK
    bigint task_id FK
    varchar storage_key UK
    datetime deleted_at "NULL = shown"
  }
```

### Daily reporting, calendar and notifications (Stage 4)

```mermaid
erDiagram
  employees ||--o{ daily_reports : "submits"
  daily_reports ||--o{ daily_report_entries : ""
  tasks |o--o{ daily_report_entries : "optional"
  projects |o--o{ daily_report_entries : "optional"
  daily_reports ||--o{ daily_report_revisions : ""
  employees ||--o{ daily_report_exceptions : "excused on"
  employees ||--o{ daily_compliance_days : "saved days"
  daily_reports |o--o| daily_compliance_days : "result of"
  work_calendars ||--|{ work_calendar_days : ""
  work_calendars ||--o{ calendar_holidays : ""
  users ||--o{ notifications : "receives"
  notifications ||--o{ notification_deliveries : "attempts"

  daily_reports {
    bigint id PK
    bigint employee_id FK
    date work_date
    varchar status
    datetime submitted_at
    boolean is_late
  }
  daily_report_entries {
    bigint id PK
    bigint daily_report_id FK
    bigint task_id FK
    bigint project_id FK
    int minutes_spent
  }
  daily_report_revisions {
    bigint id PK
    bigint daily_report_id FK
    int revision_no
  }
  daily_report_exceptions {
    bigint id PK
    bigint employee_id FK
    date work_date
  }
  work_calendars {
    bigint id PK
    varchar timezone
    boolean is_default
  }
  work_calendar_days {
    bigint calendar_id PK,FK
    tinyint weekday_iso PK
    boolean is_working
  }
  calendar_holidays {
    bigint id PK
    bigint calendar_id FK
    date holiday_date
  }
  notifications {
    bigint id PK
    bigint recipient_user_id FK
    varchar idempotency_key UK
    datetime read_at
  }
  notification_deliveries {
    bigint id PK
    bigint notification_id FK
    varchar status
  }
  notification_outbox {
    bigint id PK
    varchar event_key UK
    datetime dispatched_at
  }
  job_executions {
    bigint id PK
    varchar logical_key UK
    varchar status
  }
  notification_rules {
    bigint id PK
    varchar event_code UK
  }
  email_settings {
    bigint id PK
    varchar encrypted_secret_ref
  }
```

## Indexes (Section 9.3)

| Table | Index | Purpose |
|---|---|---|
| employees | UQ(`employee_code`); (`manager_employee_id`,`status`) | Codes; reporting-tree lookups |
| users | UQ(`email`); UQ(`employee_id`) | Login; 1–1 link |
| auth_sessions | UQ(`session_token_hash`); (`user_id`,`revoked_at`) | Session lookup; "log out everywhere" |
| audit_logs | (`resource_type`,`resource_id`,`created_at`); (`actor_user_id`,`created_at`) | History of one record; actions of one user |
| tasks | UQ(`task_no`); (`assignee_employee_id`,`status`,`due_at`); (`project_id`,`status`); (`creator_user_id`,`created_at`) | My/team tasks; project views |
| daily_reports | UQ(`employee_id`,`work_date`); (`work_date`,`status`) | One per day; compliance views |
| daily_report_entries | (`daily_report_id`,`task_id`) | Entries per report |
| daily_report_exceptions | UQ(`employee_id`,`work_date`) | One excuse per day |
| daily_compliance_days | UQ(`employee_id`,`work_date`) (4E); (`work_date`,`state`) | One saved result per person per day — two workers cannot save a day twice; compliance reports |
| daily_report_revisions | UQ(`daily_report_id`,`revision_no`) (4A) | Two saves can never get the same revision number |
| calendar_holidays | UQ(`calendar_id`,`holiday_date`) | One entry per date |
| notifications | (`recipient_user_id`,`read_at`,`created_at`); UQ(`idempotency_key`) | Inbox; no duplicates |
| job_executions | UQ(`logical_key`) | Scheduler idempotency |
| notification_outbox | UQ(`event_key`); (`dispatched_at`,`available_at`) | Dedup; worker polling |

## Integrity rules

- An employee cannot manage themselves, and loops are prevented in the service inside a transaction. (This cannot be a CHECK constraint: MySQL 8 forbids CHECK constraints that reference an AUTO_INCREMENT column, although MariaDB allows it.)
- `users.employee_id` is NOT NULL and UNIQUE: every login belongs to exactly one employee.
- CHECK constraints for every status / enum column (supported and enforced on MariaDB 10.4 and MySQL ≥ 8.0.16).
- `tasks.row_version` increases on every update; updates use `WHERE id = ? AND row_version = ?` to detect concurrent edits.
- Cross-table rules (assignee in scope, project membership, report entry task belongs to the same employee's visible work) are enforced in services and covered by tests.

## MariaDB vs MySQL 8 notes for this schema

| Feature used | MariaDB 10.4 | MySQL 8 | Note |
|---|---|---|---|
| Recursive CTE (reporting tree) | ✅ | ✅ | Same SQL works on both |
| CHECK constraints | ✅ enforced | ✅ enforced (8.0.16+) | — |
| `JSON` column type | Stored as `LONGTEXT` + `json_valid` check | Native JSON | Models parse in getters; no JSON SQL functions used |
| `DATETIME(3)` | ✅ | ✅ | — |
| Descending / functional indexes | ❌ | ✅ | Not used |
| `utf8mb4_0900_ai_ci` collation | ❌ | ✅ | Not used — `utf8mb4_unicode_ci` everywhere |
