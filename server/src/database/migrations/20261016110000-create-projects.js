/**
 * Stage 3A: projects and project_members (blueprint tables 14 and 15).
 * Unique keys use addConstraint (Sequelize ignores `unique: 'name'` inside createTable on MySQL/MariaDB).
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
  const now = () => ({
    type: Sequelize.DATE(3),
    allowNull: false,
    defaultValue: Sequelize.literal('CURRENT_TIMESTAMP(3)'),
  });

  await queryInterface.createTable(
    'projects',
    {
      id: { type: Sequelize.BIGINT.UNSIGNED, autoIncrement: true, primaryKey: true },
      project_code: { type: Sequelize.STRING(30), allowNull: false },
      name: { type: Sequelize.STRING(150), allowNull: false },
      description: { type: Sequelize.TEXT, allowNull: true },
      owner_employee_id: fk('employees'),
      status: { type: Sequelize.STRING(20), allowNull: false, defaultValue: 'PLANNED' },
      priority: { type: Sequelize.STRING(20), allowNull: false, defaultValue: 'MEDIUM' },
      planned_start_on: { type: Sequelize.DATEONLY, allowNull: true },
      due_on: { type: Sequelize.DATEONLY, allowNull: true },
      archived_at: { type: Sequelize.DATE(3), allowNull: true },
      created_at: now(),
      updated_at: now(),
    },
    TABLE_OPTIONS,
  );
  await queryInterface.addConstraint('projects', {
    type: 'unique',
    fields: ['project_code'],
    name: 'uq_projects_project_code',
  });
  await queryInterface.sequelize.query(
    "ALTER TABLE projects ADD CONSTRAINT chk_projects_status CHECK (status IN ('PLANNED', 'ACTIVE', 'ON_HOLD', 'COMPLETED', 'CANCELLED'))",
  );
  await queryInterface.sequelize.query(
    "ALTER TABLE projects ADD CONSTRAINT chk_projects_priority CHECK (priority IN ('LOW', 'MEDIUM', 'HIGH', 'CRITICAL'))",
  );
  await queryInterface.sequelize.query(
    'ALTER TABLE projects ADD CONSTRAINT chk_projects_dates CHECK (planned_start_on IS NULL OR due_on IS NULL OR planned_start_on <= due_on)',
  );
  await queryInterface.addIndex('projects', ['owner_employee_id'], { name: 'ix_projects_owner' });
  await queryInterface.addIndex('projects', ['archived_at', 'status'], { name: 'ix_projects_archived_status' });

  await queryInterface.createTable(
    'project_members',
    {
      project_id: { ...fk('projects'), primaryKey: true },
      employee_id: { ...fk('employees'), primaryKey: true },
      member_role: { type: Sequelize.STRING(20), allowNull: false, defaultValue: 'MEMBER' },
      joined_at: now(),
    },
    TABLE_OPTIONS,
  );
  await queryInterface.sequelize.query(
    "ALTER TABLE project_members ADD CONSTRAINT chk_project_members_role CHECK (member_role IN ('LEAD', 'MEMBER'))",
  );
  await queryInterface.addIndex('project_members', ['employee_id'], { name: 'ix_project_members_employee' });
}

/** @param {import('sequelize').QueryInterface} queryInterface */
export async function down(queryInterface) {
  await queryInterface.dropTable('project_members');
  await queryInterface.dropTable('projects');
}
