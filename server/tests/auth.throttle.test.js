import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { AuditLog } from '../src/database/models/index.js';
import {
  LOGIN_THROTTLE,
  createLoginThrottle,
  loginThrottle,
  waitInWords,
} from '../src/services/loginThrottle.service.js';
import { ORIGIN, PASSWORD, buildApp, createPerson, newAgent, resetData } from './helpers.js';

/**
 * Per-account sign-in slowdown (finding A-1, risk R-23, Stage 5E). Every attempt comes from a DIFFERENT address
 * (one trusted proxy, like production behind Nginx), so the per-IP limit never applies: only the account slowdown
 * can stop the guessing. A pretend clock replaces real waiting.
 */
const app = buildApp({ trustProxy: 1 });
let ip = 0;
async function attempt(email, password) {
  ip += 1;
  const from = `198.51.100.${ip % 250}`;
  const { agent, csrfToken } = await newAgent(app);
  return agent
    .post('/api/v1/auth/login')
    .set('X-Forwarded-For', from)
    .set('Origin', ORIGIN)
    .set('X-CSRF-Token', csrfToken)
    .send({ email, password });
}
const failedLogins = () => AuditLog.count({ where: { action: 'LOGIN_FAILED' } });

describe('per-account sign-in slowdown (A-1)', () => {
  let now;
  beforeEach(async () => {
    await resetData();
    now = Date.now();
    loginThrottle.useClock(() => now);
  });
  afterEach(() => loginThrottle.useClock(null));

  it('lets the first 5 wrong passwords through, then makes the account wait — from any computer', async () => {
    const { user } = await createPerson();
    for (let i = 0; i < LOGIN_THROTTLE.freeFailures + 1; i += 1) {
      expect((await attempt(user.email, 'wrong-password')).status).toBe(401);
    }
    const slowed = await attempt(user.email, PASSWORD);
    expect(slowed.status).toBe(429);
    expect(slowed.body.error.code).toBe('LOGIN_SLOWED');
    expect(slowed.body.error.message).toBe(
      'Too many wrong passwords for this account. Please wait 15 seconds and try again.',
    );
    expect(slowed.body.error.details).toEqual({ retryAfterSeconds: 15 });
  });

  it('never locks out: after the wait, the right password works, and a success clears the count', async () => {
    const { user } = await createPerson();
    for (let i = 0; i < 6; i += 1) await attempt(user.email, 'wrong-password');
    now += 15 * 1000;
    expect((await attempt(user.email, PASSWORD)).status).toBe(200);
    // The count starts again: 5 more wrong passwords are free.
    for (let i = 0; i < 5; i += 1) expect((await attempt(user.email, 'wrong-password')).status).toBe(401);
    expect((await attempt(user.email, PASSWORD)).status).toBe(200);
  });

  it('does not even check the password while the account waits', async () => {
    const { user } = await createPerson();
    for (let i = 0; i < 6; i += 1) await attempt(user.email, 'wrong-password');
    const before = await failedLogins();
    expect((await attempt(user.email, 'another-guess')).status).toBe(429);
    expect((await attempt(user.email, PASSWORD)).status).toBe(429);
    // No password was tried: nothing new was recorded as a failed sign-in.
    expect(await failedLogins()).toBe(before);
  });

  it('doubles the wait after each further wrong password, up to 15 minutes', async () => {
    const { user } = await createPerson();
    for (let i = 0; i < 6; i += 1) await attempt(user.email, 'wrong-password');
    const waits = [];
    for (let i = 0; i < 10; i += 1) {
      const slowed = await attempt(user.email, 'wrong-password');
      const seconds = slowed.body.error.details.retryAfterSeconds;
      waits.push(seconds);
      now += seconds * 1000; // wait it out, then guess wrong again
      expect((await attempt(user.email, 'wrong-password')).status).toBe(401);
    }
    expect(waits.slice(0, 6)).toEqual([15, 30, 60, 120, 240, 480]);
    expect(Math.max(...waits)).toBe(15 * 60);
  });

  it('treats an address without an account exactly the same (nothing reveals which addresses exist)', async () => {
    const unknown = 'nobody.here@example.com';
    for (let i = 0; i < 6; i += 1) expect((await attempt(unknown, 'wrong-password')).status).toBe(401);
    const slowed = await attempt(unknown, 'wrong-password');
    expect(slowed.status).toBe(429);
    expect(slowed.body.error.message).toBe(
      'Too many wrong passwords for this account. Please wait 15 seconds and try again.',
    );
  });

  it('counts the same address in any letter case, and forgets failures after 15 quiet minutes', async () => {
    const { user } = await createPerson();
    for (let i = 0; i < 5; i += 1) await attempt(user.email.toUpperCase(), 'wrong-password');
    now += 16 * 60 * 1000;
    // The old failures have run out: a 6th wrong password does not cause a wait.
    expect((await attempt(user.email, 'wrong-password')).status).toBe(401);
    expect((await attempt(user.email, 'wrong-password')).status).toBe(401);
  });

  it('keeps other accounts unaffected', async () => {
    const { user: target } = await createPerson();
    const { user: colleague } = await createPerson();
    for (let i = 0; i < 6; i += 1) await attempt(target.email, 'wrong-password');
    expect((await attempt(target.email, PASSWORD)).status).toBe(429);
    expect((await attempt(colleague.email, PASSWORD)).status).toBe(200);
  });
});

describe('the throttle itself', () => {
  it('remembers only a limited number of addresses (a flood cannot fill the memory)', () => {
    const throttle = createLoginThrottle({ limits: { maxEntries: 3 } });
    for (const n of [1, 2, 3, 4, 5]) throttle.recordFailure(`person${n}@example.com`);
    expect(throttle.size).toBe(3);
  });

  it('writes the wait in words', () => {
    expect(waitInWords(1000)).toBe('1 second');
    expect(waitInWords(15000)).toBe('15 seconds');
    expect(waitInWords(60000)).toBe('1 minute');
    expect(waitInWords(61000)).toBe('2 minutes');
    expect(waitInWords(15 * 60 * 1000)).toBe('15 minutes');
  });
});
