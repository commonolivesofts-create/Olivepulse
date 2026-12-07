import { Link } from 'react-router';
import { AlarmClock, FolderKanban, NotebookPen, TrendingUp } from '../../../components/ui/symbols.jsx';
import { AreaChart } from '../../../components/ui/AreaChart.jsx';
import { Avatar } from '../../../components/ui/Avatar.jsx';
import { EmptyState } from '../../../components/ui/EmptyState.jsx';
import { Panel } from '../../../components/ui/Panel.jsx';
import { ProgressBar } from '../../../components/ui/ProgressBar.jsx';
import { Skeleton } from '../../../components/ui/Skeleton.jsx';
import { PriorityBadge } from '../../projects/ProjectBadges.jsx';
import { formatDue } from '../../tasks/taskLabels.js';
import { CardSkeleton, ViewAll } from './AttendanceWidgets.jsx';

const weekLabel = new Intl.DateTimeFormat(undefined, { day: 'numeric', month: 'short', timeZone: 'UTC' });
const fmt = (iso) => weekLabel.format(new Date(`${iso}T00:00:00Z`));

/** Tasks completed per week for the last 8 weeks (the work summary's count), as a line and area chart. */
export function CompletionTrend({ report, loading }) {
  const weeks = report?.trends ?? [];
  const max = Math.max(4, ...weeks.map((w) => w.completed));
  const points = weeks.map((w, i) => ({
    label: `Week of ${fmt(w.from)}`,
    axisLabel: i % 2 === 1 || i === weeks.length - 1 ? fmt(w.from) : '',
    value: w.completed,
    detail: w.rate === null || w.rate === undefined ? undefined : `${w.rate}% daily updates on time`,
  }));
  const total = weeks.reduce((s, w) => s + w.completed, 0);
  return (
    <Panel
      title="Tasks completed"
      description={weeks.length ? `${total} in the last 8 weeks · ${report.thisWeek.completed} this week` : 'Per week'}
      actions={<ViewAll to="/reports/employees" label="Work summary" />}
    >
      {loading && !report ? (
        <Skeleton className="h-[160px] w-full rounded-xl" />
      ) : weeks.length === 0 ? (
        <EmptyState icon={TrendingUp} title="No weeks to show yet" />
      ) : (
        <AreaChart
          points={points}
          unit=""
          range={[0, Math.ceil(max / 4) * 4]} // four grid steps, so every tick is a whole number
          summary={`Tasks completed per week over the last 8 weeks: ${weeks.map((w) => w.completed).join(', ')}.`}
        />
      )}
    </Panel>
  );
}

/** Active projects that need attention first (overdue, then open work), with their completion. */
export function ProjectProgress({ report, loading }) {
  const top = report?.projects?.top ?? [];
  return (
    <Panel
      title="Project progress"
      description={report?.projects ? `${report.projects.total} active projects` : undefined}
      actions={<ViewAll to="/reports/projects" />}
    >
      {loading && !report ? (
        <CardSkeleton rows={4} />
      ) : top.length === 0 ? (
        <EmptyState icon={FolderKanban} title="No active projects" />
      ) : (
        <ul className="flex flex-col">
          {top.map((p) => (
            <li key={p.project.id} className="border-b border-line/70 py-2.5 first:pt-0 last:border-b-0 last:pb-0">
              <Link
                to={`/projects/${p.project.id}`}
                className="-mx-1.5 block rounded-lg px-1.5 py-0.5 transition-colors hover:bg-primary-soft/45 focus-visible:outline-2 focus-visible:outline-primary"
              >
                <span className="flex items-center justify-between gap-3">
                  <span className="min-w-0 truncate text-small font-semibold text-ink">{p.project.name}</span>
                  <span className="text-caption font-bold text-ink tabular-nums">{p.completionPct ?? 0}%</span>
                </span>
                <ProgressBar value={p.completionPct} className="mt-1.5 w-full" />
                <span className="mt-1 flex gap-3 text-caption text-ink-muted tabular-nums">
                  <span>{p.open} open</span>
                  {p.overdue > 0 && <span className="font-semibold text-danger-text">{p.overdue} overdue</span>}
                  <span className="ml-auto truncate">{p.project.owner.displayName}</span>
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
}

/** The most urgent overdue tasks (highest priority, oldest due date first). */
export function OverdueTasks({ tasks, loading }) {
  const list = tasks?.urgent ?? [];
  return (
    <Panel
      title="Overdue"
      description={tasks ? `${tasks.overdue} open task${tasks.overdue === 1 ? '' : 's'} past due` : undefined}
      actions={<ViewAll to="/tasks?due=overdue" />}
    >
      {loading && !tasks ? (
        <CardSkeleton rows={4} />
      ) : list.length === 0 ? (
        <EmptyState icon={AlarmClock} title="Nothing overdue">
          Every open task is on time.
        </EmptyState>
      ) : (
        <ul className="flex flex-col">
          {list.map((t) => (
            <li key={t.id} className="border-b border-line/70 py-2 first:pt-0 last:border-b-0 last:pb-0">
              <Link
                to={`/tasks/${t.id}`}
                className="-mx-1.5 grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-3 rounded-lg px-1.5 py-0.5 transition-colors hover:bg-primary-soft/45 focus-visible:outline-2 focus-visible:outline-primary"
              >
                <Avatar name={t.assignee.displayName} size="md" />
                <span className="min-w-0">
                  <span className="block truncate text-small font-semibold text-ink">{t.title}</span>
                  <span className="block truncate text-caption text-danger-text tabular-nums">
                    Due {formatDue(t.dueAt)} · {t.assignee.displayName}
                  </span>
                </span>
                <PriorityBadge value={t.priority} />
              </Link>
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
}

/** Daily updates this month per team (the register's on-time rate), lowest first so gaps stand out. */
export function TeamUpdates({ report, loading }) {
  const teams = [...(report?.teams ?? [])].sort((a, b) => (a.rate ?? 0) - (b.rate ?? 0));
  return (
    <Panel title="Daily updates by team" description="This month" actions={<ViewAll to="/reports/daily-compliance" />}>
      {loading && !report ? (
        <CardSkeleton rows={3} />
      ) : teams.length === 0 ? (
        <EmptyState icon={NotebookPen} title="No teams to show" />
      ) : (
        <ul className="flex flex-col gap-3">
          {teams.map((t) => (
            <li key={t.lead.id}>
              <span className="flex items-center justify-between gap-3 text-small">
                <span className="min-w-0 truncate font-semibold text-ink">{t.lead.displayName}&apos;s team</span>
                <span className="font-bold text-ink tabular-nums">{t.rate ?? 0}%</span>
              </span>
              <ProgressBar value={t.rate} className="mt-1.5 w-full" />
              <span className="mt-1 block text-caption text-ink-muted tabular-nums">
                {t.people} people · {t.submitted} of {t.expected} updates · {t.missing} missing
              </span>
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
}
