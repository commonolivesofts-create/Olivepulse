/**
 * Stage 5D-1: user_mfa (blueprint table 36, approved 2026-10-17, decision D-90) — optional authenticator-app
 * two-step sign-in for Admins. One row per user; the secret is stored only encrypted (MFA_SECRET_KEY) and the
 * recovery codes only hashed.
 */
const TABLE_OPTIONS = { engine: 'InnoDB', charset: 'utf8mb4', collate: 'utf8mb4_unicode_ci' };

/** @param {import('sequelize').QueryInterface} queryInterface @param {typeof import('sequelize')} Sequelize */
export async function up(queryInterface, Sequelize) {
  const now = () => ({
    type: Sequelize.DATE(3),
    allowNull: false,
    defaultValue: Sequelize.literal('CURRENT_TIMESTAMP(3)'),
  });
  await queryInterface.createTable(
    'user_mfa',
    {
      user_id: {
        type: Sequelize.BIGINT.UNSIGNED,
        primaryKey: true,
        references: { model: 'users', key: 'id' },
        onDelete: 'RESTRICT',
        onUpdate: 'RESTRICT',
      },
      secret_encrypted: { type: Sequelize.TEXT, allowNull: false },
      // Empty while set-up is started but not yet confirmed with a first correct code.
      enabled_at: { type: Sequelize.DATE(3), allowNull: true },
      // The 30-second step of the last accepted code: the same code cannot be used twice.
      last_used_step: { type: Sequelize.BIGINT.UNSIGNED, allowNull: true },
      // [{ hash, usedAt }] — hashes only, never the codes themselves.
      recovery_codes_json: { type: Sequelize.JSON, allowNull: false },
      created_at: now(),
      updated_at: now(),
    },
    TABLE_OPTIONS,
  );
}

/** @param {import('sequelize').QueryInterface} queryInterface */
export async function down(queryInterface) {
  await queryInterface.dropTable('user_mfa');
}
