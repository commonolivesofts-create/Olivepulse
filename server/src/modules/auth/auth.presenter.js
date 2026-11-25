import { env } from '../../config/env.js';
import { sessionEndsAt } from './session.service.js';

/** The "who am I" payload for GET /auth/me and the login response. Contains no secrets. */
export function presentAuth({ session, user, employee, role, modules, permissions }) {
  return {
    user: {
      id: Number(user.id),
      email: user.email,
      status: user.status,
      lastLoginAt: user.lastLoginAt,
      passwordChangedAt: user.passwordChangedAt,
    },
    employee: {
      id: Number(employee.id),
      employeeCode: employee.employeeCode,
      firstName: employee.firstName,
      lastName: employee.lastName,
      displayName: employee.displayName,
      jobTitle: employee.jobTitle,
      manager: employee.manager ? { id: Number(employee.manager.id), displayName: employee.manager.displayName } : null,
    },
    role: { code: role.code, name: role.name, dataScope: role.dataScope },
    // Stage 7A: which module groups this person may use (the menu shows only these).
    modules,
    permissions: [...permissions].sort(),
    session: {
      id: Number(session.id),
      expiresAt: session.expiresAt,
      endsAt: sessionEndsAt(session),
      idleTimeoutMinutes: env.auth.sessionIdleMinutes,
    },
  };
}

/** One row of the "My sessions" list. */
export function presentSession(session, currentSessionId) {
  return {
    id: Number(session.id),
    deviceLabel: session.deviceLabel,
    createdAt: session.createdAt,
    lastSeenAt: session.lastSeenAt,
    expiresAt: session.expiresAt,
    current: Number(session.id) === Number(currentSessionId),
  };
}
