import { Op } from 'sequelize';
import { Employee, Task, User } from '../database/models/index.js';
import { CLOSED_STATUSES } from '../database/models/tasks.js';
import { dayInfo, employeeContext, loadDayRecords } from '../modules/dailyReports/compliance.js';
import { getCalendar, getPolicy } from '../modules/dailyReports/policy.service.js';
import { cutoffFor, todayIn } from '../modules/dailyReports/workdays.js';
import { getRules, notifyOnce } from '../services/notifications.service.js';
import { addDays, formatInstant, formatWorkDate, localDate } from '../utils/workTime.js';

/**
 * Scheduled reminders (spec 5.2, 5.3). Every check can run as often as you like: each notification has an
 * idempotency key that makes it happen at most once (AC-07, AC-09). `now` can be passed in for tests and for
 * trying reminders out (npm run worker:once -- --now …).
 */

/** Active users by employee id (inactive, invited and disabled people get nothing). */
async function activeUsersByEmployee(employeeIds) {
  if (employeeIds.length === 0) return new Map();
  const users = await User.findAll({
    where: { employeeId: [...new Set(employeeIds)], status: 'ACTIVE' },
    include: [{ model: Employee, as: 'employee', attributes: ['id', 'status'] }],
  });
  return new Map(users.filter((u) => u.employee.status === 'ACTIVE').map((u) => [Number(u.employeeId), u]));
}

const openTasks = (where) =>
  Task.findAll({
    where: { status: { [Op.notIn]: CLOSED_STATUSES }, ...where },
    include: [{ model: Employee, as: 'assignee', attributes: ['id', 'managerEmployeeId'] }],
  });

/** "Task due soon": open tasks due within the lead time (default 24 h). Once per task and due time. */
async function dueSoon({ now, rule, timeZone }) {
  const lead = (rule.leadMinutes ?? 1440) * 60000;
  const tasks = await openTasks({ dueAt: { [Op.gt]: now, [Op.lte]: new Date(now.getTime() + lead) } });
  const users = await activeUsersByEmployee(tasks.map((t) => Number(t.assigneeEmployeeId)));
  let created = 0;
  for (const task of tasks) {
    const user = users.get(Number(task.assigneeEmployeeId));
    if (!user) continue;
    created += Number(
      await notifyOnce({
        recipientUserId: user.id,
        eventCode: 'TASK_DUE_SOON',
        entityType: 'task',
        entityId: task.id,
        title: `Due soon: ${task.taskNo} ${task.title}`,
        body: `Due ${formatInstant(task.dueAt, timeZone)}.`,
        key: `TASK_DUE_SOON:${task.id}:${new Date(task.dueAt).toISOString()}`,
      }),
    );
  }
  return created;
}

/** "Task overdue": once per task per day for the assignee, and optionally their manager (D-61). */
async function overdue({ now, rule, timeZone }) {
  const tasks = await openTasks({ dueAt: { [Op.lte]: now } });
  const notifyManager = Boolean(rule.channelConfig?.notifyManager);
  const people = tasks.flatMap((t) => [
    Number(t.assigneeEmployeeId),
    notifyManager ? Number(t.assignee?.managerEmployeeId) : 0,
  ]);
  const users = await activeUsersByEmployee(people.filter(Boolean));
  const day = localDate(now, timeZone);
  let created = 0;
  for (const task of tasks) {
    const due = formatInstant(task.dueAt, timeZone);
    const assignee = users.get(Number(task.assigneeEmployeeId));
    if (assignee) {
      created += Number(
        await notifyOnce({
          recipientUserId: assignee.id,
          eventCode: 'TASK_OVERDUE',
          entityType: 'task',
          entityId: task.id,
          title: `Overdue: ${task.taskNo} ${task.title}`,
          body: `It was due ${due}.`,
          key: `TASK_OVERDUE:${task.id}:${day}`,
        }),
      );
    }
    const manager = notifyManager ? users.get(Number(task.assignee?.managerEmployeeId)) : null;
    if (manager) {
      created += Number(
        await notifyOnce({
          recipientUserId: manager.id,
          eventCode: 'TASK_OVERDUE',
          entityType: 'task',
          entityId: task.id,
          title: `Overdue in your team: ${task.taskNo} ${task.title}`,
          body: `It was due ${due}.`,
          key: `TASK_OVERDUE:${task.id}:${day}:manager`,
        }),
      );
    }
  }
  return created;
}

/**
 * "Daily update missing" for the employee and the optional escalation to their manager (5.3, D-2, D-5).
 * Uses the same rules as the team monitor (compliance.js, risk R-09). Nothing is sent while no daily
 * deadline is set (D-2). Looks back two days so a worker that was stopped catches up the next morning.
 */
async function dailyReports({ now, missingRule, escalationRule }) {
  const [calendar, policy] = await Promise.all([getCalendar(), getPolicy()]);
  if (!calendar || !policy.cutoffTime) return { missing: 0, escalated: 0 };
  const sendMissing = missingRule?.enabled !== false;
  const escalate = escalationRule?.enabled === true;
  if (!sendMissing && !escalate) return { missing: 0, escalated: 0 };

  const today = todayIn(calendar, now);
  const first = addDays(today, -2);
  const employees = await Employee.findAll({ where: { status: 'ACTIVE' } });
  const records = await loadDayRecords(
    employees.map((e) => Number(e.id)),
    first,
    today,
  );
  const users = await activeUsersByEmployee(
    employees.flatMap((e) => [Number(e.id), Number(e.managerEmployeeId) || 0]).filter(Boolean),
  );
  const escalateAfter = (escalationRule?.escalationMinutes ?? 1440) * 60000;
  let missing = 0;
  let escalated = 0;

  for (const employee of employees) {
    const ctx = employeeContext(calendar, policy, employee);
    const own = records.get(Number(employee.id));
    for (const date of [first, addDays(first, 1), today]) {
      const day = dayInfo(ctx, date, own.reports.get(date), own.exceptions.get(date), {
        now,
        frozen: own.frozen.get(date),
      });
      if (day.state !== 'MISSING') continue;
      const nice = formatWorkDate(date);

      const user = users.get(Number(employee.id));
      if (sendMissing && user) {
        missing += Number(
          await notifyOnce({
            recipientUserId: user.id,
            eventCode: 'DAILY_REPORT_MISSING',
            entityType: 'daily_report_day',
            entityId: date,
            title: `Your daily update for ${nice} is missing`,
            body: 'Please write it now. It will be marked as late.',
            key: `DAILY_REPORT_MISSING:${employee.id}:${date}`,
          }),
        );
      }

      const manager = users.get(Number(employee.managerEmployeeId));
      if (escalate && manager && now.getTime() >= cutoffFor(policy, calendar, date).getTime() + escalateAfter) {
        escalated += Number(
          await notifyOnce({
            recipientUserId: manager.id,
            eventCode: 'DAILY_REPORT_ESCALATION',
            entityType: 'employee_days',
            entityId: employee.id,
            title: `${employee.displayName}'s daily update for ${nice} is missing`,
            body: 'It is still missing after the reminder.',
            key: `DAILY_REPORT_ESCALATION:${employee.id}:${date}:1`,
          }),
        );
      }
    }
  }
  return { missing, escalated };
}

/** All scheduled checks. Returns what was created, for the job record. */
export async function runReminders({ now = new Date() } = {}) {
  const rules = await getRules();
  const calendar = await getCalendar();
  const timeZone = calendar?.timezone ?? 'UTC';
  const on = (code) => rules.get(code)?.enabled !== false;
  const result = { dueSoon: 0, overdue: 0, missing: 0, escalated: 0 };
  if (on('TASK_DUE_SOON')) result.dueSoon = await dueSoon({ now, rule: rules.get('TASK_DUE_SOON') ?? {}, timeZone });
  if (on('TASK_OVERDUE')) result.overdue = await overdue({ now, rule: rules.get('TASK_OVERDUE') ?? {}, timeZone });
  Object.assign(
    result,
    await dailyReports({
      now,
      missingRule: rules.get('DAILY_REPORT_MISSING'),
      escalationRule: rules.get('DAILY_REPORT_ESCALATION'),
    }),
  );
  return result;
}
