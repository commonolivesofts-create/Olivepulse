/** Stage 11B — HR profile permissions; everyone may see their own profile. */
import { STAGE_11B_MODULES, STAGE_11B_ROLE_GRANTS, permissionKeys } from '../accessCatalog.js';
import { removePermissions, seedCatalog } from '../seedCatalog.js';

/** @param {import('sequelize').QueryInterface} queryInterface */
export async function up(queryInterface) {
  const db = queryInterface.sequelize;
  await db.transaction((transaction) => seedCatalog(db, STAGE_11B_MODULES, STAGE_11B_ROLE_GRANTS, transaction));
}

/** @param {import('sequelize').QueryInterface} queryInterface */
export async function down(queryInterface) {
  const db = queryInterface.sequelize;
  await db.transaction(async (transaction) => {
    await removePermissions(db, permissionKeys(STAGE_11B_MODULES), transaction);
    await db.query(
      `DELETE res FROM resources res LEFT JOIN permissions p ON p.resource_id = res.id
       WHERE res.code = 'employee_hr' AND p.id IS NULL`,
      { transaction },
    );
  });
}
