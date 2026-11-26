/**
 * Stage 12B — HR requests (blueprint tables 107–109, approved 2026-11-26):
 *   hr_requests             one request with its reference number, dates, type-specific details and status (row 122)
 *   hr_request_actions      append-only history: submitted, each approval or rejection, cancelled, applied (row 129)
 *   hr_request_attachments  files attached to a request (like leave_request_attachments)
 */
const TABLE_OPTIONS = { engine: 'InnoDB', charset: 'utf8mb4', collate: 'utf8mb4_unicode_ci' };

/** @param {import('sequelize').QueryInterface} queryInterface @param {typeof import('sequelize')} Sequelize */
export async function up(queryInterface, Sequelize) {
  const q = (sql) => queryInterface.sequelize.query(sql);
  const now = () => ({
    type: Sequelize.DATE(3),
    allowNull: false,
    defaultValue: Sequelize.literal('CURRENT_TIMESTAMP(3)'),
  });
  const fk = (table, allowNull = false) => ({
    type: Sequelize.BIGINT.UNSIGNED,
    allowNull,
    references: { model: table, key: 'id' },
    onDelete: 'RESTRICT',
    onUpdate: 'RESTRICT',
  });

  await queryInterface.createTable(
    'hr_requests',
    {
      id: { type: Sequelize.BIGINT.UNSIGNED, autoIncrement: true, primaryKey: true },
      request_no: { type: Sequelize.STRING(20), allowNull: false, unique: true },
      entity_id: fk('entities'),
      employee_id: fk('employees'),
      request_type_id: fk('request_types'),
      from_date: { type: Sequelize.DATEONLY, allowNull: false },
      to_date: { type: Sequelize.DATEONLY, allowNull: false },
      details_json: { type: Sequelize.JSON, allowNull: true },
      reason: { type: Sequelize.STRING(1000), allowNull: false },
      status: { type: Sequelize.STRING(20), allowNull: false, defaultValue: 'PENDING' },
      current_step: { type: Sequelize.TINYINT.UNSIGNED, allowNull: false, defaultValue: 1 },
      applied_at: { type: Sequelize.DATE(3), allowNull: true },
      apply_result_json: { type: Sequelize.JSON, allowNull: true },
      submitted_by_user_id: fk('users'),
      created_at: now(),
      updated_at: now(),
    },
    TABLE_OPTIONS,
  );
  await queryInterface.addIndex('hr_requests', ['employee_id', 'from_date'], { name: 'idx_hr_requests_employee' });
  await queryInterface.addIndex('hr_requests', ['status', 'entity_id'], { name: 'idx_hr_requests_status' });
  await q(
    "ALTER TABLE hr_requests ADD CONSTRAINT chk_hr_requests_status CHECK (status IN ('PENDING', 'APPROVED', 'REJECTED', 'CANCELLED'))",
  );
  await q('ALTER TABLE hr_requests ADD CONSTRAINT chk_hr_requests_dates CHECK (to_date >= from_date)');

  await queryInterface.createTable(
    'hr_request_actions',
    {
      id: { type: Sequelize.BIGINT.UNSIGNED, autoIncrement: true, primaryKey: true },
      request_id: fk('hr_requests'),
      step_order: { type: Sequelize.TINYINT.UNSIGNED, allowNull: true },
      action: { type: Sequelize.STRING(20), allowNull: false },
      actor_user_id: fk('users', true),
      on_behalf_of_employee_id: fk('employees', true),
      remark: { type: Sequelize.STRING(1000), allowNull: true },
      created_at: now(),
    },
    TABLE_OPTIONS,
  );
  await queryInterface.addIndex('hr_request_actions', ['request_id'], { name: 'idx_hr_request_actions_request' });
  await q(
    "ALTER TABLE hr_request_actions ADD CONSTRAINT chk_hr_request_actions_action CHECK (action IN ('SUBMITTED', 'APPROVED', 'REJECTED', 'CANCELLED', 'APPLIED', 'APPLY_FAILED'))",
  );

  await queryInterface.createTable(
    'hr_request_attachments',
    {
      id: { type: Sequelize.BIGINT.UNSIGNED, autoIncrement: true, primaryKey: true },
      request_id: fk('hr_requests'),
      uploaded_by_user_id: fk('users'),
      storage_key: { type: Sequelize.STRING(100), allowNull: false, unique: true },
      original_name: { type: Sequelize.STRING(255), allowNull: false },
      mime_type: { type: Sequelize.STRING(100), allowNull: false },
      byte_size: { type: Sequelize.INTEGER.UNSIGNED, allowNull: false },
      checksum: { type: Sequelize.CHAR(64), allowNull: false },
      created_at: now(),
      deleted_at: { type: Sequelize.DATE(3), allowNull: true },
      deleted_by_user_id: fk('users', true),
    },
    TABLE_OPTIONS,
  );
  await queryInterface.addIndex('hr_request_attachments', ['request_id'], { name: 'idx_hr_request_attachments_request' });
}

/** @param {import('sequelize').QueryInterface} queryInterface */
export async function down(queryInterface) {
  await queryInterface.dropTable('hr_request_attachments');
  await queryInterface.dropTable('hr_request_actions');
  await queryInterface.dropTable('hr_requests');
}
