import ExcelJS from 'exceljs';
import { Op } from 'sequelize';
import {
  AttendanceDay,
  AttendancePunch,
  CostCenter,
  Department,
  Designation,
  Employee,
  EmployeeEmploymentRecord,
  EmployeeEntityAssignment,
  EmployeeType,
  EmploymentStatus,
  EntityHoliday,
  Grade,
  HrRequest,
  LeaveRequest,
  OrgLocation,
  PayrollEmployee,
  PayrollRun,
} from '../../database/models/index.js';
import { getEmployeeScope, isInScope } from '../../services/scope.service.js';
import { addDays, localDate, localTime } from '../../utils/workTime.js';
import { requireEntityAccess } from './hrms.service.js';
import { entityEmployees } from './schedule.service.js';

/**
 * Stage 14A — the entity HRMS dashboard (row 170) and the employee and organisation report (row 172). Both read
 * stored data only and count only people in the viewer's scope; payroll figures only for payroll users.
 */

const covers = (a, date) => a.effectiveFrom <= date && (a.effectiveTo === null || a.effectiveTo >= date);

/** Today in one entity, for the people the viewer looks after. */
export async function getDashboard(auth, { entityId }) {
  const entity = await requireEntityAccess(auth, entityId);
  const today = localDate(new Date(), entity.timezone);
  const scope = await getEmployeeScope(auth);
  const active = await entityEmployees(auth, entity, today, today);
  const ids = active.map((p) => Number(p.employee.id));

  // Inactive people are no longer counted here: they appear only in the Employees module (2026-12-02).
  const days = ids.length
    ? await AttendanceDay.findAll({
        where: { entityId: entity.id, attendanceDate: today, employeeId: ids },
        attributes: ['statusCode', 'lateApplicableMinutes', 'effectiveInAt', 'scheduledStartAt', 'ruleSnapshotJson'],
      })
    : [];
  const status = (codes) => days.filter((d) => codes.includes(d.statusCode)).length;

  const [requestsWaiting, leaveWaiting, holidays] = await Promise.all([
    ids.length ? HrRequest.count({ where: { entityId: entity.id, status: 'PENDING', employeeId: ids } }) : 0,
    ids.length ? LeaveRequest.count({ where: { entityId: entity.id, status: 'PENDING', employeeId: ids } }) : 0,
    EntityHoliday.findAll({
      where: { entityId: entity.id, status: 'ACTIVE', holidayDate: { [Op.between]: [today, addDays(today, 30)] } },
      order: [['holidayDate', 'ASC']],
      limit: 10,
    }),
  ]);

  const dashboard = {
    entity: { id: Number(entity.id), code: entity.code, name: entity.name },
    date: today,
    people: { active: ids.length },
    today: {
      recorded: days.length,
      present: status(['PRESENT']),
      halfDay: status(['HALF_DAY']),
      absent: status(['ABSENT']),
      onLeave: status(['LEAVE']),
      late: days.filter((d) => d.lateApplicableMinutes > 0).length,
      missingPunch: status(['MISSING_PUNCH']),
      pendingReview: status(['PENDING']),
      ...arrivalsToday(days, entity.timezone),
    },
    recentPunches: await recentPunches(entity, ids, active, today),
    waiting: { requests: requestsWaiting, leave: leaveWaiting },
    holidays: holidays.map((h) => ({ date: h.holidayDate, name: h.name })),
    trend: await attendanceTrend(entity.id, ids, today),
    payroll: null,
  };

  // Row 170: the payroll summary only for payroll-authorised people.
  if (auth.permissions.has('payroll_runs.view')) {
    const run = await PayrollRun.findOne({ where: { entityId: entity.id }, order: [['periodMonth', 'DESC']] });
    if (run) {
      const rows = await PayrollEmployee.findAll({
        where: { runId: run.id, ...(scope.all ? {} : { employeeId: scope.employeeIds }) },
        attributes: ['netPay', 'gross'],
      });
      dashboard.payroll = {
        runId: Number(run.id),
        periodMonth: run.periodMonth,
        status: run.status,
        people: rows.length,
        gross: rows.reduce((s, r) => s + Number(r.gross), 0).toFixed(2),
        netPay: rows.reduce((s, r) => s + Number(r.netPay), 0).toFixed(2),
      };
    }
  }
  return dashboard;
}

/**
 * Stage 21A — the check-in flow and late arrivals of today, from the calculated days (no new data):
 *  - lateAvgMinutes: average minutes past the grace period of the people who are late (null when nobody is)
 *  - arrivals: first check-ins in 15-minute buckets (local time) from the earliest arrival, at most 24 buckets
 *    (later arrivals count in the last one), each split into on time and late
 *  - graceCutoff: the most common "shift start + grace period" of today ('HH:MM' local), or null
 */
const BUCKET_MINUTES = 15;
const MAX_BUCKETS = 24;
const minutesOf = (hhmm) => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3, 5));
const hhmm = (minutes) =>
  `${String(Math.floor(minutes / 60) % 24).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;

export function arrivalsToday(days, timeZone) {
  const late = days.filter((d) => d.lateApplicableMinutes > 0);
  const lateAvgMinutes = late.length
    ? Math.round(late.reduce((s, d) => s + Number(d.lateApplicableMinutes), 0) / late.length)
    : null;

  const arrived = days
    .filter((d) => d.effectiveInAt)
    .map((d) => ({ at: minutesOf(localTime(new Date(d.effectiveInAt), timeZone)), late: d.lateApplicableMinutes > 0 }));
  let arrivals = [];
  if (arrived.length) {
    const start = Math.floor(Math.min(...arrived.map((a) => a.at)) / BUCKET_MINUTES) * BUCKET_MINUTES;
    const end = Math.max(...arrived.map((a) => a.at));
    const count = Math.min(MAX_BUCKETS, Math.floor((end - start) / BUCKET_MINUTES) + 1);
    arrivals = Array.from({ length: count }, (_, i) => ({
      from: hhmm(start + i * BUCKET_MINUTES),
      onTime: 0,
      late: 0,
    }));
    for (const a of arrived) {
      const bucket = arrivals[Math.min(count - 1, Math.floor((a.at - start) / BUCKET_MINUTES))];
      bucket[a.late ? 'late' : 'onTime'] += 1;
    }
  }

  const cutoffs = new Map();
  for (const d of days) {
    if (!d.scheduledStartAt) continue;
    const grace = Number(d.ruleSnapshotJson?.policy?.graceInMinutes ?? 0);
    const cutoff = hhmm((minutesOf(localTime(new Date(d.scheduledStartAt), timeZone)) + grace) % 1440);
    cutoffs.set(cutoff, (cutoffs.get(cutoff) ?? 0) + 1);
  }
  const graceCutoff = [...cutoffs.entries()].sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1))[0]?.[0] ?? null;
  return { lateAvgMinutes, arrivals, graceCutoff };
}

/**
 * Stage 21A — the LIVE feed: today's latest 20 punches of the viewer's own people, newest first, with the
 * person's name. IN / OUT as recorded; a device punch without a direction counts as IN when it is the person's
 * first punch of the day, otherwise PUNCH. Voided punches are left out.
 */
const FEED_SIZE = 20;
async function recentPunches(entity, ids, active, today) {
  if (!ids.length) return [];
  const punches = await AttendancePunch.findAll({
    where: { entityId: entity.id, attendanceDate: today, employeeId: ids, voidedAt: null },
    attributes: ['id', 'employeeId', 'punchAt', 'punchType'],
    order: [
      ['punchAt', 'ASC'],
      ['id', 'ASC'],
    ],
  });
  const names = new Map(active.map((p) => [Number(p.employee.id), p.employee.displayName]));
  const seen = new Set();
  const feed = punches.map((p) => {
    const employeeId = Number(p.employeeId);
    const first = !seen.has(employeeId);
    seen.add(employeeId);
    let kind = 'PUNCH';
    if (p.punchType === 'IN' || p.punchType === 'OUT') kind = p.punchType;
    else if (first) kind = 'IN';
    return {
      id: Number(p.id),
      employee: { id: employeeId, displayName: names.get(employeeId) ?? null },
      at: new Date(p.punchAt).toISOString(),
      time: localTime(new Date(p.punchAt), entity.timezone),
      kind,
    };
  });
  return feed.reverse().slice(0, FEED_SIZE);
}

/**
 * Stage 18E — the last 14 days (today included) for the dashboard sparklines: per date the same counts as `today`
 * (present, half day, absent, on leave, late), for the same people. Stored days only; a date with nothing calculated
 * yet has zeros. One query, read-only.
 */
const TREND_DAYS = 14;
async function attendanceTrend(entityId, ids, today) {
  const from = addDays(today, -(TREND_DAYS - 1));
  const rows = ids.length
    ? await AttendanceDay.findAll({
        where: { entityId, employeeId: ids, attendanceDate: { [Op.between]: [from, today] } },
        attributes: ['attendanceDate', 'statusCode', 'lateApplicableMinutes'],
      })
    : [];
  return Array.from({ length: TREND_DAYS }, (_, i) => {
    const date = addDays(from, i);
    const day = rows.filter((r) => r.attendanceDate === date);
    const count = (code) => day.filter((r) => r.statusCode === code).length;
    return {
      date,
      present: count('PRESENT'),
      halfDay: count('HALF_DAY'),
      absent: count('ABSENT'),
      onLeave: count('LEAVE'),
      late: day.filter((r) => r.lateApplicableMinutes > 0).length,
    };
  });
}

/* ---------------- Employee and organisation report (row 172) ---------------- */

const recordInclude = () => [
  { model: OrgLocation, as: 'location', attributes: ['id', 'code', 'name'] },
  { model: Department, as: 'department', attributes: ['id', 'code', 'name'] },
  { model: Designation, as: 'designation', attributes: ['id', 'code', 'name'] },
  { model: EmployeeType, as: 'employeeType', attributes: ['id', 'code', 'name'] },
  { model: Grade, as: 'grade', attributes: ['id', 'code', 'name'] },
  { model: CostCenter, as: 'costCenter', attributes: ['id', 'code', 'name'] },
  { model: EmploymentStatus, as: 'employmentStatus', attributes: ['id', 'code', 'label'] },
];

export const PEOPLE_COLUMNS = [
  { key: 'employeeCode', header: 'Employee code', width: 14 },
  { key: 'name', header: 'Name', width: 28 },
  { key: 'status', header: 'Account status', width: 14 },
  { key: 'employmentStatus', header: 'Employment status', width: 18 },
  { key: 'designation', header: 'Designation', width: 22 },
  { key: 'department', header: 'Department', width: 22 },
  { key: 'location', header: 'Location', width: 20 },
  { key: 'employeeType', header: 'Employee type', width: 16 },
  { key: 'grade', header: 'Grade', width: 12 },
  { key: 'costCenter', header: 'Cost centre', width: 16 },
  { key: 'manager', header: 'Reporting manager', width: 26 },
  { key: 'joiningDate', header: 'Joining date', width: 13 },
  { key: 'primary', header: 'Primary entity', width: 13 },
];

/**
 * People of an entity with their organisation details from the employment record in force (11B). Only work
 * information: no personal details, statutory numbers or salary (row 172). Active people only (2026-12-02).
 */
export async function peopleReport(auth, { entityId, departmentId, locationId, designationId }) {
  const entity = await requireEntityAccess(auth, entityId);
  const today = localDate(new Date(), entity.timezone);
  const scope = await getEmployeeScope(auth);
  const assignments = await EmployeeEntityAssignment.findAll({
    where: { entityId: entity.id },
    include: [
      {
        model: Employee,
        as: 'employee',
        attributes: ['id', 'displayName', 'employeeCode', 'status', 'hiredOn', 'managerEmployeeId'],
        // Only active people (product owner, 2026-12-02: inactive people appear only in the Employees module).
        where: { status: 'ACTIVE' },
      },
    ],
    order: [['effectiveFrom', 'DESC']],
  });
  const people = new Map();
  for (const a of assignments) {
    const id = Number(a.employeeId);
    if (!isInScope(scope, id)) continue;
    // Active people: only those assigned today; inactive people: their latest assignment.
    if (a.employee.status === 'ACTIVE' && !covers(a, today)) continue;
    if (!people.has(id)) people.set(id, a);
  }
  const ids = [...people.keys()];
  const records = ids.length
    ? await EmployeeEmploymentRecord.findAll({
        where: { entityId: entity.id, employeeId: ids, effectiveFrom: { [Op.lte]: today } },
        include: recordInclude(),
        order: [['effectiveFrom', 'DESC']],
      })
    : [];
  const current = new Map();
  const joining = new Map();
  for (const r of records) {
    const id = Number(r.employeeId);
    if (!current.has(id)) current.set(id, r);
    if (r.changeType === 'JOINING') joining.set(id, r.effectiveFrom);
  }
  const managerIds = [...new Set([...people.values()].map((a) => a.employee.managerEmployeeId).filter(Boolean))];
  const managers = new Map(
    (await Employee.findAll({ where: { id: managerIds }, attributes: ['id', 'displayName'] })).map((m) => [
      Number(m.id),
      m.displayName,
    ]),
  );

  const rows = [];
  for (const [id, a] of people) {
    const r = current.get(id);
    if (departmentId && Number(r?.departmentId) !== Number(departmentId)) continue;
    if (locationId && Number(r?.locationId) !== Number(locationId)) continue;
    if (designationId && Number(r?.designationId) !== Number(designationId)) continue;
    rows.push({
      employeeId: id,
      employeeCode: a.employee.employeeCode,
      name: a.employee.displayName,
      status: a.employee.status,
      employmentStatus: r?.employmentStatus?.label ?? null,
      designation: r?.designation?.name ?? null,
      department: r?.department?.name ?? null,
      location: r?.location?.name ?? null,
      employeeType: r?.employeeType?.name ?? null,
      grade: r?.grade?.name ?? null,
      costCenter: r?.costCenter?.name ?? null,
      manager: managers.get(Number(a.employee.managerEmployeeId)) ?? null,
      joiningDate: joining.get(id) ?? a.employee.hiredOn ?? null,
      primary: a.isPrimary ? 'Yes' : 'No',
    });
  }
  rows.sort((x, y) => x.name.localeCompare(y.name));
  return { entity: { id: Number(entity.id), code: entity.code, name: entity.name }, date: today, rows };
}

/** The report as an Excel file (row 182). */
export async function peopleReportXlsx(auth, query) {
  const report = await peopleReport(auth, query);
  const book = new ExcelJS.Workbook();
  book.creator = 'OlivePulse';
  const sheet = book.addWorksheet('People');
  sheet.columns = PEOPLE_COLUMNS.map((c) => ({ header: c.header, key: c.key, width: c.width }));
  sheet.getRow(1).font = { bold: true };
  sheet.views = [{ state: 'frozen', ySplit: 1 }];
  for (const row of report.rows) sheet.addRow(row);
  return {
    buffer: Buffer.from(await book.xlsx.writeBuffer()),
    name: `people-${report.entity.code}-${report.date}.xlsx`,
  };
}
