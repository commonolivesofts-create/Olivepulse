import { Router } from 'express';
import { z } from 'zod';
import { requirePermission } from '../../middleware/authenticate.js';
import { validate } from '../../middleware/validate.js';
import { sendSuccess } from '../../utils/response.js';
import { PRIORITIES } from '../../database/models/projects.js';
import {
  MAX_ASSIGNEES,
  MAX_COMMENT_LENGTH,
  MAX_ESTIMATED_MINUTES,
  TASK_STATUSES,
} from '../../database/models/tasks.js';
import * as service from './tasks.service.js';
import * as comments from './tasks.comments.service.js';
import * as views from './tasks.views.service.js';
import * as approval from './tasks.approval.js';

const id = z.coerce.number().int().positive();
const emptyToNull = (schema) =>
  schema
    .nullable()
    .optional()
    .or(z.literal('').transform(() => null));
const date = emptyToNull(z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use the format YYYY-MM-DD.'));
const instant = z.iso.datetime({ offset: true, message: 'Use a full date and time.' });
const rowVersion = z.coerce.number({ message: 'Reload the task and try again.' }).int().positive();
const fields = {
  title: z.string().trim().min(1, 'Enter a task title.').max(200, 'Use at most 200 characters.'),
  description: z
    .string()
    .max(10000, 'Use at most 10000 characters.')
    .transform((value) => (value.trim() === '' ? null : value))
    .nullable()
    .optional(),
  projectId: id.nullable().optional(),
  assigneeEmployeeId: id,
  priority: z.enum(PRIORITIES, { message: 'Choose a priority.' }),
  startOn: date,
  dueAt: emptyToNull(instant),
  estimatedMinutes: z.coerce
    .number({ message: 'Enter a number of minutes.' })
    .int('Use whole minutes.')
    .min(0, 'Use 0 or more minutes.')
    .max(MAX_ESTIMATED_MINUTES, `Use at most ${MAX_ESTIMATED_MINUTES} minutes.`)
    .nullable()
    .optional(),
};

const listQuery = z.object({
  // approvals: waiting for my approval (D-127).
  view: z.enum(['all', 'mine', 'team', 'approvals']).default('all'),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  q: z.string().trim().max(100).optional(),
  status: z.enum([...TASK_STATUSES, 'open', 'closed', 'all']).default('open'),
  priority: z.enum(PRIORITIES).optional(),
  projectId: z.union([z.literal('none'), id]).optional(),
  assigneeId: id.optional(),
  creatorId: id.optional(),
  due: z.enum(['overdue', 'next7', 'none']).optional(),
  dueFrom: instant.optional(),
  dueTo: instant.optional(),
  createdFrom: instant.optional(),
  createdTo: instant.optional(),
  sort: z.enum(['dueAt', 'createdAt', 'updatedAt', 'priority', 'title', 'taskNo']).default('dueAt'),
  order: z.enum(['asc', 'desc']).default('asc'),
});
const listSchema = { query: listQuery };
// Board (D-39): the list filters without status, sorting or pages (each column has its own).
const boardSchema = {
  query: listQuery.pick({
    view: true,
    q: true,
    priority: true,
    projectId: true,
    assigneeId: true,
    creatorId: true,
    due: true,
  }),
};
// A project's tasks (PRJ-003): the project comes from the URL.
const projectTasksSchema = {
  params: z.object({ id }),
  query: listQuery.omit({ view: true, projectId: true }),
};
const commentBody = z
  .string()
  .trim()
  .min(1, 'Write a comment first.')
  .max(MAX_COMMENT_LENGTH, `Use at most ${MAX_COMMENT_LENGTH} characters.`);
const commentSchema = { params: z.object({ id }), body: z.object({ body: commentBody }).strict() };
const commentParams = z.object({ id, commentId: id });
const editCommentSchema = { params: commentParams, body: z.object({ body: commentBody }).strict() };
// One person (`assigneeEmployeeId`) or several (`assigneeEmployeeIds`, D-115: one task each), not both.
const createSchema = {
  body: z
    .object({
      ...fields,
      assigneeEmployeeId: id.optional(),
      // D-119: who approves an Employee's task ("Assigned by").
      approverEmployeeId: id.optional(),
      assigneeEmployeeIds: z
        .array(id, { message: 'Choose who will do this task.' })
        .min(1, 'Choose who will do this task.')
        .max(MAX_ASSIGNEES, `Choose at most ${MAX_ASSIGNEES} people.`)
        .refine((ids) => new Set(ids).size === ids.length, 'Choose each person only once.')
        .optional(),
    })
    .partial({ priority: true })
    .strict()
    .refine((body) => body.assigneeEmployeeId === undefined || body.assigneeEmployeeIds === undefined, {
      path: ['assigneeEmployeeIds'],
      message: 'Send either one assignee or a list, not both.',
    }),
};
const { assigneeEmployeeId: _assignee, ...editable } = fields;
const updateSchema = {
  params: z.object({ id }),
  body: z.object(editable).partial().extend({ approverEmployeeId: id.optional(), rowVersion }).strict(),
};
const assignSchema = { params: z.object({ id }), body: z.object({ assigneeEmployeeId: id, rowVersion }).strict() };
const transitionSchema = {
  params: z.object({ id }),
  body: z
    .object({
      toStatus: z.enum(TASK_STATUSES, { message: 'Choose a status.' }),
      reason: z
        .string()
        .trim()
        .max(1000, 'Use at most 1000 characters.')
        .optional()
        .transform((value) => value || undefined),
      rowVersion,
    })
    .strict(),
};
const idParams = { params: z.object({ id }) };
const approveSchema = { params: z.object({ id }), body: z.object({ rowVersion }).strict() };
const rejectSchema = {
  params: z.object({ id }),
  body: z
    .object({
      reason: z
        .string({ message: 'Say why the task is rejected.' })
        .trim()
        .min(1, 'Say why the task is rejected.')
        .max(1000, 'Use at most 1000 characters.'),
      rowVersion,
    })
    .strict(),
};
const resubmitSchema = {
  params: z.object({ id }),
  body: z.object({ approverEmployeeId: id, rowVersion }).strict(),
};
const taskSettingsSchema = { body: z.object({ employeeTasksNeedApproval: z.boolean() }).strict() };
/** "Zara, Omar and Mei". */
const listNames = (names) => `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`;
const assigneeOptionsSchema = { query: z.object({ projectId: id.optional() }) };

/**
 * /tasks routes (Stages 3B and 3C) and the task views of a project. Permissions here; scope, matrix and
 * workflow rules in the services.
 */
export function createTasksRouter() {
  const router = Router();
  const v = (req) => req.validated;

  router.get('/tasks', requirePermission('tasks.view'), validate(listSchema), async (req, res) => {
    const { items, meta } = await service.listTasks(req.auth, v(req).query);
    sendSuccess(res, { data: items, meta });
  });

  router.get(
    '/tasks/assignee-options',
    requirePermission('tasks.view'),
    validate(assigneeOptionsSchema),
    async (req, res) => {
      sendSuccess(res, { data: await service.getAssigneeOptions(req.auth, v(req).query) });
    },
  );

  router.get(
    '/tasks/approver-options',
    requirePermission('tasks.create'),
    validate(assigneeOptionsSchema),
    async (req, res) => {
      sendSuccess(res, { data: await service.getApproverOptions(req.auth, v(req).query) });
    },
  );

  router.get('/tasks/project-options', requirePermission('tasks.view'), async (req, res) => {
    sendSuccess(res, { data: await service.getProjectOptions(req.auth) });
  });

  router.get('/tasks/board', requirePermission('tasks.view'), validate(boardSchema), async (req, res) => {
    sendSuccess(res, { data: await views.getBoard(req.auth, v(req).query) });
  });

  router.get('/tasks/summary', requirePermission('tasks.view'), async (req, res) => {
    sendSuccess(res, { data: await views.getSummary(req.auth) });
  });

  router.get('/projects/:id/tasks', requirePermission('tasks.view'), validate(projectTasksSchema), async (req, res) => {
    const { items, meta } = await views.getProjectTasks(req.auth, v(req).params.id, v(req).query);
    sendSuccess(res, { data: items, meta });
  });

  router.get('/projects/:id/updates', requirePermission('tasks.view'), validate(idParams), async (req, res) => {
    sendSuccess(res, { data: await views.getProjectUpdates(req.auth, v(req).params.id) });
  });

  router.get('/tasks/:id', requirePermission('tasks.view'), validate(idParams), async (req, res) => {
    sendSuccess(res, { data: await service.getTask(req.auth, v(req).params.id) });
  });

  router.get('/tasks/:id/activity', requirePermission('tasks.view'), validate(idParams), async (req, res) => {
    sendSuccess(res, { data: await service.getActivity(req.auth, v(req).params.id) });
  });

  router.post('/tasks', requirePermission('tasks.create'), validate(createSchema), async (req, res) => {
    const { addedToProject, ...data } = await service.createTask(req.auth, v(req).body, req);
    let added = '';
    if (addedToProject.length === 1) added = ` ${addedToProject[0]} was added to the project.`;
    if (addedToProject.length > 1) added = ` ${listNames(addedToProject)} were added to the project.`;
    let created =
      data.copies.length > 1 ? `${data.copies.length} tasks created, one for each person.` : 'Task created.';
    // D-119: it waits for the person chosen in "Assigned by".
    if (data.status === 'PENDING_APPROVAL')
      created = `Task created and sent to ${data.approver.displayName} for approval.`;
    sendSuccess(res, { status: 201, data, message: `${created}${added}` });
  });

  router.patch('/tasks/:id', requirePermission('tasks.update'), validate(updateSchema), async (req, res) => {
    const data = await service.updateTask(req.auth, v(req).params.id, v(req).body, req);
    sendSuccess(res, { data, message: 'Task saved.' });
  });

  router.post('/tasks/:id/assign', requirePermission('tasks.assign'), validate(assignSchema), async (req, res) => {
    const { addedToProject, ...data } = await service.assignTask(req.auth, v(req).params.id, v(req).body, req);
    const added = addedToProject ? ' They were added to the project.' : '';
    sendSuccess(res, { data, message: `Task assigned to ${data.assignee.displayName}.${added}` });
  });

  router.post(
    '/tasks/:id/transition',
    requirePermission('tasks.transition'),
    validate(transitionSchema),
    async (req, res) => {
      const data = await service.transitionTask(req.auth, v(req).params.id, v(req).body, req);
      sendSuccess(res, { data, message: 'Status changed.' });
    },
  );

  // ---------- Approval (D-119 … D-124): who may decide is checked in the service ----------

  router.post('/tasks/:id/approve', requirePermission('tasks.view'), validate(approveSchema), async (req, res) => {
    const data = await service.approveTask(req.auth, v(req).params.id, v(req).body, req);
    sendSuccess(res, { data, message: 'Task approved.' });
  });

  router.post('/tasks/:id/reject', requirePermission('tasks.view'), validate(rejectSchema), async (req, res) => {
    const data = await service.rejectTask(req.auth, v(req).params.id, v(req).body, req);
    sendSuccess(res, { data, message: 'Task rejected.' });
  });

  router.post('/tasks/:id/resubmit', requirePermission('tasks.create'), validate(resubmitSchema), async (req, res) => {
    const data = await service.resubmitTask(req.auth, v(req).params.id, v(req).body, req);
    sendSuccess(res, { data, message: `Task sent to ${data.approver.displayName} for approval.` });
  });

  // D-129: "Tasks created by Employees need approval".
  router.get('/admin/settings/tasks', requirePermission('settings.view'), async (req, res) => {
    sendSuccess(res, { data: await approval.getTaskSettings() });
  });

  router.put(
    '/admin/settings/tasks',
    requirePermission('settings.configure'),
    validate(taskSettingsSchema),
    async (req, res) => {
      sendSuccess(res, {
        data: await approval.updateTaskSettings(req.auth, v(req).body, req),
        message: 'Task settings saved.',
      });
    },
  );

  // ---------- Comments (3C, D-38) ----------

  router.get('/tasks/:id/comments', requirePermission('tasks.view'), validate(idParams), async (req, res) => {
    sendSuccess(res, { data: await comments.listComments(req.auth, v(req).params.id) });
  });

  router.post('/tasks/:id/comments', requirePermission('tasks.comment'), validate(commentSchema), async (req, res) => {
    const data = await comments.addComment(req.auth, v(req).params.id, v(req).body.body, req);
    sendSuccess(res, { status: 201, data, message: 'Comment added.' });
  });

  router.patch(
    '/tasks/:id/comments/:commentId',
    requirePermission('tasks.comment'),
    validate(editCommentSchema),
    async (req, res) => {
      const { params, body } = v(req);
      const data = await comments.editComment(req.auth, params.id, params.commentId, body.body, req);
      sendSuccess(res, { data, message: 'Comment saved.' });
    },
  );

  // Admins may remove any comment (moderation) even without commenting themselves; the service checks who.
  router.delete(
    '/tasks/:id/comments/:commentId',
    requirePermission('tasks.view'),
    validate({ params: commentParams }),
    async (req, res) => {
      const { params } = v(req);
      const data = await comments.deleteComment(req.auth, params.id, params.commentId, req);
      sendSuccess(res, { data, message: 'Comment deleted.' });
    },
  );

  return router;
}
