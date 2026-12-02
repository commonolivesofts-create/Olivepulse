# Stage 19 — Pastel Aurora redesign

Approved by the product owner on 1 December 2026 (option A: this look replaces Stage 18 across the whole app). The
starting point was a high-fidelity preview of the dashboard, made from the product owner's reference image and design
brief and approved the same day. Stage 18 ([stage-18-plan.md](stage-18-plan.md)) is kept for history.

## Revisions on 1 December 2026 (product owner feedback, same day)

1. **Navigation back on top.** The pastel sidebar is gone on wide screens: a two-row frosted header across the full
   width (row 1 logo, workspace switch, search, theme, bell, account; row 2 the menus with icons — TopNav.jsx, the
   current menu on a white pill that slides). Below 1024px ☰ opens the pastel menu panel (Sidebar.jsx in MobileMenu).
2. **Full width.** The page content has no maximum width.
3. **Two dashboards.** Task Operations and Attendance & HR are separate again (Home follows the header switch;
   people with one of them see that one). See the data map below.
4. **Per-employee attendance** (EmployeeMonthReport, every employee's month) is back on the Attendance & HR dashboard.
5. **Modern look and motion.** Banner with drifting colour glows, live date and time, link chips and a headline ring;
   KPI cards with gradient icons, a 14-day / 8-week trend line and a change chip; deeper layered shadows. Continuous
   animations (banner gradient flow and light sweep, drifting glows, floating illustration, breathing icons, pulsing
   donut centre and chart marker, slow background drift, turning border on the HRMS KPI panel) — all stop with the
   system "reduce motion" setting and with "Pause animations" (Ctrl K), WCAG 2.2.2.
6. **Dropdowns never hidden.** SelectMenu / FilterSelect / SearchSelect lists float in a portal above the page
   (components/ui/floating.js), under their button or above it when there is no room; inside a dialog they stay in
   the dialog. Fixes lists drawn behind the next card or cut off at the bottom of a page.
7. **Every page:** page titles are pastel banner cards, tabs are pill tabs, stat tiles, KPI cards, empty states,
   filter bars, pagination and dialogs follow the dashboard style.
8. **/hrms** redesigned: entity banner with live numbers, today's eight attendance states as tiles, the 14-day trend,
   waiting approvals, holidays, latest payroll, quick links, HRMS set-up progress and own assignments.

## What changed (first version)

| Area | Stage 18 | Stage 19 |
|---|---|---|
| Shell | No sidebar; two-row header with top menus (TopNav) | Pastel gradient **sidebar** (collapsible to icons, remembered per browser) + compact frosted header. Below 1024px the sidebar slides in from ☰ |
| Menus | Panels with a column per section | Same menus (sidebar.js MENUS); a menu with several pages folds open in the sidebar, grouped by section |
| Colour | Accent per workspace (emerald / navy-teal / cobalt), light + dark | **Seven themes**, chosen per person in this browser: Lavender (default), Ocean, Mint, Rose, Sunset (light), **Black & Gold** and **Midnight** (dark). The admin's company colour still applies when a person has not chosen |
| Font | Inter + JetBrains Mono | **Plus Jakarta Sans** + JetBrains Mono |
| Surfaces | Slate, white glass | Cloud White page with a still pastel wash; frosted cards (82% white, 16px blur, soft violet shadow). Each theme tints the cards, menus, borders and text, not just the frame |
| Motion | Drifting aurora, rotating KPI borders, light sweep | Calm: no drifting or rotating effects. Kept: animated numbers, donut and line drawing, hover lift, springs (all off with reduced motion) |
| Buttons | Solid accent | Accent with a subtle same-hue gradient (fill → hover shade) and a soft glow; white text stays ≥ 4.5:1 |
| Tables | Uppercase header on a hairline | **Modern table**: the header is a soft rounded band with sentence-case labels, faint row lines, accent tint on hover |
| Cards | Header with a divider line | Borderless header with a bold 15px title |
| Home (managers) | Task Operations board or HR command centre, by the workspace switch | **Overview dashboard**: tasks and attendance together (below) |

## Themes

`client/src/lib/themes.js`. Every theme is a complete set of colour tokens (page, cards, menus, borders, text,
accent, status colours, chart track, sidebar and banner gradients), applied on `<html>` by `lib/brand.js`; dark themes
also set `data-theme="dark"` (native controls follow). `public/theme-init.js` paints the saved theme before the page
draws. `themes.test.js` checks every theme for WCAG AA: body, muted and accent text on cards, text on the accent fill,
status text on cards, sidebar text and banner text.

The light/dark sun-moon switch is gone: a theme is light or dark by itself. Old saved personal themes that no longer
exist fall back to the company colour.

## Dashboards — data map

**Task Operations** (team task reports): banner chips (active tasks, projects, due this week) and ring (share of
tasks completed) from `/reports/dashboard` and `/tasks?due=next7`; KPI cards: completed this week and daily updates on
time (8-week series, `/reports/dashboard` trends), due in 7 days, overdue (with the 30-day average time to finish);
task status donut; tasks completed per week; project progress; daily updates by team; overdue list; upcoming
deadlines; deadline calendar; recent tasks table.

**Attendance & HR** (`attendance.view_team`): banner chips (people, waiting for approval, holidays) and ring (present
today) from `/hrms/dashboard`; KPI cards present / absent / on leave / late today with the last 14 days and the change
against yesterday (`/hrms/dashboard` trend); the widgets below in the table; by department (`/hrms/dashboard/month`);
employee attendance for the month (EmployeeMonthReport).

The table below lists the first version's widgets (all still used in one of the two dashboards).

All data comes from APIs that already existed; nothing changed on the server.

| Widget | Source | Who sees it |
|---|---|---|
| Welcome banner KPIs: total employees, present today (share) | `/hrms/dashboard` | `attendance.view_team` |
| Welcome banner KPIs: active tasks; due in 7 days | `/reports/dashboard` (tasks.open); `/tasks?due=next7` (meta.total) | team task reports / `tasks.view` |
| (no HR access) overdue tasks, active projects | `/reports/dashboard` | team task reports |
| Attendance summary (present, late, on leave, absent + share) | `/hrms/dashboard` today | `attendance.view_team` |
| Employee presence donut (on time, late, on leave, absent, to review, not recorded) | `/hrms/dashboard` today | `attendance.view_team` |
| Attendance rate (line + area) | `/hrms/dashboard/month` per date | `attendance.view_team` |
| Task status donut (+ overdue chip) | `/reports/dashboard` byStatus, overdue | team task reports |
| Leave requests (pending first, then upcoming approved) | `/leave/requests` (−30 … +60 days) | `leave_requests.view_team` or `approve_all` |
| Upcoming deadlines | `/tasks?status=open&due=next7` | `tasks.view` |
| Team schedule calendar | `/hrms/dashboard/month` (leave, absent, late per date; holidays), `/hrms/dashboard` holidays, `/tasks` due in the month | HR parts with `attendance.view_team`; deadlines with `tasks.view` |
| Recent tasks table (search, status, assignee, sorting, pages) | `/tasks` | `tasks.view` |

### Differences from the reference image (backend limits — no fake data)

- **Monthly attendance Jan–Dec** → the backend counts attendance per month and per date, so the chart shows the
  **daily rate of the chosen month** (month and year menus), with this month's and last month's rate in the header.
  A year chart would need twelve month requests or a new endpoint.
- **Designation** under names → not in the leave or task answers; the leave type is shown instead. The header shows
  the person's role.
- **Meetings / Add event** in the calendar → OlivePulse has no events or meetings, so the calendar shows holidays,
  leave, absences, late arrivals and task deadlines, and has no Add event button.
- **Selection checkboxes** in the tasks table → there are no bulk actions for them, so they are left out (a checkbox
  that does nothing would break "every control works").
- **Task status "Pending / Overdue"** → statuses are To do, In progress, In review, Blocked, Completed; overdue is not
  a status (an open task past its due date), so it is a separate chip under the donut.

The Stage 18 boards (`AdminDashboard.jsx` TasksDashboard, `HrCommandCenter.jsx`) are no longer on Home. Their files are
kept until the product owner decides whether their extra parts (leaderboards, deductions, payroll, project health)
come back below the overview or are removed.

## Files

- Tokens and surfaces: `client/src/styles/index.css`
- Themes: `client/src/lib/themes.js`, `lib/brand.js`, `public/theme-init.js`, `components/layout/ThemeMenu.jsx`
- App name: `client/src/config/app.js` (`VITE_APP_NAME`, `VITE_APP_TAGLINE`)
- Shell: `components/layout/Sidebar.jsx`, `AppShell.jsx`, `Header.jsx`, `MobileMenu.jsx`, `AccountMenu.jsx`, `Brand.jsx`
- Shared components: `components/ui/WelcomeBanner.jsx`, `DonutChart.jsx`, `AreaChart.jsx`, `MonthCalendar.jsx`,
  `Table.jsx`, `Panel.jsx`, `buttonStyles.js`
- Dashboard: `client/src/features/home/overview/*`

## MariaDB / MySQL

No database or server change in this stage.
