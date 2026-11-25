/**
 * Stage 9B — biometric intake (blueprint tables 63 and 64, approved 2026-11-26):
 *   biometric_upload_batches  one upload call of a collector, with its totals (row 78)
 *   biometric_raw_punches     every observation as received, unchanged (row 73); the unique keys make retries,
 *                             recovery overlaps and double sends harmless (row 74)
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
  const count = () => ({ type: Sequelize.INTEGER.UNSIGNED, allowNull: false, defaultValue: 0 });

  await queryInterface.createTable(
    'biometric_upload_batches',
    {
      id: id(),
      collector_id: fk('biometric_collectors'),
      batch_key: { type: Sequelize.STRING(64), allowNull: false },
      received_at: { type: Sequelize.DATE(3), allowNull: false },
      record_count: count(),
      accepted: count(),
      duplicate: count(),
      invalid: count(),
      unmapped: count(),
      skipped_before_go_live: count(),
      failed: count(),
    },
    TABLE_OPTIONS,
  );
  await queryInterface.addConstraint('biometric_upload_batches', {
    type: 'unique',
    fields: ['collector_id', 'batch_key'],
    name: 'uq_biometric_batches_key',
  });
  await queryInterface.addIndex('biometric_upload_batches', ['received_at'], {
    name: 'idx_biometric_batches_received',
  });

  await queryInterface.createTable(
    'biometric_raw_punches',
    {
      id: id(),
      device_id: fk('biometric_devices'),
      collector_id: fk('biometric_collectors'),
      // The collector's own record id: the same observation sent again is recognised by it.
      observation_key: { type: Sequelize.STRING(64), allowNull: false },
      // A stable id from the device itself, when the firmware gives one.
      device_event_key: { type: Sequelize.STRING(64), allowNull: true },
      device_user_id: { type: Sequelize.STRING(32), allowNull: false },
      // Exactly as the device reported it ('YYYY-MM-DD HH:MM:SS', the device clock); never changed.
      device_time: { type: Sequelize.STRING(19), allowNull: false },
      punch_at: { type: Sequelize.DATE(3), allowNull: false },
      punch_code: { type: Sequelize.STRING(10), allowNull: true },
      verify_mode: { type: Sequelize.STRING(10), allowNull: true },
      batch_id: fk('biometric_upload_batches'),
      received_at: now(),
      result: { type: Sequelize.STRING(20), allowNull: false },
      employee_id: fk('employees', true),
      attendance_punch_id: fk('attendance_punches', true),
      note: { type: Sequelize.STRING(500), allowNull: true },
    },
    TABLE_OPTIONS,
  );
  await queryInterface.addConstraint('biometric_raw_punches', {
    type: 'unique',
    fields: ['collector_id', 'observation_key'],
    name: 'uq_biometric_raw_observation',
  });
  // NULL device event keys never collide, so devices without them are covered by the observation key only.
  await queryInterface.addConstraint('biometric_raw_punches', {
    type: 'unique',
    fields: ['device_id', 'device_event_key'],
    name: 'uq_biometric_raw_device_event',
  });
  await queryInterface.addIndex('biometric_raw_punches', ['device_id', 'device_user_id', 'punch_at'], {
    name: 'idx_biometric_raw_device_user',
  });
  await queryInterface.addIndex('biometric_raw_punches', ['result', 'punch_at'], { name: 'idx_biometric_raw_result' });
  await q(
    `ALTER TABLE biometric_raw_punches ADD CONSTRAINT chk_biometric_raw_result
     CHECK (result IN ('MAPPED', 'UNMAPPED', 'BEFORE_GO_LIVE', 'INVALID', 'REPEAT', 'CONFLICT'))`,
  );
}

/** @param {import('sequelize').QueryInterface} queryInterface */
export async function down(queryInterface) {
  await queryInterface.dropTable('biometric_raw_punches');
  await queryInterface.dropTable('biometric_upload_batches');
}
