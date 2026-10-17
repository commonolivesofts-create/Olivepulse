/**
 * Speed test (5D-3, D-92, spec 10.2: "p95 API list/report latency under 2 seconds for 500 employees and 50
 * concurrent users"). Starts its own API on port 4300 against the TEST database filled by `npm run perf:seed`,
 * signs in as the perf Admin and a perf Manager, and sends 50 simultaneous users at each list and report for
 * 10 seconds. Prints a table (also saved as perf/results.md). Run inside server/:
 *   npm run perf:measure
 * It refuses any database whose name does not end in "_test".
 */
import { spawn } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import autocannon from 'autocannon';
import { env } from '../src/config/env.js';

if (!/_test$/.test(env.db.name)) {
  console.error(`Refusing: DB_NAME "${env.db.name}" must end in "_test". Use DB_NAME=olivepulse_test.`);
  process.exit(1);
}

const PORT = 4300;
const BASE = `http://localhost:${PORT}`;
const ORIGIN = 'http://localhost:5199';
const PASSWORD = 'Perf-Test-Only-Passphrase-1';
const CONNECTIONS = Number(process.env.PERF_CONNECTIONS ?? 50);
const SECONDS = Number(process.env.PERF_SECONDS ?? 10);
const TARGET_MS = 2000;

const ENDPOINTS = [
  ['Employees list', '/employees?limit=25'],
  ['Tasks list (all)', '/tasks?view=all&limit=20'],
  ['Projects list', '/projects?limit=25'],
  ['Team monitor (today)', '/daily-reports/team/day'],
  ['Daily submission register (this month)', '/reports/daily-compliance?period=this_month'],
  ['Daily submission register (last month)', '/reports/daily-compliance?period=last_month'],
  ['Employee work summary (this month)', '/reports/employees?period=this_month'],
  ['Task performance (this month)', '/reports/tasks?period=this_month'],
  ['Project progress', '/reports/projects'],
  ['Team capacity', '/reports/team-capacity'],
  ['Activity (audit)', '/reports/activity?period=this_month'],
  ['Home dashboard', '/reports/dashboard'],
];

async function signIn(email) {
  const csrf = await fetch(`${BASE}/api/v1/auth/csrf`);
  const csrfCookie = csrf.headers
    .getSetCookie()
    .find((c) => c.startsWith('op_csrf='))
    .split(';')[0];
  const token = (await csrf.json()).data.csrfToken;
  const res = await fetch(`${BASE}/api/v1/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Origin: ORIGIN, 'X-CSRF-Token': token, Cookie: csrfCookie },
    body: JSON.stringify({ email, password: PASSWORD }),
  });
  if (res.status !== 200) throw new Error(`Sign-in failed for ${email}: ${res.status} (run npm run perf:seed first)`);
  const session = res.headers
    .getSetCookie()
    .find((c) => c.startsWith('op_session='))
    .split(';')[0];
  return `${session}; ${csrfCookie}`;
}

function run(options, cookie) {
  return new Promise((resolve, reject) => {
    autocannon(
      { connections: CONNECTIONS, duration: SECONDS, ...options, headers: { cookie, accept: 'application/json' } },
      (err, result) => (err ? reject(err) : resolve(result)),
    );
  });
}

async function waitForApi() {
  for (let i = 0; i < 60; i += 1) {
    try {
      if ((await fetch(`${BASE}/api/v1/health`)).ok) return;
    } catch {
      // not up yet
    }
    await new Promise((r) => setTimeout(r, 500));
  }
  throw new Error('The API did not start.');
}

/** Waits until the API and its database answer quickly again, so a slow line does not spoil the next one. */
async function waitUntilIdle() {
  for (let i = 0; i < 120; i += 1) {
    const started = Date.now();
    await fetch(`${BASE}/api/v1/ready`); // asks the database too, so it waits until queued queries are done
    if (Date.now() - started < 100) return;
    await new Promise((r) => setTimeout(r, 1000));
  }
}

const line = (ok, who, name, r) =>
  `| ${ok ? '✅' : '❌'} | ${who} | ${name} | ${r.latency.p50} | ${r.latency.p90} | ${r.latency.p97_5} | ${r.latency.p99} | ${Math.round(r.requests.average)} | ${r.non2xx + r.errors + r.timeouts} |`;
const HEADER = [
  '| OK | As | Endpoint | p50 ms | p90 ms | p97.5 ms | p99 ms | answers/s | errors |',
  '|---|---|---|---|---|---|---|---|---|',
];

/**
 * Realistic use (the spec's target): 50 people at once, each opening a page about every 5 seconds — 10
 * requests per second in total, going through all lists and reports in turn. 40 of them use a Manager
 * account and 10 the Admin account (Admins see everyone, so their reports are the heaviest).
 */
async function realistic(users) {
  const paths = (who) =>
    ENDPOINTS.filter(([, path]) => who === 'Admin' || !path.startsWith('/reports/activity')).map(([, path]) => ({
      path: `/api/v1${path}`,
    }));
  const seconds = Number(process.env.PERF_MIX_SECONDS ?? 60);
  const [manager, admin] = await Promise.all([
    run({ url: BASE, requests: paths('Manager'), connections: 40, overallRate: 8, duration: seconds }, users.Manager),
    run({ url: BASE, requests: paths('Admin'), connections: 10, overallRate: 2, duration: seconds }, users.Admin),
  ]);
  return [
    line(
      manager.latency.p97_5 < TARGET_MS && manager.non2xx + manager.errors === 0,
      'Manager ×40',
      'mix of all lists and reports',
      manager,
    ),
    line(
      admin.latency.p97_5 < TARGET_MS && admin.non2xx + admin.errors === 0,
      'Admin ×10',
      'mix of all lists and reports',
      admin,
    ),
  ];
}

const api = spawn(process.execPath, ['src/index.js'], {
  env: {
    ...process.env,
    PORT: String(PORT),
    CLIENT_ORIGIN: ORIGIN,
    APP_URL: ORIGIN,
    NODE_ENV: 'test',
    LOG_LEVEL: 'warn',
  },
  stdio: ['ignore', 'ignore', 'inherit'],
});
try {
  await waitForApi();
  const users = { Admin: await signIn('perf.admin@example.com'), Manager: await signIn('perf.manager@example.com') };
  const mix = await realistic(users);
  console.log(mix.join('\n'));
  const stress = [];
  if (process.env.PERF_STRESS !== '0') {
    for (const [who, cookie] of Object.entries(users)) {
      for (const [name, path] of ENDPOINTS) {
        if (who === 'Manager' && path.startsWith('/reports/activity')) continue; // Admin only
        await waitUntilIdle();
        const r = await run({ url: `${BASE}/api/v1${path}` }, cookie);
        stress.push(line(r.non2xx + r.errors + r.timeouts === 0 && r.latency.p97_5 < TARGET_MS, who, name, r));
        console.log(stress.at(-1));
      }
    }
  }
  const table = [
    '## Realistic use (target)',
    '',
    `50 people at once, about one page every 5 seconds each (10 requests per second), through all lists and reports. Target: 97.5% of answers under ${TARGET_MS} ms (stricter than the spec's 95%).`,
    '',
    ...HEADER,
    ...mix,
    '',
    '## Stress (for information)',
    '',
    `${CONNECTIONS} requests in flight at the same time on ONE page, non-stop for ${SECONDS} s — far more than real use.`,
    '',
    ...HEADER,
    ...stress,
  ].join('\n');
  writeFileSync(new URL('./results.md', import.meta.url), `${table}\n`);
  console.log(`\n${table}`);
} finally {
  api.kill();
}
