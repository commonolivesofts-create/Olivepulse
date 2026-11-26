# Stage 10 plan — HRMS Payroll

Status: **APPROVED by the product owner on 2026-11-26** (plan and tables #66–85 in [schema-blueprint.md](../database/schema-blueprint.md#hrms-payroll--stage-10)).

Source: `OlivePulse_HRMS_Functional_Requirements.xlsx`, sections 13 (salary self-service, rows 136–139), 14 (salary and
deduction masters, rows 140–149), 15 (payroll processing and penalties, rows 150–162) and 16 (payslips, payment and
final settlement, rows 163–168). It builds on Stage 7 (entities, attendance days, month locks) and Stage 8 (paid and
unpaid leave).

## How it fits together

```
Salary setup                      Monthly payroll run (per entity and month)
───────────                       ──────────────────────────────────────────
components ─┐                     1. Create the payroll month   (DRAFT)
structures ─┼─► employee salary   2. Readiness check            (no salary, attendance not locked, …)
statutory  ─┤    assignment       3. Calculate  ◄── attendance_days (payable units, late/early/short minutes)
penalties  ─┤    (effective-       │             ◄── approved unpaid leave
adjustments ┘     dated)           │             ◄── approved penalties, adjustments, loan instalments
                                   ▼
                                  payroll lines per employee (earnings, deductions, employer contributions)
                                  4. Review and compare with last month → 5. Approve → 6. Lock
                                  7. Payslips (PDF) → publish → employees see them under My payroll
                                  8. Payment status (paid / pending), bank export, reconciliation
```

Key rules, straight from the spreadsheet:
- Payroll **reads** the attendance results of a locked attendance month; it never calculates attendance again (rows 145, 152).
- Every amount comes from a setting, never from a number in the code; statutory rates are entered by you and must be
  legally verified (row 146). Nothing is pre-filled for PF, ESIC, PT or TDS.
- Recalculating a draft **replaces** its lines; it never adds to them. Each source (a day's late minutes, a penalty, an
  adjustment, a loan instalment) can be charged only once per month (rows 153, 157, 161).
- An approved or locked payroll is never silently changed. Changes after locking go through an adjustment in a later
  month (rows 143, 160).
- Employees only ever see their own **published** months and payslips; drafts are never shown (rows 136–138, 163, 164).
- Managers without payroll permission cannot see pay (row 158).

## Sub-stages

Each one ends with the usual file list, commands and checklist, and I stop for you to test it.

| Sub-stage | What you get | Rows |
|---|---|---|
| **10A** Salary setup ✅ built 2026-11-26 | Salary components; salary structures with their component rules (fixed amount, % of another component, formula); employee salary assignment and revisions with approval; salary hold / release; employee payroll profile (PAN, UAN, ESIC number, bank account, statutory applicability). | 140–143 |
| **10B** Payroll rules ✅ built 2026-11-26 | Payroll settings per entity (period, cut-off, payment day, salary divisor, rounding); statutory rules (PF, ESIC, Professional Tax slabs, LWF, other) entered by you with effective dates; attendance penalty rules (entity default + employee override); adjustment types. | 144–147, 149 |
| **10C** Payroll run ✅ built 2026-11-26 | Create the payroll month; readiness check; calculation from the locked attendance month: earnings, loss of pay for absent days and unpaid leave, attendance penalties, statutory deductions and employer contributions; recalculation of the draft. | 150–154, 161 |
| **10D** Penalties, adjustments, loans ✅ built 2026-11-26 | Manual penalty with reason, file and approval; amend / reverse as separate entries; one-time earnings and deductions; loans and salary advances with instalments (balance reduced only when the payroll is locked). | 148, 155–157 |
| **10E** Review, approve, lock ✅ built 2026-11-26 | Preview per employee with the reasons for each deduction and the difference from last month; approve; lock; reopen with a reason; payroll and deduction register with Excel. | 158–160, 162 |
| **10F** Payslips and self-service ✅ built 2026-11-26 | Entity-branded PDF payslip (with the entity logo); publish / withdraw with versions; **My payroll**, **My deductions**, **My payslips** for employees; payment status (paid / pending, date, reference). | 136–138, 163–165 |
| **10G** Add-ons ✅ built 2026-11-26 | Payroll query from the employee; bank payment export; payment reconciliation; full and final settlement with leave encashment. | 139, 166–168 |

## Tables (66–85, approved)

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

10G (add-ons) needs two or three more tables — payroll queries, full and final settlements — which I will draft
separately when we get there, so they do not hold up the main build.

Reused, not new: entity logo (`entities.logo_storage_key`, upload added in 10F), file storage, `audit_logs`,
`job_executions`, permissions in the catalog.

## Decisions (answered 2026-11-26)

1. **Loss of pay:** earnings show the full monthly amounts; absent days and unpaid leave are separate "Loss of pay"
   deduction lines with their dates (rows 137, 154). Statutory bases (e.g. PF on basic) use the earned amount after LOP.
2. **Daily rate divisor:** calendar days of the month by default; each entity can switch to a fixed number of days or
   to working days in its payroll settings.
3. **TDS:** entered (or imported from Excel) as a monthly amount per employee — a TDS adjustment type linked to a TDS
   deduction component, so no extra table. A full income-tax calculation is out of scope for Stage 10.
4. **Access:** new `payroll.*` permissions, Admin only by default, grantable through the permission matrix (same as
   attendance and leave). Managers never see pay unless granted.

## Notes from 10A

- Component codes start with a letter and use letters, digits and underscore, because formulas refer to them. Code and type are fixed once a component is used in a structure.
- Structure lines: FIXED amount, PERCENT of the gross or of another component, FORMULA, or BALANCE (the gross minus the other earnings; one per structure, earnings only). Formulas are read by our own small parser (numbers, codes, GROSS, + − × ÷, brackets, MIN, MAX, ROUND) — never run as code. Unknown codes and loops are refused when saving; "Try" shows the split for any gross.
- Salary changes: one pending change per person; a revision must start after the current salary started (approved history is never rewritten); INCREASE / DECREASE are checked against the current amount; approving ends the previous salary the day before. Nobody approves their own salary (403 `SELF_APPROVAL`) — with a single Admin, that Admin's own salary needs a second person with `salaries.approve`.
- Confidentiality: `salaries.view` plus the data scope (404 outside it); salary amounts are never written to the audit log; the bank account number is write-only, stored encrypted with `PAYROLL_SECRET_KEY`, and only its last 4 digits are shown or audited.
- Holds: one active hold per person; held salaries will still be calculated in 10C but not paid or exported.

## Notes from 10B

- One page, **Payroll → Payroll rules**, with four parts; all use the `payroll_setup.*` permissions (no new permissions).
- Payroll settings: one per entity and date. Period start day 1–28 (1 = calendar month), optional attendance cut-off and payment day, daily rate = monthly ÷ days in the month (default, decision 2) / a fixed number of days / working days, rounding none or net pay to the nearest rupee.
- Statutory rules: PF / ESIC / OTHER use an employee and/or employer rate on the earned amounts of chosen earnings, with an optional base ceiling; PT / LWF use slabs by monthly gross, optionally a different amount for one month. ESIC-style "only when gross ≤" limit on any rule. One active rule per type and date (OTHER per name). The deduction must be a deduction component and the employer share an employer-contribution component. Nothing is pre-filled.
- Penalty rules (late / early / short hours): none, per minute (a fixed amount, or empty = the person's own pay per minute), a fixed amount per day, or half / full day for every N times; optional free times per month. Employee rule wins over the entity rule.
- Adjustment types: earning or deduction, optionally shown as a salary component of the same kind; e.g. TDS (decision 3), Bonus, Recovery.
- Lookups for 10C: `resolvePayrollSetting`, `activeStatutoryRules`, `resolvePenaltyRule`.

## Notes from 10C

- New permissions `payroll_runs.view` / `payroll_runs.process` (Admin; grantable). Pages: **Payroll → Payroll** (months), one month (readiness, calculate / recalculate, people), one person (every line with what it is based on).
- Period: calendar month when the setting's start day is 1; otherwise from that day of the month before to the day before it in the month itself.
- Who is in it: everyone assigned to the entity on any day of the period. Days outside their assignment are loss of pay "not employed".
- Earnings at the full monthly amount; a revision inside the month is weighted by the days of each salary (decision 1). Loss of pay = 1 − the stored payable units of each day, split into absent, unpaid leave (approved unpaid leave on that date), unpaid holiday; amount = loss-of-pay earnings ÷ divisor × days. Statutory bases use the earned amounts after loss of pay; PF / ESIC / PT apply only when the payroll profile says so; "only when gross ≤" compares the full monthly gross.
- Penalties: per type and month, from the late / early / short minutes stored by attendance (`*_applicable` minutes, i.e. after grace), the rule of each day (employee rule first), free times counted from the first occurrence; "per minute" without an amount uses the gross daily rate ÷ the day's expected minutes.
- Exceptions: blocking — no salary, attendance days missing (not deducted), days needing review, structure error, negative net; warnings — pending leave, no payroll profile, salary on hold. Month checks: no payroll setting; attendance months not LOCKED (calculation is allowed as a preview; approval in 10E will require locked attendance).
- Recalculating a draft deletes and rebuilds all its results in one transaction (never adds). Approved / locked runs cannot be recalculated. Amounts are never written to the audit log.
- Adjustments, manual penalties and loans (10D) are not in the calculation yet.

## Notes from 10D

- New permissions `payroll_entries.view` / `manage` / `approve` (Admin; grantable). Page **Payroll → Penalties, adjustments, loans**.
- Penalties: proposed with date, category, amount, reason, policy basis and an optional file; approved or rejected (reason required to reject). The same person, date, category and amount twice is refused. Amend = a new proposal with the old amount; on approval the old penalty becomes REVERSED. Reverse = its own REVERSAL entry. Neither is allowed once the penalty was deducted in a locked payroll (correct it with an earning adjustment instead). Charged in the first payroll whose period ends on or after the penalty date.
- Adjustments: one per person, type and month, PENDING until approved (one by one or all at once); cancelled while not charged; refused for a month whose payroll is approved or locked. Excel import (A code, B amount, C explanation) checks every row first and saves nothing if any row is wrong. Charged in that month, shown as the type's component (e.g. TDS).
- Loans / advances: PENDING → ACTIVE on approval; the instalment is deducted from the start month, never more than the balance; the balance counts only instalments in LOCKED payrolls; cancel only before any recovery. Closing a fully recovered loan happens when the payroll is locked (10E).
- Nobody decides a penalty, adjustment or loan about themselves (403 `SELF_APPROVAL`).
- Not built: a check against the wage-law limit on total deductions — the dialogs remind users; the limit depends on the entity and must be confirmed (open question for 10E).

## Notes from 10E

- No new tables. New permissions `payroll_runs.approve` / `payroll_runs.export` (Admin; grantable).
- Compare: each person's gross and net against the entity's previous payroll month, with the difference in ₹ and %, people new or missing, biggest differences first.
- Approve (DRAFT → APPROVED): only after a calculation, with every attendance month of the period LOCKED and no blocking exception; the approver sends the version they reviewed, so a payroll recalculated in the meantime is refused (`STALE`). An approved payroll cannot be recalculated.
- Lock (APPROVED → LOCKED): the penalties and adjustments in it get `charged_run_id` (never charged again; refused if another locked payroll already charged one), fully recovered loans are closed; new adjustments for that month are refused.
- Reopen (APPROVED / LOCKED → DRAFT) with a reason: a locked payroll releases its charged entries and reopens the loans it closed; refused while a later month is locked. It must then be recalculated and approved again (row 160: controlled adjustment, no silent rewrite).
- Register (Excel): one row per person, one column per earning (e.g. BASIC), deduction ("Ded. TDS", "Ded. ABSENT" for loss of pay) and employer contribution ("Empr. …"), then gross, deductions, net, employer total, hold and status.
- Still open: the wage-law limit on total deductions (not enforced; the entity's limit must be confirmed); late punches after locking are already blocked by the attendance month lock.

## Notes from 10F

- PDF library: **pdfkit 0.20.2** (0.21.0 was only 6 days old). The PDF uses the built-in Helvetica font, which has no ₹ sign, so amounts read "Rs. 1,23,456.00".
- Entity logo: PNG or JPEG up to 1 MB on Edit entity (`entities.manage`), printed at the top of the payslip.
- Payslips: only from an APPROVED or LOCKED payroll; Publish makes a PDF for everyone without a published one (salaries on hold are left out); Withdraw (with reason) and publish again = a new version; all versions are kept. Reopening a payroll withdraws its published payslips automatically.
- Recalculation change: a draft recalculation now updates each person's payroll row in place instead of deleting it, because payslips and payments point to it.
- My payroll (`payslips.view_own`, all roles; HRMS must be on for the person): only months with a published payslip — never drafts; each month shows every earning and deduction with why (dates, minutes, rule, base and rate), totals by deduction type, payment status and the PDF.
- Payment status: paid / pending / on hold for selected people, with date (required for paid), reference and remarks; paid amount = net pay; a salary on hold cannot be marked paid; it never changes the calculated salary.

## 10G add-ons — approved 2026-11-26 (tables in the blueprint)

Rows 139 (payroll query), 166 (bank payment export), 167 (payment reconciliation), 168 (full and final settlement).

| # | Table | Key columns | Notes |
|---|---|---|---|
| 86 | `payroll_queries` | `employee_id`, `entity_id`, `payroll_employee_id` (the approved month asked about), `payroll_line_id` NULL (the item), `issue_type` (WRONG_AMOUNT/MISSING_ITEM/DEDUCTION/OTHER), `description`, `status` (OPEN/IN_REVIEW/RESOLVED/REJECTED), `response` NULL, `adjustment_id` NULL (when resolved with an adjustment), `responded_by_user_id` NULL, `responded_at` NULL, `created_at`, `updated_at` | only for a month with a published payslip; any change to pay goes through an approved adjustment (row 139) |
| 87 | `payroll_query_attachments` | like the leave attachments table (59) | the attachment of row 139 |
| 88 | `bank_payment_exports` | `entity_id`, `run_id`, `format`, `employee_count`, `total_amount`, `checksum`, `created_by_user_id`, `created_at`, `status` (GENERATED/CANCELLED) | the file itself is **not stored** (it holds full account numbers); it is produced again on download, from approved amounts only (row 166) |
| 89 | `final_settlements` | `employee_id`, `entity_id`, `exit_date`, `status` (DRAFT/APPROVED/PAID/CANCELLED), `salary_due`, `leave_encashment_days`, `leave_encashment_amount`, `loan_recovery`, `other_earnings`, `other_deductions`, `net_amount`, `lines_json`, `reason`, `created_by_user_id`, `approved_by_user_id` NULL, `approved_at` NULL, `paid_on` NULL, `created_at`, `updated_at` | row 168; separation history is kept |

Reconciliation (row 167) needs no table: approved net pay against `salary_payments.paid_amount`, differences flagged; the reason is the payment's remarks.

Decisions for 10G (answered 2026-11-26):
5. Bank export: a generic Excel and CSV file (name, account number, IFSC, amount, reference); a bank's own layout can be added later.
6. Leave encashment: encashed days × (monthly Basic ÷ 26).
7. Which leave: the settlement shows each paid leave balance and HR enters the days to encash per type (no new column on leave types).
8. Exit month: the settlement runs the payroll calculation for the exit month up to the exit date, adds encashment and deducts the open loan balance; that month's regular payroll leaves the person out.

## Notes from 10G

- Payroll queries: from My payroll (a month, optionally one item), only for my own month with a published payslip; answered on **Payroll → Payroll queries** (in review / answered / closed). Any change to pay is an approved adjustment linked to the answer. Nobody answers their own query.
- Bank file: from a LOCKED payroll only; people not on hold, not already paid, net above 0, with account number and IFSC (others listed as left out); Excel or CSV with account holder, code, account number (as text), IFSC, bank, amount and reference `SAL-<month>-<code>`. The file is **not stored**: on download it is made again and compared with the export's fingerprint; if anything changed it is refused and a new export is needed. The audit log has counts and the total only.
- Reconciliation: approved net pay against the recorded payment per person; results matched / not paid / difference / on hold, flagged first; the reason is the payment's remarks (Payment status).
- Full and final settlement: the exit month's payroll calculation up to the exit date (days after it are loss of pay "not employed"); leave encashment = days chosen per paid leave type × monthly Basic ÷ 26 (needs a BASIC component), never more than the balance; all open loan balances recovered; other dues and recoveries entered by HR (penalties and adjustments of the exit month are not added automatically — enter them as other recoveries / dues). Draft → approved (no blocking exceptions; refused if that month's approved payroll already pays the person; the encashed days leave the leave balance; the person is then left out of that month's payroll) → paid (loans closed); cancel returns the encashed days. The net may be negative (the person owes the company). Nobody decides their own settlement.
- **Payroll (Stage 10) is complete.**
