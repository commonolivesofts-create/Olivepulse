/**
 * Stage 4E: daily_compliance_days (blueprint table 35, approved 2026-10-16 for risk R-21, decisions D-70 … D-74).
 * One row per employee per finished work date: the rules that applied that day, and the result.
 */
const TABLE_OPTIONS = { engine: 'InnoDB', charset: 'utf8mb4', collate: 'utf8mb4_unicode_ci' };
const STATES = "('SUBMITTED', 'SUBMITTED_LATE', 'MISSING', 'EXCUSED', 'NON_WORKING', 'NOT_REQUIRED', 'BEFORE_START')";
const SOURCES = "('AUTO', 'BACKFILL', 'LATE_REPORT', 'EXCUSE', 'RECALCULATED')";

/** @param {import('sequelize').QueryInterface} queryInterface @param {typeof import('sequelize')} Sequelize */
export async function up(queryInterface, Sequelize) {
  const now = () => ({
    type: Sequelize.DATE(3),
    allowNull: false,
    defaultValue: Sequelize.literal('CURRENT_TIMESTAMP(3)'),
  });
  const flag = () => ({ type: Sequelize.BOOLEAN, allowNull: false });

  await queryInterface.createTable(
    'daily_compliance_days',
    {
      id: { type: Sequelize.BIGINT.UNSIGNED, autoIncrement: true, primaryKey: true },
      employee_id: {
        type: Sequelize.BIGINT.UNSIGNED,
        allowNull: false,
        references: { model: 'employees', key: 'id' },
        onDelete: 'RESTRICT',
        onUpdate: 'RESTRICT',
      },
      work_date: { type: Sequelize.DATEONLY, allowNull: false },
      // The rules of that day, frozen (D-70).
      day_kind: { type: Sequelize.STRING(10), allowNull: false },
      was_required: flag(),
      was_active: flag(),
      had_started: flag(),
      cutoff_at: { type: Sequelize.DATE(3), allowNull: false },
      // The result, worked out from the frozen rules and the day's own report and excuse.
      state: { type: Sequelize.STRING(20), allowNull: false },
      expected: flag(),
      daily_report_id: {
        type: Sequelize.BIGINT.UNSIGNED,
        allowNull: true,
        references: { model: 'daily_reports', key: 'id' },
        onDelete: 'SET NULL',
        onUpdate: 'RESTRICT',
      },
      source: { type: Sequelize.STRING(16), allowNull: false },
      frozen_at: { type: Sequelize.DATE(3), allowNull: false },
      created_at: now(),
      updated_at: now(),
    },
    TABLE_OPTIONS,
  );
  // One row per person per day: two workers can never freeze the same day twice.
  await queryInterface.addConstraint('daily_compliance_days', {
    type: 'unique',
    fields: ['employee_id', 'work_date'],
    name: 'uq_daily_compliance_days_employee_date',
  });
  await queryInterface.addIndex('daily_compliance_days', ['work_date', 'state'], {
    name: 'ix_daily_compliance_days_date_state',
  });
  await queryInterface.sequelize.query(
    "ALTER TABLE daily_compliance_days ADD CONSTRAINT chk_daily_compliance_days_kind CHECK (day_kind IN ('WORKING', 'WEEKEND', 'HOLIDAY'))",
  );
  await queryInterface.sequelize.query(
    `ALTER TABLE daily_compliance_days ADD CONSTRAINT chk_daily_compliance_days_state CHECK (state IN ${STATES})`,
  );
  await queryInterface.sequelize.query(
    `ALTER TABLE daily_compliance_days ADD CONSTRAINT chk_daily_compliance_days_source CHECK (source IN ${SOURCES})`,
  );
}

/** @param {import('sequelize').QueryInterface} queryInterface */
export async function down(queryInterface) {
  await queryInterface.dropTable('daily_compliance_days');
}
