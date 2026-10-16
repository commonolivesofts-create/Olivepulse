/**
 * Stage 4A: work calendar and daily reports (blueprint tables 21–27).
 * Unique keys use addConstraint (Sequelize ignores `unique: 'name'` inside createTable on MySQL/MariaDB).
 */
const TABLE_OPTIONS = { engine: 'InnoDB', charset: 'utf8mb4', collate: 'utf8mb4_unicode_ci' };
const WORK_TYPES = "('TASK', 'PROJECT', 'MEETING', 'SUPPORT', 'ADMIN', 'LEARNING', 'OTHER')";
const EXCUSE_REASONS = "('LEAVE', 'SICK', 'BUSINESS_TRIP', 'TRAINING', 'OTHER')";

/** @param {import('sequelize').QueryInterface} queryInterface @param {typeof import('sequelize')} Sequelize */
export async function up(queryInterface, Sequelize) {
  const fk = (table, allowNull = false) => ({
    type: Sequelize.BIGINT.UNSIGNED,
    allowNull,
    references: { model: table, key: 'id' },
    onDelete: 'RESTRICT',
    onUpdate: 'RESTRICT',
  });
  const now = () => ({
    type: Sequelize.DATE(3),
    allowNull: false,
    defaultValue: Sequelize.literal('CURRENT_TIMESTAMP(3)'),
  });
  const id = { type: Sequelize.BIGINT.UNSIGNED, autoIncrement: true, primaryKey: true };
  const check = (table, name, sql) =>
    queryInterface.sequelize.query(`ALTER TABLE ${table} ADD CONSTRAINT ${name} CHECK (${sql})`);

  // ---------- Work calendar (D-1: one company calendar in V1) ----------
  await queryInterface.createTable(
    'work_calendars',
    {
      id,
      name: { type: Sequelize.STRING(100), allowNull: false },
      timezone: { type: Sequelize.STRING(64), allowNull: false },
      active_from: { type: Sequelize.DATEONLY, allowNull: false },
      active_to: { type: Sequelize.DATEONLY, allowNull: true },
      is_default: { type: Sequelize.BOOLEAN, allowNull: false, defaultValue: false },
      created_at: now(),
      updated_at: now(),
    },
    TABLE_OPTIONS,
  );

  await queryInterface.createTable(
    'work_calendar_days',
    {
      calendar_id: { ...fk('work_calendars'), primaryKey: true },
      weekday_iso: { type: Sequelize.TINYINT.UNSIGNED, allowNull: false, primaryKey: true },
      is_working: { type: Sequelize.BOOLEAN, allowNull: false },
    },
    TABLE_OPTIONS,
  );
  await check('work_calendar_days', 'chk_work_calendar_days_weekday', 'weekday_iso BETWEEN 1 AND 7');

  await queryInterface.createTable(
    'calendar_holidays',
    {
      id,
      calendar_id: fk('work_calendars'),
      holiday_date: { type: Sequelize.DATEONLY, allowNull: false },
      name: { type: Sequelize.STRING(100), allowNull: false },
      is_working_override: { type: Sequelize.BOOLEAN, allowNull: false, defaultValue: false },
      created_at: now(),
      updated_at: now(),
    },
    TABLE_OPTIONS,
  );
  await queryInterface.addConstraint('calendar_holidays', {
    type: 'unique',
    fields: ['calendar_id', 'holiday_date'],
    name: 'uq_calendar_holidays_calendar_date',
  });

  // ---------- Daily reports ----------
  await queryInterface.createTable(
    'daily_reports',
    {
      id,
      employee_id: fk('employees'),
      work_date: { type: Sequelize.DATEONLY, allowNull: false },
      status: { type: Sequelize.STRING(20), allowNull: false, defaultValue: 'DRAFT' },
      summary: { type: Sequelize.TEXT, allowNull: true },
      blockers: { type: Sequelize.TEXT, allowNull: true },
      next_plan: { type: Sequelize.TEXT, allowNull: true },
      no_work_reason: { type: Sequelize.TEXT, allowNull: true },
      submitted_at: { type: Sequelize.DATE(3), allowNull: true },
      first_submitted_at: { type: Sequelize.DATE(3), allowNull: true },
      is_late: { type: Sequelize.BOOLEAN, allowNull: false, defaultValue: false },
      cutoff_at: { type: Sequelize.DATE(3), allowNull: true },
      created_at: now(),
      updated_at: now(),
    },
    TABLE_OPTIONS,
  );
  await queryInterface.addConstraint('daily_reports', {
    type: 'unique',
    fields: ['employee_id', 'work_date'],
    name: 'uq_daily_reports_employee_date',
  });
  await check('daily_reports', 'chk_daily_reports_status', "status IN ('DRAFT', 'SUBMITTED')");
  await queryInterface.addIndex('daily_reports', ['work_date', 'status'], { name: 'ix_daily_reports_date_status' });

  await queryInterface.createTable(
    'daily_report_entries',
    {
      id,
      daily_report_id: fk('daily_reports'),
      task_id: fk('tasks', true),
      project_id: fk('projects', true),
      work_type: { type: Sequelize.STRING(20), allowNull: false },
      description: { type: Sequelize.TEXT, allowNull: false },
      minutes_spent: { type: Sequelize.INTEGER.UNSIGNED, allowNull: true },
      progress_note: { type: Sequelize.TEXT, allowNull: true },
      sort_order: { type: Sequelize.INTEGER.UNSIGNED, allowNull: false, defaultValue: 0 },
    },
    TABLE_OPTIONS,
  );
  await check('daily_report_entries', 'chk_daily_report_entries_type', `work_type IN ${WORK_TYPES}`);
  await check(
    'daily_report_entries',
    'chk_daily_report_entries_minutes',
    'minutes_spent IS NULL OR minutes_spent <= 1440',
  );
  await queryInterface.addIndex('daily_report_entries', ['daily_report_id', 'task_id'], {
    name: 'ix_daily_report_entries_report_task',
  });

  // Before/after snapshot of every edit made after submission (D-3, DAY-006).
  await queryInterface.createTable(
    'daily_report_revisions',
    {
      id,
      daily_report_id: fk('daily_reports'),
      actor_user_id: fk('users'),
      revision_no: { type: Sequelize.INTEGER.UNSIGNED, allowNull: false },
      changed_at: now(),
      change_reason: { type: Sequelize.STRING(500), allowNull: true },
      before_json: { type: Sequelize.JSON, allowNull: false },
      after_json: { type: Sequelize.JSON, allowNull: false },
    },
    TABLE_OPTIONS,
  );
  await queryInterface.addConstraint('daily_report_revisions', {
    type: 'unique',
    fields: ['daily_report_id', 'revision_no'],
    name: 'uq_daily_report_revisions_report_no',
  });

  // Excused days (D-51): never counted as missing.
  await queryInterface.createTable(
    'daily_report_exceptions',
    {
      id,
      employee_id: fk('employees'),
      work_date: { type: Sequelize.DATEONLY, allowNull: false },
      reason_code: { type: Sequelize.STRING(30), allowNull: false },
      note: { type: Sequelize.STRING(500), allowNull: true },
      approved_by_user_id: fk('users'),
      created_at: now(),
      updated_at: now(),
    },
    TABLE_OPTIONS,
  );
  await queryInterface.addConstraint('daily_report_exceptions', {
    type: 'unique',
    fields: ['employee_id', 'work_date'],
    name: 'uq_daily_report_exceptions_employee_date',
  });
  await check('daily_report_exceptions', 'chk_daily_report_exceptions_reason', `reason_code IN ${EXCUSE_REASONS}`);
}

/** @param {import('sequelize').QueryInterface} queryInterface */
export async function down(queryInterface) {
  for (const table of [
    'daily_report_exceptions',
    'daily_report_revisions',
    'daily_report_entries',
    'daily_reports',
    'calendar_holidays',
    'work_calendar_days',
    'work_calendars',
  ]) {
    await queryInterface.dropTable(table);
  }
}
