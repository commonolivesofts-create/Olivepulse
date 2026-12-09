/**
 * Stage 21E pure helpers for the report centre analytics (tested in reportCentreData.test.js).
 */

const MONTH_SHORT = new Intl.DateTimeFormat('en-GB', { month: 'short', timeZone: 'UTC' });

/** The months a tab covers, oldest first: Month = this month, Quarter = last 3, Year = last 12. */
export function periodMonths(tab, today) {
  const count = tab === 'year' ? 12 : tab === 'quarter' ? 3 : 1;
  const y = Number(today.slice(0, 4));
  const m = Number(today.slice(5, 7));
  return Array.from({ length: count }, (_, i) => {
    const index = y * 12 + (m - 1) - (count - 1 - i);
    return { year: Math.floor(index / 12), month: (index % 12) + 1 };
  });
}

/**
 * The attendance-rate bars and headline for a tab, from /hrms/dashboard/month answers (same order as the months).
 * Month: one bar per day up to today (present ÷ working); Quarter / Year: one bar per month (attendanceRate).
 * Headline = present ÷ working over the whole period; average = mean of the bars that have a value.
 */
export function rateBars(tab, answers, today) {
  let bars;
  if (tab === 'month') {
    const a = answers[0];
    bars = (a?.byDate ?? [])
      .filter((d) => d.date <= today && d.working > 0)
      .map((d) => ({
        key: d.date,
        label: String(Number(d.date.slice(8))),
        value: Math.round((d.present.length / d.working) * 100),
      }));
  } else {
    bars = answers.map((a) => ({
      key: `${a.year}-${a.month}`,
      label: MONTH_SHORT.format(new Date(Date.UTC(a.year, a.month - 1, 1))),
      value: a.attendanceRate,
    }));
  }
  const working = answers.reduce((s, a) => s + (a?.totals?.workingDays ?? 0), 0);
  const present = answers.reduce((s, a) => s + (a?.totals?.present ?? 0), 0);
  const valued = bars.filter((b) => b.value !== null && b.value !== undefined);
  return {
    bars,
    headline: working ? Math.round((present / working) * 100) : null,
    average: valued.length ? Math.round(valued.reduce((s, b) => s + b.value, 0) / valued.length) : null,
  };
}

/** Punctuality over the period: the three counts summed and their shares (whole percent). */
export function punctualityOf(answers) {
  const sum = { onTime: 0, lateUnder15: 0, lateOver15: 0 };
  for (const a of answers) for (const k of Object.keys(sum)) sum[k] += a?.punctuality?.[k] ?? 0;
  const total = sum.onTime + sum.lateUnder15 + sum.lateOver15;
  const share = (n) => (total ? Math.round((n / total) * 100) : 0);
  return {
    total,
    parts: [
      { key: 'onTime', label: 'On time', value: sum.onTime, pct: share(sum.onTime) },
      { key: 'lateUnder15', label: 'Late < 15 min', value: sum.lateUnder15, pct: share(sum.lateUnder15) },
      { key: 'lateOver15', label: 'Late > 15 min', value: sum.lateOver15, pct: share(sum.lateOver15) },
    ],
  };
}

/** Approved overtime per person over the period (from /hr-requests/overtime answers), top `limit`, in hours. */
export function overtimeTop(answers, limit = 5) {
  const people = new Map();
  for (const a of answers) {
    for (const p of a?.people ?? []) {
      const id = p.employee?.id ?? p.employeeId;
      const prev = people.get(id) ?? { id, name: p.employee?.displayName ?? p.name ?? '—', minutes: 0 };
      prev.minutes += p.minutes;
      people.set(id, prev);
    }
  }
  const list = [...people.values()]
    .filter((p) => p.minutes > 0)
    .sort((x, y) => y.minutes - x.minutes || x.name.localeCompare(y.name))
    .slice(0, limit);
  const max = Math.max(1, ...list.map((p) => p.minutes));
  return list.map((p) => ({ ...p, hours: Math.round(p.minutes / 6) / 10, width: p.minutes / max }));
}
