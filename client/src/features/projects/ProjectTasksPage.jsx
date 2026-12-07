import { useCallback } from 'react';
import { useParams, useSearchParams } from 'react-router';
import { ListChecks, ListPlus } from '../../components/ui/symbols.jsx';
import { FilterBar } from '../../components/ui/FilterBar.jsx';
import { Alert } from '../../components/ui/Alert.jsx';
import { BackLink } from '../../components/ui/BackLink.jsx';
import { EmptyState } from '../../components/ui/EmptyState.jsx';
import { LinkButton } from '../../components/ui/LinkButton.jsx';
import { PageHeader } from '../../components/ui/PageHeader.jsx';
import { Pagination } from '../../components/ui/Pagination.jsx';
import { Panel } from '../../components/ui/Panel.jsx';
import { SearchInput } from '../../components/ui/SearchInput.jsx';
import { FilterSelect } from '../../components/ui/SelectField.jsx';
import { Spinner } from '../../components/ui/Spinner.jsx';
import { useApiData } from '../../hooks/useApiData.js';
import { useDocumentTitle } from '../../hooks/useDocumentTitle.js';
import { useAuth } from '../auth/authContext.js';
import { TASK_STATUSES } from '../tasks/taskLabels.js';
import { TaskTable } from '../tasks/TaskTable.jsx';
import { TaskCards, TaskLayoutSwitch } from '../tasks/TaskCards.jsx';
import { useTaskLayout } from '../tasks/taskLayout.js';
import { listProjectTasks } from '../tasks/tasksApi.js';
import { fetchProject } from './projectsApi.js';

const PAGE_SIZE = 20;
const STATUS_OPTIONS = [
  { value: 'open', label: 'Open tasks' },
  { value: 'all', label: 'All statuses' },
  { value: 'closed', label: 'Completed or cancelled' },
  ...TASK_STATUSES,
];
const DUE_OPTIONS = [
  { value: '', label: 'Any due date' },
  { value: 'overdue', label: 'Overdue' },
  { value: 'next7', label: 'Due in the next 7 days' },
  { value: 'none', label: 'No due date' },
];

/** /projects/:id/tasks — the project's task list (PRJ-003), limited to the tasks the viewer can see (D-40). */
export function ProjectTasksPage() {
  const { id } = useParams();
  const { hasPermission } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const [layout, setLayout] = useTaskLayout();
  const queryKey = searchParams.toString();

  const loadProject = useCallback((signal) => fetchProject(id, signal), [id]);
  const { data: project, error: projectError } = useApiData(loadProject);
  const load = useCallback(
    (signal) =>
      listProjectTasks(id, { ...Object.fromEntries(new URLSearchParams(queryKey)), limit: PAGE_SIZE }, signal),
    [id, queryKey],
  );
  const { data: rows, meta, error, loading } = useApiData(load);
  useDocumentTitle(project ? `Tasks · ${project.name}` : 'Project tasks');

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

  if (projectError) {
    return (
      <>
        <BackLink to="/projects">Projects</BackLink>
        <Alert tone="error" title={projectError.status === 404 ? 'Project not found' : 'Could not load the project'}>
          {projectError.status === 404
            ? 'This project does not exist or is not one you can see.'
            : projectError.message}
        </Alert>
      </>
    );
  }

  const memberOptions = [
    { value: '', label: 'Any assignee' },
    ...(project?.members ?? []).map((m) => ({ value: String(m.employeeId), label: m.displayName })),
  ];

  return (
    <>
      <BackLink to={`/projects/${id}`}>{project?.name ?? 'Project'}</BackLink>
      <PageHeader
        title="Project tasks"
        description={
          project ? `${project.projectCode} · ${project.name} — only tasks you can see are listed.` : undefined
        }
        actions={
          hasPermission('tasks.create') &&
          project &&
          !project.archived && (
            <LinkButton to={`/tasks/new?projectId=${id}`} variant="ink" icon={ListPlus}>
              New task
            </LinkButton>
          )
        }
      />

      <Panel bodyClassName="">
        <FilterBar>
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
            label="Due"
            value={searchParams.get('due') ?? ''}
            options={DUE_OPTIONS}
            onChange={(due) => update({ due })}
          />
          <FilterSelect
            label="Assignee"
            value={searchParams.get('assigneeId') ?? ''}
            options={memberOptions}
            onChange={(assigneeId) => update({ assigneeId })}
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
            {[...searchParams.keys()].some((k) => k !== 'page')
              ? 'Try a different search or filter.'
              : 'No open tasks in this project that you can see.'}
          </EmptyState>
        )}
        {rows && rows.length > 0 && (
          <>
            {layout === 'cards' ? (
              <TaskCards rows={rows} busy={loading} showProject={false} />
            ) : (
              <TaskTable rows={rows} busy={loading} showProject={false} />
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
