import { randomUUID } from 'node:crypto';
import { Op } from 'sequelize';
import { sequelize, Employee, Project, ProjectMember, Task } from '../../database/models/index.js';
import { CLOSED_STATUSES } from '../../database/models/tasks.js';
import { AppError } from '../../utils/AppError.js';
import { recordAudit } from '../../services/audit.service.js';
import { enqueueEvent } from '../../services/outbox.service.js';
import { getTaskScope, isInScope, isTaskPerson } from '../../services/scope.service.js';
import { MANAGER_ROLES, getRoleCode } from '../employees/hierarchy.service.js';
import {
  findActiveEmployees,
  findMemberCandidates,
  findProjectPage,
  isProjectLead,
  isProjectVisible,
  loadMembers,
  loadProject,
  loadProjects,
  memberRoleOf,
  membershipInfo,
  nextProjectCode,
  presentProjectDetail,
  presentProjectRow,
  subProjectCounts,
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
const MAX_SUB_PROJECT_LEADS = 20;

/** "You are now a Lead of this project" for the person (D-102). Sent by the worker after the change is saved. */
export function enqueueLeadAssigned(projectId, employeeId, auth, transaction) {
  return enqueueEvent(
    {
      eventType: 'PROJECT_LEAD_ASSIGNED',
      aggregateType: 'project',
      aggregateId: projectId,
      eventKey: `PROJECT_LEAD_ASSIGNED:${projectId}:${employeeId}:${randomUUID()}`,
      payload: { projectId: Number(projectId), employeeId: Number(employeeId), actorUserId: Number(auth.user.id) },
    },
    transaction,
  );
}

/**
 * How the viewer relates to the project: their own role in it, and whether they lead its parent (a parent's Leads
 * manage its sub-projects, D-99 / D-100).
 */
async function relationTo(auth, project) {
  const [myRole, parentLead] = await Promise.all([
    memberRoleOf(project.id, auth.employee.id),
    project.parentProjectId ? isProjectLead(project.parentProjectId, auth.employee.id) : false,
  ]);
  return { myRole, lead: myRole === 'LEAD', parentLead };
}

/**
 * Who may change the project: Admins, the owner, and for a sub-project the Leads of its parent (D-99).
 * Making someone a Lead gives them power over the project's tasks (D-93), so only Admins may do it — and the Leads
 * of the parent for a sub-project (D-94).
 */
const canManage = (auth, project, relation) => isAdmin(auth) || isOwner(auth, project) || relation.parentLead;
const canMakeLead = (auth, relation) => isAdmin(auth) || relation.parentLead;

/** What the viewer may do with this project (drives the buttons; the server checks again on every change). */
function abilities(auth, project, relation) {
  const mine = canManage(auth, project, relation);
  const archived = project.archivedAt !== null;
  return {
    update: mine && !archived && auth.permissions.has('projects.update'),
    archive: mine && auth.permissions.has('projects.archive'),
    manageMembers: mine && !archived && auth.permissions.has('projects.manage_members'),
    makeLead: canMakeLead(auth, relation) && !archived && auth.permissions.has('projects.manage_members'),
    changeOwner: isAdmin(auth) && !archived,
    changeCode: isAdmin(auth) && !archived,
    // D-98: one level only; the Leads, the owner and Admins.
    createSubProject:
      !archived && !project.parentProjectId && (isAdmin(auth) || isOwner(auth, project) || relation.lead),
    // D-93: a Lead may give this project's tasks to anyone.
    assignAnyone: !archived && (isAdmin(auth) || relation.lead),
  };
}

/** Loads a project the caller may see; otherwise 404 (no hint that it exists). */
async function loadVisible(auth, id, options) {
  const scope = await getTaskScope(auth);
  if (!(await isProjectVisible(scope, id))) throw notFound();
  const project = await loadProject(id, options);
  if (!project) throw notFound();
  return { project, scope, relation: await relationTo(auth, project) };
}

/** Owner / Admin / parent Lead check for changes, plus "archived projects are read-only". */
function assertCanChange(auth, project, relation, { allowArchived = false } = {}) {
  if (!canManage(auth, project, relation)) {
    throw new AppError(403, 'FORBIDDEN', 'Only the project owner or an Admin can change this project.');
  }
  if (!allowArchived && project.archivedAt !== null) {
    throw new AppError(409, 'PROJECT_ARCHIVED', 'This project is archived. Restore it before making changes.');
  }
}

/** The owner must be an active Manager or Admin (decision D-25). */
async function assertValidOwner(employeeId, { transaction, field = 'ownerEmployeeId' } = {}) {
  const employee = await Employee.findByPk(employeeId, { transaction });
  if (!employee) throw fieldError(field, 'Choose an existing employee.');
  if (employee.status !== 'ACTIVE') throw fieldError(field, 'This person is inactive.');
  if (!(await isTaskPerson(employee.id, { transaction })))
    throw fieldError(field, 'This person does not work in Task Operations.');
  if (!MANAGER_ROLES.includes(await getRoleCode(employee.id, { transaction }))) {
    throw fieldError(field, 'The owner must have the Manager or Admin role.');
  }
  return employee;
}

function assertDates(plannedStartOn, dueOn) {
  if (plannedStartOn && dueOn && plannedStartOn > dueOn) {
    throw fieldError('dueOn', 'The due date cannot be before the planned start.');
  }
}

/** The sub-projects of a project that the viewer may see, by name. */
async function visibleSubProjects(scope, auth, projectId) {
  const { ids } = await findProjectPage(
    { scope, parentId: projectId, archived: 'all' },
    { sort: 'name', order: 'asc', limit: 100, offset: 0 },
  );
  const [projects, info] = await Promise.all([loadProjects(ids), membershipInfo(ids, auth.employee.id)]);
  return projects.map((project) => presentProjectRow(project, info.get(Number(project.id))));
}

async function buildDetail(auth, id) {
  const [project, scope] = await Promise.all([loadProject(id), getTaskScope(auth)]);
  const [members, info, relation, subProjects] = await Promise.all([
    loadMembers(id),
    membershipInfo([Number(id)], auth.employee.id),
    relationTo(auth, project),
    project.parentProjectId ? [] : visibleSubProjects(scope, auth, id),
  ]);
  return presentProjectDetail(project, {
    members,
    info: info.get(Number(id)),
    can: abilities(auth, project, relation),
    subProjects,
  });
}

// ---------- Reading ----------

export async function listProjects(auth, query) {
  const scope = await getTaskScope(auth);
  const { page, limit, sort, order, mine, ...filters } = query;
  const { ids, total } = await findProjectPage(
    { scope, ...filters, memberId: mine ? auth.employee.id : undefined },
    { sort, order, limit, offset: (page - 1) * limit },
  );
  const [projects, info, counts] = await Promise.all([
    loadProjects(ids),
    membershipInfo(ids, auth.employee.id),
    subProjectCounts(ids),
  ]);
  return {
    items: projects.map((project) =>
      presentProjectRow(project, info.get(Number(project.id)), counts.get(Number(project.id)) ?? 0),
    ),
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

/** Creates the project row, its Lead members and the audit record (shared by projects and sub-projects). */
async function insertProject({ auth, req, input, ownerId, owner, parent = null, extraLeadIds = [] }, transaction) {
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
      parentProjectId: parent?.id ?? null,
    },
    { transaction },
  );
  // The owner is always a member, as Lead (D-25); a sub-project's chosen people are Leads too (D-99).
  const leadIds = [...new Set([Number(ownerId), ...extraLeadIds.map(Number)])];
  for (const employeeId of leadIds) {
    await ProjectMember.create({ projectId: project.id, employeeId, memberRole: 'LEAD' }, { transaction });
    await enqueueLeadAssigned(project.id, employeeId, auth, transaction);
  }
  await audit(
    req,
    {
      action: 'PROJECT_CREATED',
      resourceId: project.id,
      newValue: {
        projectCode,
        name: project.name,
        owner: owner.displayName,
        status: project.status,
        ...(parent ? { parent: `${parent.projectCode} · ${parent.name}`, leads: leadIds.length } : {}),
      },
    },
    transaction,
  );
  return project.id;
}

export async function createProject(auth, input, req) {
  // Managers (if granted projects.create, D-4) always own what they create (D-25).
  const ownerId = isAdmin(auth) ? (input.ownerEmployeeId ?? auth.employee.id) : auth.employee.id;
  if (!isAdmin(auth) && input.ownerEmployeeId && Number(input.ownerEmployeeId) !== Number(auth.employee.id)) {
    throw new AppError(403, 'FORBIDDEN', 'Only an Admin can choose another owner.');
  }
  assertDates(input.plannedStartOn, input.dueOn);

  const id = await sequelize.transaction(async (transaction) => {
    const owner = await assertValidOwner(ownerId, { transaction });
    return insertProject({ auth, req, input, ownerId, owner }, transaction);
  });
  return buildDetail(auth, id);
}

/**
 * A sub-project (D-98, D-99): one level below a project that is not archived, created by the parent's Leads, its
 * owner or an Admin. The chosen people (any active employees) and the creator become its Leads; its owner is the
 * parent's owner. Each new Lead gets a notification (D-102).
 */
export async function createSubProject(auth, parentId, { leadEmployeeIds, ...input }, req) {
  const { project: parent, relation } = await loadVisible(auth, parentId);
  if (!abilities(auth, parent, relation).createSubProject) {
    if (parent.parentProjectId) {
      throw new AppError(400, 'SUB_PROJECT_DEPTH', 'A sub-project cannot have its own sub-projects.');
    }
    if (parent.archivedAt !== null) {
      throw new AppError(409, 'PROJECT_ARCHIVED', 'This project is archived. Restore it before making changes.');
    }
    throw new AppError(
      403,
      'FORBIDDEN',
      'Only a Lead or the owner of this project, or an Admin, can add sub-projects.',
    );
  }
  if (input.projectCode !== undefined && !isAdmin(auth)) {
    throw new AppError(403, 'FORBIDDEN', 'Only an Admin can choose the project code.');
  }
  assertDates(input.plannedStartOn, input.dueOn);
  const chosen = [...new Set(leadEmployeeIds.map(Number))];
  if (chosen.length > MAX_SUB_PROJECT_LEADS) {
    throw fieldError('leadEmployeeIds', `Choose at most ${MAX_SUB_PROJECT_LEADS} people.`);
  }

  const id = await sequelize.transaction(async (transaction) => {
    const people = await Employee.findAll({ where: { id: chosen }, transaction });
    if (people.length !== chosen.length || people.some((person) => person.status !== 'ACTIVE')) {
      throw fieldError('leadEmployeeIds', 'Choose active employees only.');
    }
    for (const person of people) {
      if (!(await isTaskPerson(person.id, { transaction }))) {
        throw fieldError('leadEmployeeIds', `${person.displayName}: This person does not work in Task Operations.`);
      }
    }
    const owner = await assertValidOwner(parent.ownerEmployeeId, { transaction, field: 'leadEmployeeIds' }).catch(
      () => {
        throw new AppError(
          409,
          'PARENT_OWNER_INACTIVE',
          "The parent project's owner is no longer an active Manager or Admin. Ask an Admin to choose a new owner first.",
        );
      },
    );
    // The creator leads it too — except an Admin who is not part of the parent project.
    const creatorLeads = !isAdmin(auth) || relation.myRole !== null;
    const extraLeadIds = creatorLeads ? [...chosen, Number(auth.employee.id)] : chosen;
    return insertProject(
      { auth, req, input, ownerId: parent.ownerEmployeeId, owner, parent, extraLeadIds },
      transaction,
    );
  });
  return buildDetail(auth, id);
}

/** Who may lead a new sub-project of this project: any active employee (D-99), for those who may create one. */
export async function getSubProjectLeadOptions(auth, parentId) {
  const { project, relation } = await loadVisible(auth, parentId);
  if (!abilities(auth, project, relation).createSubProject) {
    throw new AppError(
      403,
      'FORBIDDEN',
      'Only a Lead or the owner of this project, or an Admin, can add sub-projects.',
    );
  }
  return (await findActiveEmployees()).map((row) => ({ ...row, id: Number(row.id) }));
}

const DETAIL_FIELDS = ['name', 'description', 'status', 'priority', 'plannedStartOn', 'dueOn'];

export async function updateProject(auth, id, input, req) {
  const { project, relation } = await loadVisible(auth, id);
  assertCanChange(auth, project, relation);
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
      if (existing?.memberRole === 'LEAD') {
        // Already a Lead: nothing to tell them.
      } else {
        if (existing) await existing.update({ memberRole: 'LEAD' }, { transaction });
        else
          await ProjectMember.create(
            { projectId: project.id, employeeId: newOwnerId, memberRole: 'LEAD' },
            { transaction },
          );
        await enqueueLeadAssigned(project.id, newOwnerId, auth, transaction);
      }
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

/**
 * Archive or restore (decision D-23). Archived projects are read-only; nothing is ever deleted (D-28).
 * Archiving a project also archives its sub-projects; restoring restores only that project, and a sub-project can
 * only be restored while its parent is not archived (D-101).
 */
export async function setArchived(auth, id, archived, req) {
  const { project, relation } = await loadVisible(auth, id);
  assertCanChange(auth, project, relation, { allowArchived: true });
  if ((project.archivedAt !== null) === archived) return buildDetail(auth, id);
  if (!archived && project.parent?.archivedAt) {
    throw new AppError(409, 'PARENT_ARCHIVED', 'Its parent project is archived. Restore the parent project first.');
  }

  await sequelize.transaction(async (transaction) => {
    const at = archived ? new Date() : null;
    await Project.update({ archivedAt: at }, { where: { id: project.id }, transaction });
    await audit(
      req,
      { action: archived ? 'PROJECT_ARCHIVED' : 'PROJECT_RESTORED', resourceId: project.id },
      transaction,
    );
    if (!archived) return;
    const children = await Project.findAll({
      where: { parentProjectId: project.id, archivedAt: null },
      attributes: ['id'],
      transaction,
    });
    for (const child of children) {
      await Project.update({ archivedAt: at }, { where: { id: child.id }, transaction });
      await audit(
        req,
        {
          action: 'PROJECT_ARCHIVED',
          resourceId: child.id,
          reason: `Its parent project ${project.projectCode} was archived.`,
        },
        transaction,
      );
    }
  });
  return buildDetail(auth, id);
}

// ---------- Members (PRJ-002) ----------

/** People the caller may add as members — the same rule as addMember: Leads and Admins anyone, others their team. */
export async function getMemberOptions(auth, id) {
  const { project, scope, relation } = await loadVisible(auth, id);
  assertCanChange(auth, project, relation);
  const anyone = isAdmin(auth) || relation.lead || relation.parentLead;
  const rows = await findMemberCandidates(project.id, anyone ? { all: true } : scope);
  return rows.map((row) => ({ ...row, id: Number(row.id) }));
}

/**
 * Adds a member. Only those who may make Leads can add someone as Lead (D-94). Owners who are not Leads of the
 * project (and are not Admins) add people from their own team only (D-4); Leads may add anyone (D-93).
 */
export async function addMember(auth, id, { employeeId, memberRole }, req) {
  const { project, scope, relation } = await loadVisible(auth, id);
  assertCanChange(auth, project, relation);
  if (memberRole === 'LEAD' && !canMakeLead(auth, relation)) {
    throw new AppError(403, 'FORBIDDEN', 'Only an Admin can make someone a Lead.');
  }

  const employee = await Employee.findByPk(employeeId);
  if (!employee || employee.status !== 'ACTIVE') throw fieldError('employeeId', 'Choose an active employee.');
  if (!(await isTaskPerson(employee.id)))
    throw fieldError('employeeId', 'This person does not work in Task Operations.');
  const anyone = isAdmin(auth) || relation.lead || relation.parentLead;
  if (!anyone && !isInScope(scope, employeeId)) {
    throw fieldError('employeeId', 'You can only add people from your own team.');
  }
  if (await ProjectMember.findOne({ where: { projectId: project.id, employeeId } })) {
    throw fieldError('employeeId', `${employee.displayName} is already a member.`, 409);
  }

  await sequelize.transaction(async (transaction) => {
    await ProjectMember.create({ projectId: project.id, employeeId, memberRole }, { transaction });
    if (memberRole === 'LEAD') await enqueueLeadAssigned(project.id, employeeId, auth, transaction);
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

/**
 * Adds the assignee of a new or reassigned task as a Member of its project (D-95), inside the task's transaction.
 * The caller (tasks.service) has checked that the actor is a Lead of the project or an Admin.
 */
export async function addMemberForTask({ req, project, employee }, transaction) {
  await ProjectMember.create({ projectId: project.id, employeeId: employee.id, memberRole: 'MEMBER' }, { transaction });
  await audit(
    req,
    {
      action: 'PROJECT_MEMBER_ADDED',
      resourceId: project.id,
      newValue: { member: employee.displayName, employeeId: Number(employee.id), memberRole: 'MEMBER' },
      reason: 'Added automatically: a task of this project was given to them.',
    },
    transaction,
  );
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
  const { project, relation } = await loadVisible(auth, id);
  assertCanChange(auth, project, relation);
  if (!canMakeLead(auth, relation)) {
    throw new AppError(403, 'FORBIDDEN', 'Only an Admin can make someone a Lead or change a Lead back to Member.');
  }
  const member = await loadMembership(project, employeeId);
  if (Number(employeeId) === Number(project.ownerEmployeeId) && memberRole !== 'LEAD') {
    throw fieldError('memberRole', 'The owner is always a Lead.');
  }
  if (member.memberRole === memberRole) return buildDetail(auth, id);

  await sequelize.transaction(async (transaction) => {
    await ProjectMember.update({ memberRole }, { where: { projectId: project.id, employeeId }, transaction });
    if (memberRole === 'LEAD') await enqueueLeadAssigned(project.id, employeeId, auth, transaction);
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
  const { project, relation } = await loadVisible(auth, id);
  assertCanChange(auth, project, relation);
  if (Number(employeeId) === Number(project.ownerEmployeeId)) {
    throw new AppError(400, 'CANNOT_REMOVE_OWNER', 'The owner cannot be removed. Choose a new owner first.');
  }
  const member = await loadMembership(project, employeeId);
  if (member.memberRole === 'LEAD' && !canMakeLead(auth, relation)) {
    throw new AppError(403, 'FORBIDDEN', 'Only an Admin can remove a Lead.');
  }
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
