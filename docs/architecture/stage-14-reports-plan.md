# Stage 14 — HRMS dashboards and reports (plan)

Spreadsheet rows 170–183. Many reports already exist from earlier stages; this stage fills the gaps. No new tables:
every report reads stored results (attendance days, leave ledger, payroll lines, employment records), never
recalculates on export (row 174), and respects entity and people scope (row 185).

## What exists already

| Row | Report | Where |
|---|---|---|
| 171 | Group dashboard | 11D — HRMS → Group |
| 173, 174 | Daily attendance, late / early / short / missing | 7F — Attendance reports (Excel) |
| 175 (part) | Approved overtime | 12C — Request register → Overtime |
| 176 | Leave balance / utilisation | 8E — Leave reports (Excel) |
| 177 | Salary register | 10E — Payroll register (Excel) |
| 180 | Biometric sync / recovery | 9C — Sync report (Excel) |
| 181 | Corrections / approval audit | 7F corrections report, 12B request history, audit log |

## Sub-stages

| Sub-stage | What | Rows |
|---|---|---|
| **14A** Dashboard and people ✅ built 2026-11-26 | Entity HRMS dashboard on HRMS home: today's headcount (active / inactive), present, absent, on leave, late, missing punches; requests and leave waiting; holidays of the next 30 days; for payroll users the last payroll month (status, people, net). Employee and organisation report: people of an entity with location, department, designation, type, grade, employment status, joining date, manager; filters; Excel. No private fields (personal details, statutory numbers, salary). | 170, 172 |
| **14B** Attendance and pay reports ✅ built 2026-11-26 | Monthly attendance summary per person (present, half days, absent, leave, holidays, week-offs, late / early / short minutes, payable days); weekly-off and holiday work (days worked on a week-off or holiday, with approved overtime beside it); deduction report across months by type (loss of pay, attendance penalties, manual penalties, adjustments, loans, statutory) with the source of each; statutory contribution report per month and rule (employee and employer share). Excel for all. Payroll reports only for payroll users. | 173, 175, 178, 179 |
| **14C** Report centre ✅ built 2026-11-26 | One page listing every HRMS report the user may open, grouped (people, attendance, leave, requests, payroll, biometric), each with its filters and Excel / PDF download. | 182 (183 per decision) |

## Decisions

Answered 2026-11-26:

1. **Scope:** approved; 14A → 14B → 14C, each tested before the next.
2. **PDF:** for the summaries only — monthly attendance summary, deduction report and statutory contribution report; detailed day lists stay Excel.
3. **Email of reports (row 183, add-on):** not now; people download reports themselves.

## Notes from 14A

- **HRMS home** shows the entity dashboard for people with `attendance.view_team` (Managers: their team; Admins: everyone): active and inactive people, today's present / half day / absent / on leave / late / missing punches / pending review (from the calculated days — a day not yet calculated is not counted), requests and leave waiting, the next 30 days' holidays and, for payroll users only, the latest payroll month.
- **Employee and organisation report** (HRMS → People report, `employee_hr.view`): one row per person of the entity in scope with the employment record in force and the joining date (the JOINING record, else the hire date); filters for status, department, location and designation; Excel. No personal details, statutory numbers or salary (row 172).

## Notes from 14B

- **Monthly attendance summary** (row 173): per person in scope, the days by status, worked hours, late / early / short minutes (only those beyond the grace) and payable days, added up from the calculated days. "To review" counts missing punches and days waiting for review. Excel and PDF.
- **Weekly-off and holiday work** (row 175): calculated days with status WEEK_OFF or HOLIDAY that still have worked minutes, with the approved overtime request of that day beside them, so approved (payable) overtime is told apart from extra work that was only recorded. Excel.
- **Deduction report** (row 178) and **statutory contribution report** (row 179): read the payroll lines of APPROVED and LOCKED payroll months only (never a draft); people in scope; files need `payroll_runs.export`. Each deduction keeps its type and source reference (detail sheet in Excel). Statutory: base, employee share and employer share per rule. Excel and PDF.
- PDFs (decision 2): landscape A4 tables with headings repeated on each page, page numbers and totals (`services/tablePdf.js`); amounts as plain numbers, like the payslip.

## Notes from 14C

- **HRMS → HRMS reports** (`/hrms/reports`, everyone with HRMS): one page listing every HRMS report the user may open, grouped (people and organisation, attendance, leave, requests, payroll, biometric), each with what it shows, the formats it downloads in and a link to its page and filters. A report the user may not open is not listed; the server checks the same permissions on every report.
- Client only: no new routes or tables. Emailing reports (row 183) is not built (decision 3).
