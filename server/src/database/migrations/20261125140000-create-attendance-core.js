/**
 * Stage 7C — attendance statuses, policies and the calculated day (blueprint tables 45, 46, 48, approved
 * 2026-11-25; see the 7C notes in schema-blueprint.md for the two simplifications of table 46).
 *   attendance_statuses  the results a day can have (rows seeded by 20261125140100-attendance-catalog.js)
 *   attendance_policies  effective-dated rules per entity, optionally for one employee (override)
 *   attendance_days      one calculated row per employee / entity / shift date; replaced on recalculation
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
  const minutes = (allowNull = false, defaultValue = undefined) => ({
    type: Sequelize.SMALLINT.UNSIGNED,
    allowNull,
    ...(defaultValue === undefined ? {} : { defaultValue }),
  });

  await queryInterface.createTable(
    'attendance_statuses',
    {
      id: id(),
      code: { type: Sequelize.STRING(20), allowNull: false, unique: true },
      label: { type: Sequelize.STRING(60), allowNull: false },
      pay_category: { type: Sequelize.STRING(10), allowNull: false },
      // Codes the calculation uses cannot be switched off.
      is_system: { type: Sequelize.BOOLEAN, allowNull: false, defaultValue: true },
      active: { type: Sequelize.BOOLEAN, allowNull: false, defaultValue: true },
      created_at: now(),
      updated_at: now(),
    },
    TABLE_OPTIONS,
  );
  await q(
    "ALTER TABLE attendance_statuses ADD CONSTRAINT chk_attendance_statuses_pay CHECK (pay_category IN ('PAID', 'UNPAID', 'NONE'))",
  );

  await queryInterface.createTable(
    'attendance_policies',
    {
      id: id(),
      entity_id: fk('entities'),
      // Set = an override for one employee (wins over the entity policy for its dates).
      employee_id: fk('employees', true),
      name: { type: Sequelize.STRING(100), allowNull: false },
      method: { type: Sequelize.STRING(20), allowNull: false },
      // NULL = take it from the shift: full day = the shift's minimum minutes, half day = half of that.
      full_day_minutes: minutes(true),
      half_day_minutes: minutes(true),
      break_method: { type: Sequelize.STRING(10), allowNull: false, defaultValue: 'FIXED' },
      max_break_minutes: minutes(true),
      grace_in_minutes: minutes(false, 0),
      grace_out_minutes: minutes(false, 0),
      // How far before the shift start / after its end a punch still belongs to the day.
      overnight_window_minutes: minutes(false, 240),
      effective_from: { type: Sequelize.DATEONLY, allowNull: false },
      effective_to: { type: Sequelize.DATEONLY, allowNull: true },
      status: { type: Sequelize.STRING(20), allowNull: false, defaultValue: 'ACTIVE' },
      created_by_user_id: fk('users', true),
      created_at: now(),
      updated_at: now(),
    },
    TABLE_OPTIONS,
  );
  await queryInterface.addIndex('attendance_policies', ['entity_id', 'employee_id', 'effective_from'], {
    name: 'idx_attendance_policies_scope',
  });
  await q(
    "ALTER TABLE attendance_policies ADD CONSTRAINT chk_attendance_policies_method CHECK (method IN ('FIRST_LAST', 'PAIRS'))",
  );
  await q(
    "ALTER TABLE attendance_policies ADD CONSTRAINT chk_attendance_policies_break CHECK (break_method IN ('FIXED', 'ACTUAL'))",
  );
  await q(
    "ALTER TABLE attendance_policies ADD CONSTRAINT chk_attendance_policies_status CHECK (status IN ('ACTIVE', 'INACTIVE'))",
  );
  await q(
    `ALTER TABLE attendance_policies ADD CONSTRAINT chk_attendance_policies_dates
     CHECK (effective_to IS NULL OR effective_to >= effective_from)`,
  );
  await q(
    `ALTER TABLE attendance_policies ADD CONSTRAINT chk_attendance_policies_thresholds
     CHECK (full_day_minutes IS NULL OR half_day_minutes IS NULL OR half_day_minutes <= full_day_minutes)`,
  );
  // First-IN / last-OUT has no breaks between pairs, so it can only use the fixed break.
  await q(
    `ALTER TABLE attendance_policies ADD CONSTRAINT chk_attendance_policies_first_last
     CHECK (method = 'PAIRS' OR break_method = 'FIXED')`,
  );

  await queryInterface.createTable(
    'attendance_days',
    {
      id: id(),
      employee_id: fk('employees'),
      entity_id: fk('entities'),
      // The shift's start date, also for overnight shifts (row 86).
      attendance_date: { type: Sequelize.DATEONLY, allowNull: false },
      shift_id: fk('shifts', true),
      policy_id: fk('attendance_policies', true),
      scheduled_start_at: { type: Sequelize.DATE(3), allowNull: true },
      scheduled_end_at: { type: Sequelize.DATE(3), allowNull: true },
      effective_in_at: { type: Sequelize.DATE(3), allowNull: true },
      effective_out_at: { type: Sequelize.DATE(3), allowNull: true },
      break_minutes: minutes(false, 0),
      expected_minutes: minutes(false, 0),
      worked_minutes: minutes(false, 0),
      late_minutes: minutes(false, 0),
      late_applicable_minutes: minutes(false, 0),
      early_minutes: minutes(false, 0),
      early_applicable_minutes: minutes(false, 0),
      short_minutes: minutes(false, 0),
      payable_units: { type: Sequelize.DECIMAL(4, 2), allowNull: false, defaultValue: 0 },
      status_code: {
        type: Sequelize.STRING(20),
        allowNull: false,
        references: { model: 'attendance_statuses', key: 'code' },
        onDelete: 'RESTRICT',
        onUpdate: 'RESTRICT',
      },
      needs_review: { type: Sequelize.BOOLEAN, allowNull: false, defaultValue: false },
      review_reason: { type: Sequelize.STRING(500), allowNull: true },
      // Set by an approved manual correction (7D): later device punches never overwrite it silently (row 97).
      has_manual_override: { type: Sequelize.BOOLEAN, allowNull: false, defaultValue: false },
      // The shift timing and policy values used, so old days keep their result when rules change (row 96).
      rule_snapshot_json: { type: Sequelize.JSON, allowNull: false },
      calculated_at: { type: Sequelize.DATE(3), allowNull: false },
      row_version: { type: Sequelize.INTEGER.UNSIGNED, allowNull: false, defaultValue: 1 },
      created_at: now(),
      updated_at: now(),
    },
    TABLE_OPTIONS,
  );
  await queryInterface.addConstraint('attendance_days', {
    type: 'unique',
    fields: ['employee_id', 'entity_id', 'attendance_date'],
    name: 'uq_attendance_days_employee_date',
  });
  await queryInterface.addIndex('attendance_days', ['entity_id', 'attendance_date', 'status_code'], {
    name: 'idx_attendance_days_entity_date',
  });
}

/** @param {import('sequelize').QueryInterface} queryInterface */
export async function down(queryInterface) {
  await queryInterface.dropTable('attendance_days');
  await queryInterface.dropTable('attendance_policies');
  await queryInterface.dropTable('attendance_statuses');
}
