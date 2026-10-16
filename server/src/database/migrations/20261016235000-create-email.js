/**
 * Stage 4D: email_settings and notification_deliveries (blueprint 33 and 30), plus notification_preferences
 * (approved 2026-10-16 for NOT-002 personal preferences — see the blueprint).
 */
const TABLE_OPTIONS = { engine: 'InnoDB', charset: 'utf8mb4', collate: 'utf8mb4_unicode_ci' };
const DELIVERY_STATUSES = "('SENDING', 'SENT', 'FAILED', 'GAVE_UP', 'SKIPPED')";

/** @param {import('sequelize').QueryInterface} queryInterface @param {typeof import('sequelize')} Sequelize */
export async function up(queryInterface, Sequelize) {
  const now = () => ({
    type: Sequelize.DATE(3),
    allowNull: false,
    defaultValue: Sequelize.literal('CURRENT_TIMESTAMP(3)'),
  });
  const fk = (table) => ({
    type: Sequelize.BIGINT.UNSIGNED,
    allowNull: false,
    references: { model: table, key: 'id' },
    onDelete: 'RESTRICT',
    onUpdate: 'RESTRICT',
  });

  // The company's SMTP server (D-6). The password is stored only encrypted and never returned (AUTH-004).
  await queryInterface.createTable(
    'email_settings',
    {
      id: { type: Sequelize.BIGINT.UNSIGNED, autoIncrement: true, primaryKey: true },
      provider: { type: Sequelize.STRING(30), allowNull: false, defaultValue: 'SMTP' },
      from_name: { type: Sequelize.STRING(100), allowNull: false },
      from_address: { type: Sequelize.STRING(254), allowNull: false },
      host: { type: Sequelize.STRING(255), allowNull: false },
      port: { type: Sequelize.INTEGER.UNSIGNED, allowNull: false },
      username: { type: Sequelize.STRING(255), allowNull: true },
      encrypted_secret_ref: { type: Sequelize.TEXT, allowNull: true },
      tls_mode: { type: Sequelize.STRING(20), allowNull: false, defaultValue: 'STARTTLS' },
      active: { type: Sequelize.BOOLEAN, allowNull: false, defaultValue: false },
      created_at: now(),
      updated_at: now(),
    },
    TABLE_OPTIONS,
  );
  await queryInterface.sequelize.query(
    "ALTER TABLE email_settings ADD CONSTRAINT chk_email_settings_tls CHECK (tls_mode IN ('STARTTLS', 'TLS', 'NONE'))",
  );
  await queryInterface.sequelize.query(
    "ALTER TABLE email_settings ADD CONSTRAINT chk_email_settings_provider CHECK (provider IN ('SMTP'))",
  );

  // One row per email attempt (NOT-003: logged and retried with backoff).
  await queryInterface.createTable(
    'notification_deliveries',
    {
      id: { type: Sequelize.BIGINT.UNSIGNED, autoIncrement: true, primaryKey: true },
      notification_id: fk('notifications'),
      channel: { type: Sequelize.STRING(20), allowNull: false, defaultValue: 'EMAIL' },
      attempt_no: { type: Sequelize.INTEGER.UNSIGNED, allowNull: false },
      status: { type: Sequelize.STRING(20), allowNull: false },
      error_code: { type: Sequelize.STRING(100), allowNull: true },
      sent_at: { type: Sequelize.DATE(3), allowNull: true },
      attempted_at: now(),
    },
    TABLE_OPTIONS,
  );
  // A worker "claims" an attempt by inserting it: a second worker cannot send the same email twice.
  await queryInterface.addConstraint('notification_deliveries', {
    type: 'unique',
    fields: ['notification_id', 'channel', 'attempt_no'],
    name: 'uq_notification_deliveries_attempt',
  });
  await queryInterface.sequelize.query(
    `ALTER TABLE notification_deliveries ADD CONSTRAINT chk_notification_deliveries_status CHECK (status IN ${DELIVERY_STATUSES})`,
  );
  await queryInterface.sequelize.query(
    "ALTER TABLE notification_deliveries ADD CONSTRAINT chk_notification_deliveries_channel CHECK (channel IN ('EMAIL'))",
  );
  await queryInterface.addIndex('notification_deliveries', ['status', 'attempted_at'], {
    name: 'ix_notification_deliveries_status',
  });

  // Personal choices: which notifications also come by email (NOT-002). No row = the default (yes).
  await queryInterface.createTable(
    'notification_preferences',
    {
      user_id: { ...fk('users'), primaryKey: true },
      event_code: { type: Sequelize.STRING(50), allowNull: false, primaryKey: true },
      email_enabled: { type: Sequelize.BOOLEAN, allowNull: false },
      updated_at: now(),
    },
    TABLE_OPTIONS,
  );
}

/** @param {import('sequelize').QueryInterface} queryInterface */
export async function down(queryInterface) {
  await queryInterface.dropTable('notification_preferences');
  await queryInterface.dropTable('notification_deliveries');
  await queryInterface.dropTable('email_settings');
}
