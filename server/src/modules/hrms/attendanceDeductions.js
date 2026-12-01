import { Op } from 'sequelize';
import { EmployeeSalaryAssignment, PayrollEmployee, PayrollLine, PayrollRun } from '../../database/models/index.js';
import { REPORTED_RUNS } from '../payroll/payrollReports.service.js';
import { resolvePayrollSetting } from '../payroll/payrollRules.service.js';
import { calculatePerson, loadContext, periodFor } from '../payroll/payrollRuns.service.js';

/**
 * Attendance deductions per person and payroll month (enhancement stage 2, decisions 1 and 3, approved 2026-12-01).
 * No new formula: the amounts are the payroll engine's own lines.
 *   FINAL     the month's payroll is approved or locked: its stored lines are read
 *   ESTIMATE  otherwise: the same payroll calculation is run for the person without saving anything
 *   NO_SETUP  no payroll setting covers the month, so nothing can be worked out (shown as 0)
 * Absence deduction = loss of pay for absence, unpaid leave and unpaid holidays (paid leave is never deducted; days
 * outside employment are not absence and are left out). Time deduction = late / early / short-hours penalties.
 * Each amount is spread over its dates from the line's own basis, so per-day figures add up to the line exactly.
 */

const ABSENCE_REFS = ['ABSENT', 'UNPAID_LEAVE', 'UNPAID_HOLIDAY'];
const round2 = (n) => Math.round(n * 100) / 100;
const lastDay = (month) => {
  const [y, m] = month.split('-').map(Number);
  return new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10);
};

const isAbsence = (l) => l.sourceType === 'LOP' && ABSENCE_REFS.includes(l.sourceRef);
const isTime = (l) => l.sourceType === 'ATTENDANCE_PENALTY';

/** Shares of a line per date (from its basis), corrected on the last date so they add up to the line amount. */
function spread(line) {
  const parts = [];
  if (line.sourceType === 'LOP') {
    for (const d of line.basis?.days ?? []) parts.push([d.date, round2(d.units * (line.basis.dailyRate ?? 0))]);
  } else {
    for (const c of line.basis?.charged ?? []) parts.push([c.date, round2(c.amount)]);
  }
  if (parts.length) {
    const sum = round2(parts.reduce((s, [, a]) => s + a, 0));
    parts[parts.length - 1][1] = round2(parts[parts.length - 1][1] + line.amount - sum);
  }
  return parts;
}

/** The reason and calculation basis of one line, for the drill-down. */
function explain(line) {
  const b = line.basis ?? {};
  if (line.sourceType === 'LOP') {
    const units = round2((b.days ?? []).reduce((s, d) => s + d.units, 0));
    return {
      kind: 'ABSENCE',
      label: line.label,
      amount: line.amount,
      calculation: `${units} day(s) × daily rate ${b.dailyRate} (salary affected by loss of pay ÷ ${b.divisor} days)`,
      dates: (b.days ?? []).map((d) => (d.units === 1 ? d.date : `${d.date} (${d.units})`)),
    };
  }
  const occurrences = b.occurrences ?? [];
  return {
    kind: 'TIME',
    label: line.label,
    amount: line.amount,
    calculation: `${occurrences.length} occurrence(s), ${occurrences.reduce((s, o) => s + o.minutes, 0)} minutes; charged under the payroll penalty rule`,
    dates: (b.charged ?? []).map((c) => `${c.date} (${c.minutes} min · ${round2(c.amount).toFixed(2)})`),
  };
}

const empty = (basis, note = null) => ({
  basis,
  absenceDeduction: 0,
  timeDeduction: 0,
  totalDeduction: 0,
  items: [],
  perDay: new Map(),
  notes: note ? [note] : [],
});

function fromLines(basis, lines, notes = []) {
  const result = empty(basis);
  result.notes.push(...notes);
  for (const line of lines.filter((l) => isAbsence(l) || isTime(l))) {
    const amount = round2(Number(line.amount));
    if (isAbsence(line)) result.absenceDeduction = round2(result.absenceDeduction + amount);
    else result.timeDeduction = round2(result.timeDeduction + amount);
    result.items.push(explain({ ...line, amount }));
    for (const [date, share] of spread({ ...line, amount })) {
      result.perDay.set(date, round2((result.perDay.get(date) ?? 0) + share));
    }
  }
  result.totalDeduction = round2(result.absenceDeduction + result.timeDeduction);
  return result;
}

/**
 * Deductions of the people for each payroll month. `months` = 'YYYY-MM' list; `today` stops future months.
 * @returns {Promise<Map<string, ReturnType<typeof empty>>>} keyed `${employeeId}|${month}`
 */
export async function deductionsFor(entity, employeeIds, months, today) {
  const out = new Map();
  if (employeeIds.length === 0) return out;
  for (const month of months) {
    const set = (id, value) => out.set(`${id}|${month}`, value);
    const run = await PayrollRun.findOne({ where: { entityId: entity.id, periodMonth: month } });
    if (run && REPORTED_RUNS.includes(run.status)) {
      const lines = await PayrollLine.findAll({
        where: { lineType: 'DEDUCTION', sourceType: ['LOP', 'ATTENDANCE_PENALTY'] },
        include: [
          {
            model: PayrollEmployee,
            as: 'payrollEmployee',
            required: true,
            attributes: ['employeeId'],
            where: { runId: run.id, employeeId: employeeIds },
          },
        ],
      });
      for (const id of employeeIds) {
        const mine = lines
          .filter((l) => Number(l.payrollEmployee.employeeId) === Number(id))
          .map((l) => ({
            sourceType: l.sourceType,
            sourceRef: l.sourceRef,
            label: l.label,
            amount: l.amount,
            basis: l.basisJson,
          }));
        set(id, fromLines('FINAL', mine));
      }
      continue;
    }
    const setting = await resolvePayrollSetting(entity.id, lastDay(month));
    if (!setting) {
      for (const id of employeeIds)
        set(id, empty('NO_SETUP', 'No payroll setting covers this month, so no deduction can be worked out.'));
      continue;
    }
    const period = periodFor(month, setting.periodStartDay);
    if (period.fromDate > today) continue;
    const salaried = new Set(
      (
        await EmployeeSalaryAssignment.findAll({
          where: {
            entityId: entity.id,
            employeeId: employeeIds,
            status: 'APPROVED',
            effectiveFrom: { [Op.lte]: period.toDate },
            [Op.or]: [{ effectiveTo: null }, { effectiveTo: { [Op.gte]: period.fromDate } }],
          },
          attributes: ['employeeId'],
        })
      ).map((a) => Number(a.employeeId)),
    );
    // id 0: an estimate is not a payroll run, so no manual entry counts as charged to it.
    const estimateRun = { id: 0, entityId: entity.id, periodMonth: month, ...period };
    const ctx = salaried.size ? await loadContext(estimateRun) : null;
    for (const id of employeeIds) {
      if (!salaried.has(Number(id)) || !ctx?.people.has(Number(id))) {
        set(id, empty('ESTIMATE', 'No approved salary for this month, so no deduction can be worked out.'));
        continue;
      }
      const result = await calculatePerson(estimateRun, ctx, Number(id));
      const notes = result.exceptions
        .filter((e) => ['MISSING_ATTENDANCE', 'NEEDS_REVIEW'].includes(e.code))
        .map((e) => e.message);
      set(id, fromLines('ESTIMATE', result.lines, notes));
    }
  }
  return out;
}

/** The payroll months touching a report period, up to today. */
export function monthsOfPeriod(from, countedTo) {
  const months = [];
  for (let m = from.slice(0, 7); m <= countedTo.slice(0, 7);) {
    months.push(m);
    const [y, mo] = m.split('-').map(Number);
    m = mo === 12 ? `${y + 1}-01` : `${y}-${String(mo + 1).padStart(2, '0')}`;
  }
  return months;
}
