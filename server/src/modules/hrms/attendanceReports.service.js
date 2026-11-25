import ExcelJS from 'exceljs';
import { Op } from 'sequelize';
import { AttendanceDay, AttendanceDayRevision, Employee, User } from '../../database/models/index.js';
import { getEmployeeScope } from '../../services/scope.service.js';
import { AppError } from '../../utils/AppError.js';
import { daysBetween } from '../../utils/workTime.js';
import { requireEntityAccess } from './hrms.service.js';

/**
 * Attendance reports (spreadsheet rows 173, 174, 181, 182): the stored calculation results (never recalculated for
 * a report), only people in the viewer's scope, as JSON for the screen or as an Excel file.
 */

const MAX_DAYS = 62;
const MAX_ROWS = 20000;
export const EXCEPTION_TYPES = ['late', 'early', 'short', 'missing', 'review'];

const STATUS_LABELS = {
  PRESENT: 'Present',
  HALF_DAY: 'Half day',
  ABSENT: 'Absent',
  LEAVE: 'On leave',
  HOLIDAY: 'Holiday',
  WEEK_OFF: 'Weekly off',
  MISSING_PUNCH: 'Missing punch',
  PENDING: 'Pending review',
};

async function prepare(auth, { entityId, from, to }) {
  const entity = await requireEntityAccess(auth, entityId);
  if (to < from) throw invalid('to', 'The end date cannot be before the start date.');
  if (daysBetween(from, to) >= MAX_DAYS) throw invalid('to', `Choose at most ${MAX_DAYS} days.`);
  const scope = await getEmployeeScope(auth);
  return { entity, employeeWhere: scope.all ? {} : { employeeId: scope.employeeIds } };
}
const invalid = (field, message) =>
  new AppError(400, 'VALIDATION_ERROR', 'Some fields are not valid.', [{ field, message }]);

/** Wall-clock time of an instant in the entity zone, "HH:MM", with "+1" when it is after the attendance date. */
function timeOf(instant, timeZone, date) {
  if (!instant) return '';
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(instant);
  const get = (t) => parts.find((p) => p.type === t)?.value;
  const day = `${get('year')}-${get('month')}-${get('day')}`;
  return `${get('hour')}:${get('minute')}${day > date ? ' +1' : ''}`;
}

const dayRow = (d, tz) => ({
  employeeId: Number(d.employeeId),
  employeeCode: d.employee.employeeCode,
  employeeName: d.employee.displayName,
  date: d.attendanceDate,
  shift: d.ruleSnapshotJson?.shift?.code ?? '',
  in: timeOf(d.effectiveInAt, tz, d.attendanceDate),
  out: timeOf(d.effectiveOutAt, tz, d.attendanceDate),
  workedMinutes: d.workedMinutes,
  expectedMinutes: d.expectedMinutes,
  lateMinutes: d.lateMinutes,
  lateApplicableMinutes: d.lateApplicableMinutes,
  earlyMinutes: d.earlyMinutes,
  earlyApplicableMinutes: d.earlyApplicableMinutes,
  shortMinutes: d.shortMinutes,
  status: d.statusCode,
  statusLabel: STATUS_LABELS[d.statusCode] ?? d.statusCode,
  payableUnits: Number(d.payableUnits),
  needsReview: d.needsReview,
  reviewReason: d.reviewReason ?? '',
  corrected: d.hasManualOverride,
});

const EXCEPTION_WHERE = {
  late: { lateApplicableMinutes: { [Op.gt]: 0 } },
  early: { earlyApplicableMinutes: { [Op.gt]: 0 } },
  short: { shortMinutes: { [Op.gt]: 0 } },
  missing: { statusCode: 'MISSING_PUNCH' },
  review: { needsReview: true },
};

/** Daily / monthly attendance (row 173) or one exception list (row 174: late, early, short, missing, review). */
export async function attendanceRows(auth, { entityId, from, to, type }) {
  const { entity, employeeWhere } = await prepare(auth, { entityId, from, to });
  const days = await AttendanceDay.findAll({
    where: {
      entityId: entity.id,
      attendanceDate: { [Op.between]: [from, to] },
      ...employeeWhere,
      ...(type ? EXCEPTION_WHERE[type] : {}),
    },
    include: [{ model: Employee, as: 'employee', attributes: ['employeeCode', 'displayName'] }],
    order: [
      ['attendanceDate', 'ASC'],
      [{ model: Employee, as: 'employee' }, 'displayName', 'ASC'],
    ],
    limit: MAX_ROWS + 1,
  });
  if (days.length > MAX_ROWS) throw new AppError(400, 'TOO_MANY_ROWS', 'Too many rows: choose a shorter period.');
  const rows = days.map((d) => dayRow(d, entity.timezone));
  return {
    entity: { id: Number(entity.id), code: entity.code, name: entity.name },
    from,
    to,
    type: type ?? null,
    rows,
    totals: {
      days: rows.length,
      workedMinutes: rows.reduce((s, r) => s + r.workedMinutes, 0),
      payableUnits: rows.reduce((s, r) => s + r.payableUnits, 0),
      lateApplicableMinutes: rows.reduce((s, r) => s + r.lateApplicableMinutes, 0),
      shortMinutes: rows.reduce((s, r) => s + r.shortMinutes, 0),
    },
  };
}

/** Manual corrections and imports (row 181): who changed which day, when, why, and the result before → after. */
export async function correctionRows(auth, { entityId, from, to }) {
  const { entity, employeeWhere } = await prepare(auth, { entityId, from, to });
  const revisions = await AttendanceDayRevision.findAll({
    where: { action: { [Op.in]: ['CREATE', 'CORRECT'] }, actorUserId: { [Op.ne]: null } },
    include: [
      {
        model: AttendanceDay,
        as: 'day',
        required: true,
        attributes: ['employeeId', 'attendanceDate'],
        where: { entityId: entity.id, attendanceDate: { [Op.between]: [from, to] }, ...employeeWhere },
        include: [{ model: Employee, as: 'employee', attributes: ['employeeCode', 'displayName'] }],
      },
      {
        model: User,
        as: 'actor',
        attributes: ['id'],
        include: [{ model: Employee, as: 'employee', attributes: ['displayName'] }],
      },
    ],
    order: [['id', 'DESC']],
    limit: MAX_ROWS + 1,
  });
  if (revisions.length > MAX_ROWS) throw new AppError(400, 'TOO_MANY_ROWS', 'Too many rows: choose a shorter period.');
  return {
    entity: { id: Number(entity.id), code: entity.code, name: entity.name },
    from,
    to,
    rows: revisions.map((r) => ({
      id: Number(r.id),
      employeeId: Number(r.day.employeeId),
      employeeCode: r.day.employee.employeeCode,
      employeeName: r.day.employee.displayName,
      date: r.day.attendanceDate,
      action: r.action,
      changedBy: r.actor?.employee?.displayName ?? '',
      changedAt: r.createdAt,
      reason: r.reason ?? '',
      statusBefore: r.beforeJson ? (STATUS_LABELS[r.beforeJson.statusCode] ?? r.beforeJson.statusCode) : '',
      statusAfter: STATUS_LABELS[r.afterJson.statusCode] ?? r.afterJson.statusCode,
      workedBefore: r.beforeJson?.workedMinutes ?? null,
      workedAfter: r.afterJson.workedMinutes,
    })),
  };
}

/** One sheet with a bold header from rows of objects and [key, header] columns. */
export async function toWorkbook(title, columns, rows) {
  const book = new ExcelJS.Workbook();
  book.creator = 'OlivePulse';
  const sheet = book.addWorksheet(title.slice(0, 31));
  sheet.columns = columns.map(([key, header]) => ({ key, header, width: Math.max(12, header.length + 2) }));
  sheet.getRow(1).font = { bold: true };
  sheet.views = [{ state: 'frozen', ySplit: 1 }];
  for (const row of rows) sheet.addRow(Object.fromEntries(columns.map(([key]) => [key, row[key]])));
  return Buffer.from(await book.xlsx.writeBuffer());
}

export const DAY_COLUMNS = [
  ['date', 'Date'],
  ['employeeCode', 'Code'],
  ['employeeName', 'Name'],
  ['shift', 'Shift'],
  ['in', 'In'],
  ['out', 'Out'],
  ['workedMinutes', 'Worked (min)'],
  ['expectedMinutes', 'Expected (min)'],
  ['lateMinutes', 'Late (min)'],
  ['lateApplicableMinutes', 'Late counted (min)'],
  ['earlyMinutes', 'Early (min)'],
  ['earlyApplicableMinutes', 'Early counted (min)'],
  ['shortMinutes', 'Short (min)'],
  ['statusLabel', 'Result'],
  ['payableUnits', 'Payable'],
  ['reviewReason', 'To check'],
];
export const CORRECTION_COLUMNS = [
  ['date', 'Date'],
  ['employeeCode', 'Code'],
  ['employeeName', 'Name'],
  ['action', 'Action'],
  ['statusBefore', 'Result before'],
  ['statusAfter', 'Result after'],
  ['workedBefore', 'Worked before (min)'],
  ['workedAfter', 'Worked after (min)'],
  ['changedBy', 'Changed by'],
  ['changedAt', 'Changed at'],
  ['reason', 'Reason'],
];
