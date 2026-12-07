import { useState } from 'react';
import { MessageSquare, Pencil, Send, Trash2 } from '../../components/ui/symbols.jsx';
import { Alert } from '../../components/ui/Alert.jsx';
import { Avatar } from '../../components/ui/Avatar.jsx';
import { Button } from '../../components/ui/Button.jsx';
import { Dialog } from '../../components/ui/Dialog.jsx';
import { Panel } from '../../components/ui/Panel.jsx';
import { Spinner } from '../../components/ui/Spinner.jsx';
import { TextAreaField } from '../../components/ui/TextAreaField.jsx';
import { TextButton } from '../../components/ui/TextButton.jsx';
import { useApiData } from '../../hooks/useApiData.js';
import { countLabel, formatDateTime } from '../../utils/format.js';
import { useAuth } from '../auth/authContext.js';
import { addComment, deleteComment, editComment } from './tasksApi.js';

const MAX_LENGTH = 5000;

/**
 * Comments on a task (decision D-38): oldest first, newest at the bottom next to the box for a new one.
 * @param {{ taskId: number|string, load: (signal: AbortSignal) => Promise<object>, onChanged?: () => void,
 *           className?: string }} props  `load` must be stable.
 */
export function TaskComments({ taskId, load, onChanged, className = '' }) {
  const { hasPermission } = useAuth();
  const { data: comments, error, loading, setData } = useApiData(load);
  const [draft, setDraft] = useState('');
  const [draftError, setDraftError] = useState(null);
  const [saving, setSaving] = useState(false);
  const [editing, setEditing] = useState(null); // { id, body }
  const [removing, setRemoving] = useState(null); // comment
  const [actionError, setActionError] = useState(null);
  const canComment = hasPermission('tasks.comment');

  const run = async (action) => {
    setActionError(null);
    try {
      const { data } = await action();
      setData(data);
      onChanged?.();
      return true;
    } catch (err) {
      setActionError(err.fieldErrors?.body ?? err.message);
      return false;
    }
  };

  const submit = async (event) => {
    event.preventDefault();
    if (!draft.trim()) {
      setDraftError('Write a comment first.');
      return;
    }
    setSaving(true);
    setDraftError(null);
    if (await run(() => addComment(taskId, draft))) setDraft('');
    setSaving(false);
  };

  const live = comments?.filter((c) => !c.deleted).length ?? 0;

  return (
    <Panel
      title="Comments"
      description={comments ? countLabel(live, 'comment', 'comments') : undefined}
      icon={MessageSquare}
      className={className}
    >
      {loading && !comments && <Spinner />}
      {error && <Alert tone="error">{error.message}</Alert>}
      {actionError && (
        <Alert tone="error" className="mb-3">
          {actionError}
        </Alert>
      )}
      {comments?.length === 0 && <p className="mb-3 text-ink-muted">No comments yet.</p>}
      {comments?.length > 0 && (
        <ol className="mb-4 divide-y divide-line">
          {comments.map((comment) => (
            <li key={comment.id} className="flex gap-3 py-3 first:pt-0">
              <Avatar name={comment.author} muted={comment.deleted} />
              <div className="min-w-0 flex-1">
                <p className="flex flex-wrap items-baseline gap-x-2 text-small">
                  <span className="font-medium text-ink">{comment.author}</span>
                  <span className="text-ink-muted">
                    {formatDateTime(comment.createdAt)}
                    {comment.editedAt && !comment.deleted ? ' · edited' : ''}
                  </span>
                </p>
                {comment.deleted ? (
                  <p className="mt-1 text-ink-muted italic">Comment deleted.</p>
                ) : editing?.id === comment.id ? (
                  <form
                    className="mt-2 flex flex-col gap-2"
                    onSubmit={async (event) => {
                      event.preventDefault();
                      if (await run(() => editComment(taskId, comment.id, editing.body))) setEditing(null);
                    }}
                  >
                    <TextAreaField
                      label="Edit comment"
                      value={editing.body}
                      onChange={(e) => setEditing({ ...editing, body: e.target.value })}
                      maxLength={MAX_LENGTH}
                      rows={3}
                    />
                    <div className="flex gap-2">
                      <Button type="submit">Save</Button>
                      <Button variant="secondary" onClick={() => setEditing(null)}>
                        Cancel
                      </Button>
                    </div>
                  </form>
                ) : (
                  <p className="mt-1 break-words whitespace-pre-line text-ink">{comment.body}</p>
                )}
                {editing?.id !== comment.id && (comment.can.edit || comment.can.delete) && (
                  <p className="mt-1 flex gap-3">
                    {comment.can.edit && (
                      <TextButton icon={Pencil} onClick={() => setEditing({ id: comment.id, body: comment.body })}>
                        Edit
                      </TextButton>
                    )}
                    {comment.can.delete && (
                      <TextButton icon={Trash2} onClick={() => setRemoving(comment)}>
                        Delete
                      </TextButton>
                    )}
                  </p>
                )}
              </div>
            </li>
          ))}
        </ol>
      )}

      {canComment && comments && (
        <form onSubmit={submit} noValidate className="flex flex-col gap-2">
          <TextAreaField
            label="Add a comment"
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            error={draftError}
            maxLength={MAX_LENGTH}
            rows={3}
            hint="Everyone who can see this task can read it."
          />
          <div>
            <Button type="submit" icon={Send} loading={saving}>
              Post comment
            </Button>
          </div>
        </form>
      )}

      {removing && (
        <Dialog
          open
          onClose={() => setRemoving(null)}
          title="Delete this comment?"
          description="Its text is hidden for everyone. The task history keeps a note that it was deleted."
          footer={
            <>
              <Button variant="secondary" onClick={() => setRemoving(null)}>
                Cancel
              </Button>
              <Button
                variant="danger"
                icon={Trash2}
                onClick={async () => {
                  await run(() => deleteComment(taskId, removing.id));
                  setRemoving(null);
                }}
              >
                Delete
              </Button>
            </>
          }
        >
          <p className="line-clamp-4 whitespace-pre-line text-ink-muted">{removing.body}</p>
        </Dialog>
      )}
    </Panel>
  );
}
