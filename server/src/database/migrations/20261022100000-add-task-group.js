/**
 * Several assignees (decision D-115 … D-118): one task per person, linked by tasks.group_task_id — empty for a task
 * given to one person, otherwise the id of the first task of the group, on every copy (the first included). The link
 * only groups the copies; each copy is an independent task (D-116).
 */

/** @param {import('sequelize').QueryInterface} queryInterface @param {typeof import('sequelize')} Sequelize */
export async function up(queryInterface, Sequelize) {
  await queryInterface.addColumn('tasks', 'group_task_id', {
    type: Sequelize.BIGINT.UNSIGNED,
    allowNull: true,
  });
  await queryInterface.addConstraint('tasks', {
    fields: ['group_task_id'],
    type: 'foreign key',
    name: 'fk_tasks_group',
    references: { table: 'tasks', field: 'id' },
    onDelete: 'RESTRICT',
    onUpdate: 'RESTRICT',
  });
  // The copies of one task ("Also assigned to").
  await queryInterface.addIndex('tasks', ['group_task_id'], { name: 'ix_tasks_group' });
}

/** @param {import('sequelize').QueryInterface} queryInterface */
export async function down(queryInterface) {
  await queryInterface.removeConstraint('tasks', 'fk_tasks_group');
  await queryInterface.removeIndex('tasks', 'ix_tasks_group');
  await queryInterface.removeColumn('tasks', 'group_task_id');
}
