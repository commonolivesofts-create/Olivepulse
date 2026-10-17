import { defineConfig, devices } from '@playwright/test';
import { API_PORT, TEST_ENV, WEB_PORT } from './support/env.js';

/**
 * OlivePulse browser tests (Stage 5D-3, D-92). They start their OWN servers — the API on 4100 and the built web
 * app on 5199 (`vite preview`, with the production security headers) — against olivepulse_test only, with
 * test-only secrets. They never reuse a running server, so the dev servers on 4000/5173 and olivepulse_dev are
 * never touched. Run inside e2e/:  npm test
 *
 * Browser: Microsoft Edge on your computer (already installed); Chromium in CI (installed by the workflow).
 */
export default defineConfig({
  testDir: './tests',
  // The tests share one database, so they run one after another.
  workers: 1,
  fullyParallel: false,
  timeout: 60000,
  expect: { timeout: 10000 },
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [['list'], ['html', { open: 'never' }]] : [['list']],
  globalSetup: './support/global-setup.js',
  use: {
    baseURL: `http://localhost:${WEB_PORT}`,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    timezoneId: 'UTC',
  },
  projects: [
    {
      name: process.env.CI ? 'chromium' : 'edge',
      use: process.env.CI ? { ...devices['Desktop Chrome'] } : { ...devices['Desktop Edge'], channel: 'msedge' },
    },
  ],
  webServer: [
    {
      command: 'node src/index.js',
      cwd: '../server',
      url: `http://localhost:${API_PORT}/api/v1/health`,
      env: { ...process.env, ...TEST_ENV, PORT: String(API_PORT) },
      reuseExistingServer: false,
      timeout: 60000,
    },
    {
      command: `npm run build && npx vite preview --port ${WEB_PORT} --strictPort`,
      cwd: '../client',
      url: `http://localhost:${WEB_PORT}/login`,
      // Always a production build, as in CI: server/.env (loaded by support/env.js) says NODE_ENV=development.
      env: { ...process.env, NODE_ENV: 'production', VITE_API_PROXY_TARGET: `http://localhost:${API_PORT}` },
      reuseExistingServer: false,
      timeout: 180000,
    },
  ],
});
