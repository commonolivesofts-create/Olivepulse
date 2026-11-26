/**
 * Stage 15A — the HRMS staff roles HR Admin and Payroll Admin (row 184) and two split rights (row 186):
 * `attendance_months.reopen` goes to everyone who has `attendance_months.approve` today, `biometric.view_raw` to
 * everyone who has `biometric.view`, so nobody loses anything. Idempotent: existing grants are kept.
 */
import { QueryTypes } from 'sequelize';
import { HRMS_STAFF_ROLES, ROLES, STAGE_15A_MODULES, hrmsStaffKeys, permissionKeys } from '../accessCatalog.js';
import { removePermissions, seedCatalog } from '../seedCatalog.js';

/** @param {import('sequelize').QueryInterface} queryInterface */
export async function up(queryInterface) {
  const db = queryInterface.sequelize;
  await db.transaction(async (transaction) => {
    const opts = { transaction };
    for (const role of ROLES.filter((r) => HRMS_STAFF_ROLES.includes(r.code))) {
      await db.query(
        `INSERT INTO roles (code, name, data_scope, is_system) VALUES (?, ?, ?, 1)
         ON DUPLICATE KEY UPDATE code = code`,
        { ...opts, replacements: [role.code, role.name, role.dataScope] },
      );
    }
    await seedCatalog(db, STAGE_15A_MODULES, {}, transaction);

    const copy = async (fromResource, fromAction, toAction) =>
      db.query(
        `INSERT IGNORE INTO role_permissions (role_id, permission_id)
         SELECT rp.role_id, target.id
           FROM role_permissions rp
           JOIN permissions src ON src.id = rp.permission_id AND src.action_code = :fromAction
           JOIN resources res ON res.id = src.resource_id AND res.code = :fromResource
           JOIN permissions target ON target.resource_id = res.id AND target.action_code = :toAction`,
        { ...opts, replacements: { fromResource, fromAction, toAction } },
      );
    await copy('attendance_months', 'approve', 'reopen');
    await copy('biometric', 'view', 'view_raw');

    const keysOf = async (where, replacements = {}) =>
      (
        await db.query(
          `SELECT CONCAT(res.code, '.', p.action_code) AS k
             FROM permissions p JOIN resources res ON res.id = p.resource_id ${where}`,
          { ...opts, replacements, type: QueryTypes.SELECT },
        )
      ).map((r) => r.k);
    const allKeys = await keysOf('');
    const employeeKeys = await keysOf(
      `JOIN role_permissions rp ON rp.permission_id = p.id JOIN roles r ON r.id = rp.role_id WHERE r.code = 'EMPLOYEE'`,
    );
    for (const roleCode of HRMS_STAFF_ROLES) {
      for (const key of hrmsStaffKeys(roleCode, allKeys, employeeKeys)) {
        const [resource, action] = key.split('.');
        await db.query(
          `INSERT IGNORE INTO role_permissions (role_id, permission_id)
           SELECT r.id, p.id FROM roles r
             JOIN resources res ON res.code = :resource
             JOIN permissions p ON p.resource_id = res.id AND p.action_code = :action
            WHERE r.code = :roleCode`,
          { ...opts, replacements: { resource, action, roleCode } },
        );
      }
    }
  });
}

/** @param {import('sequelize').QueryInterface} queryInterface */
export async function down(queryInterface) {
  const db = queryInterface.sequelize;
  await db.transaction(async (transaction) => {
    const [[{ n }]] = await db.query(
      `SELECT COUNT(*) AS n FROM user_roles ur JOIN roles r ON r.id = ur.role_id WHERE r.code IN (:codes)`,
      { replacements: { codes: HRMS_STAFF_ROLES }, transaction },
    );
    if (Number(n) > 0)
      throw new Error('Some users still have the HR Admin or Payroll Admin role; change their role first.');
    await db.query(`DELETE rp FROM role_permissions rp JOIN roles r ON r.id = rp.role_id WHERE r.code IN (:codes)`, {
      replacements: { codes: HRMS_STAFF_ROLES },
      transaction,
    });
    await db.query('DELETE FROM roles WHERE code IN (:codes)', {
      replacements: { codes: HRMS_STAFF_ROLES },
      transaction,
    });
    await removePermissions(db, permissionKeys(STAGE_15A_MODULES), transaction);
  });
}
