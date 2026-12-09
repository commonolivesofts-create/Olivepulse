# Stage 21 — mockup dashboards and page patterns (approved 7 Dec 2026)

Source: `HR and Task Management System/Olive Pulse v2.dc.html` (same mockup as Stage 20). Stage 20 gave the app the
mockup's look; Stage 21 copies its **dashboard widgets, motion and page layouts**. Real data only.

Product owner decisions (7 Dec 2026):
- Missing data → **add fields to existing server endpoints** (no new tables or columns).
- Workload → **estimated hours of open tasks only** (no capacity line).
- LIVE marquee → **everyone who sees the attendance dashboard**, limited to their own people.
- Pages → **this plan first**, then dashboards, then page groups, testing after each step.

## 21A — Attendance & HR dashboard

Remove every current widget **except the employee month list** (EmployeeMonthReport), then build the mockup layout:

| Mockup widget | Real data | Server change? |
|---|---|---|
| LIVE marquee (name, checked in/out, time; scrolls, pauses on hover) | today's latest punches | **Yes:** `/hrms/dashboard` gains `recentPunches` (last 20 today, employee name, time, in/out) for the viewer's own people |
| Present right now / total, on time · late · leave · absent bar | `/hrms/dashboard` today | No |
| Late arrivals (+ avg minutes past grace, change vs yesterday) | `today.late`, trend | **Yes:** `today.lateAvgMinutes` (from `lateApplicableMinutes`) |
| On leave (+ planned / returning) | `today.onLeave`, leave requests today | No |
| Absent ("No check-in, no request") | `today.absent` | No |
| Check-in flow: arrivals per 15 min, on time vs late, grace cutoff line | first-in times today | **Yes:** `today.arrivals` = 15-minute buckets `{from, onTime, late}` + `graceCutoff` (shift start + policy `graceInMinutes`) |
| Attendance rate ring + by department | `/hrms/dashboard/month` (`attendanceRate`, `departments`, `previous` for the note) | No (label "This month", not "30-day") |
| Needs your decision (approve / decline inline, Approve all) | `/my-approvals` + leave/HR decide endpoints | No |
| Out today (name, reason, back on) | leave requests overlapping today | No |
| Attendance density (20 weeks × 7 days heatmap) | `byDate` from `/hrms/dashboard/month`, 5 months | No |
| Employee month list | kept as is | No |

Not built: nothing.

## 21B — Task Operations dashboard

Remove every current widget **except the recent tasks list**, then build:

| Mockup widget | Real data | Server change? |
|---|---|---|
| Open tasks hero (to do · in progress · review · blocked bar; chip = projects) | `/reports/dashboard` `tasks.byStatus` | No |
| Due this week (across N projects) | `/tasks?due=next7` | No |
| Overdue (+ blocked count) | `tasks.overdue`, `byStatus.BLOCKED` | No |
| On-time completion % (+ change vs last week) | — | **Yes:** each `trends` week gains `onTime` (completed on or before the due date) |
| Throughput: created vs completed, 12 weeks, drawn lines | `trends.completed` (8 weeks) | **Yes:** trends become 12 weeks and gain `created` |
| Workload: estimated hours of open tasks per person | `/reports/team-capacity` `estimatedMinutes`, `unestimated` | No |
| Board snapshot (4 columns, 2 cards each, tag, due, priority) | `/tasks/board` | No ("Sprint" title dropped; no sprints in the app) |
| Projects: segmented progress bars + "n / m tasks · due …" | `projects.top` | No |
| "Waiting for your approval" (D-127) | kept | No |
| Recent tasks list | kept | No |

## Motion (both dashboards, from the mockup)

Rise-in with stagger (70 ms per card, 0.7 s, cubic-bezier .2,.8,.2,1), bars grow, chart lines draw, the rate ring
fills, heatmap cells fade in column by column, the marquee scrolls (46 s loop, pauses on hover), the LIVE dot and
logo pulse, numbers count up. All stop with reduced motion and "Pause animations".

## 21C onwards — page patterns (each a separate step, tested by you)

| Mockup screen | Pattern | Our pages |
|---|---|---|
| Leave & approvals | Tabs with counts; list left (avatar, name, type · dates, status pill); detail right (stats, reason, team coverage if approved, conflict note, Decline / Approve) | Leave approvals, My approvals (HR requests), Task approvals |
| Team calendar | Roster grid: people × days, shift/status cells, coverage row, week navigation, legend | Schedule, Attendance register / month, Leave calendar |
| Reports | Tabs, headline numbers, trend with target line, punctuality donut, ranking bars, **export centre** (formats + download) | Report centre and report pages |
| Settings | Left section menu, panels with sliders/day pickers, device cards with status, module toggles | Admin settings, attendance policies, biometric devices |
| Sprint board / Timeline | Kanban columns with tagged cards, avatars, logged time; Gantt bars | Task board; project timeline (only if dates exist — checked per page) |
| Lists everywhere | Avatar + name + secondary line rows, status pills, mono meta, hover lift | Employees, tasks, projects, requests, payroll lists |

The exact page list per step is written into this plan before each step starts.

## Server changes (21A, 21B)

Only new fields in existing responses; no new tables or columns, so MariaDB / MySQL are unaffected. Each gets
server tests. API inventory updated.

## Order

21A attendance dashboard (server fields + UI) → 21B task dashboard → 21C approvals pattern → 21D calendars →
21E reports → 21F settings → 21G board → 21H lists → 21Z clean-up and full test run.

## Progress

- **21A done (7 Dec 2026):** `client/src/features/home/attendance/` (AttendanceDashboard, parts, data helpers + tests);
  `/hrms/dashboard` gained `today.lateAvgMinutes`, `today.arrivals`, `today.graceCutoff`, `recentPunches` (server
  tests in hrms.reports.test.js). Fixes found while checking: hero "/ total" text contrast (opacity 80%), and the
  `min-[1180px]:` columns lost to `sm:`/`md:` in Tailwind's order → `xl:` (also fixed on the Stage 20 dashboards).
- **21B done (7 Dec 2026):** `client/src/features/home/tasks/` (TaskDashboard, parts, data helpers + tests);
  `/reports/dashboard` gained `throughput` (12 weeks; the 8-week `trends` are unchanged because the compliance
  reports rely on them). On-time completion = last 4 weeks against the 4 before. The old OverviewDashboard,
  TaskInsights and TeamSchedule files were removed; icon font rebuilt (183 icons).

## 21C — approvals pattern (pages)

Shared `components/ui/MasterDetail.jsx`: tabs with counts · list (avatar, name, type · dates, status pill; the
chosen row highlighted) · detail pane (person, type, stat tiles, REASON, "team in if approved" bars, conflict note,
Decline / Approve; after a decision a status banner). Phones: the list, and the detail opens below it.

| Page | List | Detail |
|---|---|---|
| My approvals `/hrms/approvals` | `/my-approvals`, tabs by kind (All, Leave, each HR kind present) | Leave: days, type, paid, balance after (`/leave/balances`, only with `leave_balances.view_team`), reason, team in per day if approved (`/hrms/dashboard` people ÷ `/leave/requests` overlapping), others on leave the same days. HR request: type, dates, details (`describeDetails`), reason, step n of m |
| Leave approvals `/hrms/leave/approvals` | "Waiting for you" becomes the same workspace, leave only; the Team leave table stays below | as above |
| Task approvals `/tasks/approvals` | `/tasks?view=approvals` | title (link to the task), project, priority, due, estimate, assigned to, created by, description; Approve / Reject (reason) |

The multi-select checkboxes on My approvals are replaced by "Approve all" for the current tab (the mockup has no
checkboxes); declining asks for the reason as before.
- **21C done (7 Dec 2026):** `components/ui/MasterDetail.jsx`; `features/requests/ApprovalWorkspace.jsx` (+ `approvalData.js`
  and tests) used by My approvals and Leave approvals (Team leave table kept below); `features/tasks/TaskApprovalsPage.jsx`
  on `/tasks/approvals` (keeps the task tabs). No server changes. The approvals pages are in the accessibility scan.

## 21D — calendars (pages)

Shared `components/ui/RosterGrid.jsx` (mockup "Roster & attendance"): title with ‹ › month navigation, legend,
day header (today in the accent, weekends dim), one row per person (avatar, name, code), 34px cells coloured by
kind (present tint with the check-in time, late amber with the time, leave violet, absent red outline, scheduled
hatched with the shift code, off "·", holiday), and a Coverage row. Cells that open a record are links.

| Page | Cells | Coverage | Extra |
|---|---|---|---|
| Attendance month `/hrms/attendance/month` | status; present/late show the check-in time (**server:** team-month days gain `inTime`, `late`) | present ÷ people with a recorded working day, per date up to today | — |
| Leave calendar `/hrms/leave/calendar` | approved leave (code, ½), waiting leave (outlined) | share of people not on approved leave | — |
| Schedule — team tab `/hrms/schedule` | shift code (temporary shifts outlined), off, holiday, no shift | people rostered per day | shift cards on top: each shift's name, hours and people rostered this week |
- **21D done (7 Dec 2026):** `components/ui/RosterGrid.jsx` + `rosterKinds.js`; `features/hrms/rosterData.js` (+ tests);
  Attendance month, Leave calendar and Schedule → Team use it (shift cards on the schedule). Server:
  `/attendance/team-month` days gained `inTime` and `late` (tests in attendance.days.test.js). Accessibility fixes:
  weekday labels at full opacity, the scrolling grid is focusable. The icon collector now also reads
  `features/hrms/rosterData.js` (shift icons); font rebuilt (185 icons).

## 21E — reports (pages)

Report centre `/hrms/reports` after the mockup "Reports" screen:
- **Analytics** (people with `attendance.view_team`, for the active entity): Month / Quarter / Year switch;
  **Attendance rate** bars (Month = each day of this month, Quarter = the last 3 months, Year = the last 12 months)
  with the period's rate as the headline and a dashed **average** line (no target exists in the app, so no target
  line); **Punctuality** donut (on time, late up to 15 min, late over 15 min — **server:** `/hrms/dashboard/month`
  gains `punctuality`); **Overtime by person** (approved overtime hours, top 5, from `/hr-requests/overtime`, only with
  `hr_requests.view_all` — the overtime report has no department, so "by person", not "by team").
- **Export centre**: the existing report list restyled as rows (icon tile, name, what it shows, format chips, Open).
- The individual report pages keep their filters and tables (restyled in Stage 20); 21H covers lists.
- **21E done (7 Dec 2026):** `features/reports/ReportAnalytics.jsx` + `reportCentreData.js` (+ tests); the report centre
  shows the analytics and the export centre. Server: `/hrms/dashboard/month` gained `punctuality` (the counted days
  now carry `lateMinutes`; test in hrms.reports.test.js). `/hrms/reports` is in the accessibility scan.

## 21F — settings (pages)

Shared: `components/ui/SettingsLayout.jsx` (a 214px section menu on the left that follows the scroll, the sections
on the right; on phones the menu becomes a row of chips), `components/ui/Switch.jsx` (an on/off switch row with an
icon tile and description — the mockup's module toggles; `role="switch"`), `components/ui/RangeField.jsx` (slider with
the value in a mono pill — the mockup's grace period).

| Page | Sections | Controls |
|---|---|---|
| Settings `/admin/settings` | Daily updates · Tasks · Reports · History | yes/no fields → switches; grace period → slider |
| Attendance policy form | keeps its form + "Try this policy" columns (only 3 panels: a section menu would add clutter) | grace in / grace out → sliders (range grows to the saved value) |
| Biometric devices | Collectors · Devices · Mappings · Raw punches | devices as mockup rows: icon, name + location, model, live state (dot: connected / disconnected / unknown, from `/biometric/health`), last contact, edit buttons |

No server changes. Browser test 14 uses the task-approval switch instead of the select.
- **21F done (7 Dec 2026):** `components/ui/SettingsLayout.jsx`, `Switch.jsx`, `RangeField.jsx`; Settings uses the
  section menu, switches and the grace slider; the attendance policy form has grace sliders; the biometric page uses
  the section menu and shows devices as rows with their live state from `/biometric/health`. No server changes.
  Browser test 14 uses the switch; `/hrms/biometric` is in the accessibility scan.

## 21G — task board (pages)

`components/ui/Board.jsx` restyled after the mockup "Sprint board": columns without a box (a coloured status dot,
the name and a mono count over the cards), cards as flat panels (14px corners) that lift on hover and rise in with a
stagger. Task card (`/tasks/board`): a tag row (project dot + code, priority pill on the right), the title, then the
assignee avatar, the due date (event icon; red when overdue) and the estimate (timer icon). "Add task" (dashed) under
To do for people who may create tasks. Not built: the sprint header and Timeline view (no sprints in the app).
- **21G done (7 Dec 2026):** `components/ui/Board.jsx` restyled; `/tasks/board` cards rebuilt (tag row with project
  dot, code and priority pill; title; assignee, short due date in red when overdue, estimate); "Add task" under To do.
  No server changes.

## 21H — lists (pages)

Shared: `components/ui/Table.jsx` rows get the mockup's room (48px comfortable, 32px compact unchanged) and rise in
with a short stagger (first 12 rows); new `components/ui/PersonCell.jsx` — avatar + name (link) + a mono second line —
for every column that names a person. Applied to: Employees, Tasks (assignee), Projects (owner), Request register,
Payroll salaries and payroll run people. Every other table follows through the shared Table. Status columns are
already pills (Badge). Browser test 11 checks the new 48px row.
- **21H done (7 Dec 2026):** `components/ui/PersonCell.jsx`; Table rows 48px comfortable and a movement-only rise-in
  (`.op-row`, first 12 rows; no fade, so the accessibility scan never sees half-transparent text); PersonCell on
  Employees, Tasks, Projects, Request register, Payroll salaries and payroll run. Browser test 11 checks 48px.
