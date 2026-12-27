import { expect, type Page, test } from '@playwright/test';
import { openApp } from './setup.ts';

/**
 * Floors (ADR-0011; the 3rd is in studio.spec.ts): floor 1 is the director's personal floor (receptionist, freelance
 * and personal projects), floor 2 the company he works for. One floor is shown at a time
 * and each floor keeps its own credentials.
 */

const consoleErrors = new WeakMap<Page, string[]>();
const TOKEN = `github_pat_${'e2e'.repeat(10)}`;

test.beforeEach(async ({ page }) => {
  const errors: string[] = [];
  consoleErrors.set(page, errors);
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  page.on('pageerror', (e) => errors.push(e.message));
  // GitHub never gets called for real: the API is answered locally.
  await page.route('https://api.github.com/**', async (route) => {
    const url = new URL(route.request().url());
    const auth = route.request().headers().authorization;
    if (auth !== `Bearer ${TOKEN}`) return route.fulfill({ status: 401, json: {} });
    if (url.pathname === '/user') return route.fulfill({ json: { login: 'gabriel-work' } });
    if (url.pathname === '/user/repos') {
      return route.fulfill({
        json: [
          {
            id: 1,
            full_name: 'acme/portal',
            description: 'Portal do cliente',
            private: true,
            html_url: 'https://github.com/acme/portal',
            default_branch: 'main',
            pushed_at: '2026-12-01T10:00:00Z',
            language: 'TypeScript',
          },
        ],
      });
    }
    return route.fulfill({ status: 404, json: {} });
  });
});

test.afterEach(async ({ page }) => {
  // The browser itself logs the refused (401) GitHub call of the wrong-token check.
  const errors = consoleErrors.get(page)?.filter((m) => !m.includes('status of 401'));
  expect(errors).toEqual([]);
});

const sceneIds = (page: Page) =>
  page.evaluate(() => {
    const ids: string[] = [];
    const scene = (
      window as unknown as {
        __scene?: { traverse: (f: (o: { userData?: { entityId?: string } }) => void) => void };
      }
    ).__scene;
    scene?.traverse((o) => {
      if (o.userData?.entityId) ids.push(o.userData.entityId);
    });
    return ids;
  });

test('switches floors with the top bar and the F key, one floor at a time', async ({ page }) => {
  await openApp(page, { demo: false, tab: 'team' });
  await expect(page.getByTestId('floor-floor.1')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByTestId('employee-list')).toContainText('Danielly Laise');
  await expect.poll(async () => (await sceneIds(page)).includes('room.reception')).toBe(true);

  await page.getByTestId('floor-floor.2').click();
  await expect(page.getByTestId('floor-floor.2')).toHaveAttribute('aria-pressed', 'true');
  // Floor 2 has only its own agent team (ADR-0014); floor 1 people never show here.
  await expect(page.getByTestId('employee-list')).toContainText('Juliana Teixeira');
  await expect(page.getByTestId('employee-list')).not.toContainText('Danielly Laise');
  await expect
    .poll(async () => {
      const ids = await sceneIds(page);
      return {
        reception: ids.includes('room.reception'),
        work: ids.includes('f2.room.engineering'),
        elevator: ids.includes('f2.elevator'),
      };
    })
    .toEqual({ reception: false, work: true, elevator: true });

  await page.keyboard.press('f');
  await expect(page.getByTestId('floor-floor.3')).toHaveAttribute('aria-pressed', 'true');
  await page.keyboard.press('f');
  await expect(page.getByTestId('floor-floor.1')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByTestId('employee-list')).toContainText('Danielly Laise');
});

test('projects stay on the floor they were created on', async ({ page }) => {
  await openApp(page, { demo: false, tab: 'day', floor: 'floor.2' });
  await page.getByTestId('cam-room').selectOption('f2.room.engineering');
  await expect(page.getByTestId('projects-empty')).toBeVisible();
  await page.getByTestId('project-new').click();
  // Floor 2 has no runner-made repositories: only an existing one.
  await expect(page.getByTestId('project-repo-create')).toHaveCount(0);
  await page.getByTestId('project-repository').fill('acme/portal-trabalho');
  await page.getByTestId('project-submit').click();
  await expect(page.getByTestId('project-item')).toContainText('portal-trabalho');
  const floorId = await page.evaluate(
    () =>
      Object.values(
        (
          window as unknown as {
            __sim: {
              getState: () => { projects: Record<string, { name: string; floorId: string }> };
            };
          }
        ).__sim.getState().projects,
      ).find((p) => p.name === 'portal-trabalho')?.floorId,
  );
  expect(floorId).toBe('floor.2');

  await page.getByTestId('floor-floor.1').click();
  await page.getByTestId('cam-room').selectOption('room.engineering');
  await expect(page.getByTestId('project-item')).toHaveCount(0);
  await expect(page.getByTestId('projects-empty')).toBeVisible();
});

test("GitHub tokens live in each floor's own vault", async ({ page }) => {
  test.slow(); // Connects, creates a project from a repository and switches floors.
  await openApp(page, { demo: false, tab: 'day', floor: 'floor.2' });
  await page.getByTestId('dock-connections').click();
  const modal = page.getByTestId('connections-modal');
  await expect(modal).toContainText('2º andar');
  await expect(page.getByTestId('floor2-agenda-note')).toBeVisible();
  // Floor 2 never shows the receptionist's calendars.
  await expect(page.getByTestId('calendar-GOOGLE')).toHaveCount(0);

  // A wrong token is refused by GitHub and nothing is stored.
  await page.getByTestId('github-floor.2-token').fill(`github_pat_${'x'.repeat(30)}`);
  await page.getByTestId('github-floor.2-connect').click();
  await expect(page.getByTestId('github-floor.2-error')).toContainText('Token inválido');

  await page.getByTestId('github-floor.2-token').fill(TOKEN);
  await page.getByTestId('github-floor.2-connect').click();
  await expect(page.getByTestId('github-floor.2-status')).toHaveText('Conectado');
  await expect(modal).toContainText('@gabriel-work');
  await page.keyboard.press('Escape');

  // Repositories show in the development room of the floor.
  // Repositories are found by the search of the floor's development room.
  await page.getByTestId('cam-room').selectOption('f2.room.engineering');
  await expect(page.getByTestId('repo-item')).toHaveCount(0);
  await page.getByTestId('project-search').fill('portal');
  await expect(page.getByTestId('repo-item')).toContainText('acme/portal');
  // A repository becomes a floor-2 project in one click; a second click just opens it.
  await expect(page.getByTestId('repo-use')).toHaveText('Criar projeto');
  await page.getByTestId('repo-use').click();
  const tasks = page.getByTestId('team-tasks');
  await expect(tasks.getByTestId('project-repo-input')).toHaveValue('acme/portal');
  await page.keyboard.press('Escape');
  const created = page.getByTestId('project-item').filter({ hasText: 'portal' });
  await expect(created.getByTestId('project-repo')).toHaveText('acme/portal');
  await expect(page.getByTestId('repo-use')).toHaveText('Abrir projeto');
  await page.getByTestId('repo-use').click();
  await expect(tasks).toBeVisible();
  await page.keyboard.press('Escape');
  await page.getByTestId('project-search').fill('');
  await expect(page.getByTestId('project-item')).toHaveCount(1);
  const vault = await page.evaluate(() => ({
    work: localStorage.getItem('empresa-virtual/vault/floor.2/github.token'),
    personal: localStorage.getItem('empresa-virtual/vault/floor.1/github.token'),
  }));
  expect(vault.work).toContain('github_pat_');
  expect(vault.personal).toBeNull();

  // Floor 1 has its own, still disconnected, GitHub (and the receptionist's calendars).
  await page.getByTestId('floor-floor.1').click();
  await expect(page.getByTestId('repo-item')).toHaveCount(0);
  await page.getByTestId('dock-connections').click();
  await expect(page.getByTestId('calendar-GOOGLE')).toBeVisible();
  await expect(page.getByTestId('github-floor.1-status')).toHaveText('Desconectado');
  await page.keyboard.press('Escape');

  // Disconnecting floor 2 forgets only floor 2's token.
  await page.getByTestId('floor-floor.2').click();
  await page.getByTestId('dock-connections').click();
  await page.getByTestId('github-floor.2-disconnect').click();
  await expect(page.getByTestId('github-floor.2-status')).toHaveText('Desconectado');
  expect(
    await page.evaluate(() => localStorage.getItem('empresa-virtual/vault/floor.2/github.token')),
  ).toBeNull();
});
