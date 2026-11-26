/** Stage 13B — alert permissions and the "operational alert" notification rule. */
import { STAGE_13B_MODULES, STAGE_13B_ROLE_GRANTS, permissionKeys } from '../accessCatalog.js';
import { removePermissions, seedCatalog } from '../seedCatalog.js';

/** @param {import('sequelize').QueryInterface} queryInterface */
export async function up(queryInterface) {
  const db = queryInterface.sequelize;
  await db.transaction(async (transaction) => {
    await seedCatalog(db, STAGE_13B_MODULES, STAGE_13B_ROLE_GRANTS, transaction);
    await db.query(
      `INSERT INTO notification_rules (event_code, enabled, channel_config_json)
       VALUES ('OPERATIONAL_ALERT', TRUE, :config) ON DUPLICATE KEY UPDATE event_code = event_code`,
      { replacements: { config: JSON.stringify({ inApp: true, email: true }) }, transaction },
    );
  });
}

/** @param {import('sequelize').QueryInterface} queryInterface */
export async function down(queryInterface) {
  const db = queryInterface.sequelize;
  await db.transaction(async (transaction) => {
    await db.query("DELETE FROM notification_rules WHERE event_code = 'OPERATIONAL_ALERT'", { transaction });
    await removePermissions(db, permissionKeys(STAGE_13B_MODULES), transaction);
    await db.query(
      `DELETE res FROM resources res LEFT JOIN permissions p ON p.resource_id = res.id
       WHERE res.code = 'alerts' AND p.id IS NULL`,
      { transaction },
    );
  });
}
