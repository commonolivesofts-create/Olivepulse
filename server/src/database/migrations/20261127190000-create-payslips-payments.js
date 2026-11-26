/**
 * Stage 10F — payslips and payment status (blueprint tables 84, 85, approved 2026-11-26):
 *   payslips         the PDF of one person's approved payroll month, versioned; employees see only PUBLISHED ones
 *                    (rows 163, 164)
 *   salary_payments  paid / pending / on hold, date and reference; never changes the calculated salary (row 165)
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
    'payslips',
    {
      id: id(),
      // Payslips survive a recalculation of their payroll row only as history: see the service.
      payroll_employee_id: fk('payroll_employees'),
      version: { type: Sequelize.SMALLINT.UNSIGNED, allowNull: false },
      status: { type: Sequelize.STRING(20), allowNull: false, defaultValue: 'PUBLISHED' },
      storage_key: { type: Sequelize.STRING(64), allowNull: false, unique: true },
      published_by_user_id: fk('users'),
      published_at: { type: Sequelize.DATE(3), allowNull: false },
      withdrawn_by_user_id: fk('users', true),
      withdrawn_at: { type: Sequelize.DATE(3), allowNull: true },
      withdraw_reason: { type: Sequelize.STRING(500), allowNull: true },
    },
    TABLE_OPTIONS,
  );
  await queryInterface.addConstraint('payslips', {
    type: 'unique',
    fields: ['payroll_employee_id', 'version'],
    name: 'uq_payslips_version',
  });
  await q("ALTER TABLE payslips ADD CONSTRAINT chk_payslips_status CHECK (status IN ('PUBLISHED', 'WITHDRAWN'))");

  await queryInterface.createTable(
    'salary_payments',
    {
      id: id(),
      payroll_employee_id: { ...fk('payroll_employees'), unique: true },
      status: { type: Sequelize.STRING(20), allowNull: false, defaultValue: 'PENDING' },
      paid_amount: { type: Sequelize.DECIMAL(12, 2), allowNull: true },
      paid_on: { type: Sequelize.DATEONLY, allowNull: true },
      reference: { type: Sequelize.STRING(100), allowNull: true },
      remarks: { type: Sequelize.STRING(500), allowNull: true },
      updated_by_user_id: fk('users'),
      updated_at: now(),
    },
    TABLE_OPTIONS,
  );
  await q(
    "ALTER TABLE salary_payments ADD CONSTRAINT chk_salary_payments_status CHECK (status IN ('PENDING', 'PAID', 'ON_HOLD'))",
  );
  await q(
    'ALTER TABLE salary_payments ADD CONSTRAINT chk_salary_payments_amount CHECK (paid_amount IS NULL OR paid_amount >= 0)',
  );
}

/** @param {import('sequelize').QueryInterface} queryInterface */
export async function down(queryInterface) {
  await queryInterface.dropTable('salary_payments');
  await queryInterface.dropTable('payslips');
}
