import { permissionKeys } from './accessCatalog.js';

/**
 * Inserts modules, resources, permissions and default grants (idempotent: existing rows are kept).
 * Used by the catalog seeders of each stage. ADMIN always receives every permission of the given modules.
 * @param {import('sequelize').Sequelize} db
 * @param {object[]} modules  e.g. STAGE_3A_MODULES
 * @param {Record<string, string[]>} roleGrants  e.g. { MANAGER: ['projects.view'] }
 * @param {import('sequelize').Transaction} transaction
 */
export async function seedCatalog(db, modules, roleGrants, transaction) {
  const opts = { transaction };

  for (const module of modules) {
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

  const grants = { ADMIN: permissionKeys(modules), ...roleGrants };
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
}

/** Removes the given modules with their resources, permissions and grants. */
export async function removeCatalog(db, modules, transaction) {
  const opts = { transaction, replacements: [modules.map((m) => m.code)] };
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
}

/** Removes single permissions (with their grants), e.g. an action a later stage added to an existing resource. */
export async function removePermissions(db, keys, transaction) {
  for (const key of keys) {
    const [resourceCode, action] = key.split('.');
    const opts = { transaction, replacements: [resourceCode, action] };
    await db.query(
      `DELETE rp FROM role_permissions rp
       JOIN permissions p ON p.id = rp.permission_id
       JOIN resources res ON res.id = p.resource_id
       WHERE res.code = ? AND p.action_code = ?`,
      opts,
    );
    await db.query(
      'DELETE p FROM permissions p JOIN resources res ON res.id = p.resource_id WHERE res.code = ? AND p.action_code = ?',
      opts,
    );
  }
}
