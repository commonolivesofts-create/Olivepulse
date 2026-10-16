/** Stage 4A: daily-report and company-settings permissions with their default grants (idempotent). */
import { STAGE_4A_MODULES, STAGE_4A_ROLE_GRANTS } from '../accessCatalog.js';
import { removeCatalog, seedCatalog } from '../seedCatalog.js';

/** @param {import('sequelize').QueryInterface} queryInterface */
export async function up(queryInterface) {
  const db = queryInterface.sequelize;
  await db.transaction((transaction) => seedCatalog(db, STAGE_4A_MODULES, STAGE_4A_ROLE_GRANTS, transaction));
}

/** @param {import('sequelize').QueryInterface} queryInterface */
export async function down(queryInterface) {
  const db = queryInterface.sequelize;
  await db.transaction((transaction) => removeCatalog(db, STAGE_4A_MODULES, transaction));
}
