import { randomBytes } from 'node:crypto';
import { QueryTypes } from 'sequelize';
import {
  sequelize,
  Employee,
  Project,
  Task,
  TaskAssignmentHistory,
  TaskStatusHistory,
} from '../../database/models/index.js';
import { AppError } from '../../utils/AppError.js';
import { recordAudit } from '../../services/audit.service.js';
import { enqueueEvent } from '../../services/outbox.service.js';
import { getEmployeeScope, getSelfAndDescendantIds } from '../../services/scope.service.js';
import { isProjectVisible, visibleProjectsCondition } from '../projects/projects.repository.js';
import {
  findAssigneeOptions,
  findTaskActivity,
  findTaskPage,
  isClosed,
  isProjectMember,
  isTaskVisible,
  latestBlockReason,
  loadTask,
  loadTasks,
  lockTask,
  presentTaskDetail,
  presentTaskRow,
  projectLabel,
  taskNumberFor,
} from './tasks.repository.js';
import { allowedMoves, isKnownMove, reasonRequired } from './tasks.workflow.js';

const STATUS_NAMES = {
  TODO: 'To do',
  IN_PROGRESS: 'In progress',
  BLOCKED: 'Blocked',
  IN_REVIEW: 'In review',
  COMPLETED: 'Completed',
  CANCELLED: 'Cancelled',
};
// Max time-zone offset (UTC+14): a due time on the start day can be this far "before" the start in UTC.
const MAX_ZONE_OFFSET_MS = 14 * 3600000;

const REASON_PROMPTS = { BLOCKED: 'Say what is blocking the task.', CANCELLED: 'Say why the task is cancelled.' };

const notFound = () => new AppError(404, 'NOT_FOUND', 'Task not found.');
const fieldError = (field, message) =>
  new AppError(400, 'VALIDATION_ERROR', 'Some fields are not valid.', [{ field, message }]);
const forbidden = (message) => new AppError(403, 'FORBIDDEN', message);
const isAdmin = (auth) => auth.role.code === 'ADMIN';
const audit = (req, entry, transaction) =>
  recordAudit({ actorUserId: req.auth.user.id, requestId: req.id, resourceType: 'task', ...entry }, transaction);

/** "You have a new task" for the new assignee (D-35, spec 5.2: once per task and assignment). */
function enqueueAssignment(taskId, assignment, auth, transaction) {
  return enqueueEvent(
    {
      eventType: 'TASK_ASSIGNED',
      aggregateType: 'task',
      aggregateId: taskId,
      eventKey: `TASK_ASSIGNED:${assignment.id}`,
      payload: {
        taskId: Number(taskId),
        toEmployeeId: Number(assignment.toEmployeeId),
        actorUserId: Number(auth.user.id),
      },
    },
    transaction,
  );
}

/**
 * How the viewer relates to the task (decision D-8 / D-37). "manager" means the assignee is one of
 * their direct or indirect reports — never themselves, so nobody approves their own work as "manager".
 */
function relationTo(auth, task, scope) {
  const assignee = Number(task.assigneeEmployeeId) === Number(auth.employee.id);
  return {
    admin: isAdmin(auth),
    assignee,
    creator: Number(task.creatorUserId) === Number(auth.user.id),
    manager:
      auth.role.dataScope === 'SELF_AND_DESCENDANTS' &&
      !assignee &&
      scope.employeeIds.includes(Number(task.assigneeEmployeeId)),
  };
}

/** What the viewer may do with this task (drives the buttons; the server checks again on every change). */
function abilities(auth, task, scope) {
  const relation = relationTo(auth, task, scope);
  const related = relation.admin || relation.assignee || relation.creator || relation.manager;
  const open = !isClosed(task.status);
  // Employees may assign to themselves only (matrix 3.3), so "reassign" means nothing if it is already theirs.
  const selfOnly = !relation.admin && auth.role.dataScope === 'SELF';
  return {
    update: related && open && auth.permissions.has('tasks.update'),
    assign: related && open && auth.permissions.has('tasks.assign') && !(selfOnly && relation.assignee),
    transitions: auth.permissions.has('tasks.transition')
      ? allowedMoves(task.status, relation).map((to) => ({ to, reasonRequired: reasonRequired(task.status, to) }))
      : [],
  };
}

const closedError = () =>
  new AppError(409, 'TASK_CLOSED', 'This task is completed or cancelled. Reopen or restore it to make changes.');
const changedError = () =>
  new AppError(
    409,
    'TASK_CHANGED',
    'Someone else changed this task while you were working on it. Reload to see the latest version.',
  );

/** Loads a task the caller may see; otherwise 404 (no hint that it exists). */
export async function loadVisible(auth, id) {
  const scope = await getEmployeeScope(auth);
  if (!(await isTaskVisible(scope, auth.employee.id, id))) throw notFound();
  const task = await loadTask(id);
  if (!task) throw notFound();
  return { task, scope };
}

/** Locks the row and checks it is still the version the caller loaded (blueprint: row_version). */
async function lockCurrent(id, rowVersion, transaction) {
  const task = await lockTask(id, transaction);
  if (!task) throw notFound();
  if (Number(task.rowVersion) !== Number(rowVersion)) throw changedError();
  return task;
}

/** Saves the changes and bumps row_version, only if nobody changed the row in between. */
async function saveVersioned(task, changes, transaction) {
  const [count] = await Task.update(
    { ...changes, rowVersion: Number(task.rowVersion) + 1 },
    { where: { id: task.id, rowVersion: task.rowVersion }, transaction },
  );
  if (count !== 1) throw changedError();
}

/**
 * Assignment matrix (Section 3.3, AC-03, AC-04): Admin → anyone; Manager → self and their reports;
 * Employee → self only. The assignee must be active and, for a project task, a member of that project (D-33).
 */
async function assertAssignable(auth, scope, employeeId, projectId, { transaction } = {}) {
  const employee = await Employee.findByPk(employeeId, { transaction });
  if (!employee) throw fieldError('assigneeEmployeeId', 'Choose an existing employee.');
  if (!isAdmin(auth) && !scope.employeeIds.includes(Number(employeeId))) {
    throw forbidden(
      auth.role.dataScope === 'SELF'
        ? 'You can only assign tasks to yourself.'
        : 'You can only assign tasks to yourself or people in your team.',
    );
  }
  if (employee.status !== 'ACTIVE') throw fieldError('assigneeEmployeeId', `${employee.displayName} is inactive.`);
  if (projectId && !(await isProjectMember(projectId, employeeId, { transaction }))) {
    throw fieldError(
      'assigneeEmployeeId',
      `${employee.displayName} is not a member of this project. Add them to the project first.`,
    );
  }
  return employee;
}

/** A project can take tasks if the actor can see it and it is not archived (D-33). */
async function assertLinkableProject(scope, projectId, { transaction } = {}) {
  if (!(await isProjectVisible(scope, projectId))) throw fieldError('projectId', 'Choose a project you can see.');
  const project = await Project.findByPk(projectId, { transaction });
  if (!project) throw fieldError('projectId', 'Choose a project you can see.');
  if (project.archivedAt !== null) {
    throw fieldError('projectId', 'This project is archived. Tasks cannot be added to it.');
  }
  return project;
}

function assertDates(startOn, dueAt) {
  if (startOn && dueAt && new Date(dueAt).getTime() + MAX_ZONE_OFFSET_MS < Date.parse(`${startOn}T00:00:00Z`)) {
    throw fieldError('dueAt', 'The due date cannot be before the start date.');
  }
}

async function buildDetail(auth, id) {
  const [task, scope] = await Promise.all([loadTask(id), getEmployeeScope(auth)]);
  const blockedReason = task.status === 'BLOCKED' ? await latestBlockReason(id) : null;
  return presentTaskDetail(task, { blockedReason, can: abilities(auth, task, scope) });
}

// ---------- Reading ----------

/**
 * Whose tasks a view shows: "mine" = me, "team" = everyone below me in the reporting tree (not me; the same
 * for Admins and Managers), "all" = no limit beyond visibility (undefined).
 */
export async function assigneesForView(auth, view) {
  if (view === 'mine') return [Number(auth.employee.id)];
  if (view === 'team') {
    return (await getSelfAndDescendantIds(auth.employee.id)).filter((id) => id !== Number(auth.employee.id));
  }
  return undefined;
}

/** My tasks / Team tasks / All tasks (sitemap) with the filters of TSK-005. */
export async function listTasks(auth, query) {
  const scope = await getEmployeeScope(auth);
  const { page, limit, sort, order, view, ...filters } = query;
  const assigneeIds = await assigneesForView(auth, view);
  const now = new Date();
  const { ids, total } = await findTaskPage(
    { scope, viewerEmployeeId: auth.employee.id, assigneeIds, now, ...filters },
    { sort, order, limit, offset: (page - 1) * limit },
  );
  const tasks = await loadTasks(ids);
  return { items: tasks.map((task) => presentTaskRow(task, now)), meta: { page, limit, total } };
}

export async function getTask(auth, id) {
  await loadVisible(auth, id);
  return buildDetail(auth, id);
}

export async function getActivity(auth, id) {
  await loadVisible(auth, id);
  return findTaskActivity(id);
}

/** People the caller may choose as assignee, optionally limited to the members of one project. */
export async function getAssigneeOptions(auth, { projectId }) {
  const scope = await getEmployeeScope(auth);
  if (projectId && !(await isProjectVisible(scope, projectId)))
    throw new AppError(404, 'NOT_FOUND', 'Project not found.');
  const assignable = auth.permissions.has('tasks.assign')
    ? scope
    : { all: false, employeeIds: [Number(auth.employee.id)] };
  const rows = await findAssigneeOptions({ scope: assignable, projectId });
  return rows.map((row) => ({ ...row, id: Number(row.id) }));
}

/** Projects a task can be linked to: visible to the caller and not archived. */
export async function getProjectOptions(auth) {
  const scope = await getEmployeeScope(auth);
  const visible = visibleProjectsCondition(scope);
  const rows = await sequelize.query(
    `SELECT p.id, p.project_code AS projectCode, p.name FROM projects p
     WHERE p.archived_at IS NULL AND ${visible.sql} ORDER BY p.name ASC, p.id ASC LIMIT 500`,
    { replacements: visible.replacements, type: QueryTypes.SELECT },
  );
  return rows.map((row) => ({ ...row, id: Number(row.id) }));
}

// ---------- Creating and editing ----------

/** One validation path for both "New task" and "New task from a project" (TSK-002). */
export async function createTask(auth, input, req) {
  const assigneeId = Number(input.assigneeEmployeeId ?? auth.employee.id);
  if (assigneeId !== Number(auth.employee.id) && !auth.permissions.has('tasks.assign')) {
    throw forbidden('You can only assign tasks to yourself.');
  }
  assertDates(input.startOn, input.dueAt);
  const scope = await getEmployeeScope(auth);

  const id = await sequelize.transaction(async (transaction) => {
    const project = input.projectId ? await assertLinkableProject(scope, input.projectId, { transaction }) : null;
    const assignee = await assertAssignable(auth, scope, assigneeId, project?.id, { transaction });
    const task = await Task.create(
      {
        // Temporary unique number, replaced by TSK-<id> in the same transaction (D-29).
        taskNo: `tmp-${randomBytes(12).toString('hex')}`,
        projectId: project?.id ?? null,
        title: input.title,
        description: input.description ?? null,
        creatorUserId: auth.user.id,
        assigneeEmployeeId: assigneeId,
        status: 'TODO',
        priority: input.priority ?? 'MEDIUM',
        startOn: input.startOn ?? null,
        dueAt: input.dueAt ? new Date(input.dueAt) : null,
        estimatedMinutes: input.estimatedMinutes ?? null,
      },
      { transaction },
    );
    const taskNo = taskNumberFor(task.id);
    await Task.update({ taskNo }, { where: { id: task.id }, transaction });
    const assignment = await TaskAssignmentHistory.create(
      { taskId: task.id, fromEmployeeId: null, toEmployeeId: assigneeId, actorUserId: auth.user.id },
      { transaction },
    );
    await enqueueAssignment(task.id, assignment, auth, transaction);
    await audit(
      req,
      {
        action: 'TASK_CREATED',
        resourceId: task.id,
        newValue: {
          taskNo,
          title: task.title,
          assignee: assignee.displayName,
          project: projectLabel(project),
          priority: task.priority,
          dueAt: task.dueAt,
        },
      },
      transaction,
    );
    return task.id;
  });
  return buildDetail(auth, id);
}

const EDIT_FIELDS = ['title', 'description', 'priority', 'startOn', 'estimatedMinutes'];

export async function updateTask(auth, id, { rowVersion, ...input }, req) {
  const { task, scope } = await loadVisible(auth, id);
  const can = abilities(auth, task, scope);
  if (!can.update) throw isClosed(task.status) ? closedError() : forbidden('You cannot edit this task.');

  await sequelize.transaction(async (transaction) => {
    const current = await lockCurrent(id, rowVersion, transaction);
    const changes = {};
    const oldValue = {};
    const newValue = {};
    for (const field of EDIT_FIELDS) {
      if (input[field] !== undefined && input[field] !== current[field]) {
        changes[field] = input[field];
        oldValue[field] = current[field];
        newValue[field] = input[field];
      }
    }
    if (input.dueAt !== undefined) {
      const dueAt = input.dueAt ? new Date(input.dueAt) : null;
      if ((dueAt?.getTime() ?? null) !== (current.dueAt ? new Date(current.dueAt).getTime() : null)) {
        changes.dueAt = dueAt;
        oldValue.dueAt = current.dueAt;
        newValue.dueAt = dueAt;
      }
    }
    assertDates(changes.startOn ?? current.startOn, changes.dueAt === undefined ? current.dueAt : changes.dueAt);

    // Linking, moving or detaching the project (PRJ-004, AC-06) — recorded with readable names.
    const newProjectId = input.projectId === undefined ? undefined : (input.projectId ?? null);
    if (newProjectId !== undefined && Number(newProjectId ?? 0) !== Number(current.projectId ?? 0)) {
      const project = newProjectId ? await assertLinkableProject(scope, newProjectId, { transaction }) : null;
      if (project && !(await isProjectMember(project.id, current.assigneeEmployeeId, { transaction }))) {
        throw fieldError(
          'projectId',
          `${task.assignee.displayName} is not a member of this project. Add them to the project first.`,
        );
      }
      changes.projectId = project?.id ?? null;
      oldValue.project = projectLabel(task.project);
      newValue.project = projectLabel(project);
    }

    if (Object.keys(changes).length === 0) return;
    await saveVersioned(current, changes, transaction);
    await audit(req, { action: 'TASK_UPDATED', resourceId: id, oldValue, newValue }, transaction);
  });
  return buildDetail(auth, id);
}

/** Reassignment (matrix 3.3): writes task_assignment_history. The notification is sent from Stage 4 (D-35). */
export async function assignTask(auth, id, { assigneeEmployeeId, rowVersion }, req) {
  const { task, scope } = await loadVisible(auth, id);
  const can = abilities(auth, task, scope);
  if (!can.assign) throw isClosed(task.status) ? closedError() : forbidden('You cannot reassign this task.');
  if (Number(assigneeEmployeeId) === Number(task.assigneeEmployeeId)) {
    throw fieldError('assigneeEmployeeId', `The task is already assigned to ${task.assignee.displayName}.`);
  }

  await sequelize.transaction(async (transaction) => {
    const current = await lockCurrent(id, rowVersion, transaction);
    const assignee = await assertAssignable(auth, scope, assigneeEmployeeId, current.projectId, { transaction });
    await saveVersioned(current, { assigneeEmployeeId }, transaction);
    const assignment = await TaskAssignmentHistory.create(
      {
        taskId: id,
        fromEmployeeId: current.assigneeEmployeeId,
        toEmployeeId: assigneeEmployeeId,
        actorUserId: auth.user.id,
      },
      { transaction },
    );
    await enqueueAssignment(id, assignment, auth, transaction);
    await audit(
      req,
      {
        action: 'TASK_ASSIGNED',
        resourceId: id,
        oldValue: { assignee: task.assignee.displayName },
        newValue: { assignee: assignee.displayName },
      },
      transaction,
    );
  });
  return buildDetail(auth, id);
}

/** Status change following D-8. Every move is written to task_status_history with who, when and why. */
export async function transitionTask(auth, id, { toStatus, reason, rowVersion }, req) {
  const { task, scope } = await loadVisible(auth, id);
  if (!isKnownMove(task.status, toStatus)) {
    throw new AppError(
      409,
      'INVALID_TRANSITION',
      `A task that is "${STATUS_NAMES[task.status]}" cannot be moved to "${STATUS_NAMES[toStatus]}".`,
    );
  }
  if (!abilities(auth, task, scope).transitions.some((move) => move.to === toStatus)) {
    throw forbidden('You cannot make this status change.');
  }
  if (reasonRequired(task.status, toStatus) && !reason) {
    throw fieldError('reason', REASON_PROMPTS[toStatus] ?? 'Say why the task is reopened.');
  }

  await sequelize.transaction(async (transaction) => {
    const current = await lockCurrent(id, rowVersion, transaction);
    const changes = { status: toStatus };
    if (toStatus === 'COMPLETED') changes.completedAt = new Date();
    if (current.status === 'COMPLETED') changes.completedAt = null;
    await saveVersioned(current, changes, transaction);
    const move = await TaskStatusHistory.create(
      { taskId: id, fromStatus: current.status, toStatus, changedByUserId: auth.user.id, reason: reason ?? null },
      { transaction },
    );
    // Completed and reopened tasks notify the people involved (spec 5.2).
    const event = toStatus === 'COMPLETED' ? 'TASK_COMPLETED' : current.status === 'COMPLETED' ? 'TASK_REOPENED' : null;
    if (event) {
      await enqueueEvent(
        {
          eventType: event,
          aggregateType: 'task',
          aggregateId: id,
          eventKey: `${event}:${move.id}`,
          payload: { taskId: Number(id), actorUserId: Number(auth.user.id), reason: reason ?? null },
        },
        transaction,
      );
    }
    await audit(
      req,
      {
        action: 'TASK_STATUS_CHANGED',
        resourceId: id,
        oldValue: { status: current.status },
        newValue: { status: toStatus },
        reason: reason ?? null,
      },
      transaction,
    );
  });
  return buildDetail(auth, id);
}
