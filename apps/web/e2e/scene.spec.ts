import { expect, type Page, test } from '@playwright/test';
import { openApp } from './setup.ts';

type Ui = {
  getState: () => {
    selection: { kind: string; id: string } | null;
    followId: string | null;
    projection: string;
    debug: boolean;
    select: (s: { kind: string; id: string } | null) => void;
  };
};
const ui = (page: Page) =>
  page.evaluate(() => {
    const s = (window as unknown as { __ui: Ui }).__ui.getState();
    return {
      selection: s.selection,
      followId: s.followId,
      projection: s.projection,
      debug: s.debug,
    };
  });

const consoleErrors = new WeakMap<Page, string[]>();

test.beforeEach(async ({ page }) => {
  const errors: string[] = [];
  consoleErrors.set(page, errors);
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  page.on('pageerror', (e) => errors.push(e.message));
  await openApp(page);
  await expect(page.locator('[data-testid="scene"] canvas')).toBeVisible();
});

test.afterEach(async ({ page }) => {
  expect(consoleErrors.get(page)).toEqual([]);
});

test('scene renders the full office (draw calls and room labels)', async ({ page }) => {
  await expect
    .poll(() =>
      page.evaluate(
        () =>
          (window as unknown as { __gl: { info: { render: { calls: number } } } }).__gl.info.render
            .calls,
      ),
    )
    .toBeGreaterThan(500);
  await expect(page.getByTestId('scene')).toContainText('Desenvolvimento');
  await expect(page.getByTestId('scene')).toContainText('Sala de Reuniões');
  await page.screenshot({ path: 'test-results/office-overview.png' });
});

test('switches between perspective and isometric projection', async ({ page }) => {
  await page.getByTestId('cam-projection').click();
  await expect(page.getByTestId('cam-projection')).toHaveText('Isométrica');
  expect((await ui(page)).projection).toBe('orthographic');
  await page.waitForTimeout(500);
  await page.screenshot({ path: 'test-results/office-isometric.png' });
  await page.getByTestId('cam-projection').click();
  await expect(page.getByTestId('cam-projection')).toHaveText('Perspectiva');
});

test('room preset focuses and selects the room', async ({ page }) => {
  await page.getByTestId('cam-room').selectOption('room.meeting');
  await expect(page.getByTestId('inspector')).toContainText('Sala de Reuniões');
  await expect(page.getByTestId('inspector')).toContainText('Capacidade 8');
});

test('object selection shows slots and occupancy', async ({ page }) => {
  await page.evaluate(() =>
    (window as unknown as { __ui: Ui }).__ui
      .getState()
      .select({ kind: 'object', id: 'ws.eng.1.chair' }),
  );
  await expect(page.getByTestId('inspector')).toContainText('Cadeira');
  await expect(page.getByTestId('inspector-slots')).toContainText('Ocupado por Helena Prado');
});

test('follow an employee from the inspector, Esc stops it', async ({ page }) => {
  await page.getByTestId('employee-emp_4').click();
  await page.getByTestId('inspector-follow').click();
  expect((await ui(page)).followId).toBe('emp_4');
  await expect(page.getByTestId('inspector-follow')).toHaveText('Parar de seguir');
  await page.keyboard.press('Escape');
  const state = await ui(page);
  expect(state.followId).toBeNull();
  expect(state.selection).toBeNull();
});

test('debug layer toggles', async ({ page }) => {
  await page.getByTestId('toggle-debug').click();
  expect((await ui(page)).debug).toBe(true);
  await page.waitForTimeout(300);
  await page.getByTestId('toggle-debug').click();
  expect((await ui(page)).debug).toBe(false);
});
