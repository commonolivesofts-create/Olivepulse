/**
 * Stage 7B — shifts, weekly offs and holidays (blueprint tables 41–44, approved 2026-11-25):
 *   shifts                      shift master per entity
 *   shift_weekdays              per-weekday timings and the weekly off (decision 3 of the Stage 7 plan)
 *   employee_shift_assignments  dated REGULAR / TEMPORARY assignments (TEMPORARY wins)
 *   entity_holidays             holidays per entity
 * and entities.default_shift_id (used when an employee has no assignment).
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
    'shifts',
    {
      id: id(),
      entity_id: fk('entities'),
      code: { type: Sequelize.STRING(20), allowNull: false },
      name: { type: Sequelize.STRING(100), allowNull: false },
      start_time: { type: Sequelize.TIME, allowNull: false },
      end_time: { type: Sequelize.TIME, allowNull: false },
      break_minutes: { type: Sequelize.SMALLINT.UNSIGNED, allowNull: false, defaultValue: 0 },
      expected_minutes: { type: Sequelize.SMALLINT.UNSIGNED, allowNull: false },
      min_minutes: { type: Sequelize.SMALLINT.UNSIGNED, allowNull: false },
      // Ends on the next calendar day; the attendance date is the start date (spreadsheet row 54).
      is_overnight: { type: Sequelize.BOOLEAN, allowNull: false, defaultValue: false },
      status: { type: Sequelize.STRING(20), allowNull: false, defaultValue: 'ACTIVE' },
      created_at: now(),
      updated_at: now(),
    },
    TABLE_OPTIONS,
  );
  await queryInterface.addConstraint('shifts', {
    type: 'unique',
    fields: ['entity_id', 'code'],
    name: 'uq_shifts_entity_code',
  });
  await q("ALTER TABLE shifts ADD CONSTRAINT chk_shifts_status CHECK (status IN ('ACTIVE', 'INACTIVE'))");
  await q('ALTER TABLE shifts ADD CONSTRAINT chk_shifts_minutes CHECK (min_minutes <= expected_minutes)');

  await queryInterface.createTable(
    'shift_weekdays',
    {
      shift_id: { ...fk('shifts'), primaryKey: true },
      weekday_iso: { type: Sequelize.TINYINT.UNSIGNED, primaryKey: true },
      // NULL = use the shift's default timing.
      start_time: { type: Sequelize.TIME, allowNull: true },
      end_time: { type: Sequelize.TIME, allowNull: true },
      break_minutes: { type: Sequelize.SMALLINT.UNSIGNED, allowNull: true },
      is_week_off: { type: Sequelize.BOOLEAN, allowNull: false, defaultValue: false },
    },
    TABLE_OPTIONS,
  );
  await q('ALTER TABLE shift_weekdays ADD CONSTRAINT chk_shift_weekdays_day CHECK (weekday_iso BETWEEN 1 AND 7)');
  await q(
    `ALTER TABLE shift_weekdays ADD CONSTRAINT chk_shift_weekdays_times
     CHECK ((start_time IS NULL AND end_time IS NULL) OR (start_time IS NOT NULL AND end_time IS NOT NULL))`,
  );

  await queryInterface.createTable(
    'employee_shift_assignments',
    {
      id: id(),
      employee_id: fk('employees'),
      entity_id: fk('entities'),
      shift_id: fk('shifts'),
      assignment_type: { type: Sequelize.STRING(20), allowNull: false },
      effective_from: { type: Sequelize.DATEONLY, allowNull: false },
      effective_to: { type: Sequelize.DATEONLY, allowNull: true },
      reason: { type: Sequelize.STRING(500), allowNull: true },
      created_by_user_id: fk('users', true),
      // Set when an assignment is cancelled before it started; cancelled rows never apply but stay in history.
      ended_at: { type: Sequelize.DATE(3), allowNull: true },
      created_at: now(),
      updated_at: now(),
    },
    TABLE_OPTIONS,
  );
  await queryInterface.addIndex('employee_shift_assignments', ['employee_id', 'entity_id', 'effective_from'], {
    name: 'idx_shift_assignments_employee',
  });
  await queryInterface.addIndex('employee_shift_assignments', ['entity_id', 'effective_from'], {
    name: 'idx_shift_assignments_entity',
  });
  await q(
    "ALTER TABLE employee_shift_assignments ADD CONSTRAINT chk_shift_assignments_type CHECK (assignment_type IN ('REGULAR', 'TEMPORARY'))",
  );
  await q(
    `ALTER TABLE employee_shift_assignments ADD CONSTRAINT chk_shift_assignments_dates
     CHECK (effective_to IS NULL OR effective_to >= effective_from)`,
  );

  await queryInterface.createTable(
    'entity_holidays',
    {
      id: id(),
      entity_id: fk('entities'),
      holiday_date: { type: Sequelize.DATEONLY, allowNull: false },
      name: { type: Sequelize.STRING(150), allowNull: false },
      holiday_type: { type: Sequelize.STRING(20), allowNull: false, defaultValue: 'PUBLIC' },
      is_paid: { type: Sequelize.BOOLEAN, allowNull: false, defaultValue: true },
      // A holiday on a weekly off: true = the day counts as a holiday, false = it stays a weekly off.
      overrides_week_off: { type: Sequelize.BOOLEAN, allowNull: false, defaultValue: false },
      status: { type: Sequelize.STRING(20), allowNull: false, defaultValue: 'ACTIVE' },
      created_at: now(),
      updated_at: now(),
    },
    TABLE_OPTIONS,
  );
  await queryInterface.addConstraint('entity_holidays', {
    type: 'unique',
    fields: ['entity_id', 'holiday_date'],
    name: 'uq_entity_holidays_date',
  });
  await q(
    "ALTER TABLE entity_holidays ADD CONSTRAINT chk_entity_holidays_type CHECK (holiday_type IN ('PUBLIC', 'OPTIONAL', 'COMPULSORY'))",
  );
  await q(
    "ALTER TABLE entity_holidays ADD CONSTRAINT chk_entity_holidays_status CHECK (status IN ('ACTIVE', 'INACTIVE'))",
  );

  await queryInterface.addColumn('entities', 'default_shift_id', fk('shifts', true));
}

/** @param {import('sequelize').QueryInterface} queryInterface */
export async function down(queryInterface) {
  // The foreign key must go before its column (MySQL and MariaDB refuse otherwise).
  const [keys] = await queryInterface.sequelize.query(
    `SELECT CONSTRAINT_NAME AS name FROM information_schema.KEY_COLUMN_USAGE
     WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'entities' AND COLUMN_NAME = 'default_shift_id'
       AND REFERENCED_TABLE_NAME IS NOT NULL`,
  );
  for (const { name } of keys) await queryInterface.removeConstraint('entities', name);
  await queryInterface.removeColumn('entities', 'default_shift_id');
  await queryInterface.dropTable('entity_holidays');
  await queryInterface.dropTable('employee_shift_assignments');
  await queryInterface.dropTable('shift_weekdays');
  await queryInterface.dropTable('shifts');
}
