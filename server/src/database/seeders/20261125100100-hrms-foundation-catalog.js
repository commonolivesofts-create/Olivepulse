/**
 * Stage 7A — the HRMS permissions with their default grants, and the two entities of the group (approved
 * 2026-11-25, time zone Asia/Kolkata). Idempotent: an entity that already exists (e.g. edited by an Admin) is left
 * alone.
 */
import { STAGE_7A_MODULES, STAGE_7A_ROLE_GRANTS } from '../accessCatalog.js';
import { removeCatalog, seedCatalog } from '../seedCatalog.js';

export const INITIAL_ENTITIES = [
  { code: 'OES', name: 'Olive English School', entityType: 'SCHOOL' },
  { code: 'OSPL', name: 'Olivesoft Software Pvt. Ltd.', entityType: 'COMPANY' },
];

/** @param {import('sequelize').QueryInterface} queryInterface */
export async function up(queryInterface) {
  const db = queryInterface.sequelize;
  await db.transaction(async (transaction) => {
    await seedCatalog(db, STAGE_7A_MODULES, STAGE_7A_ROLE_GRANTS, transaction);
    for (const entity of INITIAL_ENTITIES) {
      await db.query(
        `INSERT INTO entities (code, name, entity_type, timezone, status) VALUES (?, ?, ?, 'Asia/Kolkata', 'ACTIVE')
         ON DUPLICATE KEY UPDATE code = code`,
        { transaction, replacements: [entity.code, entity.name, entity.entityType] },
      );
    }
  });
}

/** @param {import('sequelize').QueryInterface} queryInterface */
export async function down(queryInterface) {
  const db = queryInterface.sequelize;
  await db.transaction(async (transaction) => {
    await removeCatalog(db, STAGE_7A_MODULES, transaction);
    // Only removes the two entities while nothing refers to them (foreign keys are RESTRICT).
    await db.query('DELETE FROM entities WHERE code IN (?)', {
      transaction,
      replacements: [INITIAL_ENTITIES.map((e) => e.code)],
    });
  });
}
