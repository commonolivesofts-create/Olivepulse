/** Stage 4E: the Admin-only permission to recalculate saved past days (D-73). Idempotent. */
import { STAGE_4E_MODULES, permissionKeys } from '../accessCatalog.js';
import { removePermissions, seedCatalog } from '../seedCatalog.js';

/** @param {import('sequelize').QueryInterface} queryInterface */
export async function up(queryInterface) {
  const db = queryInterface.sequelize;
  await db.transaction((transaction) => seedCatalog(db, STAGE_4E_MODULES, {}, transaction));
}

/** @param {import('sequelize').QueryInterface} queryInterface */
export async function down(queryInterface) {
  const db = queryInterface.sequelize;
  await db.transaction((transaction) => removePermissions(db, permissionKeys(STAGE_4E_MODULES), transaction));
}
