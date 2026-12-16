import type { Page } from '@playwright/test';

/**
 * Opens the app with every panel visible (UI preferences are seeded before load).
 * `demo` loads the fictional 14-person company used by the simulation tests.
 */
export async function openApp(
  page: Page,
  {
    demo = true,
    tab = 'team',
    floor = 'floor.1',
  }: { demo?: boolean; tab?: string; floor?: string } = {},
) {
  await page.addInitScript(
    ({ sideTab, floor }) => {
      localStorage.setItem(
        'empresa-virtual/ui',
        JSON.stringify({ panels: { side: true, events: true, camera: true }, sideTab, floor }),
      );
    },
    { sideTab: tab, floor },
  );
  await page.goto(demo ? '/?demo' : '/');
}
