/**
 * Stage 13B — operational alerts (blueprint table 110, approved 2026-11-26, row 191): one open alert per problem
 * (collector offline, failed uploads, failed recovery, approval backlog, attendance or payroll not locked). `open_key`
 * is unique while the alert is open and NULL once it is resolved, so the same problem never opens twice at once.
 */
const TABLE_OPTIONS = { engine: 'InnoDB', charset: 'utf8mb4', collate: 'utf8mb4_unicode_ci' };

/** @param {import('sequelize').QueryInterface} queryInterface @param {typeof import('sequelize')} Sequelize */
export async function up(queryInterface, Sequelize) {
  const q = (sql) => queryInterface.sequelize.query(sql);
  const fk = (table, allowNull = false) => ({
    type: Sequelize.BIGINT.UNSIGNED,
    allowNull,
    references: { model: table, key: 'id' },
    onDelete: 'RESTRICT',
    onUpdate: 'RESTRICT',
  });
  await queryInterface.createTable(
    'operational_alerts',
    {
      id: { type: Sequelize.BIGINT.UNSIGNED, autoIncrement: true, primaryKey: true },
      alert_type: { type: Sequelize.STRING(30), allowNull: false },
      entity_id: fk('entities', true),
      subject_key: { type: Sequelize.STRING(100), allowNull: false },
      severity: { type: Sequelize.STRING(10), allowNull: false },
      status: { type: Sequelize.STRING(10), allowNull: false, defaultValue: 'OPEN' },
      title: { type: Sequelize.STRING(200), allowNull: false },
      details_json: { type: Sequelize.JSON, allowNull: true },
      first_seen_at: { type: Sequelize.DATE(3), allowNull: false },
      last_seen_at: { type: Sequelize.DATE(3), allowNull: false },
      resolved_at: { type: Sequelize.DATE(3), allowNull: true },
      acknowledged_by_user_id: fk('users', true),
      acknowledged_at: { type: Sequelize.DATE(3), allowNull: true },
      open_key: { type: Sequelize.STRING(140), allowNull: true, unique: true },
    },
    TABLE_OPTIONS,
  );
  await queryInterface.addIndex('operational_alerts', ['status', 'last_seen_at'], {
    name: 'idx_operational_alerts_status',
  });
  await q(
    "ALTER TABLE operational_alerts ADD CONSTRAINT chk_operational_alerts_status CHECK (status IN ('OPEN', 'RESOLVED'))",
  );
  await q(
    "ALTER TABLE operational_alerts ADD CONSTRAINT chk_operational_alerts_severity CHECK (severity IN ('INFO', 'WARNING', 'CRITICAL'))",
  );
}

/** @param {import('sequelize').QueryInterface} queryInterface */
export async function down(queryInterface) {
  await queryInterface.dropTable('operational_alerts');
}
