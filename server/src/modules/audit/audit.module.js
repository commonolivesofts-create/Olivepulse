import { Router } from 'express';
import { QueryTypes } from 'sequelize';
import { z } from 'zod';
import { sequelize, Employee, User } from '../../database/models/index.js';
import { requirePermission } from '../../middleware/authenticate.js';
import { validate } from '../../middleware/validate.js';
import { AppError } from '../../utils/AppError.js';
import { sendSuccess } from '../../utils/response.js';

const parseJson = (value) => (typeof value === 'string' ? JSON.parse(value) : value);

const listSchema = {
  query: z.object({
    page: z.coerce.number().int().min(1).default(1),
    limit: z.coerce.number().int().min(1).max(100).default(25),
    action: z
      .string()
      .regex(/^[A-Z_]+$/)
      .max(80)
      .optional(),
    resourceType: z
      .enum(['employee', 'user', 'role', 'auth_session', 'project', 'task', 'daily_report', 'setting', 'report'])
      .optional(),
    // A record ID, or the name of a setting such as "reporting_policy".
    resourceId: z
      .string()
      .regex(/^[A-Za-z0-9_-]+$/)
      .max(64)
      .optional(),
    employeeId: z.coerce.number().int().positive().optional(),
    actorUserId: z.coerce.number().int().positive().optional(),
    from: z.iso.datetime({ offset: true }).optional(),
    to: z.iso.datetime({ offset: true }).optional(),
  }),
};

const FROM = `FROM audit_logs a
  LEFT JOIN users actor ON actor.id = a.actor_user_id
  LEFT JOIN employees actor_e ON actor_e.id = actor.employee_id
  LEFT JOIN employees res_e ON a.resource_type = 'employee' AND res_e.id = a.resource_id
  LEFT JOIN users res_u ON a.resource_type = 'user' AND res_u.id = a.resource_id
  LEFT JOIN employees res_ue ON res_ue.id = res_u.employee_id
  LEFT JOIN roles res_r ON a.resource_type = 'role' AND res_r.id = a.resource_id
  LEFT JOIN projects res_p ON a.resource_type = 'project' AND res_p.id = a.resource_id
  LEFT JOIN tasks res_t ON a.resource_type = 'task' AND res_t.id = a.resource_id`;

/**
 * Audit records, newest first, with readable names for the actor and the affected record.
 * `employeeId` = everything that happened to that employee (their employee record or their login).
 */
export async function findAuditPage({
  page,
  limit,
  action,
  resourceType,
  resourceId,
  employeeId,
  actorUserId,
  from,
  to,
}) {
  const conditions = [];
  const replacements = {};
  if (action) {
    conditions.push('a.action = :action');
    replacements.action = action;
  }
  if (resourceType) {
    conditions.push('a.resource_type = :resourceType');
    replacements.resourceType = resourceType;
  }
  if (resourceId) {
    conditions.push('a.resource_id = :resourceId');
    replacements.resourceId = resourceId;
  }
  if (employeeId) {
    const user = await User.findOne({ where: { employeeId }, attributes: ['id'] });
    conditions.push(
      "((a.resource_type = 'employee' AND a.resource_id = :employeeKey) OR (a.resource_type = 'user' AND a.resource_id = :userKey))",
    );
    replacements.employeeKey = String(employeeId);
    replacements.userKey = user ? String(user.id) : '-';
  }
  if (actorUserId) {
    conditions.push('a.actor_user_id = :actorUserId');
    replacements.actorUserId = actorUserId;
  }
  if (from) {
    conditions.push('a.created_at >= :from');
    replacements.from = new Date(from);
  }
  if (to) {
    conditions.push('a.created_at < :to');
    replacements.to = new Date(to);
  }
  const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';

  const [{ total }] = await sequelize.query(`SELECT COUNT(*) AS total FROM audit_logs a ${where}`, {
    replacements,
    type: QueryTypes.SELECT,
  });
  const rows = await sequelize.query(
    `SELECT a.id, a.action, a.resource_type, a.resource_id, a.old_value_json, a.new_value_json, a.reason,
            a.request_id, a.created_at,
            actor.id AS actor_user_id, actor.email AS actor_email, actor_e.id AS actor_employee_id,
            actor_e.display_name AS actor_name,
            COALESCE(res_e.display_name, res_ue.display_name, res_r.name, res_p.name, CONCAT(res_t.task_no, ' · ', res_t.title)) AS resource_label,
            res_p.id AS resource_project_id, res_t.id AS resource_task_id,
            COALESCE(res_e.id, res_ue.id) AS resource_employee_id
     ${FROM} ${where}
     ORDER BY a.created_at DESC, a.id DESC
     LIMIT :limit OFFSET :offset`,
    { replacements: { ...replacements, limit, offset: (page - 1) * limit }, type: QueryTypes.SELECT },
  );

  return {
    items: rows.map((row) => ({
      id: Number(row.id),
      action: row.action,
      createdAt: row.created_at,
      actor: row.actor_user_id
        ? {
            userId: Number(row.actor_user_id),
            employeeId: row.actor_employee_id ? Number(row.actor_employee_id) : null,
            name: row.actor_name,
            email: row.actor_email,
          }
        : null,
      resource: {
        type: row.resource_type,
        id: row.resource_id,
        label: row.resource_label,
        employeeId: row.resource_employee_id ? Number(row.resource_employee_id) : null,
        projectId: row.resource_project_id ? Number(row.resource_project_id) : null,
        taskId: row.resource_task_id ? Number(row.resource_task_id) : null,
      },
      oldValue: parseJson(row.old_value_json),
      newValue: parseJson(row.new_value_json),
      reason: row.reason,
      requestId: row.request_id,
    })),
    meta: { page, limit, total: Number(total) },
  };
}

/** /admin/audit and /employees/:id/audit — Admin only (audit.view), append-only, no edit or delete routes. */
export function createAuditRouter() {
  const router = Router();

  router.get('/admin/audit', requirePermission('audit.view'), validate(listSchema), async (req, res) => {
    const { items, meta } = await findAuditPage(req.validated.query);
    sendSuccess(res, { data: items, meta });
  });

  router.get('/admin/audit/actions', requirePermission('audit.view'), async (req, res) => {
    const rows = await sequelize.query('SELECT DISTINCT action FROM audit_logs ORDER BY action', {
      type: QueryTypes.SELECT,
    });
    sendSuccess(res, { data: rows.map((row) => row.action) });
  });

  router.get(
    '/employees/:id/audit',
    requirePermission('audit.view'),
    validate({ params: z.object({ id: z.coerce.number().int().positive() }), query: listSchema.query }),
    async (req, res) => {
      const employee = await Employee.findByPk(req.validated.params.id, { attributes: ['id'] });
      if (!employee) throw new AppError(404, 'NOT_FOUND', 'Employee not found.');
      const { items, meta } = await findAuditPage({ ...req.validated.query, employeeId: employee.id });
      sendSuccess(res, { data: items, meta });
    },
  );

  return router;
}
