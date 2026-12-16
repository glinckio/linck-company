import { expect, type Page, test } from '@playwright/test';
import { openApp } from './setup.ts';

/**
 * The director's real company (no `?demo`): receptionist, HR and the AI-agent teams, real
 * time, manual events through the modal, hideable panels and the connections screen.
 */
type Sim = {
  getState: () => {
    clock: { speed: number };
    company: { directorName: string } | null;
    employees: Record<string, { name: string; role: string; agent: { engine: string } | null }>;
    agenda: Record<string, { title: string; link: string | null; source: string }>;
  };
  restored: boolean;
  save: () => boolean;
};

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

function sim<T>(page: Page, fn: (s: Sim) => T): Promise<T> {
  return page.evaluate(`(${fn.toString()})(window.__sim)`) as Promise<T>;
}

test('starts with the receptionist, HR, the agent teams and real time', async ({ page }) => {
  await expect(page.getByTestId('director-name')).toContainText('Gabriel Linck');
  const state = await sim(page, (s) => s.getState());
  const people = Object.values(state.employees);
  expect(people.filter((e) => !e.agent).map((e) => e.name)).toEqual([
    'Danielly Laise',
    'Luana Lima',
  ]);
  // Two AI-agent teams (ADR-0014): six per floor.
  expect(people.filter((e) => e.agent?.engine === 'CLAUDE_CODE')).toHaveLength(12);
  expect(state.clock.speed).toBeCloseTo(1 / 60);
  // Real time only: no speed buttons, no reset, no "new event" in the top bar.
  await expect(page.getByTestId('speed-real')).toHaveCount(0);
  await expect(page.getByTestId('reset-sim')).toHaveCount(0);
  await expect(page.getByTestId('dock-new-event')).toHaveCount(0);
  await expect(page.getByTestId('briefing')).toContainText('Danielly Laise');
});

test('a manual event is created in the modal and survives a reload', async ({ page }) => {
  await page.getByTestId('agenda-new').click();
  const modal = page.getByTestId('event-modal');
  await expect(modal).toBeVisible();
  // Tomorrow, so it is never in the past whatever time the test runs.
  const tomorrow = await page.evaluate(() => {
    const d = new Date();
    d.setDate(d.getDate() + 1);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  });
  await page.getByTestId('event-title').fill('Dentista e2e');
  await page.getByTestId('event-date').fill(tomorrow);
  await page.getByTestId('event-time').fill('10:00');
  await page.getByTestId('event-link').fill('javascript:alert(1)');
  await page.getByTestId('event-submit').click();
  // Browser validation or the core rejects the bad link; fix it.
  await expect(modal).toBeVisible();
  await page.getByTestId('event-link').fill('https://example.com/agenda');
  await page.getByTestId('event-submit').click();
  await expect(modal).toHaveCount(0);

  await page.getByRole('button', { name: 'Próximo dia' }).click();
  const item = page.getByTestId('agenda-item').filter({ hasText: 'Dentista e2e' });
  await expect(item).toBeVisible();
  await expect(item.getByRole('link', { name: 'Abrir' })).toHaveAttribute(
    'href',
    'https://example.com/agenda',
  );

  await sim(page, (s) => s.save());
  await page.reload();
  await expect(page.getByTestId('company-name')).toBeVisible();
  const titles = await sim(page, (s) => Object.values(s.getState().agenda).map((a) => a.title));
  expect(titles).toContain('Dentista e2e');
});

test('panels can be hidden and shown (icon rail, keyboard and focus mode)', async ({ page }) => {
  await expect(page.getByTestId('my-day')).toBeVisible();
  // Clicking the open tab's icon hides it; the other icon switches panels.
  await page.getByTestId('tab-day').click();
  await expect(page.getByTestId('my-day')).toHaveCount(0);
  await page.getByTestId('tab-team').click();
  await expect(page.getByTestId('employee-list')).toBeVisible();
  await page.getByTestId('tab-day').click();
  await expect(page.getByTestId('my-day')).toBeVisible();
  await page.keyboard.press('p');
  await expect(page.getByTestId('my-day')).toHaveCount(0);
  await page.keyboard.press('p');
  await expect(page.getByTestId('my-day')).toBeVisible();
  // Painel / Eventos / Câmera buttons are gone from the top bar.
  await expect(page.getByTestId('dock-side')).toHaveCount(0);
  await expect(page.getByTestId('dock-events')).toHaveCount(0);
  await expect(page.getByTestId('dock-camera')).toHaveCount(0);

  await expect(page.getByTestId('event-log')).toBeVisible();
  await page.keyboard.press('e');
  await expect(page.getByTestId('event-log')).toHaveCount(0);

  await page.getByTestId('dock-focus').click();
  await expect(page.getByTestId('company-name')).toHaveCount(0);
  await expect(page.getByTestId('camera-panel')).toHaveCount(0);
  await page.keyboard.press('h');
  await expect(page.getByTestId('company-name')).toBeVisible();
});

test('calendar connections explain what to configure', async ({ page }) => {
  await page.getByTestId('dock-connections').click();
  const modal = page.getByTestId('connections-modal');
  await expect(modal).toBeVisible();
  await expect(page.getByTestId('calendar-GOOGLE')).toBeVisible();
  await expect(page.getByTestId('calendar-MICROSOFT')).toHaveCount(0);
  // Without client ids in .env.local the providers say so instead of failing.
  await expect(page.getByTestId('calendar-GOOGLE-status')).toHaveText(
    /Não configurado|Desconectado/,
  );
  await page.keyboard.press('Escape');
  await expect(modal).toHaveCount(0);
});

test('agent teams show as AI and projects take a GitHub repository', async ({ page }) => {
  await page.getByTestId('tab-team').click();
  const list = page.getByTestId('employee-list');
  await expect(list).toBeVisible();
  // Floor 1 shows its own team only: six agents marked "IA".
  await expect(list.getByTestId('agent-badge')).toHaveCount(6);
  await list.getByRole('button', { name: /Natália Freitas/ }).click();
  await expect(page.getByTestId('inspector-agent')).toContainText('Claude Code');

  await page.getByTestId('cam-room').selectOption('room.engineering');
  await page.getByTestId('project-new').click();
  await page.getByTestId('project-name').fill('Loja virtual');
  await page.getByTestId('project-client').fill('Cliente X');
  await page.getByTestId('project-repository').fill('not a repo');
  await page.getByTestId('project-submit').click();
  await expect(page.getByText(/repositório \(use dono\/nome do GitHub\)/)).toBeVisible();
  await page.getByTestId('project-repository').fill('acme/loja');
  await page.getByTestId('project-submit').click();
  await expect(page.getByTestId('project-repo')).toHaveText('acme/loja');
});
