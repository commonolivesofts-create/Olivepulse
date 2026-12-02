import { Op, QueryTypes } from 'sequelize';
import { env } from '../../config/env.js';
import { sequelize, AuthSession, User, Employee, Role, EmployeeModuleAccess } from '../../database/models/index.js';
import { HRMS_STAFF_ROLES, MODULE_GROUPS } from '../../database/accessCatalog.js';
import { generateToken, hashToken, hashPersonalData } from '../../services/token.service.js';
import { deviceLabel } from '../../utils/deviceLabel.js';
import { isSchoolOnly } from '../../services/scope.service.js';

export const SESSION_COOKIE = 'op_session';

// last_seen_at is refreshed at most this often, to avoid a database write on every request.
const TOUCH_INTERVAL_MS = 60 * 1000;

const idleMs = () => env.auth.sessionIdleMinutes * 60 * 1000;
const absoluteMs = () => env.auth.sessionAbsoluteHours * 60 * 60 * 1000;

function cookieOptions() {
  return {
    httpOnly: true,
    secure: env.auth.cookieSecure,
    sameSite: 'lax',
    path: '/',
    maxAge: absoluteMs(),
  };
}

export function setSessionCookie(res, token) {
  res.cookie(SESSION_COOKIE, token, cookieOptions());
}

export function clearSessionCookie(res) {
  const { maxAge: _maxAge, ...options } = cookieOptions();
  res.clearCookie(SESSION_COOKIE, options);
}

/**
 * Starts a new session for a user. Returns the raw token for the cookie; only its hash is stored.
 * @param {{ id: number }} user
 * @param {import('express').Request} req
 * @param {import('sequelize').Transaction} [transaction]
 */
export async function createSession(user, req, transaction) {
  const token = generateToken();
  const now = new Date();
  const userAgent = req.get('user-agent');

  const session = await AuthSession.create(
    {
      userId: user.id,
      sessionTokenHash: hashToken(token),
      expiresAt: new Date(now.getTime() + absoluteMs()),
      lastSeenAt: now,
      deviceLabel: deviceLabel(userAgent),
      userAgentHash: hashPersonalData(userAgent),
      ipHash: hashPersonalData(req.ip),
    },
    { transaction },
  );
  return { token, session };
}

/**
 * Permission keys ("employees.view", ...) granted to a user through their roles, without those of the permission
 * modules in `disabledModules` (module groups that are off for this employee, Stage 7A).
 */
export async function loadPermissionKeys(userId, { transaction, disabledModules = [] } = {}) {
  const rows = await sequelize.query(
    `SELECT DISTINCT CONCAT(res.code, '.', p.action_code) AS permission_key
     FROM user_roles ur
     JOIN role_permissions rp ON rp.role_id = ur.role_id
     JOIN permissions p ON p.id = rp.permission_id
     JOIN resources res ON res.id = p.resource_id AND res.active = 1
     JOIN modules m ON m.id = res.module_id AND m.active = 1
     WHERE ur.user_id = :userId${disabledModules.length > 0 ? ' AND m.code NOT IN (:disabledModules)' : ''}`,
    { replacements: { userId, disabledModules }, type: QueryTypes.SELECT, transaction },
  );
  return new Set(rows.map((row) => row.permission_key));
}

/**
 * Which module groups an employee may use (spreadsheet row 3). No row = Tasks only, today's behaviour.
 * Admins always have both, so the company can never be locked out of either module.
 * @returns {Promise<{ tasks: boolean, hrms: boolean }>}
 */
export async function loadModuleAccess(employeeId, roleCode, { transaction } = {}) {
  if (roleCode === 'ADMIN') return { tasks: true, hrms: true };
  // Stage 15A: the HRMS staff roles always have HRMS and never Tasks (their data is company-wide).
  if (HRMS_STAFF_ROLES.includes(roleCode)) return { tasks: false, hrms: true };
  const row = await EmployeeModuleAccess.findByPk(employeeId, { transaction });
  const access = row ? { tasks: row.tasksEnabled, hrms: row.hrmsEnabled } : { tasks: true, hrms: false };
  // Product owner 2026-12-02: Task Operations is not for people who work only for a school entity. They keep HRMS.
  if (access.tasks && (await isSchoolOnly(employeeId, { transaction }))) return { tasks: false, hrms: true };
  return access;
}

/**
 * Loads everything the API needs about a signed-in user.
 * Returns null when the account cannot be used (not active, inactive employee, or no role).
 */
export async function loadAuthContext(userId, { transaction } = {}) {
  const user = await User.findByPk(userId, {
    include: [
      {
        model: Employee,
        as: 'employee',
        include: [{ model: Employee, as: 'manager', attributes: ['id', 'displayName', 'employeeCode'] }],
      },
      { model: Role, as: 'roles', through: { attributes: [] } },
    ],
    transaction,
  });
  if (!user || user.status !== 'ACTIVE' || user.employee?.status !== 'ACTIVE') return null;

  // One role per user in V1 (decision D-16).
  const role = user.roles[0];
  if (!role) return null;

  const modules = await loadModuleAccess(user.employee.id, role.code, { transaction });
  const disabledModules = Object.entries(modules).flatMap(([group, on]) => (on ? [] : MODULE_GROUPS[group]));
  return {
    user,
    employee: user.employee,
    role,
    modules,
    permissions: await loadPermissionKeys(user.id, { transaction, disabledModules }),
  };
}

/**
 * Finds the session for a cookie token and checks idle and absolute expiry.
 * Expired sessions are revoked. Returns { session, ...authContext } or null.
 */
export async function findValidSession(token) {
  if (!token) return null;
  const session = await AuthSession.findOne({
    where: { sessionTokenHash: hashToken(token), revokedAt: null },
  });
  if (!session) return null;

  const now = Date.now();
  if (session.expiresAt.getTime() <= now) {
    await revokeSession(session, 'ABSOLUTE_TIMEOUT');
    return null;
  }
  if (session.lastSeenAt.getTime() + idleMs() <= now) {
    await revokeSession(session, 'IDLE_TIMEOUT');
    return null;
  }

  const context = await loadAuthContext(session.userId);
  if (!context) {
    await revokeSession(session, 'ACCOUNT_UNAVAILABLE');
    return null;
  }

  if (now - session.lastSeenAt.getTime() > TOUCH_INTERVAL_MS) {
    session.lastSeenAt = new Date(now);
    await session.save({ fields: ['lastSeenAt'] });
  }
  return { session, ...context };
}

/** When the session will end if the user stays inactive (whichever comes first: idle or absolute). */
export function sessionEndsAt(session) {
  const idleEnd = session.lastSeenAt.getTime() + idleMs();
  return new Date(Math.min(idleEnd, session.expiresAt.getTime()));
}

export async function revokeSession(session, reason, { transaction } = {}) {
  session.revokedAt = new Date();
  session.revokedReason = reason;
  await session.save({ fields: ['revokedAt', 'revokedReason'], transaction });
}

/**
 * Revokes every open session of a user, optionally keeping one (the current device).
 * @returns {Promise<number>} number of sessions revoked
 */
export async function revokeAllSessions(userId, reason, { exceptSessionId, transaction } = {}) {
  const where = { userId, revokedAt: null };
  if (exceptSessionId) where.id = { [Op.ne]: exceptSessionId };
  const [count] = await AuthSession.update({ revokedAt: new Date(), revokedReason: reason }, { where, transaction });
  return count;
}

/** Open (not revoked, not expired) sessions of a user, newest activity first. */
export async function listActiveSessions(userId) {
  const sessions = await AuthSession.findAll({
    where: { userId, revokedAt: null, expiresAt: { [Op.gt]: new Date() } },
    order: [['lastSeenAt', 'DESC']],
  });
  const now = Date.now();
  return sessions.filter((session) => session.lastSeenAt.getTime() + idleMs() > now);
}
