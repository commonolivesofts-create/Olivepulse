/**
 * Attachments (decisions D-103 … D-111): task_attachments (blueprint table 20) and daily_report_attachments
 * (table 37), each with deleted_at / deleted_by_user_id — a removed file is hidden at once but its row stays in the
 * history; the file itself is deleted from disk 30 days later by the worker. The files are stored outside the
 * database and the web root (UPLOAD_DIR), under a random storage_key; the original name is only kept here.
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
  const columns = (parent) => ({
    id: { type: Sequelize.BIGINT.UNSIGNED, autoIncrement: true, primaryKey: true },
    [parent.column]: fk(parent.table),
    uploaded_by_user_id: fk('users'),
    storage_key: { type: Sequelize.STRING(64), allowNull: false },
    original_name: { type: Sequelize.STRING(200), allowNull: false },
    mime_type: { type: Sequelize.STRING(100), allowNull: false },
    byte_size: { type: Sequelize.INTEGER.UNSIGNED, allowNull: false },
    checksum: { type: Sequelize.CHAR(64), allowNull: false }, // SHA-256, hex
    created_at: {
      type: Sequelize.DATE(3),
      allowNull: false,
      defaultValue: Sequelize.literal('CURRENT_TIMESTAMP(3)'),
    },
    deleted_at: { type: Sequelize.DATE(3), allowNull: true },
    deleted_by_user_id: fk('users', true),
  });

  for (const [table, parent] of [
    ['task_attachments', { column: 'task_id', table: 'tasks' }],
    ['daily_report_attachments', { column: 'daily_report_id', table: 'daily_reports' }],
  ]) {
    await queryInterface.createTable(table, columns(parent), TABLE_OPTIONS);
    await queryInterface.addConstraint(table, {
      fields: ['storage_key'],
      type: 'unique',
      name: `uq_${table}_storage_key`,
    });
    // The files of one task / report in order; removed files to purge from disk.
    await queryInterface.addIndex(table, [parent.column, 'created_at'], { name: `ix_${table}_parent` });
    await queryInterface.addIndex(table, ['deleted_at'], { name: `ix_${table}_deleted` });
  }
}

/** @param {import('sequelize').QueryInterface} queryInterface */
export async function down(queryInterface) {
  await queryInterface.dropTable('daily_report_attachments');
  await queryInterface.dropTable('task_attachments');
}
