# Stage 7 plan — HRMS Attendance core

Status: **APPROVED by the product owner on 2026-11-25** (plan and tables #38–#52 in [schema-blueprint.md](../database/schema-blueprint.md#hrms-attendance--stage-7)).

Source: `OlivePulse_HRMS_Functional_Requirements.xlsx` (project root, 193 rows). Decided with the product owner on 2026-11-25:

- **Scope of this build = attendance core.** These spreadsheet rows are in scope:
  - 1–5: HRMS entry, sidebar, module access, entity selector, role home
  - 8 and 11: entity master and entity defaults
  - 39–48: shifts, weekly offs, holidays
  - 49–54: attendance statuses and policies, grace, overnight
  - 86–99: daily attendance and the calculation engine
  - 100–108: manual entry, corrections and Excel import
  - 132–133: My Attendance and My Shift/Holiday calendar
  - 173–174 and 181: attendance reports
- **Entities are added now.** Every shift, holiday, policy and attendance row belongs to one entity (Olive English School, Olivesoft Software Pvt. Ltd.).
- **Later builds, not part of this plan:**
  - biometric devices and the collector (rows 59–85)
  - leave (rows 109–121)
  - the request and approval centre (rows 122–129)
  - payroll and payslips (rows 140–169)
  - overtime and deduction money rules (rows 55–58, 94–95 amounts)
  - branches, departments, designations and documents (rows 13–38)

  The tables below leave room for all of these. For example, `attendance_days.source` already allows `BIOMETRIC`.

## Sub-stages

Each sub-stage ends with the usual file list, commands and test checklist, and I stop for you to test it.

| Sub-stage | What you get | Spreadsheet rows |
|---|---|---|
| **7A** Foundation ✅ built 2026-11-25 | `entities` table and an Entities admin page; per-employee module access (Tasks / HRMS / both); an "HRMS" group in the pill top bar and the Ctrl K palette; an entity selector; new HRMS permissions (`hrms.view`, `entities.*`, `module_access.manage`) in the existing permission matrix (the `attendance.*` permissions come with 7C–7F); a role-based HRMS home with real data only. | 1–5, 8, 11 |
| **7B** Shifts & calendar ✅ built 2026-11-25 | Shift master with per-weekday timings and week-off days; individual and bulk shift assignment; temporary shift overrides; holiday master per entity; a month calendar that shows shifts, week-offs and holidays. | 39–43, 45, 46, 48 |
| **7C** Policies & engine ✅ built 2026-11-25 | Attendance status master and attendance policy master (first-IN/last-OUT or IN/OUT pairs, thresholds, break method, grace in/out, overnight window). One **central calculation service**, with automated tests for late, early, short-hours, half-day, missing punches and cross-midnight shifts. | 49–54, 88–94, 96 |
| **7D** Attendance screens ✅ built 2026-11-25 | Admin manual entry and timing corrections (a reason is required and every change goes to an immutable revision history). Daily attendance register, monthly calendar, My Attendance (read-only for employees), and protection of manual corrections. | 86–87, 90, 97, 100–102, 108, 132–133 |
| **7E** Excel import ✅ built 2026-11-25 | Download a template, upload it, see a preview (valid / invalid / duplicate / conflict), then submit, approve and view import history with downloadable errors. | 103–107 |
| **7F** Month lock & reports ✅ built 2026-11-25 | Approve, lock and reopen a month (with a reason and an audit entry). Processing history. Reports: daily/monthly attendance; late, early, short-hours and missing punches; correction audit. Excel export. | 98–99, 173–174, 181–182 |

## Notes from 7B

- One flow assigns a shift to one person or many: **Preview** shows each person's result (nothing saved), **Save** saves each person on its own, so one conflict never blocks the others (row 42).
- A new *regular* shift automatically ends the open-ended regular shift before it (history kept). Any other overlap is refused.
- The bulk selection is by person; filtering by department waits for the department master (rows 13–15, later build).
- Rotating rosters (row 44, add-on) and recurring holidays (row 47, add-on) are not built.
- The month calendar shows "Not in this entity" for days outside the employee's entity assignment.

## Notes from 7C

- The calculation is one pure function (`server/src/modules/hrms/attendanceEngine.js`) with its own tests; `attendance.service.js` resolves the schedule and policy, calls it and stores the day (replace, never add; rule snapshot kept).
- Thresholds: worked ≥ full-day minutes → Present (1); ≥ half-day minutes → Half day (0.5); less → Absent. Empty thresholds come from the shift (full = minimum minutes, half = half of it).
- Late/early: the actual minutes are always stored; past the grace, **all** the minutes count (not only those beyond the grace). Open question to the product owner.
- Breaks: FIXED = the span minus the shift break; ACTUAL (pairs only) = the gaps between pairs. Never both.
- One punch, an unpaired IN/OUT, or punches without a type → flagged for review; a missing punch never produces hours.
- Weekly offs and holidays keep their status even with punches (worked time is recorded for overtime later).
- The policy page has "Try this policy": the real calculation on sample punches, nothing saved (row 58).

## Notes from 7D

- Manage Attendance sets the punches of a day: the active punches are voided (kept, with the reason), the new ones are saved as MANUAL, the day is recalculated and marked "Corrected" (`has_manual_override`). A reason is required. Every change is a revision (before / after / who / why) and an audit entry.
- **Calculate** (`attendance.recalculate`) calculates everyone of the entity for up to 31 days from their active punches; days without punches become Absent; corrected days keep their mark; a revision is written only when the result changed. A nightly automatic run comes with the processing history in 7F.
- Status override by hand (row 101 "effective attendance status") is not built: the status always follows the punches and the rules. Leave will set LEAVE days when the leave module comes.
- Bug fixed in 7D: the 7C model shared one column definition between the minute columns of `attendance_days`; stored days could read the wrong column. No real data was affected (days could not be stored from the app before 7D).

## Notes from 7E

- Package added: `exceljs` 4.4.0 (latest stable on npm; approved in the plan). `npm audit` reports no vulnerabilities.
- Template: Attendance sheet (code, date, IN, OUT, OUT next day, reason; text columns), "How to fill", and the People of the entity in scope.
- One row = one person-day with IN and OUT (both required). Checks: code known and in scope, active, in the entity on the date, real date not in the future, valid times, OUT after IN (Y = next day). Same person-day twice → DUPLICATE; a day that already has attendance → CONFLICT (never overwritten; correct it on the day page).
- Approve applies each ready row in its own transaction as IMPORT punches, through the same calculation as manual entry (history entry "Excel import #id: reason", marked corrected).
- The uploader may approve their own file (one Admin must be able to work alone). Open question to the product owner: should self-approval be blocked when there is a second approver?
- No go-live date check yet: the go-live watermark comes with the biometric build (row 85).

## Notes from 7F

- Month lifecycle: OPEN → APPROVED (only after the month's last day, with no day to check and no uncalculated workday) → LOCKED; APPROVED or LOCKED → OPEN by Reopen with a reason. Approved and locked months refuse corrections, imports (row FAILED) and recalculation (skipped). The check sits in the one save path (`recalcWithRevision`), so no route can bypass it.
- Nightly calculation: the worker runs `ATTENDANCE_DAILY` once a day (after 00:00 UTC = 05:30 India) and calculates the last two finished days of every active entity. **Off by default**: without devices, every day without punches would become Absent. Switched on in HRMS → Attendance processing.
- Reports read the saved day results (never recalculated for a report), only for people in the viewer's scope, at most 62 days, as a table or Excel: attendance, late, early, short hours, missing punches, days to check, corrections and imports.
- Managers get `attendance_reports.view` (their team); approval, processing and imports stay Admin-only by default.

## Key design rules

- **One processed row per employee, entity and shift date** (`attendance_days`). The date is the shift's *start* date, so an overnight shift that ends at 06:00 belongs to the previous day.
- **Full date-times, never "HH:MM" text.** IN/OUT are stored as UTC `DATETIME(3)` and shown in the entity's time zone.
- **Inputs and results are kept apart.** Punch inputs (manual now, biometric later) are separate from the calculated result. Recalculating *replaces* the derived numbers; it never adds to them. Each day keeps a snapshot of the rules that were used.
- **Precedence:** a temporary shift beats a regular shift, which beats the entity default. An employee-specific policy beats the entity policy.
- **Missing punches are never guessed.** A day with only an IN or only an OUT becomes `MISSING_PUNCH` and needs review. It never becomes a full day.
- **Locked month = read-only.** Changing a locked month needs a reopen with a reason and is audited.
- **Every list and every API call is filtered by entity on the server.** Out-of-scope records return 404, the same as today.
- **Design:** built only from the existing shared components in `components/ui` and `components/layout`. Every colour is a token, both themes are supported, and there is no fake data.

## Decisions (answered 2026-11-25)

Answers: 1 → **(a)** separate `entity_holidays`; 2 → **(b)** keep Admin/Manager/Employee, grant `attendance.*` permissions in the matrix; 3 → **yes**, weekly offs on `shift_weekdays`; 4 → **yes**, `exceljs`; 5 → **Asia/Kolkata** for both entities.

Original questions:

1. **Holidays.** Stage 4 already has `work_calendars` and `calendar_holidays` for daily-report compliance. Should attendance (a) use its own per-entity holiday table (proposed: `entity_holidays`), or (b) reuse the existing calendar, with one calendar per entity?
   *My suggestion: (a), and keep daily reports unchanged.*
2. **Roles.** The spreadsheet names HR Admin, Payroll Admin, Entity Admin and Group Admin. Should I (a) add these as new roles, or (b) keep Admin, Manager and Employee and give out the new `attendance.*` permissions through the existing permission matrix?
   *My suggestion: (b) for now. Payroll roles come with payroll.*
3. **Weekly offs.** Is it OK to set weekly offs per shift and weekday (a "week-off" tick in the shift's weekday table) instead of a separate weekly-off master?
   *This covers row 45's "by shift" and keeps one source of truth.*
4. **Excel library.** Is it OK to add the `exceljs` npm package to the server for the template, the import and the exports?
5. **Entity time zone.** Which time zone does each entity use? The current default work calendar's time zone is UTC unless an Admin has changed it. Each entity stores its own time zone.
