/** Stage 3A: projects module, its permissions and default grants (idempotent). */
import { STAGE_3A_MODULES, STAGE_3A_ROLE_GRANTS } from '../accessCatalog.js';
import { removeCatalog, seedCatalog } from '../seedCatalog.js';

/** @param {import('sequelize').QueryInterface} queryInterface */
export async function up(queryInterface) {
  const db = queryInterface.sequelize;
  await db.transaction((transaction) => seedCatalog(db, STAGE_3A_MODULES, STAGE_3A_ROLE_GRANTS, transaction));
}

/** @param {import('sequelize').QueryInterface} queryInterface */
export async function down(queryInterface) {
  const db = queryInterface.sequelize;
  await db.transaction((transaction) => removeCatalog(db, STAGE_3A_MODULES, transaction));
}
