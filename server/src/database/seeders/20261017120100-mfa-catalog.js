/** Stage 5D-1: the Admin-only permission to remove someone's two-step sign-in (D-90). Idempotent. */
import { STAGE_5D_MODULES, permissionKeys } from '../accessCatalog.js';
import { removePermissions, seedCatalog } from '../seedCatalog.js';

/** @param {import('sequelize').QueryInterface} queryInterface */
export async function up(queryInterface) {
  const db = queryInterface.sequelize;
  await db.transaction((transaction) => seedCatalog(db, STAGE_5D_MODULES, {}, transaction));
}

/** @param {import('sequelize').QueryInterface} queryInterface */
export async function down(queryInterface) {
  const db = queryInterface.sequelize;
  await db.transaction((transaction) => removePermissions(db, permissionKeys(STAGE_5D_MODULES), transaction));
}
