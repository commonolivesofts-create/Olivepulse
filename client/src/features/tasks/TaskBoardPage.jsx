import { useCallback } from 'react';
import { Link, useSearchParams } from 'react-router';
import { Alert } from '../../components/ui/Alert.jsx';
import { Avatar } from '../../components/ui/Avatar.jsx';
import { Board, BoardCard, BoardColumn } from '../../components/ui/Board.jsx';
import { Panel } from '../../components/ui/Panel.jsx';
import { SearchInput } from '../../components/ui/SearchInput.jsx';
import { FilterSelect } from '../../components/ui/SelectField.jsx';
import { Spinner } from '../../components/ui/Spinner.jsx';
import { CodeChip } from '../../components/ui/Table.jsx';
import { useApiData } from '../../hooks/useApiData.js';
import { useDocumentTitle } from '../../hooks/useDocumentTitle.js';
import { useAuth } from '../auth/authContext.js';
import { PriorityBadge } from '../projects/ProjectBadges.jsx';
import { PRIORITIES } from '../projects/projectLabels.js';
import { OverdueBadge } from './TaskBadges.jsx';
import { formatDue, taskStatus } from './taskLabels.js';
import { TasksHeader } from './TaskTable.jsx';
import { fetchBoard, fetchTaskProjectOptions } from './tasksApi.js';

const LIST_PATH = { mine: '/tasks/mine', team: '/tasks/team', all: '/tasks' };
const PRIORITY_OPTIONS = [{ value: '', label: 'All priorities' }, ...PRIORITIES];
const loadProjects = (signal) => fetchTaskProjectOptions(signal);

/**
 * Tasks in columns by status (decision D-39). Cards link to the task page, where status changes happen,
 * so the workflow rules and reasons (D-8, D-36) always apply. Filters live in the URL.
 */
export function TaskBoardPage() {
  useDocumentTitle('Task board');
  const { me } = useAuth();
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
                empty="No tasks."
                footer={
                  column.total > column.items.length || column.status === 'COMPLETED' ? (
                    <Link to={listLink(column.status)} className="font-medium text-primary hover:underline">
                      {column.total > column.items.length
                        ? `Showing ${column.items.length} of ${column.total} · open the list`
                        : 'All completed tasks'}
                    </Link>
                  ) : undefined
                }
              >
                {column.items.map((task) => (
                  <BoardCard key={task.id}>
                    <Link to={`/tasks/${task.id}`} className="font-medium text-ink hover:text-primary hover:underline">
                      {task.title}
                    </Link>
                    <p className="mt-1 flex flex-wrap items-center gap-1.5 text-[12px] text-ink-muted">
                      <CodeChip>{task.taskNo}</CodeChip>
                      {task.project && <span>{task.project.projectCode}</span>}
                    </p>
                    <div className="mt-2 flex flex-wrap items-center gap-1.5">
                      <PriorityBadge value={task.priority} />
                      {task.overdue && <OverdueBadge />}
                    </div>
                    <p className="mt-2 flex min-w-0 items-center gap-1.5 text-[13px] text-ink">
                      <Avatar name={task.assignee?.displayName} />
                      <span className="truncate">{task.assignee?.displayName}</span>
                    </p>
                    {task.dueAt && <p className="mt-1 text-[13px] text-ink-muted">Due {formatDue(task.dueAt)}</p>}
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
