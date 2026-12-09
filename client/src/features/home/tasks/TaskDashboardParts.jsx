import { Link } from 'react-router';
import { Avatar } from '../../../components/ui/Avatar.jsx';
import { Icon } from '../../../components/ui/Icon.jsx';
import { Panel } from '../../../components/ui/Panel.jsx';
import { Skeleton } from '../../../components/ui/Skeleton.jsx';
import { formatDate } from '../../../utils/format.js';
import { daysUntil } from '../overview/overviewData.js';
import { isoWeek, smoothPath, workloadRows } from './taskDashboardData.js';

/*
 * Stage 21B — the widgets of the Task Operations dashboard, after the v2 mockup. Real data only; every animation
 * stops with reduced motion and "Pause animations".
 */

const stagger = (i, base = 0) => ({ animationDelay: `${base + i * 60}ms` });
const MoreLink = ({ to, children }) => (
  <Link to={to} className="text-[12.5px] font-semibold text-primary hover:underline">
    {children} <span aria-hidden="true">→</span>
  </Link>
);
const Dot = ({ className }) => <span aria-hidden="true" className={`size-2 rounded-[3px] ${className}`} />;

/* ---------------- Throughput ---------------- */

/** Tasks created and completed per week for 12 weeks: completed as a filled line, created as a dashed line. */
export function Throughput({ weeks, loading }) {
  const list = weeks ?? [];
  const max = Math.max(1, ...list.map((w) => Math.max(w.created, w.completed)));
  const done = smoothPath(
    list.map((w) => w.completed),
    max,
  );
  const created = smoothPath(
    list.map((w) => w.created),
    max,
  );
  const total = (key) => list.reduce((s, w) => s + w[key], 0);
  return (
    <Panel
      className="op-up"
      title="Throughput"
      description="Tasks created vs. completed, last 12 weeks"
      actions={
        <div className="flex gap-3.5 text-[12px] font-medium text-ink-muted">
          <span className="flex items-center gap-1.5">
            <Dot className="bg-fill" />
            Completed
          </span>
          <span className="flex items-center gap-1.5">
            <Dot className="bg-ink-faint" />
            Created
          </span>
        </div>
      }
    >
      {loading && !weeks ? (
        <Skeleton className="h-[220px] w-full rounded-xl" />
      ) : (
        <>
          <svg
            viewBox="0 0 600 220"
            preserveAspectRatio="none"
            className="h-[220px] w-full overflow-visible"
            role="img"
            aria-label={`Last 12 weeks: ${total('created')} tasks created, ${total('completed')} completed`}
          >
            {[0.25, 0.5, 0.75].map((f) => (
              <line key={f} x1="0" x2="600" y1={220 * f} y2={220 * f} stroke="var(--color-line)" strokeWidth="1" />
            ))}
            {done && (
              <path d={`${done} L600 220 L0 220 Z`} fill="var(--color-fill)" opacity="0.12" className="op-fade-in" />
            )}
            {created && (
              <path
                d={created}
                fill="none"
                stroke="var(--color-ink-faint)"
                strokeWidth="2"
                strokeDasharray="5 6"
                vectorEffect="non-scaling-stroke"
                className="op-fade-in"
              />
            )}
            {done && (
              <path
                d={done}
                pathLength="1"
                fill="none"
                stroke="var(--color-fill)"
                strokeWidth="3"
                strokeLinecap="round"
                vectorEffect="non-scaling-stroke"
                className="op-draw"
              />
            )}
          </svg>
          <div className="mt-2 flex justify-between" aria-hidden="true">
            {list.map((w) => (
              <span key={w.from} className="font-mono text-[10.5px] text-ink-faint">
                W{isoWeek(w.from)}
              </span>
            ))}
          </div>
          <table className="sr-only">
            <caption>Tasks per week</caption>
            <thead>
              <tr>
                <th>Week from</th>
                <th>Created</th>
                <th>Completed</th>
              </tr>
            </thead>
            <tbody>
              {list.map((w) => (
                <tr key={w.from}>
                  <td>{formatDate(w.from)}</td>
                  <td>{w.created}</td>
                  <td>{w.completed}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </>
      )}
    </Panel>
  );
}

/* ---------------- Workload ---------------- */

/** Estimated hours of open tasks per person, busiest first (no capacity line: capacity is not recorded). */
export function Workload({ rows, loading }) {
  const people = workloadRows(rows ?? []);
  return (
    <Panel
      className="op-up"
      style={stagger(1)}
      title="Workload"
      description="Estimated hours of open tasks"
      actions={<MoreLink to="/reports/team-capacity">Team capacity</MoreLink>}
    >
      {loading && !rows ? (
        <div className="flex flex-col gap-3">
          {[0, 1, 2, 3].map((i) => (
            <Skeleton key={i} className="h-9 w-full rounded-xl" />
          ))}
        </div>
      ) : people.length === 0 ? (
        <p className="py-6 text-center text-small text-ink-muted">Nobody has open tasks.</p>
      ) : (
        <ul className="flex flex-col gap-3.5">
          {people.map((p, i) => (
            <li key={p.id} className="flex items-center gap-3">
              <Avatar name={p.name} size="md" />
              <div className="min-w-0 flex-1">
                <div className="mb-1.5 flex justify-between gap-2 text-[12.5px]">
                  <span className="truncate font-medium text-ink">{p.name}</span>
                  <span className="shrink-0 font-mono text-ink-muted tabular-nums">
                    {p.hours} h{p.unestimated ? ` · ${p.unestimated} unestimated` : ''}
                  </span>
                </div>
                <div className="h-1.5 overflow-hidden rounded-full bg-surface-alt" aria-hidden="true">
                  <div
                    className="op-grow-x h-full rounded-full bg-fill"
                    style={{ width: `${Math.max(2, p.width * 100)}%`, ...stagger(i, 200) }}
                  />
                </div>
              </div>
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
}

/* ---------------- Board snapshot ---------------- */

const COLUMNS = [
  { status: 'TODO', label: 'To do', dot: 'bg-ink-faint' },
  { status: 'IN_PROGRESS', label: 'In progress', dot: 'bg-fill' },
  { status: 'IN_REVIEW', label: 'In review', dot: 'bg-warning' },
  { status: 'BLOCKED', label: 'Blocked', dot: 'bg-danger' },
];
const PRIORITY = {
  CRITICAL: { label: 'Critical', className: 'text-danger-text' },
  HIGH: { label: 'High', className: 'text-danger-text' },
  MEDIUM: { label: 'Med', className: 'text-warning-text' },
  LOW: { label: 'Low', className: 'text-ink-faint' },
};
function dueLabel(dueAt) {
  if (!dueAt) return 'No due date';
  const days = daysUntil(dueAt);
  if (days < 0) return 'Overdue';
  if (days === 0) return 'Today';
  return formatDate(dueAt.slice(0, 10));
}

/** Four board columns with their totals and the first two cards of each. */
export function BoardSnapshot({ board, loading }) {
  const columns = COLUMNS.map((c) => {
    const col = board?.columns?.find((x) => x.status === c.status);
    return { ...c, total: col?.total ?? 0, items: (col?.items ?? []).slice(0, 2) };
  });
  return (
    <Panel className="op-up" title="Board snapshot" actions={<MoreLink to="/tasks/board">Open board</MoreLink>}>
      {loading && !board ? (
        <Skeleton className="h-[220px] w-full rounded-xl" />
      ) : (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
          {columns.map((col, ci) => (
            <section key={col.status} aria-label={`${col.label}, ${col.total}`} className="flex min-w-0 flex-col gap-2">
              <h3 className="flex items-center gap-2 font-sans text-[12.5px] font-semibold tracking-normal text-ink">
                <Dot className={col.dot} />
                {col.label}
                <span className="ml-auto font-mono text-[11px] font-medium text-ink-faint tabular-nums">
                  {col.total}
                </span>
              </h3>
              {col.items.length === 0 ? (
                <p className="rounded-[12px] border border-dashed border-line-strong px-3 py-4 text-center text-[12px] text-ink-faint">
                  Nothing here
                </p>
              ) : (
                col.items.map((t, j) => (
                  <Link
                    key={t.id}
                    to={`/tasks/${t.id}`}
                    className="op-up flex flex-col gap-2 rounded-[12px] border border-line bg-surface-alt p-3 transition-[border-color,transform] hover:-translate-y-px hover:border-line-strong focus-visible:outline-2 focus-visible:outline-primary motion-reduce:hover:translate-y-0"
                    style={stagger(ci * 2 + j, 350)}
                  >
                    <span className="flex items-center gap-1.5 font-mono text-[10.5px] text-ink-muted">
                      <Dot className={col.dot} />
                      {t.project?.projectCode ?? t.taskNo}
                    </span>
                    <span className="line-clamp-2 text-[13px] leading-snug font-medium text-ink">{t.title}</span>
                    <span className="flex items-center justify-between text-[11.5px] text-ink-muted">
                      <span className="flex items-center gap-1">
                        <Icon name="event" size={14} />
                        {dueLabel(t.dueAt)}
                      </span>
                      <span className={`font-mono font-medium ${PRIORITY[t.priority]?.className ?? ''}`}>
                        {PRIORITY[t.priority]?.label ?? t.priority}
                      </span>
                    </span>
                  </Link>
                ))
              )}
            </section>
          ))}
        </div>
      )}
    </Panel>
  );
}

/* ---------------- Projects ---------------- */

/** Active projects: a 20-segment progress bar and "done / all tasks · open · overdue". */
export function ProjectsCard({ projects, loading }) {
  const top = projects?.top ?? [];
  return (
    <Panel
      className="op-up"
      style={stagger(1)}
      title="Projects"
      actions={<MoreLink to="/projects">All {projects?.total ?? ''}</MoreLink>}
    >
      {loading && !projects ? (
        <div className="flex flex-col gap-3">
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} className="h-10 w-full rounded-xl" />
          ))}
        </div>
      ) : top.length === 0 ? (
        <p className="py-6 text-center text-small text-ink-muted">No active projects.</p>
      ) : (
        <ul className="flex flex-col gap-4">
          {top.map((p, i) => {
            const lit = Math.round((p.completionPct ?? 0) / 5);
            return (
              <li key={p.project.id}>
                <div className="mb-1.5 flex justify-between gap-2 text-[13px]">
                  <Link to={`/projects/${p.project.id}`} className="truncate font-medium text-ink hover:text-primary">
                    {p.project.name}
                  </Link>
                  <span className="font-mono text-ink-muted tabular-nums">{p.completionPct ?? 0}%</span>
                </div>
                <div className="flex gap-[3px]" aria-hidden="true">
                  {Array.from({ length: 20 }, (_, s) => (
                    <span
                      key={s}
                      className={`op-fade-in h-2 flex-1 rounded-[2px] ${s < lit ? 'bg-fill' : 'bg-surface-alt'}`}
                      style={{ animationDelay: `${300 + i * 80 + s * 18}ms` }}
                    />
                  ))}
                </div>
                <p className="mt-1.5 text-[11.5px] text-ink-muted">
                  <span className="font-mono tabular-nums">
                    {p.completed} / {p.tasks}
                  </span>{' '}
                  tasks · {p.open} open{p.overdue ? ` · ${p.overdue} overdue` : ''}
                </p>
              </li>
            );
          })}
        </ul>
      )}
    </Panel>
  );
}
