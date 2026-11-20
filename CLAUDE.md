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
- UI follows Amendment 7.2-B (Stage 5G, reference docs/design/reference-dark.png): a dark and a light theme (sun/moon switch, follows the system setting, remembered per browser), a floating pill top bar with grouped menus and the Ctrl K command palette, one blue accent with slate-teal for secondary data (blue revamp, 19 Nov 2026 — replaced amber), Geist with Geist Mono for codes and numbers, a faint grid texture, line-and-node illustrations. Talent-style motion layer (from zamil-revamp): soft card lift, hover light, rotating accent border, rising cards, aurora masthead on Home — all off with reduced motion; thin borders; buttons, tags, badges and navigation are pills, inputs 10px, cards 12px, panels and dialogs 16px. Every colour is a token in client/src/styles/index.css with a value for each theme — never hard-code a colour. Both themes must meet WCAG 2.2 AA and pass the accessibility scan. Build screens only from the shared components in client/src/components/ui and components/layout, as documented in docs/architecture/design-system.md and shown in the Admin style guide (/style-guide). Don't hand-style controls inside pages.
- No fake data or placeholder dashboards in the final screens.
- Database schema: the approved design is docs/database/schema-blueprint.md. Ask me before adding any table or column that is not in it, and update the blueprint once I approve.

## Testing and databases
- Automated tests must only ever use the olivepulse_test database (TEST_DB_NAME). Never run tests, test scripts or experiments against olivepulse_dev.
- Before running tests or starting any server for testing, check whether a dev server is already running (ports 4000 and 5173) and which database it uses. Never send test requests to a server pointed at olivepulse_dev; use separate ports with DB_NAME=olivepulse_test instead.
