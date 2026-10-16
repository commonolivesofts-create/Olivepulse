/** Stage 4C: notification permissions and the default reminder rules (idempotent: existing rules are kept). */
import { STAGE_4C_MODULES, STAGE_4C_ROLE_GRANTS } from '../accessCatalog.js';
import { NOTIFICATION_EVENTS } from '../models/notifications.js';
import { removeCatalog, seedCatalog } from '../seedCatalog.js';

/** @param {import('sequelize').QueryInterface} queryInterface */
export async function up(queryInterface) {
  const db = queryInterface.sequelize;
  await db.transaction(async (transaction) => {
    await seedCatalog(db, STAGE_4C_MODULES, STAGE_4C_ROLE_GRANTS, transaction);
    for (const rule of NOTIFICATION_EVENTS) {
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
  const db = queryInterface.sequelize;
  await db.transaction(async (transaction) => {
    await db.query('DELETE FROM notification_rules', { transaction });
    await removeCatalog(db, STAGE_4C_MODULES, transaction);
  });
}
