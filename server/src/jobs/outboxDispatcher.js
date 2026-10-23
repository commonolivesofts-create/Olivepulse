import { Op } from 'sequelize';
import { Employee, NotificationOutbox, Project, Task, TaskComment, User } from '../database/models/index.js';
import { getRules, notifyOnce } from '../services/notifications.service.js';
import { logger } from '../utils/logger.js';

const BATCH = 100;
const RETRY_MS = 60000;
const EXCERPT = 140;

/** Active users only: nobody inactive, invited-but-not-activated or disabled gets notifications. */
async function activeUserOfEmployee(employeeId) {
  if (!employeeId) return null;
  const user = await User.findOne({
    where: { employeeId, status: 'ACTIVE' },
    include: [{ model: Employee, as: 'employee', attributes: ['status'] }],
  });
  return user && user.employee.status === 'ACTIVE' ? user : null;
}

async function activeUser(userId) {
  const user = await User.findByPk(userId, {
    include: [{ model: Employee, as: 'employee', attributes: ['id', 'status'] }],
  });
  return user && user.status === 'ACTIVE' && user.employee.status === 'ACTIVE' ? user : null;
}

async function actorName(userId) {
  const user = await User.findByPk(userId, {
    include: [{ model: Employee, as: 'employee', attributes: ['displayName'] }],
  });
  return user?.employee?.displayName ?? 'Someone';
}

/** The task's creator and assignee as active users, without the person who caused the event. */
async function involved(task, actorUserId) {
  const users = [await activeUser(task.creatorUserId), await activeUserOfEmployee(task.assigneeEmployeeId)];
  const seen = new Set([Number(actorUserId)]);
  return users.filter((user) => user && !seen.has(Number(user.id)) && seen.add(Number(user.id)));
}

/** What each event means for whom (spec 5.2). Returns how many notifications were created. */
const HANDLERS = {
  async TASK_ASSIGNED(payload, eventKey) {
    const task = await Task.findByPk(payload.taskId);
    const user = await activeUserOfEmployee(payload.toEmployeeId);
    // Assigning a task to yourself needs no notification.
    if (!task || !user || Number(user.id) === Number(payload.actorUserId)) return 0;
    const created = await notifyOnce({
      recipientUserId: user.id,
      eventCode: 'TASK_ASSIGNED',
      entityType: 'task',
      entityId: task.id,
      title: `New task: ${task.taskNo} ${task.title}`,
      body: `${await actorName(payload.actorUserId)} assigned this task to you.`,
      key: `${eventKey}:${user.id}`,
    });
    return Number(created);
  },

  async TASK_COMPLETED(payload, eventKey) {
    return statusChange(payload, eventKey, 'TASK_COMPLETED', 'Completed', 'marked it completed.');
  },

  async TASK_REOPENED(payload, eventKey) {
    const why = payload.reason ? ` Reason: “${payload.reason}”` : '';
    return statusChange(payload, eventKey, 'TASK_REOPENED', 'Reopened', `reopened it.${why}`);
  },

  async TASK_COMMENTED(payload, eventKey) {
    const [task, comment] = await Promise.all([Task.findByPk(payload.taskId), TaskComment.findByPk(payload.commentId)]);
    if (!task || !comment || comment.deletedAt) return 0;
    const name = await actorName(payload.actorUserId);
    const text = comment.body.length > EXCERPT ? `${comment.body.slice(0, EXCERPT).trimEnd()}…` : comment.body;
    let created = 0;
    for (const user of await involved(task, payload.actorUserId)) {
      created += Number(
        await notifyOnce({
          recipientUserId: user.id,
          eventCode: 'TASK_COMMENTED',
          entityType: 'task',
          entityId: task.id,
          title: `New comment on ${task.taskNo} ${task.title}`,
          body: `${name}: ${text}`,
          key: `${eventKey}:${user.id}`,
        }),
      );
    }
    return created;
  },
};

// D-102: someone made you a Lead of a project or of a new sub-project.
HANDLERS.PROJECT_LEAD_ASSIGNED = async (payload, eventKey) => {
  const project = await Project.findByPk(payload.projectId);
  const user = await activeUserOfEmployee(payload.employeeId);
  // Making yourself a Lead needs no notification.
  if (!project || !user || Number(user.id) === Number(payload.actorUserId)) return 0;
  const kind = project.parentProjectId ? 'sub-project' : 'project';
  const created = await notifyOnce({
    recipientUserId: user.id,
    eventCode: 'PROJECT_LEAD_ASSIGNED',
    entityType: 'project',
    entityId: project.id,
    title: `Project Lead: ${project.projectCode} ${project.name}`,
    body: `${await actorName(payload.actorUserId)} made you a Lead of this ${kind}.`,
    key: `${eventKey}:${user.id}`,
  });
  return Number(created);
};

// D-126: approval of tasks created by Employees.
HANDLERS.TASK_APPROVAL_REQUESTED = async (payload, eventKey) => {
  const task = await Task.findByPk(payload.taskId);
  // Only while it still waits for this approver (they may have been changed in between).
  if (!task || task.status !== 'PENDING_APPROVAL') return 0;
  const user = await activeUserOfEmployee(task.approverEmployeeId);
  if (!user || Number(user.id) === Number(payload.actorUserId)) return 0;
  const created = await notifyOnce({
    recipientUserId: user.id,
    eventCode: 'TASK_APPROVAL_REQUESTED',
    entityType: 'task',
    entityId: task.id,
    title: `Waiting for your approval: ${task.taskNo} ${task.title}`,
    body: `${await actorName(payload.actorUserId)} chose you in “Assigned by”. Approve or reject it.`,
    key: `${eventKey}:${user.id}`,
  });
  return Number(created);
};

/** "Approved" / "Rejected" for the person who created the task (D-123, D-124). */
async function decision(payload, eventKey, eventCode, title, sentence) {
  const task = await Task.findByPk(payload.taskId);
  if (!task) return 0;
  const user = await activeUser(task.creatorUserId);
  if (!user || Number(user.id) === Number(payload.actorUserId)) return 0;
  const created = await notifyOnce({
    recipientUserId: user.id,
    eventCode,
    entityType: 'task',
    entityId: task.id,
    title: `${title}: ${task.taskNo} ${task.title}`,
    body: `${await actorName(payload.actorUserId)} ${sentence}`,
    key: `${eventKey}:${user.id}`,
  });
  return Number(created);
}

HANDLERS.TASK_APPROVED = (payload, eventKey) =>
  decision(payload, eventKey, 'TASK_APPROVED', 'Approved', 'approved it. You can start working on it.');

HANDLERS.TASK_REJECTED = (payload, eventKey) =>
  decision(payload, eventKey, 'TASK_REJECTED', 'Rejected', `rejected it. Reason: “${payload.reason}”`);

async function statusChange(payload, eventKey, eventCode, verb, sentence) {
  const task = await Task.findByPk(payload.taskId);
  if (!task) return 0;
  const name = await actorName(payload.actorUserId);
  let created = 0;
  for (const user of await involved(task, payload.actorUserId)) {
    created += Number(
      await notifyOnce({
        recipientUserId: user.id,
        eventCode,
        entityType: 'task',
        entityId: task.id,
        title: `${verb}: ${task.taskNo} ${task.title}`,
        body: `${name} ${sentence}`,
        key: `${eventKey}:${user.id}`,
      }),
    );
  }
  return created;
}

/**
 * Sends queued events (transactional outbox, risk R-10). Safe to run twice at the same time: every
 * notification has a unique idempotency key, so a second worker can only repeat work, never duplicate it.
 * A failing event is retried a minute later; the others carry on.
 */
export async function dispatchOutbox({ now = new Date(), limit = BATCH } = {}) {
  const events = await NotificationOutbox.findAll({
    where: { dispatchedAt: null, availableAt: { [Op.lte]: now } },
    order: [['id', 'ASC']],
    limit,
  });
  if (events.length === 0) return { events: 0, created: 0, failed: 0 };
  const rules = await getRules();
  let created = 0;
  let failed = 0;
  for (const event of events) {
    try {
      const handler = HANDLERS[event.eventType];
      // A switched-off rule simply marks the event as handled (D-60).
      if (handler && rules.get(event.eventType)?.enabled !== false) {
        created += await handler(event.eventPayloadJson, event.eventKey);
      }
      await event.update({ dispatchedAt: new Date() });
    } catch (err) {
      failed += 1;
      logger.error(
        { err, eventId: Number(event.id), eventType: event.eventType },
        'Outbox event failed; retrying later',
      );
      await event.update({ availableAt: new Date(Date.now() + RETRY_MS) });
    }
  }
  return { events: events.length, created, failed };
}
