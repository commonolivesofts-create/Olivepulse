# Stage 15 — Security, settings and acceptance (plan)

Spreadsheet rows 184–193, the last HRMS rows. No new tables: roles and permissions are rows in the existing
`roles` / `permissions` tables.

## Already in place

| Row | Requirement | Where |
|---|---|---|
| 185 | Entity and employee row-level access | every service checks the entity and the people scope on the server |
| 187 | Collector credentials | 9A / 9B (revocable keys, hashed, rate-limited) |
| 188 | Approval and notification settings | 12A, 13A |
| 189 | Sync, duplicate and recovery settings | 9C |
| 190 | HRMS activity log | audit log on every change (sensitive values recorded as field names only) |
| 191 | Operational alerts | 13B |

## Sub-stages

| Sub-stage | What | Rows |
|---|---|---|
| **15A** Roles and rights ✅ built 2026-11-26 | Two new roles, **HR Admin** and **Payroll Admin**, with company-wide data and HRMS permissions only (never security or system settings). The places that today check for the Admin role are reviewed: HRMS ones also accept the new roles where it fits; security / system ones stay Admin-only. Two rights are split out: reopening an attendance month (`attendance_months.reopen`) and seeing raw biometric punches (`biometric.view_raw`); existing holders keep them. A test proves that personal details, statutory numbers, salary and secrets never appear in the audit log. | 184, 186, 190 |
| **15B** Acceptance ✅ built 2026-11-26 | One end-to-end acceptance suite for the HRMS across modules: cross-midnight shifts, overlapping scans, collector retries and duplicates, collector outage and recovery, manual versus recovered punches, multi-entity policies, leave and payroll locks, employee scope. A test matrix in `docs/testing`. A backup, retention and migration checklist in `docs/deployment`. | 192, 193 |

## Decisions (answered 2026-11-26)

1. **Roles:** add HR Admin and Payroll Admin as roles (company-wide data, HRMS permissions only).
2. **Rights:** split `attendance_months.reopen` and `biometric.view_raw`; whoever has the old permission today keeps the new one, so nothing changes for anyone.
3. **Scope:** 15A then 15B, each tested before the next.

## Notes from 15A

- Seeder `20261129170100-hrms-roles-catalog.js`: adds the roles HR Admin and Payroll Admin (data scope ALL), the permissions `attendance_months.reopen` and `biometric.view_raw` (copied to every role that had `attendance_months.approve` / `biometric.view`), and the staff roles' grants (`HRMS_STAFF_GRANTS` in `accessCatalog.js`). Details in `roles-and-access.md`.
- Admin checks reviewed: security, role changes, two-step sign-in, projects and tasks stay Admin-only; the HRMS places that meant "sees everything" (alerts, the approvals inbox, HRMS always on, notification recipients) now use company-wide data instead of the Admin role.
- Audit test (row 190): personal details, phone, address, statutory numbers and passwords never appear in the audit log (`tests/security.hrms.test.js`).

## Notes from 15B

- `server/tests/acceptance.hrms.test.js`: three journeys across modules — device to attendance (batch retry, overlapping uploads, night shift across midnight), collector outage and recovery (one alert, recovery fills the gap, alert closes) and manual versus recovered with a locked month (the hand correction wins; an approved request is not applied to a locked month; employee scope).
- `docs/testing/hrms-acceptance.md`: the row-193 matrix — 22 cases, each with the test that proves it, plus four manual checks with the real device.
- `docs/deployment/go-live-checklist.md` → "HRMS — data protection and migrations" (row 192): test migrations on a database copy, keep `PAYROLL_SECRET_KEY` safely off the server, uploads in the backup, retention of HR history.
