/**
 * Sessions and one-time tokens. Only SHA-256 hashes of tokens are stored, never the tokens themselves.
 * IP address and browser string are stored as keyed hashes (HMAC); device_label is a short readable
 * description such as "Chrome on Windows" for the "My sessions" page.
 */
const TABLE_OPTIONS = { engine: 'InnoDB', charset: 'utf8mb4', collate: 'utf8mb4_unicode_ci' };

/** @param {import('sequelize').QueryInterface} queryInterface @param {typeof import('sequelize')} Sequelize */
export async function up(queryInterface, Sequelize) {
  const userFk = {
    type: Sequelize.BIGINT.UNSIGNED,
    allowNull: false,
    references: { model: 'users', key: 'id' },
    onDelete: 'RESTRICT',
    onUpdate: 'RESTRICT',
  };
  const createdAt = {
    type: Sequelize.DATE(3),
    allowNull: false,
    defaultValue: Sequelize.literal('CURRENT_TIMESTAMP(3)'),
  };

  await queryInterface.createTable(
    'auth_sessions',
    {
      id: { type: Sequelize.BIGINT.UNSIGNED, autoIncrement: true, primaryKey: true },
      user_id: userFk,
      session_token_hash: { type: Sequelize.CHAR(64), allowNull: false, unique: 'uq_auth_sessions_token_hash' },
      expires_at: { type: Sequelize.DATE(3), allowNull: false },
      last_seen_at: { type: Sequelize.DATE(3), allowNull: false },
      revoked_at: { type: Sequelize.DATE(3), allowNull: true },
      revoked_reason: { type: Sequelize.STRING(40), allowNull: true },
      device_label: { type: Sequelize.STRING(100), allowNull: true },
      user_agent_hash: { type: Sequelize.CHAR(64), allowNull: true },
      ip_hash: { type: Sequelize.CHAR(64), allowNull: true },
      created_at: createdAt,
    },
    TABLE_OPTIONS,
  );
  await queryInterface.addIndex('auth_sessions', ['user_id', 'revoked_at'], { name: 'ix_auth_sessions_user_revoked' });

  for (const table of ['password_reset_tokens', 'email_verification_tokens']) {
    await queryInterface.createTable(
      table,
      {
        id: { type: Sequelize.BIGINT.UNSIGNED, autoIncrement: true, primaryKey: true },
        user_id: userFk,
        token_hash: { type: Sequelize.CHAR(64), allowNull: false, unique: `uq_${table}_token_hash` },
        expires_at: { type: Sequelize.DATE(3), allowNull: false },
        used_at: { type: Sequelize.DATE(3), allowNull: true },
        created_at: createdAt,
      },
      TABLE_OPTIONS,
    );
    await queryInterface.addIndex(table, ['user_id', 'used_at'], { name: `ix_${table}_user_used` });
  }
}

/** @param {import('sequelize').QueryInterface} queryInterface */
export async function down(queryInterface) {
  await queryInterface.dropTable('email_verification_tokens');
  await queryInterface.dropTable('password_reset_tokens');
  await queryInterface.dropTable('auth_sessions');
}
