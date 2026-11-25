/**
 * Auto-fill and auto-submit settings (D-142). An existing value is never overwritten.
 * The auto-fill time is a default the Admin can change; nothing runs while no cutoff time is set (D-2).
 */
const DEFAULTS = [
  ['daily_reporting.autofill_time', '19:30'],
  ['daily_reporting.auto_submit_enabled', true],
  ['daily_reporting.workday_minutes', 480],
];

/** @param {import('sequelize').QueryInterface} queryInterface */
export async function up(queryInterface) {
  for (const [key, value] of DEFAULTS) {
    await queryInterface.sequelize.query(
      `INSERT INTO system_settings (setting_key, value_json) VALUES (?, ?)
       ON DUPLICATE KEY UPDATE setting_key = setting_key`,
      { replacements: [key, JSON.stringify(value)] },
    );
  }
}

/** @param {import('sequelize').QueryInterface} queryInterface */
export async function down(queryInterface) {
  await queryInterface.sequelize.query('DELETE FROM system_settings WHERE setting_key IN (?)', {
    replacements: [DEFAULTS.map(([key]) => key)],
  });
}
