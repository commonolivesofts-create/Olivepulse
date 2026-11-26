/**
 * Stage 11B — employee HR profile (blueprint tables 98, 99, approved 2026-11-26):
 *   employee_personal_profiles   private personal and contact details, emergency contact (row 25)
 *   employee_employment_records  dated employment history per entity: joining, confirmation, promotion, transfer,
 *                                separation… each a new row, never rewritten (rows 26, 27, 29, 30)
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
  const text = (n) => ({ type: Sequelize.STRING(n), allowNull: true });

  await queryInterface.createTable(
    'employee_personal_profiles',
    {
      employee_id: { ...fk('employees'), primaryKey: true },
      date_of_birth: { type: Sequelize.DATEONLY, allowNull: true },
      gender: text(20),
      personal_email: text(254),
      personal_phone: text(30),
      address: text(500),
      emergency_name: text(150),
      emergency_relation: text(50),
      emergency_phone: text(30),
      updated_by_user_id: fk('users', true),
      updated_at: now(),
    },
    TABLE_OPTIONS,
  );

  await queryInterface.createTable(
    'employee_employment_records',
    {
      id: { type: Sequelize.BIGINT.UNSIGNED, autoIncrement: true, primaryKey: true },
      employee_id: fk('employees'),
      entity_id: fk('entities'),
      effective_from: { type: Sequelize.DATEONLY, allowNull: false },
      effective_to: { type: Sequelize.DATEONLY, allowNull: true },
      change_type: { type: Sequelize.STRING(20), allowNull: false },
      location_id: fk('org_locations', true),
      department_id: fk('departments', true),
      designation_id: fk('designations', true),
      employee_type_id: fk('employee_types', true),
      grade_id: fk('grades', true),
      cost_center_id: fk('cost_centers', true),
      employment_status_id: fk('employment_statuses'),
      probation_end: { type: Sequelize.DATEONLY, allowNull: true },
      notice_days: { type: Sequelize.SMALLINT.UNSIGNED, allowNull: true },
      relieving_date: { type: Sequelize.DATEONLY, allowNull: true },
      reason: { type: Sequelize.STRING(500), allowNull: false },
      created_by_user_id: fk('users', true),
      created_at: now(),
    },
    TABLE_OPTIONS,
  );
  await queryInterface.addIndex('employee_employment_records', ['employee_id', 'entity_id', 'effective_from'], {
    name: 'idx_employment_records_employee',
  });
  await q(
    "ALTER TABLE employee_employment_records ADD CONSTRAINT chk_employment_records_change CHECK (change_type IN ('JOINING', 'CONFIRMATION', 'PROMOTION', 'DEMOTION', 'TRANSFER', 'CHANGE', 'SEPARATION'))",
  );
  await q(
    'ALTER TABLE employee_employment_records ADD CONSTRAINT chk_employment_records_dates CHECK (effective_to IS NULL OR effective_to >= effective_from)',
  );
}

/** @param {import('sequelize').QueryInterface} queryInterface */
export async function down(queryInterface) {
  await queryInterface.dropTable('employee_employment_records');
  await queryInterface.dropTable('employee_personal_profiles');
}
