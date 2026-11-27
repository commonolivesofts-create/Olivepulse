# HRMS acceptance test matrix (spreadsheet row 193)

Row 193 asks the HRMS to be tested for employee scope, multi-entity policies, recovery, duplicates, corrections,
leave and payroll locks — covering cross-midnight shifts, overlapping scans, retries, collector outage and manual
versus recovered conflicts. Each case below names the automated test that proves it. All of them run in the
server test suite (`npm test` in `server`, database `olivepulse_test` only).

The **journeys** in `server/tests/acceptance.hrms.test.js` follow one situation across modules (device → attendance →
requests → alerts → locks); the module files prove each rule on its own.

| # | Case | Expected | Test |
|---|---|---|---|
| 1 | **Retry of the same batch** | stored once; the second answer reports duplicates | `acceptance.hrms` › device to attendance; `biometric.intake` › a record sent again is stored once |
| 2 | **Overlapping uploads** (a later batch repeats scans of an earlier one) | each physical scan stored once | `acceptance.hrms` › device to attendance |
| 3 | **Two scans within the repeat window** | the second is a repeat, not a new punch | `biometric.intake` › a second scan within 2 minutes is a repeat |
| 4 | **One bad record in a batch** | the others are still accepted | `biometric.intake` › one bad record does not reject the others |
| 5 | **Cross-midnight shift** | punches after midnight belong to the shift's start date; no calendar split | `acceptance.hrms` › device to attendance; `attendance.engine` › overnight shift; `attendance.days` › a night shift punch after midnight |
| 6 | **Before go-live / unmapped scans** | kept, not used; used once the mapping is added | `biometric.intake` › before go-live and unmapped punches |
| 7 | **Collector outage** | one alert opens (never repeated); closes when the collector is back | `acceptance.hrms` › collector outage and recovery; `alerts` › collector alerts |
| 8 | **Recovery of a missed period** | HR queues it, the collector runs it with its heartbeat, the scans fill the day | `acceptance.hrms` › collector outage and recovery; `biometric.monitor` › recovery queue |
| 9 | **Manual correction versus a late recovered punch** | the hand correction stays; the day is flagged for review; the device punch is kept as evidence | `acceptance.hrms` › manual versus recovered; `biometric.intake` › a punch on a hand-corrected day only flags it |
| 10 | **Correction history** | old punches voided and kept, revision and audit with the reason | `attendance.days` › enters a day, then corrects it |
| 11 | **Locked attendance month** | approved requests are not applied to it; the approval stays, the failure is recorded | `acceptance.hrms` › manual versus recovered, requests and locks; `requests.apply` › compensatory off |
| 12 | **Month approval and reopen** | refused while days are unresolved; approve → lock → reopen with a reason | `attendance.months` › month approval and lock |
| 13 | **Leave on a day** | approved leave sets the day to leave and recalculates; cancelling reverses it | `leave.attendance` |
| 14 | **Leave balance** | reserved while pending, used when approved, reversed when cancelled | `leave.requests` |
| 15 | **Payroll lock** | locked payroll is final; reopen needs a reason; draft recalculation replaces, never adds | `payroll.approval`, `payroll.runs` |
| 16 | **Payroll reads only locked attendance for approval** | readiness lists what blocks | `payroll.runs` |
| 17 | **Multi-entity policies** | each entity's shift, policy, holidays and leave rules apply only to it | `attendance.policies`, `hrms.schedule`, `leave.setup` |
| 18 | **Employee scope** | an employee sees only their own; a manager their team; others' records are "not found" | `acceptance.hrms` (requests); `attendance.days` › visibility; `employees.scope`; `requests.flow` |
| 19 | **Separation of rights** | managers request or approve; only permitted people correct, reopen or see raw punches | `attendance.days` › Managers cannot correct; `security.hrms` › split rights |
| 20 | **HRMS staff roles** | HR Admin and Payroll Admin see company-wide data in their area only | `security.hrms` › HRMS staff roles |
| 21 | **No sensitive values in the audit log** | personal details, statutory numbers, passwords never stored | `security.hrms` › audit log |
| 22 | **Every API route is documented and protected** | the route walker finds no undocumented or open route | `security.routes` |

## Manual checks before go-live

Automated tests use a test database and a simulated collector. Before using the HRMS for real, also check by hand
with the real device:

1. Scan in and out on the real device; the punches appear in Biometric health within two minutes.
2. Switch the collector PC off for 20 minutes during work: an "Collector offline" alert appears; switch it on — the
   scans of those minutes arrive and the alert closes.
3. Do one night-shift day across midnight and check the day in Attendance.
4. Correct one day by hand, then let the device send a scan for it: the day shows "needs review" and keeps the correction.
