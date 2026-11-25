/**
 * Stage 7A — HRMS foundation (blueprint tables 38–40, approved 2026-11-25):
 *   entities                     the business entities (Olive English School, Olivesoft Software Pvt. Ltd.)
 *   employee_entity_assignments  dated entity assignments of an employee (one primary at a time)
 *   employee_module_access       Tasks / HRMS on or off per employee (no row = Tasks only)
 * entities.default_shift_id and default_attendance_policy_id are added in 7B / 7C together with their tables.
 */
const TABLE_OPTIONS = { engine: 'InnoDB', charset: 'utf8mb4', collate: 'utf8mb4_unicode_ci' };

/** @param {import('sequelize').QueryInterface} queryInterface @param {typeof import('sequelize')} Sequelize */
export async function up(queryInterface, Sequelize) {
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
    'entities',
    {
      id: id(),
      code: { type: Sequelize.STRING(20), allowNull: false, unique: true },
      name: { type: Sequelize.STRING(150), allowNull: false },
      entity_type: { type: Sequelize.STRING(20), allowNull: false },
      timezone: { type: Sequelize.STRING(64), allowNull: false },
      address: { type: Sequelize.STRING(500), allowNull: true },
      email: { type: Sequelize.STRING(254), allowNull: true },
      phone: { type: Sequelize.STRING(30), allowNull: true },
      logo_storage_key: { type: Sequelize.STRING(64), allowNull: true },
      status: { type: Sequelize.STRING(20), allowNull: false, defaultValue: 'ACTIVE' },
      created_at: now(),
      updated_at: now(),
    },
    TABLE_OPTIONS,
  );
  await queryInterface.sequelize.query(
    "ALTER TABLE entities ADD CONSTRAINT chk_entities_type CHECK (entity_type IN ('SCHOOL', 'COMPANY', 'OTHER'))",
  );
  await queryInterface.sequelize.query(
    "ALTER TABLE entities ADD CONSTRAINT chk_entities_status CHECK (status IN ('ACTIVE', 'INACTIVE'))",
  );

  await queryInterface.createTable(
    'employee_entity_assignments',
    {
      id: id(),
      employee_id: fk('employees'),
      entity_id: fk('entities'),
      is_primary: { type: Sequelize.BOOLEAN, allowNull: false, defaultValue: false },
      effective_from: { type: Sequelize.DATEONLY, allowNull: false },
      // NULL = open-ended (still assigned).
      effective_to: { type: Sequelize.DATEONLY, allowNull: true },
      created_by_user_id: fk('users', true),
      created_at: now(),
      updated_at: now(),
    },
    TABLE_OPTIONS,
  );
  await queryInterface.addIndex('employee_entity_assignments', ['employee_id', 'effective_from'], {
    name: 'idx_entity_assignments_employee',
  });
  await queryInterface.addIndex('employee_entity_assignments', ['entity_id', 'effective_from'], {
    name: 'idx_entity_assignments_entity',
  });
  await queryInterface.sequelize.query(
    `ALTER TABLE employee_entity_assignments ADD CONSTRAINT chk_entity_assignments_dates
     CHECK (effective_to IS NULL OR effective_to >= effective_from)`,
  );

  await queryInterface.createTable(
    'employee_module_access',
    {
      employee_id: { ...fk('employees'), primaryKey: true },
      tasks_enabled: { type: Sequelize.BOOLEAN, allowNull: false, defaultValue: true },
      hrms_enabled: { type: Sequelize.BOOLEAN, allowNull: false, defaultValue: false },
      effective_from: { type: Sequelize.DATEONLY, allowNull: false },
      updated_by_user_id: fk('users', true),
      created_at: now(),
      updated_at: now(),
    },
    TABLE_OPTIONS,
  );
  await queryInterface.sequelize.query(
    `ALTER TABLE employee_module_access ADD CONSTRAINT chk_module_access_one
     CHECK (tasks_enabled = 1 OR hrms_enabled = 1)`,
  );
}

/** @param {import('sequelize').QueryInterface} queryInterface */
export async function down(queryInterface) {
  await queryInterface.dropTable('employee_module_access');
  await queryInterface.dropTable('employee_entity_assignments');
  await queryInterface.dropTable('entities');
}
