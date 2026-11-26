/** Stage 13A — the HRMS notification rules (requests and documents); existing rules are kept as they are. */
import { HRMS_NOTIFICATION_EVENTS } from '../models/notifications.js';

/** @param {import('sequelize').QueryInterface} queryInterface */
export async function up(queryInterface) {
  const db = queryInterface.sequelize;
  await db.transaction(async (transaction) => {
    for (const rule of HRMS_NOTIFICATION_EVENTS) {
      await db.query(
        `INSERT INTO notification_rules (event_code, enabled, lead_minutes, escalation_minutes, channel_config_json)
         VALUES (?, ?, ?, ?, ?) ON DUPLICATE KEY UPDATE event_code = event_code`,
        {
          transaction,
          replacements: [
            rule.eventCode,
            rule.enabled,
            rule.leadMinutes ?? null,
            rule.escalationMinutes ?? null,
            JSON.stringify(rule.channelConfig ?? { inApp: true }),
          ],
        },
      );
    }
  });
}

/** @param {import('sequelize').QueryInterface} queryInterface */
export async function down(queryInterface) {
  await queryInterface.sequelize.query('DELETE FROM notification_rules WHERE event_code IN (:codes)', {
    replacements: { codes: HRMS_NOTIFICATION_EVENTS.map((e) => e.eventCode) },
  });
}
