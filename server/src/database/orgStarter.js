/**
 * Stage 11A starter lists (decision 1). Idempotent: existing codes are left as they are, so edits survive a re-run.
 * Employment statuses are company-wide; employee types are per entity (also added when a new entity is created).
 */
export const STARTER_STATUSES = [
  ['ACTIVE', 'Active', true],
  ['PROBATION', 'On probation', true],
  ['NOTICE', 'Notice period', true],
  ['RESIGNED', 'Resigned', false],
  ['RELIEVED', 'Relieved', false],
  ['TERMINATED', 'Terminated', false],
];
export const STARTER_EMPLOYEE_TYPES = [
  ['PERMANENT', 'Permanent'],
  ['CONTRACT', 'Contract'],
  ['TEMPORARY', 'Temporary'],
  ['PROBATION', 'Probation'],
  ['INTERN', 'Intern'],
];

/** @param {import('sequelize').Sequelize} db */
export async function seedStarterStatuses(db, transaction) {
  for (const [code, label, active] of STARTER_STATUSES) {
    await db.query(
      `INSERT INTO employment_statuses (code, label, counts_as_active, is_system, status)
       VALUES (?, ?, ?, 1, 'ACTIVE') ON DUPLICATE KEY UPDATE code = code`,
      { replacements: [code, label, active], transaction },
    );
  }
}

/** Starter employee types for one entity, or for every entity when no id is given. */
export async function seedStarterTypes(db, entityId = null, transaction) {
  const [entities] = await db.query(entityId ? 'SELECT id FROM entities WHERE id = ?' : 'SELECT id FROM entities', {
    replacements: entityId ? [entityId] : [],
    transaction,
  });
  for (const { id } of entities) {
    for (const [code, name] of STARTER_EMPLOYEE_TYPES) {
      await db.query(
        `INSERT INTO employee_types (entity_id, code, name, status) VALUES (?, ?, ?, 'ACTIVE')
         ON DUPLICATE KEY UPDATE code = code`,
        { replacements: [id, code, name], transaction },
      );
    }
  }
}
