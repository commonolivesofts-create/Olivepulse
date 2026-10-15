/** users: one login identity per employee (1–1). Emails are stored lower-case. */
const TABLE_OPTIONS = { engine: 'InnoDB', charset: 'utf8mb4', collate: 'utf8mb4_unicode_ci' };

/** @param {import('sequelize').QueryInterface} queryInterface @param {typeof import('sequelize')} Sequelize */
export async function up(queryInterface, Sequelize) {
  await queryInterface.createTable(
    'users',
    {
      id: { type: Sequelize.BIGINT.UNSIGNED, autoIncrement: true, primaryKey: true },
      employee_id: {
        type: Sequelize.BIGINT.UNSIGNED,
        allowNull: false,
        unique: 'uq_users_employee_id',
        references: { model: 'employees', key: 'id' },
        onDelete: 'RESTRICT',
        onUpdate: 'RESTRICT',
      },
      email: { type: Sequelize.STRING(254), allowNull: false, unique: 'uq_users_email' },
      // NULL until the person activates their account and chooses a password.
      password_hash: { type: Sequelize.STRING(255), allowNull: true },
      status: { type: Sequelize.STRING(20), allowNull: false, defaultValue: 'INVITED' },
      email_verified_at: { type: Sequelize.DATE(3), allowNull: true },
      password_changed_at: { type: Sequelize.DATE(3), allowNull: true },
      last_login_at: { type: Sequelize.DATE(3), allowNull: true },
      created_at: {
        type: Sequelize.DATE(3),
        allowNull: false,
        defaultValue: Sequelize.literal('CURRENT_TIMESTAMP(3)'),
      },
      updated_at: {
        type: Sequelize.DATE(3),
        allowNull: false,
        defaultValue: Sequelize.literal('CURRENT_TIMESTAMP(3)'),
      },
    },
    TABLE_OPTIONS,
  );

  await queryInterface.sequelize.query(
    "ALTER TABLE users ADD CONSTRAINT chk_users_status CHECK (status IN ('INVITED', 'ACTIVE', 'DISABLED'))",
  );
}

/** @param {import('sequelize').QueryInterface} queryInterface */
export async function down(queryInterface) {
  await queryInterface.dropTable('users');
}
