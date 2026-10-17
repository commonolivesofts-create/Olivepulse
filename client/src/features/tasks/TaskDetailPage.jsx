import { useCallback, useState } from 'react';
import { Link, useLocation, useParams } from 'react-router';
import { FileText, Info, ListTodo, Pencil, RefreshCw, UserRoundCog } from 'lucide-react';
import { Alert } from '../../components/ui/Alert.jsx';
import { Avatar } from '../../components/ui/Avatar.jsx';
import { BackLink } from '../../components/ui/BackLink.jsx';
import { Badge } from '../../components/ui/Badge.jsx';
import { Button } from '../../components/ui/Button.jsx';
import { LinkButton } from '../../components/ui/LinkButton.jsx';
import { PageHeader } from '../../components/ui/PageHeader.jsx';
import { DetailList, Panel } from '../../components/ui/Panel.jsx';
import { Spinner } from '../../components/ui/Spinner.jsx';
import { useApiData } from '../../hooks/useApiData.js';
import { useDocumentTitle } from '../../hooks/useDocumentTitle.js';
import { formatDate, formatDateTime } from '../../utils/format.js';
import { PriorityBadge } from '../projects/ProjectBadges.jsx';
import { TaskActivity } from './TaskActivity.jsx';
import { TaskComments } from './TaskComments.jsx';
import { OverdueBadge, TaskStatusBadge } from './TaskBadges.jsx';
import { ReassignDialog, TransitionDialog } from './TaskDialogs.jsx';
import { formatDue, formatMinutes, moveLabel } from './taskLabels.js';
import { fetchComments, fetchTask, fetchTaskActivity, transitionTask } from './tasksApi.js';

// The usual next step is the filled button; the others are outlined.
const MAIN_MOVES = new Set(['IN_PROGRESS', 'COMPLETED']);

/** Remounts for each task so messages never carry over. */
export function TaskDetailPage() {
  const { id } = useParams();
  return <TaskDetail key={id} id={id} />;
}

function Person({ name, inactive }) {
  if (!name) return '—';
  return (
    <span className="flex items-center gap-2">
      <Avatar name={name} muted={inactive} />
      {name}
      {inactive && <Badge>Inactive</Badge>}
    </span>
  );
}

function TaskDetail({ id }) {
  const location = useLocation();
  const load = useCallback((signal) => fetchTask(id, signal), [id]);
  const loadActivity = useCallback((signal) => fetchTaskActivity(id, signal), [id]);
  const loadComments = useCallback((signal) => fetchComments(id, signal), [id]);
  const { data: task, error, loading, setData, reload } = useApiData(load);
  const [flash, setFlash] = useState(location.state?.flash ?? null);
  const [dialog, setDialog] = useState(null);
  const [busy, setBusy] = useState(null);
  // Bumped after every change so the Activity panel reloads.
  const [activityVersion, setActivityVersion] = useState(0);
  useDocumentTitle(task ? `${task.taskNo} · ${task.title}` : 'Task');

  if (loading && !task) return <Spinner />;
  if (error && !task) {
    return (
      <>
        <BackLink to="/tasks/mine">Tasks</BackLink>
        {/* A page heading also when the record cannot be shown (WCAG 2.4.6, 5D-2). */}
        <PageHeader title={error.status === 404 ? 'Task not found' : 'Could not load the task'} />
        <Alert tone="error">
          {error.status === 404 ? 'This task does not exist or is not one you can see.' : error.message}
        </Alert>
      </>
    );
  }

  const done = (data, message) => {
    setData(data);
    setDialog(null);
    setFlash({ tone: 'success', message });
    setActivityVersion((v) => v + 1);
  };
  const failed = (err) => setFlash({ tone: 'error', message: err.message, stale: err.code === 'TASK_CHANGED' });

  const startMove = async (move) => {
    // Moves that need or invite a few words open a dialog; the rest happen at once.
    if (move.reasonRequired || move.to === 'CANCELLED') {
      setDialog(move);
      return;
    }
    setBusy(move.to);
    setFlash(null);
    try {
      const { data, message } = await transitionTask(task.id, move.to, task.rowVersion);
      done(data, message);
    } catch (err) {
      failed(err);
    } finally {
      setBusy(null);
    }
  };
  const reloadAll = () => {
    setFlash(null);
    reload();
    setActivityVersion((v) => v + 1);
  };

  const { can } = task;

  return (
    <>
      <BackLink to="/tasks/mine">Tasks</BackLink>
      <PageHeader
        title={task.title}
        description={`${task.taskNo}${task.project ? ` · ${task.project.projectCode} ${task.project.name}` : ' · No project'}`}
        actions={
          <>
            {can.update && (
              <LinkButton to={`/tasks/${task.id}/edit`} icon={Pencil}>
                Edit
              </LinkButton>
            )}
            {can.assign && (
              <Button variant="secondary" icon={UserRoundCog} onClick={() => setDialog('reassign')}>
                Reassign
              </Button>
            )}
          </>
        }
      />

      {flash && (
        <Alert tone={flash.tone} className="mb-4">
          <span className="flex flex-wrap items-center gap-3">
            {flash.message}
            {flash.stale && (
              <Button variant="secondary" icon={RefreshCw} onClick={reloadAll}>
                Reload
              </Button>
            )}
          </span>
        </Alert>
      )}

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <Panel
          title="Status"
          icon={ListTodo}
          className="lg:col-span-2"
          actions={can.transitions.map((move) => (
            <Button
              key={move.to}
              variant={MAIN_MOVES.has(move.to) ? 'primary' : 'secondary'}
              loading={busy === move.to}
              disabled={busy !== null}
              onClick={() => startMove(move)}
            >
              {moveLabel(task.status, move.to)}
            </Button>
          ))}
        >
          <div className="flex flex-col gap-3">
            <p className="flex flex-wrap items-center gap-2">
              <TaskStatusBadge status={task.status} />
              {task.overdue && <OverdueBadge />}
              {task.completedAt && (
                <span className="text-[13px] text-ink-muted">Completed {formatDateTime(task.completedAt)}</span>
              )}
            </p>
            {task.status === 'BLOCKED' && task.blockedReason && (
              <Alert tone="warning" title="Blocked">
                {task.blockedReason}
              </Alert>
            )}
            {can.transitions.length === 0 && (
              <p className="text-[13px] text-ink-muted">You cannot change the status of this task.</p>
            )}
          </div>
        </Panel>

        <Panel title="Overview" icon={Info}>
          <DetailList
            items={[
              {
                label: 'Assignee',
                value: <Person name={task.assignee?.displayName} inactive={task.assignee?.status === 'INACTIVE'} />,
              },
              { label: 'Created by', value: <Person name={task.creator?.displayName} /> },
              { label: 'Priority', value: <PriorityBadge value={task.priority} /> },
              {
                label: 'Project',
                value: task.project ? (
                  <Link to={`/projects/${task.project.id}`} className="text-primary hover:underline">
                    {task.project.projectCode} · {task.project.name}
                  </Link>
                ) : (
                  'No project'
                ),
              },
              { label: 'Start date', value: formatDate(task.startOn) },
              { label: 'Due', value: formatDue(task.dueAt) },
              { label: 'Estimate', value: formatMinutes(task.estimatedMinutes) },
              { label: 'Created', value: formatDateTime(task.createdAt) },
            ]}
          />
        </Panel>

        <Panel title="Details" icon={FileText}>
          {task.description ? (
            <p className="whitespace-pre-line text-ink">{task.description}</p>
          ) : (
            <p className="text-ink-muted">No details yet.</p>
          )}
        </Panel>

        <TaskComments taskId={task.id} load={loadComments} className="lg:col-span-2" />

        <TaskActivity key={activityVersion} load={loadActivity} className="lg:col-span-2" />
      </div>

      {dialog === 'reassign' && <ReassignDialog task={task} onClose={() => setDialog(null)} onSaved={done} />}
      {dialog?.to && <TransitionDialog task={task} move={dialog} onClose={() => setDialog(null)} onSaved={done} />}
    </>
  );
}
