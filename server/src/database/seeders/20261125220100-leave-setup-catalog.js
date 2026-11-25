/** Stage 8A — leave setup and balance permissions with their default grants. No leave types are seeded (decision 2). */
import { STAGE_8A_MODULES, STAGE_8A_ROLE_GRANTS, permissionKeys } from '../accessCatalog.js';
import { removePermissions, seedCatalog } from '../seedCatalog.js';

/** @param {import('sequelize').QueryInterface} queryInterface */
export async function up(queryInterface) {
  const db = queryInterface.sequelize;
  await db.transaction((transaction) => seedCatalog(db, STAGE_8A_MODULES, STAGE_8A_ROLE_GRANTS, transaction));
}

/** @param {import('sequelize').QueryInterface} queryInterface */
export async function down(queryInterface) {
  const db = queryInterface.sequelize;
  await db.transaction(async (transaction) => {
    await removePermissions(db, permissionKeys(STAGE_8A_MODULES), transaction);
    await db.query(
      `DELETE res FROM resources res LEFT JOIN permissions p ON p.resource_id = res.id
       WHERE res.code IN ('leave_setup', 'leave_balances') AND p.id IS NULL`,
      { transaction },
    );
  });
}
