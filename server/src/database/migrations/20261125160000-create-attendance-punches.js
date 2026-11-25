/**
 * Stage 7D — punches and the change history of attendance days (blueprint tables 47 and 49, approved 2026-11-25).
 *   attendance_punches        the inputs of a day; never edited: a correction voids a punch and adds a new one
 *   attendance_day_revisions  every create / correction / recalculation of a day, before and after (append-only)
 * Raw biometric evidence gets its own table in the biometric build; device punches will also land here as BIOMETRIC.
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
    'attendance_punches',
    {
      id: id(),
      employee_id: fk('employees'),
      entity_id: fk('entities'),
      // The attendance date (shift start date) the punch belongs to.
      attendance_date: { type: Sequelize.DATEONLY, allowNull: false },
      punch_at: { type: Sequelize.DATE(3), allowNull: false },
      punch_type: { type: Sequelize.STRING(10), allowNull: false },
      source: { type: Sequelize.STRING(20), allowNull: false },
      // Filled by the Excel import (7E).
      import_row_id: { type: Sequelize.BIGINT.UNSIGNED, allowNull: true },
      created_by_user_id: fk('users', true),
      voided_at: { type: Sequelize.DATE(3), allowNull: true },
      voided_by_user_id: fk('users', true),
      void_reason: { type: Sequelize.STRING(500), allowNull: true },
      created_at: now(),
    },
    TABLE_OPTIONS,
  );
  await queryInterface.addIndex('attendance_punches', ['employee_id', 'entity_id', 'attendance_date'], {
    name: 'idx_attendance_punches_day',
  });
  await q(
    "ALTER TABLE attendance_punches ADD CONSTRAINT chk_attendance_punches_type CHECK (punch_type IN ('IN', 'OUT', 'UNKNOWN'))",
  );
  await q(
    "ALTER TABLE attendance_punches ADD CONSTRAINT chk_attendance_punches_source CHECK (source IN ('MANUAL', 'IMPORT', 'BIOMETRIC'))",
  );

  await queryInterface.createTable(
    'attendance_day_revisions',
    {
      id: id(),
      attendance_day_id: fk('attendance_days'),
      // NULL = the system (a recalculation nobody started by hand).
      actor_user_id: fk('users', true),
      action: { type: Sequelize.STRING(20), allowNull: false },
      before_json: { type: Sequelize.JSON, allowNull: true },
      after_json: { type: Sequelize.JSON, allowNull: false },
      reason: { type: Sequelize.STRING(500), allowNull: true },
      request_id: { type: Sequelize.STRING(64), allowNull: true },
      created_at: now(),
    },
    TABLE_OPTIONS,
  );
  await queryInterface.addIndex('attendance_day_revisions', ['attendance_day_id', 'created_at'], {
    name: 'idx_attendance_revisions_day',
  });
  await q(
    "ALTER TABLE attendance_day_revisions ADD CONSTRAINT chk_attendance_revisions_action CHECK (action IN ('CREATE', 'CORRECT', 'RECALCULATE', 'LOCK', 'REOPEN'))",
  );
}

/** @param {import('sequelize').QueryInterface} queryInterface */
export async function down(queryInterface) {
  await queryInterface.dropTable('attendance_day_revisions');
  await queryInterface.dropTable('attendance_punches');
}
