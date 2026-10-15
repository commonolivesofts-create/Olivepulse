# OlivePulse

Employee task, project and daily-report management system by OliveSoft.

- `client/` — React + Vite + Tailwind CSS 4 web app
- `server/` — Express 5 REST API (ES modules) with Sequelize 6
- `docs/` — requirements, architecture and technical notes

| Document | |
|---|---|
| Specification | [docs/requirements/OlivePulse_Requirements.md](docs/requirements/OlivePulse_Requirements.md) |
| Architecture baseline (Stage 0) | [docs/architecture/README.md](docs/architecture/README.md) |
| API reference | [docs/api/openapi.yaml](docs/api/openapi.yaml) · [route list](docs/api/api-inventory.md) |
| Database | [blueprint](docs/database/schema-blueprint.md) · [migrations guide](docs/database/migrations.md) |
| Testing | [docs/testing/README.md](docs/testing/README.md) |

## Requirements

- Node.js 24 LTS or newer (`node -v`)
- Local database: XAMPP with MySQL/MariaDB running on port 3306
- Production database: MySQL 8

## First-time setup

1. **Start the database.** Open the XAMPP Control Panel and click **Start** next to MySQL.
2. **Create the database** (once). In phpMyAdmin (http://localhost/phpmyadmin) run:
   ```sql
   CREATE DATABASE olivepulse_dev CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
   ```
3. **Server settings.** Copy `server/.env.example` to `server/.env`, check the values, and set `AUTH_HASH_SECRET` to a random value:
   ```
   node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
   ```
4. **Install packages:**
   ```
   cd server
   npm install
   cd ../client
   npm install
   ```
5. **Create the tables and reference data** (inside `server/`):
   ```
   npm run db:migrate
   npm run db:seed
   ```
6. **Create the first Admin** (inside `server/`, once):
   ```
   npm run admin:create
   ```
   It asks for your first name, last name and email, then prints a one-time link (valid **24 hours**, fixed). Start both apps (below), open the link and choose your password.
   Employees invited later receive an email link valid for `INVITE_TTL_HOURS` (default **72 hours**).

## Running in development

Use two terminals.

**Terminal 1 — API** (from the project folder):
```
cd server
npm run dev
```
The API runs at http://localhost:4000/api/v1 and restarts when you save a file. It does **not** reload `server/.env` — stop it (`Ctrl + C`) and start it again after changing settings.

**Terminal 2 — web app** (from the project folder):
```
cd client
npm run dev
```
Open http://localhost:5173 and sign in.

Stop either one with `Ctrl + C`.

## Emails in development

With `MAIL_TRANSPORT=file` (the default), emails are **not sent**. Each one is saved in `server/.mail/` as an `.eml` file (double-click to open it in Outlook or Mail), and the link inside is also printed in the API terminal. The folder is git-ignored; delete old files whenever you like.

To send real emails, set `MAIL_TRANSPORT=smtp` and fill in the `SMTP_*` settings in `server/.env`, then restart the API.

## Useful commands

| Where | Command | What it does |
|---|---|---|
| server, client | `npm test` | Runs the automated tests (server tests use the separate `olivepulse_test` database) |
| server, client | `npm run lint` | Checks code for mistakes |
| server, client | `npm run format` | Formats code with Prettier |
| server | `npm run db:migrate` | Applies database migrations |
| server | `npm run db:migrate:status` | Shows which migrations have run |
| server | `npm run db:seed` | Loads roles, permissions and default settings (safe to run again) |
| server | `npm run admin:create` | Creates the first Admin; `-- --force` only to recover from a lock-out |
| client | `npm run build` | Builds the web app for production into `client/dist` |

## Health endpoints

- `GET /api/v1/health` — the API process is running (no database check)
- `GET /api/v1/ready` — the API **and** the database are ready; returns 503 if the database is unreachable

## Security notes

- Sessions use an `HttpOnly` cookie; every state-changing request needs the CSRF token (handled by the web app automatically).
- Sessions end after 2 hours of inactivity or 12 hours in total (`SESSION_IDLE_MINUTES`, `SESSION_ABSOLUTE_HOURS`).
- Passwords: at least 12 characters, common passwords rejected, hashed with Argon2id. Nobody, including Admins, can see a password.

## Production notes

- **Database user:** local development uses XAMPP's `root` user with no password. Production **must** use a separate least-privilege database user with a strong password, limited to the OlivePulse database and only the privileges the app needs. The server refuses to start in production with an empty `DB_PASSWORD`.
- **MySQL 8 check:** local development runs on MariaDB. Before launch, run all migrations on a **clean MySQL 8 database** (and roll them back once) to confirm they work there.
- **HTTPS:** cookies are always marked `Secure` in production. Set `TRUST_PROXY=1` when running behind a reverse proxy such as Nginx.
- Never use `sequelize.sync()`; apply schema changes with `npm run db:migrate`.
