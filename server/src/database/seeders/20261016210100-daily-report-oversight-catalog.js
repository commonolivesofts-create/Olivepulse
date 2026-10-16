/** Stage 4B: reading others' reports, the compliance monitor and Admin corrections (idempotent). */
import { STAGE_4B_MODULES, STAGE_4B_ROLE_GRANTS, permissionKeys } from '../accessCatalog.js';
import { removePermissions, seedCatalog } from '../seedCatalog.js';

/** @param {import('sequelize').QueryInterface} queryInterface */
export async function up(queryInterface) {
  const db = queryInterface.sequelize;
  await db.transaction((transaction) => seedCatalog(db, STAGE_4B_MODULES, STAGE_4B_ROLE_GRANTS, transaction));
}

/** @param {import('sequelize').QueryInterface} queryInterface */
export async function down(queryInterface) {
  const db = queryInterface.sequelize;
  await db.transaction((transaction) => removePermissions(db, permissionKeys(STAGE_4B_MODULES), transaction));
}
