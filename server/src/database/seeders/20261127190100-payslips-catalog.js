/** Stage 10F — payslip and payment permissions; everyone may see their own published payslips. */
import { STAGE_10F_MODULES, STAGE_10F_ROLE_GRANTS, permissionKeys } from '../accessCatalog.js';
import { removePermissions, seedCatalog } from '../seedCatalog.js';

/** @param {import('sequelize').QueryInterface} queryInterface */
export async function up(queryInterface) {
  const db = queryInterface.sequelize;
  await db.transaction((transaction) => seedCatalog(db, STAGE_10F_MODULES, STAGE_10F_ROLE_GRANTS, transaction));
}

/** @param {import('sequelize').QueryInterface} queryInterface */
export async function down(queryInterface) {
  const db = queryInterface.sequelize;
  await db.transaction(async (transaction) => {
    await removePermissions(db, permissionKeys(STAGE_10F_MODULES), transaction);
    await db.query(
      `DELETE res FROM resources res LEFT JOIN permissions p ON p.resource_id = res.id
       WHERE res.code IN ('payslips', 'payroll_payments') AND p.id IS NULL`,
      { transaction },
    );
  });
}
