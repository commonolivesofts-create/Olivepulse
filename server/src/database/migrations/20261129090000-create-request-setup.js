/**
 * Stage 12A — request setup (blueprint tables 104–106, approved 2026-11-26):
 *   request_types         the kinds of HR request (row 21); four built-in kinds are seeded by the catalog seeder
 *   approval_steps        who approves, step by step, per entity and request type (row 126)
 *   approval_delegations  a person lets someone else decide their approvals for a period (row 128)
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
  const fk = (table, allowNull = false) => ({
    type: Sequelize.BIGINT.UNSIGNED,
    allowNull,
    references: { model: table, key: 'id' },
    onDelete: 'RESTRICT',
    onUpdate: 'RESTRICT',
  });
  const status = () => ({ type: Sequelize.STRING(20), allowNull: false, defaultValue: 'ACTIVE' });

  await queryInterface.createTable(
    'request_types',
    {
      id: { type: Sequelize.BIGINT.UNSIGNED, autoIncrement: true, primaryKey: true },
      code: { type: Sequelize.STRING(20), allowNull: false, unique: true },
      name: { type: Sequelize.STRING(100), allowNull: false },
      kind: { type: Sequelize.STRING(20), allowNull: false },
      needs_attachment: { type: Sequelize.BOOLEAN, allowNull: false, defaultValue: false },
      is_system: { type: Sequelize.BOOLEAN, allowNull: false, defaultValue: false },
      status: status(),
      created_at: now(),
      updated_at: now(),
    },
    TABLE_OPTIONS,
  );
  await q(
    "ALTER TABLE request_types ADD CONSTRAINT chk_request_types_kind CHECK (kind IN ('REGULARIZATION', 'SHIFT_CHANGE', 'OVERTIME', 'COMP_OFF', 'GENERAL'))",
  );

  await queryInterface.createTable(
    'approval_steps',
    {
      id: { type: Sequelize.BIGINT.UNSIGNED, autoIncrement: true, primaryKey: true },
      entity_id: fk('entities'),
      request_type_id: fk('request_types'),
      step_order: { type: Sequelize.TINYINT.UNSIGNED, allowNull: false },
      approver_kind: { type: Sequelize.STRING(20), allowNull: false },
      approver_role_code: { type: Sequelize.STRING(20), allowNull: true },
      approver_employee_id: fk('employees', true),
      status: status(),
      created_at: now(),
      updated_at: now(),
    },
    TABLE_OPTIONS,
  );
  await queryInterface.addIndex('approval_steps', ['entity_id', 'request_type_id', 'step_order'], {
    name: 'uq_approval_steps',
    unique: true,
  });
  await q(
    "ALTER TABLE approval_steps ADD CONSTRAINT chk_approval_steps_kind CHECK (approver_kind IN ('REPORTING_MANAGER', 'ROLE', 'EMPLOYEE'))",
  );

  await queryInterface.createTable(
    'approval_delegations',
    {
      id: { type: Sequelize.BIGINT.UNSIGNED, autoIncrement: true, primaryKey: true },
      delegator_employee_id: fk('employees'),
      delegate_employee_id: fk('employees'),
      from_date: { type: Sequelize.DATEONLY, allowNull: false },
      to_date: { type: Sequelize.DATEONLY, allowNull: false },
      request_type_id: fk('request_types', true),
      reason: { type: Sequelize.STRING(500), allowNull: false },
      created_by_user_id: fk('users', true),
      revoked_at: { type: Sequelize.DATE(3), allowNull: true },
      created_at: now(),
    },
    TABLE_OPTIONS,
  );
  await queryInterface.addIndex('approval_delegations', ['delegate_employee_id', 'from_date'], {
    name: 'idx_approval_delegations_delegate',
  });
  await q('ALTER TABLE approval_delegations ADD CONSTRAINT chk_approval_delegations_dates CHECK (to_date >= from_date)');
}

/** @param {import('sequelize').QueryInterface} queryInterface */
export async function down(queryInterface) {
  await queryInterface.dropTable('approval_delegations');
  await queryInterface.dropTable('approval_steps');
  await queryInterface.dropTable('request_types');
}
