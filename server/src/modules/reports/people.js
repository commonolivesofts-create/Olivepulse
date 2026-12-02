import { Op } from 'sequelize';
import { Employee } from '../../database/models/index.js';
import { getTaskScope, getSelfAndDescendantIds } from '../../services/scope.service.js';

/**
 * Who a report is about (D-75): the caller's data scope — Admin everyone, Manager themselves and their
 * reporting tree, Employee only themselves — narrowed by the optional manager (their tree) and employee
 * filters. People outside the scope are simply not included, so a guessed ID reveals nothing.
 * Only Task Operations people (getTaskScope). Inactive people are left out (product owner, 2026-12-02: an
 * inactive person is shown only in the Employees module); their old tasks still appear in the task reports.
 */
export async function reportPeople(auth, { managerId, employeeId } = {}) {
  const scope = await getTaskScope(auth);
  const where = { status: 'ACTIVE' };
  const limits = [];
  if (!scope.all) limits.push(scope.employeeIds);
  if (managerId) limits.push(await getSelfAndDescendantIds(managerId));
  if (employeeId) limits.push([Number(employeeId)]);
  if (limits.length) {
    const ids = limits.reduce((acc, list) => acc.filter((id) => list.includes(id)));
    where.id = { [Op.in]: ids.length ? ids : [0] };
  }
  return Employee.findAll({
    where,
    include: [{ model: Employee, as: 'manager', attributes: ['id', 'displayName'] }],
    order: [
      ['displayName', 'ASC'],
      ['id', 'ASC'],
    ],
  });
}

export const presentPerson = (employee) => ({
  id: Number(employee.id),
  displayName: employee.displayName,
  employeeCode: employee.employeeCode,
  jobTitle: employee.jobTitle,
  status: employee.status,
  manager: employee.manager ? { id: Number(employee.manager.id), displayName: employee.manager.displayName } : null,
});

/** The people and managers the filters may offer: every active Task Operations person in scope. */
export async function filterOptions(auth) {
  const people = await reportPeople(auth);
  const managerIds = new Set(people.map((p) => Number(p.managerEmployeeId)).filter(Boolean));
  return people.map((p) => ({
    id: Number(p.id),
    displayName: p.displayName,
    employeeCode: p.employeeCode,
    status: p.status,
    isManager: managerIds.has(Number(p.id)),
  }));
}
