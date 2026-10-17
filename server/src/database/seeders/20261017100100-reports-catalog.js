/** Stage 5A: report and export permissions (D-75). Idempotent. */
import { STAGE_5A_MODULES, STAGE_5A_ROLE_GRANTS } from '../accessCatalog.js';
import { removeCatalog, seedCatalog } from '../seedCatalog.js';

/** @param {import('sequelize').QueryInterface} queryInterface */
export async function up(queryInterface) {
  const db = queryInterface.sequelize;
  await db.transaction((transaction) => seedCatalog(db, STAGE_5A_MODULES, STAGE_5A_ROLE_GRANTS, transaction));
}

/** @param {import('sequelize').QueryInterface} queryInterface */
export async function down(queryInterface) {
  const db = queryInterface.sequelize;
  await db.transaction((transaction) => removeCatalog(db, STAGE_5A_MODULES, transaction));
}
