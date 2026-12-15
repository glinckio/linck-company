import { defineConfig, devices } from '@playwright/test';

// E2E_PORT lets the suite run against another dev server (e.g. when 5173 is taken).
const port = process.env.E2E_PORT ?? '5173';
const baseURL = `http://localhost:${port}`;

export default defineConfig({
  testDir: './e2e',
  // Serial on purpose: several simultaneous WebGL contexts crash the headless browser
  // on this machine (observed 2026-12-15). Suite is small; revisit when it grows.
  fullyParallel: false,
  workers: 1,
  retries: 0,
  reporter: [['list']],
  use: {
    baseURL,
    viewport: { width: 1600, height: 900 },
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  projects: [
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'], viewport: { width: 1600, height: 900 } },
    },
  ],
  webServer: {
    command: `pnpm dev --port ${port} --strictPort`,
    url: baseURL,
    reuseExistingServer: true,
    timeout: 60_000,
  },
});
