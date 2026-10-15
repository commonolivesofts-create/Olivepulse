# OlivePulse

Employee task, project and daily-report management system by OliveSoft.

- `client/` — React + Vite + Tailwind CSS 4 web app
- `server/` — Express 5 REST API (ES modules) with Sequelize 6
- `docs/` — requirements and technical notes

Full specification: [docs/requirements/OlivePulse_Requirements.md](docs/requirements/OlivePulse_Requirements.md)
API reference: [docs/api/openapi.yaml](docs/api/openapi.yaml)
Migrations guide: [docs/database/migrations.md](docs/database/migrations.md)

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
3. **Server settings.** Copy `server/.env.example` to `server/.env` and check the values.
4. **Install packages:**
   ```
   cd server
   npm install
   cd ../client
   npm install
   ```
5. **Run migrations** (inside `server/`): `npm run db:migrate`

## Running in development

Use two terminals.

**Terminal 1 — API** (from the project folder):
```
cd server
npm run dev
```
The API runs at http://localhost:4000/api/v1 and restarts when you save a file.

**Terminal 2 — web app** (from the project folder):
```
cd client
npm run dev
```
Open http://localhost:5173. The home page shows whether the API and database are connected.

Stop either one with `Ctrl + C`.

## Useful commands

| Where | Command | What it does |
|---|---|---|
| server | `npm test` | Runs the automated API tests |
| server, client | `npm run lint` | Checks code for mistakes |
| server, client | `npm run format` | Formats code with Prettier |
| server | `npm run db:migrate` | Applies database migrations |
| server | `npm run db:migrate:status` | Shows which migrations have run |
| server | `npm run db:seed` | Runs seeders (none yet) |
| client | `npm run build` | Builds the web app for production into `client/dist` |

## Health endpoints

- `GET /api/v1/health` — the API process is running (no database check)
- `GET /api/v1/ready` — the API **and** the database are ready; returns 503 if the database is unreachable

## Production notes

- **Database user:** local development uses XAMPP's `root` user with no password. Production **must** use a separate least-privilege database user with a strong password, limited to the OlivePulse database and only the privileges the app needs. The server refuses to start in production with an empty `DB_PASSWORD`.
- **MySQL 8 check:** local development runs on MariaDB. Before launch, run all migrations on a **clean MySQL 8 database** (and roll them back once) to confirm they work there.
- Never use `sequelize.sync()`; apply schema changes with `npm run db:migrate`.
