import request from 'supertest';
import { createApp } from '../src/app.js';
import { sequelize, Employee, User, Role, UserRole } from '../src/database/models/index.js';
import { hashPassword } from '../src/services/password.service.js';

export const ORIGIN = 'http://localhost:5173';
export const PASSWORD = 'Correct-Horse-Battery-42';

// Tables holding test data. Reference data from the seeders (roles, permissions, settings) is kept.
const DATA_TABLES = [
  'auth_sessions',
  'email_verification_tokens',
  'password_reset_tokens',
  'audit_logs',
  'user_roles',
  'users',
  'employees',
];

/** Removes all test data so every test starts from an empty company. */
export async function resetData() {
  await sequelize.transaction(async (transaction) => {
    await sequelize.query('SET FOREIGN_KEY_CHECKS = 0', { transaction });
    for (const table of DATA_TABLES) {
      await sequelize.query(`DELETE FROM ${table}`, { transaction });
    }
    await sequelize.query('SET FOREIGN_KEY_CHECKS = 1', { transaction });
  });
}

export function buildApp(options = {}) {
  return createApp({ clientOrigin: ORIGIN, checkDatabase: async () => ({ latencyMs: 1 }), ...options });
}

let counter = 0;

/**
 * Creates an employee with a login.
 * @param {{ role?: 'ADMIN'|'MANAGER'|'EMPLOYEE', email?: string, password?: string|null,
 *           userStatus?: string, employeeStatus?: string, managerEmployeeId?: number|null }} [options]
 */
export async function createPerson({
  role = 'EMPLOYEE',
  email,
  password = PASSWORD,
  userStatus = password ? 'ACTIVE' : 'INVITED',
  employeeStatus = 'ACTIVE',
  managerEmployeeId = null,
} = {}) {
  counter += 1;
  const employee = await Employee.create({
    employeeCode: `T-${Date.now()}-${counter}`,
    firstName: 'Test',
    lastName: `Person ${counter}`,
    displayName: `Test Person ${counter}`,
    status: employeeStatus,
    managerEmployeeId,
  });
  const user = await User.create({
    employeeId: employee.id,
    email: email ?? `person${counter}.${Date.now()}@example.com`,
    passwordHash: password ? await hashPassword(password) : null,
    status: userStatus,
  });
  const roleRow = await Role.findOne({ where: { code: role } });
  await UserRole.create({ userId: user.id, roleId: roleRow.id });
  return { employee, user, password };
}

/** A supertest agent (keeps cookies like a browser) with a CSRF token ready. */
export async function newAgent(app) {
  const agent = request.agent(app);
  const res = await agent.get('/api/v1/auth/csrf');
  return { agent, csrfToken: res.body.data.csrfToken };
}

/** Signs a person in and returns an agent with their session cookie and the fresh CSRF token. */
export async function signIn(app, { user, password = PASSWORD }) {
  const { agent, csrfToken } = await newAgent(app);
  const res = await agent
    .post('/api/v1/auth/login')
    .set('Origin', ORIGIN)
    .set('X-CSRF-Token', csrfToken)
    .send({ email: user.email, password });
  if (res.status !== 200) throw new Error(`Sign-in failed in test: ${res.status} ${JSON.stringify(res.body)}`);
  return { agent, csrfToken: res.body.data.csrfToken, me: res.body.data };
}
