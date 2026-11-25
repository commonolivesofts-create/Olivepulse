/**
 * Stage 8C — leave requests (blueprint tables 56–59, approved 2026-11-25):
 *   leave_requests             one application: type, dates, halves, units, status, decision
 *   leave_request_days         one row per date of a request (the overlap check and, in 8D, attendance)
 *   leave_request_history      every status change with who and why (append-only, row 129)
 *   leave_request_attachments  files on a request, like task attachments (decision 3)
 * and the foreign key leave_ledger_entries.leave_request_id.
 */
const TABLE_OPTIONS = { engine: 'InnoDB', charset: 'utf8mb4', collate: 'utf8mb4_unicode_ci' };

/** @param {import('sequelize').QueryInterface} queryInterface @param {typeof import('sequelize')} Sequelize */
export async function up(queryInterface, Sequelize) {
  const q = (sql) => queryInterface.sequelize.query(sql);
  const now = () => ({
    type: Sequelize.DATE(3),
    allowNull: false,
    defaultValue: Sequelize.literal('CURRENT_TIMESTAMP(3)'),
  });
  const id = () => ({ type: Sequelize.BIGINT.UNSIGNED, autoIncrement: true, primaryKey: true });
  const fk = (table, allowNull = false) => ({
    type: Sequelize.BIGINT.UNSIGNED,
    allowNull,
    references: { model: table, key: 'id' },
    onDelete: 'RESTRICT',
    onUpdate: 'RESTRICT',
  });

  await queryInterface.createTable(
    'leave_requests',
    {
      id: id(),
      request_no: { type: Sequelize.STRING(20), allowNull: false, unique: true },
      employee_id: fk('employees'),
      entity_id: fk('entities'),
      leave_type_id: fk('leave_types'),
      from_date: { type: Sequelize.DATEONLY, allowNull: false },
      to_date: { type: Sequelize.DATEONLY, allowNull: false },
      from_part: { type: Sequelize.STRING(15), allowNull: false, defaultValue: 'FULL' },
      to_part: { type: Sequelize.STRING(15), allowNull: false, defaultValue: 'FULL' },
      units: { type: Sequelize.DECIMAL(5, 2), allowNull: false },
      // Resolved when applied: the employee's paid / unpaid override, otherwise the leave type (row 112).
      is_paid: { type: Sequelize.BOOLEAN, allowNull: false },
      reason: { type: Sequelize.STRING(1000), allowNull: false },
      status: { type: Sequelize.STRING(20), allowNull: false, defaultValue: 'PENDING' },
      approver_user_id: fk('users', true),
      decided_at: { type: Sequelize.DATE(3), allowNull: true },
      decision_remark: { type: Sequelize.STRING(500), allowNull: true },
      cancelled_at: { type: Sequelize.DATE(3), allowNull: true },
      cancel_reason: { type: Sequelize.STRING(500), allowNull: true },
      row_version: { type: Sequelize.INTEGER.UNSIGNED, allowNull: false, defaultValue: 1 },
      created_at: now(),
      updated_at: now(),
    },
    TABLE_OPTIONS,
  );
  await queryInterface.addIndex('leave_requests', ['employee_id', 'from_date'], {
    name: 'idx_leave_requests_employee',
  });
  await queryInterface.addIndex('leave_requests', ['entity_id', 'status', 'from_date'], {
    name: 'idx_leave_requests_entity',
  });
  await q(
    "ALTER TABLE leave_requests ADD CONSTRAINT chk_leave_requests_status CHECK (status IN ('PENDING', 'APPROVED', 'REJECTED', 'CANCELLED'))",
  );
  await q(
    "ALTER TABLE leave_requests ADD CONSTRAINT chk_leave_requests_from_part CHECK (from_part IN ('FULL', 'SECOND_HALF'))",
  );
  await q(
    "ALTER TABLE leave_requests ADD CONSTRAINT chk_leave_requests_to_part CHECK (to_part IN ('FULL', 'FIRST_HALF'))",
  );
  await q('ALTER TABLE leave_requests ADD CONSTRAINT chk_leave_requests_dates CHECK (to_date >= from_date)');
  await q('ALTER TABLE leave_requests ADD CONSTRAINT chk_leave_requests_units CHECK (units > 0)');

  await queryInterface.createTable(
    'leave_request_days',
    {
      id: id(),
      leave_request_id: fk('leave_requests'),
      employee_id: fk('employees'),
      leave_date: { type: Sequelize.DATEONLY, allowNull: false },
      part: { type: Sequelize.STRING(15), allowNull: false },
      // 1, 0.5, or 0 for a weekly off / holiday inside the range that does not count.
      units: { type: Sequelize.DECIMAL(3, 2), allowNull: false },
      // false once the request is rejected or cancelled.
      active: { type: Sequelize.BOOLEAN, allowNull: false, defaultValue: true },
    },
    TABLE_OPTIONS,
  );
  await queryInterface.addIndex('leave_request_days', ['employee_id', 'leave_date', 'active'], {
    name: 'idx_leave_request_days_person',
  });
  await q(
    "ALTER TABLE leave_request_days ADD CONSTRAINT chk_leave_request_days_part CHECK (part IN ('FULL', 'FIRST_HALF', 'SECOND_HALF'))",
  );

  await queryInterface.createTable(
    'leave_request_history',
    {
      id: id(),
      leave_request_id: fk('leave_requests'),
      from_status: { type: Sequelize.STRING(20), allowNull: true },
      to_status: { type: Sequelize.STRING(20), allowNull: false },
      actor_user_id: fk('users', true),
      remark: { type: Sequelize.STRING(500), allowNull: true },
      created_at: now(),
    },
    TABLE_OPTIONS,
  );
  await queryInterface.addIndex('leave_request_history', ['leave_request_id', 'created_at'], {
    name: 'idx_leave_request_history_request',
  });

  await queryInterface.createTable(
    'leave_request_attachments',
    {
      id: id(),
      leave_request_id: fk('leave_requests'),
      uploaded_by_user_id: fk('users'),
      storage_key: { type: Sequelize.STRING(64), allowNull: false, unique: true },
      original_name: { type: Sequelize.STRING(255), allowNull: false },
      mime_type: { type: Sequelize.STRING(100), allowNull: false },
      byte_size: { type: Sequelize.INTEGER.UNSIGNED, allowNull: false },
      checksum: { type: Sequelize.CHAR(64), allowNull: false },
      created_at: now(),
      deleted_at: { type: Sequelize.DATE(3), allowNull: true },
      deleted_by_user_id: fk('users', true),
    },
    TABLE_OPTIONS,
  );

  await queryInterface.addConstraint('leave_ledger_entries', {
    type: 'foreign key',
    fields: ['leave_request_id'],
    name: 'fk_leave_ledger_request',
    references: { table: 'leave_requests', field: 'id' },
    onDelete: 'RESTRICT',
    onUpdate: 'RESTRICT',
  });
}

/** @param {import('sequelize').QueryInterface} queryInterface */
export async function down(queryInterface) {
  await queryInterface.removeConstraint('leave_ledger_entries', 'fk_leave_ledger_request');
  await queryInterface.dropTable('leave_request_attachments');
  await queryInterface.dropTable('leave_request_history');
  await queryInterface.dropTable('leave_request_days');
  await queryInterface.dropTable('leave_requests');
}
