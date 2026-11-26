import { Router } from 'express';
import { z } from 'zod';
import { requirePermission } from '../../middleware/authenticate.js';
import { validate } from '../../middleware/validate.js';
import { AppError } from '../../utils/AppError.js';
import { sendSuccess } from '../../utils/response.js';
import { KINDS, createMaster, listMaster, updateMaster } from './orgMasters.service.js';

const id = z.coerce.number().int().positive();
const code = z
  .string()
  .trim()
  .min(1, 'Enter a code.')
  .max(20, 'Use at most 20 characters.')
  .regex(/^[A-Za-z0-9._-]+$/, 'Use letters, digits, dot, dash or underscore only.')
  .transform((v) => v.toUpperCase());
const name = z.string().trim().min(1, 'Enter a name.').max(100, 'Use at most 100 characters.');
const optionalText = (max) =>
  z
    .string()
    .trim()
    .max(max, `Use at most ${max} characters.`)
    .transform((v) => v || null)
    .nullable()
    .optional();
const status = z.enum(['ACTIVE', 'INACTIVE']);

/** The editable fields of each list. */
const FIELDS = {
  locations: { code, name, address: optionalText(500) },
  departments: {
    code,
    name,
    parentDepartmentId: id.nullable().optional(),
    managerEmployeeId: id.nullable().optional(),
  },
  designations: { code, name, departmentId: id.nullable().optional() },
  'employee-types': { code, name },
  grades: { code, name, description: optionalText(500) },
  'cost-centers': { code, name },
  'employment-statuses': { code, label: name, countsAsActive: z.boolean() },
  'document-types': {
    code,
    name,
    hrOnly: z.boolean(),
    required: z.boolean(),
    hasExpiry: z.boolean(),
    employeeCanUpload: z.boolean(),
  },
};
const kinds = Object.keys(KINDS);
const kindParam = z.enum(kinds, { message: 'Unknown list.' });

/** Validates the body against the fields of the list named in the URL. */
function validateBody(mode) {
  return (req, res, next) => {
    const kind = req.validated.params.kind;
    const shape = FIELDS[kind];
    const schema =
      mode === 'create'
        ? z
            .object(KINDS[kind].perEntity ? { entityId: id, ...shape } : shape)
            .partial(
              Object.fromEntries(
                ['countsAsActive', 'hrOnly', 'required', 'hasExpiry', 'employeeCanUpload']
                  .filter((f) => f in shape)
                  .map((f) => [f, true]),
              ),
            )
            .strict()
        : z
            .object({ ...shape, status })
            .partial()
            .strict();
    const parsed = schema.safeParse(req.body ?? {});
    if (!parsed.success) {
      return next(
        new AppError(
          400,
          'VALIDATION_ERROR',
          'Some fields are not valid.',
          parsed.error.issues.map((i) => ({ field: i.path.join('.'), message: i.message })),
        ),
      );
    }
    req.validated.body = parsed.data;
    return next();
  };
}

/** Stage 11A routes: one set of routes for every organisation master list (org_masters.*). */
export function createOrgMastersRouter() {
  const router = Router();
  const v = (req) => req.validated;
  const view = requirePermission('org_masters.view');
  const manage = requirePermission('org_masters.view', 'org_masters.manage');

  router.get(
    '/org/:kind',
    view,
    validate({
      params: z.object({ kind: kindParam }),
      query: z.object({ entityId: id.optional(), status: status.optional(), q: z.string().trim().max(100).optional() }),
    }),
    async (req, res) => {
      sendSuccess(res, { data: await listMaster(req.auth, v(req).params.kind, v(req).query) });
    },
  );
  router.post(
    '/org/:kind',
    manage,
    validate({ params: z.object({ kind: kindParam }) }),
    validateBody('create'),
    async (req, res) => {
      const data = await createMaster(req.auth, v(req).params.kind, v(req).body, req);
      sendSuccess(res, { status: 201, data, message: `${KINDS[v(req).params.kind].label} created.` });
    },
  );
  router.patch(
    '/org/:kind/:id',
    manage,
    validate({ params: z.object({ kind: kindParam, id }) }),
    validateBody('update'),
    async (req, res) => {
      const data = await updateMaster(req.auth, v(req).params.kind, v(req).params.id, v(req).body, req);
      sendSuccess(res, { data, message: `${KINDS[v(req).params.kind].label} saved.` });
    },
  );

  return router;
}
