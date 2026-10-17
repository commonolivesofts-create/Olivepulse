import { QueryTypes } from 'sequelize';
import { sequelize } from '../../database/models/index.js';
import { CLOSED_STATUSES } from '../../database/models/tasks.js';
import { getEmployeeScope } from '../../services/scope.service.js';
import { visibleTasksCondition } from '../tasks/tasks.repository.js';

/**
 * Task numbers per person for a period (D-78), from the task history so past periods stay right:
 *  - assigned:  the task was given to the person during the period (assignment history, incl. creation);
 *  - completed: the task was moved to Completed during the period while assigned to the person;
 *  - overdue:   at the end of the period (or now), the task was open, past its due time and assigned to them.
 * Only tasks the viewer may see count (D-30), so the numbers match the task lists they link to.
 * @returns {Promise<Map<number, { assigned: Set<number>, completed: Set<number>, overdue: Set<number> }>>}
 */
export async function taskMetrics(auth, employeeIds, period) {
  const result = new Map(
    employeeIds.map((id) => [Number(id), { assigned: new Set(), completed: new Set(), overdue: new Set() }]),
  );
  if (employeeIds.length === 0) return result;
  const scope = await getEmployeeScope(auth);
  const visible = visibleTasksCondition(scope, auth.employee.id, 't');
  const query = (sql, replacements) =>
    sequelize.query(sql, { replacements: { ...visible.replacements, ...replacements }, type: QueryTypes.SELECT });
  const range = { ids: employeeIds, startAt: period.startAt, endAt: period.endAt };

  const assigned = await query(
    `SELECT h.task_id AS taskId, h.to_employee_id AS employeeId
     FROM task_assignment_history h JOIN tasks t ON t.id = h.task_id
     WHERE h.to_employee_id IN (:ids) AND h.changed_at >= :startAt AND h.changed_at < :endAt AND ${visible.sql}`,
    range,
  );
  for (const row of assigned) result.get(Number(row.employeeId))?.assigned.add(Number(row.taskId));

  const completions = await query(
    `SELECT s.task_id AS taskId, s.changed_at AS changedAt
     FROM task_status_history s JOIN tasks t ON t.id = s.task_id
     WHERE s.to_status = 'COMPLETED' AND s.changed_at >= :startAt AND s.changed_at < :endAt AND ${visible.sql}`,
    range,
  );
  // Tasks that were open and past due at the end of the period (created before it, due before it).
  const candidates = await query(
    `SELECT t.id AS taskId FROM tasks t
     WHERE t.due_at IS NOT NULL AND t.due_at < :asOf AND t.created_at <= :asOf AND ${visible.sql}`,
    { asOf: period.asOf },
  );

  const taskIds = [...new Set([...completions, ...candidates].map((row) => Number(row.taskId)))];
  const [assignments, moves] = taskIds.length
    ? await Promise.all([
        query(
          `SELECT task_id AS taskId, to_employee_id AS employeeId, changed_at AS changedAt
           FROM task_assignment_history WHERE task_id IN (:taskIds) ORDER BY changed_at ASC, id ASC`,
          { taskIds },
        ),
        query(
          `SELECT task_id AS taskId, to_status AS toStatus, changed_at AS changedAt
           FROM task_status_history WHERE task_id IN (:taskIds) ORDER BY changed_at ASC, id ASC`,
          { taskIds },
        ),
      ])
    : [[], []];
  const byTask = (rows) => {
    const map = new Map();
    for (const row of rows) {
      const id = Number(row.taskId);
      if (!map.has(id)) map.set(id, []);
      map.get(id).push(row);
    }
    return map;
  };
  const assignmentsOf = byTask(assignments);
  const movesOf = byTask(moves);
  // The last history row at or before an instant (rows are oldest first).
  const lastBefore = (rows = [], instant) => {
    let found = null;
    for (const row of rows) {
      if (new Date(row.changedAt) <= instant) found = row;
      else break;
    }
    return found;
  };

  for (const row of completions) {
    const id = Number(row.taskId);
    const owner = lastBefore(assignmentsOf.get(id), new Date(row.changedAt));
    if (owner) result.get(Number(owner.employeeId))?.completed.add(id);
  }
  for (const row of candidates) {
    const id = Number(row.taskId);
    const status = lastBefore(movesOf.get(id), period.asOf)?.toStatus ?? 'TODO'; // new tasks start as To do
    if (CLOSED_STATUSES.includes(status)) continue;
    const owner = lastBefore(assignmentsOf.get(id), period.asOf);
    if (owner) result.get(Number(owner.employeeId))?.overdue.add(id);
  }
  return result;
}
