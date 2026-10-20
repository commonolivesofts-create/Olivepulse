import { beforeEach, describe, expect, it } from 'vitest';
import { AuditLog } from '../src/database/models/index.js';
import {
  STAGE_2_ROLE_GRANTS,
  STAGE_3A_ROLE_GRANTS,
  STAGE_3B_ROLE_GRANTS,
  STAGE_3C_ROLE_GRANTS,
  STAGE_4A_ROLE_GRANTS,
  STAGE_4C_ROLE_GRANTS,
  STAGE_5A_ROLE_GRANTS,
  STAGE_6_ROLE_GRANTS,
} from '../src/database/accessCatalog.js';
import { ORIGIN, PASSWORD, buildApp, createPerson, newAgent, resetData, signIn } from './helpers.js';

const app = buildApp();

async function attemptLogin(email, password, testApp = app) {
  const { agent, csrfToken } = await newAgent(testApp);
  return agent
    .post('/api/v1/auth/login')
    .set('Origin', ORIGIN)
    .set('X-CSRF-Token', csrfToken)
    .send({ email, password });
}

describe('POST /api/v1/auth/login', () => {
  beforeEach(resetData);

  it('signs in with the right password, sets an HttpOnly session cookie and returns the user', async () => {
    const { user } = await createPerson({ role: 'MANAGER' });
    const res = await attemptLogin(user.email.toUpperCase(), PASSWORD);

    expect(res.status).toBe(200);
    expect(res.body.data.user.email).toBe(user.email);
    expect(res.body.data.role.code).toBe('MANAGER');
    expect(res.body.data.permissions).toContain('employees.view');
    expect(res.body.data.user).not.toHaveProperty('passwordHash');

    const sessionCookie = res.headers['set-cookie'].find((c) => c.startsWith('op_session='));
    expect(sessionCookie).toMatch(/HttpOnly/);
    expect(sessionCookie).toMatch(/SameSite=Lax/);

    const audit = await AuditLog.findOne({ where: { action: 'LOGIN_SUCCEEDED', resourceId: String(user.id) } });
    expect(audit).not.toBeNull();
  });

  it('gives the same answer for a wrong password and an unknown email', async () => {
    const { user } = await createPerson();
    const wrongPassword = await attemptLogin(user.email, 'not-the-password');
    const unknownEmail = await attemptLogin('nobody@example.com', 'whatever-password');

    expect(wrongPassword.status).toBe(401);
    expect(unknownEmail.status).toBe(401);
    expect(wrongPassword.body.error).toEqual(unknownEmail.body.error);
    expect(wrongPassword.body.error.code).toBe('INVALID_CREDENTIALS');
  });

  it('refuses an invited account that has not chosen a password yet', async () => {
    const { user } = await createPerson({ password: null });
    const res = await attemptLogin(user.email, 'any-password-at-all');
    expect(res.status).toBe(401);
  });

  it('refuses a disabled account (AC-02)', async () => {
    const { user } = await createPerson({ userStatus: 'DISABLED' });
    const res = await attemptLogin(user.email, PASSWORD);
    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('ACCOUNT_DISABLED');
  });

  it('refuses an account whose employee record is inactive (AC-02)', async () => {
    const { user } = await createPerson({ employeeStatus: 'INACTIVE' });
    const res = await attemptLogin(user.email, PASSWORD);
    expect(res.status).toBe(403);
  });

  it('validates the request body', async () => {
    const res = await attemptLogin('not-an-email', '');
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
    expect(res.body.error.details.map((d) => d.field)).toEqual(['email', 'password']);
  });

  it('limits repeated attempts', async () => {
    const limitedApp = buildApp({ rateLimits: { login: 3 } });
    for (let i = 0; i < 3; i += 1) {
      await attemptLogin('nobody@example.com', 'wrong-password', limitedApp);
    }
    const res = await attemptLogin('nobody@example.com', 'wrong-password', limitedApp);
    expect(res.status).toBe(429);
    expect(res.body.error.code).toBe('RATE_LIMITED');
  });
});

describe('CSRF protection', () => {
  beforeEach(resetData);

  it('rejects a state-changing request without the CSRF token', async () => {
    const { agent } = await newAgent(app);
    const res = await agent.post('/api/v1/auth/login').send({ email: 'a@example.com', password: 'x' });
    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('CSRF_INVALID');
  });

  it('rejects a request from another website', async () => {
    const { agent, csrfToken } = await newAgent(app);
    const res = await agent
      .post('/api/v1/auth/login')
      .set('Origin', 'https://evil.example')
      .set('X-CSRF-Token', csrfToken)
      .send({ email: 'a@example.com', password: 'x' });
    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('CSRF_INVALID');
  });

  it('requires the token on signed-in requests too', async () => {
    const { user } = await createPerson();
    const { agent } = await signIn(app, { user });
    const res = await agent.post('/api/v1/auth/logout');
    expect(res.status).toBe(403);
  });
});

describe('GET /api/v1/auth/me', () => {
  beforeEach(resetData);

  it('returns 401 when signed out', async () => {
    const { agent } = await newAgent(app);
    const res = await agent.get('/api/v1/auth/me');
    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe('UNAUTHENTICATED');
  });

  it('includes the manager and the permissions of the role', async () => {
    const { employee: manager } = await createPerson({ role: 'MANAGER' });
    const { user } = await createPerson({ role: 'EMPLOYEE', managerEmployeeId: manager.id });
    const { agent } = await signIn(app, { user });

    const res = await agent.get('/api/v1/auth/me');
    expect(res.status).toBe(200);
    expect(res.body.data.employee.manager).toEqual({ id: Number(manager.id), displayName: manager.displayName });
    expect(res.body.data.permissions).toEqual(
      [
        ...STAGE_2_ROLE_GRANTS.EMPLOYEE,
        ...STAGE_3A_ROLE_GRANTS.EMPLOYEE,
        ...STAGE_3B_ROLE_GRANTS.EMPLOYEE,
        ...STAGE_3C_ROLE_GRANTS.EMPLOYEE,
        ...STAGE_4A_ROLE_GRANTS.EMPLOYEE,
        ...STAGE_4C_ROLE_GRANTS.EMPLOYEE,
        ...STAGE_5A_ROLE_GRANTS.EMPLOYEE,
        ...STAGE_6_ROLE_GRANTS.EMPLOYEE,
      ].sort(),
    );
  });
});
