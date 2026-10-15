/** audit_logs: append-only history of security and business actions. Never updated or deleted by the app. */
const TABLE_OPTIONS = { engine: 'InnoDB', charset: 'utf8mb4', collate: 'utf8mb4_unicode_ci' };

/** @param {import('sequelize').QueryInterface} queryInterface @param {typeof import('sequelize')} Sequelize */
export async function up(queryInterface, Sequelize) {
  await queryInterface.createTable(
    'audit_logs',
    {
      id: { type: Sequelize.BIGINT.UNSIGNED, autoIncrement: true, primaryKey: true },
      // NULL for actions without a signed-in user (failed logins, terminal commands).
      actor_user_id: {
        type: Sequelize.BIGINT.UNSIGNED,
        allowNull: true,
        references: { model: 'users', key: 'id' },
        onDelete: 'RESTRICT',
        onUpdate: 'RESTRICT',
      },
      action: { type: Sequelize.STRING(80), allowNull: false },
      resource_type: { type: Sequelize.STRING(50), allowNull: false },
      resource_id: { type: Sequelize.STRING(64), allowNull: true },
      old_value_json: { type: Sequelize.JSON, allowNull: true },
      new_value_json: { type: Sequelize.JSON, allowNull: true },
      reason: { type: Sequelize.STRING(500), allowNull: true },
      request_id: { type: Sequelize.STRING(64), allowNull: true },
      created_at: {
        type: Sequelize.DATE(3),
        allowNull: false,
        defaultValue: Sequelize.literal('CURRENT_TIMESTAMP(3)'),
      },
    },
    TABLE_OPTIONS,
  );
  await queryInterface.addIndex('audit_logs', ['resource_type', 'resource_id', 'created_at'], {
    name: 'ix_audit_logs_resource',
  });
  await queryInterface.addIndex('audit_logs', ['actor_user_id', 'created_at'], { name: 'ix_audit_logs_actor' });
  await queryInterface.addIndex('audit_logs', ['created_at'], { name: 'ix_audit_logs_created' });
}

/** @param {import('sequelize').QueryInterface} queryInterface */
export async function down(queryInterface) {
  await queryInterface.dropTable('audit_logs');
}
