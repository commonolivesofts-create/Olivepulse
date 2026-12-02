import { QueryTypes } from 'sequelize';
import { sequelize, Employee, Project, Task, User } from '../../database/models/index.js';
import { taskPeopleSql } from '../../services/scope.service.js';
import { CLOSED_STATUSES, INACTIVE_STATUSES, UNREPORTED_STATUSES } from '../../database/models/tasks.js';
import { readJsonValue as parse } from '../../database/jsonValue.js';

const PREFIX = 'TSK-';
const likePattern = (text) => `%${String(text).replace(/[\\%_]/g, (ch) => `\\${ch}`)}%`;

/** "TSK-0042" for id 42 (decision D-29). Built from the row id, so two people creating at once never collide. */
export const taskNumberFor = (id) => `${PREFIX}${String(id).padStart(4, '0')}`;

/**
 * Which tasks someone may see (decision D-30): Admin all; everyone else the tasks assigned to or
 * created by anyone in their employee scope, plus every task of a project they are a member of (D-10), and of
 * the sub-projects of a project they lead (D-100). The approver chosen in "Assigned by" also sees the task while it waits
 * for them and after approving it (D-128).
 * Used by the list, the detail and every check, so they always agree (ACC-03).
 */
export function visibleTasksCondition(scope, viewerEmployeeId, alias = 't') {
  if (scope.all) return { sql: '1 = 1', replacements: {} };
  return {
    sql: `(${alias}.assignee_employee_id IN (:scopeIds)
           OR EXISTS (SELECT 1 FROM users su WHERE su.id = ${alias}.creator_user_id AND su.employee_id IN (:scopeIds))
           OR (${alias}.project_id IS NOT NULL AND EXISTS (
                SELECT 1 FROM project_members spm WHERE spm.project_id = ${alias}.project_id AND spm.employee_id = :viewerId))
           OR (${alias}.project_id IS NOT NULL AND EXISTS (
                SELECT 1 FROM projects ssp
                JOIN project_members sppm ON sppm.project_id = ssp.parent_project_id
                WHERE ssp.id = ${alias}.project_id AND sppm.employee_id = :viewerId AND sppm.member_role = 'LEAD'))
           OR (${alias}.approver_employee_id = :viewerId
               AND (${alias}.status = 'PENDING_APPROVAL' OR ${alias}.approved_at IS NOT NULL)))`,
    replacements: { scopeIds: scope.employeeIds.length ? scope.employeeIds : [0], viewerId: viewerEmployeeId },
  };
}

export async function isTaskVisible(scope, viewerEmployeeId, taskId) {
  const visible = visibleTasksCondition(scope, viewerEmployeeId);
  const [row] = await sequelize.query(`SELECT t.id FROM tasks t WHERE t.id = :taskId AND ${visible.sql}`, {
    replacements: { ...visible.replacements, taskId },
    type: QueryTypes.SELECT,
  });
  return Boolean(row);
}

const CLOSED_SQL = `('${CLOSED_STATUSES.join("', '")}')`;
const INACTIVE_SQL = `('${INACTIVE_STATUSES.join("', '")}')`;

/** Tasks that count in reports and dashboards (D-125): not waiting for approval and not rejected. */
export const reportedTaskSql = (alias = 't') => `${alias}.status NOT IN ('${UNREPORTED_STATUSES.join("', '")}')`;
const ORDER = {
  dueAt: (dir) => `(t.due_at IS NULL) ASC, t.due_at ${dir}`, // tasks without a due date always last
  createdAt: (dir) => `t.created_at ${dir}`,
  updatedAt: (dir) => `t.updated_at ${dir}`,
  priority: (dir) => `FIELD(t.priority, 'LOW', 'MEDIUM', 'HIGH', 'CRITICAL') ${dir}`,
  title: (dir) => `t.title ${dir}`,
  taskNo: (dir) => `t.id ${dir}`,
  completedAt: (dir) => `t.completed_at ${dir}`,
};

/**
 * One page of task IDs plus the total, with a stable order (TSK-005).
 * `assigneeIds` limits the list to those assignees (My tasks / Team tasks); `now` decides what is overdue.
 * `status: 'active'` (internal): work that can be done now — not closed and not waiting for approval (D-122).
 * `waitingFor`: tasks waiting for that employee's approval (D-127).
 */
export async function findTaskPage(
  {
    scope,
    viewerEmployeeId,
    assigneeIds,
    q,
    status,
    priority,
    projectId,
    assigneeId,
    creatorId,
    due,
    dueFrom,
    dueTo,
    createdFrom,
    createdTo,
    completedFrom,
    waitingFor,
    now,
  },
  { sort, order, limit, offset },
) {
  const visible = visibleTasksCondition(scope, viewerEmployeeId);
  const conditions = [visible.sql];
  const replacements = { ...visible.replacements, now };
  const add = (sql, values = {}) => {
    conditions.push(sql);
    Object.assign(replacements, values);
  };

  if (assigneeIds)
    add('t.assignee_employee_id IN (:assigneeIds)', { assigneeIds: assigneeIds.length ? assigneeIds : [0] });
  if (q) add('(t.title LIKE :q OR t.task_no LIKE :q)', { q: likePattern(q) });
  if (status === 'open') add(`t.status NOT IN ${CLOSED_SQL}`);
  else if (status === 'closed') add(`t.status IN ${CLOSED_SQL}`);
  else if (status === 'active') add(`t.status NOT IN ${INACTIVE_SQL}`);
  else if (status && status !== 'all') add('t.status = :status', { status });
  if (priority) add('t.priority = :priority', { priority });
  if (projectId === 'none') add('t.project_id IS NULL');
  else if (projectId) add('t.project_id = :projectId', { projectId });
  if (assigneeId) add('t.assignee_employee_id = :assigneeId', { assigneeId });
  if (creatorId) {
    add('EXISTS (SELECT 1 FROM users fu WHERE fu.id = t.creator_user_id AND fu.employee_id = :creatorId)', {
      creatorId,
    });
  }
  // A task waiting for approval is never overdue or due soon (D-122).
  if (due === 'overdue') add(`t.due_at < :now AND t.status NOT IN ${INACTIVE_SQL}`);
  if (due === 'next7') {
    add(`t.due_at >= :now AND t.due_at < :weekAhead AND t.status <> 'PENDING_APPROVAL'`, {
      weekAhead: new Date(now.getTime() + 7 * 86400000),
    });
  }
  if (waitingFor) add("t.approver_employee_id = :waitingFor AND t.status = 'PENDING_APPROVAL'", { waitingFor });
  if (due === 'none') add('t.due_at IS NULL');
  if (due === 'set') add('t.due_at IS NOT NULL'); // internal: home widget "next due"
  if (dueFrom) add('t.due_at >= :dueFrom', { dueFrom: new Date(dueFrom) });
  if (dueTo) add('t.due_at < :dueTo', { dueTo: new Date(dueTo) });
  if (createdFrom) add('t.created_at >= :createdFrom', { createdFrom: new Date(createdFrom) });
  if (createdTo) add('t.created_at < :createdTo', { createdTo: new Date(createdTo) });
  if (completedFrom) add('t.completed_at >= :completedFrom', { completedFrom });

  const where = `WHERE ${conditions.join(' AND ')}`;
  const direction = order === 'desc' ? 'DESC' : 'ASC';
  const [{ total }] = await sequelize.query(`SELECT COUNT(*) AS total FROM tasks t ${where}`, {
    replacements,
    type: QueryTypes.SELECT,
  });
  const rows = await sequelize.query(
    `SELECT t.id FROM tasks t ${where}
     ORDER BY ${(ORDER[sort] ?? ORDER.dueAt)(direction)}, t.id ${direction}
     LIMIT :limit OFFSET :offset`,
    { replacements: { ...replacements, limit, offset }, type: QueryTypes.SELECT },
  );
  return { ids: rows.map((row) => Number(row.id)), total: Number(total) };
}

const INCLUDE = [
  { model: Project, as: 'project', attributes: ['id', 'projectCode', 'name', 'archivedAt'] },
  { model: Employee, as: 'assignee', attributes: ['id', 'displayName', 'employeeCode', 'status'] },
  {
    model: User,
    as: 'creator',
    attributes: ['id', 'employeeId'],
    include: [{ model: Employee, as: 'employee', attributes: ['id', 'displayName'] }],
  },
  { model: Employee, as: 'approver', attributes: ['id', 'displayName', 'status'] },
  {
    model: User,
    as: 'approvedBy',
    attributes: ['id'],
    include: [{ model: Employee, as: 'employee', attributes: ['id', 'displayName'] }],
  },
];

export async function loadTasks(ids) {
  if (ids.length === 0) return [];
  const rows = await Task.findAll({ where: { id: ids }, include: INCLUDE });
  const byId = new Map(rows.map((row) => [Number(row.id), row]));
  return ids.map((id) => byId.get(id)).filter(Boolean);
}

export function loadTask(id) {
  return Task.findByPk(id, { include: INCLUDE });
}

/** The task row alone, locked until the transaction ends (concurrent edits wait, then see the new row_version). */
export function lockTask(id, transaction) {
  return Task.findByPk(id, { transaction, lock: transaction.LOCK.UPDATE });
}

/** The reason given when the task last moved to `status` (BLOCKED: what blocks it; REJECTED: why, D-124). */
export async function latestReason(taskId, status = 'BLOCKED') {
  const [row] = await sequelize.query(
    `SELECT reason FROM task_status_history WHERE task_id = :taskId AND to_status = :status
     ORDER BY changed_at DESC, id DESC LIMIT 1`,
    { replacements: { taskId, status }, type: QueryTypes.SELECT },
  );
  return row?.reason ?? null;
}
export const latestBlockReason = (taskId) => latestReason(taskId, 'BLOCKED');

/**
 * Active employees the actor may assign to (matrix 3.3), optionally only the members of one project
 * (`projectId`) or only the people who are not (`notMemberOf`, for a Lead's "All employees" group, D-93).
 */
export function findAssigneeOptions({ scope, projectId, notMemberOf, limit = 500 }) {
  const conditions = ["e.status = 'ACTIVE'", taskPeopleSql('e')];
  const replacements = { limit };
  if (!scope.all) {
    conditions.push('e.id IN (:scopeIds)');
    replacements.scopeIds = scope.employeeIds.length ? scope.employeeIds : [0];
  }
  if (projectId) {
    conditions.push(
      'EXISTS (SELECT 1 FROM project_members pm WHERE pm.project_id = :projectId AND pm.employee_id = e.id)',
    );
    replacements.projectId = projectId;
  }
  if (notMemberOf) {
    conditions.push(
      'NOT EXISTS (SELECT 1 FROM project_members om WHERE om.project_id = :notMemberOf AND om.employee_id = e.id)',
    );
    replacements.notMemberOf = notMemberOf;
  }
  return sequelize.query(
    `SELECT e.id, e.display_name AS displayName, e.employee_code AS employeeCode, e.job_title AS jobTitle
     FROM employees e WHERE ${conditions.join(' AND ')}
     ORDER BY e.display_name ASC, e.id ASC LIMIT :limit`,
    { replacements, type: QueryTypes.SELECT },
  );
}

/**
 * "Also assigned to…" (D-117): the other copies of a task given to several people, only those the viewer may see
 * (D-30), plus how many others there are — never who they are.
 */
export async function findTaskCopies(scope, viewerEmployeeId, task) {
  if (!task.groupTaskId) return null;
  const visible = visibleTasksCondition(scope, viewerEmployeeId);
  const replacements = { ...visible.replacements, groupId: task.groupTaskId, taskId: task.id };
  const [rows, [{ total }]] = await Promise.all([
    sequelize.query(
      `SELECT t.id, t.task_no AS taskNo, t.status, e.id AS employeeId, e.display_name AS displayName,
              e.status AS employeeStatus
       FROM tasks t JOIN employees e ON e.id = t.assignee_employee_id
       WHERE t.group_task_id = :groupId AND t.id <> :taskId AND ${visible.sql}
       ORDER BY e.display_name ASC, t.id ASC`,
      { replacements, type: QueryTypes.SELECT },
    ),
    sequelize.query('SELECT COUNT(*) AS total FROM tasks WHERE group_task_id = :groupId AND id <> :taskId', {
      replacements,
      type: QueryTypes.SELECT,
    }),
  ]);
  return {
    items: rows.map((row) => ({
      id: Number(row.id),
      taskNo: row.taskNo,
      status: row.status,
      assignee: { id: Number(row.employeeId), displayName: row.displayName, status: row.employeeStatus },
    })),
    hidden: Number(total) - rows.length,
  };
}

export async function isProjectMember(projectId, employeeId, { transaction } = {}) {
  const [row] = await sequelize.query(
    'SELECT 1 AS yes FROM project_members WHERE project_id = :projectId AND employee_id = :employeeId',
    { replacements: { projectId, employeeId }, type: QueryTypes.SELECT, transaction },
  );
  return Boolean(row);
}

const AUDIT_TYPES = {
  TASK_CREATED: 'created',
  TASK_UPDATED: 'updated',
  TASK_ATTACHMENT_ADDED: 'file_added',
  TASK_ATTACHMENT_REMOVED: 'file_removed',
};

/**
 * Everything that happened to one task, newest first: creation and edits (audit log),
 * status moves and assignments (history tables). 3C adds comments.
 */
export async function findTaskActivity(taskId) {
  const replacements = { taskId, taskKey: String(taskId) };
  const [statuses, assignments, audits] = await Promise.all([
    sequelize.query(
      `SELECT h.id, h.from_status, h.to_status, h.reason, h.changed_at, e.display_name AS actor_name
       FROM task_status_history h
       JOIN users u ON u.id = h.changed_by_user_id JOIN employees e ON e.id = u.employee_id
       WHERE h.task_id = :taskId`,
      { replacements, type: QueryTypes.SELECT },
    ),
    sequelize.query(
      `SELECT h.id, h.changed_at, fe.display_name AS from_name, te.display_name AS to_name, e.display_name AS actor_name
       FROM task_assignment_history h
       LEFT JOIN employees fe ON fe.id = h.from_employee_id
       JOIN employees te ON te.id = h.to_employee_id
       JOIN users u ON u.id = h.actor_user_id JOIN employees e ON e.id = u.employee_id
       WHERE h.task_id = :taskId`,
      { replacements, type: QueryTypes.SELECT },
    ),
    sequelize.query(
      `SELECT a.id, a.action, a.old_value_json, a.new_value_json, a.reason, a.created_at, e.display_name AS actor_name
       FROM audit_logs a
       LEFT JOIN users u ON u.id = a.actor_user_id LEFT JOIN employees e ON e.id = u.employee_id
       WHERE a.resource_type = 'task' AND a.resource_id = :taskKey
         AND a.action IN ('TASK_CREATED', 'TASK_UPDATED', 'TASK_ATTACHMENT_ADDED', 'TASK_ATTACHMENT_REMOVED')`,
      { replacements, type: QueryTypes.SELECT },
    ),
  ]);

  const items = [
    ...audits.map((row) => ({
      id: `audit-${row.id}`,
      type: AUDIT_TYPES[row.action],
      at: new Date(row.created_at),
      actor: row.actor_name,
      oldValue: parse(row.old_value_json),
      newValue: parse(row.new_value_json),
      ...(row.reason ? { reason: row.reason } : {}),
      order: row.action === 'TASK_CREATED' ? 0 : 2,
      seq: Number(row.id),
    })),
    ...assignments.map((row) => ({
      id: `assignment-${row.id}`,
      type: 'assignment',
      at: new Date(row.changed_at),
      actor: row.actor_name,
      from: row.from_name,
      to: row.to_name,
      order: 1,
      seq: Number(row.id),
    })),
    ...statuses.map((row) => ({
      id: `status-${row.id}`,
      type: 'status',
      at: new Date(row.changed_at),
      actor: row.actor_name,
      from: row.from_status,
      to: row.to_status,
      reason: row.reason,
      order: 3,
      seq: Number(row.id),
    })),
  ];
  // Newest first; events of the same instant keep their natural order (created → assigned → edited → status).
  items.sort((a, b) => b.at - a.at || b.order - a.order || b.seq - a.seq);
  return items.map(({ order: _order, seq: _seq, ...item }) => item);
}

// ---------- Presenters ----------

export const isClosed = (status) => CLOSED_STATUSES.includes(status);
export const isOverdue = (task, now = new Date()) =>
  Boolean(task.dueAt) && new Date(task.dueAt) < now && !INACTIVE_STATUSES.includes(task.status);

/** "PRJ-0001 · Website relaunch" — stored in audit records so history stays readable. */
export const projectLabel = (project) => (project ? `${project.projectCode} · ${project.name}` : null);

/**
 * "Assigned by" (D-123, D-125): the approver of an approved task, otherwise the person who created it.
 */
function assignedBy(task) {
  if (task.approvedAt && task.approver)
    return { employeeId: Number(task.approver.id), displayName: task.approver.displayName };
  const creator = task.creator?.employee;
  return creator ? { employeeId: Number(creator.id), displayName: creator.displayName } : null;
}

export function presentTaskRow(task, now = new Date()) {
  const creator = task.creator?.employee;
  return {
    id: Number(task.id),
    taskNo: task.taskNo,
    title: task.title,
    status: task.status,
    priority: task.priority,
    startOn: task.startOn,
    dueAt: task.dueAt,
    overdue: isOverdue(task, now),
    completedAt: task.completedAt,
    estimatedMinutes: task.estimatedMinutes,
    project: task.project
      ? {
          id: Number(task.project.id),
          projectCode: task.project.projectCode,
          name: task.project.name,
          archived: task.project.archivedAt !== null,
        }
      : null,
    assignee: task.assignee
      ? {
          id: Number(task.assignee.id),
          displayName: task.assignee.displayName,
          employeeCode: task.assignee.employeeCode,
          status: task.assignee.status,
        }
      : null,
    creator: creator ? { employeeId: Number(creator.id), displayName: creator.displayName } : null,
    assignedBy: assignedBy(task),
    // Who was chosen in "Assigned by" (also while waiting or after a rejection), and the approval itself.
    approver: task.approver
      ? { id: Number(task.approver.id), displayName: task.approver.displayName, status: task.approver.status }
      : null,
    approvedAt: task.approvedAt ?? null,
    approvedBy: task.approvedBy?.employee?.displayName ?? null,
    createdAt: task.createdAt,
    updatedAt: task.updatedAt,
    rowVersion: task.rowVersion,
  };
}

export function presentTaskDetail(task, { blockedReason, rejectedReason = null, can, copies = null }) {
  return { ...presentTaskRow(task), description: task.description, blockedReason, rejectedReason, copies, can };
}
