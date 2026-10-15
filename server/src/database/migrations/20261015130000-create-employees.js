/**
 * employees: people in the company and the reporting tree (manager_employee_id).
 * "Nobody manages themselves / no loops" is enforced in the service: MySQL 8 does not allow
 * CHECK constraints that reference an AUTO_INCREMENT column (MariaDB does), so it cannot be a CHECK here.
 */
const TABLE_OPTIONS = { engine: 'InnoDB', charset: 'utf8mb4', collate: 'utf8mb4_unicode_ci' };

/** @param {import('sequelize').QueryInterface} queryInterface @param {typeof import('sequelize')} Sequelize */
export async function up(queryInterface, Sequelize) {
  await queryInterface.createTable(
    'employees',
    {
      id: { type: Sequelize.BIGINT.UNSIGNED, autoIncrement: true, primaryKey: true },
      employee_code: { type: Sequelize.STRING(30), allowNull: false, unique: 'uq_employees_employee_code' },
      first_name: { type: Sequelize.STRING(100), allowNull: false },
      last_name: { type: Sequelize.STRING(100), allowNull: false },
      display_name: { type: Sequelize.STRING(150), allowNull: false },
      phone: { type: Sequelize.STRING(30), allowNull: true },
      job_title: { type: Sequelize.STRING(150), allowNull: true },
      hired_on: { type: Sequelize.DATEONLY, allowNull: true },
      status: { type: Sequelize.STRING(20), allowNull: false, defaultValue: 'ACTIVE' },
      manager_employee_id: {
        type: Sequelize.BIGINT.UNSIGNED,
        allowNull: true,
        references: { model: 'employees', key: 'id' },
        onDelete: 'RESTRICT',
        onUpdate: 'RESTRICT',
      },
      daily_requirement_override: { type: Sequelize.STRING(20), allowNull: false, defaultValue: 'INHERIT' },
      created_at: {
        type: Sequelize.DATE(3),
        allowNull: false,
        defaultValue: Sequelize.literal('CURRENT_TIMESTAMP(3)'),
      },
      updated_at: {
        type: Sequelize.DATE(3),
        allowNull: false,
        defaultValue: Sequelize.literal('CURRENT_TIMESTAMP(3)'),
      },
    },
    TABLE_OPTIONS,
  );

  await queryInterface.sequelize.query(
    "ALTER TABLE employees ADD CONSTRAINT chk_employees_status CHECK (status IN ('ACTIVE', 'INACTIVE'))",
  );
  await queryInterface.sequelize.query(
    "ALTER TABLE employees ADD CONSTRAINT chk_employees_daily_requirement CHECK (daily_requirement_override IN ('INHERIT', 'REQUIRED', 'EXEMPT'))",
  );
  await queryInterface.addIndex('employees', ['manager_employee_id', 'status'], {
    name: 'ix_employees_manager_status',
  });
  await queryInterface.addIndex('employees', ['last_name', 'first_name'], { name: 'ix_employees_name' });
}

/** @param {import('sequelize').QueryInterface} queryInterface */
export async function down(queryInterface) {
  await queryInterface.dropTable('employees');
}
