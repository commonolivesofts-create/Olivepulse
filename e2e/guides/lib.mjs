/**
 * Shared tools for the user-guide pictures (npm run docs:screenshots). Like the browser tests, they start their OWN
 * API (port 4100) and production web build (port 5199) against olivepulse_test only — never olivepulse_dev.
 */
import { execSync, spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';
import { API_PORT, PASSWORD, SERVER_DIR, TEST_ENV, WEB_PORT } from '../support/env.js';

export const BASE = `http://localhost:${WEB_PORT}`;
const CLIENT_DIR = fileURLToPath(new URL('../../client/', import.meta.url));
/** Where the guide pictures go; GUIDE_IMAGES_DIR=<folder> saves them elsewhere (to try the script without retaking them). */
export const IMAGES = process.env.GUIDE_IMAGES_DIR
  ? `${process.env.GUIDE_IMAGES_DIR.replace(/[\\/]+$/, '')}/`
  : fileURLToPath(new URL('../../docs/user-guide/images/', import.meta.url));
export const VIEW = { desktop: { width: 1280, height: 800 }, phone: { width: 390, height: 844 } };

/** Builds the web app and starts both servers; returns a function that stops them. */
export async function startServers() {
  execSync('npm run build', { cwd: CLIENT_DIR, env: { ...process.env, NODE_ENV: 'production' }, stdio: 'ignore' });
  const procs = [
    spawn(process.execPath, ['src/index.js'], {
      cwd: SERVER_DIR,
      env: { ...process.env, ...TEST_ENV, PORT: String(API_PORT) },
      stdio: 'ignore',
    }),
    spawn(`npx vite preview --port ${WEB_PORT} --strictPort`, {
      cwd: CLIENT_DIR,
      shell: true,
      env: { ...process.env, VITE_API_PROXY_TARGET: `http://localhost:${API_PORT}` },
      stdio: 'ignore',
    }),
  ];
  const stop = () =>
    procs.forEach((p) => {
      try {
        if (process.platform === 'win32') execSync(`taskkill /pid ${p.pid} /T /F`, { stdio: 'ignore' });
        else p.kill('SIGTERM');
      } catch {
        // already stopped
      }
    });
  try {
    await waitFor(`http://localhost:${API_PORT}/api/v1/health`);
    await waitFor(`${BASE}/login`);
  } catch (error) {
    stop();
    throw error;
  }
  return stop;
}

async function waitFor(url) {
  for (let i = 0; i < 180; i += 1) {
    try {
      if ((await fetch(url)).ok) return;
    } catch {
      // not up yet
    }
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  throw new Error(`Not up: ${url}`);
}

/** One worker round on the test database (turns events into notifications, saves finished days). */
export function workerOnce() {
  execSync(`"${process.execPath}" src/worker.js --once`, {
    cwd: SERVER_DIR,
    env: { ...process.env, ...TEST_ENV },
    stdio: 'ignore',
  });
}

/** Edge on this computer, Chromium in CI (like the browser tests). */
export const launchBrowser = () => chromium.launch(process.env.CI ? {} : { channel: 'msedge' });

/** A browser window: light theme unless asked, UTC like the demo calendar, no animations. */
export async function openPage(browser, { view = 'desktop', theme = 'light' } = {}) {
  const context = await browser.newContext({
    viewport: VIEW[view],
    deviceScaleFactor: view === 'phone' ? 2 : 1.5,
    timezoneId: 'UTC',
    locale: 'en-GB',
    colorScheme: theme,
    reducedMotion: 'reduce',
  });
  const page = await context.newPage();
  page.on('pageerror', (error) => console.warn(`  page error: ${error.message}`));
  return page;
}

/** Signs in from a signed-out browser and waits for the home page. */
export async function signIn(page, email, password = PASSWORD) {
  await page.context().clearCookies();
  await page.goto(`${BASE}/login`);
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Sign in' }).click();
  // Home's greeting: "Good morning, …" since the 19 Nov Home redesign ("Welcome" before).
  await page
    .locator('main')
    .getByRole('heading', { level: 1, name: /^(Welcome|Good (morning|afternoon|evening))/ })
    .waitFor();
}

/** Calls the API from inside the page (with its session and security token), like the app does. */
export async function api(page, method, url, body) {
  const res = await page.evaluate(
    async ({ method, url, body }) => {
      const csrf = document.cookie
        .split('; ')
        .find((c) => c.startsWith('op_csrf='))
        ?.split('=')[1];
      const r = await fetch(`/api/v1${url}`, {
        method,
        credentials: 'include',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json', 'X-CSRF-Token': csrf ?? '' },
        body: body ? JSON.stringify(body) : undefined,
      });
      return { status: r.status, body: await r.json() };
    },
    { method, url, body },
  );
  if (res.status >= 300) throw new Error(`${method} ${url} → ${res.status} ${JSON.stringify(res.body).slice(0, 300)}`);
  return res.body.data;
}

/**
 * Draws numbered markers around the things to click (an orange box and a numbered circle), for the picture only.
 * @param {import('@playwright/test').Page} page
 * @param {(import('@playwright/test').Locator | { locator: import('@playwright/test').Locator, n?: number })[]} items
 */
export async function mark(page, items, { badge = 'above' } = {}) {
  const boxes = [];
  for (const [i, item] of items.entries()) {
    const locator = typeof item.boundingBox === 'function' ? item : item.locator;
    await locator.scrollIntoViewIfNeeded().catch(() => {});
    const box = await locator.boundingBox();
    if (!box) throw new Error(`Nothing to mark for item ${i + 1}`);
    // Remember where the page was scrolled when this item was measured (the next item may scroll it again).
    const [sx, sy] = await page.evaluate(() => [window.scrollX, window.scrollY]);
    boxes.push({ ...box, sx, sy, n: item.n === undefined ? (items.length > 1 ? i + 1 : null) : item.n });
  }
  await page.evaluate(
    ({ list, badge }) => {
      // An open window (a modal <dialog>) is drawn above everything else and does not scroll with the page, so
      // markers go inside it, measured from its corner; otherwise they go on the page, in page coordinates.
      const dialog = document.querySelector('dialog[open]');
      const frame = dialog?.getBoundingClientRect();
      for (const { x, y, width, height, sx, sy, n } of list) {
        const box = document.createElement('div');
        box.className = 'guide-mark';
        Object.assign(box.style, {
          position: 'absolute',
          left: `${(dialog ? x - frame.left : x + sx) - 5}px`,
          top: `${(dialog ? y - frame.top : y + sy) - 5}px`,
          width: `${width + 10}px`,
          height: `${height + 10}px`,
          border: '3px solid #E8590C',
          borderRadius: '12px',
          zIndex: 2147483647,
          pointerEvents: 'none',
        });
        if (n !== null) {
          const circle = document.createElement('span');
          circle.textContent = String(n);
          Object.assign(circle.style, {
            position: 'absolute',
            top: badge === 'below' ? 'calc(100% - 11px)' : '-13px',
            left: '-13px',
            width: '24px',
            height: '24px',
            borderRadius: '999px',
            background: '#E8590C',
            color: '#FFFFFF',
            font: '700 13px/24px system-ui, sans-serif',
            textAlign: 'center',
          });
          box.appendChild(circle);
        }
        (dialog ?? document.body).appendChild(box);
      }
    },
    { list: boxes, badge },
  );
}

/**
 * Saves a picture into docs/user-guide/images/<guide>/<name>.png and removes the markers again.
 * `clip`: a locator to photograph (with some room around it) instead of the whole window; `fullPage` for long pages.
 */
/** `maxHeight` cuts a tall element (the full-height sub-menu) to its useful top part. */
export async function shot(page, guide, name, { clip, fullPage = false, pad = 16, maxHeight = Infinity } = {}) {
  mkdirSync(`${IMAGES}${guide}`, { recursive: true });
  const path = `${IMAGES}${guide}/${name}.png`;
  await page.mouse.move(0, 0);
  // No typing cursor or focus ring in the picture; long pages are photographed from the top (the top bar stays put).
  await page.evaluate(() => document.activeElement?.blur?.());
  if (fullPage) await page.evaluate(() => window.scrollTo(0, 0));
  await page.waitForTimeout(120);
  if (clip) {
    const box = await clip.boundingBox();
    const size = page.viewportSize();
    const x = Math.max(0, box.x - pad);
    const y = Math.max(0, box.y - pad);
    await page.screenshot({
      path,
      clip: {
        x,
        y,
        width: Math.min(size.width - x, box.width + pad * 2),
        height: Math.min(box.height, maxHeight) + pad * 2,
      },
    });
  } else {
    await page.screenshot({ path, fullPage });
  }
  await page.evaluate(() => document.querySelectorAll('.guide-mark').forEach((el) => el.remove()));
  console.log(`  ${guide}/${name}.png`);
}
