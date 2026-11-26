/** Stage 10E — payroll approval, lock and register permissions (Admin-only by default). No new tables. */
import { STAGE_10E_MODULES, STAGE_10E_ROLE_GRANTS, permissionKeys } from '../accessCatalog.js';
import { removePermissions, seedCatalog } from '../seedCatalog.js';

/** @param {import('sequelize').QueryInterface} queryInterface */
export async function up(queryInterface) {
  const db = queryInterface.sequelize;
  await db.transaction((transaction) => seedCatalog(db, STAGE_10E_MODULES, STAGE_10E_ROLE_GRANTS, transaction));
}

/** @param {import('sequelize').QueryInterface} queryInterface */
export async function down(queryInterface) {
  const db = queryInterface.sequelize;
  await db.transaction((transaction) => removePermissions(db, permissionKeys(STAGE_10E_MODULES), transaction));
}
