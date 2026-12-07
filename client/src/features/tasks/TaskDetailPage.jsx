import { useCallback, useState } from 'react';
import { Link, useLocation, useParams } from 'react-router';
import {
  Check,
  FileText,
  Info,
  ListTodo,
  Paperclip,
  Pencil,
  RefreshCw,
  Send,
  ThumbsDown,
  UserRoundCog,
  Users,
} from '../../components/ui/symbols.jsx';
import { Alert } from '../../components/ui/Alert.jsx';
import { AttachmentsEditor } from '../../components/ui/Attachments.jsx';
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
import { useAuth } from '../auth/authContext.js';
import { formatDate, formatDateTime } from '../../utils/format.js';
import { PriorityBadge } from '../projects/ProjectBadges.jsx';
import { TaskActivity } from './TaskActivity.jsx';
import { TaskComments } from './TaskComments.jsx';
import { OverdueBadge, TaskStatusBadge } from './TaskBadges.jsx';
import { ReassignDialog, RejectDialog, ResubmitDialog, TransitionDialog } from './TaskDialogs.jsx';
import { formatDue, formatMinutes, moveLabel } from './taskLabels.js';
import {
  approveTask,
  fetchComments,
  fetchTask,
  fetchTaskActivity,
  fetchTaskFiles,
  removeTaskFile,
  taskFileUrl,
  transitionTask,
  uploadTaskFile,
} from './tasksApi.js';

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
  // D-123: approving needs no words; rejecting asks for the reason (dialog).
  const approve = async () => {
    setBusy('APPROVE');
    setFlash(null);
    try {
      const { data, message } = await approveTask(task.id, task.rowVersion);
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
          actions={
            <>
              {can.approve && (
                <>
                  <Button icon={Check} loading={busy === 'APPROVE'} disabled={busy !== null} onClick={approve}>
                    Approve
                  </Button>
                  <Button
                    variant="secondary"
                    icon={ThumbsDown}
                    disabled={busy !== null}
                    onClick={() => setDialog('reject')}
                  >
                    Reject
                  </Button>
                </>
              )}
              {can.resubmit && (
                <Button icon={Send} disabled={busy !== null} onClick={() => setDialog('resubmit')}>
                  Send again
                </Button>
              )}
              {can.transitions.map((move) => (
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
            </>
          }
        >
          <div className="flex flex-col gap-3">
            <p className="flex flex-wrap items-center gap-2">
              <TaskStatusBadge status={task.status} />
              {task.overdue && <OverdueBadge />}
              {task.completedAt && (
                <span className="text-small text-ink-muted">Completed {formatDateTime(task.completedAt)}</span>
              )}
            </p>
            {task.status === 'BLOCKED' && task.blockedReason && (
              <Alert tone="warning" title="Blocked">
                {task.blockedReason}
              </Alert>
            )}
            <ApprovalNote task={task} />
            {can.transitions.length === 0 && !can.approve && !can.resubmit && task.status !== 'PENDING_APPROVAL' && (
              <p className="text-small text-ink-muted">You cannot change the status of this task.</p>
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
              // D-123: the approver once approved; before that, whom it waits for (or who rejected it).
              ...(task.approver
                ? [
                    {
                      label: 'Assigned by',
                      value: task.approvedAt ? (
                        <Person name={task.approver.displayName} inactive={task.approver.status === 'INACTIVE'} />
                      ) : (
                        <span className="flex flex-wrap items-center gap-2">
                          <Person name={task.approver.displayName} />
                          <TaskStatusBadge
                            status={task.status === 'PENDING_APPROVAL' ? 'PENDING_APPROVAL' : 'REJECTED'}
                          />
                        </span>
                      ),
                    },
                  ]
                : task.creator && task.creator.employeeId === task.assignee?.id
                  ? // D-132: "Self" — their own task, no approval.
                    [{ label: 'Assigned by', value: <Person name={task.creator.displayName} /> }]
                  : []),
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

        {task.copies && <AlsoAssigned copies={task.copies} />}

        <TaskFiles
          key={task.status}
          taskId={task.id}
          className="lg:col-span-2"
          onChanged={() => setActivityVersion((v) => v + 1)}
        />

        <TaskComments taskId={task.id} load={loadComments} className="lg:col-span-2" />

        <TaskActivity key={activityVersion} load={loadActivity} className="lg:col-span-2" />
      </div>

      {dialog === 'reassign' && <ReassignDialog task={task} onClose={() => setDialog(null)} onSaved={done} />}
      {dialog === 'reject' && <RejectDialog task={task} onClose={() => setDialog(null)} onSaved={done} />}
      {dialog === 'resubmit' && <ResubmitDialog task={task} onClose={() => setDialog(null)} onSaved={done} />}
      {dialog?.to && <TransitionDialog task={task} move={dialog} onClose={() => setDialog(null)} onSaved={done} />}
    </>
  );
}

/** What the approval means right now (D-122 … D-124), under the status. */
function ApprovalNote({ task }) {
  if (!task.approver) return null;
  const who = task.approver.displayName;
  if (task.status === 'PENDING_APPROVAL') {
    return (
      <Alert tone="info" title={`Waiting for approval from ${who}`}>
        {task.can.approve
          ? 'Approve it so the work can start, or reject it with a reason.'
          : 'Nobody can start this task until it is approved. You can still edit it or withdraw it.'}
      </Alert>
    );
  }
  if (task.status === 'REJECTED') {
    return (
      <Alert tone="warning" title="Rejected — the reason">
        <p>{task.rejectedReason}</p>
        {task.can.resubmit && <p className="mt-1">Edit the task if needed, then send it again.</p>}
      </Alert>
    );
  }
  if (task.status === 'CANCELLED' && !task.approvedAt && task.can.resubmit) {
    return <Alert tone="info">Withdrawn before approval. You can send it again.</Alert>;
  }
  return null;
}

/**
 * "Also assigned to…" (D-117): the other copies of a task given to several people, each a task of its own. Only the
 * copies the viewer may open are listed; the others are just counted.
 */
export function AlsoAssigned({ copies }) {
  const total = copies.items.length + copies.hidden;
  const more = copies.hidden === 1 ? '1 more person' : `${copies.hidden} more people`;
  return (
    <Panel
      title="Also assigned to"
      description={`This task was also given to ${total === 1 ? '1 other person' : `${total} other people`}. Each copy is a separate task.`}
      icon={Users}
      className="lg:col-span-2"
    >
      {copies.items.length > 0 && (
        <ul className="flex flex-col divide-y divide-line">
          {copies.items.map((copy) => (
            <li key={copy.id} className="flex flex-wrap items-center justify-between gap-2 py-2 first:pt-0 last:pb-0">
              <Person name={copy.assignee.displayName} inactive={copy.assignee.status === 'INACTIVE'} />
              <span className="flex items-center gap-3">
                <Link to={`/tasks/${copy.id}`} className="font-mono text-small text-primary hover:underline">
                  {copy.taskNo}
                </Link>
                <TaskStatusBadge status={copy.status} />
              </span>
            </li>
          ))}
        </ul>
      )}
      {copies.hidden > 0 && (
        <p className={`text-small text-ink-muted ${copies.items.length > 0 ? 'mt-3' : ''}`}>
          {copies.items.length > 0
            ? `And ${more}, whose ${copies.hidden === 1 ? 'task' : 'tasks'} you cannot open.`
            : `You cannot open ${total === 1 ? 'their task' : 'their tasks'}.`}
        </p>
      )}
    </Panel>
  );
}

/**
 * The task's files (D-103): everyone who can see the task can open them; whoever may edit the task (the project's
 * Lead included) adds them while it is open. The uploader or an Admin removes them — an Admin gives a reason for
 * someone else's file (D-109).
 */
function TaskFiles({ taskId, className, onChanged }) {
  const { me } = useAuth();
  const load = useCallback((signal) => fetchTaskFiles(taskId, signal), [taskId]);
  const { data: files, meta, error, loading, reload } = useApiData(load);
  const isAdmin = me.role.code === 'ADMIN';
  const list = (files ?? []).map((file) => ({
    ...file,
    href: taskFileUrl(taskId, file.id),
    removeNeedsReason: isAdmin && !file.mine,
  }));
  const changed = () => {
    reload();
    onChanged();
  };

  return (
    <Panel title="Files" icon={Paperclip} className={className}>
      {loading && !files && <Spinner />}
      {error && <Alert tone="error">{error.message}</Alert>}
      {files && (
        <AttachmentsEditor
          files={list}
          canAdd={Boolean(meta?.can?.attach)}
          max={meta?.can?.max ?? 10}
          onUpload={async (file) => {
            await uploadTaskFile(taskId, file);
            changed();
          }}
          onRemove={async (file, reason) => {
            await removeTaskFile(taskId, file.id, reason);
            changed();
          }}
        />
      )}
    </Panel>
  );
}
