/**
 * Shared biometric devices (blueprint table 61a, approved 2026-11-28): one physical device may serve several
 * entities. `biometric_devices.entity_id` stays as the owner entity (its timezone reads the device clock); this
 * table lists every entity the device serves, the owner included. Existing devices get one row for their owner,
 * so nothing changes for single-entity devices. No existing row is changed or deleted.
 */
const TABLE_OPTIONS = { engine: 'InnoDB', charset: 'utf8mb4', collate: 'utf8mb4_unicode_ci' };

/** @param {import('sequelize').QueryInterface} queryInterface @param {typeof import('sequelize')} Sequelize */
export async function up(queryInterface, Sequelize) {
  const fk = (table, allowNull = false) => ({
    type: Sequelize.BIGINT.UNSIGNED,
    allowNull,
    references: { model: table, key: 'id' },
    onDelete: 'RESTRICT',
    onUpdate: 'RESTRICT',
  });
  await queryInterface.createTable(
    'biometric_device_entities',
    {
      id: { type: Sequelize.BIGINT.UNSIGNED, autoIncrement: true, primaryKey: true },
      device_id: fk('biometric_devices'),
      entity_id: fk('entities'),
      created_by_user_id: fk('users', true),
      created_at: {
        type: Sequelize.DATE(3),
        allowNull: false,
        defaultValue: Sequelize.literal('CURRENT_TIMESTAMP(3)'),
      },
    },
    TABLE_OPTIONS,
  );
  await queryInterface.addConstraint('biometric_device_entities', {
    type: 'unique',
    fields: ['device_id', 'entity_id'],
    name: 'uq_biometric_device_entities',
  });
  await queryInterface.addIndex('biometric_device_entities', ['entity_id'], {
    name: 'idx_biometric_device_entities_entity',
  });
  // Every existing device serves its owner entity.
  await queryInterface.sequelize.query(
    `INSERT INTO biometric_device_entities (device_id, entity_id, created_at)
     SELECT id, entity_id, CURRENT_TIMESTAMP(3) FROM biometric_devices`,
  );
}

/** @param {import('sequelize').QueryInterface} queryInterface */
export async function down(queryInterface) {
  await queryInterface.dropTable('biometric_device_entities');
}
