/**
 * Stage 3C: task_comments (blueprint table 19). Comments are soft-deleted (deleted_at), never removed (spec 9.3).
 */
const TABLE_OPTIONS = { engine: 'InnoDB', charset: 'utf8mb4', collate: 'utf8mb4_unicode_ci' };

/** @param {import('sequelize').QueryInterface} queryInterface @param {typeof import('sequelize')} Sequelize */
export async function up(queryInterface, Sequelize) {
  const fk = (table) => ({
    type: Sequelize.BIGINT.UNSIGNED,
    allowNull: false,
    references: { model: table, key: 'id' },
    onDelete: 'RESTRICT',
    onUpdate: 'RESTRICT',
  });

  await queryInterface.createTable(
    'task_comments',
    {
      id: { type: Sequelize.BIGINT.UNSIGNED, autoIncrement: true, primaryKey: true },
      task_id: fk('tasks'),
      author_user_id: fk('users'),
      body: { type: Sequelize.TEXT, allowNull: false },
      created_at: {
        type: Sequelize.DATE(3),
        allowNull: false,
        defaultValue: Sequelize.literal('CURRENT_TIMESTAMP(3)'),
      },
      edited_at: { type: Sequelize.DATE(3), allowNull: true },
      deleted_at: { type: Sequelize.DATE(3), allowNull: true },
    },
    TABLE_OPTIONS,
  );
  // Comments of one task in order; the author's comments (for later reports).
  await queryInterface.addIndex('task_comments', ['task_id', 'created_at'], { name: 'ix_task_comments_task' });
  await queryInterface.addIndex('task_comments', ['author_user_id', 'created_at'], { name: 'ix_task_comments_author' });
}

/** @param {import('sequelize').QueryInterface} queryInterface */
export async function down(queryInterface) {
  await queryInterface.dropTable('task_comments');
}
