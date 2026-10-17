import { daysOf, employeeContext, loadDayRecords } from '../dailyReports/compliance.js';

/**
 * Daily-report compliance for reports (6.2 "Daily submission register", D-77). Finished days use the saved
 * result in daily_compliance_days (Stage 4E); days not saved yet — today, or when the worker is behind — are
 * worked out live with the same rules (compliance.js). Drafts never count.
 */

const SUBMITTED = ['SUBMITTED', 'SUBMITTED_LATE'];

/**
 * Which days a register number counts. The drill-down uses the same tests, so "Missing 3" opens exactly
 * those three days (D-80). Submitted, on time and late only count expected days (spec 6.3: the rate is
 * submitted ÷ expected); a report written on a day off is not counted.
 */
export const DAY_GROUPS = {
  all: (d) => !['NON_WORKING', 'BEFORE_START'].includes(d.state),
  expected: (d) => d.expected,
  submitted: (d) => d.expected && SUBMITTED.includes(d.state),
  on_time: (d) => d.expected && d.state === 'SUBMITTED',
  late: (d) => d.expected && d.state === 'SUBMITTED_LATE',
  missing: (d) => d.state === 'MISSING',
  due: (d) => d.state === 'DUE',
  excused: (d) => d.state === 'EXCUSED',
  exempt: (d) => d.state === 'NOT_REQUIRED',
};

/** Every day of the period for each person (newest first), as Map<employeeId, day[]>. */
export async function loadPeopleDays({ calendar, policy, people, period }) {
  const ids = people.map((p) => Number(p.id));
  const records = await loadDayRecords(ids, period.from, period.to);
  return new Map(
    people.map((person) => {
      const ctx = employeeContext(calendar, policy, person);
      const days = daysOf(ctx, records.get(Number(person.id)), period.from, period.to, { forOthers: true });
      return [Number(person.id), days];
    }),
  );
}

/**
 * The register numbers of a list of days. `rate` = submitted ÷ expected days that are decided (today's day
 * before its deadline is still open, so it is left out), as a percentage with one decimal, or null.
 */
export function countDays(days) {
  const count = (group) => days.filter(DAY_GROUPS[group]).length;
  const counts = {
    expected: count('expected'),
    submitted: count('submitted'),
    onTime: count('on_time'),
    late: count('late'),
    missing: count('missing'),
    due: count('due'),
    excused: count('excused'),
    exempt: count('exempt'),
    // Days before someone's start are never saved and never count, so they are not "live" either.
    liveDays: days.filter((d) => !d.saved && d.state !== 'BEFORE_START').length,
  };
  return { ...counts, rate: rateOf(counts) };
}

export function rateOf({ expected, due, submitted }) {
  const decided = expected - due;
  return decided > 0 ? Math.round((submitted / decided) * 1000) / 10 : null;
}

/** People who belong in a period's report: active now, or with anything to count (inactive people's past). */
export const belongsInPeriod = (person, counts) =>
  person.status === 'ACTIVE' || counts.expected > 0 || counts.excused > 0 || counts.submitted > 0;

/** Sums of the counts over all rows (the totals line), with the rate worked out from the sums. */
export function totalCounts(rows) {
  const keys = ['expected', 'submitted', 'onTime', 'late', 'missing', 'due', 'excused', 'exempt', 'liveDays'];
  const total = Object.fromEntries(keys.map((key) => [key, rows.reduce((sum, row) => sum + row[key], 0)]));
  return { people: rows.length, ...total, rate: rateOf(total) };
}
