import { expect, type Page, test } from '@playwright/test';
import { openApp } from './setup.ts';

type SimHook = {
  step: (n: number) => void;
  getState: () => { clock: { minute: number; paused: boolean } };
};

const consoleErrors = new WeakMap<Page, string[]>();

test.beforeEach(async ({ page }) => {
  const errors: string[] = [];
  consoleErrors.set(page, errors);
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  page.on('pageerror', (e) => errors.push(e.message));
  await openApp(page);
  await expect(page.getByTestId('company-name')).toHaveText('Forja Digital');
});

test.afterEach(async ({ page }) => {
  expect(consoleErrors.get(page)).toEqual([]);
});

test('renders the 3D scene with a live WebGL context', async ({ page }) => {
  const canvas = page.locator('[data-testid="scene"] canvas');
  await expect(canvas).toBeVisible();
  const alive = await canvas.evaluate((c: HTMLCanvasElement) => {
    const gl = c.getContext('webgl2');
    return gl !== null && !gl.isContextLost();
  });
  expect(alive).toBe(true);
  await page.screenshot({ path: 'test-results/scene.png' });
});

test('simulation clock advances on its own', async ({ page }) => {
  const minute = () =>
    page.evaluate(() => (window as unknown as { __sim: SimHook }).__sim.getState().clock.minute);
  const before = await minute();
  await expect.poll(minute, { timeout: 5000 }).toBeGreaterThan(before);
});

test('pause freezes the clock and resume continues it', async ({ page }) => {
  await page.getByTestId('toggle-pause').click();
  await expect(page.getByTestId('toggle-pause')).toContainText('Retomar');
  const frozen = await page.getByTestId('sim-clock').textContent();
  await page.waitForTimeout(2500);
  await expect(page.getByTestId('sim-clock')).toHaveText(frozen ?? '');
  await expect(
    page.locator('[data-testid="event-item"][data-type="SimulationPaused"]'),
  ).toHaveCount(1);

  await page.getByTestId('toggle-pause').click();
  await expect(page.getByTestId('sim-clock')).not.toHaveText(frozen ?? '', { timeout: 5000 });
});

test('engine events reach the event log panel', async ({ page }) => {
  await page.getByTestId('skip-hour').click();
  await expect(
    page.locator('[data-testid="event-item"][data-type="SimulationHourChanged"]').first(),
  ).toBeVisible();
});

test('selecting an employee in the panel opens the inspector', async ({ page }) => {
  await page.getByTestId('employee-emp_5').click();
  const inspector = page.getByTestId('inspector');
  await expect(inspector).toContainText('Larissa Couto');
  await expect(inspector).toContainText('ws.eng.5');
  await expect(page.getByTestId('inspector-status')).not.toBeEmpty();
});

test('speed buttons change the simulation speed', async ({ page }) => {
  await page.getByTestId('speed-8').click();
  await expect(page.getByTestId('speed-8')).toHaveAttribute('aria-pressed', 'true');
  await expect(
    page.locator('[data-testid="event-item"][data-type="SimulationSpeedChanged"]'),
  ).toHaveCount(1);
});
