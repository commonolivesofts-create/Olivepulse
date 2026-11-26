# Stage 12 — Employee requests and approvals (plan)

Spreadsheet rows 21, 122–129, 135 and the approval part of 188. One request centre for every HR request, one
approval engine (row 21: "use shared workflow logic; avoid separate approval engines by request type").

## What already exists and is reused

- Leave requests (8C) with their own approval, balance and history. They appear in **My requests** and **My approvals**
  next to the new requests (decision 1).
- Manual punches (7D): a correction adds MANUAL punches and voids nothing from the biometric device; every change is a
  revision. An approved regularisation uses the same path (row 123: never overwrite the original evidence).
- Temporary shift assignments (7B, `assignment_type = TEMPORARY`): an approved shift change becomes one.
- Leave ledger (8A): an approved compensatory-off request becomes an ADJUSTMENT credit.
- Notifications (Stage 4): the employee is told about the outcome; approvers about new requests.
- Month lock (7F / 10E): nothing is applied to a locked month.

## Sub-stages

| Sub-stage | What | Rows |
|---|---|---|
| **12A** Setup ✅ built 2026-11-26 | Request types (built-in: attendance regularisation, shift change, overtime, compensatory off; more can be added); approval steps per entity and request type (reporting manager, a role, or a named person; step order; self-approval refused); delegation of approvals for a period. | 21, 126, 128 |
| **12B** Requests and approvals ✅ built 2026-11-26 | My requests (new request with dates, details, reason, attachment; reference number; full history; cancel while pending); My approvals inbox (all pending requests the user may decide, leave included); approve / reject with remark, step by step; notifications. | 122, 123, 124, 125, 129, 135 |
| **12C** Applying and bulk ✅ built 2026-11-26 | On final approval: regularisation → manual punches and recalculation; shift change → temporary shift; compensatory off → leave credit; overtime → approved minutes recorded (report). Bulk approve / reject with a result per request; daily reminder of waiting approvals. | 123, 124, 127, 128 |

## Proposed new tables (104–109)

| # | Table | Key columns | Notes | Sub-stage |
|---|---|---|---|---|
| 104 | `request_types` | `code` UQ, `name`, `kind` (REGULARIZATION/SHIFT_CHANGE/OVERTIME/COMP_OFF/GENERAL), `needs_attachment`, `is_system`, `status` | company-wide (row 21); the four built-in kinds are seeded | 12A |
| 105 | `approval_steps` | `entity_id`, `request_type_id`, `step_order`, `approver_kind` (REPORTING_MANAGER/ROLE/EMPLOYEE), `approver_role_code` NULL, `approver_employee_id` NULL, `status`, UQ(`entity_id`,`request_type_id`,`step_order`) | row 126; no steps = reporting manager | 12A |
| 106 | `approval_delegations` | `delegator_employee_id`, `delegate_employee_id`, `from_date`, `to_date`, `request_type_id` NULL (NULL = all), `reason`, `created_by_user_id`, `revoked_at` NULL, `created_at` | row 128; dated; the delegate decides only what the delegator could | 12A |
| 107 | `hr_requests` | `request_no` UQ, `entity_id`, `employee_id`, `request_type_id`, `from_date`, `to_date`, `details_json` (requested IN/OUT, shift, overtime minutes…), `reason`, `status` (PENDING/APPROVED/REJECTED/CANCELLED), `current_step`, `applied_at` NULL, `apply_result_json` NULL, `submitted_by_user_id`, `created_at`, `updated_at` | row 122 | 12B |
| 108 | `hr_request_actions` | `request_id`, `step_order` NULL, `action` (SUBMITTED/APPROVED/REJECTED/CANCELLED/APPLIED/APPLY_FAILED), `actor_user_id` NULL, `on_behalf_of_employee_id` NULL (delegation), `remark` NULL, `created_at` | append-only history (row 129) | 12B |
| 109 | `hr_request_attachments` | like `leave_request_attachments` (table 59) | | 12B |

## Decisions

Answered 2026-11-26:

1. **Leave:** shown in My requests and My approvals next to the new requests, but approved with its own tested flow (balance, ledger, history from 8C).
2. **Overtime:** approved minutes are recorded and reported per month; nothing is paid yet (payroll can use them once an overtime rule exists).
3. **Default approver:** without approval steps for an entity and request type, the reporting manager approves; people without a manager go to an Admin.
4. **Scope:** tables 104–109 approved as drafted; three sub-stages 12A → 12B → 12C, each tested before the next.

## Notes from 12A

- Permissions: `request_setup.view` / `manage` (Admin; viewing grantable to Managers), `approval_delegations.manage_own` (Admins and Managers). Page **HRMS → Request setup** with three tabs: request types, approval steps, delegations.
- Request types: Attendance regularization, Shift change, Overtime and Compensatory off are built in (code and kind fixed; they can be renamed or switched off). New types are general requests: approved and recorded, nothing applied automatically.
- Approval steps per entity and request type, in order (at most 5): the reporting manager, anyone with a role (Manager or Admin, within their scope), or a named person (an active Manager or Admin). No steps = the reporting manager (decision 3). Saving replaces the list; requests already submitted keep the step they are on.
- Delegation: a Manager or Admin lets another active Manager or Admin decide their approvals from-to (both days included), for one request type or all; it can be revoked until it ends. Admins with `request_setup.manage` can set delegations for anyone. Nobody ever decides their own request, delegation or not (checked in 12B).

## Notes from 12B

- Permissions: `hr_requests.submit_own` (everyone), `hr_requests.approve` (Managers, Admins), `hr_requests.view_all` (Admin; grantable to Managers for their scope). Pages: **HRMS → My requests** (new request, list, detail with history and files) and **HRMS → My approvals** (inbox).
- A request is for one entity the person is assigned to on its start date. Regularization (IN and / or OUT time), overtime (15–720 minutes) and compensatory off (half or full day worked) are one past day; a shift change is up to 31 days with a shift of that entity; general requests take a date range. The same type cannot overlap a pending or approved request. Reference number `RQ-000001`.
- Approval: the steps of the entity and type as set up now (12A) — a changed setup applies from the request's next step. Who fits a step: the reporting manager; anyone with the role (Manager = a Manager or Admin above the person; Admin = any Admin); or the named person. If nobody fits (no manager, inactive approver) the step goes to the Admins, so nothing is stuck. A delegate decides for the delegator (recorded as "on behalf of"). Nobody ever decides their own request. A rejection needs a reason; a type that needs an attachment cannot be approved without one.
- History (row 129): submitted, each approval or rejection with step, actor, on-behalf-of and remark, cancelled. Notifications: the approvers of each step (and their active delegates) when it reaches them; the person when it is approved or rejected.
- Leave (decision 1) is listed in My requests and My approvals; opening it goes to the existing leave screens.
- Approved requests are recorded only in 12B; 12C applies them (punches, temporary shift, leave credit, overtime report).

## Notes from 12C

- The last approval applies the request at once, in its own transaction:
  - **Regularization:** the requested IN replaces the first punch of the day and the requested OUT the last (a lone IN stays); the result is saved as MANUAL punches through the same path as a correction by hand — earlier punches are voided and kept as evidence, the day is recalculated and gets a revision. A locked month is refused.
  - **Shift change:** a TEMPORARY shift assignment for the dates, with the same overlap checks as assigning by hand.
  - **Compensatory off:** a leave credit (ADJUSTMENT, half or full day, dated the day worked) to the entity's active leave type with code `COMP_OFF` — create it in Leave setup.
  - **Overtime** and **general** requests: recorded. HR sees approved overtime per person and month (`/hr-requests/overtime`).
- If applying fails, the request stays APPROVED, the history shows "Could not be applied" with the reason, and an Admin (`request_setup.manage`) can apply it again from the request page once the cause is fixed. It is applied only once.
- Bulk approve / reject (row 127) on My approvals: each selected request is decided on its own with the normal checks (leave through its own flow); the answer lists what was decided and why the others were not. Rejecting needs a common reason.
- Reminders (row 128): the daily worker job `HR_REQUEST_REMINDERS` reminds the approvers (and their delegates) of every request that has waited a day or more at its step, once a day.
- `writeDayPunches` (attendance) and `assignTemporaryForRequest` (shifts) were split out of the existing services so requests use exactly the same rules; manual corrections and assignments work as before.
