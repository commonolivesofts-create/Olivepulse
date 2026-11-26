/**
 * Stage 10B — payroll rules (blueprint tables 72–76, approved 2026-11-26):
 *   payroll_settings          period, cut-off, payment day, daily-rate divisor and rounding per entity (rows 144, 145)
 *   statutory_rules           PF / ESIC / PT / LWF / other, rates entered by the user, effective-dated (row 146)
 *   statutory_slabs           amount by gross range (Professional Tax, LWF), optionally for one month
 *   payroll_penalty_rules     late / early / short-hours money rules, entity default or employee override (row 147)
 *   payroll_adjustment_types  one-time earnings and deductions, e.g. bonus, recovery, TDS (row 149)
 * Nothing is seeded: every rate is entered (and legally verified) by the user.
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
  const rate = () => ({ type: Sequelize.DECIMAL(7, 4), allowNull: true });
  const dates = () => ({
    effective_from: { type: Sequelize.DATEONLY, allowNull: false },
    effective_to: { type: Sequelize.DATEONLY, allowNull: true },
  });
  const status = () => ({ type: Sequelize.STRING(20), allowNull: false, defaultValue: 'ACTIVE' });
  const datesCheck = (table, name) =>
    q(`ALTER TABLE ${table} ADD CONSTRAINT ${name} CHECK (effective_to IS NULL OR effective_to >= effective_from)`);
  const statusCheck = (table, name) =>
    q(`ALTER TABLE ${table} ADD CONSTRAINT ${name} CHECK (status IN ('ACTIVE', 'INACTIVE'))`);

  await queryInterface.createTable(
    'payroll_settings',
    {
      id: id(),
      entity_id: fk('entities'),
      // 1 = calendar month; 26 = the 26th to the 25th of the next month.
      period_start_day: { type: Sequelize.TINYINT.UNSIGNED, allowNull: false, defaultValue: 1 },
      attendance_cutoff_day: { type: Sequelize.TINYINT.UNSIGNED, allowNull: true },
      payment_day: { type: Sequelize.TINYINT.UNSIGNED, allowNull: true },
      divisor_method: { type: Sequelize.STRING(20), allowNull: false, defaultValue: 'CALENDAR_DAYS' },
      fixed_divisor: { type: Sequelize.TINYINT.UNSIGNED, allowNull: true },
      rounding: { type: Sequelize.STRING(20), allowNull: false, defaultValue: 'NONE' },
      ...dates(),
      created_at: now(),
      updated_at: now(),
    },
    TABLE_OPTIONS,
  );
  await queryInterface.addIndex('payroll_settings', ['entity_id', 'effective_from'], { name: 'idx_payroll_settings' });
  await q(
    "ALTER TABLE payroll_settings ADD CONSTRAINT chk_payroll_settings_divisor CHECK (divisor_method IN ('CALENDAR_DAYS', 'FIXED_DAYS', 'WORKING_DAYS'))",
  );
  await q(
    "ALTER TABLE payroll_settings ADD CONSTRAINT chk_payroll_settings_rounding CHECK (rounding IN ('NONE', 'NEAREST_RUPEE'))",
  );
  await q(
    'ALTER TABLE payroll_settings ADD CONSTRAINT chk_payroll_settings_days CHECK (period_start_day BETWEEN 1 AND 28 AND (attendance_cutoff_day IS NULL OR attendance_cutoff_day BETWEEN 1 AND 31) AND (payment_day IS NULL OR payment_day BETWEEN 1 AND 31) AND (fixed_divisor IS NULL OR fixed_divisor BETWEEN 1 AND 31))',
  );
  await datesCheck('payroll_settings', 'chk_payroll_settings_dates');

  await queryInterface.createTable(
    'statutory_rules',
    {
      id: id(),
      entity_id: fk('entities'),
      rule_type: { type: Sequelize.STRING(10), allowNull: false },
      name: { type: Sequelize.STRING(100), allowNull: false },
      employee_rate: rate(),
      employer_rate: rate(),
      // Component ids whose earned amounts make the base (e.g. BASIC + DA for PF).
      base_component_ids: { type: Sequelize.JSON, allowNull: true },
      base_ceiling: money(),
      // The rule applies only when the monthly gross is at most this (e.g. ESIC).
      eligibility_max_gross: money(),
      deduction_component_id: fk('salary_components'),
      employer_component_id: fk('salary_components', true),
      ...dates(),
      status: status(),
      created_at: now(),
      updated_at: now(),
    },
    TABLE_OPTIONS,
  );
  await queryInterface.addIndex('statutory_rules', ['entity_id', 'rule_type', 'effective_from'], {
    name: 'idx_statutory_rules',
  });
  await q(
    "ALTER TABLE statutory_rules ADD CONSTRAINT chk_statutory_rules_type CHECK (rule_type IN ('PF', 'ESIC', 'PT', 'LWF', 'OTHER'))",
  );
  await q(
    'ALTER TABLE statutory_rules ADD CONSTRAINT chk_statutory_rules_rates CHECK ((employee_rate IS NULL OR employee_rate BETWEEN 0 AND 100) AND (employer_rate IS NULL OR employer_rate BETWEEN 0 AND 100))',
  );
  await statusCheck('statutory_rules', 'chk_statutory_rules_status');
  await datesCheck('statutory_rules', 'chk_statutory_rules_dates');

  await queryInterface.createTable(
    'statutory_slabs',
    {
      id: id(),
      rule_id: fk('statutory_rules'),
      from_amount: money(false),
      to_amount: money(),
      amount: money(false),
      // 1–12 = this amount in that month only (e.g. a different Professional Tax in February).
      month: { type: Sequelize.TINYINT.UNSIGNED, allowNull: true },
      created_at: now(),
    },
    TABLE_OPTIONS,
  );
  await queryInterface.addIndex('statutory_slabs', ['rule_id', 'from_amount'], { name: 'idx_statutory_slabs' });
  await q(
    'ALTER TABLE statutory_slabs ADD CONSTRAINT chk_statutory_slabs_values CHECK (from_amount >= 0 AND amount >= 0 AND (to_amount IS NULL OR to_amount >= from_amount) AND (month IS NULL OR month BETWEEN 1 AND 12))',
  );

  await queryInterface.createTable(
    'payroll_penalty_rules',
    {
      id: id(),
      entity_id: fk('entities'),
      employee_id: fk('employees', true),
      penalty_type: { type: Sequelize.STRING(20), allowNull: false },
      method: { type: Sequelize.STRING(20), allowNull: false },
      value: money(),
      free_occurrences: { type: Sequelize.TINYINT.UNSIGNED, allowNull: true },
      after_n: { type: Sequelize.TINYINT.UNSIGNED, allowNull: true },
      ...dates(),
      status: status(),
      created_at: now(),
      updated_at: now(),
    },
    TABLE_OPTIONS,
  );
  await queryInterface.addIndex('payroll_penalty_rules', ['entity_id', 'penalty_type', 'employee_id'], {
    name: 'idx_payroll_penalty_rules',
  });
  await q(
    "ALTER TABLE payroll_penalty_rules ADD CONSTRAINT chk_penalty_rules_type CHECK (penalty_type IN ('LATE', 'EARLY', 'SHORT_HOURS'))",
  );
  await q(
    "ALTER TABLE payroll_penalty_rules ADD CONSTRAINT chk_penalty_rules_method CHECK (method IN ('NONE', 'PER_MINUTE', 'FIXED_PER_DAY', 'HALF_DAY_AFTER_N', 'FULL_DAY_AFTER_N'))",
  );
  await q(
    'ALTER TABLE payroll_penalty_rules ADD CONSTRAINT chk_penalty_rules_value CHECK (value IS NULL OR value >= 0)',
  );
  await statusCheck('payroll_penalty_rules', 'chk_penalty_rules_status');
  await datesCheck('payroll_penalty_rules', 'chk_penalty_rules_dates');

  await queryInterface.createTable(
    'payroll_adjustment_types',
    {
      id: id(),
      entity_id: fk('entities'),
      code: { type: Sequelize.STRING(20), allowNull: false },
      name: { type: Sequelize.STRING(100), allowNull: false },
      kind: { type: Sequelize.STRING(10), allowNull: false },
      component_id: fk('salary_components', true),
      reason_required: { type: Sequelize.BOOLEAN, allowNull: false, defaultValue: true },
      status: status(),
      created_at: now(),
      updated_at: now(),
    },
    TABLE_OPTIONS,
  );
  await queryInterface.addConstraint('payroll_adjustment_types', {
    type: 'unique',
    fields: ['entity_id', 'code'],
    name: 'uq_payroll_adjustment_types_code',
  });
  await q(
    "ALTER TABLE payroll_adjustment_types ADD CONSTRAINT chk_adjustment_types_kind CHECK (kind IN ('EARNING', 'DEDUCTION'))",
  );
  await statusCheck('payroll_adjustment_types', 'chk_adjustment_types_status');
}

/** @param {import('sequelize').QueryInterface} queryInterface */
export async function down(queryInterface) {
  await queryInterface.dropTable('payroll_adjustment_types');
  await queryInterface.dropTable('payroll_penalty_rules');
  await queryInterface.dropTable('statutory_slabs');
  await queryInterface.dropTable('statutory_rules');
  await queryInterface.dropTable('payroll_settings');
}
