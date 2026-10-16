# Stage 2 tables (as built)

Created by the migrations in `server/src/database/migrations/` (2A: `20261015130000` … `20261015130500`). All tables are InnoDB, `utf8mb4_unicode_ci`, with `BIGINT UNSIGNED` keys and `DATETIME(3)` UTC timestamps. Full design: [schema-blueprint.md](schema-blueprint.md).

| Migration | Tables |
|---|---|
| `…130000-create-employees` | `employees` |
| `…130100-create-users` | `users` |
| `…130200-create-access-tables` | `roles`, `user_roles`, `modules`, `resources`, `permissions`, `role_permissions` |
| `…130300-create-auth-tables` | `auth_sessions`, `password_reset_tokens`, `email_verification_tokens` |
| `…130400-create-audit-logs` | `audit_logs` |
| `…130500-create-system-settings` | `system_settings` |

| Seeder | Data |
|---|---|
| `…140000-access-catalog` | 3 roles, 2 modules, 7 resources, 17 permissions, default grants (Admin 17, Manager 5, Employee 4) from `src/database/accessCatalog.js` |
| `…140100-system-settings` | `daily_reporting.default_required = true` |

## Constraints

| Table | Constraint |
|---|---|
| employees | UQ `employee_code`; FK `manager_employee_id → employees.id` (RESTRICT); CHECK `status IN (ACTIVE, INACTIVE)`; CHECK `daily_requirement_override IN (INHERIT, REQUIRED, EXEMPT)`; index (`manager_employee_id`, `status`), (`last_name`, `first_name`) |
| users | UQ `employee_id`, UQ `email`; FK → employees (RESTRICT); CHECK `status IN (INVITED, ACTIVE, DISABLED)` |
| roles | UQ `code`; CHECK `data_scope IN (ALL, SELF_AND_DESCENDANTS, SELF)` |
| resources | UQ `code`; CHECK `type IN (PAGE, FORM, WIDGET, REPORT, API, ACTION)` |
| permissions | UQ (`resource_id`, `action_code`) |
| auth_sessions | UQ `session_token_hash`; index (`user_id`, `revoked_at`) |
| token tables | UQ `token_hash`; index (`user_id`, `used_at`) |
| audit_logs | indexes (`resource_type`, `resource_id`, `created_at`), (`actor_user_id`, `created_at`), (`created_at`) |

## Differences from the blueprint

- **Unique constraints were missing until 16 Oct 2026.** The 2A migrations declared them in a form Sequelize ignores; migration `20261016090000-add-missing-unique-constraints.js` adds all nine (`employees.employee_code`, `users.employee_id`, `users.email`, `roles.code`, `modules.code`, `resources.code` and the three token hashes). `tests/schema.test.js` now checks them.

- **No `CHECK (manager_employee_id <> id)`.** MySQL 8 does not allow a CHECK constraint on a column that refers to an AUTO_INCREMENT column (MariaDB does). "No self-manager / no loops" is enforced in the employee service (Stage 2B) instead.
- **Added columns:** `auth_sessions.revoked_reason` (why a session ended: LOGOUT, IDLE_TIMEOUT, PASSWORD_CHANGED, …) and `auth_sessions.device_label` (e.g. "Chrome on Windows", shown on "My sessions"; the full browser string is only stored as a hash); `permissions.description` (shown in the permission matrix in 2C).

## Rollback

- `npm run db:migrate:undo` rolls back one migration; each `down` drops its tables. **Dropping a table deletes its data** — never undo these in production once real users exist.
- `npm run db:seed:undo` removes the seeded catalog, but keeps roles still assigned to users (protected by foreign keys).
