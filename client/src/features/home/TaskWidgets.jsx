import { Link } from 'react-router';
import { ClipboardCheck, ListChecks, UsersRound } from 'lucide-react';
import { Alert } from '../../components/ui/Alert.jsx';
import { LinkButton } from '../../components/ui/LinkButton.jsx';
import { Panel } from '../../components/ui/Panel.jsx';
import { Spinner } from '../../components/ui/Spinner.jsx';
import { StatGrid } from '../../components/ui/StatGrid.jsx';
import { useApiData } from '../../hooks/useApiData.js';
import { OverdueBadge, TaskStatusBadge } from '../tasks/TaskBadges.jsx';
import { formatDue } from '../tasks/taskLabels.js';
import { formatDateTime } from '../../utils/format.js';
import { fetchTaskSummary } from '../tasks/tasksApi.js';

const loadSummary = (signal) => fetchTaskSummary(signal);

/**
 * Home-page task widgets (decision D-43), real numbers only (D-11). Each number opens the list it counts,
 * with the same filter, so the two always agree.
 */
export function TaskWidgets() {
  const { data, error, loading } = useApiData(loadSummary);

  if (loading && !data) return <Spinner />;
  if (error) return <Alert tone="error">Could not load task information.</Alert>;
  const { mine, team, nextDue, approvals } = data;

  return (
    <>
      {/* D-127: only when something waits for this person's decision. */}
      {approvals.total > 0 && (
        <Panel
          title="Waiting for your approval"
          description={`${approvals.total === 1 ? '1 task' : `${approvals.total} tasks`} created by Employees, oldest first`}
          icon={ClipboardCheck}
          actions={
            <LinkButton to="/tasks/approvals" icon={ClipboardCheck}>
              Open the list
            </LinkButton>
          }
        >
          <ul className="divide-y divide-line">
            {approvals.items.map((task) => (
              <li key={task.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2 first:pt-0 last:pb-0">
                <Link
                  to={`/tasks/${task.id}`}
                  className="min-w-0 flex-1 truncate font-medium text-ink hover:text-primary hover:underline"
                >
                  {task.title}
                </Link>
                <span className="text-small text-ink-muted">
                  {task.assignee?.displayName} · {formatDateTime(task.createdAt)}
                </span>
              </li>
            ))}
          </ul>
        </Panel>
      )}

      <Panel
        title="My tasks"
        description="Assigned to you"
        icon={ListChecks}
        actions={
          <LinkButton to="/tasks/mine" icon={ListChecks}>
            Open my tasks
          </LinkButton>
        }
      >
        <StatGrid
          items={[
            { label: 'Open', value: mine.open, to: '/tasks/mine' },
            { label: 'Overdue', value: mine.overdue, to: '/tasks/mine?due=overdue', tone: 'danger' },
            { label: 'Due in the next 7 days', value: mine.dueSoon, to: '/tasks/mine?due=next7', tone: 'warning' },
            { label: 'Blocked', value: mine.blocked, to: '/tasks/mine?status=BLOCKED', tone: 'danger' },
          ]}
        />
        <h3 className="mt-4 mb-2 text-small font-semibold text-ink">Next due</h3>
        {nextDue.length === 0 ? (
          <p className="text-ink-muted">No open tasks with a due date.</p>
        ) : (
          <ul className="divide-y divide-line">
            {nextDue.map((task) => (
              <li key={task.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2 first:pt-0 last:pb-0">
                <Link
                  to={`/tasks/${task.id}`}
                  className="min-w-0 flex-1 truncate font-medium text-ink hover:text-primary hover:underline"
                >
                  {task.title}
                </Link>
                <span className="flex items-center gap-2 text-small text-ink-muted">
                  <TaskStatusBadge status={task.status} />
                  {formatDue(task.dueAt)}
                  {task.overdue && <OverdueBadge />}
                </span>
              </li>
            ))}
          </ul>
        )}
      </Panel>

      {team && (
        <Panel
          title="Team tasks"
          description="Assigned to people who report to you, directly or indirectly"
          icon={UsersRound}
          actions={
            <LinkButton to="/tasks/team" icon={UsersRound}>
              Open team tasks
            </LinkButton>
          }
        >
          <StatGrid
            items={[
              { label: 'Open', value: team.open, to: '/tasks/team' },
              { label: 'Overdue', value: team.overdue, to: '/tasks/team?due=overdue', tone: 'danger' },
              { label: 'Blocked', value: team.blocked, to: '/tasks/team?status=BLOCKED', tone: 'danger' },
              {
                label: 'Waiting for review',
                value: team.inReview,
                to: '/tasks/team?status=IN_REVIEW',
                tone: 'warning',
              },
            ]}
          />
        </Panel>
      )}
    </>
  );
}
