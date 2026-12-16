import { expect, type Page, test } from '@playwright/test';
import { openApp } from './setup.ts';

/** Company looks (themes): picked from the top bar or cycled with T, remembered on reload. */

const consoleErrors = new WeakMap<Page, string[]>();

test.beforeEach(async ({ page }) => {
  const errors: string[] = [];
  consoleErrors.set(page, errors);
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  page.on('pageerror', (e) => errors.push(e.message));
  await openApp(page, { demo: false, tab: 'day' });
  await expect(page.getByTestId('company-name')).toBeVisible();
});

test.afterEach(async ({ page }) => {
  expect(consoleErrors.get(page)).toEqual([]);
});

const cssVar = (page: Page, name: string) =>
  page.evaluate((n) => getComputedStyle(document.documentElement).getPropertyValue(n).trim(), name);

test('picks a theme in the menu and saves the choice', async ({ page }) => {
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'neon');
  await page.getByTestId('dock-theme').click();
  await expect(page.getByTestId('theme-menu')).toBeVisible();
  await expect(page.locator('[data-testid^="theme-"][aria-pressed]')).toHaveCount(3);
  await page.getByTestId('theme-halloween').click();
  await expect(page.getByTestId('theme-menu')).toHaveCount(0);
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'halloween');
  expect(await cssVar(page, '--color-accent')).toBe('#f97316');

  // Saved with the other UI preferences (openApp's init script rewrites them on every load,
  // so a reload here would not prove anything).
  const saved = await page.evaluate(() => localStorage.getItem('empresa-virtual/ui'));
  expect(JSON.parse(saved ?? '{}').themeId).toBe('halloween');
});

test('T cycles the themes', async ({ page }) => {
  await page.keyboard.press('t');
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'halloween');
  await page.keyboard.press('t');
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'futurista');
  expect(await cssVar(page, '--scheme')).toBe('light');
  // The scene keeps rendering after the remount.
  await expect
    .poll(() =>
      page.evaluate(() => {
        let rooms = 0;
        (
          window as unknown as {
            __scene?: { traverse: (f: (o: { userData?: { entityId?: string } }) => void) => void };
          }
        ).__scene?.traverse((o) => {
          if (o.userData?.entityId?.startsWith('room.')) rooms += 1;
        });
        return rooms;
      }),
    )
    .toBeGreaterThan(5);
});

test('every theme but the default dresses the floor with its own decorations', async ({ page }) => {
  const stats = () =>
    page.evaluate(() => {
      type O = { name?: string; children: O[]; isMesh?: boolean; isInstancedMesh?: boolean };
      const scene = (
        window as unknown as { __scene?: O & { traverse: (f: (o: O) => void) => void } }
      ).__scene;
      let decor = 0;
      scene?.traverse((o) => {
        if (o.name === 'theme-decor') {
          const walk = (n: O) => {
            if (n.isMesh || n.isInstancedMesh) decor += 1;
            n.children.forEach(walk);
          };
          walk(o);
        }
      });
      const gl = (window as unknown as { __gl?: { info: { render: { calls: number } } } }).__gl;
      return { decor, calls: gl?.info.render.calls ?? 0 };
    });
  await expect.poll(async () => (await stats()).calls).toBeGreaterThan(0);
  const neon = await stats();
  expect(neon.decor).toBe(0);
  const counts: Record<string, number> = {};
  for (const id of ['halloween', 'futurista']) {
    await page.keyboard.press('t');
    await expect(page.locator('html')).toHaveAttribute('data-theme', id);
    await expect.poll(async () => (await stats()).decor).toBeGreaterThan(40);
    counts[id] = (await stats()).calls;
  }
  console.log('draw calls', { neon: neon.calls, ...counts });
  // Switching floors rebuilds the decorations for that floor.
  await page.getByTestId('floor-floor.2').click();
  await expect.poll(async () => (await stats()).decor).toBeGreaterThan(40);
});
