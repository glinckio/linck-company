import type { Page } from '@playwright/test';

/**
 * Opens the app with every panel visible (UI preferences are seeded before load).
 * `demo` loads the fictional 14-person company used by the simulation tests.
 */
export async function openApp(
  page: Page,
  { demo = true, tab = 'team' }: { demo?: boolean; tab?: string } = {},
) {
  await page.addInitScript((sideTab) => {
    localStorage.setItem(
      'empresa-virtual/ui',
      JSON.stringify({ panels: { side: true, events: true, camera: true }, sideTab }),
    );
  }, tab);
  await page.goto(demo ? '/?demo' : '/');
}
