import { Op } from 'sequelize';
import {
  sequelize,
  AttendanceDay,
  AttendanceDayRevision,
  AttendancePunch,
  Employee,
  EmployeeEntityAssignment,
  User,
} from '../../database/models/index.js';
import { auditContext, recordAudit } from '../../services/audit.service.js';
import { getEmployeeScope, isInScope } from '../../services/scope.service.js';
import { AppError } from '../../utils/AppError.js';
import { addDays, datesBetween, daysBetween, localDate, localTime, zonedToUtc } from '../../utils/workTime.js';
import { DERIVED, presentDay, recalculateDay } from './attendance.service.js';
import { requireEntityAccess } from './hrms.service.js';
import { assertMonthOpen } from './monthLock.js';
import { entityEmployees, loadScheduleData, resolveDay } from './schedule.service.js';

/**
 * Attendance days (spreadsheet rows 86, 87, 97, 100–102, 108, 132): the register, a day with its punches and
 * history, manual entry and corrections (Manage Attendance), recalculation and the month views.
 * Punches are never edited: a correction voids them (kept, with the reason) and adds new MANUAL ones.
 */

const notFound = () => new AppError(404, 'NOT_FOUND', 'Employee not found.');
const covers = (row, date) => row.effectiveFrom <= date && (row.effectiveTo === null || row.effectiveTo >= date);
const today = (entity) => localDate(new Date(), entity.timezone);

/** Own attendance with view_own; others with view_team inside the data scope (out of scope = not found). */
async function requireVisible(auth, employeeId) {
  if (Number(employeeId) === Number(auth.employee.id)) {
    if (!auth.permissions.has('attendance.view_own')) {
      throw new AppError(403, 'FORBIDDEN', 'You do not have permission to do this.');
    }
    return;
  }
  const scope = await getEmployeeScope(auth);
  if (!auth.permissions.has('attendance.view_team') || !isInScope(scope, employeeId)) throw notFound();
}

async function requireMember(entity, employeeId, date, transaction) {
  const rows = await EmployeeEntityAssignment.findAll({ where: { employeeId, entityId: entity.id }, transaction });
  if (!rows.some((r) => covers(r, date))) {
    throw new AppError(409, 'NOT_IN_ENTITY', `The employee is not assigned to ${entity.code} on ${date}.`);
  }
}

const presentPunch = (p) => ({
  id: Number(p.id),
  at: p.punchAt.toISOString(),
  type: p.punchType,
  source: p.source,
  createdBy: p.createdBy?.employee?.displayName ?? null,
  createdAt: p.createdAt,
  voided: p.voidedAt !== null,
  voidedAt: p.voidedAt,
  voidedBy: p.voidedBy?.employee?.displayName ?? null,
  voidReason: p.voidReason,
});

export const activePunches = (employeeId, entityId, date, transaction) =>
  AttendancePunch.findAll({
    where: { employeeId, entityId, attendanceDate: date, voidedAt: null },
    order: [['punchAt', 'ASC']],
    transaction,
  });

const changed = (before, after) => {
  const diff = before && DERIVED.filter((key) => String(before[key]) !== String(after[key]));
  return !before || diff.length > 0;
};

/**
 * Recalculates one day from its active punches and writes a revision when something changed (or always for a
 * manual action). The single path for every source (row 96).
 */
export async function recalcWithRevision({
  entityId,
  employeeId,
  date,
  action,
  reason,
  req,
  transaction,
  manualOverride,
}) {
  await assertMonthOpen(entityId, date, transaction);
  const punches = await activePunches(employeeId, entityId, date, transaction);
  const { row, before, after } = await recalculateDay({
    entityId,
    employeeId,
    date,
    punches: punches.map((p) => ({ at: p.punchAt, type: p.punchType })),
    transaction,
    manualOverride,
  });
  const punchList = punches.map((p) => ({ at: p.punchAt.toISOString(), type: p.punchType, source: p.source }));
  const isChange = changed(before, after);
  if (action !== 'RECALCULATE' || isChange) {
    await AttendanceDayRevision.create(
      {
        attendanceDayId: row.id,
        actorUserId: req?.auth?.user.id ?? null,
        action: before ? action : 'CREATE',
        beforeJson: before,
        afterJson: { ...after, punches: punchList },
        reason: reason ?? null,
        requestId: req?.id ?? null,
      },
      { transaction },
    );
  }
  return { row, before, after, changed: isChange };
}

export const toInstant = (entity, date, punch) =>
  zonedToUtc(punch.nextDay ? addDays(date, 1) : date, punch.time, entity.timezone);

/**
 * Manual entry and timing correction (rows 100, 101): sets the punches of a day. Earlier active punches are voided
 * with the reason (kept as evidence), the new ones are saved as MANUAL, the day is recalculated and marked as
 * manually corrected, and the change goes to the day's history and the audit log.
 */
export async function setDayPunches(auth, { entityId, employeeId, date, punches, reason }, req) {
  const entity = await requireEntityAccess(auth, entityId);
  const scope = await getEmployeeScope(auth);
  if (!isInScope(scope, employeeId)) throw notFound();
  if (date > today(entity)) throw new AppError(400, 'FUTURE_DATE', 'Attendance cannot be entered for a future date.');
  return sequelize.transaction((transaction) =>
    writeDayPunches({
      entity,
      employeeId,
      date,
      wanted: punches.map((p) => ({ at: toInstant(entity, date, p), type: p.type })),
      reason,
      actorUserId: auth.user.id,
      req,
      transaction,
    }),
  );
}

/**
 * The correction itself, inside the caller's transaction (also used by an approved regularization request, 12C):
 * the earlier active punches are voided (kept as evidence), the wanted ones saved as MANUAL, the day recalculated
 * and marked corrected, with a revision and an audit entry. `wanted`: [{ at: Date, type }].
 */
export async function writeDayPunches({
  entity,
  employeeId,
  date,
  wanted: unsorted,
  reason,
  actorUserId,
  req,
  transaction,
}) {
  // Serialises changes to this employee's attendance (no two corrections at once).
  await Employee.findByPk(employeeId, { transaction, lock: transaction.LOCK.UPDATE });
  await requireMember(entity, employeeId, date, transaction);

  const wanted = [...unsorted].sort((x, y) => x.at - y.at);
  const current = await activePunches(employeeId, entity.id, date, transaction);
  const key = (list) =>
    list.map((p) => `${new Date(p.at ?? p.punchAt).toISOString()}|${p.type ?? p.punchType}`).join(',');
  if (key(current) === key(wanted)) {
    throw new AppError(409, 'NO_CHANGE', 'These are already the punches of this day.');
  }

  const now = new Date();
  if (current.length > 0) {
    await AttendancePunch.update(
      { voidedAt: now, voidedByUserId: actorUserId, voidReason: reason },
      { where: { id: current.map((p) => p.id) }, transaction },
    );
  }
  if (wanted.length > 0) {
    await AttendancePunch.bulkCreate(
      wanted.map((p) => ({
        employeeId,
        entityId: entity.id,
        attendanceDate: date,
        punchAt: p.at,
        punchType: p.type,
        source: 'MANUAL',
        createdByUserId: actorUserId,
      })),
      { transaction },
    );
  }
  const outcome = await recalcWithRevision({
    entityId: entity.id,
    employeeId,
    date,
    action: 'CORRECT',
    reason,
    req,
    transaction,
    manualOverride: true,
  });
  await recordAudit(
    {
      ...auditContext(req),
      action: outcome.before ? 'ATTENDANCE_CORRECTED' : 'ATTENDANCE_ENTERED',
      resourceType: 'employee',
      resourceId: employeeId,
      oldValue: outcome.before ? { date, statusCode: outcome.before.statusCode, punches: current.length } : null,
      newValue: { date, entity: entity.code, statusCode: outcome.after.statusCode, punches: wanted.length },
      reason,
    },
    transaction,
  );
  return outcome.after;
}

/**
 * Recalculates an entity's days in a period (row 96): everyone in scope who belongs to the entity on each date.
 * Manual corrections are kept (only their derived values are refreshed). One transaction per employee-day, so one
 * failure never undoes the others.
 */
export async function recalculatePeriod(auth, { entityId, from, to, employeeId }, req) {
  const entity = await requireEntityAccess(auth, entityId);
  const last = today(entity);
  if (from > last) throw new AppError(400, 'FUTURE_DATE', 'Attendance cannot be calculated for a future date.');
  const end = to > last ? last : to;
  if (daysBetween(from, end) > 30) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Some fields are not valid.', [
      { field: 'to', message: 'Recalculate at most 31 days at once.' },
    ]);
  }
  let people = await entityEmployees(auth, entity, from, end);
  if (employeeId) people = people.filter((p) => Number(p.employee.id) === Number(employeeId));
  const totals = await calculateEntityPeriod(entity, people, from, end, req);
  if (totals.calculated > 0) {
    await recordAudit({
      ...auditContext(req),
      action: 'ATTENDANCE_RECALCULATED',
      resourceType: 'entity',
      resourceId: entity.id,
      newValue: { from, to: end, employeeId: employeeId ?? null, ...totals },
    });
  }
  return { from, to: end, ...totals };
}

/**
 * The work behind recalculation and the nightly run (row 99): each person-day in its own transaction; days of an
 * approved or locked month are skipped, never changed.
 */
export async function calculateEntityPeriod(entity, people, from, end, req) {
  const totals = { calculated: 0, changed: 0, skipped: 0, failed: 0 };
  for (const { employee, ranges } of people) {
    for (const date of datesBetween(from, end)) {
      if (!ranges.some((r) => covers(r, date))) continue;
      try {
        const outcome = await sequelize.transaction((transaction) =>
          recalcWithRevision({
            entityId: entity.id,
            employeeId: Number(employee.id),
            date,
            action: 'RECALCULATE',
            req,
            transaction,
          }),
        );
        totals.calculated += 1;
        if (outcome.changed) totals.changed += 1;
      } catch (error) {
        if (error.code === 'MONTH_LOCKED') {
          totals.skipped += 1;
        } else {
          req.log?.error({ err: error, employeeId: employee.id, date }, 'Attendance recalculation failed');
          totals.failed += 1;
        }
      }
    }
  }
  return totals;
}

/** The daily register (row 86): everyone in scope in the entity on that date, calculated or not. */
export async function getRegister(auth, { entityId, date }) {
  const entity = await requireEntityAccess(auth, entityId);
  const people = (await entityEmployees(auth, entity, date, date)).filter(({ ranges }) =>
    ranges.some((r) => covers(r, date)),
  );
  const ids = people.map((p) => Number(p.employee.id));
  const data = await loadScheduleData(entity, ids, date, date);
  const days = ids.length
    ? await AttendanceDay.findAll({ where: { entityId: entity.id, attendanceDate: date, employeeId: ids } })
    : [];
  const byEmployee = new Map(days.map((d) => [Number(d.employeeId), d]));
  return {
    entity: { id: Number(entity.id), code: entity.code, name: entity.name, timezone: entity.timezone },
    date,
    isFuture: date > today(entity),
    rows: people.map(({ employee }) => {
      const schedule = resolveDay(data, employee.id, date);
      const day = byEmployee.get(Number(employee.id));
      return {
        employee: { id: Number(employee.id), displayName: employee.displayName, employeeCode: employee.employeeCode },
        schedule: {
          dayType: schedule.dayType,
          shift: schedule.shift ? { code: schedule.shift.code, name: schedule.shift.name } : null,
          timing: schedule.timing ? { start: schedule.timing.start, end: schedule.timing.end } : null,
        },
        day: day ? presentDay(day) : null,
      };
    }),
  };
}

/** One employee-day with its punches (also voided ones) and its history (rows 97, 102). */
export async function getDay(auth, { entityId, employeeId, date }) {
  const entity = await requireEntityAccess(auth, entityId);
  await requireVisible(auth, employeeId);
  const employee = await Employee.findByPk(employeeId, { attributes: ['id', 'displayName', 'employeeCode'] });
  if (!employee) throw notFound();
  // A new object for every include: Sequelize writes into include definitions, so they must not be shared.
  const withName = (as) => ({
    model: User,
    as,
    attributes: ['id'],
    include: [{ model: Employee, as: 'employee', attributes: ['displayName'] }],
  });
  const punches = await AttendancePunch.findAll({
    where: { employeeId, entityId: entity.id, attendanceDate: date },
    include: [withName('createdBy'), withName('voidedBy')],
    order: [
      ['punchAt', 'ASC'],
      ['id', 'ASC'],
    ],
  });
  const day = await AttendanceDay.findOne({ where: { employeeId, entityId: entity.id, attendanceDate: date } });
  const revisions = day
    ? await AttendanceDayRevision.findAll({
        where: { attendanceDayId: day.id },
        include: [withName('actor')],
        order: [['id', 'DESC']],
      })
    : [];
  const data = await loadScheduleData(entity, [employeeId], date, date);
  return {
    entity: { id: Number(entity.id), code: entity.code, name: entity.name, timezone: entity.timezone },
    employee: { id: Number(employee.id), displayName: employee.displayName, employeeCode: employee.employeeCode },
    date,
    schedule: resolveDay(data, employeeId, date),
    day: day ? presentDay(day) : null,
    punches: punches.map(presentPunch),
    revisions: revisions.map((r) => ({
      id: Number(r.id),
      action: r.action,
      actor: r.actor?.employee?.displayName ?? null,
      reason: r.reason,
      before: r.beforeJson,
      after: r.afterJson,
      createdAt: r.createdAt,
    })),
  };
}

const monthRange = (month) => {
  const [y, m] = month.split('-').map(Number);
  const next = m === 12 ? `${y + 1}-01-01` : `${y}-${String(m + 1).padStart(2, '0')}-01`;
  return { from: `${month}-01`, to: addDays(next, -1) };
};

/** One person's month (row 132 My Attendance, or a team member). Not-yet-calculated days are shown as such. */
export async function getMonth(auth, { entityId, month, employeeId }) {
  const entity = await requireEntityAccess(auth, entityId);
  const target = employeeId ?? Number(auth.employee.id);
  await requireVisible(auth, target);
  const { from, to } = monthRange(month);
  const memberships = await EmployeeEntityAssignment.findAll({ where: { employeeId: target, entityId: entity.id } });
  const data = await loadScheduleData(entity, [target], from, to);
  const days = await AttendanceDay.findAll({
    where: { employeeId: target, entityId: entity.id, attendanceDate: { [Op.between]: [from, to] } },
  });
  const byDate = new Map(days.map((d) => [d.attendanceDate, d]));
  const employee = await Employee.findByPk(target, { attributes: ['id', 'displayName', 'employeeCode'] });
  const rows = datesBetween(from, to).map((date) => {
    if (!memberships.some((m) => covers(m, date))) return { date, dayType: 'NOT_ASSIGNED', day: null };
    const schedule = resolveDay(data, target, date);
    const day = byDate.get(date);
    return {
      date,
      dayType: schedule.dayType,
      shift: schedule.shift ? { code: schedule.shift.code } : null,
      timing: schedule.timing ? { start: schedule.timing.start, end: schedule.timing.end } : null,
      day: day ? presentDay(day) : null,
    };
  });
  const counted = days.reduce((acc, d) => ({ ...acc, [d.statusCode]: (acc[d.statusCode] ?? 0) + 1 }), {});
  return {
    entity: { id: Number(entity.id), code: entity.code, name: entity.name, timezone: entity.timezone },
    employee: { id: Number(employee.id), displayName: employee.displayName, employeeCode: employee.employeeCode },
    month,
    today: today(entity),
    rows,
    totals: {
      byStatus: counted,
      workedMinutes: days.reduce((s, d) => s + d.workedMinutes, 0),
      payableUnits: days.reduce((s, d) => s + Number(d.payableUnits), 0),
      needsReview: days.filter((d) => d.needsReview).length,
    },
  };
}

/**
 * The monthly team calendar (row 87): people × days with the status, or the plan for days not calculated. Stage 21D:
 * each day also has `inTime` ('HH:MM' local, or null) and `late` (past the grace period).
 */
export async function getTeamMonth(auth, { entityId, month }) {
  const entity = await requireEntityAccess(auth, entityId);
  const { from, to } = monthRange(month);
  const people = await entityEmployees(auth, entity, from, to);
  const ids = people.map((p) => Number(p.employee.id));
  const data = await loadScheduleData(entity, ids, from, to);
  const days = ids.length
    ? await AttendanceDay.findAll({
        where: { entityId: entity.id, employeeId: ids, attendanceDate: { [Op.between]: [from, to] } },
        attributes: [
          'employeeId',
          'attendanceDate',
          'statusCode',
          'needsReview',
          'effectiveInAt',
          'lateApplicableMinutes',
        ],
      })
    : [];
  const key = (e, d) => `${e}|${d}`;
  const byKey = new Map(days.map((d) => [key(Number(d.employeeId), d.attendanceDate), d]));
  const dates = datesBetween(from, to);
  return {
    entity: { id: Number(entity.id), code: entity.code, name: entity.name },
    month,
    today: today(entity),
    dates,
    rows: people.map(({ employee, ranges }) => ({
      employee: { id: Number(employee.id), displayName: employee.displayName, employeeCode: employee.employeeCode },
      days: dates.map((date) => {
        if (!ranges.some((r) => covers(r, date))) return { date, dayType: 'NOT_ASSIGNED' };
        const day = byKey.get(key(Number(employee.id), date));
        return {
          date,
          dayType: resolveDay(data, employee.id, date).dayType,
          statusCode: day?.statusCode ?? null,
          needsReview: day?.needsReview ?? false,
          // Stage 21D (roster cells): first check-in in the entity's local time, and late past the grace period.
          inTime: day?.effectiveInAt ? localTime(new Date(day.effectiveInAt), entity.timezone) : null,
          late: Boolean(day && day.lateApplicableMinutes > 0),
        };
      }),
    })),
  };
}
