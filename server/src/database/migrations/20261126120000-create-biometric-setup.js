/**
 * Stage 9A — biometric setup (blueprint tables 60–62, approved 2026-11-26):
 *   biometric_collectors    the Windows collectors, each with its own revocable key (only its hash is stored)
 *   biometric_devices       the fingerprint devices, each read by one collector, with a go-live instant
 *   employee_biometric_ids  which device user ID is which employee, dated (row 32)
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
    'biometric_collectors',
    {
      id: id(),
      code: { type: Sequelize.STRING(30), allowNull: false, unique: true },
      machine_label: { type: Sequelize.STRING(150), allowNull: false },
      // SHA-256 of the collector key; the key itself is shown once when created or rotated.
      credential_hash: { type: Sequelize.CHAR(64), allowNull: false, unique: true },
      credential_hint: { type: Sequelize.STRING(8), allowNull: false },
      credential_rotated_at: { type: Sequelize.DATE(3), allowNull: false },
      status: { type: Sequelize.STRING(20), allowNull: false, defaultValue: 'ACTIVE' },
      last_heartbeat_at: { type: Sequelize.DATE(3), allowNull: true },
      heartbeat_json: { type: Sequelize.JSON, allowNull: true },
      created_by_user_id: fk('users', true),
      created_at: now(),
      updated_at: now(),
    },
    TABLE_OPTIONS,
  );
  await q(
    "ALTER TABLE biometric_collectors ADD CONSTRAINT chk_biometric_collectors_status CHECK (status IN ('ACTIVE', 'REVOKED'))",
  );

  await queryInterface.createTable(
    'biometric_devices',
    {
      id: id(),
      entity_id: fk('entities'),
      collector_id: fk('biometric_collectors'),
      code: { type: Sequelize.STRING(30), allowNull: false, unique: true },
      name: { type: Sequelize.STRING(150), allowNull: false },
      model: { type: Sequelize.STRING(100), allowNull: false },
      serial_no: { type: Sequelize.STRING(100), allowNull: true },
      ip_address: { type: Sequelize.STRING(45), allowNull: false },
      port: { type: Sequelize.INTEGER.UNSIGNED, allowNull: false, defaultValue: 4370 },
      location_label: { type: Sequelize.STRING(150), allowNull: true },
      // No punch before this instant is used (row 85). NULL = not live yet: nothing is used.
      go_live_at: { type: Sequelize.DATE(3), allowNull: true },
      status: { type: Sequelize.STRING(20), allowNull: false, defaultValue: 'ACTIVE' },
      last_connected_at: { type: Sequelize.DATE(3), allowNull: true },
      last_event_at: { type: Sequelize.DATE(3), allowNull: true },
      last_error: { type: Sequelize.STRING(500), allowNull: true },
      retained_count: { type: Sequelize.INTEGER.UNSIGNED, allowNull: true },
      clock_offset_seconds: { type: Sequelize.INTEGER, allowNull: true },
      clock_checked_at: { type: Sequelize.DATE(3), allowNull: true },
      created_at: now(),
      updated_at: now(),
    },
    TABLE_OPTIONS,
  );
  await queryInterface.addConstraint('biometric_devices', {
    type: 'unique',
    fields: ['ip_address', 'port'],
    name: 'uq_biometric_devices_address',
  });
  await q(
    "ALTER TABLE biometric_devices ADD CONSTRAINT chk_biometric_devices_status CHECK (status IN ('ACTIVE', 'INACTIVE'))",
  );

  await queryInterface.createTable(
    'employee_biometric_ids',
    {
      id: id(),
      employee_id: fk('employees'),
      device_id: fk('biometric_devices'),
      device_user_id: { type: Sequelize.STRING(32), allowNull: false },
      effective_from: { type: Sequelize.DATEONLY, allowNull: false },
      effective_to: { type: Sequelize.DATEONLY, allowNull: true },
      created_by_user_id: fk('users', true),
      created_at: now(),
      updated_at: now(),
    },
    TABLE_OPTIONS,
  );
  await queryInterface.addIndex('employee_biometric_ids', ['device_id', 'device_user_id', 'effective_from'], {
    name: 'idx_biometric_ids_device_user',
  });
  await queryInterface.addIndex('employee_biometric_ids', ['employee_id'], { name: 'idx_biometric_ids_employee' });
  await q(
    'ALTER TABLE employee_biometric_ids ADD CONSTRAINT chk_biometric_ids_dates CHECK (effective_to IS NULL OR effective_to >= effective_from)',
  );
}

/** @param {import('sequelize').QueryInterface} queryInterface */
export async function down(queryInterface) {
  await queryInterface.dropTable('employee_biometric_ids');
  await queryInterface.dropTable('biometric_devices');
  await queryInterface.dropTable('biometric_collectors');
}
