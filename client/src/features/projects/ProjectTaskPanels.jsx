import { useCallback } from 'react';
import { Link } from 'react-router';
import { ListChecks, Newspaper } from '../../components/ui/symbols.jsx';
import { Alert } from '../../components/ui/Alert.jsx';
import { LinkButton } from '../../components/ui/LinkButton.jsx';
import { Panel } from '../../components/ui/Panel.jsx';
import { Spinner } from '../../components/ui/Spinner.jsx';
import { StatGrid } from '../../components/ui/StatGrid.jsx';
import { useApiData } from '../../hooks/useApiData.js';
import { formatDateTime } from '../../utils/format.js';
import { TaskStatusBadge } from '../tasks/TaskBadges.jsx';
import { fetchProjectUpdates, listProjectTasks } from '../tasks/tasksApi.js';

/**
 * Task counts of a project (PRJ-003, D-40). Counts only the tasks the viewer can see; every number opens
 * the project's task list with the matching filter.
 */
export function ProjectTaskSummary({ projectId, className = '' }) {
  const load = useCallback((signal) => listProjectTasks(projectId, { status: 'all', limit: 1 }, signal), [projectId]);
  const { meta, error, loading } = useApiData(load);
  const s = meta?.summary;
  const base = `/projects/${projectId}/tasks`;

  return (
    <Panel
      title="Tasks"
      description="Only tasks you can see are counted."
      icon={ListChecks}
      className={className}
      actions={
        <LinkButton to={base} icon={ListChecks}>
          All project tasks
        </LinkButton>
      }
    >
      {loading && !meta && <Spinner />}
      {error && <Alert tone="error">{error.message}</Alert>}
      {s && (
        <StatGrid
          columns={3}
          items={[
            { label: 'Open', value: s.open, to: base },
            { label: 'Overdue', value: s.overdue, to: `${base}?due=overdue`, tone: 'danger' },
            { label: 'Due in the next 7 days', value: s.dueSoon, to: `${base}?due=next7`, tone: 'warning' },
            { label: 'Blocked', value: s.blocked, to: `${base}?status=BLOCKED`, tone: 'danger' },
            { label: 'In review', value: s.inReview, to: `${base}?status=IN_REVIEW` },
            { label: 'Completed', value: s.completed, to: `${base}?status=COMPLETED` },
          ]}
        />
      )}
    </Panel>
  );
}

/** Latest status changes and comments on the project's tasks (PRJ-003 "recent updates"). */
export function ProjectRecentUpdates({ projectId, className = '' }) {
  const load = useCallback((signal) => fetchProjectUpdates(projectId, signal), [projectId]);
  const { data: updates, error, loading } = useApiData(load);

  return (
    <Panel title="Recent updates" icon={Newspaper} className={className}>
      {loading && !updates && <Spinner />}
      {error && <Alert tone="error">{error.message}</Alert>}
      {updates?.length === 0 && <p className="text-ink-muted">No status changes or comments yet.</p>}
      {updates?.length > 0 && (
        <ol className="divide-y divide-line">
          {updates.map((update) => (
            <li key={update.id} className="py-2.5 first:pt-0 last:pb-0">
              <p className="text-small text-ink-muted">
                {formatDateTime(update.at)} · {update.actor}
              </p>
              <p className="mt-0.5 text-ink">
                <Link to={`/tasks/${update.task.id}`} className="font-medium hover:text-primary hover:underline">
                  {update.task.taskNo} {update.task.title}
                </Link>
              </p>
              {update.type === 'status' ? (
                <p className="mt-1 flex flex-wrap items-center gap-1.5">
                  <TaskStatusBadge status={update.from} /> → <TaskStatusBadge status={update.to} />
                </p>
              ) : (
                <p className="mt-1 break-words text-small text-ink-muted">“{update.excerpt}”</p>
              )}
            </li>
          ))}
        </ol>
      )}
    </Panel>
  );
}
