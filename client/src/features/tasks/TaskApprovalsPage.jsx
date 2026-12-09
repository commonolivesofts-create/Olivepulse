import { useCallback, useState } from 'react';
import { Link } from 'react-router';
import { Alert } from '../../components/ui/Alert.jsx';
import { Button } from '../../components/ui/Button.jsx';
import { Dialog } from '../../components/ui/Dialog.jsx';
import {
  DecisionBar,
  DetailEmpty,
  DetailHead,
  DetailSection,
  DetailStats,
  MasterDetail,
  MasterRow,
} from '../../components/ui/MasterDetail.jsx';
import { Skeleton } from '../../components/ui/Skeleton.jsx';
import { TextAreaField } from '../../components/ui/TextAreaField.jsx';
import { useApiData } from '../../hooks/useApiData.js';
import { useDocumentTitle } from '../../hooks/useDocumentTitle.js';
import { apiRequest } from '../../services/apiClient.js';
import { formatDate, formatDateTime } from '../../utils/format.js';
import { priority as priorityOf } from '../projects/projectLabels.js';
import { TasksHeader } from './TaskTable.jsx';
import { approveTask, fetchTask, rejectTask } from './tasksApi.js';

/**
 * /tasks/approvals — tasks Employees created that wait for my decision (D-119 – D-127). Stage 21C: the
 * master-detail workspace of the v2 mockup: the waiting tasks on the left, the chosen one on the right with its
 * details, then Reject (with the reason) / Approve. Real data: /tasks?view=approvals and /tasks/:id.
 */
const hours = (minutes) => (minutes ? `${Math.round(minutes / 6) / 10} h` : '—');

export function TaskApprovalsPage() {
  useDocumentTitle('Task approvals');
  const load = useCallback((signal) => apiRequest('/tasks?view=approvals&limit=100', { signal }), []);
  const { data, error, loading, reload } = useApiData(load);
  const [chosenId, setChosenId] = useState(null);
  const [decided, setDecided] = useState({}); // id → 'APPROVE' | 'REJECT'

  const rows = data ?? [];
  const waiting = rows.filter((t) => !decided[t.id]);
  const chosen = rows.find((t) => t.id === chosenId) ?? waiting[0] ?? rows[0] ?? null;

  const onDecided = (id, decision) => {
    setDecided((prev) => ({ ...prev, [id]: decision }));
    const next = waiting.find((t) => t.id !== id);
    if (next) setChosenId(next.id);
  };

  const list = (
    <>
      {error && (
        <Alert tone="error" className="m-3">
          {error.message}
        </Alert>
      )}
      {loading && !data ? (
        <div className="flex flex-col gap-2 p-3">
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} className="h-14 w-full rounded-xl" />
          ))}
        </div>
      ) : rows.length === 0 ? (
        <p className="px-4 py-10 text-center text-small text-ink-muted">No tasks wait for your approval.</p>
      ) : (
        <ul className="divide-y divide-line">
          {rows.map((t, i) => {
            const state = decided[t.id];
            return (
              <MasterRow
                key={t.id}
                index={i}
                avatarName={t.creator?.displayName ?? t.title}
                name={t.title}
                line={`${t.taskNo} · by ${t.creator?.displayName ?? '—'}${t.project ? ` · ${t.project.projectCode}` : ''}`}
                status={state ? (state === 'APPROVE' ? 'Approved' : 'Rejected') : 'Waiting'}
                statusTone={state ? (state === 'APPROVE' ? 'success' : 'danger') : 'warning'}
                selected={chosen?.id === t.id}
                onSelect={() => setChosenId(t.id)}
              />
            );
          })}
        </ul>
      )}
    </>
  );

  return (
    <>
      <TasksHeader />
      {Object.keys(decided).length > 0 && (
        <div className="mb-3 flex justify-end">
          <Button
            variant="secondary"
            icon="refresh"
            onClick={() => {
              setDecided({});
              setChosenId(null);
              reload();
            }}
          >
            Refresh the list
          </Button>
        </div>
      )}
      <MasterDetail
        list={list}
        detail={
          chosen ? (
            <TaskDetail key={chosen.id} id={chosen.id} decided={decided[chosen.id]} onDecided={onDecided} />
          ) : (
            <DetailEmpty icon="task_alt" title="Nothing to approve">
              Tasks appear here when an Employee sends one to you.
            </DetailEmpty>
          )
        }
      />
    </>
  );
}

function TaskDetail({ id, decided, onDecided }) {
  const load = useCallback((signal) => fetchTask(id, signal), [id]);
  const { data: t, error } = useApiData(load);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState(null);
  const [rejecting, setRejecting] = useState(false);
  const [reason, setReason] = useState('');

  if (error)
    return (
      <Alert tone="error" className="m-4">
        {error.message}
      </Alert>
    );
  if (!t) {
    return (
      <div className="flex flex-col gap-3 p-[22px]">
        <Skeleton className="h-12 w-2/3 rounded-xl" />
        <Skeleton className="h-16 w-full rounded-xl" />
        <Skeleton className="h-24 w-full rounded-xl" />
      </div>
    );
  }
  const run = async (decision, fn) => {
    setBusy(true);
    setProblem(null);
    try {
      await fn();
      onDecided(id, decision);
      return true;
    } catch (e) {
      setProblem(e.message);
      return false;
    } finally {
      setBusy(false);
    }
  };
  const canDecide = t.can?.approve;
  return (
    <>
      <DetailHead
        avatarName={t.creator?.displayName}
        title={
          <Link to={`/tasks/${t.id}`} className="hover:text-primary hover:underline">
            {t.title}
          </Link>
        }
        line={`${t.taskNo} · created by ${t.creator?.displayName ?? '—'} · ${formatDateTime(t.createdAt)}`}
        pill={t.project?.name ?? 'No project'}
      />
      <div className="flex flex-col gap-4 px-[22px] py-4">
        <DetailStats
          items={[
            { label: 'Priority', value: priorityOf(t.priority)?.label ?? t.priority },
            { label: 'Due', value: t.dueAt ? formatDate(t.dueAt.slice(0, 10)) : 'No due date' },
            { label: 'Estimate', value: hours(t.estimatedMinutes) },
            { label: 'Assigned to', value: t.assignee?.displayName ?? '—' },
          ]}
        />
        <DetailSection label="Description">
          <p className="text-[13.5px] whitespace-pre-line text-ink">{t.description || 'No description.'}</p>
        </DetailSection>
        <Link to={`/tasks/${t.id}`} className="text-small font-medium text-primary hover:underline">
          Open the task <span aria-hidden="true">→</span>
        </Link>
      </div>
      <div className="flex flex-col gap-3 border-t border-line px-[22px] py-4">
        {problem && (
          <p role="alert" className="text-small text-danger-text">
            {problem}
          </p>
        )}
        {canDecide || decided ? (
          <DecisionBar
            decided={decided}
            busy={busy}
            approveLabel="Approve task"
            declineLabel="Reject"
            onApprove={() => run('APPROVE', () => approveTask(t.id, t.rowVersion))}
            onDecline={() => {
              setReason('');
              setRejecting(true);
            }}
          />
        ) : (
          <p className="text-small text-ink-muted">This task is no longer waiting for your decision.</p>
        )}
      </div>
      <Dialog
        open={rejecting}
        onClose={() => setRejecting(false)}
        title="Reject this task?"
        description={t.title}
        footer={
          <>
            <Button variant="secondary" onClick={() => setRejecting(false)}>
              Cancel
            </Button>
            <Button
              variant="danger"
              loading={busy}
              disabled={!reason.trim()}
              onClick={async () => {
                if (await run('REJECT', () => rejectTask(t.id, reason.trim(), t.rowVersion))) setRejecting(false);
              }}
            >
              Reject
            </Button>
          </>
        }
      >
        <TextAreaField
          label="Reason"
          hint="The person who created the task sees it."
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          rows={3}
          data-autofocus
        />
      </Dialog>
    </>
  );
}
