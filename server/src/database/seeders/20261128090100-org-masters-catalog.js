/** Stage 11A — organisation master permissions and the starter employee types / employment statuses (decision 1). */
import { STAGE_11A_MODULES, STAGE_11A_ROLE_GRANTS, permissionKeys } from '../accessCatalog.js';
import { seedStarterStatuses, seedStarterTypes } from '../orgStarter.js';
import { removePermissions, seedCatalog } from '../seedCatalog.js';

/** @param {import('sequelize').QueryInterface} queryInterface */
export async function up(queryInterface) {
  const db = queryInterface.sequelize;
  await db.transaction(async (transaction) => {
    await seedCatalog(db, STAGE_11A_MODULES, STAGE_11A_ROLE_GRANTS, transaction);
    await seedStarterStatuses(db, transaction);
    await seedStarterTypes(db, null, transaction);
  });
}

/** @param {import('sequelize').QueryInterface} queryInterface */
export async function down(queryInterface) {
  const db = queryInterface.sequelize;
  await db.transaction(async (transaction) => {
    await removePermissions(db, permissionKeys(STAGE_11A_MODULES), transaction);
    await db.query(
      `DELETE res FROM resources res LEFT JOIN permissions p ON p.resource_id = res.id
       WHERE res.code = 'org_masters' AND p.id IS NULL`,
      { transaction },
    );
  });
}
