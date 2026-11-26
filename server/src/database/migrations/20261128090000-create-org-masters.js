/**
 * Stage 11A — organisation masters (blueprint tables 90–97, approved 2026-11-26):
 *   org_locations, departments, designations, employee_types, grades, cost_centers  per entity (rows 13–16, 18, 19)
 *   employment_statuses, document_types                                              company-wide (rows 17, 20)
 * Records are deactivated, never deleted (row 22). Starter employee types and statuses come from the seeder.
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
  const base = (extra) => ({
    id: id(),
    entity_id: fk('entities'),
    code: { type: Sequelize.STRING(20), allowNull: false },
    name: { type: Sequelize.STRING(100), allowNull: false },
    ...extra,
    status: { type: Sequelize.STRING(20), allowNull: false, defaultValue: 'ACTIVE' },
    created_at: now(),
    updated_at: now(),
  });
  const perEntity = async (table, extra = {}) => {
    await queryInterface.createTable(table, base(extra), TABLE_OPTIONS);
    await queryInterface.addConstraint(table, {
      type: 'unique',
      fields: ['entity_id', 'code'],
      name: `uq_${table}_code`,
    });
    await q(`ALTER TABLE ${table} ADD CONSTRAINT chk_${table}_status CHECK (status IN ('ACTIVE', 'INACTIVE'))`);
  };

  await perEntity('org_locations', { address: { type: Sequelize.STRING(500), allowNull: true } });
  await perEntity('departments', {
    parent_department_id: fk('departments', true),
    manager_employee_id: fk('employees', true),
  });
  await perEntity('designations', { department_id: fk('departments', true) });
  await perEntity('employee_types');
  await perEntity('grades', { description: { type: Sequelize.STRING(500), allowNull: true } });
  await perEntity('cost_centers');

  await queryInterface.createTable(
    'employment_statuses',
    {
      id: id(),
      code: { type: Sequelize.STRING(20), allowNull: false, unique: true },
      label: { type: Sequelize.STRING(100), allowNull: false },
      // true = the employee stays ACTIVE in OlivePulse; false = INACTIVE from the relieving date (decision 2).
      counts_as_active: { type: Sequelize.BOOLEAN, allowNull: false, defaultValue: true },
      is_system: { type: Sequelize.BOOLEAN, allowNull: false, defaultValue: false },
      status: { type: Sequelize.STRING(20), allowNull: false, defaultValue: 'ACTIVE' },
      created_at: now(),
      updated_at: now(),
    },
    TABLE_OPTIONS,
  );
  await q(
    "ALTER TABLE employment_statuses ADD CONSTRAINT chk_employment_statuses_status CHECK (status IN ('ACTIVE', 'INACTIVE'))",
  );

  await queryInterface.createTable(
    'document_types',
    {
      id: id(),
      code: { type: Sequelize.STRING(20), allowNull: false, unique: true },
      name: { type: Sequelize.STRING(100), allowNull: false },
      hr_only: { type: Sequelize.BOOLEAN, allowNull: false, defaultValue: true },
      required: { type: Sequelize.BOOLEAN, allowNull: false, defaultValue: false },
      has_expiry: { type: Sequelize.BOOLEAN, allowNull: false, defaultValue: false },
      employee_can_upload: { type: Sequelize.BOOLEAN, allowNull: false, defaultValue: false },
      status: { type: Sequelize.STRING(20), allowNull: false, defaultValue: 'ACTIVE' },
      created_at: now(),
      updated_at: now(),
    },
    TABLE_OPTIONS,
  );
  await q(
    "ALTER TABLE document_types ADD CONSTRAINT chk_document_types_status CHECK (status IN ('ACTIVE', 'INACTIVE'))",
  );
}

/** @param {import('sequelize').QueryInterface} queryInterface */
export async function down(queryInterface) {
  for (const table of [
    'document_types',
    'employment_statuses',
    'cost_centers',
    'grades',
    'employee_types',
    'designations',
    'departments',
    'org_locations',
  ]) {
    await queryInterface.dropTable(table);
  }
}
