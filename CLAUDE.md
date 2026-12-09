# OlivePulse — instructions for Claude

## About me
I am a beginner developer. Explain what you are doing in simple words, tell me exactly which terminal commands to run and where, and stop after each stage so I can test it before we continue.

## The project
OlivePulse is an employee task, project and daily-report management system. The full specification is in docs/requirements/OlivePulse_Requirements.md. Always follow it. The development prompt in docs/requirements/OlivePulse_Development_Master_Prompt_v1.md must also be followed. If something in the spec is unclear or seems wrong, ask me instead of guessing.

## Tech stack (from the spec)
- Frontend: React + Vite, JavaScript/JSX only (no TypeScript), Tailwind CSS 4, lucide-react icons
- Backend: Node.js LTS + Express 5, ES modules, JavaScript only
- Database: MySQL 8 (InnoDB, utf8mb4) with Sequelize 6 and migrations (never sequelize.sync() in real use)
- Use the latest stable versions that actually exist on npm; tell me if a version in the spec is not available
- Local development uses XAMPP (MariaDB 10.4, phpMyAdmin); production will use MySQL 8. All code, migrations and queries must work on both. Avoid MySQL-8-only features unless you have checked MariaDB supports them, and tell me whenever something behaves differently between the two.

## Folder layout
- client/ — React app
- server/ — Express API and background worker
- docs/ — requirements, architecture, API, database, testing, deployment notes

## Rules
- Build stage by stage following Section 12 of the spec. Do not jump ahead.
- After each stage: list every file you created or changed, the commands to run, and a short checklist for me to verify it works.
- API responses use { success, data, meta, message } and errors use { success: false, error: { code, message }, requestId }.
- Never put real passwords or secrets in code. Use .env (git-ignored) and keep .env.example up to date.
- UI follows the Stage 20 "Olive Pulse v2" redesign (approved 7 Dec 2026, replaces Stage 19; plan in docs/architecture/stage-20-plan.md, source mockup "HR and Task Management System/Olive Pulse v2.dc.html"). Dark first with a light mode: a sun/moon button in the header, remembered per browser (client/src/lib/brand.js, colours in client/src/lib/themes.js). No personal colour themes and no company colour. The accent follows the workspace switch: lime in Attendance & HR, violet in Task Operations (dark text on the accent fill). Header (components/layout/Header.jsx): sticky, frosted, full width with a hairline, content centred at most 1560px. Row 1: logo (accent tile with a pulsing dot), the sliding workspace switch in the middle (Alt+1 / Alt+2), search Ctrl K, sun/moon, bell, round avatar (account menu). Row 2: underlined tab navigation with icons (TopNav.jsx; menus grouped in sidebar.js). Below 1024px ☰ opens the menu panel (Sidebar.jsx inside MobileMenu.jsx). Page content is centred at most 1560px wide. App name from client/src/config/app.js. Fonts: Geist for text, Bricolage Grotesque for headings and big numbers, Geist Mono for codes, times, eyebrows and table headers; `tabular-nums` on every time, timer, KPI and number column. Icons: Material Symbols Rounded only (components/ui/Icon.jsx, named icons in components/ui/symbols.jsx); the font is a subset, so a new icon name means rebuilding it (client/scripts/subset-icons.md; icons.test.js fails until then). Flat panels: hairline border, 20px corners, deep soft shadow, border brightens on hover; no glass except the header, no gradients or pastel washes. Shape: controls 10px and 34px high, small cards 12–14px, panels and KPI cards 20px, dialogs 22px; status badges are pills with a hairline and a dot. Page titles (PageHeader): mono uppercase eyebrow, Bricolage title, optional scope pill. Buttons: `primary` = accent fill (form and dialog actions), `ink` = the page's main call to action, `secondary` = outlined. Tables: mono uppercase headers on a hairline, faint row lines. Home for managers: two SEPARATE dashboards following the header switch, built after the mockup in Stage 21 (docs/architecture/stage-21-plan.md): Attendance & HR (client/src/features/home/attendance/AttendanceDashboard.jsx: LIVE marquee, Present right now hero + Late arrivals / On leave / Absent, Check-in flow, Attendance rate, Needs your decision, Out today, Attendance density, employee month list) and Task Operations (client/src/features/home/tasks/TaskDashboard.jsx: Open tasks hero + Due this week / Overdue / On-time completion, Throughput, Workload, Board snapshot, Projects, Waiting for your approval, Recent tasks); real data only. Motion: Framer Motion springs (stiffness 400 / damping 30, press scale 0.98, buttons lift 1px), sliding tab underline and workspace pill, animated numbers and chart drawing, logo pulse — every one stops with reduced motion and with "Pause animations" (Ctrl K, `data-motion="off"`). Dropdown lists float in a portal (components/ui/floating.js) so cards never cover or clip them. Loading states are skeletons; dropdowns are `SelectField` / `FilterSelect` — never a bare <select>. Every colour is a token (client/src/lib/themes.js and styles/index.css) — never hard-code a colour. Both modes with both accents must meet WCAG 2.2 AA (checked in client/src/lib/themes.test.js) and pass the accessibility scan; do not add new contrast failures. Build screens only from the shared components in client/src/components/ui and components/layout, as documented in docs/architecture/design-system.md and shown in the Admin style guide (/style-guide). Don't hand-style controls inside pages.
- No fake data or placeholder dashboards in the final screens.
- Database schema: the approved design is docs/database/schema-blueprint.md. Ask me before adding any table or column that is not in it, and update the blueprint once I approve.

## Testing and databases
- Automated tests must only ever use the olivepulse_test database (TEST_DB_NAME). Never run tests, test scripts or experiments against olivepulse_dev.
- Before running tests or starting any server for testing, check whether a dev server is already running (ports 4000 and 5173) and which database it uses. Never send test requests to a server pointed at olivepulse_dev; use separate ports with DB_NAME=olivepulse_test instead.
