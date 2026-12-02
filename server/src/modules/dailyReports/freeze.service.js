import { Op, QueryTypes } from 'sequelize';
import {
  sequelize,
  DailyComplianceDay,
  DailyReport,
  DailyReportException,
  Employee,
  JobExecution,
} from '../../database/models/index.js';
import { AppError } from '../../utils/AppError.js';
import { recordAudit } from '../../services/audit.service.js';
import { getTaskPeopleIds } from '../../services/scope.service.js';
import { addDays, datesBetween, daysBetween } from '../../utils/workTime.js';
import { employeeContext, frozenRules, loadDayRecords } from './compliance.js';
import { getCalendar, getPolicy } from './policy.service.js';
import { cutoffFor, dayKind, dayState, todayIn } from './workdays.js';

/**
 * Saving finished days (Stage 4E, risk R-21, decisions D-70 … D-73).
 *
 * Once a day's deadline (plus grace) has passed, the worker saves one row per employee with the rules of that
 * day — day kind, required, active, started, deadline — and the result. From then on, changes to the calendar,
 * the policy, someone's requirement or their status do not re-judge that day. The day's own report and excuse
 * still count: a late report, an excuse added or removed later update the row. Only an Admin's
 * "Recalculate these dates" applies today's rules to saved days, with a reason, and it is audited.
 */

/** At most this many rows per worker round, so a first run on a big company never makes one round very long. */
export const MAX_ROWS_PER_ROUND = 50000;
/** A day saved more than 48 hours after its deadline is marked BACKFILL: its rules may already have changed. */
const BACKFILL_AFTER_MS = 48 * 3600000;
export const MAX_RECALCULATE_DAYS = 366;
const EXAMPLES = 10;

const fieldError = (field, message) =>
  new AppError(400, 'VALIDATION_ERROR', 'Some fields are not valid.', [{ field, message }]);

/** The rules that apply to one date for one employee, as they are now. */
function currentRules(ctx, date) {
  return {
    kind: dayKind(ctx.calendar, date),
    required: ctx.required,
    active: ctx.active,
    started: date >= ctx.start,
    cutoffAt: cutoffFor(ctx.policy, ctx.calendar, date),
  };
}

/** The result for a finished day from its rules and its own report and excuse. */
function resultOf(rules, report, exception) {
  const { state, expected } = dayState({ date: null, report, exception, frozen: rules });
  return { state, expected, dailyReportId: report?.status === 'SUBMITTED' ? Number(report.id) : null };
}

const rowValues = (rules, result) => ({
  dayKind: rules.kind,
  wasRequired: rules.required,
  wasActive: rules.active,
  hadStarted: rules.started,
  cutoffAt: rules.cutoffAt,
  ...result,
});

/** The latest finished date at `limit` (its deadline has passed), or null if none since the calendar start. */
function lastFinishedDate(calendar, policy, limit) {
  let date = todayIn(calendar, limit);
  // A deadline with grace can be after midnight, so walk back until the deadline has passed.
  while (date >= calendar.activeFrom && cutoffFor(policy, calendar, date) > limit) date = addDays(date, -1);
  return date >= calendar.activeFrom ? date : null;
}

// ---------- The worker job (D-70, D-71) ----------

/**
 * Saves every finished day that is not saved yet, for every employee, from the calendar start (D-71: the first
 * run saves the past with the rules of that moment). `now` may be pretended (worker:once --now), but never
 * beyond the real time: a day can only be saved once it has really finished.
 * @returns {Promise<{ saved: number, through: string | null, more: boolean, fixed: number }>}
 */
export async function freezeFinishedDays({ now = new Date(), maxRows = MAX_ROWS_PER_ROUND } = {}) {
  const [calendar, policy] = await Promise.all([getCalendar(), getPolicy()]);
  if (!calendar) return { saved: 0, through: null, more: false, fixed: 0 };
  const limit = new Date(Math.min(now.getTime(), Date.now()));
  const last = lastFinishedDate(calendar, policy, limit);
  if (!last) return { saved: 0, through: null, more: false, fixed: 0 };
  const first = calendar.activeFrom;
  const total = daysBetween(first, last) + 1;

  const counts = await sequelize.query(
    `SELECT employee_id AS id, COUNT(*) AS n FROM daily_compliance_days
     WHERE work_date BETWEEN :first AND :last GROUP BY employee_id`,
    { replacements: { first, last }, type: QueryTypes.SELECT },
  );
  const done = new Map(counts.map((row) => [Number(row.id), Number(row.n)]));
  // Only Task Operations people have daily updates to save (product owner, 2026-12-02).
  const taskPeople = await getTaskPeopleIds();
  const employees = (
    await Employee.findAll({ where: { id: taskPeople.length ? taskPeople : [0] }, order: [['id', 'ASC']] })
  ).filter((e) => (done.get(Number(e.id)) ?? 0) < total);

  let saved = 0;
  let more = false;
  for (const employee of employees) {
    if (saved >= maxRows) {
      more = true;
      break;
    }
    const taken = new Set(
      (
        await DailyComplianceDay.findAll({
          where: { employeeId: employee.id, workDate: { [Op.between]: [first, last] } },
          attributes: ['workDate'],
        })
      ).map((row) => row.workDate),
    );
    const dates = datesBetween(first, last).filter((date) => !taken.has(date));
    const batch = dates.slice(0, maxRows - saved);
    if (batch.length < dates.length) more = true;
    if (batch.length === 0) continue;

    const ctx = employeeContext(calendar, policy, employee);
    const records = (await loadDayRecords([Number(employee.id)], batch[0], batch.at(-1))).get(Number(employee.id));
    const rows = batch.map((date) => {
      const rules = currentRules(ctx, date);
      const late = limit.getTime() - rules.cutoffAt.getTime() > BACKFILL_AFTER_MS;
      return {
        employeeId: employee.id,
        workDate: date,
        ...rowValues(rules, resultOf(rules, records.reports.get(date), records.exceptions.get(date))),
        source: late ? 'BACKFILL' : 'AUTO',
        frozenAt: new Date(),
      };
    });
    // INSERT IGNORE: a second worker that saved the same day first wins (unique employee + date).
    for (let i = 0; i < rows.length; i += 1000) {
      await DailyComplianceDay.bulkCreate(rows.slice(i, i + 1000), { ignoreDuplicates: true });
    }
    saved += rows.length;
  }

  // A report submitted or an excuse added at the very moment a day was saved: put the result right.
  const fixed = await refreshRecentDays(addDays(last, -7), last);
  return { saved, through: last, more, fixed };
}

// ---------- A day's own records changed (D-70) ----------

/**
 * Works out the result of saved days again from their saved rules and their current report and excuse —
 * after a (late) report is submitted, or an excuse is added or removed. Days that are not saved yet are
 * left alone (they are still judged live). Run inside the transaction of the change.
 * @param {'LATE_REPORT'|'EXCUSE'} source
 * @returns {Promise<number>} how many saved days changed
 */
export async function refreshSavedDays({ employeeId, dates, source, transaction }) {
  if (dates.length === 0) return 0;
  const rows = await DailyComplianceDay.findAll({
    where: { employeeId, workDate: dates },
    transaction,
    lock: transaction?.LOCK.UPDATE,
  });
  if (rows.length === 0) return 0;
  const where = { employeeId, workDate: rows.map((row) => row.workDate) };
  const [reports, exceptions] = await Promise.all([
    DailyReport.findAll({ where, attributes: ['id', 'workDate', 'status', 'isLate'], transaction }),
    DailyReportException.findAll({ where, attributes: ['workDate'], transaction }),
  ]);
  const reportOn = new Map(reports.map((r) => [r.workDate, r]));
  const excusedOn = new Map(exceptions.map((e) => [e.workDate, e]));
  let changed = 0;
  for (const row of rows) {
    const result = resultOf(frozenRules(row), reportOn.get(row.workDate), excusedOn.get(row.workDate));
    if (sameResult(row, result)) continue;
    await row.update({ ...result, source }, { transaction });
    changed += 1;
  }
  return changed;
}

const sameResult = (row, result) =>
  row.state === result.state &&
  Boolean(row.expected) === result.expected &&
  (row.dailyReportId == null ? null : Number(row.dailyReportId)) === result.dailyReportId;

/** Safety net run by the worker: saved days of the last week whose result no longer matches their records. */
async function refreshRecentDays(first, last) {
  const rows = await DailyComplianceDay.findAll({
    where: { workDate: { [Op.between]: [first, last] } },
    attributes: [
      'employeeId',
      'workDate',
      'state',
      'expected',
      'dailyReportId',
      'dayKind',
      'wasRequired',
      'wasActive',
      'hadStarted',
    ],
  });
  const ids = [...new Set(rows.map((row) => Number(row.employeeId)))];
  const records = await loadDayRecords(ids, first, last);
  let fixed = 0;
  for (const row of rows) {
    const own = records.get(Number(row.employeeId));
    const result = resultOf(frozenRules(row), own.reports.get(row.workDate), own.exceptions.get(row.workDate));
    if (sameResult(row, result)) continue;
    fixed += await refreshSavedDays({
      employeeId: row.employeeId,
      dates: [row.workDate],
      source: result.state.startsWith('SUBMITTED') ? 'LATE_REPORT' : 'EXCUSE',
    });
  }
  return fixed;
}

// ---------- Admin: status, preview and recalculation (D-72, D-73) ----------

/** What the Admin page shows: up to which date days are saved, and the last worker run. */
export async function getSavedDaysStatus() {
  const calendar = await getCalendar();
  if (!calendar) return { setup: false };
  const [range] = await sequelize.query(
    // DATE_FORMAT: plain YYYY-MM-DD text, never shifted by a time zone.
    `SELECT DATE_FORMAT(MIN(work_date), '%Y-%m-%d') AS first, DATE_FORMAT(MAX(work_date), '%Y-%m-%d') AS last,
       COUNT(*) AS n FROM daily_compliance_days`,
    { type: QueryTypes.SELECT },
  );
  const sources = await sequelize.query('SELECT source, COUNT(*) AS n FROM daily_compliance_days GROUP BY source', {
    type: QueryTypes.SELECT,
  });
  const lastRun = await JobExecution.findOne({
    where: { jobCode: 'COMPLIANCE_FREEZE' },
    order: [['startedAt', 'DESC']],
  });
  return {
    setup: true,
    today: todayIn(calendar),
    calendarStart: calendar.activeFrom,
    savedFrom: range.first ?? null,
    savedThrough: range.last ?? null,
    rows: Number(range.n),
    bySource: Object.fromEntries(sources.map((row) => [row.source, Number(row.n)])),
    lastRun: lastRun
      ? { status: lastRun.status, finishedAt: lastRun.finishedAt, detail: lastRun.detailJson ?? null }
      : null,
  };
}

function checkRange(calendar, { from, to }) {
  if (to < from) throw fieldError('to', 'The last day cannot be before the first day.');
  if (daysBetween(from, to) >= MAX_RECALCULATE_DAYS) {
    throw fieldError('from', `Choose at most ${MAX_RECALCULATE_DAYS} days.`);
  }
  if (to >= todayIn(calendar)) throw fieldError('to', 'Choose days before today: today is not finished yet.');
}

/**
 * Compares each saved day in the range with what today's rules would say. A day "changes" when its result
 * (state or counted as expected) changes; `rulesOnly` days keep their result but get today's rules saved.
 */
async function compare({ from, to }, { transaction } = {}) {
  const [calendar, policy] = await Promise.all([getCalendar({ transaction }), getPolicy({ transaction })]);
  if (!calendar) throw new AppError(409, 'CALENDAR_NOT_SET_UP', 'Set up the work calendar first.');
  checkRange(calendar, { from, to });

  const rows = await DailyComplianceDay.findAll({
    where: { workDate: { [Op.between]: [from, to] } },
    order: [
      ['workDate', 'ASC'],
      ['employeeId', 'ASC'],
    ],
    transaction,
    lock: transaction?.LOCK.UPDATE,
  });
  const ids = [...new Set(rows.map((row) => Number(row.employeeId)))];
  const employees = new Map(
    (await Employee.findAll({ where: { id: ids.length ? ids : [0] }, transaction })).map((e) => [Number(e.id), e]),
  );
  const contexts = new Map([...employees].map(([id, e]) => [id, employeeContext(calendar, policy, e)]));
  const records = await loadDayRecords(ids, from, to);

  const changes = [];
  for (const row of rows) {
    const id = Number(row.employeeId);
    const rules = currentRules(contexts.get(id), row.workDate);
    const own = records.get(id);
    const result = resultOf(rules, own.reports.get(row.workDate), own.exceptions.get(row.workDate));
    const resultChanged = row.state !== result.state || Boolean(row.expected) !== result.expected;
    const rulesChanged =
      row.dayKind !== rules.kind ||
      Boolean(row.wasRequired) !== rules.required ||
      Boolean(row.wasActive) !== rules.active ||
      Boolean(row.hadStarted) !== rules.started;
    if (resultChanged || rulesChanged || !sameResult(row, result)) {
      changes.push({ row, values: rowValues(rules, result), resultChanged, employee: employees.get(id) });
    }
  }

  const changed = changes.filter((c) => c.resultChanged);
  const transitions = new Map();
  for (const { row, values } of changed) {
    const key = `${row.state}>${values.state}`;
    transitions.set(key, (transitions.get(key) ?? 0) + 1);
  }
  const summary = {
    from,
    to,
    savedDays: rows.length,
    changedDays: changed.length,
    people: new Set(changed.map((c) => Number(c.row.employeeId))).size,
    rulesOnly: changes.length - changed.length,
    transitions: [...transitions].map(([key, count]) => {
      const [before, after] = key.split('>');
      return { from: before, to: after, count };
    }),
  };
  const examples = changed.slice(0, EXAMPLES).map(({ row, values, employee }) => ({
    employee: { id: Number(employee.id), displayName: employee.displayName, employeeCode: employee.employeeCode },
    date: row.workDate,
    from: row.state,
    to: values.state,
  }));
  return { summary, examples, changes };
}

/** "What would change" — nothing is saved (D-73). */
export async function previewRecalculation(range) {
  const { summary, examples } = await compare(range);
  return { ...summary, examples };
}

/**
 * Applies today's rules to the saved days in the range (D-73): Admin only, with a reason and a recent password
 * confirmation (checked by the route). Audited with the range, the reason and the number of changed days.
 */
export async function recalculate(auth, { from, to, reason }, req) {
  return sequelize.transaction(async (transaction) => {
    const { summary, examples, changes } = await compare({ from, to }, { transaction });
    for (const { row, values } of changes) {
      await row.update({ ...values, source: 'RECALCULATED' }, { transaction });
    }
    await recordAudit(
      {
        actorUserId: auth.user.id,
        requestId: req.id,
        action: 'COMPLIANCE_RECALCULATED',
        resourceType: 'setting',
        resourceId: 'compliance_days',
        newValue: {
          from,
          to,
          changedDays: summary.changedDays,
          people: summary.people,
          rulesOnly: summary.rulesOnly,
          // Plain text, so the audit log can show it: "MISSING → NOT_REQUIRED: 9".
          transitions: summary.transitions.map((t) => `${t.from} → ${t.to}: ${t.count}`),
        },
        reason,
      },
      transaction,
    );
    return { ...summary, examples };
  });
}
