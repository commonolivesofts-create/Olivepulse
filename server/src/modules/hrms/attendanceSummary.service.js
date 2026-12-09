import ExcelJS from 'exceljs';
import { Op } from 'sequelize';
import {
  AttendanceDay,
  Employee,
  EmployeeEntityAssignment,
  Entity,
  LeaveRequest,
  LeaveRequestDay,
} from '../../database/models/index.js';
import { buildTablePdf } from '../../services/tablePdf.js';
import { AppError } from '../../utils/AppError.js';
import { datesBetween, formatInstant, formatWorkDate, localDate } from '../../utils/workTime.js';
import { requireEntityAccess } from './hrms.service.js';
import { entityEmployees, loadScheduleData, resolveDay } from './schedule.service.js';
import { deductionsFor, monthsOfPeriod } from './attendanceDeductions.js';

/**
 * Attendance summary and detailed daily reports (enhancement stage 1, approved 2026-12-01).
 *
 * One way of counting days, used by every report: the stored result of the attendance engine (`attendance_days`) is
 * the source; a working day with no stored result and no punch counts as absent (the engine itself would say ABSENT).
 * Only dates inside the person's membership of the entity and up to today (entity time zone) are counted.
 *
 *   Working day   any counted day that is not a weekly off or holiday (approved leave days are working days)
 *   Present       PRESENT = 1 (0.5 with half a day of leave), HALF_DAY = 0.5
 *   Absent        ABSENT = 1 (0.5 with half a day of leave), HALF_DAY = 0.5
 *   Leave         LEAVE = 1, half a day of approved leave = 0.5 (paid or unpaid; leave is never absence)
 *   To review     MISSING_PUNCH and PENDING days (existing policy: no hours, no absence until reviewed)
 *   Missed min    the stored short minutes of the day (decision 2)
 *
 * Working = Present + Absent + Leave + To review. Nothing is recalculated or written.
 */

export const MONTH_NAMES = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];
const round2 = (n) => Math.round(n * 100) / 100;
const pad = (n) => String(n).padStart(2, '0');
const monthEnd = (year, m) => `${year}-${pad(m)}-${pad(new Date(Date.UTC(year, m, 0)).getUTCDate())}`;
export const monthName = (key) => `${MONTH_NAMES[Number(key.slice(5, 7)) - 1]} ${key.slice(0, 4)}`;
export const hoursText = (minutes) => `${Math.floor(minutes / 60)}:${pad(minutes % 60)}`;
const covers = (row, date) => row.effectiveFrom <= date && (row.effectiveTo === null || row.effectiveTo >= date);

const timeFormatters = new Map();
/** 'HH:MM' of an instant in the entity's time zone, with "+1" when it falls on the next day. */
function clock(instant, timeZone, date) {
  if (!instant) return null;
  if (!timeFormatters.has(timeZone)) {
    timeFormatters.set(
      timeZone,
      new Intl.DateTimeFormat('en-CA', {
        timeZone,
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
        hourCycle: 'h23',
      }),
    );
  }
  const parts = timeFormatters.get(timeZone).formatToParts(new Date(instant));
  const get = (type) => parts.find((p) => p.type === type)?.value;
  const time = `${get('hour')}:${get('minute')}`;
  return `${get('year')}-${get('month')}-${get('day')}` > date ? `${time} +1` : time;
}

const emptyCounts = () => ({
  workingDays: 0,
  present: 0,
  absent: 0,
  leave: 0,
  review: 0,
  workedMinutes: 0,
  missedMinutes: 0,
  deduction: 0,
  lateDays: 0,
});
function add(total, part) {
  for (const k of Object.keys(total)) total[k] = round2(total[k] + part[k]);
  return total;
}

/** The period of a filter: a whole year or one month; `countedTo` stops at today. */
export function periodOf(entity, { year, month }) {
  const from = month ? `${year}-${pad(month)}-01` : `${year}-01-01`;
  const to = month ? monthEnd(year, month) : `${year}-12-31`;
  const today = localDate(new Date(), entity.timezone);
  return { from, to, countedTo: to < today ? to : today };
}

/**
 * Every counted day of the people in [from, countedTo]: status, times, minutes and what it counts as.
 * @returns {Promise<{ days: Map<number, object[]>, noShiftDays: number }>}
 */
export async function countedDays(entity, people, from, countedTo, deductionByDay = null) {
  const result = new Map(people.map((p) => [Number(p.employee.id), []]));
  if (people.length === 0 || countedTo < from) return { days: result, noShiftDays: 0 };
  const ids = [...result.keys()];
  const [stored, leaves, schedule] = await Promise.all([
    AttendanceDay.findAll({
      where: { entityId: entity.id, employeeId: ids, attendanceDate: { [Op.between]: [from, countedTo] } },
      attributes: [
        'employeeId',
        'attendanceDate',
        'statusCode',
        'effectiveInAt',
        'effectiveOutAt',
        'workedMinutes',
        'shortMinutes',
        'lateApplicableMinutes',
      ],
    }),
    LeaveRequestDay.findAll({
      where: { employeeId: ids, leaveDate: { [Op.between]: [from, countedTo] }, active: true, units: { [Op.gt]: 0 } },
      attributes: ['employeeId', 'leaveDate', 'units'],
      include: [
        { model: LeaveRequest, as: 'request', attributes: [], where: { status: 'APPROVED', entityId: entity.id } },
      ],
    }),
    loadScheduleData(entity, ids, from, countedTo),
  ]);
  const key = (id, date) => `${Number(id)}|${date}`;
  const byKey = new Map(stored.map((d) => [key(d.employeeId, d.attendanceDate), d]));
  const leaveUnits = new Map();
  for (const l of leaves) {
    const k = key(l.employeeId, l.leaveDate);
    leaveUnits.set(k, Math.min(1, (leaveUnits.get(k) ?? 0) + Number(l.units)));
  }

  let noShiftDays = 0;
  const dates = datesBetween(from, countedTo);
  for (const { employee, ranges } of people) {
    const id = Number(employee.id);
    const list = result.get(id);
    for (const date of dates) {
      if (!ranges.some((r) => covers(r, date))) continue;
      const day = byKey.get(key(id, date));
      const leaveU = leaveUnits.get(key(id, date)) ?? 0;
      let statusCode = day?.statusCode;
      if (!day) {
        const { dayType } = resolveDay(schedule, id, date);
        if (dayType === 'NO_SHIFT') noShiftDays += 1;
        statusCode = dayType === 'WEEK_OFF' || dayType === 'HOLIDAY' ? dayType : leaveU >= 1 ? 'LEAVE' : 'ABSENT';
      }
      const c = emptyCounts();
      const half = leaveU > 0 && leaveU < 1 ? leaveU : 0;
      if (statusCode !== 'WEEK_OFF' && statusCode !== 'HOLIDAY') c.workingDays = 1;
      if (statusCode === 'LEAVE') c.leave = 1;
      else if (statusCode === 'PRESENT') Object.assign(c, { present: 1 - half, leave: half });
      else if (statusCode === 'HALF_DAY') Object.assign(c, { present: 0.5, absent: 0.5 });
      else if (statusCode === 'ABSENT') Object.assign(c, { absent: 1 - half, leave: half });
      else if (statusCode === 'MISSING_PUNCH' || statusCode === 'PENDING') c.review = 1;
      c.workedMinutes = day ? Number(day.workedMinutes ?? 0) : 0;
      c.missedMinutes = day ? Number(day.shortMinutes ?? 0) : 0;
      c.deduction = deductionByDay?.get(key(id, date)) ?? 0;
      c.lateDays = day && Number(day.lateApplicableMinutes ?? 0) > 0 ? 1 : 0;
      list.push({
        date,
        statusCode,
        calculated: Boolean(day),
        punchIn: clock(day?.effectiveInAt, entity.timezone, date),
        punchOut: clock(day?.effectiveOutAt, entity.timezone, date),
        // Stage 21E: minutes past the grace period (punctuality on the report centre); 0 when on time.
        lateMinutes: day ? Number(day.lateApplicableMinutes ?? 0) : 0,
        counts: c,
      });
    }
  }
  return { days: result, noShiftDays };
}

export const presentEntity = (e) => ({ id: Number(e.id), code: e.code, name: e.name, timezone: e.timezone });
export const presentEmployee = (e) => ({ id: Number(e.id), employeeCode: e.employeeCode, name: e.displayName });

/** Employees of the entity in the user's scope during the year: the employee filter's options. */
export async function reportEmployees(auth, { entityId, year }) {
  const entity = await requireEntityAccess(auth, entityId);
  const people = await entityEmployees(auth, entity, `${year}-01-01`, `${year}-12-31`);
  return people.map((p) => presentEmployee(p.employee));
}

/** The people of an admin report: the entity's people in scope, or the one chosen (out of scope = not found). */
export async function adminPeople(auth, { entityId, year, month, employeeId, sort = 'name', order = 'asc' }) {
  const entity = await requireEntityAccess(auth, entityId);
  const period = periodOf(entity, { year, month });
  let people = await entityEmployees(auth, entity, period.from, period.to);
  if (employeeId) {
    people = people.filter((p) => Number(p.employee.id) === Number(employeeId));
    if (people.length === 0) throw new AppError(404, 'NOT_FOUND', 'Employee not found in this entity.');
  }
  const field = sort === 'code' ? 'employeeCode' : 'displayName';
  people.sort((a, b) => a.employee[field].localeCompare(b.employee[field]) * (order === 'desc' ? -1 : 1));
  return { entity, period, people };
}

/** The employee's own entities in the period (decision 4): each is its own section, never mixed. */
export async function ownSections(auth, { year, month }) {
  const employeeId = Number(auth.employee.id);
  const rough = periodOf({ timezone: 'UTC' }, { year, month });
  const ranges = await EmployeeEntityAssignment.findAll({
    where: {
      employeeId,
      effectiveFrom: { [Op.lte]: rough.to },
      [Op.or]: [{ effectiveTo: null }, { effectiveTo: { [Op.gte]: rough.from } }],
    },
    order: [['effectiveFrom', 'ASC']],
  });
  const entityIds = [...new Set(ranges.map((r) => Number(r.entityId)))];
  const [entities, employee] = await Promise.all([
    Entity.findAll({ where: { id: entityIds } }),
    Employee.findByPk(employeeId, { attributes: ['id', 'employeeCode', 'displayName'] }),
  ]);
  return entityIds
    .map((id) => entities.find((e) => Number(e.id) === id))
    .filter(Boolean)
    .map((entity) => ({
      entity,
      period: periodOf(entity, { year, month }),
      people: [{ employee, ranges: ranges.filter((r) => Number(r.entityId) === Number(entity.id)) }],
    }));
}

/* ---------------- Monthly summary ---------------- */

/** One row per person and month: working, present, absent, leave, to-review days and minutes. */
export function summaryRows(people, days) {
  const rows = [];
  for (const { employee } of people) {
    const months = new Map();
    for (const d of days.get(Number(employee.id)) ?? []) {
      const m = d.date.slice(0, 7);
      if (!months.has(m)) months.set(m, emptyCounts());
      add(months.get(m), d.counts);
    }
    for (const [m, counts] of [...months.entries()].sort()) {
      rows.push({
        ...presentEmployee(employee),
        employeeId: Number(employee.id),
        month: m,
        monthName: MONTH_NAMES[Number(m.slice(5, 7)) - 1],
        year: Number(m.slice(0, 4)),
        ...counts,
        workedHours: hoursText(counts.workedMinutes),
      });
    }
  }
  return rows;
}

const sumRows = (rows) => {
  const total = rows.reduce((t, r) => add(t, r), emptyCounts());
  return { ...total, workedHours: hoursText(total.workedMinutes) };
};

/** Groups by employee (rows = months) or by month (rows = employees), with a subtotal per group. */
function groupSummary(rows, groupBy) {
  const groups = new Map();
  for (const r of rows) {
    const k = groupBy === 'month' ? r.month : r.employeeId;
    if (!groups.has(k)) {
      groups.set(k, {
        key: String(k),
        label: groupBy === 'month' ? monthName(r.month) : `${r.employeeCode} · ${r.name}`,
        employee: groupBy === 'month' ? null : { id: r.employeeId, employeeCode: r.employeeCode, name: r.name },
        month: groupBy === 'month' ? r.month : null,
        rows: [],
      });
    }
    groups.get(k).rows.push(r);
  }
  const list = [...groups.values()];
  if (groupBy === 'month') list.sort((a, b) => (a.month < b.month ? -1 : 1));
  let sr = 0;
  return list.map((g) => ({ ...g, rows: g.rows.map((r) => ({ ...r, sr: ++sr })), subtotal: sumRows(g.rows) }));
}

/** Admin summary: one entity; paged by employee (decision 7); the grand total always covers the whole selection. */
export async function attendanceSummary(auth, query, { paged = true } = {}) {
  const { entity, period, people } = await adminPeople(auth, query);
  const { days, noShiftDays } = await countedDays(entity, people, period.from, period.countedTo);
  const all = summaryRows(people, days);
  const page = paged ? (query.page ?? 1) : 1;
  const pageSize = paged ? (query.pageSize ?? 25) : people.length || 1;
  const onPage = new Set(people.slice((page - 1) * pageSize, page * pageSize).map((p) => Number(p.employee.id)));
  const groupBy = query.groupBy ?? 'employee';
  return {
    entity: presentEntity(entity),
    year: query.year,
    month: query.month ?? null,
    groupBy,
    employee: query.employeeId && people[0] ? presentEmployee(people[0].employee) : null,
    ...period,
    noShiftDays,
    groups: groupSummary(
      all.filter((r) => onPage.has(r.employeeId)),
      groupBy,
    ),
    grandTotal: sumRows(all),
    meta: { page, pageSize, total: people.length },
  };
}

/** Employee summary: own records only, grouped by month, one section per own entity. */
export async function mySummary(auth, query) {
  const sections = [];
  for (const { entity, period, people } of await ownSections(auth, query)) {
    const { days } = await countedDays(entity, people, period.from, period.countedTo);
    const rows = summaryRows(people, days);
    if (rows.length === 0) continue;
    sections.push({
      entity: presentEntity(entity),
      ...period,
      groups: groupSummary(rows, 'month'),
      grandTotal: sumRows(rows),
    });
  }
  return { year: query.year, month: query.month ?? null, sections };
}

/* ---------------- Detailed daily ---------------- */

/** Per-day deduction amounts (`${employeeId}|${date}` → amount) from the payroll months of the period. */
async function deductionByDay(entity, people, period) {
  const map = new Map();
  if (period.countedTo < period.from) return map;
  const today = localDate(new Date(), entity.timezone);
  const found = await deductionsFor(
    entity,
    people.map((p) => Number(p.employee.id)),
    monthsOfPeriod(period.from, period.countedTo),
    today,
  );
  for (const [k, d] of found) {
    const id = k.split('|')[0];
    for (const [date, amount] of d.perDay)
      map.set(`${id}|${date}`, Math.round(((map.get(`${id}|${date}`) ?? 0) + amount) * 100) / 100);
  }
  return map;
}

function dailyGroups(people, days) {
  return people
    .map(({ employee }) => {
      const list = days.get(Number(employee.id)) ?? [];
      if (list.length === 0) return null;
      const months = new Map();
      for (const d of list) {
        const m = d.date.slice(0, 7);
        if (!months.has(m)) months.set(m, []);
        months.get(m).push(d);
      }
      let sr = 0;
      const monthGroups = [...months.entries()].sort().map(([m, rows]) => ({
        month: m,
        label: monthName(m),
        rows: rows.map((d) => ({
          sr: ++sr,
          date: d.date,
          statusCode: d.statusCode,
          calculated: d.calculated,
          punchIn: d.punchIn,
          punchOut: d.punchOut,
          workedMinutes: d.counts.workedMinutes,
          totalHours: hoursText(d.counts.workedMinutes),
          missedMinutes: d.counts.missedMinutes,
          deduction: d.counts.deduction,
        })),
        subtotal: sumRows(rows.map((d) => d.counts)),
      }));
      return {
        employee: presentEmployee(employee),
        months: monthGroups,
        total: sumRows(list.map((d) => d.counts)),
      };
    })
    .filter(Boolean);
}

/** Admin daily: one group per employee (month subgroups when the whole year is chosen), entity grand total. */
export async function dailyAttendance(auth, query, { paged = true } = {}) {
  const { entity, period, people } = await adminPeople(auth, query);
  const page = paged ? (query.page ?? 1) : 1;
  const pageSize = paged ? (query.pageSize ?? 25) : people.length || 1;
  const showDeduction = auth.permissions.has('payroll_runs.view');
  const perDay = showDeduction ? await deductionByDay(entity, people, period) : null;
  const { days, noShiftDays } = await countedDays(entity, people, period.from, period.countedTo, perDay);
  const all = dailyGroups(people, days);
  return {
    showDeduction,
    entity: presentEntity(entity),
    year: query.year,
    month: query.month ?? null,
    employee: query.employeeId && people[0] ? presentEmployee(people[0].employee) : null,
    ...period,
    noShiftDays,
    groups: all.slice((page - 1) * pageSize, page * pageSize),
    grandTotal: sumRows(all.map((g) => g.total)),
    meta: { page, pageSize, total: all.length },
  };
}

/** Employee daily: own days only, one section per own entity. */
export async function myDaily(auth, query) {
  const showDeduction = auth.permissions.has('payslips.view_own');
  const sections = [];
  for (const { entity, period, people } of await ownSections(auth, query)) {
    const perDay = showDeduction ? await deductionByDay(entity, people, period) : null;
    const { days } = await countedDays(entity, people, period.from, period.countedTo, perDay);
    const groups = dailyGroups(people, days);
    if (groups.length === 0) continue;
    sections.push({ entity: presentEntity(entity), ...period, group: groups[0] });
  }
  return { showDeduction, year: query.year, month: query.month ?? null, sections };
}

/* ---------------- Files (filtered data only; same totals as the screen) ---------------- */

const STATUS_LABELS = {
  PRESENT: 'Present',
  HALF_DAY: 'Half day',
  ABSENT: 'Absent',
  LEAVE: 'Leave',
  HOLIDAY: 'Holiday',
  WEEK_OFF: 'Weekly off',
  MISSING_PUNCH: 'Missing punch',
  PENDING: 'Pending review',
};

export const SUMMARY_COLUMNS = [
  { key: 'sr', header: 'Sr', width: 0.5, align: 'right' },
  { key: 'employeeCode', header: 'Emp code', width: 1.1 },
  { key: 'name', header: 'Employee name', width: 2.4 },
  { key: 'monthName', header: 'Month', width: 1.1 },
  { key: 'year', header: 'Year', width: 0.7 },
  { key: 'workingDays', header: 'Working days', width: 1, align: 'right' },
  { key: 'present', header: 'Present', width: 0.9, align: 'right' },
  { key: 'absent', header: 'Absent', width: 0.9, align: 'right' },
  { key: 'leave', header: 'Leave', width: 0.8, align: 'right' },
  { key: 'review', header: 'To review', width: 0.9, align: 'right' },
];

export const DAILY_COLUMNS = [
  { key: 'sr', header: 'Sr', width: 0.5, align: 'right' },
  { key: 'date', header: 'Date', width: 1.1 },
  { key: 'status', header: 'Status', width: 1.3 },
  { key: 'punchIn', header: 'Punch in', width: 0.9 },
  { key: 'punchOut', header: 'Punch out', width: 0.9 },
  { key: 'totalHours', header: 'Total hours', width: 0.9, align: 'right' },
  { key: 'missedMinutes', header: 'Missed minutes', width: 1, align: 'right' },
];
const DAILY_DEDUCTION_COLUMN = { key: 'deductionText', header: 'Deduction', width: 1, align: 'right' };
const dailyColumns = (show) => (show ? [...DAILY_COLUMNS, DAILY_DEDUCTION_COLUMN] : DAILY_COLUMNS);

const totalLine = (label, t) => ({
  _bold: true,
  employeeCode: label,
  date: label,
  workingDays: t.workingDays,
  present: t.present,
  absent: t.absent,
  leave: t.leave,
  review: t.review,
  totalHours: t.workedHours,
  missedMinutes: t.missedMinutes,
});
const footLine = (label, t) => ({
  _bold: true,
  date: label,
  status: `Working ${t.workingDays} · Present ${t.present} · Absent ${t.absent}`,
  totalHours: t.workedHours,
  missedMinutes: t.missedMinutes,
  deductionText: t.deduction.toFixed(2),
});

function flattenSummary(sections) {
  const lines = [];
  for (const s of sections) {
    if (sections.length > 1) lines.push({ _bold: true, employeeCode: `Entity: ${s.entity.name}` });
    for (const g of s.groups) {
      lines.push({ _bold: true, employeeCode: g.label });
      lines.push(...g.rows);
      lines.push(totalLine('Subtotal', g.subtotal));
    }
    lines.push(totalLine(sections.length > 1 ? `Total · ${s.entity.code}` : 'Grand total', s.grandTotal));
  }
  return lines;
}

function flattenDaily(sections, admin) {
  const lines = [];
  for (const s of sections) {
    if (sections.length > 1) lines.push({ _bold: true, date: `Entity: ${s.entity.name}` });
    for (const g of s.groups) {
      lines.push({ _bold: true, date: `${g.employee.employeeCode} · ${g.employee.name}` });
      for (const m of g.months) {
        if (g.months.length > 1) lines.push({ _bold: true, date: m.label });
        lines.push(
          ...m.rows.map((r) => ({
            ...r,
            date: formatWorkDate(r.date),
            status: STATUS_LABELS[r.statusCode] ?? r.statusCode,
            deductionText: r.deduction.toFixed(2),
          })),
        );
        if (g.months.length > 1) lines.push(footLine(`${m.label} total`, m.subtotal));
      }
      lines.push(footLine('Employee total', g.total));
    }
    if (admin) lines.push(footLine('Entity grand total', s.grandTotal));
  }
  return lines;
}

async function workbook(title, subtitle, columns, lines) {
  const book = new ExcelJS.Workbook();
  book.creator = 'OlivePulse';
  const sheet = book.addWorksheet('Report');
  sheet.addRow([title]).font = { bold: true, size: 13 };
  sheet.addRow([subtitle]);
  sheet.addRow([]);
  const head = sheet.addRow(columns.map((c) => c.header));
  head.font = { bold: true };
  sheet.columns.forEach((col, i) => {
    col.width = Math.max(10, (columns[i]?.header.length ?? 8) + 4);
  });
  const nameColumn = columns.findIndex((c) => c.key === 'name');
  if (nameColumn >= 0) sheet.getColumn(nameColumn + 1).width = 28;
  sheet.getColumn(2).width = 26; // group headings and totals are written in the second column
  sheet.views = [{ state: 'frozen', ySplit: 4 }];
  for (const line of lines) {
    const row = sheet.addRow(columns.map((c) => line[c.key] ?? null));
    if (line._bold) row.font = { bold: true };
  }
  return Buffer.from(await book.xlsx.writeBuffer());
}

/**
 * The file heading (stage 4): period, counted-to date, the chosen employee and grouping, and when it was made —
 * so a printed page says exactly which filtered data it holds.
 */
export function periodText(r, timeZone = 'UTC') {
  return [
    r.month ? monthName(`${r.year}-${pad(r.month)}`) : `${r.year} · all months`,
    r.countedTo ? `counted to ${formatWorkDate(r.countedTo)}` : null,
    r.employee ? `employee ${r.employee.employeeCode} ${r.employee.name}` : null,
    r.groupBy ? `grouped by ${r.groupBy}` : null,
    `made ${formatInstant(new Date(), timeZone)}`,
  ]
    .filter(Boolean)
    .join(' · ');
}

async function file(format, { title, subtitle, columns, lines, name }) {
  if (format === 'pdf') {
    return {
      buffer: await buildTablePdf({ title, subtitle, columns, rows: lines }),
      name: `${name}.pdf`,
      type: 'application/pdf',
    };
  }
  return {
    buffer: await workbook(title, subtitle, columns, lines),
    name: `${name}.xlsx`,
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  };
}

const fileName = (base, r, code) => `${base}-${code}-${r.year}${r.month ? `-${pad(r.month)}` : ''}`;

export async function attendanceSummaryFile(auth, query, format) {
  const r = await attendanceSummary(auth, query, { paged: false });
  return file(format, {
    title: `Monthly attendance summary · ${r.entity.name}`,
    subtitle: periodText(r, r.entity.timezone),
    columns: SUMMARY_COLUMNS,
    lines: flattenSummary([{ ...r }]),
    name: fileName('attendance-summary', r, r.entity.code),
  });
}

export async function dailyAttendanceFile(auth, query, format) {
  const r = await dailyAttendance(auth, query, { paged: false });
  return file(format, {
    title: `Detailed daily attendance · ${r.entity.name}`,
    subtitle: periodText(r, r.entity.timezone),
    columns: dailyColumns(r.showDeduction),
    lines: flattenDaily([r], true),
    name: fileName('daily-attendance', r, r.entity.code),
  });
}

export async function mySummaryFile(auth, query, format) {
  const r = await mySummary(auth, query);
  const one = r.sections.length === 1 ? r.sections[0] : null;
  return file(format, {
    title: `My attendance summary${one ? ` · ${one.entity.name}` : ''}`,
    subtitle: periodText({ ...r, countedTo: one?.countedTo ?? '' }),
    columns: SUMMARY_COLUMNS,
    lines: flattenSummary(r.sections),
    name: fileName('my-attendance-summary', r, one?.entity.code ?? 'all'),
  });
}

export async function myDailyFile(auth, query, format) {
  const r = await myDaily(auth, query);
  const one = r.sections.length === 1 ? r.sections[0] : null;
  return file(format, {
    title: `My daily attendance${one ? ` · ${one.entity.name}` : ''}`,
    subtitle: periodText({ ...r, countedTo: one?.countedTo ?? '' }),
    columns: dailyColumns(r.showDeduction),
    lines: flattenDaily(
      r.sections.map((s) => ({ ...s, groups: [s.group] })),
      false,
    ),
    name: fileName('my-daily-attendance', r, one?.entity.code ?? 'all'),
  });
}
