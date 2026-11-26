# Stage 13 — HRMS notifications and operational alerts (plan)

Spreadsheet rows 36 (expiring documents), 188 (approval and notification settings) and 191 (operational alerts).
Built on the Stage 4 notification infrastructure: `notification_rules` (on / off, timings, channels, email
templates), `notifications` (bell), `notification_preferences` (each person's email choices) and the email sender.

## Sub-stages

| Sub-stage | What | Rows |
|---|---|---|
| **13A** HR notification rules ✅ built 2026-11-26 | The HRMS events become notification rules the Admin can switch on / off and send by email: request waiting for approval, request decided, approval reminder (with its interval, row 188), document expiring (row 36: HR and the person, a set number of days before), document waiting for review. Default email texts. The request reminder and the new expiring-documents job read their timings from the rules. | 36, 188 |
| **13B** Operational alerts | A worker check (every 15 minutes) opens one alert per problem and closes it when the problem is gone, so nobody gets the same alert twice (row 191): collector offline, failed uploads, unrecovered gaps (failed recovery), approval backlog, payroll blockers (attendance of last month not locked after the payroll cut-off day; approved payroll not locked). Thresholds are settings. The people responsible are notified when an alert opens; an **Alerts** page lists open and closed alerts and lets them acknowledge one. | 191 |

## Proposed new table (110)

| # | Table | Key columns | Notes | Sub-stage |
|---|---|---|---|---|
| 110 | `operational_alerts` | `alert_type` (COLLECTOR_OFFLINE / UPLOAD_FAILED / RECOVERY_FAILED / APPROVAL_BACKLOG / ATTENDANCE_NOT_LOCKED / PAYROLL_NOT_LOCKED), `entity_id` NULL, `subject_key` (e.g. collector id, entity + month), `severity` (INFO / WARNING / CRITICAL), `status` (OPEN / RESOLVED), `title`, `details_json`, `first_seen_at`, `last_seen_at`, `resolved_at` NULL, `acknowledged_by_user_id` NULL, `acknowledged_at` NULL, `open_key` NULL UQ (= type + subject while open; NULL when resolved) | one open alert per problem (no duplicates); history kept | 13B |

Thresholds are stored in the existing `system_settings` (no new table): minutes before a collector counts as offline,
days before a request counts as backlog and how many, and the payroll cut-off day reuses `payroll_settings`.

## Decisions

Answered 2026-11-26:

1. **Scope:** table 110 approved; 13A then 13B, each tested before the next.
2. **Recipients:** by permission — collector and upload alerts to people with biometric monitoring access, the approval backlog to request setup managers, payroll blockers to payroll processors; new permission `alerts.view` for the Alerts page.
3. **Channels:** in-app and email, through the existing email sender and each person's email choices; the Admin can switch email off per alert type in Notification settings.
4. **Expiring documents:** a reminder 30 days before (changeable in Notification settings) and one on the day of expiry, to HR and to the person (only for documents the person may see).

## Notes from 13A

- Five new notification rules (seeder `20261129130100-hrms-notification-rules.js`; existing rules are not touched): **HR request waiting for approval**, **HR request decided**, **HR request still waiting** (reminder; "Remind every" = its interval, default 1 day — row 188), **Document waiting for review**, **Document expiring** (lead time default 30 days — decision 4). All are in-app and email by default; the Admin switches each on / off, changes the email text and timing in **Settings → Notifications**, and each person can turn the emails off in **Email choices**.
- A rule that is switched off sends nothing (in-app or email). The request reminder now follows its rule: requests waiting longer than the interval at the same step are reminded once per interval.
- Documents: an employee's upload tells HR (people with `employee_documents.manage` who look after that person; HRMS on). A daily worker job `DOCUMENT_EXPIRY_REMINDERS` tells HR and — for documents the person may see — the person, once at the lead time and once on the day of expiry; replaced documents and inactive people are skipped.
- Rule timings can now be up to 90 days (was 14) so the expiry lead time fits; the email-choices list takes up to 60 events.
