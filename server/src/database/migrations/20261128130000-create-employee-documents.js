/**
 * Stage 11C — employee documents (blueprint table 100, approved 2026-11-26): a document centre per employee with
 * document type, issue / expiry dates, visibility, review of self-uploads and versions (rows 35, 36).
 */
const TABLE_OPTIONS = { engine: 'InnoDB', charset: 'utf8mb4', collate: 'utf8mb4_unicode_ci' };

/** @param {import('sequelize').QueryInterface} queryInterface @param {typeof import('sequelize')} Sequelize */
export async function up(queryInterface, Sequelize) {
  const q = (sql) => queryInterface.sequelize.query(sql);
  const fk = (table, allowNull = false) => ({
    type: Sequelize.BIGINT.UNSIGNED,
    allowNull,
    references: { model: table, key: 'id' },
    onDelete: 'RESTRICT',
    onUpdate: 'RESTRICT',
  });

  await queryInterface.createTable(
    'employee_documents',
    {
      id: { type: Sequelize.BIGINT.UNSIGNED, autoIncrement: true, primaryKey: true },
      employee_id: fk('employees'),
      document_type_id: fk('document_types'),
      title: { type: Sequelize.STRING(150), allowNull: true },
      issue_date: { type: Sequelize.DATEONLY, allowNull: true },
      expiry_date: { type: Sequelize.DATEONLY, allowNull: true },
      visibility: { type: Sequelize.STRING(10), allowNull: false },
      review_status: { type: Sequelize.STRING(10), allowNull: false },
      replaces_document_id: fk('employee_documents', true),
      storage_key: { type: Sequelize.STRING(100), allowNull: false, unique: true },
      original_name: { type: Sequelize.STRING(255), allowNull: false },
      mime_type: { type: Sequelize.STRING(100), allowNull: false },
      byte_size: { type: Sequelize.INTEGER.UNSIGNED, allowNull: false },
      checksum: { type: Sequelize.CHAR(64), allowNull: false },
      uploaded_by_user_id: fk('users'),
      created_at: {
        type: Sequelize.DATE(3),
        allowNull: false,
        defaultValue: Sequelize.literal('CURRENT_TIMESTAMP(3)'),
      },
      deleted_at: { type: Sequelize.DATE(3), allowNull: true },
      deleted_by_user_id: fk('users', true),
    },
    TABLE_OPTIONS,
  );
  await queryInterface.addIndex('employee_documents', ['employee_id', 'document_type_id'], {
    name: 'idx_employee_documents_employee',
  });
  await queryInterface.addIndex('employee_documents', ['expiry_date'], { name: 'idx_employee_documents_expiry' });
  await q(
    "ALTER TABLE employee_documents ADD CONSTRAINT chk_employee_documents_visibility CHECK (visibility IN ('HR_ONLY', 'EMPLOYEE'))",
  );
  await q(
    "ALTER TABLE employee_documents ADD CONSTRAINT chk_employee_documents_review CHECK (review_status IN ('APPROVED', 'PENDING', 'REJECTED'))",
  );
  await q(
    'ALTER TABLE employee_documents ADD CONSTRAINT chk_employee_documents_dates CHECK (expiry_date IS NULL OR issue_date IS NULL OR expiry_date >= issue_date)',
  );
}

/** @param {import('sequelize').QueryInterface} queryInterface */
export async function down(queryInterface) {
  await queryInterface.dropTable('employee_documents');
}
