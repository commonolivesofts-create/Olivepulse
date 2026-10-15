/**
 * Seeds the company-wide daily-reporting default (employees with override INHERIT follow it).
 * The Admin can change it in Stage 4 settings; an existing value is never overwritten.
 */
const DEFAULTS = [['daily_reporting.default_required', true]];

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
