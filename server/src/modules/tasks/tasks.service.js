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
import { getTaskScope, getSelfAndDescendantIds, isTaskPerson } from '../../services/scope.service.js';
import { isProjectLead, isProjectVisible, visibleProjectsCondition } from '../projects/projects.repository.js';
import { addMemberForTask } from '../projects/projects.service.js';
import {
  findAssigneeOptions,
  findTaskCopies,
  findTaskActivity,
  findTaskPage,
  isClosed,
  isProjectMember,
  isTaskVisible,
  latestBlockReason,
  latestReason,
  loadTask,
  loadTasks,
  lockTask,
  presentTaskDetail,
  presentTaskRow,
  projectLabel,
  taskNumberFor,
} from './tasks.repository.js';
import { allowedMoves, isKnownMove, reasonRequired } from './tasks.workflow.js';
import { approvalOffered, approverOptions, checkedApprover } from './tasks.approval.js';

const STATUS_NAMES = {
  TODO: 'To do',
  IN_PROGRESS: 'In progress',
  BLOCKED: 'Blocked',
  IN_REVIEW: 'In review',
  COMPLETED: 'Completed',
  CANCELLED: 'Cancelled',
  PENDING_APPROVAL: 'Waiting for approval',
  REJECTED: 'Rejected',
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

/** "A task is waiting for your approval" for the approver (D-126); `round` makes each request its own event. */
function enqueueApprovalRequest(taskId, round, auth, transaction) {
  return enqueueEvent(
    {
      eventType: 'TASK_APPROVAL_REQUESTED',
      aggregateType: 'task',
      aggregateId: taskId,
      eventKey: `TASK_APPROVAL_REQUESTED:${round}`,
      payload: { taskId: Number(taskId), actorUserId: Number(auth.user.id) },
    },
    transaction,
  );
}

/**
 * How the viewer relates to the task (decision D-8 / D-37). "manager" means the assignee is one of
 * their direct or indirect reports — never themselves, so nobody approves their own work as "manager".
 * A Lead of the task's project counts as its creator (D-97): they may edit, reassign, cancel, approve and reopen.
 */
function relationTo(auth, task, scope, lead = false) {
  const assignee = Number(task.assigneeEmployeeId) === Number(auth.employee.id);
  return {
    admin: isAdmin(auth),
    assignee,
    lead,
    creator: lead || Number(task.creatorUserId) === Number(auth.user.id),
    manager:
      auth.role.dataScope === 'SELF_AND_DESCENDANTS' &&
      !assignee &&
      scope.employeeIds.includes(Number(task.assigneeEmployeeId)),
  };
}

/** True for a task that needed approval and never got it (waiting, rejected, or withdrawn before approval). */
const neverApproved = (task) => Boolean(task.approverEmployeeId) && !task.approvedAt;

/** What the viewer may do with this task (drives the buttons; the server checks again on every change). */
function abilities(auth, task, scope, lead = false) {
  const relation = relationTo(auth, task, scope, lead);
  const related = relation.admin || relation.assignee || relation.creator || relation.manager;
  const open = !isClosed(task.status);
  const waiting = task.status === 'PENDING_APPROVAL';
  const ownCreation = Number(task.creatorUserId) === Number(auth.user.id);
  // Employees may assign to themselves only (matrix 3.3), so "reassign" means nothing if it is already theirs —
  // unless they lead the task's project, then they may give it to anyone (D-93).
  const selfOnly = !relation.admin && !relation.lead && auth.role.dataScope === 'SELF';
  // D-124: a rejected task stays editable for its creator, to change it and send it again.
  const editable = open || (task.status === 'REJECTED' && ownCreation);
  // A task withdrawn before approval is sent again (with an approver), never just restored to To do.
  const moves = allowedMoves(task.status, relation).filter(
    (to) => !(task.status === 'CANCELLED' && to === 'TODO' && neverApproved(task)),
  );
  return {
    update: related && editable && auth.permissions.has('tasks.update'),
    // Nobody reassigns a task that waits for approval: the approval is about this person doing it.
    assign: related && open && !waiting && auth.permissions.has('tasks.assign') && !(selfOnly && relation.assignee),
    // D-109: files — whoever may edit the task (the Lead included), while it is open.
    attach: related && open && auth.permissions.has('tasks.attach'),
    transitions: auth.permissions.has('tasks.transition')
      ? moves.map((to) => ({ to, reasonRequired: reasonRequired(task.status, to) }))
      : [],
    // D-121: the person chosen in "Assigned by", or any Admin standing in.
    approve: waiting && (relation.admin || Number(task.approverEmployeeId) === Number(auth.employee.id)),
    // D-122, D-124: the creator changes the approver while it waits, or sends a rejected / withdrawn task again.
    changeApprover: waiting && ownCreation,
    resubmit:
      ownCreation &&
      neverApproved(task) &&
      ['REJECTED', 'CANCELLED'].includes(task.status) &&
      auth.permissions.has('tasks.create'),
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

/** True when the viewer leads the task's project and that project is not archived (D-93). */
async function leadsProjectOf(auth, task) {
  if (!task.projectId || !task.project || task.project.archivedAt !== null) return false;
  return isProjectLead(task.projectId, auth.employee.id);
}

/** Loads a task the caller may see; otherwise 404 (no hint that it exists). */
export async function loadVisible(auth, id) {
  const scope = await getTaskScope(auth);
  if (!(await isTaskVisible(scope, auth.employee.id, id))) throw notFound();
  const task = await loadTask(id);
  if (!task) throw notFound();
  return { task, scope, lead: await leadsProjectOf(auth, task) };
}

/** What the viewer may do with a task they can see (also used by the attachments service). */
export async function taskAbilities(auth, id) {
  const { task, scope, lead } = await loadVisible(auth, id);
  return { task, can: abilities(auth, task, scope, lead) };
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
 * Employee → self only — except that a Lead of the task's project may give it to any active employee (D-93).
 * The assignee must be active and, for a project task, a member of that project (D-33). When a Lead or an Admin
 * gives it to someone outside the project, that person is added as a Member in the same transaction (D-95).
 * @param {{ transaction: object, lead?: boolean, project?: object|null, req: object }} options
 * @returns {Promise<{ employee: object, addedToProject: boolean }>}
 */
async function assertAssignable(
  auth,
  scope,
  employeeId,
  { transaction, lead = false, project = null, req, field = 'assigneeEmployeeId' },
) {
  const employee = await Employee.findByPk(employeeId, { transaction });
  if (!employee) throw fieldError(field, 'Choose an existing employee.');
  if (!isAdmin(auth) && !lead && !scope.employeeIds.includes(Number(employeeId))) {
    const rule =
      auth.role.dataScope === 'SELF'
        ? 'You can only assign tasks to yourself.'
        : 'You can only assign tasks to yourself or people in your team.';
    // With several people the message says who (D-115); one person is the one just chosen.
    throw forbidden(field === 'assigneeEmployeeIds' ? `${employee.displayName}: ${rule}` : rule);
  }
  if (employee.status !== 'ACTIVE') throw fieldError(field, `${employee.displayName} is inactive.`);
  if (!(await isTaskPerson(employee.id, { transaction }))) {
    throw fieldError(field, `${employee.displayName} does not work in Task Operations.`);
  }
  if (!project || (await isProjectMember(project.id, employeeId, { transaction }))) {
    return { employee, addedToProject: false };
  }
  if (!isAdmin(auth) && !lead) {
    throw fieldError(field, `${employee.displayName} is not a member of this project. Add them to the project first.`);
  }
  await addMemberForTask({ req, project, employee }, transaction);
  return { employee, addedToProject: true };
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
  const [task, scope] = await Promise.all([loadTask(id), getTaskScope(auth)]);
  const [blockedReason, rejectedReason, lead, copies] = await Promise.all([
    task.status === 'BLOCKED' ? latestBlockReason(id) : null,
    task.status === 'REJECTED' ? latestReason(id, 'REJECTED') : null,
    leadsProjectOf(auth, task),
    findTaskCopies(scope, auth.employee.id, task),
  ]);
  return presentTaskDetail(task, { blockedReason, rejectedReason, copies, can: abilities(auth, task, scope, lead) });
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
  const scope = await getTaskScope(auth);
  const { page, limit, sort, order, view, ...filters } = query;
  const assigneeIds = await assigneesForView(auth, view);
  // D-127: "Waiting for my approval".
  const waitingFor = view === 'approvals' ? Number(auth.employee.id) : undefined;
  const now = new Date();
  const { ids, total } = await findTaskPage(
    { scope, viewerEmployeeId: auth.employee.id, assigneeIds, waitingFor, now, ...filters },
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

/**
 * People the caller may choose as assignee. For a project task, the project's members come first
 * (group "MEMBER"); a Lead of the project (D-93) or an Admin also gets every other active employee (group "OTHER",
 * `addsToProject`: choosing them adds them to the project, D-95). Without a project: the matrix (3.3), no groups.
 */
export async function getAssigneeOptions(auth, { projectId }) {
  const scope = await getTaskScope(auth);
  const assignable = auth.permissions.has('tasks.assign')
    ? scope
    : { all: false, employeeIds: [Number(auth.employee.id)] };
  const present = (rows, group) =>
    rows.map((row) => ({ ...row, id: Number(row.id), group, addsToProject: group === 'OTHER' }));
  if (!projectId) return present(await findAssigneeOptions({ scope: assignable }), null);

  if (!(await isProjectVisible(scope, projectId))) throw new AppError(404, 'NOT_FOUND', 'Project not found.');
  const project = await Project.findByPk(projectId, { attributes: ['id', 'archivedAt'] });
  const anyone =
    auth.permissions.has('tasks.assign') &&
    project.archivedAt === null &&
    (isAdmin(auth) || (await isProjectLead(projectId, auth.employee.id)));
  const all = { all: true, employeeIds: [] };
  const members = await findAssigneeOptions({ scope: anyone ? all : assignable, projectId });
  if (!anyone) return present(members, 'MEMBER');
  const others = await findAssigneeOptions({ scope: all, notMemberOf: projectId });
  return [...present(members, 'MEMBER'), ...present(others, 'OTHER')];
}

/**
 * "Assigned by" for the New task form (D-119, D-120, D-132): whether the caller may ask for approval (for this project,
 * if one is chosen) and whom they may choose. "Self" (no approval) is always possible and is the default.
 */
export async function getApproverOptions(auth, { projectId }) {
  let lead = false;
  if (projectId) {
    const scope = await getTaskScope(auth);
    if (!(await isProjectVisible(scope, projectId))) throw new AppError(404, 'NOT_FOUND', 'Project not found.');
    lead = await isProjectLead(projectId, auth.employee.id);
  }
  const available = await approvalOffered(auth, { lead });
  return { available, options: available ? await approverOptions(auth, { projectId }) : [] };
}

/** Projects a task can be linked to: visible to the caller and not archived. */
export async function getProjectOptions(auth) {
  const scope = await getTaskScope(auth);
  const visible = visibleProjectsCondition(scope);
  const rows = await sequelize.query(
    `SELECT p.id, p.project_code AS projectCode, p.name FROM projects p
     WHERE p.archived_at IS NULL AND ${visible.sql} ORDER BY p.name ASC, p.id ASC LIMIT 500`,
    { replacements: visible.replacements, type: QueryTypes.SELECT },
  );
  return rows.map((row) => ({ ...row, id: Number(row.id) }));
}

// ---------- Creating and editing ----------

/**
 * One validation path for both "New task" and "New task from a project" (TSK-002). Several people
 * (`assigneeEmployeeIds`, D-115): one task each, created together or not at all — every person passes the same checks
 * as a single assignee — and linked by `group_task_id` (the first copy's id). Each copy then lives on its own (D-116).
 * @returns {Promise<object>} the first task, with `copies` (every task created) and `addedToProject` (names)
 */
export async function createTask(auth, input, req) {
  const several = Array.isArray(input.assigneeEmployeeIds);
  const assigneeIds = several
    ? [...new Set(input.assigneeEmployeeIds.map(Number))]
    : [Number(input.assigneeEmployeeId ?? auth.employee.id)];
  if (assigneeIds.some((id) => id !== Number(auth.employee.id)) && !auth.permissions.has('tasks.assign')) {
    throw forbidden('You can only assign tasks to yourself.');
  }
  assertDates(input.startOn, input.dueAt);
  const scope = await getTaskScope(auth);
  const field = several ? 'assigneeEmployeeIds' : 'assigneeEmployeeId';

  const addedToProject = [];
  const created = await sequelize.transaction(async (transaction) => {
    const project = input.projectId ? await assertLinkableProject(scope, input.projectId, { transaction }) : null;
    const lead = project ? await isProjectLead(project.id, auth.employee.id, { transaction }) : false;
    // Everyone is checked before anything is created (members are added inside this transaction).
    const assignees = [];
    for (const assigneeId of assigneeIds) {
      const checked = await assertAssignable(auth, scope, assigneeId, { transaction, lead, project, req, field });
      assignees.push(checked.employee);
      if (checked.addedToProject) addedToProject.push(checked.employee.displayName);
    }
    // D-119, D-132: an Employee's task waits only if they chose someone in "Assigned by" (D-120). "Self" (no
    // approverEmployeeId) is an ordinary To do task, as before approval existed.
    const asked = input.approverEmployeeId && (await approvalOffered(auth, { lead, transaction }));
    const approver = asked
      ? await checkedApprover(auth, input.approverEmployeeId, { projectId: project?.id, transaction })
      : null;
    if (asked && !approver) {
      throw fieldError('approverEmployeeId', 'Choose one of your managers or a Lead of the project.');
    }

    const tasks = [];
    for (const assignee of assignees) {
      const task = await Task.create(
        {
          // Temporary unique number, replaced by TSK-<id> in the same transaction (D-29).
          taskNo: `tmp-${randomBytes(12).toString('hex')}`,
          projectId: project?.id ?? null,
          title: input.title,
          description: input.description ?? null,
          creatorUserId: auth.user.id,
          assigneeEmployeeId: assignee.id,
          status: approver ? 'PENDING_APPROVAL' : 'TODO',
          approverEmployeeId: approver?.id ?? null,
          priority: input.priority ?? 'MEDIUM',
          startOn: input.startOn ?? null,
          dueAt: input.dueAt ? new Date(input.dueAt) : null,
          estimatedMinutes: input.estimatedMinutes ?? null,
        },
        { transaction },
      );
      const groupTaskId = assignees.length > 1 ? (tasks[0]?.id ?? task.id) : null;
      const taskNo = taskNumberFor(task.id);
      await Task.update({ taskNo, groupTaskId }, { where: { id: task.id }, transaction });
      if (approver) {
        // Not assigned yet: the assignment (history, reports, "new task" notice) starts when it is approved (D-125).
        await enqueueApprovalRequest(task.id, `${task.id}:created`, auth, transaction);
      } else {
        const assignment = await TaskAssignmentHistory.create(
          { taskId: task.id, fromEmployeeId: null, toEmployeeId: assignee.id, actorUserId: auth.user.id },
          { transaction },
        );
        // Every person gets their own "new task" notification (D-118).
        await enqueueAssignment(task.id, assignment, auth, transaction);
      }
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
            ...(groupTaskId ? { copies: assignees.length, firstCopy: taskNumberFor(groupTaskId) } : {}),
            ...(approver ? { status: 'PENDING_APPROVAL', approver: approver.displayName } : {}),
          },
        },
        transaction,
      );
      tasks.push({ id: task.id, taskNo, assignee });
    }
    return tasks;
  });
  const copies = created.map(({ id, taskNo, assignee }) => ({
    id: Number(id),
    taskNo,
    assignee: { id: Number(assignee.id), displayName: assignee.displayName },
  }));
  return { ...(await buildDetail(auth, created[0].id)), copies, addedToProject };
}

const EDIT_FIELDS = ['title', 'description', 'priority', 'startOn', 'estimatedMinutes'];

export async function updateTask(auth, id, { rowVersion, ...input }, req) {
  const { task, scope, lead } = await loadVisible(auth, id);
  const can = abilities(auth, task, scope, lead);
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

    // D-122: while the task waits, its creator may choose someone else to approve it; that person is asked.
    let newApprover = null;
    if (
      input.approverEmployeeId !== undefined &&
      Number(input.approverEmployeeId) !== Number(current.approverEmployeeId ?? 0)
    ) {
      if (!can.changeApprover) {
        throw fieldError('approverEmployeeId', 'Only the creator of a task waiting for approval can change this.');
      }
      const projectId = changes.projectId === undefined ? current.projectId : changes.projectId;
      newApprover = await checkedApprover(auth, input.approverEmployeeId, { projectId, transaction });
      if (!newApprover) throw fieldError('approverEmployeeId', 'Choose one of your managers or a Lead of the project.');
      changes.approverEmployeeId = newApprover.id;
      oldValue.approver = task.approver?.displayName ?? null;
      newValue.approver = newApprover.displayName;
    }

    if (Object.keys(changes).length === 0) return;
    await saveVersioned(current, changes, transaction);
    if (newApprover) await enqueueApprovalRequest(id, `${id}:v${Number(current.rowVersion) + 1}`, auth, transaction);
    await audit(req, { action: 'TASK_UPDATED', resourceId: id, oldValue, newValue }, transaction);
  });
  return buildDetail(auth, id);
}

/** Reassignment (matrix 3.3): writes task_assignment_history. The notification is sent from Stage 4 (D-35). */
export async function assignTask(auth, id, { assigneeEmployeeId, rowVersion }, req) {
  const { task, scope, lead } = await loadVisible(auth, id);
  const can = abilities(auth, task, scope, lead);
  if (!can.assign) throw isClosed(task.status) ? closedError() : forbidden('You cannot reassign this task.');
  if (Number(assigneeEmployeeId) === Number(task.assigneeEmployeeId)) {
    throw fieldError('assigneeEmployeeId', `The task is already assigned to ${task.assignee.displayName}.`);
  }

  let addedToProject = false;
  await sequelize.transaction(async (transaction) => {
    const current = await lockCurrent(id, rowVersion, transaction);
    const project = current.projectId ? await Project.findByPk(current.projectId, { transaction }) : null;
    const checked = await assertAssignable(auth, scope, assigneeEmployeeId, { transaction, lead, project, req });
    const assignee = checked.employee;
    addedToProject = checked.addedToProject;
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
  return { ...(await buildDetail(auth, id)), addedToProject };
}

/** Status change following D-8. Every move is written to task_status_history with who, when and why. */
export async function transitionTask(auth, id, { toStatus, reason, rowVersion }, req) {
  const { task, scope, lead } = await loadVisible(auth, id);
  if (!isKnownMove(task.status, toStatus)) {
    throw new AppError(
      409,
      'INVALID_TRANSITION',
      `A task that is "${STATUS_NAMES[task.status]}" cannot be moved to "${STATUS_NAMES[toStatus]}".`,
    );
  }
  if (!abilities(auth, task, scope, lead).transitions.some((move) => move.to === toStatus)) {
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

// ---------- Approval (D-119 … D-124) ----------

const notWaitingError = () => new AppError(409, 'NOT_WAITING', 'This task is not waiting for approval any more.');

/** Loads a task waiting for approval that the caller may approve or reject (D-121). */
async function loadForDecision(auth, id) {
  const { task, scope, lead } = await loadVisible(auth, id);
  if (task.status !== 'PENDING_APPROVAL') throw notWaitingError();
  if (!abilities(auth, task, scope, lead).approve) {
    throw forbidden('Only the person chosen in “Assigned by” or an Admin can decide on this task.');
  }
  return task;
}

/** One status move, written to task_status_history like every other (D-125: reports read the approval from it). */
function recordMove(id, fromStatus, toStatus, auth, reason, transaction) {
  return TaskStatusHistory.create(
    { taskId: id, fromStatus, toStatus, changedByUserId: auth.user.id, reason: reason ?? null },
    { transaction },
  );
}

function enqueueTaskEvent(eventType, id, move, auth, transaction, extra = {}) {
  return enqueueEvent(
    {
      eventType,
      aggregateType: 'task',
      aggregateId: id,
      eventKey: `${eventType}:${move.id}`,
      payload: { taskId: Number(id), actorUserId: Number(auth.user.id), ...extra },
    },
    transaction,
  );
}

/**
 * Approving (D-123): the task moves to To do and is assigned from now on — the assignment history starts here, so
 * the reports count it from the approval (D-125). The employee is told.
 */
export async function approveTask(auth, id, { rowVersion }, req) {
  const task = await loadForDecision(auth, id);
  await sequelize.transaction(async (transaction) => {
    const current = await lockCurrent(id, rowVersion, transaction);
    if (current.status !== 'PENDING_APPROVAL') throw notWaitingError();
    await saveVersioned(
      current,
      { status: 'TODO', approvedAt: new Date(), approvedByUserId: auth.user.id },
      transaction,
    );
    const move = await recordMove(id, 'PENDING_APPROVAL', 'TODO', auth, null, transaction);
    await TaskAssignmentHistory.create(
      { taskId: id, fromEmployeeId: null, toEmployeeId: current.assigneeEmployeeId, actorUserId: auth.user.id },
      { transaction },
    );
    await enqueueTaskEvent('TASK_APPROVED', id, move, auth, transaction);
    await audit(
      req,
      {
        action: 'TASK_APPROVED',
        resourceId: id,
        oldValue: { status: 'PENDING_APPROVAL' },
        newValue: { status: 'TODO', approver: task.approver?.displayName ?? null },
      },
      transaction,
    );
  });
  return buildDetail(auth, id);
}

/** Rejecting (D-124): needs a reason; the task becomes read-only and the employee is told why. */
export async function rejectTask(auth, id, { reason, rowVersion }, req) {
  await loadForDecision(auth, id);
  await sequelize.transaction(async (transaction) => {
    const current = await lockCurrent(id, rowVersion, transaction);
    if (current.status !== 'PENDING_APPROVAL') throw notWaitingError();
    await saveVersioned(current, { status: 'REJECTED' }, transaction);
    const move = await recordMove(id, 'PENDING_APPROVAL', 'REJECTED', auth, reason, transaction);
    await enqueueTaskEvent('TASK_REJECTED', id, move, auth, transaction, { reason });
    await audit(
      req,
      {
        action: 'TASK_REJECTED',
        resourceId: id,
        oldValue: { status: 'PENDING_APPROVAL' },
        newValue: { status: 'REJECTED' },
        reason,
      },
      transaction,
    );
  });
  return buildDetail(auth, id);
}

/**
 * Sending again (D-124): the creator sends a rejected task — or one they withdrew before it was approved — to the
 * same or another approver; it waits again. The history keeps every round.
 */
export async function resubmitTask(auth, id, { approverEmployeeId, rowVersion }, req) {
  const { task, scope, lead } = await loadVisible(auth, id);
  if (!abilities(auth, task, scope, lead).resubmit) {
    throw forbidden('Only the creator can send a rejected or withdrawn task again.');
  }
  await sequelize.transaction(async (transaction) => {
    const current = await lockCurrent(id, rowVersion, transaction);
    const approver = await checkedApprover(auth, approverEmployeeId, { projectId: current.projectId, transaction });
    if (!approver) throw fieldError('approverEmployeeId', 'Choose one of your managers or a Lead of the project.');
    await saveVersioned(current, { status: 'PENDING_APPROVAL', approverEmployeeId: approver.id }, transaction);
    const move = await recordMove(id, current.status, 'PENDING_APPROVAL', auth, null, transaction);
    await enqueueApprovalRequest(id, `${id}:${move.id}`, auth, transaction);
    await audit(
      req,
      {
        action: 'TASK_RESUBMITTED',
        resourceId: id,
        oldValue: { status: current.status, approver: task.approver?.displayName ?? null },
        newValue: { status: 'PENDING_APPROVAL', approver: approver.displayName },
      },
      transaction,
    );
  });
  return buildDetail(auth, id);
}
