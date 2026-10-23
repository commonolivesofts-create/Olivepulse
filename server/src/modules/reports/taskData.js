import { QueryTypes } from 'sequelize';
import { sequelize } from '../../database/models/index.js';
import { CLOSED_STATUSES, TASK_STATUSES } from '../../database/models/tasks.js';
import { getEmployeeScope } from '../../services/scope.service.js';
import { reportedTaskSql, visibleTasksCondition } from '../tasks/tasks.repository.js';

/**
 * Tasks for the Stage 5B reports (task performance, project progress, team capacity). Only tasks the viewer
 * may see (D-30) — the same rule as the task list — so a number never counts a task its link would hide. Tasks
 * waiting for approval or rejected are left out (D-125).
 */

const WEEK_MS = 7 * 86400000;
const CLOSED_SQL = `('${CLOSED_STATUSES.join("', '")}')`;
export const isOpen = (status) => !CLOSED_STATUSES.includes(status);

/**
 * @param {object} filters
 *   projectId (number | 'none'), projectIds, assigneeIds, status ('open' | 'closed' | a status),
 *   priority, due ('overdue' | 'next7' | 'none'), estimate ('none'), dueFrom / dueTo (instants),
 *   activeIn ({ startAt, endAt }: tasks active in that period)
 */
export async function loadReportTasks(auth, filters = {}, now = new Date()) {
  const scope = await getEmployeeScope(auth);
  const visible = visibleTasksCondition(scope, auth.employee.id, 't');
  const conditions = [visible.sql, reportedTaskSql('t')];
  const replacements = { ...visible.replacements, now, weekLater: new Date(now.getTime() + WEEK_MS) };
  const add = (sql, values = {}) => {
    conditions.push(sql);
    Object.assign(replacements, values);
  };

  if (filters.projectId === 'none') add('t.project_id IS NULL');
  else if (filters.projectId) add('t.project_id = :projectId', { projectId: filters.projectId });
  if (filters.projectIds)
    add('t.project_id IN (:projectIds)', { projectIds: filters.projectIds.length ? filters.projectIds : [0] });
  if (filters.assigneeIds) {
    add('t.assignee_employee_id IN (:assigneeIds)', {
      assigneeIds: filters.assigneeIds.length ? filters.assigneeIds : [0],
    });
  }
  if (filters.status === 'open') add(`t.status NOT IN ${CLOSED_SQL}`);
  else if (filters.status === 'closed') add(`t.status IN ${CLOSED_SQL}`);
  else if (TASK_STATUSES.includes(filters.status)) add('t.status = :status', { status: filters.status });
  if (filters.priority) add('t.priority = :priority', { priority: filters.priority });
  if (filters.due === 'overdue') add(`t.due_at < :now AND t.status NOT IN ${CLOSED_SQL}`);
  if (filters.due === 'next7') add(`t.due_at >= :now AND t.due_at < :weekLater AND t.status NOT IN ${CLOSED_SQL}`);
  if (filters.due === 'none') add('t.due_at IS NULL');
  if (filters.estimate === 'none') add('t.estimated_minutes IS NULL');
  if (filters.dueFrom) add('t.due_at >= :dueFrom', { dueFrom: filters.dueFrom });
  if (filters.dueTo) add('t.due_at < :dueTo', { dueTo: filters.dueTo });
  // Active in a period (task performance): created before it ended and not closed before it began — a closed
  // task counts when its last change (or its creation) is in or after the period (same rule as taskFacts).
  if (filters.activeIn) {
    add(
      `t.created_at < :activeTo AND (t.status NOT IN ${CLOSED_SQL} OR t.created_at >= :activeFrom
         OR EXISTS (SELECT 1 FROM task_status_history sh WHERE sh.task_id = t.id AND sh.changed_at >= :activeFrom))`,
      { activeFrom: filters.activeIn.startAt, activeTo: filters.activeIn.endAt },
    );
  }

  const rows = await sequelize.query(
    `SELECT t.id, t.task_no AS taskNo, t.title, t.status, t.priority, t.project_id AS projectId,
            t.assignee_employee_id AS assigneeId, t.due_at AS dueAt, t.completed_at AS completedAt,
            t.created_at AS createdAt, t.estimated_minutes AS estimatedMinutes,
            p.project_code AS projectCode, p.name AS projectName, p.archived_at AS projectArchivedAt,
            e.display_name AS assigneeName, e.employee_code AS assigneeCode, e.status AS assigneeStatus,
            CASE WHEN t.approved_at IS NOT NULL THEN ap.display_name ELSE ce.display_name END AS assignedByName
     FROM tasks t
     JOIN employees e ON e.id = t.assignee_employee_id
     LEFT JOIN projects p ON p.id = t.project_id
     LEFT JOIN employees ap ON ap.id = t.approver_employee_id
     LEFT JOIN users cu ON cu.id = t.creator_user_id
     LEFT JOIN employees ce ON ce.id = cu.employee_id
     WHERE ${conditions.join(' AND ')}`,
    { replacements, type: QueryTypes.SELECT },
  );
  return rows.map((row) => ({
    id: Number(row.id),
    taskNo: row.taskNo,
    title: row.title,
    status: row.status,
    priority: row.priority,
    dueAt: row.dueAt ? new Date(row.dueAt) : null,
    completedAt: row.completedAt ? new Date(row.completedAt) : null,
    createdAt: new Date(row.createdAt),
    estimatedMinutes: row.estimatedMinutes === null ? null : Number(row.estimatedMinutes),
    project: row.projectId
      ? {
          id: Number(row.projectId),
          projectCode: row.projectCode,
          name: row.projectName,
          archived: row.projectArchivedAt !== null,
        }
      : null,
    assignee: {
      id: Number(row.assigneeId),
      displayName: row.assigneeName,
      employeeCode: row.assigneeCode,
      status: row.assigneeStatus,
    },
    // D-125: the approver of an approved task, otherwise its creator.
    assignedBy: row.assignedByName ?? null,
  }));
}

/** Status history per task, oldest first: Map<taskId, { fromStatus, toStatus, changedAt }[]>. */
export async function statusHistory(taskIds) {
  const map = new Map(taskIds.map((id) => [id, []]));
  if (taskIds.length === 0) return map;
  const rows = await sequelize.query(
    `SELECT task_id AS taskId, from_status AS fromStatus, to_status AS toStatus, changed_at AS changedAt
     FROM task_status_history WHERE task_id IN (:taskIds) ORDER BY changed_at ASC, id ASC`,
    { replacements: { taskIds }, type: QueryTypes.SELECT },
  );
  for (const row of rows) {
    map
      .get(Number(row.taskId))
      ?.push({ fromStatus: row.fromStatus, toStatus: row.toStatus, changedAt: new Date(row.changedAt) });
  }
  return map;
}

/** Middle value of a list of numbers (half are above, half below), or null for an empty list. */
export function median(values) {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[middle] : Math.round((sorted[middle - 1] + sorted[middle]) / 2);
}

export const percent = (part, whole) => (whole > 0 ? Math.round((part / whole) * 1000) / 10 : null);
