/**
 * Stage 7C — the attendance policy permissions and the attendance statuses (row 49). Idempotent: a status that
 * already exists (e.g. relabelled by an Admin) is left alone.
 */
import { STAGE_7C_MODULES, STAGE_7C_ROLE_GRANTS, permissionKeys } from '../accessCatalog.js';
import { removePermissions, seedCatalog } from '../seedCatalog.js';

export const ATTENDANCE_STATUSES = [
  { code: 'PRESENT', label: 'Present', payCategory: 'PAID' },
  { code: 'HALF_DAY', label: 'Half day', payCategory: 'PAID' },
  { code: 'ABSENT', label: 'Absent', payCategory: 'UNPAID' },
  { code: 'LEAVE', label: 'On leave', payCategory: 'PAID' },
  { code: 'HOLIDAY', label: 'Holiday', payCategory: 'PAID' },
  { code: 'WEEK_OFF', label: 'Weekly off', payCategory: 'PAID' },
  { code: 'MISSING_PUNCH', label: 'Missing punch', payCategory: 'NONE' },
  { code: 'PENDING', label: 'Pending review', payCategory: 'NONE' },
];

/** @param {import('sequelize').QueryInterface} queryInterface */
export async function up(queryInterface) {
  const db = queryInterface.sequelize;
  await db.transaction(async (transaction) => {
    await seedCatalog(db, STAGE_7C_MODULES, STAGE_7C_ROLE_GRANTS, transaction);
    for (const s of ATTENDANCE_STATUSES) {
      await db.query(
        `INSERT INTO attendance_statuses (code, label, pay_category, is_system, active) VALUES (?, ?, ?, 1, 1)
         ON DUPLICATE KEY UPDATE code = code`,
        { transaction, replacements: [s.code, s.label, s.payCategory] },
      );
    }
  });
}

/** @param {import('sequelize').QueryInterface} queryInterface */
export async function down(queryInterface) {
  const db = queryInterface.sequelize;
  await db.transaction(async (transaction) => {
    await removePermissions(db, permissionKeys(STAGE_7C_MODULES), transaction);
    await db.query(
      `DELETE res FROM resources res LEFT JOIN permissions p ON p.resource_id = res.id
       WHERE res.code = 'attendance_policies' AND p.id IS NULL`,
      { transaction },
    );
    // Only works while no attendance day uses them (foreign key RESTRICT).
    await db.query('DELETE FROM attendance_statuses WHERE code IN (?)', {
      transaction,
      replacements: [ATTENDANCE_STATUSES.map((s) => s.code)],
    });
  });
}
