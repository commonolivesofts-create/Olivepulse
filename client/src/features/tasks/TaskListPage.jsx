import { useCallback, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { ListChecks, ListPlus, SlidersHorizontal } from 'lucide-react';
import { Alert } from '../../components/ui/Alert.jsx';
import { Avatar } from '../../components/ui/Avatar.jsx';
import { EmptyState } from '../../components/ui/EmptyState.jsx';
import { LinkButton } from '../../components/ui/LinkButton.jsx';
import { PageHeader } from '../../components/ui/PageHeader.jsx';
import { Pagination } from '../../components/ui/Pagination.jsx';
import { Panel } from '../../components/ui/Panel.jsx';
import { SearchInput } from '../../components/ui/SearchInput.jsx';
import { FilterSelect, SelectField } from '../../components/ui/SelectField.jsx';
import { Spinner } from '../../components/ui/Spinner.jsx';
import { CodeChip, Table, TableBody, TableHead, Td, Th, Tr } from '../../components/ui/Table.jsx';
import { Tabs } from '../../components/ui/Tabs.jsx';
import { TextButton } from '../../components/ui/TextButton.jsx';
import { TextField } from '../../components/ui/TextField.jsx';
import { useApiData } from '../../hooks/useApiData.js';
import { useDocumentTitle } from '../../hooks/useDocumentTitle.js';
import { apiRequest } from '../../services/apiClient.js';
import { useAuth } from '../auth/authContext.js';
import { PriorityBadge } from '../projects/ProjectBadges.jsx';
import { PRIORITIES } from '../projects/projectLabels.js';
import { OverdueBadge, TaskStatusBadge } from './TaskBadges.jsx';
import { TASK_STATUSES, endOfDayExclusive, formatDue, startOfDay } from './taskLabels.js';
import { fetchTaskProjectOptions, listTasks } from './tasksApi.js';

const PAGE_SIZE = 20;
const VIEWS = {
  mine: { title: 'My tasks', description: 'Tasks assigned to you.', empty: 'Nothing is assigned to you right now.' },
  team: {
    title: 'Team tasks',
    description: 'Tasks assigned to the people who report to you, directly or indirectly.',
    empty: 'Nobody in your team has a task here.',
  },
  all: {
    title: 'All tasks',
    description: 'Every task you can see: your team’s, the ones you created and those of your projects.',
    empty: 'No tasks yet.',
  },
};
const STATUS_OPTIONS = [
  { value: 'open', label: 'Open tasks' },
  { value: 'all', label: 'All statuses' },
  { value: 'closed', label: 'Completed or cancelled' },
  ...TASK_STATUSES,
];
const PRIORITY_OPTIONS = [{ value: '', label: 'All priorities' }, ...PRIORITIES];
const DUE_OPTIONS = [
  { value: '', label: 'Any due date' },
  { value: 'overdue', label: 'Overdue' },
  { value: 'next7', label: 'Due in the next 7 days' },
  { value: 'none', label: 'No due date' },
];
// One choice sets both the column and the direction.
const SORTS = {
  dueAt: { label: 'Sort: due date', order: 'asc' },
  priority: { label: 'Sort: priority', order: 'desc' },
  createdAt: { label: 'Sort: newest', order: 'desc' },
  updatedAt: { label: 'Sort: recently changed', order: 'desc' },
  title: { label: 'Sort: title', order: 'asc' },
};
const SORT_OPTIONS = Object.entries(SORTS).map(([value, { label }]) => ({ value, label }));
const DATE_FILTERS = ['dueFrom', 'dueTo', 'createdFrom', 'createdTo'];

const loadProjects = (signal) => fetchTaskProjectOptions(signal);
const loadPeople = (signal) => apiRequest('/employees/options', { signal });
// Employees have no team, so they skip loading the people list.
const loadNothing = () => Promise.resolve({ data: [] });

/** URL search params → API query (dates typed in the browser become instants in its time zone). */
function toApiQuery(params, view) {
  const query = { ...params, view, limit: PAGE_SIZE };
  query.order = SORTS[query.sort]?.order;
  query.dueFrom = startOfDay(params.dueFrom);
  query.dueTo = endOfDayExclusive(params.dueTo);
  query.createdFrom = startOfDay(params.createdFrom);
  query.createdTo = endOfDayExclusive(params.createdTo);
  return query;
}

/** My tasks / Team tasks / All tasks (sitemap, TSK-005). Filters live in the URL. */
export function TaskListPage({ view }) {
  const { me, hasPermission } = useAuth();
  const seesOthers = me.role.dataScope !== 'SELF';
  const text = VIEWS[view];
  useDocumentTitle(text.title);
  const [searchParams, setSearchParams] = useSearchParams();
  const queryKey = searchParams.toString();
  const [moreFilters, setMoreFilters] = useState(() => [...DATE_FILTERS, 'creatorId'].some((k) => searchParams.get(k)));

  const load = useCallback(
    (signal) => listTasks(toApiQuery(Object.fromEntries(new URLSearchParams(queryKey)), view), signal),
    [queryKey, view],
  );
  const { data: rows, meta, error, loading } = useApiData(load);
  const { data: projects } = useApiData(loadProjects);
  const { data: people } = useApiData(seesOthers ? loadPeople : loadNothing);

  const update = useCallback(
    (changes) =>
      setSearchParams((prev) => {
        const next = new URLSearchParams(prev);
        for (const [key, value] of Object.entries(changes)) {
          if (value === '' || value == null) next.delete(key);
          else next.set(key, String(value));
        }
        if (!('page' in changes)) next.delete('page');
        return next;
      }),
    [setSearchParams],
  );
  const onSearch = useCallback((q) => update({ q }), [update]);
  const filtered = [...searchParams.keys()].some((key) => !['page', 'sort'].includes(key));

  const projectOptions = [
    { value: '', label: 'All projects' },
    { value: 'none', label: 'No project' },
    ...(projects ?? []).map((p) => ({ value: String(p.id), label: `${p.projectCode} · ${p.name}` })),
  ];
  const personOptions = (empty) => [
    { value: '', label: empty },
    ...(people ?? []).map((p) => ({ value: String(p.id), label: p.displayName })),
  ];
  const showAssignee = view !== 'mine';

  return (
    <>
      <PageHeader
        title={seesOthers ? 'Tasks' : text.title}
        description={seesOthers ? undefined : text.description}
        actions={
          hasPermission('tasks.create') && (
            <LinkButton to="/tasks/new" variant="primary" icon={ListPlus}>
              New task
            </LinkButton>
          )
        }
      />
      {seesOthers && (
        <>
          <Tabs
            label="Task lists"
            className="mb-3"
            items={[
              { to: '/tasks/mine', label: 'My tasks' },
              { to: '/tasks/team', label: 'Team tasks' },
              { to: '/tasks', label: 'All tasks' },
            ]}
          />
          <p className="mb-4 text-ink-muted">{text.description}</p>
        </>
      )}

      <Panel bodyClassName="">
        <div className="flex flex-col gap-2 border-b border-line p-3">
          <div className="flex flex-col flex-wrap gap-2 sm:flex-row">
            <div className="sm:min-w-64 sm:flex-1">
              <SearchInput
                value={searchParams.get('q') ?? ''}
                onChange={onSearch}
                placeholder="Search title or number…"
              />
            </div>
            <FilterSelect
              label="Status"
              value={searchParams.get('status') ?? 'open'}
              options={STATUS_OPTIONS}
              onChange={(status) => update({ status: status === 'open' ? '' : status })}
            />
            <FilterSelect
              label="Priority"
              value={searchParams.get('priority') ?? ''}
              options={PRIORITY_OPTIONS}
              onChange={(priority) => update({ priority })}
            />
            <FilterSelect
              label="Project"
              value={searchParams.get('projectId') ?? ''}
              options={projectOptions}
              onChange={(projectId) => update({ projectId })}
            />
            <FilterSelect
              label="Due"
              value={searchParams.get('due') ?? ''}
              options={DUE_OPTIONS}
              onChange={(due) => update({ due })}
            />
            {showAssignee && seesOthers && (
              <FilterSelect
                label="Assignee"
                value={searchParams.get('assigneeId') ?? ''}
                options={personOptions('Any assignee')}
                onChange={(assigneeId) => update({ assigneeId })}
              />
            )}
            <FilterSelect
              label="Sort"
              value={searchParams.get('sort') ?? 'dueAt'}
              options={SORT_OPTIONS}
              onChange={(sort) => update({ sort: sort === 'dueAt' ? '' : sort })}
            />
          </div>
          <div>
            <TextButton icon={SlidersHorizontal} onClick={() => setMoreFilters((open) => !open)}>
              {moreFilters ? 'Fewer filters' : 'More filters'}
            </TextButton>
          </div>
          {moreFilters && (
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
              <TextField
                label="Due from"
                type="date"
                value={searchParams.get('dueFrom') ?? ''}
                onChange={(e) => update({ dueFrom: e.target.value })}
              />
              <TextField
                label="Due until"
                type="date"
                value={searchParams.get('dueTo') ?? ''}
                onChange={(e) => update({ dueTo: e.target.value })}
              />
              <TextField
                label="Created from"
                type="date"
                value={searchParams.get('createdFrom') ?? ''}
                onChange={(e) => update({ createdFrom: e.target.value })}
              />
              <TextField
                label="Created until"
                type="date"
                value={searchParams.get('createdTo') ?? ''}
                onChange={(e) => update({ createdTo: e.target.value })}
              />
              {seesOthers && (
                <SelectField
                  label="Created by"
                  value={searchParams.get('creatorId') ?? ''}
                  options={personOptions('Anyone')}
                  onChange={(e) => update({ creatorId: e.target.value })}
                />
              )}
            </div>
          )}
        </div>

        {error && (
          <Alert tone="error" className="m-3">
            {error.message}
          </Alert>
        )}
        {loading && !rows && <Spinner className="p-4" />}
        {rows && rows.length === 0 && (
          <EmptyState icon={ListChecks} title="No tasks found">
            {filtered ? 'Try a different search or filter.' : text.empty}
          </EmptyState>
        )}
        {rows && rows.length > 0 && (
          <>
            <Table busy={loading}>
              <TableHead>
                <Th>Task</Th>
                {showAssignee && <Th>Assignee</Th>}
                <Th>Status</Th>
                <Th>Priority</Th>
                <Th>Due</Th>
              </TableHead>
              <TableBody>
                {rows.map((task) => (
                  <Tr key={task.id}>
                    <Td>
                      <Link
                        to={`/tasks/${task.id}`}
                        className="font-medium text-ink hover:text-primary hover:underline"
                      >
                        {task.title}
                      </Link>
                      <span className="mt-0.5 flex flex-wrap items-center gap-2 text-[12px] text-ink-muted">
                        <CodeChip>{task.taskNo}</CodeChip>
                        {task.project && <span>{task.project.projectCode}</span>}
                      </span>
                    </Td>
                    {showAssignee && (
                      <Td>
                        <span className="flex items-center gap-2">
                          <Avatar name={task.assignee?.displayName} muted={task.assignee?.status === 'INACTIVE'} />
                          <span className="text-ink">{task.assignee?.displayName ?? '—'}</span>
                        </span>
                      </Td>
                    )}
                    <Td>
                      <TaskStatusBadge status={task.status} />
                    </Td>
                    <Td>
                      <PriorityBadge value={task.priority} />
                    </Td>
                    <Td className="whitespace-nowrap text-ink-muted">
                      <span className="flex items-center gap-2">
                        {formatDue(task.dueAt)}
                        {task.overdue && <OverdueBadge />}
                      </span>
                    </Td>
                  </Tr>
                ))}
              </TableBody>
            </Table>
            <div className="border-t border-line">
              <Pagination
                page={meta.page}
                limit={meta.limit}
                total={meta.total}
                onPageChange={(page) => update({ page })}
              />
            </div>
          </>
        )}
      </Panel>
    </>
  );
}
