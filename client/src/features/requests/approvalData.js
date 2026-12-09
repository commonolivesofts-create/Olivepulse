/**
 * Stage 21C pure helpers for the approval workspace (tested in approvalData.test.js).
 */

/**
 * "Team in if approved" for a leave request: for each of its days (at most `limit`), the share of the `active`
 * people who would still be in — everyone minus the others on APPROVED leave that day minus this person — and the
 * names of others on leave (approved or pending) on any of those days.
 * @param {{ date: string, active?: boolean }[]} days  the request's days
 * @param {object[]} leaveRows  /leave/requests rows overlapping the request
 * @param {number} requestId
 * @param {number} active  people in the entity the viewer looks after
 * @returns {{ days: { date: string, pct: number }[], others: string[] }}
 */
export function coverage(days, leaveRows, requestId, active, limit = 7) {
  const others = leaveRows.filter((r) => r.id !== requestId && (r.status === 'APPROVED' || r.status === 'PENDING'));
  const shown = days.filter((d) => d.active !== false).slice(0, limit);
  const result = shown.map((d) => {
    const away = new Set(
      others
        .filter((r) => r.status === 'APPROVED' && r.fromDate <= d.date && r.toDate >= d.date)
        .map((r) => r.employee.id),
    );
    const inCount = Math.max(0, active - away.size - 1);
    return { date: d.date, pct: active > 0 ? Math.round((inCount / active) * 100) : 0 };
  });
  const names = [
    ...new Set(
      others
        .filter((r) => shown.some((d) => r.fromDate <= d.date && r.toDate >= d.date))
        .map((r) => r.employee.displayName),
    ),
  ];
  return { days: result, others: names };
}

/** Counts per tab: All, Leave and each HR kind present (in a fixed order). */
export function kindTabs(rows, labels) {
  const count = (kind) => rows.filter((r) => r.type?.kind === kind).length;
  const tabs = [{ value: '', label: 'All', count: rows.length }];
  if (count('LEAVE')) tabs.push({ value: 'LEAVE', label: 'Leave', count: count('LEAVE') });
  for (const [kind, label] of Object.entries(labels)) {
    if (count(kind)) tabs.push({ value: kind, label, count: count(kind) });
  }
  return tabs;
}
