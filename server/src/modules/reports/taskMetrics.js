import { QueryTypes } from 'sequelize';
import { sequelize } from '../../database/models/index.js';
import { CLOSED_STATUSES } from '../../database/models/tasks.js';
import { getEmployeeScope } from '../../services/scope.service.js';
import { reportedTaskSql, visibleTasksCondition } from '../tasks/tasks.repository.js';

const CLOSED_SQL = `('${CLOSED_STATUSES.join("', '")}')`;

/** Visible-task SQL helpers for one viewer. */
async function forViewer(auth) {
  const scope = await getEmployeeScope(auth);
  const seen = visibleTasksCondition(scope, auth.employee.id, 't');
  // Visible, and not waiting for approval or rejected (D-125).
  const visible = { ...seen, sql: `${seen.sql} AND ${reportedTaskSql('t')}` };
  const query = (sql, replacements) =>
    sequelize.query(sql, { replacements: { ...visible.replacements, ...replacements }, type: QueryTypes.SELECT });
  return { visible, query };
}

const byTask = (rows) => {
  const map = new Map();
  for (const row of rows) {
    const id = Number(row.taskId);
    if (!map.has(id)) map.set(id, []);
    map.get(id).push(row);
  }
  return map;
};

/** The last history row at or before an instant (rows are oldest first). */
const lastBefore = (rows = [], instant) => {
  let found = null;
  for (const row of rows) {
    if (new Date(row.changedAt) <= instant) found = row;
    else break;
  }
  return found;
};

async function historiesOf(query, taskIds) {
  if (taskIds.length === 0) return { assignmentsOf: new Map(), movesOf: new Map() };
  const [assignments, moves] = await Promise.all([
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
  ]);
  return { assignmentsOf: byTask(assignments), movesOf: byTask(moves) };
}

/**
 * Every move to Completed between two instants, with whoever had the task at that moment:
 * [{ taskId, employeeId, at }]. Only tasks the viewer may see (D-30). Used by the work summary (per person)
 * and the dashboard trends (per week), so both count completions the same way.
 */
export async function completionEvents(auth, employeeIds, { startAt, endAt }) {
  if (employeeIds.length === 0) return [];
  const { visible, query } = await forViewer(auth);
  const completions = await query(
    `SELECT s.task_id AS taskId, s.changed_at AS changedAt
     FROM task_status_history s JOIN tasks t ON t.id = s.task_id
     WHERE s.to_status = 'COMPLETED' AND s.changed_at >= :startAt AND s.changed_at < :endAt AND ${visible.sql}`,
    { startAt, endAt },
  );
  const { assignmentsOf } = await historiesOf(query, [...new Set(completions.map((r) => Number(r.taskId)))]);
  const ids = new Set(employeeIds.map(Number));
  const events = [];
  for (const row of completions) {
    const owner = lastBefore(assignmentsOf.get(Number(row.taskId)), new Date(row.changedAt));
    if (owner && ids.has(Number(owner.employeeId))) {
      events.push({ taskId: Number(row.taskId), employeeId: Number(owner.employeeId), at: new Date(row.changedAt) });
    }
  }
  return events;
}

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
  const { visible, query } = await forViewer(auth);
  const range = { ids: employeeIds, startAt: period.startAt, endAt: period.endAt };

  const assigned = await query(
    `SELECT h.task_id AS taskId, h.to_employee_id AS employeeId
     FROM task_assignment_history h JOIN tasks t ON t.id = h.task_id
     WHERE h.to_employee_id IN (:ids) AND h.changed_at >= :startAt AND h.changed_at < :endAt AND ${visible.sql}`,
    range,
  );
  for (const row of assigned) result.get(Number(row.employeeId))?.assigned.add(Number(row.taskId));

  for (const event of await completionEvents(auth, employeeIds, period)) {
    result.get(event.employeeId)?.completed.add(event.taskId);
  }

  // Tasks that may have been open, past due and theirs at the end of the period. If a task's status did not
  // change after that moment, its status then is its status now — so closed tasks without a later change are
  // left out in the database; the same for the assignee (5D-3 speed test: this avoids reading the history of
  // every task that was ever late).
  const candidates = await query(
    `SELECT t.id AS taskId FROM tasks t
     WHERE t.due_at IS NOT NULL AND t.due_at < :asOf AND t.created_at <= :asOf AND ${visible.sql}
       AND (t.status NOT IN ${CLOSED_SQL}
            OR EXISTS (SELECT 1 FROM task_status_history s2 WHERE s2.task_id = t.id AND s2.changed_at > :asOf))
       AND (t.assignee_employee_id IN (:ids)
            OR EXISTS (SELECT 1 FROM task_assignment_history a2 WHERE a2.task_id = t.id AND a2.changed_at > :asOf))`,
    { asOf: period.asOf, ids: employeeIds },
  );
  const { assignmentsOf, movesOf } = await historiesOf(
    query,
    candidates.map((row) => Number(row.taskId)),
  );
  for (const row of candidates) {
    const id = Number(row.taskId);
    const status = lastBefore(movesOf.get(id), period.asOf)?.toStatus ?? 'TODO'; // new tasks start as To do
    if (CLOSED_STATUSES.includes(status)) continue;
    const owner = lastBefore(assignmentsOf.get(id), period.asOf);
    if (owner) result.get(Number(owner.employeeId))?.overdue.add(id);
  }
  return result;
}
