import { describe, expect, it } from 'vitest';
import { QueryTypes } from 'sequelize';
import { sequelize } from '../src/database/models/index.js';

/**
 * Guards the approved blueprint: every unique rule must exist as a real database index.
 * (Stage 2A shipped without most of them — this test makes sure that cannot happen again.)
 */
const EXPECTED_UNIQUE = [
  ['employees', 'employee_code'],
  ['users', 'employee_id'],
  ['users', 'email'],
  ['roles', 'code'],
  ['modules', 'code'],
  ['resources', 'code'],
  ['permissions', 'resource_id,action_code'],
  ['auth_sessions', 'session_token_hash'],
  ['password_reset_tokens', 'token_hash'],
  ['email_verification_tokens', 'token_hash'],
  ['projects', 'project_code'],
  ['tasks', 'task_no'],
  ['calendar_holidays', 'calendar_id,holiday_date'],
  ['daily_reports', 'employee_id,work_date'],
  ['daily_report_exceptions', 'employee_id,work_date'],
  ['notifications', 'idempotency_key'],
  ['notification_outbox', 'event_key'],
  ['job_executions', 'logical_key'],
  ['notification_rules', 'event_code'],
];

describe('database schema', () => {
  it('stores automatic created_at / updated_at with milliseconds, like every instant (DATETIME(3))', () => {
    for (const model of Object.values(sequelize.models)) {
      for (const name of ['createdAt', 'updatedAt']) {
        const attribute = model.getAttributes()[name];
        if (attribute) expect(attribute.type.toSql(), `${model.name}.${name}`).toBe('DATETIME(3)');
      }
    }
  });

  it('has every unique constraint from the blueprint', async () => {
    const rows = await sequelize.query(
      `SELECT TABLE_NAME AS t, GROUP_CONCAT(COLUMN_NAME ORDER BY SEQ_IN_INDEX) AS cols
       FROM information_schema.STATISTICS
       WHERE TABLE_SCHEMA = DATABASE() AND NON_UNIQUE = 0 AND INDEX_NAME <> 'PRIMARY'
       GROUP BY TABLE_NAME, INDEX_NAME`,
      { type: QueryTypes.SELECT },
    );
    const actual = new Set(rows.map((row) => `${row.t}:${row.cols}`));
    for (const [table, cols] of EXPECTED_UNIQUE) {
      expect(actual.has(`${table}:${cols}`), `${table}(${cols}) should be unique`).toBe(true);
    }
  });

  it('rejects a duplicate role code at the database level', async () => {
    await expect(
      sequelize.query("INSERT INTO roles (code, name, data_scope, is_system) VALUES ('ADMIN', 'Duplicate', 'ALL', 0)"),
    ).rejects.toMatchObject({ name: 'SequelizeUniqueConstraintError' });
  });
});
