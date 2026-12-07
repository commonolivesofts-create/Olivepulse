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
/**
 * Home is shown: its greeting ("Good morning, …"). People with the workspace switch first see the app chooser
 * (Stage 17B/18I); this picks Task Operations there, so every test starts on the Tasks Home as before.
 */
export async function welcome(page) {
  const greeting = page
    .locator('main')
    .getByRole('heading', { level: 1, name: /^(Welcome|Good (morning|afternoon|evening))/ });
  await expect(greeting).toBeVisible();
  if (page.url().includes('/choose-app')) {
    await page.getByRole('button', { name: /Task Operations/ }).click();
    await expect(page).not.toHaveURL(/choose-app/);
    await expect(greeting).toBeVisible();
  }
}

/**
 * The real <select> behind a dropdown (Stage 18G SelectMenu): the labelled control is a button, and the hidden native
 * select with the same name and value sits just before it. Tests set values on it (force: it is visually hidden).
 */
export const nativeSelect = (combobox) => combobox.locator('xpath=preceding-sibling::select[1]');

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
/**
 * Stage 18 brief colours below WCAG AA that the product owner accepted (docs/architecture/stage-18-plan.md, "Known
 * contrast failures"): text in these colours, or white text on these fills. Any other contrast failure still fails.
 */
const ACCEPTED_TEXT = new Set(['#059669', '#0d9488', '#94a3b8', '#64748b', '#d97706', '#dc2626', '#4f46e5']);
const ACCEPTED_FILL = new Set(['#059669', '#0d9488']);
const acceptedContrast = (node) => {
  const data = node.any?.[0]?.data ?? {};
  const fg = String(data.fgColor ?? '').toLowerCase();
  const bg = String(data.bgColor ?? '').toLowerCase();
  return ACCEPTED_TEXT.has(fg) || (fg === '#ffffff' && ACCEPTED_FILL.has(bg));
};

export async function expectAccessible(page, name) {
  const { violations } = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
    // Off by default in axe 4.13 ("experimental"): a control's name must contain its visible text (WCAG 2.5.3, voice control).
    .options({ rules: { 'label-content-name-mismatch': { enabled: true } } })
    .analyze();
  const serious = violations
    .map((v) => (v.id === 'color-contrast' ? { ...v, nodes: v.nodes.filter((n) => !acceptedContrast(n)) } : v))
    .filter((v) => v.nodes.length > 0)
    .filter((v) => ['serious', 'critical'].includes(v.impact))
    .map((v) => `${v.id}: ${v.help} (${v.nodes[0]?.target?.join(' ')})`);
  expect(serious, `${name} has accessibility problems`).toEqual([]);
}

/**
 * Stage 20: puts the app in dark or light mode with the header's sun/moon button. Clicked from inside the page
 * (a plain click, no pointer-down), so an open menu stays open for the scan. On pages without the header (signed
 * out) it sets the remembered mode and reloads.
 */
export async function useMode(page, mode) {
  const switched = await page.evaluate((wanted) => {
    if (document.documentElement.dataset.theme === wanted) return true;
    const button = document.querySelector(`button[aria-label="Switch to ${wanted} mode"]`);
    if (!button) return false;
    button.click();
    return true;
  }, mode);
  if (!switched) {
    await page.evaluate((wanted) => window.localStorage.setItem('op_mode', wanted), mode);
    await page.reload();
  }
  await page.waitForFunction((wanted) => document.documentElement.dataset.theme === wanted, mode);
}
