/**
 * Stage 10G — payroll add-ons (blueprint tables 86–89, approved 2026-11-26):
 *   payroll_queries            an employee's question about a published payroll month or one of its items (row 139)
 *   payroll_query_attachments  files on a query, like the leave attachments
 *   bank_payment_exports       a record of each bank file made; the file itself is not stored (row 166)
 *   final_settlements          full and final settlement on exit (row 168)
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
  const at = () => ({ type: Sequelize.DATE(3), allowNull: true });

  await queryInterface.createTable(
    'payroll_queries',
    {
      id: id(),
      employee_id: fk('employees'),
      entity_id: fk('entities'),
      payroll_employee_id: fk('payroll_employees'),
      // No FK: lines are rebuilt when a reopened payroll is recalculated; the query keeps the id it was about.
      payroll_line_id: { type: Sequelize.BIGINT.UNSIGNED, allowNull: true },
      issue_type: { type: Sequelize.STRING(20), allowNull: false },
      description: { type: Sequelize.STRING(2000), allowNull: false },
      status: { type: Sequelize.STRING(20), allowNull: false, defaultValue: 'OPEN' },
      response: { type: Sequelize.STRING(2000), allowNull: true },
      adjustment_id: fk('payroll_adjustments', true),
      responded_by_user_id: fk('users', true),
      responded_at: at(),
      created_at: now(),
      updated_at: now(),
    },
    TABLE_OPTIONS,
  );
  await queryInterface.addIndex('payroll_queries', ['entity_id', 'status'], { name: 'idx_payroll_queries_entity' });
  await queryInterface.addIndex('payroll_queries', ['employee_id'], { name: 'idx_payroll_queries_employee' });
  await q(
    "ALTER TABLE payroll_queries ADD CONSTRAINT chk_payroll_queries_type CHECK (issue_type IN ('WRONG_AMOUNT', 'MISSING_ITEM', 'DEDUCTION', 'OTHER'))",
  );
  await q(
    "ALTER TABLE payroll_queries ADD CONSTRAINT chk_payroll_queries_status CHECK (status IN ('OPEN', 'IN_REVIEW', 'RESOLVED', 'REJECTED'))",
  );

  await queryInterface.createTable(
    'payroll_query_attachments',
    {
      id: id(),
      query_id: fk('payroll_queries'),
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
    'bank_payment_exports',
    {
      id: id(),
      entity_id: fk('entities'),
      run_id: fk('payroll_runs'),
      format: { type: Sequelize.STRING(10), allowNull: false },
      employee_count: { type: Sequelize.INTEGER.UNSIGNED, allowNull: false },
      total_amount: money(),
      checksum: { type: Sequelize.CHAR(64), allowNull: false },
      created_by_user_id: fk('users'),
      created_at: now(),
      status: { type: Sequelize.STRING(20), allowNull: false, defaultValue: 'GENERATED' },
    },
    TABLE_OPTIONS,
  );
  await q("ALTER TABLE bank_payment_exports ADD CONSTRAINT chk_bank_exports_format CHECK (format IN ('XLSX', 'CSV'))");
  await q(
    "ALTER TABLE bank_payment_exports ADD CONSTRAINT chk_bank_exports_status CHECK (status IN ('GENERATED', 'CANCELLED'))",
  );

  await queryInterface.createTable(
    'final_settlements',
    {
      id: id(),
      employee_id: fk('employees'),
      entity_id: fk('entities'),
      exit_date: { type: Sequelize.DATEONLY, allowNull: false },
      status: { type: Sequelize.STRING(20), allowNull: false, defaultValue: 'DRAFT' },
      salary_due: money(),
      leave_encashment_days: { type: Sequelize.DECIMAL(6, 2), allowNull: false, defaultValue: 0 },
      leave_encashment_amount: money(),
      loan_recovery: money(),
      other_earnings: money(),
      other_deductions: money(),
      // May be negative: the person owes the company.
      net_amount: money(),
      lines_json: { type: Sequelize.JSON, allowNull: false },
      reason: { type: Sequelize.STRING(500), allowNull: false },
      created_by_user_id: fk('users'),
      approved_by_user_id: fk('users', true),
      approved_at: at(),
      paid_on: { type: Sequelize.DATEONLY, allowNull: true },
      created_at: now(),
      updated_at: now(),
    },
    TABLE_OPTIONS,
  );
  await queryInterface.addIndex('final_settlements', ['entity_id', 'status'], { name: 'idx_final_settlements_entity' });
  await queryInterface.addIndex('final_settlements', ['employee_id'], { name: 'idx_final_settlements_employee' });
  await q(
    "ALTER TABLE final_settlements ADD CONSTRAINT chk_final_settlements_status CHECK (status IN ('DRAFT', 'APPROVED', 'PAID', 'CANCELLED'))",
  );
}

/** @param {import('sequelize').QueryInterface} queryInterface */
export async function down(queryInterface) {
  await queryInterface.dropTable('final_settlements');
  await queryInterface.dropTable('bank_payment_exports');
  await queryInterface.dropTable('payroll_query_attachments');
  await queryInterface.dropTable('payroll_queries');
}
