import { useCallback } from 'react';
import { useApiData } from '../../../hooks/useApiData.js';
import { apiRequest } from '../../../services/apiClient.js';

/**
 * Data of the Stage 19 overview dashboard. Every number comes from an API the app already has — nothing new on the
 * server:
 *   /reports/dashboard         tasks by status, open, overdue, projects (people who see others' tasks)
 *   /hrms/dashboard            headcount and today's attendance, waiting requests, holidays (attendance.view_team)
 *   /hrms/dashboard/month      one month per date: present, absent, on leave, late (attendance.view_team)
 *   /leave/requests            the team's leave requests (leave_requests.view_team / approve_all)
 *   /tasks                     deadlines, the recent tasks table and the deadlines in the calendar (tasks.view)
 * A source the person may not see is not requested.
 */

const skip = () => Promise.resolve({ data: null });

/* ---------------- pure helpers (tested in overviewData.test.js) ---------------- */

const pad = (n) => String(n).padStart(2, '0');
/** 'YYYY-MM-DD' of a Date in the browser's time zone. */
export const localIso = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
/** Adds days to a 'YYYY-MM-DD' date. */
export function addDaysIso(date, days) {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}
/** The first and last date of a month (1–12). */
export function monthBounds(year, month) {
  const last = new Date(Date.UTC(year, month, 0)).getUTCDate();
  return { from: `${year}-${pad(month)}-01`, to: `${year}-${pad(month)}-${pad(last)}` };
}
/** Moves a { year, month } by `delta` months. */
export function shiftMonth({ year, month }, delta) {
  const index = year * 12 + (month - 1) + delta;
  return { year: Math.floor(index / 12), month: (index % 12) + 1 };
}

/** Percentage with no decimals, or null when there is nothing to divide by. */
export const pct = (part, whole) => (whole > 0 ? Math.round((part / whole) * 100) : null);
/** Share with one decimal as text ("87.5%"), "—" when there is nothing to divide by. */
export const shareText = (part, whole) => (whole > 0 ? `${((part / whole) * 100).toFixed(1)}%` : '—');

/**
 * Today's attendance as disjoint parts for the presence donut. `late` overlaps present and half day on the server
 * (any day with late minutes), so on time = present + half day − late. Not recorded = active people without a
 * calculated day yet; to review = missing punch or pending.
 * @param {{ people: { active: number }, today: object }} hr  the /hrms/dashboard answer
 */
export function presenceParts(hr) {
  const t = hr.today;
  const attended = t.present + t.halfDay;
  const late = Math.min(t.late, attended);
  return {
    onTime: attended - late,
    late,
    leave: t.onLeave,
    absent: t.absent,
    review: t.missingPunch + t.pendingReview,
    notRecorded: Math.max(0, hr.people.active - t.recorded),
  };
}

/**
 * The month's daily attendance rate for the line chart: per date up to `today`, present ÷ people with a working day
 * (null on dates with no working day: weekends, holidays). The same counting as the month overview.
 * @param {{ date: string, working: number, present: number[] }[]} byDate
 */
export function dailyRates(byDate, today) {
  return byDate
    .filter((d) => d.date <= today)
    .map((d) => ({
      date: d.date,
      rate: pct(d.present.length, d.working),
      present: d.present.length,
      working: d.working,
    }));
}

/** Task statuses grouped for the status donut, in display order (only real statuses; overdue is shown apart). */
export const TASK_GROUPS = [
  {
    key: 'completed',
    label: 'Completed',
    statuses: ['COMPLETED'],
    color: 'var(--color-chart-success)',
    status: 'COMPLETED',
  },
  {
    key: 'progress',
    label: 'In progress',
    statuses: ['IN_PROGRESS'],
    color: 'var(--color-chart-info)',
    status: 'IN_PROGRESS',
  },
  {
    key: 'review',
    label: 'In review',
    statuses: ['IN_REVIEW'],
    color: 'var(--color-chart-leave)',
    status: 'IN_REVIEW',
  },
  { key: 'todo', label: 'To do', statuses: ['TODO'], color: 'var(--color-chart-warning)', status: 'TODO' },
  { key: 'blocked', label: 'Blocked', statuses: ['BLOCKED'], color: 'var(--color-chart-danger)', status: 'BLOCKED' },
];
export function taskGroups(byStatus) {
  return TASK_GROUPS.map((g) => ({ ...g, value: g.statuses.reduce((s, st) => s + (byStatus[st] ?? 0), 0) }));
}

/** Leave requests for the panel: pending first (oldest start first), then upcoming approved ones. */
export function leaveForPanel(rows, today, limit = 4) {
  const rank = (r) => (r.status === 'PENDING' ? 0 : 1);
  return rows
    .filter((r) => r.status === 'PENDING' || (r.status === 'APPROVED' && r.toDate >= today))
    .sort((a, b) => rank(a) - rank(b) || (a.fromDate < b.fromDate ? -1 : a.fromDate > b.fromDate ? 1 : 0))
    .slice(0, limit);
}

/** Whole days from today to a due instant (negative = overdue), in the browser's time zone. */
export function daysUntil(dueAt, now = new Date()) {
  const due = new Date(dueAt);
  const a = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
  const b = Date.UTC(due.getFullYear(), due.getMonth(), due.getDate());
  return Math.round((b - a) / 86400000);
}

/* ---------------- requests ---------------- */

/** Answers shared for 30 seconds by URL, so two widgets asking for the same month make one request. */
const cache = new Map();
function cached(url, signal) {
  const hit = cache.get(url);
  if (hit && Date.now() - hit.at < 30000) return hit.promise;
  const promise = apiRequest(url).catch((error) => {
    cache.delete(url);
    throw error;
  });
  cache.set(url, { at: Date.now(), promise });
  // The caller may stop waiting; the shared request itself is not cancelled.
  return signal
    ? Promise.race([
        promise,
        new Promise((_, reject) =>
          signal.addEventListener('abort', () => reject(new DOMException('Aborted', 'AbortError')), { once: true }),
        ),
      ])
    : promise;
}

/** Forgets shared answers whose URL starts with `prefix` (after a change, so the next load is fresh). */
export function forgetCached(prefix) {
  for (const url of [...cache.keys()]) if (url.startsWith(prefix)) cache.delete(url);
}

/**
 * Stage 21A: /hrms/dashboard/month for the `count` months up to today's (oldest first), for the density heatmap.
 * Returns { data: { byDate: [...all months' dates] } } once all have loaded.
 */
export function useMonthsByDate(entityId, today, count) {
  const load = useCallback(
    (signal) => {
      if (!entityId) return skip();
      const y = Number(today.slice(0, 4));
      const m = Number(today.slice(5, 7));
      const months = Array.from({ length: count }, (_, i) => shiftMonth({ year: y, month: m }, i - count + 1));
      return Promise.all(
        months.map((mo) =>
          cached(`/hrms/dashboard/month?entityId=${entityId}&year=${mo.year}&month=${mo.month}`, signal),
        ),
      ).then((answers) => ({ data: { byDate: answers.flatMap((a) => a.data?.byDate ?? []) } }));
    },
    [entityId, today, count],
  );
  return useApiData(load);
}

/** /hrms/dashboard for an entity (null without an entity). */
export function useHrDashboard(entityId) {
  const load = useCallback(
    (signal) => (entityId ? cached(`/hrms/dashboard?entityId=${entityId}`, signal) : skip()),
    [entityId],
  );
  return useApiData(load);
}

/** /hrms/dashboard/month for an entity and month (null without an entity). */
export function useMonthOverview(entityId, year, month) {
  const load = useCallback(
    (signal) =>
      entityId ? cached(`/hrms/dashboard/month?entityId=${entityId}&year=${year}&month=${month}`, signal) : skip(),
    [entityId, year, month],
  );
  return useApiData(load);
}

/** The team's leave requests from 30 days ago to 60 days ahead (null when not allowed or without an entity). */
export function useTeamLeave(entityId, enabled, today) {
  const load = useCallback(
    (signal) =>
      entityId && enabled
        ? apiRequest(
            `/leave/requests?entityId=${entityId}&from=${addDaysIso(today, -30)}&to=${addDaysIso(today, 60)}`,
            {
              signal,
            },
          )
        : skip(),
    [entityId, enabled, today],
  );
  return useApiData(load);
}

const toQuery = (params) =>
  new URLSearchParams(Object.entries(params).filter(([, v]) => v !== undefined && v !== null && v !== '')).toString();

/** A page of /tasks with the given filters (null when not allowed). */
export function useTaskList(params, enabled) {
  const query = toQuery(params);
  const load = useCallback(
    (signal) => (enabled ? apiRequest(`/tasks?${query}`, { signal }) : skip()),
    [enabled, query],
  );
  return useApiData(load);
}
