import { QueryTypes } from 'sequelize';
import { sequelize, Employee, SystemSetting } from '../../database/models/index.js';
import { TASK_APPROVAL_SETTING as APPROVAL_SETTING } from '../../database/models/tasks.js';
import { recordAudit } from '../../services/audit.service.js';
import { taskPeopleSql } from '../../services/scope.service.js';

/**
 * Approval for tasks created by Employees (decisions D-119 … D-131): the company setting, who needs approval and who
 * may be chosen in "Assigned by". The approve / reject / send-again actions are in tasks.service.js.
 */

const MAX_CHAIN = 50; // reporting lines are never this deep; stops a loop in bad data

/** D-129: "Tasks created by Employees need approval" — on unless an Admin switched it off. */
export async function approvalSwitchedOn({ transaction } = {}) {
  const row = await SystemSetting.findByPk(APPROVAL_SETTING, { transaction });
  return row ? row.valueJson !== false : true;
}

/**
 * D-119, D-132: whether an Employee may ask for approval ("Assigned by"): when the setting is on, not in a project they
 * lead (they act as its Lead there), never for Managers or Admins. Asking is their choice: "Self", the default, needs
 * no approval.
 */
export async function approvalOffered(auth, { lead = false, transaction } = {}) {
  if (auth.role.code === 'ADMIN' || auth.role.dataScope !== 'SELF' || lead) return false;
  return approvalSwitchedOn({ transaction });
}

/** The employee's managers, nearest first (direct manager, their manager, …). */
async function managerChain(employeeId, transaction) {
  const chain = [];
  let current = await Employee.findByPk(employeeId, { attributes: ['managerEmployeeId'], transaction });
  while (current?.managerEmployeeId && chain.length < MAX_CHAIN && !chain.includes(Number(current.managerEmployeeId))) {
    chain.push(Number(current.managerEmployeeId));
    current = await Employee.findByPk(current.managerEmployeeId, { attributes: ['managerEmployeeId'], transaction });
  }
  return chain;
}

/** Active employees with an active login (only they can open the task and approve it), in the given order. */
async function activePeople(ids, transaction) {
  if (ids.length === 0) return [];
  const rows = await sequelize.query(
    `SELECT e.id, e.display_name AS displayName, e.employee_code AS employeeCode, e.job_title AS jobTitle
     FROM employees e JOIN users u ON u.employee_id = e.id AND u.status = 'ACTIVE'
     WHERE e.id IN (:ids) AND e.status = 'ACTIVE' AND ${taskPeopleSql('e')}`,
    { replacements: { ids }, type: QueryTypes.SELECT, transaction },
  );
  const byId = new Map(rows.map((row) => [Number(row.id), { ...row, id: Number(row.id) }]));
  return ids.map((id) => byId.get(Number(id))).filter(Boolean);
}

/**
 * Who may be chosen in "Assigned by" (D-120, option A): the employee's own managers (direct and higher up) and the
 * Leads of the project chosen in the form; Admins only when there is nobody else. Never the employee themselves.
 * @returns {Promise<{ id: number, displayName: string, employeeCode: string, jobTitle: string|null,
 *                     group: 'MANAGER'|'LEAD'|'ADMIN' }[]>}
 */
export async function approverOptions(auth, { projectId = null, transaction } = {}) {
  const self = Number(auth.employee.id);
  const managers = await activePeople(await managerChain(self, transaction), transaction);
  let leads = [];
  if (projectId) {
    const rows = await sequelize.query(
      "SELECT employee_id AS id FROM project_members WHERE project_id = :projectId AND member_role = 'LEAD'",
      { replacements: { projectId }, type: QueryTypes.SELECT, transaction },
    );
    leads = await activePeople(
      rows.map((row) => Number(row.id)),
      transaction,
    );
  }
  const seen = new Set([self]);
  const pick = (people, group) =>
    people.filter((person) => !seen.has(person.id) && seen.add(person.id)).map((person) => ({ ...person, group }));
  const options = [...pick(managers, 'MANAGER'), ...pick(leads, 'LEAD')];
  if (options.length > 0) return options;

  const admins = await sequelize.query(
    `SELECT e.id FROM employees e
     JOIN users u ON u.employee_id = e.id JOIN user_roles ur ON ur.user_id = u.id JOIN roles r ON r.id = ur.role_id
     WHERE r.code = 'ADMIN' ORDER BY e.display_name ASC, e.id ASC`,
    { type: QueryTypes.SELECT, transaction },
  );
  return pick(
    await activePeople(
      admins.map((row) => Number(row.id)),
      transaction,
    ),
    'ADMIN',
  );
}

/** The chosen approver, if they are one of the options; otherwise null. */
export async function checkedApprover(auth, approverEmployeeId, { projectId = null, transaction } = {}) {
  if (!approverEmployeeId) return null;
  const options = await approverOptions(auth, { projectId, transaction });
  return options.find((person) => person.id === Number(approverEmployeeId)) ?? null;
}

// ---------- The company setting (D-129) ----------

export async function getTaskSettings() {
  return { employeeTasksNeedApproval: await approvalSwitchedOn() };
}

/** Switches approval on or off for new tasks; audited. Tasks already waiting keep waiting. */
export async function updateTaskSettings(auth, { employeeTasksNeedApproval }, req) {
  const current = await approvalSwitchedOn();
  if (employeeTasksNeedApproval === undefined || employeeTasksNeedApproval === current) return getTaskSettings();
  await sequelize.transaction(async (transaction) => {
    const json = JSON.stringify(employeeTasksNeedApproval);
    await sequelize.query(
      `INSERT INTO system_settings (setting_key, value_json, changed_by_user_id) VALUES (?, ?, ?)
       ON DUPLICATE KEY UPDATE value_json = ?, changed_by_user_id = ?, updated_at = CURRENT_TIMESTAMP(3)`,
      { replacements: [APPROVAL_SETTING, json, auth.user.id, json, auth.user.id], transaction },
    );
    await recordAudit(
      {
        actorUserId: auth.user.id,
        requestId: req.id,
        action: 'TASK_SETTINGS_CHANGED',
        resourceType: 'setting',
        resourceId: 'task_approval',
        oldValue: { employeeTasksNeedApproval: current },
        newValue: { employeeTasksNeedApproval },
      },
      transaction,
    );
  });
  return getTaskSettings();
}
