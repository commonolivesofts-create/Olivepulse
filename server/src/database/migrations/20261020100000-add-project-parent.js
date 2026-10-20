/**
 * Sub-projects (decision D-98): projects.parent_project_id — empty for a normal project, the parent's id for a
 * sub-project (one level only, checked by the service). A parent that still has sub-projects cannot be deleted
 * (projects are never deleted anyway, D-28).
 */

/** @param {import('sequelize').QueryInterface} queryInterface @param {typeof import('sequelize')} Sequelize */
export async function up(queryInterface, Sequelize) {
  await queryInterface.addColumn('projects', 'parent_project_id', {
    type: Sequelize.BIGINT.UNSIGNED,
    allowNull: true,
  });
  await queryInterface.addConstraint('projects', {
    fields: ['parent_project_id'],
    type: 'foreign key',
    name: 'fk_projects_parent',
    references: { table: 'projects', field: 'id' },
    onDelete: 'RESTRICT',
    onUpdate: 'RESTRICT',
  });
  // The sub-projects of one project.
  await queryInterface.addIndex('projects', ['parent_project_id'], { name: 'ix_projects_parent' });
}

/** @param {import('sequelize').QueryInterface} queryInterface */
export async function down(queryInterface) {
  await queryInterface.removeConstraint('projects', 'fk_projects_parent');
  await queryInterface.removeIndex('projects', 'ix_projects_parent');
  await queryInterface.removeColumn('projects', 'parent_project_id');
}
