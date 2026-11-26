import { beforeEach, describe, expect, it } from 'vitest';
import { AuditLog, EmailVerificationToken, User } from '../src/database/models/index.js';
import { createAdmin, CreateAdminError } from '../src/scripts/create-admin.js';
import {
  STAGE_2_MODULES,
  STAGE_3A_MODULES,
  STAGE_3B_MODULES,
  STAGE_3C_MODULES,
  STAGE_4A_MODULES,
  STAGE_4B_MODULES,
  STAGE_4C_MODULES,
  STAGE_4D_MODULES,
  STAGE_4E_MODULES,
  STAGE_5A_MODULES,
  STAGE_5D_MODULES,
  STAGE_6_MODULES,
  STAGE_7A_MODULES,
  STAGE_7B_MODULES,
  STAGE_7C_MODULES,
  STAGE_7D_MODULES,
  STAGE_7E_MODULES,
  STAGE_7F_MODULES,
  STAGE_8A_MODULES,
  STAGE_8C_MODULES,
  STAGE_9A_MODULES,
  STAGE_10A_MODULES,
  STAGE_10C_MODULES,
  STAGE_10D_MODULES,
  STAGE_10E_MODULES,
  STAGE_10F_MODULES,
  STAGE_10G_MODULES,
  STAGE_11A_MODULES,
  STAGE_11B_MODULES,
  STAGE_11C_MODULES,
  STAGE_11D_MODULES,
  STAGE_12A_MODULES,
  STAGE_12B_MODULES,
  STAGE_13B_MODULES,
  STAGE_15A_MODULES,
  permissionKeys,
} from '../src/database/accessCatalog.js';
import { ORIGIN, buildApp, newAgent, resetData, signIn } from './helpers.js';

const app = buildApp();
const NEW_PASSWORD = 'My-Own-Strong-Passphrase-1';

async function activate(token, password) {
  const { agent, csrfToken } = await newAgent(app);
  return agent
    .post('/api/v1/auth/activate')
    .set('Origin', ORIGIN)
    .set('X-CSRF-Token', csrfToken)
    .send({ token, password });
}

const tokenFrom = (url) => new URL(url).searchParams.get('token');

describe('npm run admin:create', () => {
  beforeEach(resetData);

  it('creates an invited Admin with a one-time activation link and no password', async () => {
    const result = await createAdmin({ firstName: 'Ada', lastName: 'Lovelace', email: 'Ada@Example.com' });

    expect(result.email).toBe('ada@example.com');
    expect(result.employeeCode).toBe('EMP-0001');
    expect(result.activationUrl).toMatch(/^http:\/\/localhost:5173\/activate\?token=/);

    const user = await User.findOne({ where: { email: 'ada@example.com' } });
    expect(user.status).toBe('INVITED');
    expect(user.passwordHash).toBeNull();

    // Only the hash of the token is stored.
    const stored = await EmailVerificationToken.findOne({ where: { userId: user.id } });
    expect(stored.tokenHash).not.toBe(tokenFrom(result.activationUrl));

    expect(await AuditLog.count({ where: { action: 'ADMIN_BOOTSTRAPPED' } })).toBe(1);
  });

  it('refuses a second Admin unless forced', async () => {
    await createAdmin({ firstName: 'Ada', lastName: 'Lovelace', email: 'ada@example.com' });
    await expect(createAdmin({ firstName: 'Bob', lastName: 'B', email: 'bob@example.com' })).rejects.toThrow(
      CreateAdminError,
    );
    const forced = await createAdmin({ firstName: 'Bob', lastName: 'B', email: 'bob@example.com', force: true });
    expect(forced.employeeCode).toBe('EMP-0002');
  });

  it('rejects invalid input', async () => {
    await expect(createAdmin({ firstName: '', lastName: 'X', email: 'not-an-email' })).rejects.toThrow(
      CreateAdminError,
    );
  });
});

describe('POST /api/v1/auth/activate', () => {
  beforeEach(resetData);

  it('activates the account once; the Admin can then sign in with all permissions', async () => {
    const { activationUrl, email } = await createAdmin({ firstName: 'Ada', lastName: 'L', email: 'ada@example.com' });
    const token = tokenFrom(activationUrl);

    const res = await activate(token, NEW_PASSWORD);
    expect(res.status).toBe(200);

    const user = await User.findOne({ where: { email } });
    expect(user.status).toBe('ACTIVE');
    expect(user.passwordHash).toMatch(/^\$argon2id\$/);

    const { me } = await signIn(app, { user, password: NEW_PASSWORD });
    expect(me.role.code).toBe('ADMIN');
    expect(me.permissions).toHaveLength(
      permissionKeys([
        ...STAGE_2_MODULES,
        ...STAGE_3A_MODULES,
        ...STAGE_3B_MODULES,
        ...STAGE_3C_MODULES,
        ...STAGE_4A_MODULES,
        ...STAGE_4B_MODULES,
        ...STAGE_4C_MODULES,
        ...STAGE_4D_MODULES,
        ...STAGE_4E_MODULES,
        ...STAGE_5A_MODULES,
        ...STAGE_5D_MODULES,
        ...STAGE_6_MODULES,
        ...STAGE_7A_MODULES,
        ...STAGE_7B_MODULES,
        ...STAGE_7C_MODULES,
        ...STAGE_7D_MODULES,
        ...STAGE_7E_MODULES,
        ...STAGE_7F_MODULES,
        ...STAGE_8A_MODULES,
        ...STAGE_8C_MODULES,
        ...STAGE_9A_MODULES,
        ...STAGE_10A_MODULES,
        ...STAGE_10C_MODULES,
        ...STAGE_10D_MODULES,
        ...STAGE_10E_MODULES,
        ...STAGE_10F_MODULES,
        ...STAGE_10G_MODULES,
        ...STAGE_11A_MODULES,
        ...STAGE_11B_MODULES,
        ...STAGE_11C_MODULES,
        ...STAGE_11D_MODULES,
        ...STAGE_12A_MODULES,
        ...STAGE_12B_MODULES,
        ...STAGE_13B_MODULES,
        ...STAGE_15A_MODULES,
      ]).length,
    );

    const reused = await activate(token, 'Another-Strong-Passphrase-2');
    expect(reused.status).toBe(400);
    expect(reused.body.error.code).toBe('INVALID_TOKEN');
  });

  it('rejects an expired link', async () => {
    const { activationUrl } = await createAdmin({ firstName: 'Ada', lastName: 'L', email: 'ada@example.com' });
    await EmailVerificationToken.update({ expiresAt: new Date(Date.now() - 1000) }, { where: {} });

    const res = await activate(tokenFrom(activationUrl), NEW_PASSWORD);
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('INVALID_TOKEN');
  });

  it('rejects a made-up token', async () => {
    const res = await activate('x'.repeat(43), NEW_PASSWORD);
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('INVALID_TOKEN');
  });

  it('applies the password policy and keeps the link usable after a rejected password', async () => {
    const { activationUrl } = await createAdmin({ firstName: 'Ada', lastName: 'L', email: 'ada@example.com' });
    const token = tokenFrom(activationUrl);

    const weak = await activate(token, 'short');
    expect(weak.status).toBe(400);
    expect(weak.body.error.code).toBe('VALIDATION_ERROR');
    expect(weak.body.error.details[0].field).toBe('password');

    expect((await activate(token, NEW_PASSWORD)).status).toBe(200);
  });
});
