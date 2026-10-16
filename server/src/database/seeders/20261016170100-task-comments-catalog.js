/** Stage 3C: the tasks.comment permission and its default grants (idempotent). */
import { STAGE_3C_MODULES, STAGE_3C_ROLE_GRANTS, permissionKeys } from '../accessCatalog.js';
import { removePermissions, seedCatalog } from '../seedCatalog.js';

/** @param {import('sequelize').QueryInterface} queryInterface */
export async function up(queryInterface) {
  const db = queryInterface.sequelize;
  await db.transaction((transaction) => seedCatalog(db, STAGE_3C_MODULES, STAGE_3C_ROLE_GRANTS, transaction));
}

/** @param {import('sequelize').QueryInterface} queryInterface */
export async function down(queryInterface) {
  const db = queryInterface.sequelize;
  await db.transaction((transaction) => removePermissions(db, permissionKeys(STAGE_3C_MODULES), transaction));
}
