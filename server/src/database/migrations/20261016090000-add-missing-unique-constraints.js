/**
 * Adds the unique constraints from the approved blueprint that the Stage 2A migrations did not create.
 * Those migrations wrote `unique: 'uq_name'` inside createTable(); Sequelize's queryInterface ignores that form
 * on MySQL/MariaDB, so the columns were left without a unique index. addConstraint() works on both databases.
 * Before running on a database with data, check for duplicates (see docs/database/migrations.md).
 */
const CONSTRAINTS = [
  ['employees', ['employee_code'], 'uq_employees_employee_code'],
  ['users', ['employee_id'], 'uq_users_employee_id'],
  ['users', ['email'], 'uq_users_email'],
  ['roles', ['code'], 'uq_roles_code'],
  ['modules', ['code'], 'uq_modules_code'],
  ['resources', ['code'], 'uq_resources_code'],
  ['auth_sessions', ['session_token_hash'], 'uq_auth_sessions_token_hash'],
  ['password_reset_tokens', ['token_hash'], 'uq_password_reset_tokens_token_hash'],
  ['email_verification_tokens', ['token_hash'], 'uq_email_verification_tokens_token_hash'],
];

/** @param {import('sequelize').QueryInterface} queryInterface */
export async function up(queryInterface) {
  for (const [table, fields, name] of CONSTRAINTS) {
    await queryInterface.addConstraint(table, { type: 'unique', fields, name });
  }
}

/** @param {import('sequelize').QueryInterface} queryInterface */
export async function down(queryInterface) {
  for (const [table, fields, name] of [...CONSTRAINTS].reverse()) {
    if (name === 'uq_users_employee_id') {
      // The users → employees foreign key now uses this index; give it a plain one before removing the unique one.
      await queryInterface.addIndex(table, fields, { name: 'ix_users_employee_id' });
    }
    await queryInterface.removeConstraint(table, name);
  }
}
