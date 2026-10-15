import { beforeEach, describe, expect, it } from 'vitest';
import { AuthSession } from '../src/database/models/index.js';
import { ORIGIN, PASSWORD, buildApp, createPerson, resetData, signIn } from './helpers.js';

const app = buildApp();

/** Sends a state-changing request with the headers a browser would send. */
const send = (agent, csrfToken, method, url) => agent[method](url).set('Origin', ORIGIN).set('X-CSRF-Token', csrfToken);

describe('sessions', () => {
  beforeEach(resetData);

  it('logout ends the session', async () => {
    const { user } = await createPerson();
    const { agent, csrfToken } = await signIn(app, { user });

    expect((await send(agent, csrfToken, 'post', '/api/v1/auth/logout')).status).toBe(200);
    expect((await agent.get('/api/v1/auth/me')).status).toBe(401);
  });

  it('expires after the idle timeout', async () => {
    const { user } = await createPerson();
    const { agent, me } = await signIn(app, { user });
    await AuthSession.update(
      { lastSeenAt: new Date(Date.now() - 3 * 60 * 60 * 1000) },
      { where: { id: me.session.id } },
    );

    expect((await agent.get('/api/v1/auth/me')).status).toBe(401);
    const session = await AuthSession.findByPk(me.session.id);
    expect(session.revokedReason).toBe('IDLE_TIMEOUT');
  });

  it('expires after the absolute timeout even when active', async () => {
    const { user } = await createPerson();
    const { agent, me } = await signIn(app, { user });
    await AuthSession.update({ expiresAt: new Date(Date.now() - 1000) }, { where: { id: me.session.id } });

    expect((await agent.get('/api/v1/auth/me')).status).toBe(401);
    expect((await AuthSession.findByPk(me.session.id)).revokedReason).toBe('ABSOLUTE_TIMEOUT');
  });

  it('ends existing sessions when the account is disabled (AC-02)', async () => {
    const { user } = await createPerson();
    const { agent } = await signIn(app, { user });
    await user.update({ status: 'DISABLED' });

    expect((await agent.get('/api/v1/auth/me')).status).toBe(401);
  });

  it('lists own sessions and signs out other devices', async () => {
    const { user } = await createPerson();
    const laptop = await signIn(app, { user });
    const phone = await signIn(app, { user });

    const list = await laptop.agent.get('/api/v1/auth/sessions');
    expect(list.status).toBe(200);
    expect(list.body.data).toHaveLength(2);
    expect(list.body.data.filter((s) => s.current)).toHaveLength(1);

    const res = await send(laptop.agent, laptop.csrfToken, 'post', '/api/v1/auth/sessions/revoke-others');
    expect(res.body.data.revoked).toBe(1);
    expect((await phone.agent.get('/api/v1/auth/me')).status).toBe(401);
    expect((await laptop.agent.get('/api/v1/auth/me')).status).toBe(200);
  });

  it("cannot sign out someone else's session (returns 404)", async () => {
    const alice = await createPerson();
    const bob = await createPerson();
    const aliceSession = await signIn(app, { user: alice.user });
    const bobSession = await signIn(app, { user: bob.user });

    const res = await send(
      aliceSession.agent,
      aliceSession.csrfToken,
      'delete',
      `/api/v1/auth/sessions/${bobSession.me.session.id}`,
    );
    expect(res.status).toBe(404);
    expect((await bobSession.agent.get('/api/v1/auth/me')).status).toBe(200);
  });
});

describe('POST /api/v1/auth/change-password', () => {
  beforeEach(resetData);

  it('changes the password and signs out other devices', async () => {
    const { user } = await createPerson();
    const laptop = await signIn(app, { user });
    const phone = await signIn(app, { user });
    const newPassword = 'A-Brand-New-Passphrase-77';

    const res = await send(laptop.agent, laptop.csrfToken, 'post', '/api/v1/auth/change-password').send({
      currentPassword: PASSWORD,
      newPassword,
    });
    expect(res.status).toBe(200);
    expect((await phone.agent.get('/api/v1/auth/me')).status).toBe(401);
    expect((await laptop.agent.get('/api/v1/auth/me')).status).toBe(200);

    await expect(signIn(app, { user, password: PASSWORD })).rejects.toThrow();
    await expect(signIn(app, { user, password: newPassword })).resolves.toBeTruthy();
  });

  it('requires the correct current password and a strong new one', async () => {
    const { user } = await createPerson();
    const { agent, csrfToken } = await signIn(app, { user });

    const wrongCurrent = await send(agent, csrfToken, 'post', '/api/v1/auth/change-password').send({
      currentPassword: 'wrong',
      newPassword: 'A-Brand-New-Passphrase-77',
    });
    expect(wrongCurrent.status).toBe(400);
    expect(wrongCurrent.body.error.details[0].field).toBe('currentPassword');

    const weak = await send(agent, csrfToken, 'post', '/api/v1/auth/change-password').send({
      currentPassword: PASSWORD,
      newPassword: 'password1234',
    });
    expect(weak.status).toBe(400);
    expect(weak.body.error.details[0].field).toBe('newPassword');
  });
});

describe('/api/v1/me/profile', () => {
  beforeEach(resetData);

  it('lets a user change safe fields only', async () => {
    const { user } = await createPerson();
    const { agent, csrfToken } = await signIn(app, { user });

    const ok = await send(agent, csrfToken, 'patch', '/api/v1/me/profile').send({
      displayName: 'Sam',
      phone: '+92 300 1234567',
    });
    expect(ok.status).toBe(200);
    expect(ok.body.data.displayName).toBe('Sam');

    const blocked = await send(agent, csrfToken, 'patch', '/api/v1/me/profile').send({ jobTitle: 'CEO' });
    expect(blocked.status).toBe(400);
  });
});
