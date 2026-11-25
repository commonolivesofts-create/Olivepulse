/**
 * Stage 7E — Excel attendance import (blueprint tables 51 and 52, approved 2026-11-25).
 *   attendance_import_batches  one uploaded file: who, why, counts, approval
 *   attendance_import_rows     every row of the file with its check result; kept for correction and audit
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
  const id = () => ({ type: Sequelize.BIGINT.UNSIGNED, autoIncrement: true, primaryKey: true });
  const fk = (table, allowNull = false) => ({
    type: Sequelize.BIGINT.UNSIGNED,
    allowNull,
    references: { model: table, key: 'id' },
    onDelete: 'RESTRICT',
    onUpdate: 'RESTRICT',
  });
  const count = () => ({ type: Sequelize.INTEGER.UNSIGNED, allowNull: false, defaultValue: 0 });

  await queryInterface.createTable(
    'attendance_import_batches',
    {
      id: id(),
      entity_id: fk('entities'),
      uploaded_by_user_id: fk('users'),
      original_name: { type: Sequelize.STRING(255), allowNull: false },
      status: { type: Sequelize.STRING(20), allowNull: false },
      upload_reason: { type: Sequelize.STRING(500), allowNull: false },
      total_rows: count(),
      valid_rows: count(),
      invalid_rows: count(),
      duplicate_rows: count(),
      conflict_rows: count(),
      decided_by_user_id: fk('users', true),
      decided_at: { type: Sequelize.DATE(3), allowNull: true },
      decision_remark: { type: Sequelize.STRING(500), allowNull: true },
      created_at: now(),
      updated_at: now(),
    },
    TABLE_OPTIONS,
  );
  await queryInterface.addIndex('attendance_import_batches', ['entity_id', 'created_at'], {
    name: 'idx_attendance_imports_entity',
  });
  await q(
    `ALTER TABLE attendance_import_batches ADD CONSTRAINT chk_attendance_imports_status
     CHECK (status IN ('VALIDATED', 'SUBMITTED', 'APPROVED', 'REJECTED', 'APPLIED'))`,
  );

  await queryInterface.createTable(
    'attendance_import_rows',
    {
      id: id(),
      batch_id: fk('attendance_import_batches'),
      row_no: { type: Sequelize.INTEGER.UNSIGNED, allowNull: false },
      employee_code: { type: Sequelize.STRING(30), allowNull: false },
      employee_id: fk('employees', true),
      attendance_date: { type: Sequelize.DATEONLY, allowNull: true },
      in_at: { type: Sequelize.DATE(3), allowNull: true },
      out_at: { type: Sequelize.DATE(3), allowNull: true },
      reason: { type: Sequelize.STRING(500), allowNull: true },
      result: { type: Sequelize.STRING(20), allowNull: false },
      error_message: { type: Sequelize.STRING(500), allowNull: true },
    },
    TABLE_OPTIONS,
  );
  await queryInterface.addConstraint('attendance_import_rows', {
    type: 'unique',
    fields: ['batch_id', 'row_no'],
    name: 'uq_attendance_import_rows_row',
  });
  await q(
    `ALTER TABLE attendance_import_rows ADD CONSTRAINT chk_attendance_import_rows_result
     CHECK (result IN ('VALID', 'INVALID', 'DUPLICATE', 'CONFLICT', 'APPLIED', 'FAILED'))`,
  );
  // attendance_punches.import_row_id (7D) now gets its foreign key.
  await queryInterface.addConstraint('attendance_punches', {
    type: 'foreign key',
    fields: ['import_row_id'],
    name: 'fk_attendance_punches_import_row',
    references: { table: 'attendance_import_rows', field: 'id' },
    onDelete: 'RESTRICT',
    onUpdate: 'RESTRICT',
  });
}

/** @param {import('sequelize').QueryInterface} queryInterface */
export async function down(queryInterface) {
  await queryInterface.removeConstraint('attendance_punches', 'fk_attendance_punches_import_row');
  await queryInterface.dropTable('attendance_import_rows');
  await queryInterface.dropTable('attendance_import_batches');
}
