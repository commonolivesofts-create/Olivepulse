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
- UI follows the Stage 18 redesign (approved 30 Nov 2026, plan in docs/architecture/stage-18-plan.md, replaces Stage 17 Navy & Gold and Grove): a dark and a light theme (sun/moon switch, follows the system setting, remembered per browser), neutral slate surfaces, and an accent that follows the workspace — emerald/teal for Task Operations, deep navy/teal for Attendance & HR (changed from indigo/violet on 1 Dec 2026), cobalt for the unified user panel (set by `data-workspace` on <html>); an admin can replace these with one company colour for the whole app (Admin → Settings → Company colour, client/src/lib/brand.js), and each person can pick a personal colour theme with light and dark versions from the palette button in the header (client/src/lib/themes.js; it wins over the company colour, remembered per browser). Inter with JetBrains Mono for codes and numbers (Stage 18C); `tabular-nums` on every time, timer, KPI and number column. "Aurora Glass" (Stage 18E, requested by the product owner): glass cards and sidebar/header (`glass`, `glass-strong`) over a slowly drifting aurora background, a dark dashboard hero with live clock and progress ring, self-drawing sparklines, rotating gradient borders on KPI cards — every continuous animation stops with reduced motion and with "Pause animations" in Ctrl K (`data-motion="off"`, WCAG 2.2.2); compact padding, thin borders; Stage 18F shape: controls 8px and 32px high, small cards 12px, cards 16px, dialogs and the hero 20px, soft layered card shadows that lift on hover (`lift`); tags, filters and status badges are pills (translucent tint + 1px border). Colour washes are light pastels (`--color-pastel-*`, per workspace); buttons, icon tiles and the workspace switch are solid or soft-tinted, never gradient. Gradients only in thin chart lines and rings (`grad-from` → `grad-to`). Motion with Framer Motion (springs stiffness 400 / damping 30, press scale 0.98, staggered lists, animated KPI numbers, CSS `scroll-reveal` on cards) inside `MotionConfig reducedMotion="user"`, so reduced motion turns it off. Shell (Stage 18I): NO sidebar — a sticky two-row glass header: row 1 logo, the Task Operations / Attendance & HR switch, search (Ctrl K), theme, bell, account; row 2 the top navigation (components/layout/TopNav.jsx: short menus Home, My space, Work, People, Attendance, Leave, Payroll, Reports, Admin — a menu with several pages opens a panel with a column per section; menus are grouped in components/layout/sidebar.js). Below 1024px a ☰ slide-in menu (MobileMenu.jsx). In a workspace only that workspace's pages show, plus truly shared ones (item-level `app` in navItems.js; Settings is Task Operations). Loading states are skeletons (`Spinner` draws skeleton rows, `PageSkeleton` while a page downloads); dropdowns are `SelectField` / `FilterSelect` (custom list, hidden native select keeps name/value/onChange) — never a bare <select>. Every colour is a token in client/src/styles/index.css with a value for each theme — never hard-code a colour. Both themes must meet WCAG 2.2 AA and pass the accessibility scan, EXCEPT the brief colours listed under "Known contrast failures" in stage-18-plan.md, which the product owner accepted; do not add new failures. Build screens only from the shared components in client/src/components/ui and components/layout, as documented in docs/architecture/design-system.md and shown in the Admin style guide (/style-guide). Don't hand-style controls inside pages.
- No fake data or placeholder dashboards in the final screens.
- Database schema: the approved design is docs/database/schema-blueprint.md. Ask me before adding any table or column that is not in it, and update the blueprint once I approve.

## Testing and databases
- Automated tests must only ever use the olivepulse_test database (TEST_DB_NAME). Never run tests, test scripts or experiments against olivepulse_dev.
- Before running tests or starting any server for testing, check whether a dev server is already running (ports 4000 and 5173) and which database it uses. Never send test requests to a server pointed at olivepulse_dev; use separate ports with DB_NAME=olivepulse_test instead.
