import { Router } from 'express';
import { Op } from 'sequelize';
import { z } from 'zod';
import { env } from '../../config/env.js';
import { sequelize, AuthSession, Employee, User } from '../../database/models/index.js';
import { requirePermission } from '../../middleware/authenticate.js';
import { validate } from '../../middleware/validate.js';
import { recordAudit, auditContext } from '../../services/audit.service.js';
import { AppError } from '../../utils/AppError.js';
import { sendSuccess } from '../../utils/response.js';
import { revokeAllSessions, revokeSession } from '../auth/session.service.js';

const id = z.coerce.number().int().positive();
const listSchema = {
  query: z.object({
    page: z.coerce.number().int().min(1).default(1),
    limit: z.coerce.number().int().min(1).max(100).default(25),
    q: z.string().trim().max(100).optional(),
  }),
};

/** Sessions that can still be used: not revoked, not past the absolute or idle limit. */
function activeWhere() {
  const now = Date.now();
  return {
    revokedAt: null,
    expiresAt: { [Op.gt]: new Date(now) },
    lastSeenAt: { [Op.gt]: new Date(now - env.auth.sessionIdleMinutes * 60 * 1000) },
  };
}

const escapeLike = (text) => `%${text.replace(/[\\%_]/g, (ch) => `\\${ch}`)}%`;

/** /admin/sessions — everyone's signed-in devices (sessions.manage, Admin only). */
export function createAdminSessionsRouter() {
  const router = Router();

  router.get('/admin/sessions', requirePermission('sessions.manage'), validate(listSchema), async (req, res) => {
    const { page, limit, q } = req.validated.query;
    const where = activeWhere();
    if (q) {
      // Find matching people first (name, code or email), then their sessions.
      const users = await User.findAll({
        attributes: ['id'],
        include: [{ model: Employee, as: 'employee', attributes: [] }],
        where: {
          [Op.or]: [
            { email: { [Op.like]: escapeLike(q) } },
            { '$employee.display_name$': { [Op.like]: escapeLike(q) } },
            { '$employee.employee_code$': { [Op.like]: escapeLike(q) } },
          ],
        },
      });
      where.userId = users.map((user) => user.id);
    }

    const { rows, count } = await AuthSession.findAndCountAll({
      where,
      include: [
        {
          model: User,
          as: 'user',
          attributes: ['id', 'email'],
          include: [{ model: Employee, as: 'employee', attributes: ['id', 'displayName', 'employeeCode'] }],
        },
      ],
      order: [
        ['lastSeenAt', 'DESC'],
        ['id', 'DESC'],
      ],
      limit,
      offset: (page - 1) * limit,
    });

    sendSuccess(res, {
      data: rows.map((session) => ({
        id: Number(session.id),
        deviceLabel: session.deviceLabel,
        createdAt: session.createdAt,
        lastSeenAt: session.lastSeenAt,
        expiresAt: session.expiresAt,
        current: Number(session.id) === Number(req.auth.session.id),
        user: { id: Number(session.user.id), email: session.user.email },
        employee: {
          id: Number(session.user.employee.id),
          displayName: session.user.employee.displayName,
          employeeCode: session.user.employee.employeeCode,
        },
      })),
      meta: { page, limit, total: count },
    });
  });

  router.delete(
    '/admin/sessions/:id',
    requirePermission('sessions.manage'),
    validate({ params: z.object({ id }) }),
    async (req, res) => {
      const session = await AuthSession.findOne({ where: { id: req.validated.params.id, ...activeWhere() } });
      if (!session) throw new AppError(404, 'NOT_FOUND', 'Session not found or already ended.');

      await sequelize.transaction(async (transaction) => {
        await revokeSession(session, 'REVOKED_BY_ADMIN', { transaction });
        await recordAudit(
          {
            ...auditContext(req),
            action: 'SESSION_REVOKED_BY_ADMIN',
            resourceType: 'user',
            resourceId: session.userId,
            newValue: { sessionId: Number(session.id), device: session.deviceLabel },
          },
          transaction,
        );
      });
      sendSuccess(res, {
        data: { current: Number(session.id) === Number(req.auth.session.id) },
        message: 'Session signed out.',
      });
    },
  );

  router.post(
    '/employees/:id/revoke-sessions',
    requirePermission('sessions.manage'),
    validate({ params: z.object({ id }) }),
    async (req, res) => {
      const user = await User.findOne({ where: { employeeId: req.validated.params.id } });
      if (!user) throw new AppError(404, 'NOT_FOUND', 'Employee not found.');
      if (Number(user.id) === Number(req.auth.user.id)) {
        throw new AppError(400, 'USE_OWN_SESSIONS', 'Use My sessions to sign out your own devices.');
      }

      const revoked = await sequelize.transaction(async (transaction) => {
        const count = await revokeAllSessions(user.id, 'REVOKED_BY_ADMIN', { transaction });
        await recordAudit(
          {
            ...auditContext(req),
            action: 'SESSIONS_REVOKED_BY_ADMIN',
            resourceType: 'user',
            resourceId: user.id,
            newValue: { revoked: count },
          },
          transaction,
        );
        return count;
      });
      sendSuccess(res, {
        data: { revoked },
        message: revoked === 1 ? '1 session signed out.' : `${revoked} sessions signed out.`,
      });
    },
  );

  return router;
}
