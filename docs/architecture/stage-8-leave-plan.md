# Stage 8 plan — HRMS Leave

Status: **APPROVED by the product owner on 2026-11-25** (plan and tables #53–59 in [schema-blueprint.md](../database/schema-blueprint.md#hrms-leave--stage-8)).

Source: `OlivePulse_HRMS_Functional_Requirements.xlsx`, section 11 (rows 109–121), plus row 134 (Apply leave / My balances) and row 176 (leave report). Builds on Stage 7: entities, the schedule (weekly offs and holidays) and the attendance calculation.

## Scope

In:

| Area | Rows |
|---|---|
| Leave types per entity: paid/unpaid, half day allowed, how weekly offs and holidays inside a leave count | 109 |
| Entity leave policy: entitlement, yearly or monthly credit, maximum balance, carry-forward | 110 |
| Employee override of entitlement and of paid/unpaid | 111, 112 |
| Simple eligibility: minimum service days, negative balance allowed or not | 113 (basic part) |
| Allocation, accrual and carry-forward, idempotent per period | 114, 115 |
| Leave ledger: every credit, use, reversal and adjustment as its own entry; balance = sum | 116 |
| Apply (full or half days), approve or reject, cancel (with balance reversal) | 117–119, 134 |
| Manual balance adjustment with reason | 120 |
| My leave, team leave calendar, leave register and balance report (Excel) | 121, 176 |
| Attendance: approved leave makes the day **On leave** (or half leave + half worked) and recalculates it | 118 |

Not in this stage:
- the shared request centre and approval workflow configuration (rows 122–129, a later build: leave uses its own simple approval now)
- encashment (payroll)
- delegation
- document-type eligibility rules

## Sub-stages

Each sub-stage ends with the usual file list, commands and checklist, and I stop for you to test it.

| Sub-stage | What you get |
|---|---|
| **8A** Leave setup ✅ built 2026-11-25 | Leave types, entity policies and employee overrides; the leave ledger with opening balances and manual adjustments; balances per person. |
| **8B** Accrual ✅ built 2026-11-25 | Yearly/monthly credit and year-end carry-forward / expiry, posted once per period (a button for a period, and the worker each night when switched on). |
| **8C** Requests ✅ built 2026-11-26 | Apply (dates, full / first half / second half), working-day count from the schedule, balance and overlap checks, approve / reject / cancel with history, My leave. |
| **8D** Attendance link ✅ built 2026-11-26 | Approved leave turns the days into On leave (paid or unpaid), half leave combines with half a day worked; approving or cancelling recalculates the days; locked months refuse leave changes. |
| **8E** Calendar & reports ✅ built 2026-11-26 | Team leave calendar, leave register, balance and utilisation report with Excel. |

## Notes from 8A

- Leave permissions are in the `hrms` permission module, so they follow the person's HRMS access like attendance.
- Opening balance: once per person, leave type and year; later changes are adjustments (row 116: corrections are entries, never edits).
- An adjustment may not take a balance below zero unless the leave type allows a negative balance.
- Balances are per calendar year: each year starts from its opening and carried-forward entries (carry-forward arrives in 8B).

## Notes from 8B

- Decisions (2026-11-25): a **yearly** credit is pro-rata for someone joining during the year (months left counting the joining month, rounded down to half days); a **monthly** credit (a twelfth) is earned by being in the entity on any day of the month.
- The maximum balance cuts a credit to fit; nothing is credited above it.
- Year end: what is left carries into the next year up to the policy's carry-forward maximum (empty = all); the rest expires on 31 December. A negative balance carries over in full. No policy = everything carries.
- Each posting is unique per person, leave type, kind and period, so manual runs, the worker and repeats never credit twice.
- Automatic credits (setting `leave.auto_credit`, off by default) run once a day in the worker: this year's yearly credits, this month's monthly credits, and last year's year end.
- Known limit: leave for last year approved after its year end does not change the carried amount; adjust by hand if that happens.

## Notes from 8C

- Apply: own leave only (HR entering leave for someone else can come with the request centre). "Check days" shows the days from the schedule, the units, paid / unpaid and the balance before sending.
- Pending requests reserve their days: available = balance − pending. Approving re-checks the balance and writes a USE entry; reject frees the days; cancelling approved leave writes a REVERSAL entry.
- Approvers: the reporting manager (`leave_requests.approve`, Managers by default) or HR (`leave_requests.approve_all`, Admins); never one's own leave.
- The applicant may cancel pending leave, or approved leave that has not started; later only the approver or HR can.
- A leave cannot cross into the next year (apply per year), at most 62 days at once.
- Leave without pay: create it as an unpaid type that allows a negative balance, so no balance is needed.
- Files: the applicant attaches while pending (same rules as task files); removed files are hidden, not deleted.
- Not yet: emails / notifications to the approver (they see the "Waiting for you" list), and the attendance link (8D).

## Notes from 8D

- The attendance calculation reads the person's **approved** leave for the day (two approved halves = a full day); pending, rejected and cancelled leave never count.
- Full day of leave → **On leave**, payable 1 when paid, 0 when unpaid; no absence, lateness or short hours. Punches on such a day are flagged for checking.
- Half day of leave → half the expected minutes; the worked half needs the half-day minutes for Present (payable 0.5 + 0.5 if the leave is paid); no punches → Absent for the working half (payable only the paid leave half). Lateness is not counted when the first half is leave, leaving early not when the second half is.
- Approving leave, and cancelling approved leave, recalculate the leave's days up to today in the same transaction (a history entry "LV-… approved / cancelled"); later days pick the leave up when they are calculated.
- Applying for, approving or cancelling leave on days of an approved or locked attendance month is refused (409 `MONTH_LOCKED`).
- The day page shows the leave (full / half, paid / unpaid, request number), stored in the day's rule snapshot.

## Notes from 8E

- Leave calendar: people in scope × days of a month with approved (bold) and waiting (italic) leave, half days marked; each cell opens the request.
- Balance and usage report from the ledger: opening + carried, credited, adjusted, taken, expired, balance, waiting and available, on screen and as Excel.
- Leave register: every request of a period (≤ a year), optionally by status, as Excel.
- **Stage 8 (leave) is complete.**

## Key design rules

- **A balance is never stored as one number that gets overwritten.** It is the sum of ledger entries (row 115). Corrections are new entries (row 116).
- **A pending request reserves its units.** Available = balance − pending; approval turns the reservation into a USE entry; reject or cancel releases it.
- **Overlap:** no two pending or approved requests may cover the same half day of the same person.
- **Precedence:** employee override > entity policy, effective-dated, like the attendance policies.
- **Days counted:** the units of a request are the workdays in the range from the person's schedule (weekly offs and holidays not counted), unless the leave type says otherwise.
- **Approval:** the person's reporting manager, or anyone with `leave.approve_all` within their scope. Nobody approves their own leave.
- **Design:** built from the shared components only; every colour is a token; no fake data.

## Decisions (answered 2026-11-25)

1 → **calendar year** (1 Jan–31 Dec) for both entities; 2 → **empty list**, HR creates the real leave types; 3 → **yes**, attachments on leave requests (table 59, same file rules as task attachments); 4 → **as proposed**: reporting manager or HR with `leave.approve_all` in scope, never one's own leave.

Original questions:

1. **Leave year:** calendar year (1 Jan–31 Dec), or the entity's financial year (e.g. 1 Apr–31 Mar)?
2. **Seed leave types:** should I create the usual types (Casual, Sick, Earned, Leave without pay) for both entities with no entitlement filled in, or start with an empty list that HR fills in?
3. **Attachments:** should employees be able to attach a file (e.g. a medical certificate) to a leave request in this build?
4. **Who approves:** is "reporting manager, or HR with the approve-all permission" right? And may an Admin approve their own leave?
