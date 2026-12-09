/**
 * Stage 21B pure helpers for the Task Operations dashboard (tested in taskDashboardData.test.js).
 */

/**
 * On-time completion over the last `n` weeks and the `n` weeks before, from /reports/dashboard `throughput`.
 * @returns {{ rate: number|null, onTime: number, withDue: number, change: number|null }}
 */
export function onTimeRate(weeks, n = 4) {
  const sum = (list) =>
    list.reduce((acc, w) => ({ onTime: acc.onTime + w.onTime, withDue: acc.withDue + w.withDue }), {
      onTime: 0,
      withDue: 0,
    });
  const now = sum(weeks.slice(-n));
  const before = sum(weeks.slice(-2 * n, -n));
  const rate = now.withDue ? Math.round((now.onTime / now.withDue) * 100) : null;
  const prior = before.withDue ? Math.round((before.onTime / before.withDue) * 100) : null;
  return {
    rate,
    onTime: now.onTime,
    withDue: now.withDue,
    change: rate !== null && prior !== null ? rate - prior : null,
  };
}

/**
 * Points of a smooth line through `values` in a `width` × `height` box (y grows down), scaled to `max`.
 * Returns an SVG path ('M … C …'); an empty string for no values.
 */
export function smoothPath(values, max, width = 600, height = 220, pad = 12) {
  if (!values.length) return '';
  const top = Math.max(1, max);
  const step = values.length > 1 ? width / (values.length - 1) : 0;
  const pts = values.map((v, i) => [i * step, height - pad - (v / top) * (height - 2 * pad)]);
  let d = `M${pts[0][0].toFixed(1)} ${pts[0][1].toFixed(1)}`;
  for (let i = 1; i < pts.length; i += 1) {
    const [x0, y0] = pts[i - 1];
    const [x1, y1] = pts[i];
    const mid = (x0 + x1) / 2;
    d += ` C${mid.toFixed(1)} ${y0.toFixed(1)} ${mid.toFixed(1)} ${y1.toFixed(1)} ${x1.toFixed(1)} ${y1.toFixed(1)}`;
  }
  return d;
}

/** ISO week number of a 'YYYY-MM-DD' date (for the "W49" labels). */
export function isoWeek(date) {
  const d = new Date(`${date}T12:00:00Z`);
  const day = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() + 4 - day);
  const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
  return Math.ceil(((d - yearStart) / 86400000 + 1) / 7);
}

/**
 * Workload rows from /reports/team-capacity: people with open work, busiest first, hours with one decimal and the
 * bar width relative to the busiest person.
 */
export function workloadRows(rows, limit = 6) {
  const people = rows
    .filter((r) => r.open > 0)
    .map((r) => ({
      id: r.employee.id,
      name: r.employee.displayName,
      hours: Math.round((r.estimatedMinutes ?? 0) / 6) / 10,
      open: r.open,
      unestimated: r.unestimated ?? 0,
    }))
    .sort((a, b) => b.hours - a.hours || b.open - a.open || a.name.localeCompare(b.name))
    .slice(0, limit);
  const max = Math.max(1, ...people.map((p) => p.hours));
  return people.map((p) => ({ ...p, width: p.hours / max }));
}
