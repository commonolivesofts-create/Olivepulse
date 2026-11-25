import { Op } from 'sequelize';
import { sequelize, Entity, EmployeeShiftAssignment, Shift, ShiftWeekday } from '../../database/models/index.js';
import { auditContext, recordAudit } from '../../services/audit.service.js';
import { AppError } from '../../utils/AppError.js';
import { localDate } from '../../utils/workTime.js';
import { requireEntityAccess } from './hrms.service.js';
import { shortTime, spanMinutes, timingProblem } from './shiftTime.js';

/** Shift master with day-wise timings and weekly offs (spreadsheet rows 39, 40, 45). */

const fieldError = (status, code, message, field, fieldMessage = message) =>
  new AppError(status, code, message, [{ field, message: fieldMessage }]);

export function presentShift(shift, entity) {
  return {
    id: Number(shift.id),
    entityId: Number(shift.entityId),
    code: shift.code,
    name: shift.name,
    startTime: shortTime(shift.startTime),
    endTime: shortTime(shift.endTime),
    breakMinutes: shift.breakMinutes,
    expectedMinutes: shift.expectedMinutes,
    minMinutes: shift.minMinutes,
    isOvernight: shift.isOvernight,
    status: shift.status,
    isDefault: entity ? Number(entity.defaultShiftId) === Number(shift.id) : undefined,
    weekdays: (shift.weekdays ?? [])
      .slice()
      .sort((a, b) => a.weekdayIso - b.weekdayIso)
      .map((d) => ({
        weekdayIso: d.weekdayIso,
        isWeekOff: d.isWeekOff,
        startTime: shortTime(d.startTime),
        endTime: shortTime(d.endTime),
        breakMinutes: d.breakMinutes,
      })),
  };
}

const AUDITED = [
  'code',
  'name',
  'startTime',
  'endTime',
  'breakMinutes',
  'expectedMinutes',
  'minMinutes',
  'isOvernight',
  'status',
];
const snapshot = (shift, weekdays) => ({
  ...Object.fromEntries(AUDITED.map((f) => [f, f.endsWith('Time') ? shortTime(shift[f]) : shift[f]])),
  weekOffs: weekdays.filter((d) => d.isWeekOff).map((d) => d.weekdayIso),
  dayTimings: weekdays.filter((d) => d.startTime).map((d) => `${d.weekdayIso}:${d.startTime}-${d.endTime}`),
});

/** Validates the timings of a shift and its weekdays; fills expected minutes when not given. */
function checkShift(values) {
  const problem = timingProblem(values.startTime, values.endTime, values.breakMinutes, values.isOvernight);
  if (problem) throw fieldError(400, 'VALIDATION_ERROR', 'Some fields are not valid.', 'endTime', problem);
  const working = spanMinutes(values.startTime, values.endTime, values.isOvernight) - values.breakMinutes;
  const expected = values.expectedMinutes ?? working;
  if (values.minMinutes > expected) {
    throw fieldError(
      400,
      'VALIDATION_ERROR',
      'Some fields are not valid.',
      'minMinutes',
      'Cannot be more than the expected minutes.',
    );
  }
  for (const day of values.weekdays) {
    if (day.isWeekOff || !day.startTime) continue;
    const dayProblem = timingProblem(
      day.startTime,
      day.endTime,
      day.breakMinutes ?? values.breakMinutes,
      values.isOvernight,
    );
    if (dayProblem) {
      throw fieldError(
        400,
        'VALIDATION_ERROR',
        'Some fields are not valid.',
        `weekdays.${day.weekdayIso - 1}`,
        dayProblem,
      );
    }
  }
  if (values.weekdays.every((d) => d.isWeekOff)) {
    throw fieldError(
      400,
      'VALIDATION_ERROR',
      'Some fields are not valid.',
      'weekdays',
      'At least one day must be a workday.',
    );
  }
  return { ...values, expectedMinutes: expected };
}

/** All seven weekdays, filling the missing ones as plain workdays with the default timing. */
const sevenDays = (weekdays = []) =>
  [1, 2, 3, 4, 5, 6, 7].map((iso) => {
    const given = weekdays.find((d) => d.weekdayIso === iso);
    return {
      weekdayIso: iso,
      isWeekOff: given?.isWeekOff ?? false,
      startTime: given?.isWeekOff ? null : (given?.startTime ?? null),
      endTime: given?.isWeekOff ? null : (given?.endTime ?? null),
      breakMinutes: given?.isWeekOff ? null : (given?.breakMinutes ?? null),
    };
  });

export async function listShifts(auth, { entityId, status }) {
  const entity = await requireEntityAccess(auth, entityId);
  const fresh = await Entity.findByPk(entity.id);
  const shifts = await Shift.findAll({
    where: { entityId: entity.id, ...(status ? { status } : {}) },
    include: [{ model: ShiftWeekday, as: 'weekdays' }],
    order: [['code', 'ASC']],
  });
  return shifts.map((s) => presentShift(s, fresh));
}

async function findShift(auth, id, { transaction, lock } = {}) {
  const shift = await Shift.findByPk(id, {
    include: [{ model: ShiftWeekday, as: 'weekdays' }],
    transaction,
    lock,
  });
  if (!shift) throw new AppError(404, 'NOT_FOUND', 'Shift not found.');
  await requireEntityAccess(auth, shift.entityId);
  return shift;
}

export async function getShift(auth, id) {
  const shift = await findShift(auth, id);
  return presentShift(shift, await Entity.findByPk(shift.entityId));
}

async function ensureCodeFree(entityId, code, exceptId, transaction) {
  const where = { entityId, code };
  if (exceptId) where.id = { [Op.ne]: exceptId };
  if (await Shift.findOne({ where, transaction })) {
    throw fieldError(409, 'CONFLICT', 'Another shift of this entity already uses this code.', 'code');
  }
}

export async function createShift(auth, body, req) {
  const entity = await requireEntityAccess(auth, body.entityId);
  const values = checkShift({ ...body, weekdays: sevenDays(body.weekdays) });
  const id = await sequelize.transaction(async (transaction) => {
    await ensureCodeFree(entity.id, values.code, null, transaction);
    const { weekdays, ...fields } = values;
    const shift = await Shift.create({ ...fields, entityId: entity.id }, { transaction });
    await ShiftWeekday.bulkCreate(
      weekdays.map((d) => ({ ...d, shiftId: shift.id })),
      { transaction },
    );
    // The first shift of an entity becomes its default, so nobody is left without a schedule by accident.
    const current = await Entity.findByPk(entity.id, { transaction, lock: transaction.LOCK.UPDATE });
    if (!current.defaultShiftId) await current.update({ defaultShiftId: shift.id }, { transaction });
    await recordAudit(
      {
        ...auditContext(req),
        action: 'SHIFT_CREATED',
        resourceType: 'shift',
        resourceId: shift.id,
        newValue: snapshot(shift, weekdays),
      },
      transaction,
    );
    return shift.id;
  });
  return getShift(auth, id);
}

export async function updateShift(auth, id, changes, req) {
  await sequelize.transaction(async (transaction) => {
    const shift = await findShift(auth, id, { transaction, lock: transaction.LOCK.UPDATE });
    const before = snapshot(shift, presentShift(shift).weekdays);
    const current = presentShift(shift);
    const merged = checkShift({
      code: changes.code ?? shift.code,
      name: changes.name ?? shift.name,
      startTime: changes.startTime ?? current.startTime,
      endTime: changes.endTime ?? current.endTime,
      breakMinutes: changes.breakMinutes ?? shift.breakMinutes,
      // Recalculated from the timing unless given: changing the hours must not leave an outdated expectation.
      expectedMinutes: changes.expectedMinutes,
      minMinutes: changes.minMinutes ?? shift.minMinutes,
      isOvernight: changes.isOvernight ?? shift.isOvernight,
      status: changes.status ?? shift.status,
      weekdays: changes.weekdays ? sevenDays(changes.weekdays) : current.weekdays,
    });
    if (merged.code !== shift.code) await ensureCodeFree(shift.entityId, merged.code, shift.id, transaction);

    if (merged.status === 'INACTIVE' && shift.status !== 'INACTIVE') {
      const entity = await Entity.findByPk(shift.entityId, { transaction });
      if (Number(entity.defaultShiftId) === Number(shift.id)) {
        throw fieldError(
          409,
          'SHIFT_IN_USE',
          'This is the default shift of the entity. Choose another default first.',
          'status',
        );
      }
      const today = localDate(new Date(), entity.timezone);
      const inUse = await EmployeeShiftAssignment.count({
        where: {
          shiftId: shift.id,
          endedAt: null,
          [Op.or]: [{ effectiveTo: null }, { effectiveTo: { [Op.gte]: today } }],
        },
        transaction,
      });
      if (inUse > 0) {
        throw fieldError(
          409,
          'SHIFT_IN_USE',
          `${inUse} current or future assignment(s) use this shift. End them first.`,
          'status',
        );
      }
    }

    const { weekdays, ...fields } = merged;
    await shift.update(fields, { transaction });
    await ShiftWeekday.destroy({ where: { shiftId: shift.id }, transaction });
    await ShiftWeekday.bulkCreate(
      weekdays.map((d) => ({ ...d, shiftId: shift.id })),
      { transaction },
    );
    await recordAudit(
      {
        ...auditContext(req),
        action: 'SHIFT_UPDATED',
        resourceType: 'shift',
        resourceId: shift.id,
        oldValue: before,
        newValue: snapshot(shift, weekdays),
      },
      transaction,
    );
  });
  return getShift(auth, id);
}

export async function setDefaultShift(auth, id, req) {
  await sequelize.transaction(async (transaction) => {
    const shift = await findShift(auth, id, { transaction });
    if (shift.status !== 'ACTIVE')
      throw new AppError(409, 'SHIFT_INACTIVE', 'Only an active shift can be the default.');
    const entity = await Entity.findByPk(shift.entityId, { transaction, lock: transaction.LOCK.UPDATE });
    if (Number(entity.defaultShiftId) === Number(shift.id)) return;
    const before = entity.defaultShiftId ? Number(entity.defaultShiftId) : null;
    await entity.update({ defaultShiftId: shift.id }, { transaction });
    await recordAudit(
      {
        ...auditContext(req),
        action: 'DEFAULT_SHIFT_CHANGED',
        resourceType: 'entity',
        resourceId: entity.id,
        oldValue: { defaultShiftId: before },
        newValue: { defaultShiftId: Number(shift.id), code: shift.code },
      },
      transaction,
    );
  });
  return getShift(auth, id);
}
