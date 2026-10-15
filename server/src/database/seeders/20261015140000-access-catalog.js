/**
 * Seeds roles, Stage 2 modules/resources/permissions and default role grants.
 * Idempotent: rows that already exist (matched by code) are left alone, so it is safe to run again.
 */
import { ROLES, STAGE_2_MODULES, STAGE_2_ROLE_GRANTS, permissionKeys } from '../accessCatalog.js';

/** @param {import('sequelize').QueryInterface} queryInterface */
export async function up(queryInterface) {
  const db = queryInterface.sequelize;

  await db.transaction(async (transaction) => {
    const opts = { transaction };

    for (const role of ROLES) {
      await db.query(
        `INSERT INTO roles (code, name, data_scope, is_system) VALUES (?, ?, ?, 1)
         ON DUPLICATE KEY UPDATE code = code`,
        { ...opts, replacements: [role.code, role.name, role.dataScope] },
      );
    }

    for (const module of STAGE_2_MODULES) {
      await db.query(
        `INSERT INTO modules (code, title, sort_order, active) VALUES (?, ?, ?, 1)
         ON DUPLICATE KEY UPDATE code = code`,
        { ...opts, replacements: [module.code, module.title, module.sortOrder] },
      );
      const [[{ id: moduleId }]] = await db.query('SELECT id FROM modules WHERE code = ?', {
        ...opts,
        replacements: [module.code],
      });

      for (const resource of module.resources) {
        await db.query(
          `INSERT INTO resources (module_id, code, type, label, active) VALUES (?, ?, ?, ?, 1)
           ON DUPLICATE KEY UPDATE code = code`,
          { ...opts, replacements: [moduleId, resource.code, resource.type, resource.label] },
        );
        const [[{ id: resourceId }]] = await db.query('SELECT id FROM resources WHERE code = ?', {
          ...opts,
          replacements: [resource.code],
        });

        for (const [action, description] of Object.entries(resource.actions)) {
          await db.query(
            `INSERT INTO permissions (resource_id, action_code, description) VALUES (?, ?, ?)
             ON DUPLICATE KEY UPDATE action_code = action_code`,
            { ...opts, replacements: [resourceId, action, description] },
          );
        }
      }
    }

    const grants = { ADMIN: permissionKeys(STAGE_2_MODULES), ...STAGE_2_ROLE_GRANTS };
    for (const [roleCode, keys] of Object.entries(grants)) {
      for (const key of keys) {
        const [resourceCode, action] = key.split('.');
        await db.query(
          `INSERT IGNORE INTO role_permissions (role_id, permission_id)
           SELECT r.id, p.id
           FROM roles r
           JOIN resources res ON res.code = ?
           JOIN permissions p ON p.resource_id = res.id AND p.action_code = ?
           WHERE r.code = ?`,
          { ...opts, replacements: [resourceCode, action, roleCode] },
        );
      }
    }
  });
}

/** @param {import('sequelize').QueryInterface} queryInterface */
export async function down(queryInterface) {
  const db = queryInterface.sequelize;
  const moduleCodes = STAGE_2_MODULES.map((m) => m.code);

  await db.transaction(async (transaction) => {
    const opts = { transaction, replacements: [moduleCodes] };
    await db.query(
      `DELETE rp FROM role_permissions rp
       JOIN permissions p ON p.id = rp.permission_id
       JOIN resources res ON res.id = p.resource_id
       JOIN modules m ON m.id = res.module_id
       WHERE m.code IN (?)`,
      opts,
    );
    await db.query(
      `DELETE p FROM permissions p
       JOIN resources res ON res.id = p.resource_id
       JOIN modules m ON m.id = res.module_id
       WHERE m.code IN (?)`,
      opts,
    );
    await db.query('DELETE res FROM resources res JOIN modules m ON m.id = res.module_id WHERE m.code IN (?)', opts);
    await db.query('DELETE FROM modules WHERE code IN (?)', opts);
    // Roles are kept if users still reference them (FK RESTRICT protects existing accounts).
    await db.query('DELETE FROM roles WHERE code IN (?) AND id NOT IN (SELECT role_id FROM user_roles)', {
      transaction,
      replacements: [ROLES.map((r) => r.code)],
    });
  });
}
