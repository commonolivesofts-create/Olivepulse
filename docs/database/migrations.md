# Database migrations and seeders

Tables are created and changed **only** by migration files in `server/src/database/migrations/`.
Never use `sequelize.sync()` and never create or alter tables by hand in phpMyAdmin.

## Commands (run inside `server/`)

| Command | What it does |
|---|---|
| `npm run db:migrate` | Applies all migrations that have not run yet |
| `npm run db:migrate:status` | Lists every migration as `up` (applied) or `down` (pending) |
| `npm run db:migrate:undo` | Rolls back the most recent migration |
| `npm run db:seed` | Runs all seeders that have not run yet |
| `npm run db:seed:undo` | Rolls back all seeders |

Applied migrations are tracked in the `sequelize_meta` table, applied seeders in `sequelize_data`.
These two tracking tables use `utf8` (the Sequelize CLI always creates them that way); they only store file names.

## Writing a migration

The server uses ES modules, so migration files must use `export`, not `module.exports`.
`npx sequelize-cli migration:generate` produces the old CommonJS format — convert it, or start from this template:

```js
// server/src/database/migrations/20261016090000-create-example.js
/** @param {import('sequelize').QueryInterface} queryInterface @param {typeof import('sequelize')} Sequelize */
export async function up(queryInterface, Sequelize) {
  await queryInterface.createTable(
    'examples',
    {
      id: { type: Sequelize.BIGINT.UNSIGNED, autoIncrement: true, primaryKey: true },
      name: { type: Sequelize.STRING(150), allowNull: false },
      created_at: { type: Sequelize.DATE(3), allowNull: false, defaultValue: Sequelize.literal('CURRENT_TIMESTAMP(3)') },
      updated_at: { type: Sequelize.DATE(3), allowNull: false, defaultValue: Sequelize.literal('CURRENT_TIMESTAMP(3)') },
    },
    { charset: 'utf8mb4', collate: 'utf8mb4_unicode_ci', engine: 'InnoDB' },
  );
}

export async function down(queryInterface) {
  await queryInterface.dropTable('examples');
}
```

## Unique constraints — use addConstraint

`unique: 'uq_name'` inside `createTable()` is **silently ignored** by Sequelize's queryInterface on MySQL/MariaDB (Stage 2A shipped without most unique indexes because of this; fixed by `20261016090000-add-missing-unique-constraints.js`). Always add unique keys like this:

```js
await queryInterface.addConstraint('users', { type: 'unique', fields: ['email'], name: 'uq_users_email' });
```

`tests/schema.test.js` lists every unique constraint the blueprint requires — add new ones there too. In `down`, if a foreign key uses the unique index, add a plain index before removing it.

## MariaDB (local) vs MySQL 8 (production)

Local development uses XAMPP's MariaDB 10.4; production uses MySQL 8. Every migration must work on both.

- Use collation `utf8mb4_unicode_ci`. MySQL 8's default `utf8mb4_0900_ai_ci` does not exist in MariaDB.
- Avoid functional indexes and descending indexes (not supported in MariaDB 10.4).
- `JSON` columns are `LONGTEXT` in MariaDB and come back as their JSON **text**; MySQL 8 returns them already **decoded**. Read them only through `jsonColumn()` in a model, or `readJsonValue()` (`src/database/jsonValue.js`) for plain SQL. Never guess with "if it is a string, `JSON.parse` it": a value that is itself a string (the cutoff time `"09:00"`) would be decoded twice on MySQL 8 — the 500 error the browser tests found in CI (5D-3). Also, `jsonColumn()` always returns a **fresh copy**: on MySQL 8 the decoded value would otherwise be the model's own stored object, and changing it in place makes Sequelize skip the save (a used recovery code stayed usable). `tests/database.json.test.js` checks every kind of value and in-place changes.
- **Strict SQL mode:** MySQL 8 refuses values that do not fit a column; XAMPP's MariaDB is not strict and silently cuts them. The app sets MySQL 8's default SQL mode on every connection (`src/database/index.js`), so your computer behaves like production.
- CHECK constraints, CTEs and window functions work on both.
- **Before launch, run all migrations on a clean MySQL 8 database** and roll them back once.

## Rollback cautions

- `db:migrate:undo` runs the migration's `down` function. A `down` that drops a table or column deletes that data.
- In production, back up the database before migrating, and prefer a new forward migration over undoing one.

## Stage 6 (2026-10-20): Leads, sub-projects, attachments

| File | What it does |
|---|---|
| `20261020100000-add-project-parent.js` | `projects.parent_project_id` (NULL, FK `fk_projects_parent` RESTRICT, index `ix_projects_parent`) — sub-projects, D-98 |
| `20261020110000-create-attachments.js` | `task_attachments` and `daily_report_attachments` (unique `storage_key`, indexes on the parent and `deleted_at`) — D-103 |
| seeder `20261020100100-lead-attachments-catalog.js` | `tasks.attach` and `daily_reports.attach` (Managers and Employees), the `PROJECT_LEAD_ASSIGNED` notification rule with its email — idempotent |

Both migrations have a working `down`. Nothing in them is MySQL-8-only (tested on MariaDB 10.4 locally and MySQL 8 in CI).

## Task changes (2026-10-22): several assignees

| File | What it does |
|---|---|
| `20261022100000-add-task-group.js` | `tasks.group_task_id` (NULL, FK `fk_tasks_group` to `tasks.id` RESTRICT, index `ix_tasks_group`) — one task per person, linked, D-115 … D-118 |

It has a working `down` and nothing MySQL-8-only (a self-referencing foreign key works the same on MariaDB 10.4).

## Task changes (2026-10-22): approval for tasks created by Employees

| File | What it does |
|---|---|
| `20261022110000-add-task-approval.js` | `tasks.approver_employee_id` (NULL, FK to `employees` RESTRICT), `tasks.approved_at` (DATETIME(3) NULL), `tasks.approved_by_user_id` (NULL, FK to `users` RESTRICT), index `ix_tasks_approver_status`; the status checks `chk_tasks_status`, `chk_task_status_history_from` and `_to` also allow `PENDING_APPROVAL` and `REJECTED` — D-119 … D-124 |
| seeder `20261022110100-task-approval-catalog.js` | the rules `TASK_APPROVAL_REQUESTED`, `TASK_APPROVED`, `TASK_REJECTED`, `TASK_APPROVAL_REMINDER` with their emails (on), and the setting `tasks.employee_tasks_need_approval` = true — idempotent, D-126, D-129, D-131 |

The checks are replaced with `ALTER TABLE … DROP CONSTRAINT` / `ADD CONSTRAINT`, which MariaDB 10.4 and MySQL 8.0.19+ both understand. The `down` refuses while tasks are waiting or rejected (the old check fails): decide about them first; nothing is changed automatically.
