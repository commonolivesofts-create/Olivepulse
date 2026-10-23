import { AppError } from '../../utils/AppError.js';
import { getEmployeeScope } from '../../services/scope.service.js';
import { isProjectVisible } from '../projects/projects.repository.js';
import { findTaskPage, loadTasks, presentTaskRow } from './tasks.repository.js';
import { assigneesForView, listTasks } from './tasks.service.js';
import { countTasks, findRecentProjectUpdates } from './tasks.views.repository.js';

const BOARD_COLUMNS = ['TODO', 'IN_PROGRESS', 'BLOCKED', 'IN_REVIEW', 'COMPLETED'];
const CARDS_PER_COLUMN = 50;
const COMPLETED_DAYS = 14;
const NEXT_DUE = 5;

/**
 * Board (decision D-39): one column per status with its total and up to 50 cards. Completed shows only
 * the last 14 days (newest first); Cancelled is not on the board. Same views and filters as the list.
 */
export async function getBoard(auth, { view, ...filters }) {
  const scope = await getEmployeeScope(auth);
  const assigneeIds = await assigneesForView(auth, view);
  const now = new Date();
  const completedFrom = new Date(now.getTime() - COMPLETED_DAYS * 86400000);

  const columns = await Promise.all(
    BOARD_COLUMNS.map(async (status) => {
      const done = status === 'COMPLETED';
      const { ids, total } = await findTaskPage(
        {
          scope,
          viewerEmployeeId: auth.employee.id,
          assigneeIds,
          now,
          ...filters,
          status,
          completedFrom: done ? completedFrom : undefined,
        },
        { sort: done ? 'completedAt' : 'dueAt', order: done ? 'desc' : 'asc', limit: CARDS_PER_COLUMN, offset: 0 },
      );
      const tasks = await loadTasks(ids);
      return { status, total, items: tasks.map((task) => presentTaskRow(task, now)) };
    }),
  );
  return { columns, completedDays: COMPLETED_DAYS };
}

/**
 * Home widgets (D-43): my counts and next due tasks; for people with a team, the team's counts.
 * Every number matches a list filter (see countTasks), so the home page and the lists always agree.
 */
export async function getSummary(auth) {
  const scope = await getEmployeeScope(auth);
  const now = new Date();
  const base = { scope, viewerEmployeeId: auth.employee.id, now };
  const mineIds = await assigneesForView(auth, 'mine');
  const teamIds = auth.role.dataScope === 'SELF' ? null : await assigneesForView(auth, 'team');

  const [mine, team, next, waiting] = await Promise.all([
    countTasks({ ...base, assigneeIds: mineIds }),
    teamIds ? countTasks({ ...base, assigneeIds: teamIds }) : null,
    findTaskPage(
      { ...base, assigneeIds: mineIds, status: 'active', due: 'set' },
      {
        sort: 'dueAt',
        order: 'asc',
        limit: NEXT_DUE,
        offset: 0,
      },
    ),
    // D-127: "Waiting for your approval", oldest first.
    findTaskPage(
      { ...base, waitingFor: Number(auth.employee.id), status: 'all' },
      { sort: 'createdAt', order: 'asc', limit: NEXT_DUE, offset: 0 },
    ),
  ]);
  const [nextTasks, waitingTasks] = await Promise.all([loadTasks(next.ids), loadTasks(waiting.ids)]);
  return {
    mine,
    team,
    nextDue: nextTasks.map((task) => presentTaskRow(task, now)),
    approvals: { total: waiting.total, items: waitingTasks.map((task) => presentTaskRow(task, now)) },
  };
}

/** Projects need both their own visibility (D-27, D-41) and projects.view. */
async function assertProjectVisible(auth, projectId) {
  if (!auth.permissions.has('projects.view')) throw new AppError(403, 'FORBIDDEN', 'You cannot view projects.');
  const scope = await getEmployeeScope(auth);
  if (!(await isProjectVisible(scope, projectId))) throw new AppError(404, 'NOT_FOUND', 'Project not found.');
  return scope;
}

/**
 * The project's task list with its counts (PRJ-003, D-40). Only tasks the viewer can see are listed or counted.
 */
export async function getProjectTasks(auth, projectId, query) {
  const scope = await assertProjectVisible(auth, projectId);
  const [list, summary] = await Promise.all([
    listTasks(auth, { ...query, projectId, view: 'all' }),
    countTasks({ scope, viewerEmployeeId: auth.employee.id, projectId, now: new Date() }),
  ]);
  return { items: list.items, meta: { ...list.meta, summary } };
}

export async function getProjectUpdates(auth, projectId) {
  const scope = await assertProjectVisible(auth, projectId);
  return findRecentProjectUpdates({ scope, viewerEmployeeId: auth.employee.id, projectId });
}
