/** Stage 12A — request setup permissions and the four built-in request types (row 21). */
import { STAGE_12A_MODULES, STAGE_12A_ROLE_GRANTS, permissionKeys } from '../accessCatalog.js';
import { removePermissions, seedCatalog } from '../seedCatalog.js';

export const BUILT_IN_REQUEST_TYPES = [
  { code: 'REGULARIZATION', name: 'Attendance regularization', kind: 'REGULARIZATION' },
  { code: 'SHIFT_CHANGE', name: 'Shift change', kind: 'SHIFT_CHANGE' },
  { code: 'OVERTIME', name: 'Overtime', kind: 'OVERTIME' },
  { code: 'COMP_OFF', name: 'Compensatory off', kind: 'COMP_OFF' },
];

/** @param {import('sequelize').QueryInterface} queryInterface */
export async function up(queryInterface) {
  const db = queryInterface.sequelize;
  await db.transaction(async (transaction) => {
    await seedCatalog(db, STAGE_12A_MODULES, STAGE_12A_ROLE_GRANTS, transaction);
    for (const t of BUILT_IN_REQUEST_TYPES) {
      // Only added when missing: a renamed or switched-off built-in type keeps the company's changes.
      await db.query(
        `INSERT INTO request_types (code, name, kind, needs_attachment, is_system, status)
         SELECT :code, :name, :kind, FALSE, TRUE, 'ACTIVE' FROM DUAL
         WHERE NOT EXISTS (SELECT 1 FROM request_types WHERE code = :code)`,
        { replacements: t, transaction },
      );
    }
  });
}

/** @param {import('sequelize').QueryInterface} queryInterface */
export async function down(queryInterface) {
  const db = queryInterface.sequelize;
  await db.transaction(async (transaction) => {
    await removePermissions(db, permissionKeys(STAGE_12A_MODULES), transaction);
    await db.query(
      `DELETE res FROM resources res LEFT JOIN permissions p ON p.resource_id = res.id
       WHERE res.code IN ('request_setup', 'approval_delegations') AND p.id IS NULL`,
      { transaction },
    );
  });
}
