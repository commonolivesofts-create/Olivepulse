/**
 * Stage 4A: reporting policy defaults (decision D-46). An existing value is never overwritten.
 * The cutoff time starts empty: nothing is built into the code; the Admin chooses it (D-2).
 */
const DEFAULTS = [
  ['daily_reporting.cutoff_time', null],
  ['daily_reporting.grace_minutes', 0],
  ['daily_reporting.edit_window_working_days', 1],
  ['daily_reporting.require_minutes', false],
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
