/**
 * Stage 10A — salary setup (blueprint tables 66–71, approved 2026-11-26):
 *   salary_components            earnings, deductions and employer contributions per entity (row 140)
 *   salary_structures            reusable salary plans per entity, effective-dated (row 141)
 *   salary_structure_components  the rule for each component in a structure: fixed, % of another, formula, balance
 *   employee_salary_assignments  an employee's structure and monthly gross; a revision is a new row (rows 142, 143)
 *   salary_holds                 salary calculated but not paid until released (row 143)
 *   employee_payroll_profiles    PAN / UAN / ESIC number, statutory applicability, bank account (encrypted)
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
  const money = (allowNull = true) => ({ type: Sequelize.DECIMAL(12, 2), allowNull });
  const status = () => ({ type: Sequelize.STRING(20), allowNull: false, defaultValue: 'ACTIVE' });

  await queryInterface.createTable(
    'salary_components',
    {
      id: id(),
      entity_id: fk('entities'),
      code: { type: Sequelize.STRING(20), allowNull: false },
      name: { type: Sequelize.STRING(100), allowNull: false },
      kind: { type: Sequelize.STRING(30), allowNull: false },
      nature: { type: Sequelize.STRING(10), allowNull: false, defaultValue: 'FIXED' },
      is_taxable: { type: Sequelize.BOOLEAN, allowNull: false, defaultValue: true },
      // true = reduced for absent days and unpaid leave (loss of pay).
      affected_by_lop: { type: Sequelize.BOOLEAN, allowNull: false, defaultValue: true },
      display_order: { type: Sequelize.SMALLINT.UNSIGNED, allowNull: false, defaultValue: 0 },
      status: status(),
      created_at: now(),
      updated_at: now(),
    },
    TABLE_OPTIONS,
  );
  await queryInterface.addConstraint('salary_components', {
    type: 'unique',
    fields: ['entity_id', 'code'],
    name: 'uq_salary_components_entity_code',
  });
  await q(
    "ALTER TABLE salary_components ADD CONSTRAINT chk_salary_components_kind CHECK (kind IN ('EARNING', 'DEDUCTION', 'EMPLOYER_CONTRIBUTION'))",
  );
  await q(
    "ALTER TABLE salary_components ADD CONSTRAINT chk_salary_components_nature CHECK (nature IN ('FIXED', 'VARIABLE'))",
  );
  await q(
    "ALTER TABLE salary_components ADD CONSTRAINT chk_salary_components_status CHECK (status IN ('ACTIVE', 'INACTIVE'))",
  );

  await queryInterface.createTable(
    'salary_structures',
    {
      id: id(),
      entity_id: fk('entities'),
      code: { type: Sequelize.STRING(20), allowNull: false },
      name: { type: Sequelize.STRING(100), allowNull: false },
      applicable_category: { type: Sequelize.STRING(100), allowNull: true },
      effective_from: { type: Sequelize.DATEONLY, allowNull: false },
      effective_to: { type: Sequelize.DATEONLY, allowNull: true },
      status: status(),
      created_by_user_id: fk('users', true),
      created_at: now(),
      updated_at: now(),
    },
    TABLE_OPTIONS,
  );
  await queryInterface.addConstraint('salary_structures', {
    type: 'unique',
    fields: ['entity_id', 'code'],
    name: 'uq_salary_structures_entity_code',
  });
  await q(
    "ALTER TABLE salary_structures ADD CONSTRAINT chk_salary_structures_status CHECK (status IN ('ACTIVE', 'INACTIVE'))",
  );
  await q(
    'ALTER TABLE salary_structures ADD CONSTRAINT chk_salary_structures_dates CHECK (effective_to IS NULL OR effective_to >= effective_from)',
  );

  await queryInterface.createTable(
    'salary_structure_components',
    {
      id: id(),
      structure_id: fk('salary_structures'),
      component_id: fk('salary_components'),
      calc_method: { type: Sequelize.STRING(10), allowNull: false },
      amount: money(),
      percent: { type: Sequelize.DECIMAL(7, 4), allowNull: true },
      // NULL with PERCENT = percent of the employee's monthly gross (base amount).
      percent_of_component_id: fk('salary_components', true),
      formula: { type: Sequelize.STRING(500), allowNull: true },
      sequence: { type: Sequelize.SMALLINT.UNSIGNED, allowNull: false, defaultValue: 0 },
      created_at: now(),
      updated_at: now(),
    },
    TABLE_OPTIONS,
  );
  await queryInterface.addConstraint('salary_structure_components', {
    type: 'unique',
    fields: ['structure_id', 'component_id'],
    name: 'uq_salary_structure_components',
  });
  await q(
    "ALTER TABLE salary_structure_components ADD CONSTRAINT chk_ssc_method CHECK (calc_method IN ('FIXED', 'PERCENT', 'FORMULA', 'BALANCE'))",
  );
  await q(
    'ALTER TABLE salary_structure_components ADD CONSTRAINT chk_ssc_amount CHECK (amount IS NULL OR amount >= 0)',
  );
  await q(
    'ALTER TABLE salary_structure_components ADD CONSTRAINT chk_ssc_percent CHECK (percent IS NULL OR (percent >= 0 AND percent <= 100))',
  );

  await queryInterface.createTable(
    'employee_salary_assignments',
    {
      id: id(),
      employee_id: fk('employees'),
      entity_id: fk('entities'),
      structure_id: fk('salary_structures'),
      // Monthly gross the structure is applied to.
      base_amount: money(false),
      effective_from: { type: Sequelize.DATEONLY, allowNull: false },
      effective_to: { type: Sequelize.DATEONLY, allowNull: true },
      change_type: { type: Sequelize.STRING(20), allowNull: false, defaultValue: 'INITIAL' },
      reason: { type: Sequelize.STRING(500), allowNull: false },
      status: { type: Sequelize.STRING(20), allowNull: false, defaultValue: 'PENDING' },
      approved_by_user_id: fk('users', true),
      approved_at: { type: Sequelize.DATE(3), allowNull: true },
      created_by_user_id: fk('users', true),
      created_at: now(),
      updated_at: now(),
    },
    TABLE_OPTIONS,
  );
  await queryInterface.addIndex('employee_salary_assignments', ['employee_id', 'entity_id', 'effective_from'], {
    name: 'idx_salary_assignments_employee',
  });
  await q(
    "ALTER TABLE employee_salary_assignments ADD CONSTRAINT chk_esa_change CHECK (change_type IN ('INITIAL', 'INCREASE', 'DECREASE', 'PROMOTION', 'CORRECTION'))",
  );
  await q(
    "ALTER TABLE employee_salary_assignments ADD CONSTRAINT chk_esa_status CHECK (status IN ('PENDING', 'APPROVED', 'REJECTED'))",
  );
  await q('ALTER TABLE employee_salary_assignments ADD CONSTRAINT chk_esa_amount CHECK (base_amount > 0)');
  await q(
    'ALTER TABLE employee_salary_assignments ADD CONSTRAINT chk_esa_dates CHECK (effective_to IS NULL OR effective_to >= effective_from)',
  );

  await queryInterface.createTable(
    'salary_holds',
    {
      id: id(),
      employee_id: fk('employees'),
      entity_id: fk('entities'),
      from_month: { type: Sequelize.CHAR(7), allowNull: false },
      reason: { type: Sequelize.STRING(500), allowNull: false },
      created_by_user_id: fk('users', true),
      created_at: now(),
      released_at: { type: Sequelize.DATE(3), allowNull: true },
      released_by_user_id: fk('users', true),
      release_reason: { type: Sequelize.STRING(500), allowNull: true },
    },
    TABLE_OPTIONS,
  );
  await queryInterface.addIndex('salary_holds', ['employee_id', 'entity_id'], { name: 'idx_salary_holds_employee' });

  await queryInterface.createTable(
    'employee_payroll_profiles',
    {
      employee_id: { ...fk('employees'), primaryKey: true },
      pan: { type: Sequelize.STRING(10), allowNull: true },
      uan: { type: Sequelize.STRING(12), allowNull: true },
      esic_no: { type: Sequelize.STRING(17), allowNull: true },
      pf_applicable: { type: Sequelize.BOOLEAN, allowNull: false, defaultValue: false },
      esic_applicable: { type: Sequelize.BOOLEAN, allowNull: false, defaultValue: false },
      pt_applicable: { type: Sequelize.BOOLEAN, allowNull: false, defaultValue: false },
      bank_name: { type: Sequelize.STRING(100), allowNull: true },
      // AES-256-GCM, key PAYROLL_ENCRYPTION_KEY in .env; only the last 4 digits are ever shown.
      bank_account_enc: { type: Sequelize.STRING(255), allowNull: true },
      bank_account_hint: { type: Sequelize.STRING(4), allowNull: true },
      ifsc: { type: Sequelize.STRING(11), allowNull: true },
      account_holder: { type: Sequelize.STRING(150), allowNull: true },
      updated_by_user_id: fk('users', true),
      updated_at: now(),
    },
    TABLE_OPTIONS,
  );
}

/** @param {import('sequelize').QueryInterface} queryInterface */
export async function down(queryInterface) {
  await queryInterface.dropTable('employee_payroll_profiles');
  await queryInterface.dropTable('salary_holds');
  await queryInterface.dropTable('employee_salary_assignments');
  await queryInterface.dropTable('salary_structure_components');
  await queryInterface.dropTable('salary_structures');
  await queryInterface.dropTable('salary_components');
}
