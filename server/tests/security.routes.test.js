import { readFileSync } from 'node:fs';
import { beforeAll, describe, expect, it } from 'vitest';
import { ORIGIN, buildApp, createPerson, newAgent, resetData, send, signIn } from './helpers.js';

/**
 * Route walker (5D-2, D-89, spec 10.1 "permission + data scope checks on every API path; deny by default"):
 * lists EVERY route of the app and checks that it is signed-in only (unless it is on the short public list),
 * that every change needs the CSRF token, that a person without the route's permission is refused before
 * anything else happens, and that the route is written down in the API inventory. A new route that forgets
 * one of these fails here.
 */
const app = buildApp({
  rateLimits: { login: 1000, activate: 1000, forgotPassword: 1000, resetPassword: 1000, reauth: 1000, mfa: 1000 },
});

/** Routes that work without signing in, on purpose. */
const PUBLIC = new Set([
  'GET /health',
  'GET /ready',
  'GET /branding',
  'GET /auth/csrf',
  'POST /auth/login',
  'POST /auth/activate',
  'POST /auth/mfa/verify',
  'POST /auth/forgot-password',
  'POST /auth/reset-password',
]);
const GUARDS = new Set(['requireAuth', 'requirePermission', 'requireAnyPermission', 'requireCollector']);
/** Machine routes for the biometric collector (Stage 9B): key in the Authorization header, no cookies, so no CSRF. */
const MACHINE = new Set([
  'POST /collector/v1/punches',
  'POST /collector/v1/heartbeat',
  'POST /collector/v1/recovery/:id/start',
  'POST /collector/v1/recovery/:id/finish',
]);

function listRoutes() {
  const routes = [];
  const walk = (stack) => {
    for (const layer of stack) {
      if (layer.route) {
        const handles = layer.route.stack.map((l) => l.handle);
        for (const method of Object.keys(layer.route.methods)) {
          routes.push({ method: method.toUpperCase(), path: layer.route.path, handles });
        }
      } else if (layer.handle?.stack) {
        walk(layer.handle.stack);
      }
    }
  };
  walk(app.router.stack);
  return routes;
}
const ROUTES = listRoutes();
const key = (r) => `${r.method} ${r.path}`;
const url = (r) => `/api/v1${r.path.replace(/:[A-Za-z]+/g, '1')}`;
const call = (agent, r) => agent[r.method.toLowerCase()](url(r));
const permissionOf = (r) => r.handles.find((h) => h.permissionKeys)?.permissionKeys ?? null;

let employee;
beforeAll(async () => {
  await resetData();
  const person = await createPerson({ role: 'EMPLOYEE' });
  employee = await signIn(app, { user: person.user });
});

describe('route walker (D-89)', () => {
  it('finds the routes', () => {
    expect(ROUTES.length).toBeGreaterThan(100);
    expect(ROUTES.filter((r) => PUBLIC.has(key(r)))).toHaveLength(PUBLIC.size);
  });

  it('every route that is not public has a sign-in or permission check (deny by default)', () => {
    const unguarded = ROUTES.filter(
      (r) => !PUBLIC.has(key(r)) && !r.handles.some((h) => h.permissionKeys || GUARDS.has(h.name)),
    );
    expect(unguarded.map(key)).toEqual([]);
  });

  it('answers 401 to every non-public route when signed out', async () => {
    const { agent, csrfToken } = await newAgent(app);
    const wrong = [];
    for (const r of ROUTES.filter((x) => !PUBLIC.has(key(x)))) {
      const res = await call(agent, r).set('Origin', ORIGIN).set('X-CSRF-Token', csrfToken);
      if (res.status !== 401) wrong.push(`${key(r)} → ${res.status}`);
    }
    expect(wrong).toEqual([]);
  });

  it('refuses every change without the CSRF token, also when signed in', async () => {
    const wrong = [];
    for (const r of ROUTES.filter((x) => x.method !== 'GET' && !MACHINE.has(key(x)))) {
      const res = await call(employee.agent, r).set('Origin', ORIGIN);
      if (res.body?.error?.code !== 'CSRF_INVALID') wrong.push(`${key(r)} → ${res.status} ${res.body?.error?.code}`);
    }
    expect(wrong).toEqual([]);
  });

  it('refuses a person without the permission, before reading any input', async () => {
    const have = new Set(employee.me.permissions);
    const wrong = [];
    let checked = 0;
    for (const r of ROUTES) {
      const needs = permissionOf(r);
      if (!needs) continue;
      const allowed = needs.all ? needs.all.every((k) => have.has(k)) : needs.any.some((k) => have.has(k));
      if (allowed) continue;
      checked += 1;
      const res = await send(employee, r.method.toLowerCase(), url(r)).send({});
      if (res.status !== 403) wrong.push(`${key(r)} → ${res.status} ${res.body?.error?.code}`);
    }
    expect(wrong).toEqual([]);
    expect(checked).toBeGreaterThan(50); // most routes are not for Employees: make sure they really were tried
  });

  it('checks the permission before validating the input', () => {
    const late = ROUTES.filter((r) => {
      const names = r.handles.map((h) => (h.permissionKeys ? 'permission' : h.name));
      const permission = names.indexOf('permission');
      const firstOther = names.findIndex((n) => n !== 'permission' && !GUARDS.has(n));
      return permission > -1 && firstOther > -1 && firstOther < permission && names[firstOther] !== 'limitExports';
    });
    expect(late.map(key)).toEqual([]);
  });

  it('every route is written down in the API inventory', () => {
    const inventory = readFileSync(new URL('../../docs/api/api-inventory.md', import.meta.url), 'utf8');
    const missing = ROUTES.filter((r) => !inventory.includes(`\`${r.path}\``)).map(key);
    expect(missing).toEqual([]);
  });
});
