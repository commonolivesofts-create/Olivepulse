/** Stage 9A — the biometric permissions (Admin-only by default). */
import { STAGE_9A_MODULES, STAGE_9A_ROLE_GRANTS, permissionKeys } from '../accessCatalog.js';
import { removePermissions, seedCatalog } from '../seedCatalog.js';

/** @param {import('sequelize').QueryInterface} queryInterface */
export async function up(queryInterface) {
  const db = queryInterface.sequelize;
  await db.transaction((transaction) => seedCatalog(db, STAGE_9A_MODULES, STAGE_9A_ROLE_GRANTS, transaction));
}

/** @param {import('sequelize').QueryInterface} queryInterface */
export async function down(queryInterface) {
  const db = queryInterface.sequelize;
  await db.transaction(async (transaction) => {
    await removePermissions(db, permissionKeys(STAGE_9A_MODULES), transaction);
    await db.query(
      `DELETE res FROM resources res LEFT JOIN permissions p ON p.resource_id = res.id
       WHERE res.code = 'biometric' AND p.id IS NULL`,
      { transaction },
    );
  });
}
