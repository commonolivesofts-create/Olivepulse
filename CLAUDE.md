# OlivePulse — instructions for Claude

## About me
I am a beginner developer. Explain what you are doing in simple words, tell me exactly which terminal commands to run and where, and stop after each stage so I can test it before we continue.

## The project
OlivePulse is an employee task, project and daily-report management system. The full specification is in docs/requirements/OlivePulse_Requirements.md. Always follow it. If something in the spec is unclear or seems wrong, ask me instead of guessing.

## Tech stack (from the spec)
- Frontend: React + Vite, JavaScript/JSX only (no TypeScript), Tailwind CSS 4, lucide-react icons
- Backend: Node.js LTS + Express 5, ES modules, JavaScript only
- Database: MySQL 8 (InnoDB, utf8mb4) with Sequelize 6 and migrations (never sequelize.sync() in real use)
- Use the latest stable versions that actually exist on npm; tell me if a version in the spec is not available

## Folder layout
- client/ — React app
- server/ — Express API and background worker
- docs/ — requirements, architecture, API, database, testing, deployment notes

## Rules
- Build stage by stage following Section 12 of the spec. Do not jump ahead.
- After each stage: list every file you created or changed, the commands to run, and a short checklist for me to verify it works.
- API responses use { success, data, meta, message } and errors use { success: false, error: { code, message }, requestId }.
- Never put real passwords or secrets in code. Use .env (git-ignored) and keep .env.example up to date.
- UI follows the design tokens in Section 7.2: shadowless, thin borders, 6–10px radius.
- No fake data or placeholder dashboards in the final screens.
