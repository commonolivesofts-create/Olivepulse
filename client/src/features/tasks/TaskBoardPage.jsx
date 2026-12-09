import { useCallback } from 'react';
import { Link, useSearchParams } from 'react-router';
import { Alert } from '../../components/ui/Alert.jsx';
import { Avatar } from '../../components/ui/Avatar.jsx';
import { Icon } from '../../components/ui/Icon.jsx';
import { Board, BoardCard, BoardColumn } from '../../components/ui/Board.jsx';
import { Panel } from '../../components/ui/Panel.jsx';
import { SearchInput } from '../../components/ui/SearchInput.jsx';
import { FilterSelect } from '../../components/ui/SelectField.jsx';
import { Spinner } from '../../components/ui/Spinner.jsx';
import { CodeChip } from '../../components/ui/Table.jsx';
import { useApiData } from '../../hooks/useApiData.js';
import { useDocumentTitle } from '../../hooks/useDocumentTitle.js';
import { useAuth } from '../auth/authContext.js';
import { PRIORITIES, priority as priorityOf } from '../projects/projectLabels.js';
import { formatDue, taskStatus } from './taskLabels.js';
import { TasksHeader } from './TaskTable.jsx';
import { fetchBoard, fetchTaskProjectOptions } from './tasksApi.js';

/* Stage 21G: the status dot of each column and the priority pill (mockup "Sprint board"). */
const STATUS_DOT = {
  TODO: 'bg-ink-faint',
  IN_PROGRESS: 'bg-fill',
  IN_REVIEW: 'bg-warning',
  BLOCKED: 'bg-danger',
  COMPLETED: 'bg-success',
};
const PRIORITY_PILL = {
  CRITICAL: 'bg-danger-soft text-danger-text',
  HIGH: 'bg-danger-soft text-danger-text',
  MEDIUM: 'bg-warning-soft text-warning-text',
  LOW: 'bg-surface-alt text-ink-muted',
};
/** A stable colour per project (status-free tokens only), for the small tag dot. */
/** "6 Dec" on the card; the full due date and time are in its tooltip. */
const shortDay = new Intl.DateTimeFormat(undefined, { day: 'numeric', month: 'short' });
const PROJECT_DOTS = ['bg-fill', 'bg-info', 'bg-lilac', 'bg-warning', 'bg-success', 'bg-mint'];
const projectDot = (id) => PROJECT_DOTS[Number(id) % PROJECT_DOTS.length];

const LIST_PATH = { mine: '/tasks/mine', team: '/tasks/team', all: '/tasks' };
const PRIORITY_OPTIONS = [{ value: '', label: 'All priorities' }, ...PRIORITIES];
const loadProjects = (signal) => fetchTaskProjectOptions(signal);

/**
 * Tasks in columns by status (decision D-39). Cards link to the task page, where status changes happen,
 * so the workflow rules and reasons (D-8, D-36) always apply. Filters live in the URL.
 */
export function TaskBoardPage() {
  useDocumentTitle('Task board');
  const { me, hasPermission } = useAuth();
  const seesOthers = me.role.dataScope !== 'SELF';
  const [searchParams, setSearchParams] = useSearchParams();
  const queryKey = searchParams.toString();
  const view = searchParams.get('view') ?? 'mine';

  const load = useCallback(
    (signal) => fetchBoard({ ...Object.fromEntries(new URLSearchParams(queryKey)), view }, signal),
    [queryKey, view],
  );
  const { data: board, error, loading } = useApiData(load);
  const { data: projects } = useApiData(loadProjects);

  const update = useCallback(
    (changes) =>
      setSearchParams((prev) => {
        const next = new URLSearchParams(prev);
        for (const [key, value] of Object.entries(changes)) {
          if (value === '' || value == null) next.delete(key);
          else next.set(key, String(value));
        }
        return next;
      }),
    [setSearchParams],
  );
  const onSearch = useCallback((q) => update({ q }), [update]);

  const viewOptions = [
    { value: 'mine', label: 'My tasks' },
    ...(seesOthers ? [{ value: 'team', label: 'Team tasks' }] : []),
    { value: 'all', label: seesOthers ? 'All tasks' : 'All I can see' },
  ];
  const projectOptions = [
    { value: '', label: 'All projects' },
    { value: 'none', label: 'No project' },
    ...(projects ?? []).map((p) => ({ value: String(p.id), label: `${p.projectCode} · ${p.name}` })),
  ];
  // The same filters, opened as a list, for "see all" links under each column.
  const listLink = (status) => {
    const params = new URLSearchParams(queryKey);
    params.delete('view');
    params.set('status', status);
    return `${LIST_PATH[view]}?${params}`;
  };

  return (
    <>
      <TasksHeader />
      <p className="mb-4 text-ink-muted">
        Open a card to change its status. Completed shows the last {board?.completedDays ?? 14} days; cancelled tasks
        are only in the lists.
      </p>

      <Panel bodyClassName="" className="mb-4">
        <div className="flex flex-col flex-wrap gap-2 p-3 sm:flex-row">
          <div className="sm:min-w-64 sm:flex-1">
            <SearchInput
              value={searchParams.get('q') ?? ''}
              onChange={onSearch}
              placeholder="Search title or number…"
            />
          </div>
          <FilterSelect label="Whose tasks" value={view} options={viewOptions} onChange={(v) => update({ view: v })} />
          <FilterSelect
            label="Project"
            value={searchParams.get('projectId') ?? ''}
            options={projectOptions}
            onChange={(projectId) => update({ projectId })}
          />
          <FilterSelect
            label="Priority"
            value={searchParams.get('priority') ?? ''}
            options={PRIORITY_OPTIONS}
            onChange={(priority) => update({ priority })}
          />
        </div>
      </Panel>

      {error && <Alert tone="error">{error.message}</Alert>}
      {loading && !board && <Spinner />}
      {board && (
        <div className={loading ? 'opacity-60' : undefined}>
          <Board label="Tasks by status">
            {board.columns.map((column) => (
              <BoardColumn
                key={column.status}
                title={taskStatus(column.status).label}
                count={column.total}
                dot={STATUS_DOT[column.status] ?? 'bg-ink-faint'}
                empty="No tasks."
                footer={
                  column.status === 'TODO' && hasPermission('tasks.create') ? (
                    <Link
                      to="/tasks/new"
                      className="flex h-[38px] items-center justify-center gap-1.5 rounded-[12px] border-[1.5px] border-dashed border-line-strong text-[12.5px] font-medium text-ink-muted transition-colors hover:border-fill hover:text-ink focus-visible:outline-2 focus-visible:outline-primary"
                    >
                      <Icon name="add" size={17} />
                      Add task
                    </Link>
                  ) : column.total > column.items.length || column.status === 'COMPLETED' ? (
                    <Link to={listLink(column.status)} className="font-medium text-primary hover:underline">
                      {column.total > column.items.length
                        ? `Showing ${column.items.length} of ${column.total} · open the list`
                        : 'All completed tasks'}
                    </Link>
                  ) : undefined
                }
              >
                {column.items.map((task, index) => (
                  <BoardCard key={task.id} index={index}>
                    <p className="flex items-center gap-1.5 text-[11px] font-medium text-ink-muted">
                      <span
                        aria-hidden="true"
                        className={`size-[7px] rounded-[2px] ${task.project ? projectDot(task.project.id) : 'bg-ink-faint'}`}
                      />
                      <span className="truncate">{task.project ? task.project.projectCode : 'No project'}</span>
                      <CodeChip>{task.taskNo}</CodeChip>
                      <span
                        className={`ml-auto shrink-0 rounded-[6px] px-[7px] py-1 text-[10px] leading-none font-semibold ${PRIORITY_PILL[task.priority] ?? PRIORITY_PILL.MEDIUM}`}
                      >
                        {priorityOf(task.priority)?.label ?? task.priority}
                      </span>
                    </p>
                    <Link
                      to={`/tasks/${task.id}`}
                      className="text-[13.5px] leading-[1.35] font-medium text-pretty text-ink hover:text-primary focus-visible:outline-2 focus-visible:outline-primary"
                    >
                      {task.title}
                    </Link>
                    <div className="flex items-center gap-2">
                      {task.assignee && (
                        <span title={task.assignee.displayName} className="flex min-w-0 items-center gap-1.5">
                          <Avatar name={task.assignee.displayName} />
                          <span className="truncate text-[11.5px] text-ink-muted">
                            {task.assignee.displayName.split(' ')[0]}
                          </span>
                        </span>
                      )}
                      <span className="ml-auto flex shrink-0 items-center gap-2.5 font-mono text-[11px] text-ink-faint">
                        {task.dueAt && (
                          <span
                            title={`Due ${formatDue(task.dueAt)}`}
                            className={`flex items-center gap-1 ${task.overdue ? 'text-danger-text' : ''}`}
                          >
                            <Icon name="event" size={14} />
                            {shortDay.format(new Date(task.dueAt))}
                            {task.overdue && <span className="sr-only"> (overdue)</span>}
                          </span>
                        )}
                        {task.estimatedMinutes ? (
                          <span className="flex items-center gap-1" title="Estimate">
                            <Icon name="timer" size={14} />
                            {Math.round(task.estimatedMinutes / 6) / 10}h
                          </span>
                        ) : null}
                      </span>
                    </div>
                  </BoardCard>
                ))}
              </BoardColumn>
            ))}
          </Board>
        </div>
      )}
    </>
  );
}
