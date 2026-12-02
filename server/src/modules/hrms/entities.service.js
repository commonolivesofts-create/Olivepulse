import { Op } from 'sequelize';
import { sequelize, Employee, Entity, EmployeeEntityAssignment } from '../../database/models/index.js';
import { recordAudit, auditContext } from '../../services/audit.service.js';
import { AppError } from '../../utils/AppError.js';
import { localDate } from '../../utils/workTime.js';
import { seedStarterTypes } from '../../database/orgStarter.js';

/** Entity master (spreadsheet rows 8 and 11). Business rules here; permissions on the routes. */

export const presentEntity = (entity, extra = {}) => ({
  id: Number(entity.id),
  code: entity.code,
  name: entity.name,
  entityType: entity.entityType,
  timezone: entity.timezone,
  address: entity.address,
  email: entity.email,
  phone: entity.phone,
  status: entity.status,
  hasLogo: Boolean(entity.logoStorageKey),
  createdAt: entity.createdAt,
  updatedAt: entity.updatedAt,
  ...extra,
});

const AUDITED = ['code', 'name', 'entityType', 'timezone', 'address', 'email', 'phone', 'status'];
const snapshot = (entity) => Object.fromEntries(AUDITED.map((field) => [field, entity[field] ?? null]));

/** Where-clause for assignments that are in force on `date` ('YYYY-MM-DD'). */
export const activeOn = (date) => ({
  effectiveFrom: { [Op.lte]: date },
  [Op.or]: [{ effectiveTo: null }, { effectiveTo: { [Op.gte]: date } }],
});

/** Number of employees assigned to each entity today, keyed by entity id. */
async function assignedCounts(entities) {
  const counts = {};
  for (const entity of entities) {
    counts[entity.id] = await EmployeeEntityAssignment.count({
      where: { entityId: entity.id, ...activeOn(localDate(new Date(), entity.timezone)) },
      // Inactive people are counted nowhere outside the Employees module (product owner, 2026-12-02).
      include: [{ model: Employee, as: 'employee', attributes: [], where: { status: 'ACTIVE' } }],
      distinct: true,
      col: 'employee_id',
    });
  }
  return counts;
}

export async function listEntities({ status } = {}) {
  const entities = await Entity.findAll({ where: status ? { status } : {}, order: [['name', 'ASC']] });
  const counts = await assignedCounts(entities);
  return entities.map((entity) => presentEntity(entity, { assignedCount: counts[entity.id] }));
}

export async function findEntity(id, { transaction, lock } = {}) {
  const entity = await Entity.findByPk(id, { transaction, lock });
  if (!entity) throw new AppError(404, 'NOT_FOUND', 'Entity not found.');
  return entity;
}

export async function getEntity(id) {
  const entity = await findEntity(id);
  const counts = await assignedCounts([entity]);
  return presentEntity(entity, { assignedCount: counts[entity.id] });
}

async function ensureCodeFree(code, exceptId, transaction) {
  const where = { code };
  if (exceptId) where.id = { [Op.ne]: exceptId };
  if (await Entity.findOne({ where, transaction })) {
    throw new AppError(409, 'CONFLICT', 'Another entity already uses this code.', [
      { field: 'code', message: 'Another entity already uses this code.' },
    ]);
  }
}

export async function createEntity(body, req) {
  const entity = await sequelize.transaction(async (transaction) => {
    await ensureCodeFree(body.code, null, transaction);
    const created = await Entity.create({ ...body, status: body.status ?? 'ACTIVE' }, { transaction });
    // Stage 11A decision 1: a new entity starts with the standard employee types.
    await seedStarterTypes(sequelize, created.id, transaction);
    await recordAudit(
      {
        ...auditContext(req),
        action: 'ENTITY_CREATED',
        resourceType: 'entity',
        resourceId: created.id,
        newValue: snapshot(created),
      },
      transaction,
    );
    return created;
  });
  return getEntity(entity.id);
}

export async function updateEntity(id, changes, req) {
  await sequelize.transaction(async (transaction) => {
    const entity = await findEntity(id, { transaction, lock: transaction.LOCK.UPDATE });
    if (changes.code && changes.code !== entity.code) await ensureCodeFree(changes.code, entity.id, transaction);

    // Row 8: an entity that still has employees assigned cannot be switched off.
    if (changes.status === 'INACTIVE' && entity.status !== 'INACTIVE') {
      const assigned = await EmployeeEntityAssignment.count({
        where: { entityId: entity.id, ...activeOn(localDate(new Date(), entity.timezone)) },
        transaction,
      });
      if (assigned > 0) {
        throw new AppError(
          409,
          'ENTITY_IN_USE',
          `${assigned} employee assignment(s) are still active in this entity. End them before deactivating it.`,
          [{ field: 'status', message: 'End the active employee assignments first.' }],
        );
      }
    }

    const before = snapshot(entity);
    entity.set(changes);
    if (!entity.changed()) return;
    await entity.save({ transaction });
    await recordAudit(
      {
        ...auditContext(req),
        action: 'ENTITY_UPDATED',
        resourceType: 'entity',
        resourceId: entity.id,
        oldValue: before,
        newValue: snapshot(entity),
      },
      transaction,
    );
  });
  return getEntity(id);
}
