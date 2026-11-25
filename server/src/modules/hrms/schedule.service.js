import { Op } from 'sequelize';
import {
  Employee,
  EmployeeEntityAssignment,
  EmployeeShiftAssignment,
  EntityHoliday,
  Shift,
  ShiftWeekday,
} from '../../database/models/index.js';
import { getEmployeeScope, isInScope } from '../../services/scope.service.js';
import { AppError } from '../../utils/AppError.js';
import { addDays, datesBetween, weekdayIso, zonedToUtc } from '../../utils/workTime.js';
import { requireEntityAccess } from './hrms.service.js';
import { shortTime, spanMinutes } from './shiftTime.js';

/**
 * The work schedule (spreadsheet rows 41, 43, 45, 46, 48, 91): which shift applies to an employee on a date and
 * whether the day is a workday, weekly off or holiday. Precedence: TEMPORARY assignment > REGULAR assignment >
 * the entity's default shift. This is the single resolver; the attendance engine (Stage 7C) uses it too.
 */

const overlapsRange = (from, to) => ({
  effectiveFrom: { [Op.lte]: to },
  [Op.or]: [{ effectiveTo: null }, { effectiveTo: { [Op.gte]: from } }],
});
const covers = (row, date) => row.effectiveFrom <= date && (row.effectiveTo === null || row.effectiveTo >= date);

/** Everything needed to resolve many days of one entity, loaded with a few queries. */
export async function loadScheduleData(entity, employeeIds, from, to) {
  const assignments =
    employeeIds.length === 0
      ? []
      : await EmployeeShiftAssignment.findAll({
          where: { entityId: entity.id, employeeId: employeeIds, endedAt: null, ...overlapsRange(from, to) },
        });
  const shiftIds = new Set(assignments.map((a) => Number(a.shiftId)));
  if (entity.defaultShiftId) shiftIds.add(Number(entity.defaultShiftId));
  const shifts = await Shift.findAll({
    where: { id: [...shiftIds] },
    include: [{ model: ShiftWeekday, as: 'weekdays' }],
  });
  const holidays = await EntityHoliday.findAll({
    where: { entityId: entity.id, status: 'ACTIVE', holidayDate: { [Op.between]: [from, to] } },
  });
  return {
    entity,
    assignments,
    shifts: new Map(shifts.map((s) => [Number(s.id), s])),
    holidays: new Map(holidays.map((h) => [h.holidayDate, h])),
  };
}

/** Resolves one employee-day from loaded data. */
export function resolveDay(data, employeeId, date) {
  const mine = data.assignments.filter((a) => Number(a.employeeId) === Number(employeeId) && covers(a, date));
  const temporary = mine.find((a) => a.assignmentType === 'TEMPORARY');
  const regular = mine.find((a) => a.assignmentType === 'REGULAR');
  const chosen = temporary ?? regular ?? null;
  const source = temporary ? 'TEMPORARY' : regular ? 'REGULAR' : data.entity.defaultShiftId ? 'DEFAULT' : 'NONE';
  const shift = data.shifts.get(Number(chosen ? chosen.shiftId : data.entity.defaultShiftId)) ?? null;

  const holidayRow = data.holidays.get(date) ?? null;
  const holiday = holidayRow
    ? { name: holidayRow.name, type: holidayRow.holidayType, isPaid: holidayRow.isPaid }
    : null;

  let weekOff = false;
  let timing = null;
  if (shift) {
    const day = shift.weekdays.find((w) => w.weekdayIso === weekdayIso(date));
    weekOff = Boolean(day?.isWeekOff);
    const start = shortTime(day?.startTime ?? shift.startTime);
    const end = shortTime(day?.endTime ?? shift.endTime);
    const endDate = shift.isOvernight ? addDays(date, 1) : date;
    const breakMinutes = day?.breakMinutes ?? shift.breakMinutes;
    // A day with its own hours or break expects its own working time; otherwise the shift's (possibly set by hand).
    const ownTiming = Boolean(day?.startTime) || (day?.breakMinutes != null && day.breakMinutes !== shift.breakMinutes);
    const expectedMinutes = ownTiming
      ? spanMinutes(start, end, shift.isOvernight) - breakMinutes
      : shift.expectedMinutes;
    timing = {
      start,
      end,
      breakMinutes,
      expectedMinutes,
      // The shift's minimum scaled to a shorter (or longer) day, e.g. a Saturday half day.
      minMinutes: ownTiming
        ? Math.round((shift.minMinutes * expectedMinutes) / shift.expectedMinutes)
        : shift.minMinutes,
      overnight: shift.isOvernight,
      // Full instants in UTC, made from the date and the entity's time zone (row 54).
      startAt: zonedToUtc(date, start, data.entity.timezone).toISOString(),
      endAt: zonedToUtc(endDate, end, data.entity.timezone).toISOString(),
    };
  }

  let dayType;
  if (holidayRow && (!weekOff || holidayRow.overridesWeekOff)) dayType = 'HOLIDAY';
  else if (weekOff) dayType = 'WEEK_OFF';
  else if (!shift) dayType = 'NO_SHIFT';
  else dayType = 'WORKDAY';

  return {
    date,
    dayType,
    source,
    shift: shift
      ? { id: Number(shift.id), code: shift.code, name: shift.name, expectedMinutes: shift.expectedMinutes }
      : null,
    timing: dayType === 'WORKDAY' ? timing : null,
    holiday,
  };
}

const monthRange = (month) => {
  const from = `${month}-01`;
  const [y, m] = month.split('-').map(Number);
  const to = addDays(m === 12 ? `${y + 1}-01-01` : `${y}-${String(m + 1).padStart(2, '0')}-01`, -1);
  return { from, to };
};

const presentHolidays = (data) =>
  [...data.holidays.values()]
    .sort((a, b) => (a.holidayDate < b.holidayDate ? -1 : 1))
    .map((h) => ({ date: h.holidayDate, name: h.name, type: h.holidayType, isPaid: h.isPaid }));

/** One person's month (own calendar, or someone in scope with work_schedule.view_team). */
export async function getEmployeeMonth(auth, { entityId, month, employeeId }) {
  const entity = await requireEntityAccess(auth, entityId);
  const targetId = employeeId ?? Number(auth.employee.id);
  if (Number(targetId) !== Number(auth.employee.id)) {
    const scope = await getEmployeeScope(auth);
    if (!auth.permissions.has('work_schedule.view_team') || !isInScope(scope, targetId)) {
      throw new AppError(404, 'NOT_FOUND', 'Employee not found.');
    }
  } else if (!auth.permissions.has('work_schedule.view_own')) {
    throw new AppError(403, 'FORBIDDEN', 'You do not have permission to do this.');
  }
  const employee = await Employee.findByPk(targetId, { attributes: ['id', 'displayName', 'employeeCode'] });
  if (!employee) throw new AppError(404, 'NOT_FOUND', 'Employee not found.');

  const { from, to } = monthRange(month);
  const data = await loadScheduleData(entity, [targetId], from, to);
  const memberships = await EmployeeEntityAssignment.findAll({
    where: { employeeId: targetId, entityId: entity.id, ...overlapsRange(from, to) },
  });
  return {
    entity: { id: Number(entity.id), code: entity.code, name: entity.name, timezone: entity.timezone },
    employee: { id: Number(employee.id), displayName: employee.displayName, employeeCode: employee.employeeCode },
    month,
    // Days the person does not belong to the entity are marked, not invented.
    days: datesBetween(from, to).map((date) =>
      memberships.some((m) => covers(m, date)) ? resolveDay(data, targetId, date) : { date, dayType: 'NOT_ASSIGNED' },
    ),
    holidays: presentHolidays(data),
  };
}

/** Employees in the user's scope who belong to the entity at some point in [from, to]. */
export async function entityEmployees(auth, entity, from, to) {
  const scope = await getEmployeeScope(auth);
  const rows = await EmployeeEntityAssignment.findAll({
    where: { entityId: entity.id, ...overlapsRange(from, to) },
    include: [
      {
        model: Employee,
        as: 'employee',
        attributes: ['id', 'displayName', 'employeeCode', 'status'],
        where: { status: 'ACTIVE' },
      },
    ],
  });
  const people = new Map();
  for (const row of rows) {
    if (isInScope(scope, row.employeeId)) people.set(Number(row.employeeId), { employee: row.employee, ranges: [] });
  }
  for (const row of rows) people.get(Number(row.employeeId))?.ranges.push(row);
  return [...people.values()].sort((a, b) => a.employee.displayName.localeCompare(b.employee.displayName));
}

/** The team grid: one row per person in scope, one compact cell per day (row 48). */
export async function getTeamMonth(auth, { entityId, month }) {
  const entity = await requireEntityAccess(auth, entityId);
  const { from, to } = monthRange(month);
  const people = await entityEmployees(auth, entity, from, to);
  const data = await loadScheduleData(
    entity,
    people.map((p) => Number(p.employee.id)),
    from,
    to,
  );
  const dates = datesBetween(from, to);
  return {
    entity: { id: Number(entity.id), code: entity.code, name: entity.name },
    month,
    dates,
    holidays: presentHolidays(data),
    rows: people.map(({ employee, ranges }) => ({
      employee: { id: Number(employee.id), displayName: employee.displayName, employeeCode: employee.employeeCode },
      days: dates.map((date) => {
        if (!ranges.some((r) => covers(r, date))) return { date, dayType: 'NOT_ASSIGNED' };
        const day = resolveDay(data, employee.id, date);
        return { date, dayType: day.dayType, shiftCode: day.shift?.code ?? null, source: day.source };
      }),
    })),
  };
}
