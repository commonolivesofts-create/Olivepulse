import { execFileSync } from 'node:child_process';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import path from 'node:path';
import { expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { PASSWORD, SERVER_DIR, TEST_ENV } from './env.js';

/** The people created by the set-up (see global-setup.js). */
export const company = () => JSON.parse(readFileSync(new URL('../.state/company.json', import.meta.url), 'utf8'));

/** Signs in from a signed-out browser (another person may have been signed in before in this test). */
export async function signIn(page, email, password = PASSWORD) {
  await page.context().clearCookies();
  await page.goto('/login');
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Sign in' }).click();
}
/** Home is shown: its greeting ("Good morning, …" since the 19 Nov Home redesign; "Welcome" before). */
export const welcome = (page) =>
  expect(
    page.locator('main').getByRole('heading', { level: 1, name: /^(Welcome|Good (morning|afternoon|evening))/ }),
  ).toBeVisible();

/** Calls the API from inside the page, with the page's session and security token (like the app does). */
export function api(page, method, url, body, headers = {}) {
  return page.evaluate(
    async ({ method, url, body, headers }) => {
      const csrf = document.cookie
        .split('; ')
        .find((c) => c.startsWith('op_csrf='))
        ?.split('=')[1];
      const res = await fetch(`/api/v1${url}`, {
        method,
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
          'X-CSRF-Token': csrf ?? '',
          ...headers,
        },
        body: body ? JSON.stringify(body) : undefined,
      });
      const type = res.headers.get('content-type') ?? '';
      return { status: res.status, body: type.includes('json') ? await res.json() : await res.text() };
    },
    { method, url, body, headers },
  );
}

/** The newest email saved in server/.mail for an address (development "file" mail transport). */
export function latestEmail(address) {
  const dir = path.join(SERVER_DIR, '.mail');
  const files = readdirSync(dir)
    .filter((f) => f.includes(address))
    .map((f) => path.join(dir, f))
    .sort((a, b) => statSync(a).mtimeMs - statSync(b).mtimeMs);
  if (files.length === 0) throw new Error(`No email for ${address}`);
  return readFileSync(files.at(-1), 'utf8')
    .replace(/=\r?\n/g, '')
    .replace(/=3D/g, '=');
}

/** One worker round on the test database, optionally pretending another time (npm run worker:once). */
export function workerOnce(pretendNow) {
  const args = ['src/worker.js', '--once', ...(pretendNow ? ['--now', pretendNow] : [])];
  return execFileSync(process.execPath, args, {
    cwd: SERVER_DIR,
    env: { ...process.env, ...TEST_ENV },
    encoding: 'utf8',
  });
}

/** The axe scan (WCAG 2.0–2.2 A/AA): fails on serious or critical problems (D-91). */
export async function expectAccessible(page, name) {
  const { violations } = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
    // Off by default in axe 4.13 ("experimental"): a control's name must contain its visible text (WCAG 2.5.3, voice control).
    .options({ rules: { 'label-content-name-mismatch': { enabled: true } } })
    .analyze();
  const serious = violations
    .filter((v) => ['serious', 'critical'].includes(v.impact))
    .map((v) => `${v.id}: ${v.help} (${v.nodes[0]?.target?.join(' ')})`);
  expect(serious, `${name} has accessibility problems`).toEqual([]);
}
