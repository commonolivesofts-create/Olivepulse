import { beforeEach, describe, expect, it } from 'vitest';
import { AuditLog, EmailVerificationToken, User } from '../src/database/models/index.js';
import {
  ORIGIN,
  buildApp,
  createPerson,
  newAgent,
  resetData,
  send,
  sentMail,
  signIn,
  tokenFromLastEmail,
} from './helpers.js';

const app = buildApp();

const newEmployee = (overrides = {}) => ({
  firstName: 'Grace',
  lastName: 'Hopper',
  email: 'Grace.Hopper@Example.com',
  jobTitle: 'Engineer',
  hiredOn: '2026-10-01',
  roleCode: 'EMPLOYEE',
  dailyRequirementOverride: 'EXEMPT',
  ...overrides,
});

describe('POST /api/v1/employees (AC-01)', () => {
  let admin;
  let adminSession;

  beforeEach(async () => {
    await resetData();
    admin = await createPerson({ role: 'ADMIN' });
    adminSession = await signIn(app, { user: admin.user });
  });

  it('creates employee + invited login in one step and emails a working activation link', async () => {
    const res = await send(adminSession, 'post', '/api/v1/employees').send(
      newEmployee({ managerEmployeeId: Number(admin.employee.id) }),
    );

    expect(res.status).toBe(201);
    expect(res.body.data).toMatchObject({
      displayName: 'Grace Hopper',
      email: 'grace.hopper@example.com',
      accountStatus: 'INVITED',
      role: { code: 'EMPLOYEE' },
      manager: { id: Number(admin.employee.id) },
      reportingRequirement: { override: 'EXEMPT', required: false, source: 'OVERRIDE' },
      invitation: { sent: true },
    });
    expect(res.body.data.employeeCode).toMatch(/^EMP-\d{4}$/);

    // The email has a link, not a password.
    expect(sentMail).toHaveLength(1);
    expect(sentMail[0].to).toBe('grace.hopper@example.com');
    expect(sentMail[0].subject).toBe('Activate your OlivePulse account');
    expect(sentMail[0].text).not.toMatch(/password:/i);

    // The link activates the account.
    const { agent, csrfToken } = await newAgent(app);
    const activate = await agent
      .post('/api/v1/auth/activate')
      .set('Origin', ORIGIN)
      .set('X-CSRF-Token', csrfToken)
      .send({ token: tokenFromLastEmail(), password: 'Grace-Strong-Passphrase-9' });
    expect(activate.status).toBe(200);

    const user = await User.findOne({ where: { email: 'grace.hopper@example.com' } });
    expect(user.status).toBe('ACTIVE');
    expect(await AuditLog.count({ where: { action: 'EMPLOYEE_CREATED' } })).toBe(1);
    expect(await AuditLog.count({ where: { action: 'INVITATION_SENT' } })).toBe(1);
  });

  it('rejects a duplicate email or employee code with 409', async () => {
    await send(adminSession, 'post', '/api/v1/employees').send(newEmployee({ employeeCode: 'OS-100' }));

    const sameEmail = await send(adminSession, 'post', '/api/v1/employees').send(
      newEmployee({ email: 'grace.hopper@example.com' }),
    );
    expect(sameEmail.status).toBe(409);
    expect(sameEmail.body.error.details[0].field).toBe('email');

    const sameCode = await send(adminSession, 'post', '/api/v1/employees').send(
      newEmployee({ email: 'other@example.com', employeeCode: 'OS-100' }),
    );
    expect(sameCode.status).toBe(409);
    expect(sameCode.body.error.details[0].field).toBe('employeeCode');
  });

  it('only accepts an active Manager or Admin as the reporting manager (D-17)', async () => {
    const plainEmployee = await createPerson({ role: 'EMPLOYEE' });
    const res = await send(adminSession, 'post', '/api/v1/employees').send(
      newEmployee({ managerEmployeeId: Number(plainEmployee.employee.id) }),
    );
    expect(res.status).toBe(400);
    expect(res.body.error.details[0].field).toBe('managerEmployeeId');
  });

  it('validates required fields and rejects unknown ones', async () => {
    const res = await send(adminSession, 'post', '/api/v1/employees').send({ email: 'bad', isAdmin: true });
    expect(res.status).toBe(400);
    const fields = res.body.error.details.map((d) => d.field);
    expect(fields).toEqual(expect.arrayContaining(['firstName', 'lastName', 'email']));
  });

  it('is forbidden for Managers and Employees', async () => {
    const manager = await createPerson({ role: 'MANAGER' });
    const employee = await createPerson({ role: 'EMPLOYEE' });
    for (const person of [manager, employee]) {
      const session = await signIn(app, { user: person.user });
      const res = await send(session, 'post', '/api/v1/employees').send(newEmployee());
      expect(res.status).toBe(403);
    }
    expect(sentMail).toHaveLength(0);
  });

  it('suggests the next employee code in the form options', async () => {
    const res = await adminSession.agent.get('/api/v1/employees/form-options');
    expect(res.status).toBe(200);
    expect(res.body.data.nextEmployeeCode).toMatch(/^EMP-\d{4}$/);
    expect(res.body.data.roles.map((r) => r.code)).toEqual(['ADMIN', 'MANAGER', 'EMPLOYEE', 'HR_ADMIN', 'PAYROLL_ADMIN']);
  });
});

describe('POST /api/v1/employees/:id/resend-invite', () => {
  beforeEach(resetData);

  it('sends a new link and makes the old one stop working', async () => {
    const admin = await createPerson({ role: 'ADMIN' });
    const adminSession = await signIn(app, { user: admin.user });
    const created = await send(adminSession, 'post', '/api/v1/employees').send(newEmployee());
    const oldToken = tokenFromLastEmail();

    const resend = await send(adminSession, 'post', `/api/v1/employees/${created.body.data.id}/resend-invite`);
    expect(resend.status).toBe(200);
    expect(sentMail).toHaveLength(2);
    const newToken = tokenFromLastEmail();
    expect(newToken).not.toBe(oldToken);

    const { agent, csrfToken } = await newAgent(app);
    const activate = (token) =>
      agent
        .post('/api/v1/auth/activate')
        .set('Origin', ORIGIN)
        .set('X-CSRF-Token', csrfToken)
        .send({ token, password: 'Grace-Strong-Passphrase-9' });
    expect((await activate(oldToken)).status).toBe(400);
    expect((await activate(newToken)).status).toBe(200);

    // Once active, there is nothing to resend.
    const again = await send(adminSession, 'post', `/api/v1/employees/${created.body.data.id}/resend-invite`);
    expect(again.status).toBe(400);
    expect(await EmailVerificationToken.count({ where: { usedAt: null } })).toBe(0);
  });
});
