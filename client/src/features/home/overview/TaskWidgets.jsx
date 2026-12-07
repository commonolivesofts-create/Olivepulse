import { useCallback, useState } from 'react';
import { Link } from 'react-router';
import {
  CalendarClock,
  CalendarDays,
  ClipboardList,
  Eye,
  Flag,
  ListChecks,
  SearchX,
} from '../../../components/ui/symbols.jsx';
import { Avatar } from '../../../components/ui/Avatar.jsx';
import { Badge } from '../../../components/ui/Badge.jsx';
import { DonutChart } from '../../../components/ui/DonutChart.jsx';
import { EmptyState } from '../../../components/ui/EmptyState.jsx';
import { Pagination } from '../../../components/ui/Pagination.jsx';
import { Panel } from '../../../components/ui/Panel.jsx';
import { SearchInput } from '../../../components/ui/SearchInput.jsx';
import { FilterSelect } from '../../../components/ui/SelectField.jsx';
import { Skeleton } from '../../../components/ui/Skeleton.jsx';
import { SortTh, Table, TableBody, TableHead, Td, Th, Tr } from '../../../components/ui/Table.jsx';
import { useApiData } from '../../../hooks/useApiData.js';
import { PriorityBadge } from '../../projects/ProjectBadges.jsx';
import { fetchAssigneeOptions } from '../../tasks/tasksApi.js';
import { TASK_STATUSES, formatDue } from '../../tasks/taskLabels.js';
import { TaskStatusBadge } from '../../tasks/TaskBadges.jsx';
import { CardSkeleton, ViewAll } from './AttendanceWidgets.jsx';
import { daysUntil, taskGroups, useTaskList } from './overviewData.js';

const skip = () => Promise.resolve({ data: null });
const dayMonth = new Intl.DateTimeFormat(undefined, { day: 'numeric', month: 'short' });

/** Task status breakdown: a donut of the tasks you can see by status, with the overdue count below. */
export function TaskStatusDonut({ tasks, loading }) {
  if (!tasks) {
    return (
      <Panel title="Task status">
        {loading ? (
          <Skeleton className="h-[118px] w-full rounded-xl" />
        ) : (
          <EmptyState icon={ListChecks} title="No tasks yet" />
        )}
      </Panel>
    );
  }
  const segments = taskGroups(tasks.byStatus).map((g) => ({ ...g, to: `/tasks?status=${g.status}` }));
  return (
    <Panel title="Task status" actions={<ViewAll to="/tasks?status=all" />}>
      <DonutChart
        segments={segments}
        centerLabel="Tasks"
        footer={
          tasks.overdue > 0 && (
            <Link
              to="/tasks?due=overdue"
              className="inline-flex items-center gap-1.5 rounded-full border border-danger-line bg-danger-soft px-2 py-0.5 text-caption font-semibold text-danger-text hover:underline"
            >
              <Flag className="size-3" aria-hidden="true" />
              {tasks.overdue} overdue
            </Link>
          )
        }
      />
    </Panel>
  );
}

/** Upcoming deadlines: open tasks due in the next 7 days, soonest first, urgency by colour and words. */
export function UpcomingDeadlines({ enabled }) {
  const { data, meta, loading } = useTaskList(
    { view: 'all', status: 'open', due: 'next7', sort: 'dueAt', order: 'asc', limit: 5 },
    enabled,
  );
  return (
    <Panel
      title="Upcoming deadlines"
      description={meta ? `${meta.total} due in the next 7 days` : undefined}
      actions={<ViewAll to="/tasks?due=next7" />}
    >
      {loading && !data ? (
        <CardSkeleton rows={4} />
      ) : !data || data.length === 0 ? (
        <EmptyState icon={CalendarClock} title="Nothing due this week">
          Open tasks due in the next 7 days show here.
        </EmptyState>
      ) : (
        <ul className="flex flex-col">
          {data.map((task) => {
            const left = daysUntil(task.dueAt);
            const urgent = left <= 1;
            const soon = left <= 3;
            let when = `Due ${dayMonth.format(new Date(task.dueAt))}`;
            if (left <= 0) when = 'Due today';
            else if (left === 1) when = 'Due tomorrow';
            return (
              <li key={task.id} className="border-b border-line/70 py-2 first:pt-0 last:border-b-0 last:pb-0">
                <Link
                  to={`/tasks/${task.id}`}
                  className="-mx-1.5 grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-3 rounded-lg px-1.5 py-0.5 transition-colors hover:bg-primary-soft/45 focus-visible:outline-2 focus-visible:outline-primary"
                >
                  <span
                    aria-hidden="true"
                    className={`flex size-[30px] items-center justify-center rounded-lg ${
                      urgent
                        ? 'bg-danger-soft text-danger-text'
                        : soon
                          ? 'bg-warning-soft text-warning-text'
                          : 'bg-primary-soft text-primary'
                    }`}
                  >
                    <ClipboardList className="size-4" />
                  </span>
                  <span className="min-w-0">
                    <span className="block truncate text-small font-semibold text-ink">{task.title}</span>
                    <span className="block truncate text-caption text-ink-muted">
                      {task.project?.name ?? 'No project'} · {task.assignee?.displayName}
                    </span>
                  </span>
                  <span
                    className={`rounded-lg border px-2 py-0.5 text-caption font-bold whitespace-nowrap ${
                      urgent
                        ? 'border-danger-line bg-danger-soft text-danger-text'
                        : soon
                          ? 'border-warning-line bg-warning-soft text-warning-text'
                          : 'border-line bg-surface-alt text-ink-muted'
                    }`}
                  >
                    {when}
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </Panel>
  );
}

const STATUS_OPTIONS = [
  { value: 'open', label: 'Open tasks' },
  { value: 'all', label: 'All tasks' },
  ...TASK_STATUSES.map((s) => ({ value: s.value, label: s.label })),
];
const PAGE = 6;
const loadPeople = (signal) => fetchAssigneeOptions(undefined, signal);

/**
 * Recent tasks: the latest changed tasks you can see, with search, status and person filters, sorting by any column,
 * pages, a compact row height and a sticky header. The same request and rules as the task list (/tasks).
 */
export function RecentTasks({ enabled }) {
  const [q, setQ] = useState('');
  const [status, setStatus] = useState('open');
  const [assigneeId, setAssigneeId] = useState('');
  const [sort, setSort] = useState({ sort: 'updatedAt', order: 'desc' });
  const [page, setPage] = useState(1);
  const people = useApiData(enabled ? loadPeople : skip);
  const { data, meta, loading, error } = useTaskList(
    { view: 'all', q, status, assigneeId, sort: sort.sort, order: sort.order, page, limit: PAGE },
    enabled,
  );
  const onSearch = useCallback((value) => {
    setQ(value);
    setPage(1);
  }, []);
  const filtered = q || status !== 'open' || assigneeId;
  const onSort = (column, order) => {
    setSort({ sort: column, order });
    setPage(1);
  };

  return (
    <Panel
      title="Recent tasks"
      actions={
        <div className="flex flex-wrap items-center gap-2">
          <div className="w-full sm:w-[220px]">
            <SearchInput value={q} onChange={onSearch} label="Search tasks" placeholder="Search tasks…" />
          </div>
          <FilterSelect
            label="Status"
            value={status}
            onChange={(v) => {
              setStatus(v);
              setPage(1);
            }}
            options={STATUS_OPTIONS}
          />
          <FilterSelect
            label="Assignee"
            value={assigneeId}
            onChange={(v) => {
              setAssigneeId(v);
              setPage(1);
            }}
            options={[
              { value: '', label: 'All members' },
              ...(people.data ?? []).map((p) => ({ value: String(p.id), label: p.displayName })),
            ]}
          />
          <ViewAll to="/tasks" />
        </div>
      }
    >
      {error ? (
        <EmptyState icon={SearchX} title="Tasks could not be loaded">
          {error.message}
        </EmptyState>
      ) : loading && !data ? (
        <div className="flex flex-col gap-2" aria-hidden="true">
          <Skeleton className="h-9 w-full rounded-xl" />
          {Array.from({ length: 5 }, (_, i) => (
            <Skeleton key={i} className="h-8 w-full" />
          ))}
        </div>
      ) : data.length === 0 ? (
        <EmptyState icon={filtered ? SearchX : ClipboardList} title={filtered ? 'No tasks match' : 'No tasks yet'}>
          {filtered ? 'Try another search, status or person.' : 'Tasks you create or assign show here.'}
        </EmptyState>
      ) : (
        <>
          <Table busy={loading} maxHeight="max-h-[420px]" minWidth="min-w-[760px]">
            <TableHead>
              <SortTh column="title" sort={sort.sort} order={sort.order} onSort={onSort}>
                Task
              </SortTh>
              <Th>Project</Th>
              <Th>Assignee</Th>
              <Th>Status</Th>
              <SortTh column="priority" sort={sort.sort} order={sort.order} onSort={onSort} firstOrder="desc">
                Priority
              </SortTh>
              <SortTh column="dueAt" sort={sort.sort} order={sort.order} onSort={onSort}>
                Due date
              </SortTh>
              <Th className="w-12">
                <span className="sr-only">Open</span>
              </Th>
            </TableHead>
            <TableBody>
              {data.map((task) => (
                <Tr key={task.id}>
                  <Td className="max-w-[280px]">
                    <Link
                      to={`/tasks/${task.id}`}
                      className="block truncate font-semibold text-ink hover:text-primary focus-visible:outline-2 focus-visible:outline-primary"
                    >
                      {task.title}
                    </Link>
                  </Td>
                  <Td>
                    {task.project ? (
                      <span className="inline-flex max-w-[180px] truncate rounded-full border border-primary/15 bg-primary-soft px-2 py-px text-caption font-semibold text-primary">
                        {task.project.name}
                      </span>
                    ) : (
                      <span className="text-ink-muted">—</span>
                    )}
                  </Td>
                  <Td>
                    {task.assignee && (
                      <span className="flex items-center gap-2">
                        <Avatar name={task.assignee.displayName} />
                        <span className="truncate">{task.assignee.displayName}</span>
                      </span>
                    )}
                  </Td>
                  <Td>
                    <TaskStatusBadge status={task.status} />
                  </Td>
                  <Td>
                    <PriorityBadge value={task.priority} />
                  </Td>
                  <Td>
                    <span
                      className={`inline-flex items-center gap-1.5 tabular-nums ${task.overdue ? 'font-semibold text-danger-text' : 'text-ink'}`}
                    >
                      <CalendarDays className="size-3.5 text-ink-muted" aria-hidden="true" />
                      {formatDue(task.dueAt)}
                      {task.overdue && <Badge tone="danger">Overdue</Badge>}
                    </span>
                  </Td>
                  <Td>
                    <Link
                      to={`/tasks/${task.id}`}
                      aria-label={`Open ${task.title}`}
                      className="flex size-control items-center justify-center rounded-lg text-ink-muted transition-colors hover:bg-surface-alt hover:text-ink focus-visible:outline-2 focus-visible:outline-primary"
                    >
                      <Eye className="size-4" aria-hidden="true" />
                    </Link>
                  </Td>
                </Tr>
              ))}
            </TableBody>
          </Table>
          {meta && meta.total > PAGE && (
            <div className="mt-3">
              <Pagination page={page} limit={PAGE} total={meta.total} onPageChange={setPage} />
            </div>
          )}
        </>
      )}
    </Panel>
  );
}
