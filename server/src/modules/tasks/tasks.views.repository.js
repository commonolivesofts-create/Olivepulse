import { QueryTypes } from 'sequelize';
import { sequelize } from '../../database/models/index.js';
import { CLOSED_STATUSES } from '../../database/models/tasks.js';
import { visibleTasksCondition } from './tasks.repository.js';

const CLOSED_SQL = `('${CLOSED_STATUSES.join("', '")}')`;
const WEEK_MS = 7 * 86400000;

/**
 * Task counts for home widgets and the project screen (D-40, D-43). Only tasks the viewer can see (D-30)
 * are counted, and every number uses the same rule as the matching list filter, so the two always agree:
 * open = not completed/cancelled · overdue = open and past due · dueSoon = open and due within 7 days (list: due=next7).
 */
export async function countTasks({ scope, viewerEmployeeId, assigneeIds, projectId, now }) {
  const visible = visibleTasksCondition(scope, viewerEmployeeId);
  const conditions = [visible.sql];
  const replacements = { ...visible.replacements, now, weekAhead: new Date(now.getTime() + WEEK_MS) };
  if (assigneeIds) {
    conditions.push('t.assignee_employee_id IN (:assigneeIds)');
    replacements.assigneeIds = assigneeIds.length ? assigneeIds : [0];
  }
  if (projectId) {
    conditions.push('t.project_id = :projectId');
    replacements.projectId = projectId;
  }
  const open = `t.status NOT IN ${CLOSED_SQL}`;
  // Work that can be late: open and not waiting for approval (D-122), the same as the list's due filters.
  const active = `${open} AND t.status <> 'PENDING_APPROVAL'`;
  const [row] = await sequelize.query(
    `SELECT COUNT(*) AS total,
            COALESCE(SUM(${open}), 0) AS open,
            COALESCE(SUM(${active} AND t.due_at < :now), 0) AS overdue,
            COALESCE(SUM(${active} AND t.due_at >= :now AND t.due_at < :weekAhead), 0) AS due_soon,
            COALESCE(SUM(t.status = 'BLOCKED'), 0) AS blocked,
            COALESCE(SUM(t.status = 'IN_REVIEW'), 0) AS in_review,
            COALESCE(SUM(t.status = 'COMPLETED'), 0) AS completed,
            COALESCE(SUM(t.status = 'CANCELLED'), 0) AS cancelled
     FROM tasks t WHERE ${conditions.join(' AND ')}`,
    { replacements, type: QueryTypes.SELECT },
  );
  return {
    total: Number(row.total),
    open: Number(row.open),
    overdue: Number(row.overdue),
    dueSoon: Number(row.due_soon),
    blocked: Number(row.blocked),
    inReview: Number(row.in_review),
    completed: Number(row.completed),
    cancelled: Number(row.cancelled),
  };
}

const EXCERPT = 140;

/** Latest status moves and comments on the project's tasks that the viewer can see (PRJ-003 "recent updates"). */
export async function findRecentProjectUpdates({ scope, viewerEmployeeId, projectId, limit = 10 }) {
  const visible = visibleTasksCondition(scope, viewerEmployeeId);
  const replacements = { ...visible.replacements, projectId, limit };
  const where = `t.project_id = :projectId AND ${visible.sql}`;
  const [statuses, comments] = await Promise.all([
    sequelize.query(
      `SELECT h.id, h.changed_at AS at, h.from_status, h.to_status, t.id AS task_id, t.task_no, t.title,
              e.display_name AS actor
       FROM task_status_history h
       JOIN tasks t ON t.id = h.task_id
       JOIN users u ON u.id = h.changed_by_user_id JOIN employees e ON e.id = u.employee_id
       WHERE ${where}
       ORDER BY h.changed_at DESC, h.id DESC LIMIT :limit`,
      { replacements, type: QueryTypes.SELECT },
    ),
    sequelize.query(
      `SELECT c.id, c.created_at AS at, c.body, t.id AS task_id, t.task_no, t.title, e.display_name AS actor
       FROM task_comments c
       JOIN tasks t ON t.id = c.task_id
       JOIN users u ON u.id = c.author_user_id JOIN employees e ON e.id = u.employee_id
       WHERE c.deleted_at IS NULL AND ${where}
       ORDER BY c.created_at DESC, c.id DESC LIMIT :limit`,
      { replacements, type: QueryTypes.SELECT },
    ),
  ]);
  const task = (row) => ({ id: Number(row.task_id), taskNo: row.task_no, title: row.title });
  return [
    ...statuses.map((row) => ({
      id: `status-${row.id}`,
      type: 'status',
      at: new Date(row.at),
      actor: row.actor,
      task: task(row),
      from: row.from_status,
      to: row.to_status,
    })),
    ...comments.map((row) => ({
      id: `comment-${row.id}`,
      type: 'comment',
      at: new Date(row.at),
      actor: row.actor,
      task: task(row),
      excerpt: row.body.length > EXCERPT ? `${row.body.slice(0, EXCERPT).trimEnd()}…` : row.body,
    })),
  ]
    .sort((a, b) => b.at - a.at)
    .slice(0, limit);
}

/** All comments of a task, oldest first, with the author's name. Deleted comments keep their place, without text. */
export function findComments(taskId) {
  return sequelize.query(
    `SELECT c.id, c.body, c.created_at, c.edited_at, c.deleted_at, c.author_user_id, e.display_name AS author_name
     FROM task_comments c JOIN users u ON u.id = c.author_user_id JOIN employees e ON e.id = u.employee_id
     WHERE c.task_id = :taskId ORDER BY c.created_at ASC, c.id ASC`,
    { replacements: { taskId }, type: QueryTypes.SELECT },
  );
}
