import { Op, QueryTypes } from 'sequelize';
import { sequelize, Employee } from '../../database/models/index.js';
import { AppError } from '../../utils/AppError.js';
import { getSelfAndDescendantIds, getTaskPeopleIds } from '../../services/scope.service.js';
import { addDays, daysBetween } from '../../utils/workTime.js';
import { dayInfo, daysOf, employeeContext, loadDayRecords, summarize } from './compliance.js';
import { getCalendar, getPolicy } from './policy.service.js';
import { todayIn } from './workdays.js';

const MAX_PERIOD_DAYS = 31;
const PERSON_DAYS = 30;
// Most urgent first in the day view.
const STATE_ORDER = [
  'MISSING',
  'DUE',
  'SUBMITTED_LATE',
  'SUBMITTED',
  'EXCUSED',
  'NOT_REQUIRED',
  'NON_WORKING',
  'BEFORE_START',
  'FUTURE',
];

const fieldError = (field, message) =>
  new AppError(400, 'VALIDATION_ERROR', 'Some fields are not valid.', [{ field, message }]);
const likePattern = (text) => `%${String(text).replace(/[\\%_]/g, (ch) => `\\${ch}`)}%`;

/**
 * IDs of the people whose daily updates the caller oversees (decision D-53): Admins every Task Operations person,
 * Managers everyone below them in the reporting tree. Never the caller (their own days are in My history).
 */
export async function overseenIds(auth) {
  // Only Task Operations people have daily updates (product owner, 2026-12-02), so the list is always explicit.
  const taskPeople = new Set(await getTaskPeopleIds());
  const ids = auth.role.dataScope === 'ALL' ? [...taskPeople] : await getSelfAndDescendantIds(auth.employee.id);
  return ids.filter((id) => id !== Number(auth.employee.id) && taskPeople.has(id));
}

/** Active people in the caller's oversight, with what the rules need, optionally filtered by name or code. */
async function loadPeople(auth, { q } = {}) {
  const ids = await overseenIds(auth);
  const where = { status: 'ACTIVE', id: { [Op.in]: ids.length ? ids : [0] } };
  if (q) {
    where[Op.or] = [{ displayName: { [Op.like]: likePattern(q) } }, { employeeCode: { [Op.like]: likePattern(q) } }];
  }
  return Employee.findAll({
    where,
    include: [{ model: Employee, as: 'manager', attributes: ['id', 'displayName'] }],
    order: [
      ['displayName', 'ASC'],
      ['id', 'ASC'],
    ],
  });
}

const presentPerson = (employee) => ({
  id: Number(employee.id),
  displayName: employee.displayName,
  employeeCode: employee.employeeCode,
  jobTitle: employee.jobTitle,
  manager: employee.manager ? { id: Number(employee.manager.id), displayName: employee.manager.displayName } : null,
});

async function rules() {
  const [calendar, policy] = await Promise.all([getCalendar(), getPolicy()]);
  return { calendar, policy };
}

/** Entry count and minutes of submitted reports, for the day view. */
async function reportTotals(reportIds) {
  if (reportIds.length === 0) return new Map();
  const rows = await sequelize.query(
    `SELECT daily_report_id AS id, COUNT(*) AS entries, COALESCE(SUM(minutes_spent), 0) AS minutes
     FROM daily_report_entries WHERE daily_report_id IN (:ids) GROUP BY daily_report_id`,
    { replacements: { ids: reportIds }, type: QueryTypes.SELECT },
  );
  return new Map(rows.map((row) => [Number(row.id), { entries: Number(row.entries), minutes: Number(row.minutes) }]));
}

/** Team monitor, one day (D-56): everyone's state for that date, most urgent first. */
export async function getTeamDay(auth, { date, state, q }) {
  const { calendar, policy } = await rules();
  if (!calendar) return { setup: false };
  const today = todayIn(calendar);
  const day = date ?? today;
  if (day > today) throw fieldError('date', 'Choose today or an earlier date.');

  const people = await loadPeople(auth, { q });
  const records = await loadDayRecords(
    people.map((p) => Number(p.id)),
    day,
    day,
  );
  const now = new Date();
  const rows = people.map((employee) => {
    const ctx = employeeContext(calendar, policy, employee);
    const own = records.get(Number(employee.id));
    return {
      employee: presentPerson(employee),
      ...dayInfo(ctx, day, own.reports.get(day), own.exceptions.get(day), {
        now,
        forOthers: true,
        frozen: own.frozen.get(day),
      }),
    };
  });
  const totals = await reportTotals(rows.filter((r) => r.report).map((r) => r.report.id));
  for (const row of rows)
    if (row.report) Object.assign(row.report, totals.get(row.report.id) ?? { entries: 0, minutes: 0 });

  const summary = { people: rows.length, ...summarize(rows) };
  const shown = state ? rows.filter((row) => row.state === state) : rows;
  shown.sort((a, b) => STATE_ORDER.indexOf(a.state) - STATE_ORDER.indexOf(b.state));
  return { setup: true, today, date: day, summary, rows: shown };
}

/** Team monitor, a period of up to 31 days (D-56): counts per person, most missing first. */
export async function getTeamPeriod(auth, { from, to, q }) {
  const { calendar, policy } = await rules();
  if (!calendar) return { setup: false };
  const today = todayIn(calendar);
  const last = to && to < today ? to : today;
  const first = from ?? addDays(last, -6);
  if (first > last) throw fieldError('from', 'The first day cannot be after the last day.');
  if (daysBetween(first, last) >= MAX_PERIOD_DAYS) throw fieldError('from', `Choose at most ${MAX_PERIOD_DAYS} days.`);

  const people = await loadPeople(auth, { q });
  const records = await loadDayRecords(
    people.map((p) => Number(p.id)),
    first,
    last,
  );
  const now = new Date();
  const rows = people.map((employee) => {
    const ctx = employeeContext(calendar, policy, employee);
    const days = daysOf(ctx, records.get(Number(employee.id)), first, last, { now, forOthers: true });
    return { employee: presentPerson(employee), required: ctx.required, ...summarize(days) };
  });
  rows.sort((a, b) => b.missing - a.missing || b.late - a.late);
  const total = rows.reduce(
    (sum, row) => {
      for (const key of ['expected', 'submitted', 'late', 'missing', 'due', 'excused']) sum[key] += row[key];
      return sum;
    },
    { people: rows.length, expected: 0, submitted: 0, late: 0, missing: 0, due: 0, excused: 0 },
  );
  return { setup: true, today, from: first, to: last, summary: total, rows };
}

/** One person's days (drill-down from the monitor). Out-of-scope people are not found. */
export async function getPersonDays(auth, employeeId, { from, to }) {
  const { calendar, policy } = await rules();
  if (!calendar) return { setup: false };
  const ids = await overseenIds(auth);
  const employee = await Employee.findByPk(employeeId, {
    include: [{ model: Employee, as: 'manager', attributes: ['id', 'displayName'] }],
  });
  const allowed =
    employee && Number(employeeId) !== Number(auth.employee.id) && (!ids || ids.includes(Number(employeeId)));
  if (!allowed) throw new AppError(404, 'NOT_FOUND', 'Employee not found.');

  const today = todayIn(calendar);
  const last = to && to < today ? to : today;
  const first = from ?? addDays(last, -(PERSON_DAYS - 1));
  if (first > last) throw fieldError('from', 'The first day cannot be after the last day.');
  if (daysBetween(first, last) >= 92) throw fieldError('from', 'Choose at most 92 days.');

  const ctx = employeeContext(calendar, policy, employee);
  const records = (await loadDayRecords([Number(employeeId)], first, last)).get(Number(employeeId));
  const days = daysOf(ctx, records, first, last, { forOthers: true });
  return {
    setup: true,
    today,
    employee: { ...presentPerson(employee), active: ctx.active },
    required: ctx.required,
    start: ctx.start,
    days,
    summary: summarize(days),
  };
}

/** Home widget for Managers and Admins (D-57): today's team counts and missing reports in the last 7 days. */
export async function getTeamSummary(auth) {
  const { calendar } = await rules();
  if (!calendar) return { setup: false };
  const [day, week] = await Promise.all([getTeamDay(auth, {}), getTeamPeriod(auth, {})]);
  return {
    setup: true,
    today: day.today,
    todaySummary: day.summary,
    week: { from: week.from, to: week.to, ...week.summary },
  };
}
