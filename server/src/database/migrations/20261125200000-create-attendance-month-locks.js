/**
 * Stage 7F — monthly attendance approval and lock (blueprint table 50, approved 2026-11-25; row 98).
 * One row per entity and month once someone approves it: OPEN (reopened) → APPROVED → LOCKED. Approved and locked
 * months refuse corrections, imports and recalculation until reopened with a reason.
 */
const TABLE_OPTIONS = { engine: 'InnoDB', charset: 'utf8mb4', collate: 'utf8mb4_unicode_ci' };

/** @param {import('sequelize').QueryInterface} queryInterface @param {typeof import('sequelize')} Sequelize */
export async function up(queryInterface, Sequelize) {
  const now = () => ({
    type: Sequelize.DATE(3),
    allowNull: false,
    defaultValue: Sequelize.literal('CURRENT_TIMESTAMP(3)'),
  });
  const fk = (table, allowNull = true) => ({
    type: Sequelize.BIGINT.UNSIGNED,
    allowNull,
    references: { model: table, key: 'id' },
    onDelete: 'RESTRICT',
    onUpdate: 'RESTRICT',
  });
  await queryInterface.createTable(
    'attendance_month_locks',
    {
      id: { type: Sequelize.BIGINT.UNSIGNED, autoIncrement: true, primaryKey: true },
      entity_id: fk('entities', false),
      period_month: { type: Sequelize.CHAR(7), allowNull: false },
      status: { type: Sequelize.STRING(20), allowNull: false, defaultValue: 'OPEN' },
      // Days still needing review or not calculated when it was approved (must be 0).
      unresolved_count: { type: Sequelize.INTEGER.UNSIGNED, allowNull: false, defaultValue: 0 },
      approved_by_user_id: fk('users'),
      approved_at: { type: Sequelize.DATE(3), allowNull: true },
      locked_by_user_id: fk('users'),
      locked_at: { type: Sequelize.DATE(3), allowNull: true },
      reopen_reason: { type: Sequelize.STRING(500), allowNull: true },
      reopened_by_user_id: fk('users'),
      reopened_at: { type: Sequelize.DATE(3), allowNull: true },
      created_at: now(),
      updated_at: now(),
    },
    TABLE_OPTIONS,
  );
  await queryInterface.addConstraint('attendance_month_locks', {
    type: 'unique',
    fields: ['entity_id', 'period_month'],
    name: 'uq_attendance_month_locks_month',
  });
  await queryInterface.sequelize.query(
    "ALTER TABLE attendance_month_locks ADD CONSTRAINT chk_attendance_month_locks_status CHECK (status IN ('OPEN', 'APPROVED', 'LOCKED'))",
  );
}

/** @param {import('sequelize').QueryInterface} queryInterface */
export async function down(queryInterface) {
  await queryInterface.dropTable('attendance_month_locks');
}
