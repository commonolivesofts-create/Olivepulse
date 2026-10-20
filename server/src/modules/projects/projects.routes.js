import { Router } from 'express';
import { z } from 'zod';
import { requirePermission } from '../../middleware/authenticate.js';
import { validate } from '../../middleware/validate.js';
import { sendSuccess } from '../../utils/response.js';
import { MEMBER_ROLES, PRIORITIES, PROJECT_STATUSES } from '../../database/models/projects.js';
import * as service from './projects.service.js';

const id = z.coerce.number().int().positive();
const date = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Use the format YYYY-MM-DD.')
  .nullable()
  .optional()
  .or(z.literal('').transform(() => null));
const code = z
  .string()
  .trim()
  .min(1, 'Enter a project code.')
  .max(30, 'Use at most 30 characters.')
  .regex(/^[A-Za-z0-9._-]+$/, 'Use letters, digits, dot, dash or underscore only.');
const description = z
  .string()
  .max(5000, 'Use at most 5000 characters.')
  .transform((value) => (value.trim() === '' ? null : value))
  .nullable()
  .optional();
const fields = {
  projectCode: code,
  name: z.string().trim().min(1, 'Enter a project name.').max(150, 'Use at most 150 characters.'),
  description,
  ownerEmployeeId: id,
  status: z.enum(PROJECT_STATUSES, { message: 'Choose a status.' }),
  priority: z.enum(PRIORITIES, { message: 'Choose a priority.' }),
  plannedStartOn: date,
  dueOn: date,
};

const listSchema = {
  query: z.object({
    page: z.coerce.number().int().min(1).default(1),
    limit: z.coerce.number().int().min(1).max(100).default(20),
    q: z.string().trim().max(100).optional(),
    status: z.enum(PROJECT_STATUSES).optional(),
    archived: z.enum(['active', 'archived', 'all']).default('active'),
    ownerId: id.optional(),
    parentId: id.optional(),
    mine: z.stringbool().optional(),
    sort: z.enum(['name', 'code', 'dueOn', 'createdAt']).default('name'),
    order: z.enum(['asc', 'desc']).default('asc'),
  }),
};
const createSchema = {
  body: z
    .object({ ...fields, projectCode: code.optional(), ownerEmployeeId: id.optional() })
    .partial({ status: true, priority: true })
    .strict(),
};
const updateSchema = { params: z.object({ id }), body: z.object(fields).partial().strict() };
// D-98, D-99: a sub-project; its owner is the parent's owner, the chosen people become its Leads.
const { ownerEmployeeId: _owner, ...subProjectFields } = fields;
const subProjectSchema = {
  params: z.object({ id }),
  body: z
    .object({
      ...subProjectFields,
      projectCode: code.optional(),
      leadEmployeeIds: z
        .array(id, { message: 'Choose who leads the sub-project.' })
        .min(1, 'Choose at least one person to lead the sub-project.')
        .max(20, 'Choose at most 20 people.'),
    })
    .partial({ status: true, priority: true })
    .strict(),
};
const idParams = { params: z.object({ id }) };
const memberRole = z.enum(MEMBER_ROLES, { message: 'Choose Lead or Member.' });
const addMemberSchema = {
  params: z.object({ id }),
  body: z.object({ employeeId: id, memberRole: memberRole.default('MEMBER') }).strict(),
};
const memberParams = z.object({ id, employeeId: id });
const memberRoleSchema = { params: memberParams, body: z.object({ memberRole }).strict() };

/** /projects routes (Stage 3A). Permissions here; owner and scope rules in the service. */
export function createProjectsRouter() {
  const router = Router();
  const v = (req) => req.validated;

  router.get('/projects', requirePermission('projects.view'), validate(listSchema), async (req, res) => {
    const { items, meta } = await service.listProjects(req.auth, v(req).query);
    sendSuccess(res, { data: items, meta });
  });

  router.get('/projects/next-code', requirePermission('projects.create'), async (req, res) => {
    sendSuccess(res, { data: await service.getNextCode() });
  });

  router.get('/projects/:id', requirePermission('projects.view'), validate(idParams), async (req, res) => {
    sendSuccess(res, { data: await service.getProject(req.auth, v(req).params.id) });
  });

  router.post('/projects', requirePermission('projects.create'), validate(createSchema), async (req, res) => {
    const data = await service.createProject(req.auth, v(req).body, req);
    sendSuccess(res, { status: 201, data, message: 'Project created.' });
  });

  router.get(
    '/projects/:id/sub-project-lead-options',
    requirePermission('projects.view'),
    validate(idParams),
    async (req, res) => {
      sendSuccess(res, { data: await service.getSubProjectLeadOptions(req.auth, v(req).params.id) });
    },
  );

  // Leads may add sub-projects without projects.create (D-98); the service checks who.
  router.post(
    '/projects/:id/sub-projects',
    requirePermission('projects.view'),
    validate(subProjectSchema),
    async (req, res) => {
      const data = await service.createSubProject(req.auth, v(req).params.id, v(req).body, req);
      sendSuccess(res, { status: 201, data, message: 'Sub-project created.' });
    },
  );

  router.patch('/projects/:id', requirePermission('projects.update'), validate(updateSchema), async (req, res) => {
    const data = await service.updateProject(req.auth, v(req).params.id, v(req).body, req);
    sendSuccess(res, { data, message: 'Project saved.' });
  });

  router.post('/projects/:id/archive', requirePermission('projects.archive'), validate(idParams), async (req, res) => {
    const data = await service.setArchived(req.auth, v(req).params.id, true, req);
    sendSuccess(res, { data, message: 'Project archived. It is now read-only.' });
  });

  router.post('/projects/:id/restore', requirePermission('projects.archive'), validate(idParams), async (req, res) => {
    const data = await service.setArchived(req.auth, v(req).params.id, false, req);
    sendSuccess(res, { data, message: 'Project restored.' });
  });

  router.get(
    '/projects/:id/member-options',
    requirePermission('projects.manage_members'),
    validate(idParams),
    async (req, res) => {
      sendSuccess(res, { data: await service.getMemberOptions(req.auth, v(req).params.id) });
    },
  );

  router.post(
    '/projects/:id/members',
    requirePermission('projects.manage_members'),
    validate(addMemberSchema),
    async (req, res) => {
      const data = await service.addMember(req.auth, v(req).params.id, v(req).body, req);
      sendSuccess(res, { data, message: 'Member added.' });
    },
  );

  router.patch(
    '/projects/:id/members/:employeeId',
    requirePermission('projects.manage_members'),
    validate(memberRoleSchema),
    async (req, res) => {
      const { params, body } = v(req);
      const data = await service.changeMemberRole(req.auth, params.id, params.employeeId, body.memberRole, req);
      sendSuccess(res, { data, message: 'Member role changed.' });
    },
  );

  router.delete(
    '/projects/:id/members/:employeeId',
    requirePermission('projects.manage_members'),
    validate({ params: memberParams }),
    async (req, res) => {
      const { params } = v(req);
      const data = await service.removeMember(req.auth, params.id, params.employeeId, req);
      sendSuccess(res, { data, message: 'Member removed.' });
    },
  );

  return router;
}
