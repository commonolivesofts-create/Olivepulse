# OlivePulse — Stage 0 architecture baseline

Status: **Approved 15 October 2026** · Prepared 15 October 2026 · Source: [Requirements v1.0](../requirements/OlivePulse_Requirements.md) and [Master prompt v1](../requirements/OlivePulse_Development_Master_Prompt_v1.md)

Stage 0 turns the requirements into concrete plans before any business code is written. All [open decisions](open-decisions.md) were approved on 15 October 2026.

## Stage 0 documents

| Document | What it answers |
|---|---|
| [Requirements traceability](requirements-traceability.md) | Which stage delivers each requirement, and its status |
| [Roles, permissions and data scope](roles-and-access.md) | Who may do what, and on whose records |
| [Database blueprint](../database/schema-blueprint.md) | All tables, relationships and the ER diagram |
| [Site map](sitemap.md) | Every page, its URL, who sees it and which stage builds it |
| [API inventory](../api/api-inventory.md) | Every route with its permission and data-scope rule |
| [Risk log](risk-log.md) | What could go wrong and how we prevent it |
| [Future ideas](future-ideas.md) | Improvements noticed while building, not planned yet |
| [Open decisions](open-decisions.md) | Decisions D-1…D-21 (Section 12.2 + gaps found in Stage 0) — all approved |
| [Stage 2 file plan](stage-2-file-plan.md) | Every file Stage 2 will create or change |
| [Stage 3 plan](stage-3-plan.md), [Stage 4 plan](stage-4-plan.md), [Stage 5 plan](stage-5-plan.md) | Checkpoints and decisions of each later stage |

## Architecture in one picture

```mermaid
flowchart LR
  subgraph Browser
    SPA["React SPA<br/>(client/)"]
  end
  subgraph Server["Node.js (server/)"]
    API["Express API<br/>/api/v1"]
    Worker["Worker process<br/>(Stage 4)"]
  end
  DB[("MySQL 8<br/>MariaDB locally")]
  Mail["SMTP / dev mail folder"]

  SPA -- "JSON over HTTPS<br/>session cookie + CSRF header" --> API
  API -- Sequelize --> DB
  API -- "outbox rows<br/>(same transaction)" --> DB
  Worker -- "polls outbox,<br/>scheduled jobs" --> DB
  Worker --> Mail
```

- **Modular monolith** (Section 8.1): one API codebase split into feature modules (`server/src/modules/<feature>`), plus a separate worker process from Stage 4 that shares the same services and database.
- **The browser never decides access.** Every request passes through: authenticate → permission check → data-scope filter in the service/query. Hiding a button is cosmetic only.
- **Notifications are reliable:** business actions write an outbox row inside the same database transaction; the worker delivers it later (Stage 4).

## Request flow (from Stage 2)

```mermaid
sequenceDiagram
  participant B as Browser
  participant M as Middleware
  participant C as Controller
  participant S as Service
  participant D as Database
  B->>M: PATCH /api/v1/employees/42 (cookie + X-CSRF-Token)
  M->>M: requestId, helmet, CORS, JSON parse
  M->>M: authenticate (session cookie → user, role, permissions)
  M->>M: csrf check (state-changing requests)
  M->>M: requirePermission('employees.update')
  M->>C: validated body (zod)
  C->>S: updateEmployee(actor, 42, changes)
  S->>D: is 42 inside actor's data scope?
  alt outside scope
    S-->>B: 404 NOT_FOUND (concealed)
  else inside scope
    S->>D: UPDATE + audit_logs row (one transaction)
    S-->>B: 200 { success, data }
  end
```

## Key technical decisions

| Topic | Decision | Why |
|---|---|---|
| Sessions | Opaque random token in an `HttpOnly`, `Secure`, `SameSite=Lax` cookie; only its SHA-256 hash is stored in `auth_sessions` | Server can revoke any session instantly (logout everywhere, deactivation); nothing secret in browser storage |
| CSRF | Double-submit token: `GET /auth/csrf` sets a readable cookie, client echoes it in `X-CSRF-Token` on every non-GET request; plus `Origin` check | Required by spec for cookie-authenticated mutations |
| Password hashing | Argon2id (`argon2` package) | Spec's preferred option |
| Rate limiting | `express-rate-limit` on login, forgot-password, reset and activate | Spec 10.1 abuse controls |
| Access control | Permission key check in middleware + data scope in service/query (recursive CTE for the reporting tree) | Spec 3.2 |
| Out-of-scope records | Return **404** (concealed), not 403, when a record exists but is outside the caller's scope | Avoids revealing that an ID exists (master prompt acceptance #2) |
| IDs | `BIGINT UNSIGNED` auto-increment PKs; visible codes (`employee_code`, `task_no`, `project_code`) are separate unique columns | Spec 9.1 |
| Time | All instants stored as UTC `DATETIME(3)`; work dates as `DATE` in the company time zone | Spec 9.1 |
| Database portability | Every migration runs on MariaDB 10.4 (local) and MySQL 8 (production); see [migrations guide](../database/migrations.md) | CLAUDE.md |
