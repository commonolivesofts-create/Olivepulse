/**
 * Access control: roles (with their data scope), user_roles, modules, resources, permissions, role_permissions.
 * A permission key is "<resource.code>.<action_code>", e.g. "employees.view".
 */
const TABLE_OPTIONS = { engine: 'InnoDB', charset: 'utf8mb4', collate: 'utf8mb4_unicode_ci' };

/** @param {import('sequelize').QueryInterface} queryInterface @param {typeof import('sequelize')} Sequelize */
export async function up(queryInterface, Sequelize) {
  const timestamps = {
    created_at: { type: Sequelize.DATE(3), allowNull: false, defaultValue: Sequelize.literal('CURRENT_TIMESTAMP(3)') },
    updated_at: { type: Sequelize.DATE(3), allowNull: false, defaultValue: Sequelize.literal('CURRENT_TIMESTAMP(3)') },
  };
  const fk = (table) => ({
    type: Sequelize.BIGINT.UNSIGNED,
    allowNull: false,
    references: { model: table, key: 'id' },
    onDelete: 'RESTRICT',
    onUpdate: 'RESTRICT',
  });

  await queryInterface.createTable(
    'roles',
    {
      id: { type: Sequelize.BIGINT.UNSIGNED, autoIncrement: true, primaryKey: true },
      code: { type: Sequelize.STRING(30), allowNull: false, unique: 'uq_roles_code' },
      name: { type: Sequelize.STRING(100), allowNull: false },
      data_scope: { type: Sequelize.STRING(30), allowNull: false },
      is_system: { type: Sequelize.BOOLEAN, allowNull: false, defaultValue: false },
      ...timestamps,
    },
    TABLE_OPTIONS,
  );
  await queryInterface.sequelize.query(
    "ALTER TABLE roles ADD CONSTRAINT chk_roles_data_scope CHECK (data_scope IN ('ALL', 'SELF_AND_DESCENDANTS', 'SELF'))",
  );

  await queryInterface.createTable(
    'user_roles',
    {
      user_id: { ...fk('users'), primaryKey: true },
      role_id: { ...fk('roles'), primaryKey: true },
      created_at: timestamps.created_at,
    },
    TABLE_OPTIONS,
  );
  await queryInterface.addIndex('user_roles', ['role_id'], { name: 'ix_user_roles_role' });

  await queryInterface.createTable(
    'modules',
    {
      id: { type: Sequelize.BIGINT.UNSIGNED, autoIncrement: true, primaryKey: true },
      code: { type: Sequelize.STRING(50), allowNull: false, unique: 'uq_modules_code' },
      title: { type: Sequelize.STRING(100), allowNull: false },
      sort_order: { type: Sequelize.INTEGER, allowNull: false, defaultValue: 0 },
      active: { type: Sequelize.BOOLEAN, allowNull: false, defaultValue: true },
      ...timestamps,
    },
    TABLE_OPTIONS,
  );

  await queryInterface.createTable(
    'resources',
    {
      id: { type: Sequelize.BIGINT.UNSIGNED, autoIncrement: true, primaryKey: true },
      module_id: fk('modules'),
      parent_resource_id: { ...fk('resources'), allowNull: true },
      code: { type: Sequelize.STRING(80), allowNull: false, unique: 'uq_resources_code' },
      type: { type: Sequelize.STRING(20), allowNull: false },
      label: { type: Sequelize.STRING(150), allowNull: false },
      active: { type: Sequelize.BOOLEAN, allowNull: false, defaultValue: true },
      ...timestamps,
    },
    TABLE_OPTIONS,
  );
  await queryInterface.sequelize.query(
    "ALTER TABLE resources ADD CONSTRAINT chk_resources_type CHECK (type IN ('PAGE', 'FORM', 'WIDGET', 'REPORT', 'API', 'ACTION'))",
  );

  await queryInterface.createTable(
    'permissions',
    {
      id: { type: Sequelize.BIGINT.UNSIGNED, autoIncrement: true, primaryKey: true },
      resource_id: fk('resources'),
      action_code: { type: Sequelize.STRING(40), allowNull: false },
      description: { type: Sequelize.STRING(255), allowNull: true },
      ...timestamps,
    },
    TABLE_OPTIONS,
  );
  await queryInterface.addConstraint('permissions', {
    type: 'unique',
    fields: ['resource_id', 'action_code'],
    name: 'uq_permissions_resource_action',
  });

  await queryInterface.createTable(
    'role_permissions',
    {
      role_id: { ...fk('roles'), primaryKey: true },
      permission_id: { ...fk('permissions'), primaryKey: true },
      created_at: timestamps.created_at,
    },
    TABLE_OPTIONS,
  );
  await queryInterface.addIndex('role_permissions', ['permission_id'], { name: 'ix_role_permissions_permission' });
}

/** @param {import('sequelize').QueryInterface} queryInterface */
export async function down(queryInterface) {
  await queryInterface.dropTable('role_permissions');
  await queryInterface.dropTable('permissions');
  await queryInterface.dropTable('resources');
  await queryInterface.dropTable('modules');
  await queryInterface.dropTable('user_roles');
  await queryInterface.dropTable('roles');
}
