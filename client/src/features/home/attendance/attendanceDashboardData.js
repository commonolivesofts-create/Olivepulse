import { addDaysIso } from '../overview/overviewData.js';

/**
 * Stage 21A pure helpers for the Attendance & HR dashboard (tested in attendanceDashboardData.test.js).
 */

/** ISO weekday of a 'YYYY-MM-DD' date: 1 = Monday … 7 = Sunday. */
export function weekdayOf(date) {
  const d = new Date(`${date}T12:00:00Z`).getUTCDay();
  return d === 0 ? 7 : d;
}

/**
 * The density heatmap: `weeks` columns × 7 rows (Monday first), ending with the week of `today`.
 * Each cell: { date, rate (0–1) | null, future }. rate = people present (incl. half day counted as present by the
 * server's `present` list) ÷ people with a working day; null when nobody had a working day (weekend, holiday) or
 * the date has no data. Days after today are `future`.
 * @param {{ date: string, working: number, present: number[] }[]} byDate
 */
export function densityCells(byDate, today, weeks = 20) {
  const byKey = new Map(byDate.map((d) => [d.date, d]));
  const lastMonday = addDaysIso(today, 1 - weekdayOf(today));
  const firstMonday = addDaysIso(lastMonday, -7 * (weeks - 1));
  const columns = [];
  for (let w = 0; w < weeks; w += 1) {
    const column = [];
    for (let r = 0; r < 7; r += 1) {
      const date = addDaysIso(firstMonday, w * 7 + r);
      const day = byKey.get(date);
      const rate = day && day.working > 0 ? Math.min(1, day.present.length / day.working) : null;
      column.push({ date, rate: date > today ? null : rate, future: date > today });
    }
    columns.push(column);
  }
  return columns;
}

/** Opacity step (0–4) of a density cell, for the five-step legend. */
export const densityStep = (rate) => (rate === null ? 0 : Math.max(1, Math.ceil(rate * 4)));

/**
 * The check-in flow bars: each 15-minute bucket with its total and heights relative to the busiest bucket, and
 * the index of the bucket where the grace cutoff falls (for the dashed line), or null.
 * @param {{ from: string, onTime: number, late: number }[]} arrivals
 * @param {string | null} cutoff  'HH:MM'
 */
export function flowBars(arrivals, cutoff) {
  const max = Math.max(1, ...arrivals.map((b) => b.onTime + b.late));
  const bars = arrivals.map((b) => ({
    ...b,
    total: b.onTime + b.late,
    onTimeHeight: b.onTime / max,
    lateHeight: b.late / max,
  }));
  let cutoffAt = null;
  if (cutoff && arrivals.length) {
    const toMin = (t) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));
    const start = toMin(arrivals[0].from);
    const position = (toMin(cutoff) - start) / 15;
    if (position >= 0 && position <= arrivals.length) cutoffAt = position;
  }
  return { bars, cutoffAt };
}

/** Initials for an avatar. */
export const initialsOf = (name = '') =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0].toUpperCase())
    .join('');
