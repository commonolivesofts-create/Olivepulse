import { Op } from 'sequelize';
import { sequelize, Employee, Project, ProjectMember, Task } from '../../database/models/index.js';
import { CLOSED_STATUSES } from '../../database/models/tasks.js';
import { AppError } from '../../utils/AppError.js';
import { recordAudit } from '../../services/audit.service.js';
import { getEmployeeScope, isInScope } from '../../services/scope.service.js';
import { MANAGER_ROLES, getRoleCode } from '../employees/hierarchy.service.js';
import {
  findProjectPage,
  isProjectVisible,
  loadMembers,
  loadProject,
  loadProjects,
  membershipInfo,
  nextProjectCode,
  presentProjectDetail,
  presentProjectRow,
} from './projects.repository.js';

const notFound = () => new AppError(404, 'NOT_FOUND', 'Project not found.');
const fieldError = (field, message, status = 400) =>
  new AppError(
    status,
    status === 409 ? 'CONFLICT' : 'VALIDATION_ERROR',
    status === 409 ? 'This value is already in use.' : 'Some fields are not valid.',
    [{ field, message }],
  );
const isAdmin = (auth) => auth.role.code === 'ADMIN';
const isOwner = (auth, project) => Number(project.ownerEmployeeId) === Number(auth.employee.id);
const audit = (req, entry, transaction) =>
  recordAudit({ actorUserId: req.auth.user.id, requestId: req.id, resourceType: 'project', ...entry }, transaction);

/** What the viewer may do with this project (drives the buttons; the server checks again on every change). */
function abilities(auth, project) {
  const mine = isAdmin(auth) || isOwner(auth, project);
  const archived = project.archivedAt !== null;
  return {
    update: mine && !archived && auth.permissions.has('projects.update'),
    archive: mine && auth.permissions.has('projects.archive'),
    manageMembers: mine && !archived && auth.permissions.has('projects.manage_members'),
    changeOwner: isAdmin(auth) && !archived,
    changeCode: isAdmin(auth) && !archived,
  };
}

/** Loads a project the caller may see; otherwise 404 (no hint that it exists). */
async function loadVisible(auth, id, options) {
  const scope = await getEmployeeScope(auth);
  if (!(await isProjectVisible(scope, id))) throw notFound();
  const project = await loadProject(id, options);
  if (!project) throw notFound();
  return { project, scope };
}

/** Owner / Admin check for changes, plus "archived projects are read-only". */
function assertCanChange(auth, project, { allowArchived = false } = {}) {
  if (!isAdmin(auth) && !isOwner(auth, project)) {
    throw new AppError(403, 'FORBIDDEN', 'Only the project owner or an Admin can change this project.');
  }
  if (!allowArchived && project.archivedAt !== null) {
    throw new AppError(409, 'PROJECT_ARCHIVED', 'This project is archived. Restore it before making changes.');
  }
}

/** The owner must be an active Manager or Admin (decision D-25). */
async function assertValidOwner(employeeId, { transaction } = {}) {
  const employee = await Employee.findByPk(employeeId, { transaction });
  if (!employee) throw fieldError('ownerEmployeeId', 'Choose an existing employee.');
  if (employee.status !== 'ACTIVE') throw fieldError('ownerEmployeeId', 'This person is inactive.');
  if (!MANAGER_ROLES.includes(await getRoleCode(employee.id, { transaction }))) {
    throw fieldError('ownerEmployeeId', 'The owner must have the Manager or Admin role.');
  }
  return employee;
}

function assertDates(plannedStartOn, dueOn) {
  if (plannedStartOn && dueOn && plannedStartOn > dueOn) {
    throw fieldError('dueOn', 'The due date cannot be before the planned start.');
  }
}

async function buildDetail(auth, id) {
  const project = await loadProject(id);
  const [members, info] = await Promise.all([loadMembers(id), membershipInfo([Number(id)], auth.employee.id)]);
  return presentProjectDetail(project, { members, info: info.get(Number(id)), can: abilities(auth, project) });
}

// ---------- Reading ----------

export async function listProjects(auth, query) {
  const scope = await getEmployeeScope(auth);
  const { page, limit, sort, order, mine, ...filters } = query;
  const { ids, total } = await findProjectPage(
    { scope, ...filters, memberId: mine ? auth.employee.id : undefined },
    { sort, order, limit, offset: (page - 1) * limit },
  );
  const [projects, info] = await Promise.all([loadProjects(ids), membershipInfo(ids, auth.employee.id)]);
  return {
    items: projects.map((project) => presentProjectRow(project, info.get(Number(project.id)))),
    meta: { page, limit, total },
  };
}

export async function getProject(auth, id) {
  await loadVisible(auth, id);
  return buildDetail(auth, id);
}

export async function getNextCode() {
  return { nextProjectCode: await nextProjectCode() };
}

// ---------- Creating and editing ----------

export async function createProject(auth, input, req) {
  // Managers (if granted projects.create, D-4) always own what they create (D-25).
  const ownerId = isAdmin(auth) ? (input.ownerEmployeeId ?? auth.employee.id) : auth.employee.id;
  if (!isAdmin(auth) && input.ownerEmployeeId && Number(input.ownerEmployeeId) !== Number(auth.employee.id)) {
    throw new AppError(403, 'FORBIDDEN', 'Only an Admin can choose another owner.');
  }
  assertDates(input.plannedStartOn, input.dueOn);

  const id = await sequelize.transaction(async (transaction) => {
    const owner = await assertValidOwner(ownerId, { transaction });
    const projectCode = input.projectCode ?? (await nextProjectCode({ transaction }));
    if (await Project.findOne({ where: { projectCode }, transaction })) {
      throw fieldError('projectCode', 'This project code is already used.', 409);
    }
    const project = await Project.create(
      {
        projectCode,
        name: input.name,
        description: input.description ?? null,
        ownerEmployeeId: ownerId,
        status: input.status ?? 'PLANNED',
        priority: input.priority ?? 'MEDIUM',
        plannedStartOn: input.plannedStartOn ?? null,
        dueOn: input.dueOn ?? null,
      },
      { transaction },
    );
    // The owner is always a member, as Lead (D-25).
    await ProjectMember.create({ projectId: project.id, employeeId: ownerId, memberRole: 'LEAD' }, { transaction });
    await audit(
      req,
      {
        action: 'PROJECT_CREATED',
        resourceId: project.id,
        newValue: { projectCode, name: project.name, owner: owner.displayName, status: project.status },
      },
      transaction,
    );
    return project.id;
  });
  return buildDetail(auth, id);
}

const DETAIL_FIELDS = ['name', 'description', 'status', 'priority', 'plannedStartOn', 'dueOn'];

export async function updateProject(auth, id, input, req) {
  const { project } = await loadVisible(auth, id);
  assertCanChange(auth, project);
  if ((input.projectCode !== undefined || input.ownerEmployeeId !== undefined) && !isAdmin(auth)) {
    throw new AppError(403, 'FORBIDDEN', 'Only an Admin can change the project code or owner.');
  }

  const changes = {};
  for (const field of DETAIL_FIELDS) {
    if (input[field] !== undefined && input[field] !== project[field]) changes[field] = input[field];
  }
  if (input.projectCode !== undefined && input.projectCode !== project.projectCode) {
    changes.projectCode = input.projectCode;
  }
  const newOwnerId =
    input.ownerEmployeeId !== undefined && Number(input.ownerEmployeeId) !== Number(project.ownerEmployeeId)
      ? Number(input.ownerEmployeeId)
      : null;
  assertDates(changes.plannedStartOn ?? project.plannedStartOn, changes.dueOn ?? project.dueOn);

  if (Object.keys(changes).length === 0 && newOwnerId === null) return buildDetail(auth, id);

  await sequelize.transaction(async (transaction) => {
    if (changes.projectCode && (await Project.findOne({ where: { projectCode: changes.projectCode }, transaction }))) {
      throw fieldError('projectCode', 'This project code is already used.', 409);
    }
    if (Object.keys(changes).length > 0) {
      const oldValue = Object.fromEntries(Object.keys(changes).map((field) => [field, project[field]]));
      await Project.update(changes, { where: { id: project.id }, transaction });
      await audit(req, { action: 'PROJECT_UPDATED', resourceId: project.id, oldValue, newValue: changes }, transaction);
    }
    if (newOwnerId !== null) {
      const newOwner = await assertValidOwner(newOwnerId, { transaction });
      await Project.update({ ownerEmployeeId: newOwnerId }, { where: { id: project.id }, transaction });
      // The new owner becomes (or stays) a Lead member; the previous owner stays a member.
      const existing = await ProjectMember.findOne({
        where: { projectId: project.id, employeeId: newOwnerId },
        transaction,
      });
      if (existing) await existing.update({ memberRole: 'LEAD' }, { transaction });
      else
        await ProjectMember.create(
          { projectId: project.id, employeeId: newOwnerId, memberRole: 'LEAD' },
          { transaction },
        );
      await audit(
        req,
        {
          action: 'PROJECT_OWNER_CHANGED',
          resourceId: project.id,
          oldValue: { owner: project.owner?.displayName ?? null },
          newValue: { owner: newOwner.displayName },
        },
        transaction,
      );
    }
  });
  return buildDetail(auth, id);
}

/** Archive or restore (decision D-23). Archived projects are read-only; nothing is ever deleted (D-28). */
export async function setArchived(auth, id, archived, req) {
  const { project } = await loadVisible(auth, id);
  assertCanChange(auth, project, { allowArchived: true });
  if ((project.archivedAt !== null) === archived) return buildDetail(auth, id);

  await sequelize.transaction(async (transaction) => {
    await Project.update({ archivedAt: archived ? new Date() : null }, { where: { id: project.id }, transaction });
    await audit(
      req,
      { action: archived ? 'PROJECT_ARCHIVED' : 'PROJECT_RESTORED', resourceId: project.id },
      transaction,
    );
  });
  return buildDetail(auth, id);
}

// ---------- Members (PRJ-002) ----------

export async function addMember(auth, id, { employeeId, memberRole }, req) {
  const { project, scope } = await loadVisible(auth, id);
  assertCanChange(auth, project);

  const employee = await Employee.findByPk(employeeId);
  if (!employee || employee.status !== 'ACTIVE') throw fieldError('employeeId', 'Choose an active employee.');
  if (!isAdmin(auth) && !isInScope(scope, employeeId)) {
    throw fieldError('employeeId', 'You can only add people from your own team.');
  }
  if (await ProjectMember.findOne({ where: { projectId: project.id, employeeId } })) {
    throw fieldError('employeeId', `${employee.displayName} is already a member.`, 409);
  }

  await sequelize.transaction(async (transaction) => {
    await ProjectMember.create({ projectId: project.id, employeeId, memberRole }, { transaction });
    await audit(
      req,
      {
        action: 'PROJECT_MEMBER_ADDED',
        resourceId: project.id,
        newValue: { member: employee.displayName, employeeId: Number(employeeId), memberRole },
      },
      transaction,
    );
  });
  return buildDetail(auth, id);
}

async function loadMembership(project, employeeId) {
  const member = await ProjectMember.findOne({
    where: { projectId: project.id, employeeId },
    include: [{ model: Employee, as: 'employee', attributes: ['displayName'] }],
  });
  if (!member) throw new AppError(404, 'NOT_FOUND', 'This person is not a member of the project.');
  return member;
}

export async function changeMemberRole(auth, id, employeeId, memberRole, req) {
  const { project } = await loadVisible(auth, id);
  assertCanChange(auth, project);
  const member = await loadMembership(project, employeeId);
  if (Number(employeeId) === Number(project.ownerEmployeeId) && memberRole !== 'LEAD') {
    throw fieldError('memberRole', 'The owner is always a Lead.');
  }
  if (member.memberRole === memberRole) return buildDetail(auth, id);

  await sequelize.transaction(async (transaction) => {
    await ProjectMember.update({ memberRole }, { where: { projectId: project.id, employeeId }, transaction });
    await audit(
      req,
      {
        action: 'PROJECT_MEMBER_ROLE_CHANGED',
        resourceId: project.id,
        oldValue: { member: member.employee.displayName, memberRole: member.memberRole },
        newValue: { member: member.employee.displayName, memberRole },
      },
      transaction,
    );
  });
  return buildDetail(auth, id);
}

export async function removeMember(auth, id, employeeId, req) {
  const { project } = await loadVisible(auth, id);
  assertCanChange(auth, project);
  if (Number(employeeId) === Number(project.ownerEmployeeId)) {
    throw new AppError(400, 'CANNOT_REMOVE_OWNER', 'The owner cannot be removed. Choose a new owner first.');
  }
  const member = await loadMembership(project, employeeId);
  // D-42: an assignee must stay a member while they have open tasks in the project (D-33).
  const openTasks = await Task.count({
    where: { projectId: project.id, assigneeEmployeeId: employeeId, status: { [Op.notIn]: CLOSED_STATUSES } },
  });
  if (openTasks > 0) {
    throw new AppError(
      409,
      'MEMBER_HAS_OPEN_TASKS',
      `${member.employee.displayName} still has ${openTasks} open ${openTasks === 1 ? 'task' : 'tasks'} in this project. Reassign them or move them out of the project first.`,
    );
  }

  await sequelize.transaction(async (transaction) => {
    await ProjectMember.destroy({ where: { projectId: project.id, employeeId }, transaction });
    await audit(
      req,
      {
        action: 'PROJECT_MEMBER_REMOVED',
        resourceId: project.id,
        oldValue: {
          member: member.employee.displayName,
          employeeId: Number(employeeId),
          memberRole: member.memberRole,
        },
      },
      transaction,
    );
  });
  return buildDetail(auth, id);
}
