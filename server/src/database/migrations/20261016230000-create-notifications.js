/**
 * Stage 4C: notification_rules, notifications, notification_outbox and job_executions (blueprint 28, 29, 31, 32).
 * Keys that must be unique use VARCHAR(191) so the index fits on every InnoDB row format with utf8mb4.
 */
const TABLE_OPTIONS = { engine: 'InnoDB', charset: 'utf8mb4', collate: 'utf8mb4_unicode_ci' };

/** @param {import('sequelize').QueryInterface} queryInterface @param {typeof import('sequelize')} Sequelize */
export async function up(queryInterface, Sequelize) {
  const now = () => ({
    type: Sequelize.DATE(3),
    allowNull: false,
    defaultValue: Sequelize.literal('CURRENT_TIMESTAMP(3)'),
  });
  const id = { type: Sequelize.BIGINT.UNSIGNED, autoIncrement: true, primaryKey: true };
  const unique = (table, fields, name) => queryInterface.addConstraint(table, { type: 'unique', fields, name });

  // Which reminders and alerts are on, and their timing (5.2).
  await queryInterface.createTable(
    'notification_rules',
    {
      id,
      event_code: { type: Sequelize.STRING(50), allowNull: false },
      enabled: { type: Sequelize.BOOLEAN, allowNull: false, defaultValue: true },
      lead_minutes: { type: Sequelize.INTEGER.UNSIGNED, allowNull: true },
      grace_minutes: { type: Sequelize.INTEGER.UNSIGNED, allowNull: true },
      escalation_minutes: { type: Sequelize.INTEGER.UNSIGNED, allowNull: true },
      channel_config_json: { type: Sequelize.JSON, allowNull: true },
      created_at: now(),
      updated_at: now(),
    },
    TABLE_OPTIONS,
  );
  await unique('notification_rules', ['event_code'], 'uq_notification_rules_event_code');

  // The in-app inbox. The idempotency key makes every notification happen at most once (AC-07, AC-09).
  await queryInterface.createTable(
    'notifications',
    {
      id,
      recipient_user_id: {
        type: Sequelize.BIGINT.UNSIGNED,
        allowNull: false,
        references: { model: 'users', key: 'id' },
        onDelete: 'RESTRICT',
        onUpdate: 'RESTRICT',
      },
      event_code: { type: Sequelize.STRING(50), allowNull: false },
      entity_type: { type: Sequelize.STRING(30), allowNull: true },
      entity_id: { type: Sequelize.STRING(64), allowNull: true },
      title: { type: Sequelize.STRING(200), allowNull: false },
      body: { type: Sequelize.STRING(1000), allowNull: true },
      read_at: { type: Sequelize.DATE(3), allowNull: true },
      idempotency_key: { type: Sequelize.STRING(191), allowNull: false },
      created_at: now(),
    },
    TABLE_OPTIONS,
  );
  await unique('notifications', ['idempotency_key'], 'uq_notifications_idempotency_key');
  await queryInterface.addIndex('notifications', ['recipient_user_id', 'read_at', 'created_at'], {
    name: 'ix_notifications_inbox',
  });

  // Events written in the same transaction as the business change, sent later by the worker (risk R-10).
  await queryInterface.createTable(
    'notification_outbox',
    {
      id,
      event_type: { type: Sequelize.STRING(50), allowNull: false },
      aggregate_type: { type: Sequelize.STRING(30), allowNull: false },
      aggregate_id: { type: Sequelize.BIGINT.UNSIGNED, allowNull: false },
      event_payload_json: { type: Sequelize.JSON, allowNull: false },
      event_key: { type: Sequelize.STRING(191), allowNull: false },
      available_at: now(),
      dispatched_at: { type: Sequelize.DATE(3), allowNull: true },
      created_at: now(),
    },
    TABLE_OPTIONS,
  );
  await unique('notification_outbox', ['event_key'], 'uq_notification_outbox_event_key');
  await queryInterface.addIndex('notification_outbox', ['dispatched_at', 'available_at'], {
    name: 'ix_notification_outbox_pending',
  });

  // One row per scheduled run: the unique logical key stops two workers doing the same run (NOT-001).
  await queryInterface.createTable(
    'job_executions',
    {
      id,
      job_code: { type: Sequelize.STRING(50), allowNull: false },
      logical_key: { type: Sequelize.STRING(191), allowNull: false },
      scheduled_for: { type: Sequelize.DATE(3), allowNull: false },
      started_at: { type: Sequelize.DATE(3), allowNull: true },
      finished_at: { type: Sequelize.DATE(3), allowNull: true },
      status: { type: Sequelize.STRING(20), allowNull: false, defaultValue: 'RUNNING' },
      detail_json: { type: Sequelize.JSON, allowNull: true },
      created_at: now(),
    },
    TABLE_OPTIONS,
  );
  await unique('job_executions', ['logical_key'], 'uq_job_executions_logical_key');
  await queryInterface.sequelize.query(
    "ALTER TABLE job_executions ADD CONSTRAINT chk_job_executions_status CHECK (status IN ('RUNNING', 'SUCCEEDED', 'FAILED'))",
  );
  await queryInterface.addIndex('job_executions', ['job_code', 'scheduled_for'], { name: 'ix_job_executions_job' });
}

/** @param {import('sequelize').QueryInterface} queryInterface */
export async function down(queryInterface) {
  for (const table of ['job_executions', 'notification_outbox', 'notifications', 'notification_rules']) {
    await queryInterface.dropTable(table);
  }
}
