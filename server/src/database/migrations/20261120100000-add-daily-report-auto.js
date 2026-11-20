/**
 * Auto-fill and auto-submit of daily reports (decisions D-142 … D-147):
 *   daily_reports.submit_source       — MANUAL (the employee pressed Submit) or AUTO (the worker submitted at the cutoff);
 *   daily_reports.auto_filled_at      — when the worker filled the report from the employee's tasks (once per report);
 *   daily_report_entries.source       — AUTO (added by the auto-fill and not changed since) or MANUAL.
 * Plain VARCHAR + CHECK, like the other status columns: works the same on MariaDB 10.4 and MySQL 8.
 */
/** @param {import('sequelize').QueryInterface} queryInterface @param {typeof import('sequelize')} Sequelize */
export async function up(queryInterface, Sequelize) {
  await queryInterface.addColumn('daily_reports', 'submit_source', {
    type: Sequelize.STRING(10),
    allowNull: false,
    defaultValue: 'MANUAL',
  });
  await queryInterface.addColumn('daily_reports', 'auto_filled_at', { type: Sequelize.DATE(3), allowNull: true });
  await queryInterface.addColumn('daily_report_entries', 'source', {
    type: Sequelize.STRING(10),
    allowNull: false,
    defaultValue: 'MANUAL',
  });
  await queryInterface.sequelize.query(
    "ALTER TABLE daily_reports ADD CONSTRAINT chk_daily_reports_submit_source CHECK (submit_source IN ('MANUAL', 'AUTO'))",
  );
  await queryInterface.sequelize.query(
    "ALTER TABLE daily_report_entries ADD CONSTRAINT chk_daily_report_entries_source CHECK (source IN ('MANUAL', 'AUTO'))",
  );
}

/** @param {import('sequelize').QueryInterface} queryInterface */
export async function down(queryInterface) {
  await queryInterface.sequelize.query(
    'ALTER TABLE daily_report_entries DROP CONSTRAINT chk_daily_report_entries_source',
  );
  await queryInterface.sequelize.query('ALTER TABLE daily_reports DROP CONSTRAINT chk_daily_reports_submit_source');
  await queryInterface.removeColumn('daily_report_entries', 'source');
  await queryInterface.removeColumn('daily_reports', 'auto_filled_at');
  await queryInterface.removeColumn('daily_reports', 'submit_source');
}
