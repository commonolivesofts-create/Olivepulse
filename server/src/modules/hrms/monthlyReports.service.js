import ExcelJS from 'exceljs';
import { Op } from 'sequelize';
import {
  AttendanceDay,
  AttendancePunch,
  HrRequest,
  LeaveRequest,
  LeaveRequestDay,
  RequestType,
} from '../../database/models/index.js';
import { buildTablePdf } from '../../services/tablePdf.js';
import { AppError } from '../../utils/AppError.js';
import { datesBetween, daysBetween, localDate } from '../../utils/workTime.js';
import { requireEntityAccess } from './hrms.service.js';
import { entityEmployees, loadScheduleData, resolveDay } from './schedule.service.js';

/**
 * Stage 14B — attendance reports from the calculated days (never recalculated on export, row 174):
 *   monthly summary per person (row 173) and work on weekly offs and holidays (row 175).
 */

const monthRange = (month) => {
  const [y, m] = month.split('-').map(Number);
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return { from: `${month}-01`, to: `${month}-${String(last).padStart(2, '0')}` };
};
const hours = (minutes) => `${Math.floor(minutes / 60)}:${String(minutes % 60).padStart(2, '0')}`;

export const MONTHLY_COLUMNS = [
  { key: 'employeeCode', header: 'Code', width: 1.1 },
  { key: 'name', header: 'Name', width: 2.6 },
  { key: 'present', header: 'Present', width: 0.9, align: 'right' },
  { key: 'halfDay', header: 'Half day', width: 0.9, align: 'right' },
  { key: 'absent', header: 'Absent', width: 0.9, align: 'right' },
  { key: 'leave', header: 'Leave', width: 0.9, align: 'right' },
  { key: 'holiday', header: 'Holiday', width: 0.9, align: 'right' },
  { key: 'weekOff', header: 'Week off', width: 0.9, align: 'right' },
  { key: 'unresolved', header: 'To review', width: 0.9, align: 'right' },
  { key: 'workedHours', header: 'Worked h', width: 1, align: 'right' },
  { key: 'lateMinutes', header: 'Late min', width: 0.9, align: 'right' },
  { key: 'earlyMinutes', header: 'Early min', width: 0.9, align: 'right' },
  { key: 'shortMinutes', header: 'Short min', width: 0.9, align: 'right' },
  { key: 'payableDays', header: 'Payable days', width: 1, align: 'right' },
];

/** One row per person in scope: days by status, worked hours, late / early / short minutes, payable days. */
export async function monthlySummary(auth, { entityId, month }) {
  const entity = await requireEntityAccess(auth, entityId);
  const { from, to } = monthRange(month);
  const people = await entityEmployees(auth, entity, from, to);
  const ids = people.map((p) => Number(p.employee.id));
  const days = ids.length
    ? await AttendanceDay.findAll({
        where: { entityId: entity.id, employeeId: ids, attendanceDate: { [Op.between]: [from, to] } },
        attributes: [
          'employeeId',
          'statusCode',
          'workedMinutes',
          'lateApplicableMinutes',
          'earlyApplicableMinutes',
          'shortMinutes',
          'payableUnits',
        ],
      })
    : [];
  const byPerson = new Map(ids.map((id) => [id, []]));
  for (const d of days) byPerson.get(Number(d.employeeId))?.push(d);
  const rows = people.map(({ employee }) => {
    const list = byPerson.get(Number(employee.id)) ?? [];
    const count = (codes) => list.filter((d) => codes.includes(d.statusCode)).length;
    const sum = (key) => list.reduce((s, d) => s + Number(d[key] ?? 0), 0);
    const worked = sum('workedMinutes');
    return {
      employeeId: Number(employee.id),
      employeeCode: employee.employeeCode,
      name: employee.displayName,
      present: count(['PRESENT']),
      halfDay: count(['HALF_DAY']),
      absent: count(['ABSENT']),
      leave: count(['LEAVE']),
      holiday: count(['HOLIDAY']),
      weekOff: count(['WEEK_OFF']),
      unresolved: count(['MISSING_PUNCH', 'PENDING']),
      calculatedDays: list.length,
      workedMinutes: worked,
      workedHours: hours(worked),
      lateMinutes: sum('lateApplicableMinutes'),
      earlyMinutes: sum('earlyApplicableMinutes'),
      shortMinutes: sum('shortMinutes'),
      payableDays: Math.round(sum('payableUnits') * 100) / 100,
    };
  });
  return {
    entity: { id: Number(entity.id), code: entity.code, name: entity.name },
    month,
    from,
    to,
    daysInMonth: daysBetween(from, to) + 1,
    rows,
  };
}

export const OFF_DAY_COLUMNS = [
  { key: 'date', header: 'Date', width: 1.1 },
  { key: 'employeeCode', header: 'Code', width: 1 },
  { key: 'name', header: 'Name', width: 2.4 },
  { key: 'dayType', header: 'Day', width: 1 },
  { key: 'workedHours', header: 'Worked h', width: 0.9, align: 'right' },
  { key: 'approvedOvertimeMinutes', header: 'Approved OT min', width: 1.2, align: 'right' },
  { key: 'overtimeRequest', header: 'OT request', width: 1.2 },
];

/**
 * Days worked on a weekly off or a holiday (row 175), with the approved overtime of that day beside it, so payable
 * overtime (approved) is told apart from extra work that was only recorded.
 */
export async function offDayWork(auth, { entityId, from, to }) {
  const entity = await requireEntityAccess(auth, entityId);
  if (daysBetween(from, to) > 92) throw new AppError(400, 'RANGE_TOO_LONG', 'Choose at most 93 days.');
  const people = await entityEmployees(auth, entity, from, to);
  const byId = new Map(people.map((p) => [Number(p.employee.id), p.employee]));
  const ids = [...byId.keys()];
  const days = ids.length
    ? await AttendanceDay.findAll({
        where: {
          entityId: entity.id,
          employeeId: ids,
          attendanceDate: { [Op.between]: [from, to] },
          statusCode: ['WEEK_OFF', 'HOLIDAY'],
          workedMinutes: { [Op.gt]: 0 },
        },
        order: [['attendanceDate', 'ASC']],
      })
    : [];
  const overtime = ids.length
    ? await HrRequest.findAll({
        where: { entityId: entity.id, employeeId: ids, status: 'APPROVED', fromDate: { [Op.between]: [from, to] } },
        include: [{ model: RequestType, as: 'requestType', where: { kind: 'OVERTIME' }, attributes: [] }],
      })
    : [];
  const ot = new Map(overtime.map((r) => [`${r.employeeId}|${r.fromDate}`, r]));
  const rows = days.map((d) => {
    const e = byId.get(Number(d.employeeId));
    const request = ot.get(`${d.employeeId}|${d.attendanceDate}`);
    return {
      employeeId: Number(d.employeeId),
      employeeCode: e.employeeCode,
      name: e.displayName,
      date: d.attendanceDate,
      dayType: d.statusCode === 'HOLIDAY' ? 'Holiday' : 'Week off',
      workedMinutes: d.workedMinutes,
      workedHours: hours(d.workedMinutes),
      approvedOvertimeMinutes: request ? Number(request.detailsJson?.minutes ?? 0) : 0,
      overtimeRequest: request?.requestNo ?? null,
      overtimeRequestId: request ? Number(request.id) : null,
    };
  });
  return { entity: { id: Number(entity.id), code: entity.code, name: entity.name }, from, to, rows };
}

/* ---------------- Files ---------------- */

async function xlsx(sheetName, columns, rows) {
  const book = new ExcelJS.Workbook();
  book.creator = 'OlivePulse';
  const sheet = book.addWorksheet(sheetName);
  sheet.columns = columns.map((c) => ({ header: c.header, key: c.key, width: Math.max(10, c.header.length + 4) }));
  sheet.getRow(1).font = { bold: true };
  sheet.views = [{ state: 'frozen', ySplit: 1 }];
  for (const row of rows) sheet.addRow(row);
  return Buffer.from(await book.xlsx.writeBuffer());
}

export async function monthlySummaryFile(auth, query, format) {
  const report = await monthlySummary(auth, query);
  const name = `attendance-summary-${report.entity.code}-${report.month}`;
  if (format === 'pdf') {
    return {
      buffer: await buildTablePdf({
        title: `Monthly attendance summary · ${report.entity.name}`,
        subtitle: `${report.month} (${report.from} to ${report.to}) · ${report.rows.length} people · days as calculated`,
        columns: MONTHLY_COLUMNS,
        rows: report.rows,
        footnote:
          'To review = missing punches and days waiting for review. Payable days include paid leave, holidays and weekly offs.',
      }),
      name: `${name}.pdf`,
      type: 'application/pdf',
    };
  }
  return { buffer: await xlsx('Attendance summary', MONTHLY_COLUMNS, report.rows), name: `${name}.xlsx` };
}

export async function offDayWorkFile(auth, query) {
  const report = await offDayWork(auth, query);
  return {
    buffer: await xlsx('Off-day work', OFF_DAY_COLUMNS, report.rows),
    name: `off-day-work-${report.entity.code}-${report.from}-${report.to}.xlsx`,
  };
}

/* ---------------- Absent days ---------------- */

export const ABSENT_COLUMNS = [
  { key: 'employeeCode', header: 'Code', width: 1.1 },
  { key: 'name', header: 'Name', width: 2.4 },
  { key: 'workingDays', header: 'Working days', width: 1, align: 'right' },
  { key: 'absentDays', header: 'Absent days', width: 1, align: 'right' },
  { key: 'absentDates', header: 'Absent dates', width: 4 },
];

/**
 * Absent days per person for a month: a working day (not a weekly off, holiday or full day of approved leave,
 * inside the person's membership of the entity, up to today) with no active punch and no calculated attendance.
 * A day with half a day of approved leave and no punch counts as half absent. Days with no shift set up are treated
 * as working days and counted in `daysWithoutShift` so the screen can warn. Read-only: nothing is recalculated.
 */
export async function absentDays(auth, { entityId, month }) {
  const entity = await requireEntityAccess(auth, entityId);
  const { from, to: monthEnd } = monthRange(month);
  const today = localDate(new Date(), entity.timezone);
  const to = monthEnd < today ? monthEnd : today;
  const people = await entityEmployees(auth, entity, from, monthEnd);
  const ids = people.map((p) => Number(p.employee.id));
  const base = {
    entity: { id: Number(entity.id), code: entity.code, name: entity.name },
    month,
    from,
    to: monthEnd,
    countedTo: to < from ? null : to,
  };
  if (ids.length === 0 || to < from) return { ...base, daysWithoutShift: 0, rows: [] };

  const where = { entityId: entity.id, employeeId: ids, attendanceDate: { [Op.between]: [from, to] } };
  const [punches, days, leaves, schedule] = await Promise.all([
    AttendancePunch.findAll({ where: { ...where, voidedAt: null }, attributes: ['employeeId', 'attendanceDate'] }),
    AttendanceDay.findAll({ where, attributes: ['employeeId', 'attendanceDate', 'statusCode'] }),
    LeaveRequestDay.findAll({
      where: { employeeId: ids, leaveDate: { [Op.between]: [from, to] }, active: true, units: { [Op.gt]: 0 } },
      attributes: ['employeeId', 'leaveDate', 'units'],
      include: [
        { model: LeaveRequest, as: 'request', attributes: [], where: { status: 'APPROVED', entityId: entity.id } },
      ],
    }),
    loadScheduleData(entity, ids, from, to),
  ]);
  const key = (id, date) => `${Number(id)}|${date}`;
  const attended = new Set(punches.map((p) => key(p.employeeId, p.attendanceDate)));
  // A day set by hand (or calculated) to a non-absent status counts as attended even without punches.
  for (const d of days) {
    if (!['ABSENT', 'PENDING', 'NO_SHIFT'].includes(d.statusCode)) attended.add(key(d.employeeId, d.attendanceDate));
  }
  const leave = new Map();
  for (const l of leaves) {
    const k = key(l.employeeId, l.leaveDate);
    leave.set(k, Math.min(1, (leave.get(k) ?? 0) + Number(l.units)));
  }

  let daysWithoutShift = 0;
  const dates = datesBetween(from, to);
  const rows = people.map(({ employee, ranges }) => {
    const id = Number(employee.id);
    let workingDays = 0;
    let absent = 0;
    const absentDates = [];
    for (const date of dates) {
      if (!ranges.some((r) => r.effectiveFrom <= date && (r.effectiveTo === null || r.effectiveTo >= date))) continue;
      const { dayType } = resolveDay(schedule, id, date);
      if (dayType === 'WEEK_OFF' || dayType === 'HOLIDAY') continue;
      const leaveUnits = leave.get(key(id, date)) ?? 0;
      if (leaveUnits >= 1) continue;
      if (dayType === 'NO_SHIFT') daysWithoutShift += 1;
      workingDays += 1;
      if (attended.has(key(id, date))) continue;
      absent += 1 - leaveUnits;
      absentDates.push(leaveUnits > 0 ? `${date} (half)` : date);
    }
    return {
      employeeId: id,
      employeeCode: employee.employeeCode,
      name: employee.displayName,
      workingDays,
      absentDays: absent,
      absentDates: absentDates.join(', '),
    };
  });
  return { ...base, daysWithoutShift, rows };
}

export async function absentDaysFile(auth, query) {
  const report = await absentDays(auth, query);
  return {
    buffer: await xlsx('Absent days', ABSENT_COLUMNS, report.rows),
    name: `absent-days-${report.entity.code}-${report.month}.xlsx`,
  };
}
