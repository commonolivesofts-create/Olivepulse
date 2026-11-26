/**
 * Stage 10C — payroll runs (blueprint tables 77–79, approved 2026-11-26):
 *   payroll_runs       one payroll month per entity: DRAFT → APPROVED → LOCKED (row 150)
 *   payroll_employees  one row per person per run, replaced while the run is a draft (rows 152, 161)
 *   payroll_lines      every earning, deduction and employer contribution with its source; the unique key makes
 *                      sure each source is charged only once per person and month (rows 153, 157)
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
  const money = () => ({ type: Sequelize.DECIMAL(12, 2), allowNull: false, defaultValue: 0 });
  const units = () => ({ type: Sequelize.DECIMAL(6, 2), allowNull: false, defaultValue: 0 });
  const at = () => ({ type: Sequelize.DATE(3), allowNull: true });

  await queryInterface.createTable(
    'payroll_runs',
    {
      id: id(),
      entity_id: fk('entities'),
      period_month: { type: Sequelize.CHAR(7), allowNull: false },
      from_date: { type: Sequelize.DATEONLY, allowNull: false },
      to_date: { type: Sequelize.DATEONLY, allowNull: false },
      status: { type: Sequelize.STRING(20), allowNull: false, defaultValue: 'DRAFT' },
      calculated_at: at(),
      approved_by_user_id: fk('users', true),
      approved_at: at(),
      locked_by_user_id: fk('users', true),
      locked_at: at(),
      reopen_reason: { type: Sequelize.STRING(500), allowNull: true },
      reopened_by_user_id: fk('users', true),
      reopened_at: at(),
      row_version: { type: Sequelize.INTEGER.UNSIGNED, allowNull: false, defaultValue: 0 },
      created_at: now(),
      updated_at: now(),
    },
    TABLE_OPTIONS,
  );
  await queryInterface.addConstraint('payroll_runs', {
    type: 'unique',
    fields: ['entity_id', 'period_month'],
    name: 'uq_payroll_runs_entity_month',
  });
  await q(
    "ALTER TABLE payroll_runs ADD CONSTRAINT chk_payroll_runs_status CHECK (status IN ('DRAFT', 'APPROVED', 'LOCKED'))",
  );
  await q('ALTER TABLE payroll_runs ADD CONSTRAINT chk_payroll_runs_dates CHECK (to_date >= from_date)');

  await queryInterface.createTable(
    'payroll_employees',
    {
      id: id(),
      run_id: fk('payroll_runs'),
      employee_id: fk('employees'),
      salary_assignment_id: fk('employee_salary_assignments', true),
      period_days: units(),
      payable_days: units(),
      lop_days: units(),
      gross: money(),
      total_deductions: money(),
      employer_contributions: money(),
      net_pay: money(),
      on_hold: { type: Sequelize.BOOLEAN, allowNull: false, defaultValue: false },
      exceptions_json: { type: Sequelize.JSON, allowNull: true },
      snapshot_json: { type: Sequelize.JSON, allowNull: false },
      calculated_at: { type: Sequelize.DATE(3), allowNull: false },
    },
    TABLE_OPTIONS,
  );
  await queryInterface.addConstraint('payroll_employees', {
    type: 'unique',
    fields: ['run_id', 'employee_id'],
    name: 'uq_payroll_employees_run_employee',
  });
  await queryInterface.addIndex('payroll_employees', ['employee_id'], { name: 'idx_payroll_employees_employee' });

  await queryInterface.createTable(
    'payroll_lines',
    {
      id: id(),
      payroll_employee_id: fk('payroll_employees'),
      component_id: fk('salary_components', true),
      line_type: { type: Sequelize.STRING(10), allowNull: false },
      source_type: { type: Sequelize.STRING(20), allowNull: false },
      source_ref: { type: Sequelize.STRING(64), allowNull: false },
      label: { type: Sequelize.STRING(150), allowNull: false },
      amount: { type: Sequelize.DECIMAL(12, 2), allowNull: false },
      basis_json: { type: Sequelize.JSON, allowNull: true },
    },
    TABLE_OPTIONS,
  );
  await queryInterface.addConstraint('payroll_lines', {
    type: 'unique',
    fields: ['payroll_employee_id', 'source_type', 'source_ref'],
    name: 'uq_payroll_lines_source',
  });
  await q(
    "ALTER TABLE payroll_lines ADD CONSTRAINT chk_payroll_lines_type CHECK (line_type IN ('EARNING', 'DEDUCTION', 'EMPLOYER'))",
  );
  await q(
    "ALTER TABLE payroll_lines ADD CONSTRAINT chk_payroll_lines_source CHECK (source_type IN ('STRUCTURE', 'LOP', 'ATTENDANCE_PENALTY', 'STATUTORY', 'PENALTY', 'ADJUSTMENT', 'LOAN'))",
  );
  await q('ALTER TABLE payroll_lines ADD CONSTRAINT chk_payroll_lines_amount CHECK (amount >= 0)');
}

/** @param {import('sequelize').QueryInterface} queryInterface */
export async function down(queryInterface) {
  await queryInterface.dropTable('payroll_lines');
  await queryInterface.dropTable('payroll_employees');
  await queryInterface.dropTable('payroll_runs');
}
