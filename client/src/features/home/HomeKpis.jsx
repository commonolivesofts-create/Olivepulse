import {
  AlarmClock,
  ArrowDownRight,
  ArrowRight,
  ArrowUpRight,
  CheckCheck,
  CircleCheck,
  ClipboardCheck,
  ListTodo,
} from 'lucide-react';
import { Link } from 'react-router';
import { Skeleton } from '../../components/ui/Skeleton.jsx';
import { StackedBar } from '../../components/ui/StackedBar.jsx';
import { useCountUp } from '../../hooks/useCountUp.js';
import { custom, openCount, useDashboard } from './useDashboard.js';

/** A number that counts up; screen readers get the final value. */
function Figure({ value, suffix = '', className = 'text-ink' }) {
  const shown = useCountUp(value);
  return (
    <span className={`font-mono text-[30px] leading-none font-semibold tracking-tight tabular-nums ${className}`}>
      <span aria-hidden="true">
        {shown === null ? '—' : Math.round(shown)}
        {shown !== null && suffix && <span className="text-[16px] text-ink-muted">{suffix}</span>}
      </span>
      <span className="sr-only">{value === null ? 'no data' : `${value}${suffix}`}</span>
    </span>
  );
}

/** Change against last week. */
function Delta({ now, before, unit = '' }) {
  if (now === null || now === undefined || before === null || before === undefined) return null;
  const diff = Math.round(now - before);
  let Icon = ArrowRight;
  let tone = 'text-ink-muted';
  if (diff > 0) [Icon, tone] = [ArrowUpRight, 'text-success-text'];
  if (diff < 0) [Icon, tone] = [ArrowDownRight, 'text-danger-text'];
  return (
    <span className={`inline-flex items-center gap-0.5 font-mono text-caption font-medium ${tone}`}>
      <Icon className="size-3.5" aria-hidden="true" />
      {diff > 0 ? '+' : ''}
      {diff}
      {unit}
      <span className="font-sans font-normal text-ink-muted">&nbsp;vs last week</span>
    </span>
  );
}

/** A small half-ring for a percentage (decorative; the number is written next to it). */
function MiniArc({ value }) {
  const r = 30;
  const len = Math.PI * r;
  const pct = Math.max(0, Math.min(100, value ?? 0));
  return (
    <svg viewBox="0 0 72 40" className="h-10 w-18 shrink-0 overflow-visible" aria-hidden="true">
      <path
        d={`M6,36 A${r},${r} 0 0 1 66,36`}
        fill="none"
        strokeWidth="7"
        strokeLinecap="round"
        className="op-arc-track"
      />
      <path
        d={`M6,36 A${r},${r} 0 0 1 66,36`}
        fill="none"
        strokeWidth="7"
        strokeLinecap="round"
        strokeDasharray={len}
        strokeDashoffset={len * (1 - pct / 100)}
        className="op-mini-arc"
        style={{ '--op-arc-full': len }}
      />
    </svg>
  );
}

/** Eight small columns, this week in the accent. Decorative: the number says the same. */
function MiniBars({ values }) {
  const top = Math.max(1, ...values.map((v) => v ?? 0));
  return (
    <span className="flex h-10 items-end gap-1" aria-hidden="true">
      {values.map((v, i) => (
        <span
          key={`week-${i}`}
          className={`op-grow-y w-1.5 rounded-full ${i === values.length - 1 ? 'bg-fill' : 'bg-line-strong'}`}
          style={{ height: `${Math.max(10, ((v ?? 0) / top) * 100)}%`, animationDelay: `${i * 45}ms` }}
        />
      ))}
    </span>
  );
}

/** One tile: a linked title with its icon, then its own presentation. All tiles share one height. */
function Tile({ icon: Icon, title, to, tone, index, children }) {
  return (
    <section
      className={`op-pane op-kpi-tile op-tone-${tone} flex min-h-40 flex-col gap-3 p-4`}
      style={{ animationDelay: `${index * 70}ms` }}
    >
      <h2 className="flex items-center gap-2 text-small font-medium text-ink-muted">
        <span className="op-kpi-icon flex size-7 items-center justify-center rounded-lg">
          <Icon className="size-4" aria-hidden="true" />
        </span>
        <Link
          to={to}
          className="group inline-flex items-center gap-1 rounded-sm hover:text-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
        >
          {title}
          <ArrowRight
            className="size-3.5 -translate-x-1 opacity-0 transition-all group-hover:translate-x-0 group-hover:opacity-100"
            aria-hidden="true"
          />
        </Link>
      </h2>
      {children}
    </section>
  );
}

/**
 * The key figures under the Today bar (redesign part 3): four equal tiles, each drawn the way that suits it.
 * From the shared dashboard answer; every title links to the report the number comes from (D-11). While loading,
 * tiles of the same size hold the space.
 */
export function HomeKpis() {
  const { data, loading } = useDashboard();
  if (loading && !data) {
    return (
      <>
        {[0, 1, 2, 3].map((i) => (
          <div key={i} role="status" aria-label="Loading…" className="op-pane flex min-h-40 flex-col gap-3 p-4">
            <Skeleton className="h-5 w-32" />
            <Skeleton className="h-8 w-20" />
            <Skeleton className="mt-auto h-3 w-full" />
          </div>
        ))}
      </>
    );
  }
  if (!data?.setup) return null;

  const week = data.thisWeek;
  const prev = data.trends.at(-2);
  const range = custom(week.from, week.to);
  const tasks = data.tasks;
  const blocked = tasks?.byStatus.BLOCKED ?? 0;

  return (
    <>
      <Tile
        icon={ClipboardCheck}
        title="Daily updates · this week"
        to={`/reports/daily-compliance?${range}`}
        tone="blue"
        index={0}
      >
        <div className="flex items-end justify-between gap-3">
          <Figure value={week.rate} suffix="%" />
          <MiniArc value={week.rate} />
        </div>
        <p className="text-caption text-ink-muted">Working days that have an update</p>
        <div className="mt-auto">
          <Delta now={week.rate} before={prev?.rate} unit=" pts" />
        </div>
      </Tile>

      <Tile icon={CheckCheck} title="Completed · this week" to={`/reports/employees?${range}`} tone="emerald" index={1}>
        <div className="flex items-end justify-between gap-3">
          <Figure value={week.completed} />
          <MiniBars values={data.trends.map((w) => w.completed)} />
        </div>
        <p className="text-caption text-ink-muted">Tasks finished, with the last 8 weeks</p>
        <div className="mt-auto">
          <Delta now={week.completed} before={prev?.completed} />
        </div>
      </Tile>

      {tasks && (
        <Tile icon={ListTodo} title="Open work" to="/reports/tasks?status=open&when=any" tone="violet" index={2}>
          <Figure value={openCount(tasks)} />
          <div className="mt-auto">
            <StackedBar
              label="Open tasks by status"
              items={[
                { key: 'TODO', label: 'To do', tone: 'neutral' },
                { key: 'IN_PROGRESS', label: 'Doing', tone: 'info' },
                { key: 'IN_REVIEW', label: 'Review', tone: 'violet' },
                { key: 'BLOCKED', label: 'Blocked', tone: 'danger' },
              ].map((s) => ({
                ...s,
                value: tasks.byStatus[s.key] ?? 0,
                to: `/reports/tasks?status=${s.key}&when=any`,
              }))}
            />
          </div>
        </Tile>
      )}

      {tasks && (
        <Tile icon={AlarmClock} title="Needs attention" to="/reports/tasks?due=overdue&when=any" tone="pink" index={3}>
          {tasks.overdue === 0 && blocked === 0 ? (
            <p className="flex flex-1 items-center gap-2 text-small font-medium text-success-text">
              <CircleCheck className="size-5" aria-hidden="true" />
              All clear — nothing overdue or blocked
            </p>
          ) : (
            <>
              <div className="flex items-center gap-3">
                <span className={`relative flex ${tasks.overdue ? 'op-alarm' : ''}`}>
                  <Figure value={tasks.overdue} className={tasks.overdue ? 'text-danger-text' : 'text-ink'} />
                </span>
                <span className="text-caption text-ink-muted">overdue</span>
              </div>
              <Link
                to="/reports/tasks?status=BLOCKED&when=any"
                className="mt-auto flex items-center justify-between rounded-xl bg-surface-alt px-3 py-2 text-small hover:bg-line focus-visible:outline-2 focus-visible:outline-primary"
              >
                <span className="text-ink-muted">Blocked</span>
                <span className={`font-mono font-semibold ${blocked ? 'text-warning-text' : 'text-ink'}`}>
                  {blocked}
                </span>
              </Link>
            </>
          )}
        </Tile>
      )}
    </>
  );
}
