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
- UI follows the Stage 19 "Pastel Aurora" redesign (approved 1 Dec 2026, plan in docs/architecture/stage-19-plan.md, replaces Stage 18): a two-row frosted header across the full width (row 1 logo, Task Operations / Attendance & HR switch, search Ctrl K, colour theme, bell, account with name and role; row 2 the top navigation with icons, components/layout/TopNav.jsx, menus grouped in components/layout/sidebar.js); below 1024px ☰ opens the pastel menu panel (Sidebar.jsx inside MobileMenu.jsx). No sidebar on wide screens, and page content has NO max-width (full width). Seven colour themes per person, remembered per browser (client/src/lib/themes.js, palette button): Lavender (default), Ocean, Mint, Rose, Sunset (light) and Black & Gold, Midnight (dark). Each theme is a complete token set (cards, menus, text, status, sidebar, banner); dark themes set data-theme="dark". With no personal theme, the admin's company colour applies (Admin → Settings → Company colour, client/src/lib/brand.js). No sun/moon switch and no per-workspace accent any more. App name from client/src/config/app.js. Plus Jakarta Sans with JetBrains Mono for codes; `tabular-nums` on every time, timer, KPI and number column. Frosted glass cards (`glass`), pastel welcome banner (`hero-surface`), pastel status tiles (`tile-success|warning|info|danger`). Shape: controls 8px and 32px high, small cards 12px, cards 16px, dialogs and the banner 20px; soft card shadows that lift on hover (`lift`); status badges are pills. Gradients only in the sidebar, the banner, the soft page wash, chart lines/areas and the primary button (a subtle same-hue gradient). Modern tables (components/ui/Table.jsx): header as a soft rounded band, sentence-case labels, faint row lines, accent tint on hover. Dashboards have continuous animations by the product owner's request (banner gradient flow, light sweep and drifting glows, floating illustration, breathing KPI icons, pulsing donut centre and chart marker, slow background drift) plus Framer Motion springs (stiffness 400 / damping 30, press scale 0.98), animated numbers and chart drawing — every one stops with reduced motion and with "Pause animations" (Ctrl K, `data-motion="off"`). Deep layered card shadows. Dropdown lists float in a portal (components/ui/floating.js) so cards never cover or clip them. Home for managers: two SEPARATE dashboards, Task Operations and Attendance & HR (client/src/features/home/overview/OverviewDashboard.jsx), following the header switch; real data only, see the data map in the plan. Loading states are skeletons; dropdowns are `SelectField` / `FilterSelect` — never a bare <select>. Every colour is a token in client/src/styles/index.css (and in each theme) — never hard-code a colour. Every theme must meet WCAG 2.2 AA (checked in client/src/lib/themes.test.js) and pass the accessibility scan; do not add new contrast failures. Build screens only from the shared components in client/src/components/ui and components/layout, as documented in docs/architecture/design-system.md and shown in the Admin style guide (/style-guide). Don't hand-style controls inside pages.
- No fake data or placeholder dashboards in the final screens.
- Database schema: the approved design is docs/database/schema-blueprint.md. Ask me before adding any table or column that is not in it, and update the blueprint once I approve.

## Testing and databases
- Automated tests must only ever use the olivepulse_test database (TEST_DB_NAME). Never run tests, test scripts or experiments against olivepulse_dev.
- Before running tests or starting any server for testing, check whether a dev server is already running (ports 4000 and 5173) and which database it uses. Never send test requests to a server pointed at olivepulse_dev; use separate ports with DB_NAME=olivepulse_test instead.
