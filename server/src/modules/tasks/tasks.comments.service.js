import { sequelize, TaskComment } from '../../database/models/index.js';
import { AppError } from '../../utils/AppError.js';
import { recordAudit } from '../../services/audit.service.js';
import { enqueueEvent } from '../../services/outbox.service.js';
import { loadVisible } from './tasks.service.js';
import { findComments } from './tasks.views.repository.js';

/**
 * Task comments (decision D-38). Anyone who can see the task and has tasks.comment may comment, also on closed
 * tasks. Authors edit or delete their own comments; Admins may delete any comment. Deleting hides the text but
 * keeps the row (soft delete, spec 9.3). The audit log records that a comment changed, not its text.
 */
const isAdmin = (auth) => auth.role.code === 'ADMIN';
const notFound = () => new AppError(404, 'NOT_FOUND', 'Comment not found.');
const audit = (req, action, taskId, commentId, transaction) =>
  recordAudit(
    {
      actorUserId: req.auth.user.id,
      requestId: req.id,
      resourceType: 'task',
      resourceId: taskId,
      action,
      newValue: { commentId: Number(commentId) },
    },
    transaction,
  );

function present(auth, row) {
  const deleted = row.deleted_at !== null;
  const mine = Number(row.author_user_id) === Number(auth.user.id);
  return {
    id: Number(row.id),
    author: row.author_name,
    mine,
    body: deleted ? null : row.body,
    createdAt: row.created_at,
    editedAt: row.edited_at,
    deleted,
    can: {
      edit: !deleted && mine,
      delete: !deleted && (mine || isAdmin(auth)),
    },
  };
}

export async function listComments(auth, taskId) {
  await loadVisible(auth, taskId);
  const rows = await findComments(taskId);
  return rows.map((row) => present(auth, row));
}

export async function addComment(auth, taskId, body, req) {
  await loadVisible(auth, taskId);
  await sequelize.transaction(async (transaction) => {
    const comment = await TaskComment.create({ taskId, authorUserId: auth.user.id, body }, { transaction });
    await audit(req, 'TASK_COMMENT_ADDED', taskId, comment.id, transaction);
    await enqueueEvent(
      {
        eventType: 'TASK_COMMENTED',
        aggregateType: 'task',
        aggregateId: taskId,
        eventKey: `TASK_COMMENTED:${comment.id}`,
        payload: { taskId: Number(taskId), commentId: Number(comment.id), actorUserId: Number(auth.user.id) },
      },
      transaction,
    );
  });
  return listComments(auth, taskId);
}

/** The comment must belong to this task and must not be deleted already. */
async function loadComment(taskId, commentId) {
  const comment = await TaskComment.findOne({ where: { id: commentId, taskId } });
  if (!comment || comment.deletedAt !== null) throw notFound();
  return comment;
}

export async function editComment(auth, taskId, commentId, body, req) {
  await loadVisible(auth, taskId);
  const comment = await loadComment(taskId, commentId);
  if (Number(comment.authorUserId) !== Number(auth.user.id)) {
    throw new AppError(403, 'FORBIDDEN', 'You can only edit your own comments.');
  }
  if (comment.body !== body) {
    await sequelize.transaction(async (transaction) => {
      await comment.update({ body, editedAt: new Date() }, { transaction });
      await audit(req, 'TASK_COMMENT_EDITED', taskId, commentId, transaction);
    });
  }
  return listComments(auth, taskId);
}

export async function deleteComment(auth, taskId, commentId, req) {
  await loadVisible(auth, taskId);
  const comment = await loadComment(taskId, commentId);
  if (Number(comment.authorUserId) !== Number(auth.user.id) && !isAdmin(auth)) {
    throw new AppError(403, 'FORBIDDEN', 'You can only delete your own comments.');
  }
  await sequelize.transaction(async (transaction) => {
    await comment.update({ deletedAt: new Date() }, { transaction });
    await audit(req, 'TASK_COMMENT_DELETED', taskId, commentId, transaction);
  });
  return listComments(auth, taskId);
}
