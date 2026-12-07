import { useState } from 'react';
import { Link } from 'react-router';
import { AlarmClock, CalendarDays, Flag, PartyPopper, Plane, UserX } from '../../../components/ui/symbols.jsx';
import { MonthCalendar } from '../../../components/ui/MonthCalendar.jsx';
import { Panel } from '../../../components/ui/Panel.jsx';
import { localIso, monthBounds, useMonthOverview, useTaskList } from './overviewData.js';

const KINDS = {
  holiday: {
    label: 'Holiday',
    color: 'var(--color-chart-success)',
    icon: PartyPopper,
    tile: 'tile-success',
    ink: 'text-success-text',
  },
  leave: { label: 'On leave', color: 'var(--color-chart-leave)', icon: Plane, tile: 'tile-info', ink: 'text-primary' },
  absent: {
    label: 'Absent',
    color: 'var(--color-chart-danger)',
    icon: UserX,
    tile: 'tile-danger',
    ink: 'text-danger-text',
  },
  late: {
    label: 'Late',
    color: 'var(--color-chart-warning)',
    icon: AlarmClock,
    tile: 'tile-warning',
    ink: 'text-warning-text',
  },
  task: { label: 'Task deadline', color: 'var(--color-chart-info)', icon: Flag, tile: 'tile-info', ink: 'text-info' },
};
const dayHead = new Intl.DateTimeFormat(undefined, {
  weekday: 'short',
  day: 'numeric',
  month: 'short',
  timeZone: 'UTC',
});
const timeOf = new Intl.DateTimeFormat(undefined, { hour: '2-digit', minute: '2-digit' });
const names = (ids, employees) =>
  ids
    .map((id) => employees[id]?.displayName)
    .filter(Boolean)
    .slice(0, 4)
    .join(', ') + (ids.length > 4 ? ` +${ids.length - 4}` : '');

/**
 * Team schedule: a month calendar with a dot per kind of day — holidays, people on leave, absences, late arrivals
 * and task deadlines — and the chosen day's list beside it. Everything comes from the month overview and the task
 * list; there is no separate events store, so there is no "Add event" (meetings are not part of OlivePulse).
 * @param {{ entityId: string | null, canHr: boolean, canTasks: boolean, today: string,
 *           holidays: { date: string, name: string }[] }} props
 */
export function TeamSchedule({ entityId, canHr, canTasks, today, holidays, title = 'Team schedule' }) {
  const [view, setView] = useState({ year: Number(today.slice(0, 4)), month: Number(today.slice(5, 7)) });
  const [selected, setSelected] = useState(today);
  const overview = useMonthOverview(canHr ? entityId : null, view.year, view.month);
  const { from, to } = monthBounds(view.year, view.month);
  const tasks = useTaskList(
    {
      view: 'all',
      status: 'open',
      dueFrom: new Date(`${from}T00:00:00`).toISOString(),
      dueTo: new Date(`${to}T23:59:59`).toISOString(),
      sort: 'dueAt',
      order: 'asc',
      limit: 100,
    },
    canTasks,
  );

  const o = overview.data;
  const employees = o?.employees ?? {};
  const byDate = new Map((o?.byDate ?? []).map((d) => [d.date, d]));
  const holidayOn = new Map(
    [
      ...(holidays ?? []),
      ...(o?.upcoming ?? []).filter((u) => u.holiday).map((u) => ({ date: u.date, name: u.holiday })),
    ].map((h) => [h.date, h.name]),
  );
  const tasksOn = new Map();
  for (const t of tasks.data ?? []) {
    const date = localIso(new Date(t.dueAt));
    tasksOn.set(date, [...(tasksOn.get(date) ?? []), t]);
  }

  const dayLink = (date) => `/hrms/attendance/day?entityId=${entityId}&date=${date}`;

  /** What happens on a date, as calendar dots and list rows. */
  const itemsOn = (date) => {
    const items = [];
    if (holidayOn.has(date)) items.push({ kind: 'holiday', title: holidayOn.get(date), sub: 'Holiday' });
    const day = byDate.get(date);
    const upcoming = o?.upcoming?.find((u) => u.date === date);
    const leave = day?.leave?.length ? day.leave : (upcoming?.leave ?? []);
    if (leave.length) items.push({ kind: 'leave', title: `${leave.length} on leave`, sub: names(leave, employees) });
    if (day?.absent?.length)
      items.push({
        kind: 'absent',
        title: `${day.absent.length} absent`,
        sub: names(day.absent, employees),
        to: dayLink(date),
      });
    if (day?.late?.length)
      items.push({
        kind: 'late',
        title: `${day.late.length} late`,
        sub: names(day.late, employees),
        to: dayLink(date),
      });
    for (const t of tasksOn.get(date) ?? []) {
      items.push({
        kind: 'task',
        title: t.title,
        sub: `${timeOf.format(new Date(t.dueAt))} · ${t.assignee?.displayName ?? ''}`,
        to: `/tasks/${t.id}`,
      });
    }
    return items;
  };

  const markers = new Map();
  for (let d = 1; d <= Number(to.slice(8)); d += 1) {
    const date = `${from.slice(0, 8)}${String(d).padStart(2, '0')}`;
    const kinds = [...new Set(itemsOn(date).map((i) => i.kind))];
    if (kinds.length)
      markers.set(
        date,
        kinds.map((k) => ({ color: KINDS[k].color, label: KINDS[k].label })),
      );
  }
  const items = itemsOn(selected);
  const legend = Object.entries(KINDS).filter(([k]) => (k === 'task' ? canTasks : canHr));

  return (
    <Panel title={title}>
      <div className="grid gap-4 sm:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)]">
        <div>
          <MonthCalendar
            year={view.year}
            month={view.month}
            today={today}
            selected={selected}
            onSelect={setSelected}
            onMonthChange={(delta) => {
              const index = view.year * 12 + view.month - 1 + delta;
              setView({ year: Math.floor(index / 12), month: (index % 12) + 1 });
            }}
            markers={markers}
            busy={overview.loading || tasks.loading}
          />
          <ul className="mt-2.5 flex flex-wrap gap-x-3 gap-y-1 text-overline text-ink-muted" aria-label="Legend">
            {legend.map(([k, v]) => (
              <li key={k} className="inline-flex items-center gap-1.5">
                <span aria-hidden="true" className="size-1.5 rounded-full" style={{ background: v.color }} />
                {v.label}
              </li>
            ))}
          </ul>
        </div>
        <div className="min-w-0">
          <p className="mb-2 text-small font-bold text-ink">
            {selected === today ? 'Today · ' : ''}
            {dayHead.format(new Date(`${selected}T00:00:00Z`))}
          </p>
          {items.length === 0 ? (
            <div className="flex flex-col items-center gap-1.5 rounded-xl border border-dashed border-line-strong px-3 py-6 text-center">
              <CalendarDays className="size-5 text-ink-muted" aria-hidden="true" />
              <p className="text-small font-semibold text-ink">Nothing on this day</p>
              <p className="text-caption text-ink-muted">
                Leave, absences, late arrivals, holidays and deadlines show here.
              </p>
            </div>
          ) : (
            <ul className="flex max-h-[250px] flex-col gap-1.5 overflow-y-auto pr-0.5">
              {items.map((item, i) => {
                const k = KINDS[item.kind];
                const Icon = k.icon;
                const body = (
                  <>
                    <span
                      aria-hidden="true"
                      className={`flex size-6 shrink-0 items-center justify-center rounded-md bg-surface ${k.ink}`}
                    >
                      <Icon className="size-3.5" />
                    </span>
                    <span className="min-w-0">
                      <span className="block truncate text-caption font-semibold text-ink">{item.title}</span>
                      {item.sub && <span className="block truncate text-overline text-ink-muted">{item.sub}</span>}
                    </span>
                  </>
                );
                const cls = `${k.tile} flex items-center gap-2.5 rounded-xl border border-glass-line px-2.5 py-2`;
                return (
                  <li key={`${item.kind}-${i}`}>
                    {item.to ? (
                      <Link
                        to={item.to}
                        className={`${cls} transition-shadow hover:shadow-[0_4px_12px_var(--color-glass-shadow)] focus-visible:outline-2 focus-visible:outline-primary`}
                      >
                        {body}
                      </Link>
                    ) : (
                      <div className={cls}>{body}</div>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </div>
    </Panel>
  );
}
