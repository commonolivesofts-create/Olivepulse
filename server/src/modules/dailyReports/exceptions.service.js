import { Op } from 'sequelize';
import { sequelize, DailyReportException, Employee, User } from '../../database/models/index.js';
import { AppError } from '../../utils/AppError.js';
import { recordAudit } from '../../services/audit.service.js';
import { getEmployeeScope } from '../../services/scope.service.js';
import { datesBetween, daysBetween } from '../../utils/workTime.js';
import { refreshSavedDays } from './freeze.service.js';
import { getCalendar } from './policy.service.js';
import { isWorkingDay } from './workdays.js';

const MAX_RANGE_DAYS = 92;
const fieldError = (field, message) =>
  new AppError(400, 'VALIDATION_ERROR', 'Some fields are not valid.', [{ field, message }]);
const isAdmin = (auth) => auth.role.code === 'ADMIN';

/**
 * Whose days the caller may excuse (D-51): Admins everyone; a Manager who was granted the permission only
 * the people below them — never themselves.
 */
async function excusableIds(auth) {
  if (isAdmin(auth)) return null;
  const scope = await getEmployeeScope(auth);
  return scope.all ? null : scope.employeeIds.filter((id) => id !== Number(auth.employee.id));
}

export async function listExceptions(auth, { employeeId, from, to, page, limit }) {
  const allowed = await excusableIds(auth);
  const where = {};
  if (employeeId) {
    if (allowed && !allowed.includes(Number(employeeId))) return { items: [], meta: { page, limit, total: 0 } };
    where.employeeId = employeeId;
  } else if (allowed) {
    where.employeeId = allowed.length ? allowed : [0];
  }
  if (from || to) where.workDate = { ...(from ? { [Op.gte]: from } : {}), ...(to ? { [Op.lte]: to } : {}) };

  const { rows, count } = await DailyReportException.findAndCountAll({
    where,
    include: [
      { model: Employee, as: 'employee', attributes: ['id', 'displayName', 'employeeCode'] },
      {
        model: User,
        as: 'approvedBy',
        attributes: ['id'],
        include: [{ model: Employee, as: 'employee', attributes: ['displayName'] }],
      },
    ],
    order: [
      ['workDate', 'DESC'],
      ['id', 'DESC'],
    ],
    limit,
    offset: (page - 1) * limit,
  });
  return {
    items: rows.map((row) => ({
      id: Number(row.id),
      workDate: row.workDate,
      reasonCode: row.reasonCode,
      note: row.note,
      employee: {
        id: Number(row.employee.id),
        displayName: row.employee.displayName,
        employeeCode: row.employee.employeeCode,
      },
      recordedBy: row.approvedBy?.employee?.displayName ?? null,
      createdAt: row.createdAt,
    })),
    meta: { page, limit, total: count },
  };
}

/** Excuses every working day of the range for one employee; days already excused are skipped. */
export async function addExceptions(auth, { employeeId, from, to, reasonCode, note }, req) {
  if (to < from) throw fieldError('to', 'The last day cannot be before the first day.');
  if (daysBetween(from, to) >= MAX_RANGE_DAYS) throw fieldError('to', `Choose at most ${MAX_RANGE_DAYS} days.`);
  const calendar = await getCalendar();
  if (!calendar) throw new AppError(409, 'CALENDAR_NOT_SET_UP', 'Set up the work calendar first.');

  const allowed = await excusableIds(auth);
  const employee = await Employee.findByPk(employeeId);
  if (!employee || (allowed && !allowed.includes(Number(employeeId)))) {
    throw fieldError('employeeId', 'Choose someone from your team.');
  }

  const workingDays = datesBetween(from, to).filter((date) => isWorkingDay(calendar, date));
  if (workingDays.length === 0) throw fieldError('from', 'There are no working days in this range.');

  const created = await sequelize.transaction(async (transaction) => {
    const existing = await DailyReportException.findAll({
      where: { employeeId, workDate: workingDays },
      attributes: ['workDate'],
      transaction,
    });
    const taken = new Set(existing.map((row) => row.workDate));
    const dates = workingDays.filter((date) => !taken.has(date));
    if (dates.length === 0) return 0;
    await DailyReportException.bulkCreate(
      dates.map((workDate) => ({
        employeeId,
        workDate,
        reasonCode,
        note: note ?? null,
        approvedByUserId: auth.user.id,
      })),
      { transaction },
    );
    // Recorded on the employee, so it shows in their history (no private note text in the audit).
    await recordAudit(
      {
        actorUserId: auth.user.id,
        requestId: req.id,
        action: 'DAYS_EXCUSED',
        resourceType: 'employee',
        resourceId: employeeId,
        newValue: { from, to, reasonCode, days: dates.length },
      },
      transaction,
    );
    // Saved past days that are now excused (D-70).
    await refreshSavedDays({ employeeId, dates, source: 'EXCUSE', transaction });
    return dates.length;
  });
  return { created, skipped: workingDays.length - created, workingDays: workingDays.length };
}

export async function removeException(auth, id, req) {
  const allowed = await excusableIds(auth);
  const row = await DailyReportException.findByPk(id);
  if (!row || (allowed && !allowed.includes(Number(row.employeeId)))) {
    throw new AppError(404, 'NOT_FOUND', 'Excused day not found.');
  }
  await sequelize.transaction(async (transaction) => {
    await row.destroy({ transaction });
    await recordAudit(
      {
        actorUserId: auth.user.id,
        requestId: req.id,
        action: 'EXCUSED_DAY_REMOVED',
        resourceType: 'employee',
        resourceId: row.employeeId,
        oldValue: { workDate: row.workDate, reasonCode: row.reasonCode },
      },
      transaction,
    );
    await refreshSavedDays({ employeeId: row.employeeId, dates: [row.workDate], source: 'EXCUSE', transaction });
  });
}
