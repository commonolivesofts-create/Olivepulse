/**
 * Stage 9C — recovery requests (blueprint table 65, approved 2026-11-26; row 83). HR asks for a period of a device
 * to be read again; the request waits here until the device's collector picks it up with its heartbeat (the server
 * never connects to a device).
 */
const TABLE_OPTIONS = { engine: 'InnoDB', charset: 'utf8mb4', collate: 'utf8mb4_unicode_ci' };

/** @param {import('sequelize').QueryInterface} queryInterface @param {typeof import('sequelize')} Sequelize */
export async function up(queryInterface, Sequelize) {
  await queryInterface.createTable(
    'biometric_recovery_requests',
    {
      id: { type: Sequelize.BIGINT.UNSIGNED, autoIncrement: true, primaryKey: true },
      device_id: {
        type: Sequelize.BIGINT.UNSIGNED,
        allowNull: false,
        references: { model: 'biometric_devices', key: 'id' },
        onDelete: 'RESTRICT',
        onUpdate: 'RESTRICT',
      },
      from_at: { type: Sequelize.DATE(3), allowNull: false },
      to_at: { type: Sequelize.DATE(3), allowNull: false },
      status: { type: Sequelize.STRING(20), allowNull: false, defaultValue: 'QUEUED' },
      // NULL = asked for by the collector itself (automatic recovery after a restart).
      requested_by_user_id: {
        type: Sequelize.BIGINT.UNSIGNED,
        allowNull: true,
        references: { model: 'users', key: 'id' },
        onDelete: 'RESTRICT',
        onUpdate: 'RESTRICT',
      },
      picked_at: { type: Sequelize.DATE(3), allowNull: true },
      finished_at: { type: Sequelize.DATE(3), allowNull: true },
      result_json: { type: Sequelize.JSON, allowNull: true },
      created_at: {
        type: Sequelize.DATE(3),
        allowNull: false,
        defaultValue: Sequelize.literal('CURRENT_TIMESTAMP(3)'),
      },
    },
    TABLE_OPTIONS,
  );
  await queryInterface.addIndex('biometric_recovery_requests', ['device_id', 'status'], {
    name: 'idx_biometric_recovery_device',
  });
  await queryInterface.sequelize.query(
    "ALTER TABLE biometric_recovery_requests ADD CONSTRAINT chk_biometric_recovery_status CHECK (status IN ('QUEUED', 'IN_PROGRESS', 'DONE', 'FAILED'))",
  );
  await queryInterface.sequelize.query(
    'ALTER TABLE biometric_recovery_requests ADD CONSTRAINT chk_biometric_recovery_range CHECK (to_at > from_at)',
  );
}

/** @param {import('sequelize').QueryInterface} queryInterface */
export async function down(queryInterface) {
  await queryInterface.dropTable('biometric_recovery_requests');
}
