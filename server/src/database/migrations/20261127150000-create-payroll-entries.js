/**
 * Stage 10D — penalties, adjustments and loans (blueprint tables 80–83, approved 2026-11-26):
 *   employee_penalties            manual penalties: proposed → approved / rejected; an amendment or reversal is its
 *                                 own row pointing back, so history is never rewritten (rows 155, 156)
 *   employee_penalty_attachments  supporting files, like the leave attachments (row 155)
 *   payroll_adjustments           one-time earnings and deductions for a payroll month: incentive, bonus, arrears,
 *                                 recovery, TDS (row 157)
 *   employee_loans                loans and salary advances with a monthly instalment (row 148)
 * `charged_run_id` is the payroll an entry was charged in; it is set when that payroll is locked (Stage 10E), so an
 * entry is charged only once.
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
  const money = (allowNull = false) => ({ type: Sequelize.DECIMAL(12, 2), allowNull });
  const at = () => ({ type: Sequelize.DATE(3), allowNull: true });
  const text = (allowNull = true) => ({ type: Sequelize.STRING(500), allowNull });

  await queryInterface.createTable(
    'employee_penalties',
    {
      id: id(),
      employee_id: fk('employees'),
      entity_id: fk('entities'),
      penalty_date: { type: Sequelize.DATEONLY, allowNull: false },
      category: { type: Sequelize.STRING(50), allowNull: false },
      amount: money(),
      reason: text(false),
      policy_basis: text(false),
      status: { type: Sequelize.STRING(20), allowNull: false, defaultValue: 'PROPOSED' },
      proposed_by_user_id: fk('users'),
      decided_by_user_id: fk('users', true),
      decided_at: at(),
      decision_remark: text(),
      // An amendment points to the penalty it replaces; that one becomes REVERSED when the amendment is approved.
      reverses_penalty_id: fk('employee_penalties', true),
      previous_amount: money(true),
      charged_run_id: fk('payroll_runs', true),
      created_at: now(),
      updated_at: now(),
    },
    TABLE_OPTIONS,
  );
  await queryInterface.addIndex('employee_penalties', ['entity_id', 'status', 'penalty_date'], {
    name: 'idx_employee_penalties_entity',
  });
  await queryInterface.addIndex('employee_penalties', ['employee_id', 'penalty_date'], {
    name: 'idx_employee_penalties_employee',
  });
  await q(
    "ALTER TABLE employee_penalties ADD CONSTRAINT chk_employee_penalties_status CHECK (status IN ('PROPOSED', 'APPROVED', 'REJECTED', 'REVERSED'))",
  );
  await q('ALTER TABLE employee_penalties ADD CONSTRAINT chk_employee_penalties_amount CHECK (amount > 0)');

  await queryInterface.createTable(
    'employee_penalty_attachments',
    {
      id: id(),
      penalty_id: fk('employee_penalties'),
      uploaded_by_user_id: fk('users'),
      storage_key: { type: Sequelize.STRING(64), allowNull: false, unique: true },
      original_name: { type: Sequelize.STRING(255), allowNull: false },
      mime_type: { type: Sequelize.STRING(100), allowNull: false },
      byte_size: { type: Sequelize.INTEGER.UNSIGNED, allowNull: false },
      checksum: { type: Sequelize.CHAR(64), allowNull: false },
      created_at: now(),
      deleted_at: at(),
      deleted_by_user_id: fk('users', true),
    },
    TABLE_OPTIONS,
  );

  await queryInterface.createTable(
    'payroll_adjustments',
    {
      id: id(),
      employee_id: fk('employees'),
      entity_id: fk('entities'),
      period_month: { type: Sequelize.CHAR(7), allowNull: false },
      adjustment_type_id: fk('payroll_adjustment_types'),
      amount: money(),
      explanation: text(),
      status: { type: Sequelize.STRING(20), allowNull: false, defaultValue: 'PENDING' },
      created_by_user_id: fk('users'),
      approved_by_user_id: fk('users', true),
      approved_at: at(),
      charged_run_id: fk('payroll_runs', true),
      created_at: now(),
      updated_at: now(),
    },
    TABLE_OPTIONS,
  );
  await queryInterface.addIndex('payroll_adjustments', ['entity_id', 'period_month', 'status'], {
    name: 'idx_payroll_adjustments_month',
  });
  await q(
    "ALTER TABLE payroll_adjustments ADD CONSTRAINT chk_payroll_adjustments_status CHECK (status IN ('PENDING', 'APPROVED', 'REJECTED', 'CANCELLED'))",
  );
  await q('ALTER TABLE payroll_adjustments ADD CONSTRAINT chk_payroll_adjustments_amount CHECK (amount > 0)');

  await queryInterface.createTable(
    'employee_loans',
    {
      id: id(),
      employee_id: fk('employees'),
      entity_id: fk('entities'),
      loan_type: { type: Sequelize.STRING(10), allowNull: false },
      principal: money(),
      instalment: money(),
      start_month: { type: Sequelize.CHAR(7), allowNull: false },
      status: { type: Sequelize.STRING(20), allowNull: false, defaultValue: 'PENDING' },
      reason: text(false),
      approved_by_user_id: fk('users', true),
      approved_at: at(),
      created_by_user_id: fk('users'),
      created_at: now(),
      updated_at: now(),
    },
    TABLE_OPTIONS,
  );
  await queryInterface.addIndex('employee_loans', ['entity_id', 'status'], { name: 'idx_employee_loans_entity' });
  await q("ALTER TABLE employee_loans ADD CONSTRAINT chk_employee_loans_type CHECK (loan_type IN ('LOAN', 'ADVANCE'))");
  await q(
    "ALTER TABLE employee_loans ADD CONSTRAINT chk_employee_loans_status CHECK (status IN ('PENDING', 'ACTIVE', 'CLOSED', 'CANCELLED'))",
  );
  await q(
    'ALTER TABLE employee_loans ADD CONSTRAINT chk_employee_loans_amounts CHECK (principal > 0 AND instalment > 0 AND instalment <= principal)',
  );
}

/** @param {import('sequelize').QueryInterface} queryInterface */
export async function down(queryInterface) {
  await queryInterface.dropTable('employee_loans');
  await queryInterface.dropTable('payroll_adjustments');
  await queryInterface.dropTable('employee_penalty_attachments');
  await queryInterface.dropTable('employee_penalties');
}
