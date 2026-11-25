import { Op } from 'sequelize';
import { sequelize, EntityHoliday } from '../../database/models/index.js';
import { auditContext, recordAudit } from '../../services/audit.service.js';
import { AppError } from '../../utils/AppError.js';
import { requireEntityAccess } from './hrms.service.js';

/** Yearly holiday master per entity (spreadsheet row 46). */

const present = (h) => ({
  id: Number(h.id),
  entityId: Number(h.entityId),
  date: h.holidayDate,
  name: h.name,
  holidayType: h.holidayType,
  isPaid: h.isPaid,
  overridesWeekOff: h.overridesWeekOff,
  status: h.status,
});
const snapshot = (h) => {
  const { id: _id, entityId: _entity, ...rest } = present(h);
  return rest;
};

export async function listHolidays(auth, { entityId, year }) {
  const entity = await requireEntityAccess(auth, entityId);
  const rows = await EntityHoliday.findAll({
    where: { entityId: entity.id, holidayDate: { [Op.between]: [`${year}-01-01`, `${year}-12-31`] } },
    order: [['holidayDate', 'ASC']],
  });
  return rows.map(present);
}

const duplicate = () =>
  new AppError(409, 'CONFLICT', 'This entity already has a holiday on that date.', [
    { field: 'date', message: 'There is already a holiday on this date.' },
  ]);

async function findHoliday(auth, id, transaction) {
  const row = await EntityHoliday.findByPk(id, { transaction, lock: transaction.LOCK.UPDATE });
  if (!row) throw new AppError(404, 'NOT_FOUND', 'Holiday not found.');
  await requireEntityAccess(auth, row.entityId);
  return row;
}

export async function createHoliday(auth, body, req) {
  const entity = await requireEntityAccess(auth, body.entityId);
  const created = await sequelize.transaction(async (transaction) => {
    if (await EntityHoliday.findOne({ where: { entityId: entity.id, holidayDate: body.date }, transaction })) {
      throw duplicate();
    }
    const row = await EntityHoliday.create(
      {
        entityId: entity.id,
        holidayDate: body.date,
        name: body.name,
        holidayType: body.holidayType,
        isPaid: body.isPaid,
        overridesWeekOff: body.overridesWeekOff,
      },
      { transaction },
    );
    await recordAudit(
      {
        ...auditContext(req),
        action: 'HOLIDAY_ADDED',
        resourceType: 'entity',
        resourceId: entity.id,
        newValue: snapshot(row),
      },
      transaction,
    );
    return row;
  });
  return present(created);
}

export async function updateHoliday(auth, id, changes, req) {
  const updated = await sequelize.transaction(async (transaction) => {
    const row = await findHoliday(auth, id, transaction);
    if (changes.date && changes.date !== row.holidayDate) {
      const taken = await EntityHoliday.findOne({
        where: { entityId: row.entityId, holidayDate: changes.date, id: { [Op.ne]: row.id } },
        transaction,
      });
      if (taken) throw duplicate();
    }
    const before = snapshot(row);
    const { date, ...rest } = changes;
    await row.update({ ...rest, ...(date ? { holidayDate: date } : {}) }, { transaction });
    await recordAudit(
      {
        ...auditContext(req),
        action: 'HOLIDAY_UPDATED',
        resourceType: 'entity',
        resourceId: row.entityId,
        oldValue: before,
        newValue: snapshot(row),
      },
      transaction,
    );
    return row;
  });
  return present(updated);
}

/**
 * Removes a holiday. Attendance days calculated from Stage 7C keep the rules they used (rule snapshot), so a removed
 * holiday only changes days calculated after it.
 */
export async function removeHoliday(auth, id, req) {
  await sequelize.transaction(async (transaction) => {
    const row = await findHoliday(auth, id, transaction);
    await recordAudit(
      {
        ...auditContext(req),
        action: 'HOLIDAY_REMOVED',
        resourceType: 'entity',
        resourceId: row.entityId,
        oldValue: snapshot(row),
      },
      transaction,
    );
    await row.destroy({ transaction });
  });
}
