import { QueryTypes } from 'sequelize';
import { sequelize, Employee, Project, ProjectMember } from '../../database/models/index.js';
import { taskPeopleSql } from '../../services/scope.service.js';

const PREFIX = 'PRJ-';
const SORT_COLUMNS = { name: 'p.name', code: 'p.project_code', dueOn: 'p.due_on', createdAt: 'p.created_at' };
const likePattern = (text) => `%${String(text).replace(/[\\%_]/g, (ch) => `\\${ch}`)}%`;

/**
 * Which projects someone may see (decisions D-27, D-41, D-100): Admin all; everyone else the projects
 * owned by or including anyone in their employee scope (self for Employees, own team for Managers),
 * or containing a task assigned to anyone in that scope — and the sub-projects of a project led by anyone in
 * that scope. Used by the list, the detail and every check, so they always agree (ACC-03).
 */
export function visibleProjectsCondition(scope, alias = 'p') {
  if (scope.all) return { sql: '1 = 1', replacements: {} };
  if (scope.employeeIds.length === 0) return { sql: '1 = 0', replacements: {} };
  return {
    sql: `(${alias}.owner_employee_id IN (:scopeIds)
           OR EXISTS (SELECT 1 FROM project_members spm WHERE spm.project_id = ${alias}.id AND spm.employee_id IN (:scopeIds))
           OR EXISTS (SELECT 1 FROM tasks spt WHERE spt.project_id = ${alias}.id AND spt.assignee_employee_id IN (:scopeIds))
           OR (${alias}.parent_project_id IS NOT NULL AND EXISTS (
                SELECT 1 FROM project_members ppm WHERE ppm.project_id = ${alias}.parent_project_id
                  AND ppm.member_role = 'LEAD' AND ppm.employee_id IN (:scopeIds))))`,
    replacements: { scopeIds: scope.employeeIds },
  };
}

export async function isProjectVisible(scope, projectId) {
  const visible = visibleProjectsCondition(scope);
  const [row] = await sequelize.query(`SELECT p.id FROM projects p WHERE p.id = :projectId AND ${visible.sql}`, {
    replacements: { ...visible.replacements, projectId },
    type: QueryTypes.SELECT,
  });
  return Boolean(row);
}

/** One page of project IDs plus the total, with a stable order. */
export async function findProjectPage(
  { scope, q, status, archived, ownerId, memberId, parentId },
  { sort, order, limit, offset },
) {
  const visible = visibleProjectsCondition(scope);
  const conditions = [visible.sql];
  const replacements = { ...visible.replacements };

  if (q) {
    conditions.push('(p.name LIKE :q OR p.project_code LIKE :q)');
    replacements.q = likePattern(q);
  }
  if (status) {
    conditions.push('p.status = :status');
    replacements.status = status;
  }
  if (archived === 'active') conditions.push('p.archived_at IS NULL');
  if (archived === 'archived') conditions.push('p.archived_at IS NOT NULL');
  if (ownerId) {
    conditions.push('p.owner_employee_id = :ownerId');
    replacements.ownerId = ownerId;
  }
  if (memberId) {
    conditions.push(
      '(p.owner_employee_id = :memberId OR EXISTS (SELECT 1 FROM project_members mpm WHERE mpm.project_id = p.id AND mpm.employee_id = :memberId))',
    );
    replacements.memberId = memberId;
  }

  if (parentId) {
    conditions.push('p.parent_project_id = :parentId');
    replacements.parentId = parentId;
  }

  const where = `WHERE ${conditions.join(' AND ')}`;
  const direction = order === 'desc' ? 'DESC' : 'ASC';
  const [{ total }] = await sequelize.query(`SELECT COUNT(*) AS total FROM projects p ${where}`, {
    replacements,
    type: QueryTypes.SELECT,
  });
  const rows = await sequelize.query(
    `SELECT p.id FROM projects p ${where}
     ORDER BY ${SORT_COLUMNS[sort] ?? SORT_COLUMNS.name} ${direction}, p.id ${direction}
     LIMIT :limit OFFSET :offset`,
    { replacements: { ...replacements, limit, offset }, type: QueryTypes.SELECT },
  );
  return { ids: rows.map((row) => Number(row.id)), total: Number(total) };
}

const OWNER = { model: Employee, as: 'owner', attributes: ['id', 'displayName', 'employeeCode', 'status'] };
const PARENT = { model: Project, as: 'parent', attributes: ['id', 'projectCode', 'name', 'archivedAt'] };

export async function loadProjects(ids) {
  if (ids.length === 0) return [];
  const rows = await Project.findAll({ where: { id: ids }, include: [OWNER, PARENT] });
  const byId = new Map(rows.map((row) => [Number(row.id), row]));
  return ids.map((id) => byId.get(id)).filter(Boolean);
}

export function loadProject(id, { transaction, lock } = {}) {
  return Project.findByPk(id, { include: [OWNER, PARENT], transaction, lock });
}

/** Members with their employee details: Leads first, then by name. */
export function loadMembers(projectId, { transaction } = {}) {
  return ProjectMember.findAll({
    where: { projectId },
    include: [
      { model: Employee, as: 'employee', attributes: ['id', 'displayName', 'employeeCode', 'jobTitle', 'status'] },
    ],
    order: [
      ['memberRole', 'ASC'], // LEAD < MEMBER
      [{ model: Employee, as: 'employee' }, 'displayName', 'ASC'],
    ],
    transaction,
  });
}

/** The person's role in the project ('LEAD', 'MEMBER') or null when they are not a member. */
export async function memberRoleOf(projectId, employeeId, { transaction } = {}) {
  if (!projectId) return null;
  const member = await ProjectMember.findOne({
    where: { projectId, employeeId },
    attributes: ['memberRole'],
    transaction,
  });
  return member?.memberRole ?? null;
}

/** True when the person is a Lead of the project (decision D-93). */
export async function isProjectLead(projectId, employeeId, options) {
  return (await memberRoleOf(projectId, employeeId, options)) === 'LEAD';
}

/** Active employees who are not yet members: everyone (`scope.all`) or only the given ones. */
export function findMemberCandidates(projectId, scope) {
  const conditions = [
    "e.status = 'ACTIVE'",
    taskPeopleSql('e'),
    'NOT EXISTS (SELECT 1 FROM project_members m WHERE m.project_id = :projectId AND m.employee_id = e.id)',
  ];
  const replacements = { projectId };
  if (!scope.all) {
    conditions.push('e.id IN (:ids)');
    replacements.ids = scope.employeeIds.length ? scope.employeeIds : [0];
  }
  return sequelize.query(
    `SELECT e.id, e.display_name AS displayName, e.employee_code AS employeeCode, e.job_title AS jobTitle
     FROM employees e WHERE ${conditions.join(' AND ')} ORDER BY e.display_name ASC, e.id ASC LIMIT 1000`,
    { replacements, type: QueryTypes.SELECT },
  );
}

/** Every active employee, by name (who may lead a new sub-project, D-99). */
export function findActiveEmployees() {
  return sequelize.query(
    `SELECT e.id, e.display_name AS displayName, e.employee_code AS employeeCode, e.job_title AS jobTitle
     FROM employees e WHERE e.status = 'ACTIVE' AND ${taskPeopleSql('e')}
     ORDER BY e.display_name ASC, e.id ASC LIMIT 1000`,
    { type: QueryTypes.SELECT },
  );
}

/** Number of sub-projects per project (all of them, also archived). */
export async function subProjectCounts(projectIds) {
  if (projectIds.length === 0) return new Map();
  const rows = await sequelize.query(
    `SELECT parent_project_id AS id, COUNT(*) AS n FROM projects WHERE parent_project_id IN (:ids)
     GROUP BY parent_project_id`,
    { replacements: { ids: projectIds }, type: QueryTypes.SELECT },
  );
  return new Map(rows.map((row) => [Number(row.id), Number(row.n)]));
}

/** Member count per project and the viewer's own role in each. */
export async function membershipInfo(projectIds, viewerEmployeeId) {
  if (projectIds.length === 0) return new Map();
  const rows = await sequelize.query(
    `SELECT project_id,
            COUNT(*) AS members,
            MAX(CASE WHEN employee_id = :viewer THEN member_role END) AS my_role
     FROM project_members WHERE project_id IN (:ids) GROUP BY project_id`,
    { replacements: { ids: projectIds, viewer: viewerEmployeeId }, type: QueryTypes.SELECT },
  );
  return new Map(rows.map((row) => [Number(row.project_id), { members: Number(row.members), myRole: row.my_role }]));
}

/** Next suggested code: PRJ-0001, PRJ-0002 … (decision D-22). Never reuses a code. */
export async function nextProjectCode({ transaction } = {}) {
  const [row] = await sequelize.query(
    `SELECT MAX(CAST(SUBSTRING(project_code, :start) AS UNSIGNED)) AS highest
     FROM projects WHERE project_code REGEXP '^PRJ-[0-9]+$'`,
    { replacements: { start: PREFIX.length + 1 }, type: QueryTypes.SELECT, transaction },
  );
  return `${PREFIX}${String(Number(row?.highest ?? 0) + 1).padStart(4, '0')}`;
}

// ---------- Presenters ----------

const presentOwner = (owner) =>
  owner
    ? { id: Number(owner.id), displayName: owner.displayName, employeeCode: owner.employeeCode, status: owner.status }
    : null;

const presentParent = (parent) =>
  parent
    ? {
        id: Number(parent.id),
        projectCode: parent.projectCode,
        name: parent.name,
        archived: parent.archivedAt !== null,
      }
    : null;

export function presentProjectRow(project, info, subProjectCount = 0) {
  return {
    id: Number(project.id),
    projectCode: project.projectCode,
    name: project.name,
    status: project.status,
    priority: project.priority,
    plannedStartOn: project.plannedStartOn,
    dueOn: project.dueOn,
    archived: project.archivedAt !== null,
    archivedAt: project.archivedAt,
    owner: presentOwner(project.owner),
    memberCount: info?.members ?? 0,
    myRole: info?.myRole ?? null,
    parent: presentParent(project.parent),
    subProjectCount,
  };
}

export function presentProjectDetail(project, { members, info, can, subProjects = [] }) {
  return {
    ...presentProjectRow(project, info, subProjects.length),
    description: project.description,
    createdAt: project.createdAt,
    updatedAt: project.updatedAt,
    members: members.map((member) => ({
      employeeId: Number(member.employeeId),
      displayName: member.employee.displayName,
      employeeCode: member.employee.employeeCode,
      jobTitle: member.employee.jobTitle,
      status: member.employee.status,
      memberRole: member.memberRole,
      joinedAt: member.joinedAt,
      isOwner: Number(member.employeeId) === Number(project.ownerEmployeeId),
    })),
    subProjects,
    can,
  };
}
