import { useCallback, useState } from 'react';
import { useSearchParams } from 'react-router';
import { ListChecks, SlidersHorizontal } from '../../components/ui/symbols.jsx';
import { Alert } from '../../components/ui/Alert.jsx';
import { EmptyState } from '../../components/ui/EmptyState.jsx';
import { FilterBar } from '../../components/ui/FilterBar.jsx';
import { Pagination } from '../../components/ui/Pagination.jsx';
import { Panel } from '../../components/ui/Panel.jsx';
import { SearchInput } from '../../components/ui/SearchInput.jsx';
import { FilterSelect, SelectField } from '../../components/ui/SelectField.jsx';
import { Spinner } from '../../components/ui/Spinner.jsx';
import { TextButton } from '../../components/ui/TextButton.jsx';
import { TextField } from '../../components/ui/TextField.jsx';
import { useApiData } from '../../hooks/useApiData.js';
import { useDocumentTitle } from '../../hooks/useDocumentTitle.js';
import { apiRequest } from '../../services/apiClient.js';
import { useAuth } from '../auth/authContext.js';
import { PRIORITIES } from '../projects/projectLabels.js';
import { TASK_STATUSES, endOfDayExclusive, startOfDay } from './taskLabels.js';
import { TaskTable, TasksHeader } from './TaskTable.jsx';
import { TaskCards, TaskLayoutSwitch } from './TaskCards.jsx';
import { useTaskLayout } from './taskLayout.js';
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
  // D-127: tasks Employees sent to me for approval.
  approvals: {
    title: 'Waiting for my approval',
    description: 'Tasks that Employees created and chose you to approve in “Assigned by”.',
    empty: 'Nothing is waiting for your approval.',
  },
};
const STATUS_OPTIONS = [
  { value: 'open', label: 'Open tasks' },
  { value: 'all', label: 'All statuses' },
  { value: 'closed', label: 'Completed, cancelled or rejected' },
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
const loadPeople = (signal) => apiRequest('/employees/options?workspace=tasks', { signal });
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
  const { me } = useAuth();
  const seesOthers = me.role.dataScope !== 'SELF';
  const text = VIEWS[view];
  useDocumentTitle(text.title);
  const [searchParams, setSearchParams] = useSearchParams();
  const [layout, setLayout] = useTaskLayout();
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
      <TasksHeader />
      <p className="mb-4 text-ink-muted">{text.description}</p>

      <Panel bodyClassName="">
        <FilterBar
          extra={
            <>
              <div>
                <TextButton icon={SlidersHorizontal} onClick={() => setMoreFilters((open) => !open)}>
                  {moreFilters ? 'Fewer filters' : 'More filters'}
                </TextButton>
              </div>
              {moreFilters && (
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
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
            </>
          }
        >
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
          <TaskLayoutSwitch value={layout} onChange={setLayout} />
        </FilterBar>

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
            {layout === 'cards' ? (
              <TaskCards rows={rows} busy={loading} showAssignee={showAssignee} />
            ) : (
              <TaskTable rows={rows} busy={loading} showAssignee={showAssignee} />
            )}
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
