import { beforeEach, describe, expect, it } from 'vitest';
import { Op } from 'sequelize';
import {
  AuditLog,
  Employee,
  JobExecution,
  Notification,
  NotificationOutbox,
  NotificationRule,
  Task,
  User,
} from '../src/database/models/index.js';
import { dispatchOutbox } from '../src/jobs/outboxDispatcher.js';
import { runReminders } from '../src/jobs/reminders.js';
import { runOnce } from '../src/jobs/scheduler.js';
import { tick } from '../src/worker.js';
import { buildApp, createCompany, resetData, send, signIn } from './helpers.js';

const app = buildApp();
let c;
let admin;
const eid = (person) => Number(person.employee.id);
const uid = (person) => Number(person.user.id);
const inbox = (person, eventCode) =>
  Notification.findAll({ where: { recipientUserId: uid(person), ...(eventCode ? { eventCode } : {}) } });
const createTask = async (session, body) =>
  (await send(session, 'post', '/api/v1/tasks').send({ title: 'Write copy', ...body })).body.data;
const move = async (session, task, toStatus, reason) =>
  (
    await send(session, 'post', `/api/v1/tasks/${task.id}/transition`).send({
      toStatus,
      rowVersion: task.rowVersion,
      ...(reason ? { reason } : {}),
    })
  ).body.data;

beforeEach(async () => {
  await resetData();
  c = await createCompany();
  admin = await signIn(app, { user: c.admin.user });
});

describe('task events through the outbox (D-58, R-10)', () => {
  it('queues the assignment with the change and notifies only the new assignee, once', async () => {
    const manager = await signIn(app, { user: c.manager.user });
    const task = await createTask(manager, { assigneeEmployeeId: eid(c.report) });
    expect(await NotificationOutbox.count({ where: { eventType: 'TASK_ASSIGNED', aggregateId: task.id } })).toBe(1);
    expect(await Notification.count()).toBe(0); // nothing is sent until the worker runs

    expect((await dispatchOutbox()).created).toBe(1);
    expect((await dispatchOutbox()).events).toBe(0); // already handled
    const [notification] = await inbox(c.report, 'TASK_ASSIGNED');
    expect(notification).toMatchObject({ entityType: 'task', entityId: String(task.id) });
    expect(notification.title).toBe(`New task: ${task.taskNo} Write copy`);
    expect(await inbox(c.manager)).toHaveLength(0);

    // A task you give yourself makes no notification.
    await createTask(manager, {});
    await dispatchOutbox();
    expect(await inbox(c.manager)).toHaveLength(0);
  });

  it('never duplicates, even if the same event is dispatched twice (two workers)', async () => {
    const task = await createTask(admin, { assigneeEmployeeId: eid(c.report) });
    await dispatchOutbox();
    await NotificationOutbox.update({ dispatchedAt: null }, { where: { aggregateId: task.id } });
    await dispatchOutbox();
    expect(await inbox(c.report, 'TASK_ASSIGNED')).toHaveLength(1);
  });

  it('tells the creator and assignee about completion, reopening (with reason) and comments — not the actor', async () => {
    const manager = await signIn(app, { user: c.manager.user });
    const report = await signIn(app, { user: c.report.user });
    let task = await createTask(manager, { assigneeEmployeeId: eid(c.report) });
    task = await move(report, task, 'IN_PROGRESS');
    task = await move(report, task, 'COMPLETED');
    await send(report, 'post', `/api/v1/tasks/${task.id}/comments`).send({ body: 'All done, please check.' });
    await move(manager, task, 'IN_PROGRESS', 'Missing the footer');
    await dispatchOutbox();

    expect((await inbox(c.manager, 'TASK_COMPLETED')).map((n) => n.body)).toEqual([
      `${c.report.employee.displayName} marked it completed.`,
    ]);
    expect((await inbox(c.manager, 'TASK_COMMENTED'))[0].body).toBe(
      `${c.report.employee.displayName}: All done, please check.`,
    );
    expect((await inbox(c.report, 'TASK_REOPENED'))[0].body).toContain('Missing the footer');
    expect(await inbox(c.report, 'TASK_COMPLETED')).toHaveLength(0); // they did it themselves
    expect(await inbox(c.manager, 'TASK_REOPENED')).toHaveLength(0);
  });

  it('skips switched-off rules and inactive people', async () => {
    await NotificationRule.update({ enabled: false }, { where: { eventCode: 'TASK_ASSIGNED' } });
    await createTask(admin, { assigneeEmployeeId: eid(c.report) });
    await dispatchOutbox();
    expect(await inbox(c.report)).toHaveLength(0);
    expect(await NotificationOutbox.count({ where: { dispatchedAt: null } })).toBe(0);

    await NotificationRule.update({ enabled: true }, { where: { eventCode: 'TASK_ASSIGNED' } });
    const task = await createTask(admin, { assigneeEmployeeId: eid(c.indirect) });
    await User.update({ status: 'DISABLED' }, { where: { id: uid(c.indirect) } });
    await dispatchOutbox();
    expect(await inbox(c.indirect)).toHaveLength(0);
    expect(task.id).toBeGreaterThan(0);
  });
});

describe('task reminders (D-59)', () => {
  const now = new Date('2026-10-14T10:00:00Z');

  it('sends "due soon" within the lead time, once per due time', async () => {
    const soon = await createTask(admin, { assigneeEmployeeId: eid(c.report) });
    const later = await createTask(admin, { assigneeEmployeeId: eid(c.report) });
    await Task.update({ dueAt: new Date('2026-10-14T12:00:00Z') }, { where: { id: soon.id } });
    await Task.update({ dueAt: new Date('2026-10-16T12:00:00Z') }, { where: { id: later.id } }); // 50 h ahead

    expect((await runReminders({ now })).dueSoon).toBe(1);
    expect((await runReminders({ now })).dueSoon).toBe(0);
    await NotificationRule.update({ leadMinutes: 4320 }, { where: { eventCode: 'TASK_DUE_SOON' } });
    expect((await runReminders({ now })).dueSoon).toBe(1);
    // A new due date is a new reminder.
    await Task.update({ dueAt: new Date('2026-10-14T13:00:00Z') }, { where: { id: soon.id } });
    expect((await runReminders({ now })).dueSoon).toBe(1);
  });

  it('sends "overdue" once a day, optionally also to the manager; never for closed tasks', async () => {
    const late = await createTask(admin, { assigneeEmployeeId: eid(c.report) });
    let done = await createTask(admin, { assigneeEmployeeId: eid(c.report) });
    await Task.update({ dueAt: new Date('2026-10-13T12:00:00Z') }, { where: { id: [late.id, done.id] } });
    done = (await admin.agent.get(`/api/v1/tasks/${done.id}`)).body.data;
    done = await move(admin, done, 'IN_PROGRESS');
    await move(admin, done, 'COMPLETED');

    expect((await runReminders({ now })).overdue).toBe(1);
    expect((await runReminders({ now })).overdue).toBe(0);
    expect((await runReminders({ now: new Date('2026-10-15T10:00:00Z') })).overdue).toBe(1);

    await NotificationRule.update(
      { channelConfigJson: { notifyManager: true } },
      { where: { eventCode: 'TASK_OVERDUE' } },
    );
    await runReminders({ now: new Date('2026-10-16T10:00:00Z') });
    expect((await inbox(c.manager, 'TASK_OVERDUE'))[0].title).toContain('Overdue in your team');
  });
});

describe('missing daily updates and escalation (5.3, D-2, D-5, AC-09, AC-10)', () => {
  beforeEach(async () => {
    await Employee.update({ hiredOn: '2026-10-14' }, { where: {} });
    await send(admin, 'put', '/api/v1/admin/work-calendar').send({
      timezone: 'UTC',
      workingWeekdays: [1, 2, 3, 4, 5, 6, 7],
      activeFrom: '2026-10-14',
    });
  });
  const at = (time) => new Date(`2026-10-14T${time}:00Z`);

  it('sends nothing while no daily deadline is set (D-2)', async () => {
    expect((await runReminders({ now: at('23:00') })).missing).toBe(0);
  });

  it('reminds only people whose report is really missing, after the deadline plus grace, once', async () => {
    await send(admin, 'put', '/api/v1/admin/settings/reporting-policy').send({ cutoffTime: '09:00', graceMinutes: 30 });
    const report = await signIn(app, { user: c.report.user });
    await send(report, 'post', '/api/v1/daily-reports/days/2026-10-14/submit').send({
      entries: [{ workType: 'MEETING', description: 'Planning' }],
    });
    await send(admin, 'patch', `/api/v1/employees/${eid(c.indirect)}/reports-policy`).send({
      dailyRequirementOverride: 'EXEMPT',
    });
    await send(admin, 'post', '/api/v1/daily-reports/exceptions').send({
      employeeId: eid(c.peerReport),
      from: '2026-10-14',
      to: '2026-10-14',
      reasonCode: 'SICK',
    });

    expect((await runReminders({ now: at('09:20') })).missing).toBe(0); // grace period not over yet
    const first = await runReminders({ now: at('09:45') });
    expect(first.missing).toBe(4); // admin, manager, subManager, peerManager
    expect((await runReminders({ now: at('10:30') })).missing).toBe(0); // never twice for the same day
    for (const person of [c.report, c.indirect, c.peerReport]) {
      expect(await inbox(person, 'DAILY_REPORT_MISSING')).toHaveLength(0);
    }
    const [reminder] = await inbox(c.manager, 'DAILY_REPORT_MISSING');
    expect(reminder).toMatchObject({ entityType: 'daily_report_day', entityId: '2026-10-14' });
    expect(first.escalated).toBe(0); // escalation is off by default (D-5)
  });

  it('escalates to the direct manager after the escalation time, once per day', async () => {
    await send(admin, 'put', '/api/v1/admin/settings/reporting-policy').send({ cutoffTime: '09:00' });
    await send(admin, 'patch', '/api/v1/notifications/settings/rules/DAILY_REPORT_ESCALATION').send({
      enabled: true,
      escalationMinutes: 60,
    });
    expect((await runReminders({ now: at('09:30') })).escalated).toBe(0);
    const later = await runReminders({ now: at('10:05') });
    // Missing: everyone with a manager — manager→admin, report→manager, subManager→manager,
    // indirect→subManager, peerManager→admin, peerReport→peerManager.
    expect(later.escalated).toBe(6);
    expect((await runReminders({ now: at('11:00') })).escalated).toBe(0);
    const [escalation] = await inbox(c.manager, 'DAILY_REPORT_ESCALATION');
    expect(escalation.entityType).toBe('employee_days');
  });
});

describe('scheduler and API', () => {
  it('runs each scheduled slot only once, even with two workers', async () => {
    let runs = 0;
    const work = async () => ({ runs: ++runs });
    expect((await runOnce('REMINDERS', 'REMINDERS:slot-1', new Date(), work)).skipped).toBe(false);
    expect((await runOnce('REMINDERS', 'REMINDERS:slot-1', new Date(), work)).skipped).toBe(true);
    expect(runs).toBe(1);
    expect(await JobExecution.count({ where: { status: 'SUCCEEDED' } })).toBe(1);
  });

  it('a worker round sends queued events and runs the reminders once per 5-minute slot', async () => {
    await createTask(admin, { assigneeEmployeeId: eid(c.report) });
    const now = new Date('2026-10-14T10:01:00Z');
    const first = await tick({ now });
    expect(first.sent.created).toBe(1);
    expect(first.reminders.skipped).toBe(false);
    expect((await tick({ now: new Date('2026-10-14T10:04:00Z') })).reminders.skipped).toBe(true); // same slot
    expect((await tick({ now: new Date('2026-10-14T10:06:00Z') })).reminders.skipped).toBe(false); // next slot
    expect((await tick({ now, manual: true })).reminders.skipped).toBe(false); // worker:once always runs
  });

  it('shows only your own notifications, counts unread and marks them read', async () => {
    await createTask(admin, { assigneeEmployeeId: eid(c.report) });
    await createTask(admin, { assigneeEmployeeId: eid(c.report) });
    await createTask(admin, { assigneeEmployeeId: eid(c.manager) });
    await dispatchOutbox();
    const report = await signIn(app, { user: c.report.user });
    const list = (await report.agent.get('/api/v1/notifications/mine')).body;
    expect(list.meta.total).toBe(2);
    expect(list.data[0].link).toMatch(/^\/tasks\/\d+$/);
    expect((await report.agent.get('/api/v1/notifications/unread-count')).body.data.unread).toBe(2);

    const managersOwn = (await inbox(c.manager))[0];
    expect((await send(report, 'patch', `/api/v1/notifications/${managersOwn.id}/read`)).status).toBe(404);
    expect(
      (await send(report, 'patch', `/api/v1/notifications/${list.data[0].id}/read`)).body.data.readAt,
    ).not.toBeNull();
    expect((await report.agent.get('/api/v1/notifications/mine?unread=true')).body.meta.total).toBe(1);
    expect((await send(report, 'post', '/api/v1/notifications/read-all')).body.data.marked).toBe(1);
    expect((await report.agent.get('/api/v1/notifications/unread-count')).body.data.unread).toBe(0);
  });

  it('lets only Admins change the rules, with history; shows the worker status', async () => {
    const employee = await signIn(app, { user: c.report.user });
    expect((await employee.agent.get('/api/v1/notifications/settings/rules')).status).toBe(403);
    const rules = (await admin.agent.get('/api/v1/notifications/settings/rules')).body.data;
    expect(rules.find((r) => r.eventCode === 'DAILY_REPORT_ESCALATION')).toMatchObject({
      enabled: false,
      escalationMinutes: 1440,
    });
    const saved = await send(admin, 'patch', '/api/v1/notifications/settings/rules/TASK_DUE_SOON').send({
      leadMinutes: 120,
    });
    expect(saved.body.data.leadMinutes).toBe(120);
    expect(
      (await send(admin, 'patch', '/api/v1/notifications/settings/rules/TASK_DUE_SOON').send({ leadMinutes: 1 }))
        .status,
    ).toBe(400);
    expect(await AuditLog.count({ where: { action: 'NOTIFICATION_RULE_CHANGED' } })).toBe(1);

    const status = (await admin.agent.get('/api/v1/admin/worker-status')).body.data;
    expect(status).toMatchObject({ healthy: false, lastRun: null });
    await runOnce('REMINDERS', 'REMINDERS:now', new Date(), async () => ({}));
    expect((await admin.agent.get('/api/v1/admin/worker-status')).body.data.healthy).toBe(true);
    expect(await Notification.count({ where: { createdAt: { [Op.gt]: new Date(0) } } })).toBe(0);
  });
});
