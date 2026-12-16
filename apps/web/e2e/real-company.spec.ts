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
  // Two AI-agent teams (ADR-0014), six per floor, plus the accountant (ADR-0015).
  expect(people.filter((e) => e.agent?.engine === 'CLAUDE_CODE')).toHaveLength(13);
  expect(people.find((e) => e.role === 'ACCOUNTANT')?.name).toBe('Marcos Oliveira');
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
  // Floor 1 shows its own team (six agents) and the accountant, all marked "IA".
  await expect(list.getByTestId('agent-badge')).toHaveCount(7);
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

test('the accountant reads what the agents spent from the runner', async ({ page }) => {
  // A stand-in runner: the real one never runs in E2E.
  const RUNNER = 'http://127.0.0.1:8787';
  const TOKEN = 'e2e-runner-token-0123456789abcdef0123456789';
  const seen: string[] = [];
  const line = (runs: number, tokens: number, costUsd: number) => ({
    runs,
    runsWithoutUsage: 0,
    inputTokens: tokens,
    outputTokens: tokens / 2,
    cacheReadTokens: tokens * 4,
    cacheCreationTokens: 0,
    costUsd,
  });
  await page.route(`${RUNNER}/**`, async (route) => {
    const req = route.request();
    seen.push(req.url());
    if (req.url().endsWith('/health')) {
      return route.fulfill({ json: { ok: true, engine: 'fake', running: 0 } });
    }
    if (req.headers().authorization !== `Bearer ${TOKEN}`) {
      return route.fulfill({ status: 401, json: { error: 'não autorizado' } });
    }
    const days = Number(new URL(req.url()).searchParams.get('days'));
    return route.fulfill({
      json: {
        since: '2026-11-16T00:00:00Z',
        until: '2026-12-16T00:00:00Z',
        estimate: true,
        currency: 'USD',
        totals: line(3, 30000, days === 7 ? 1 : 2.5),
        byFloor: [
          { floorId: 'floor.1', ...line(2, 20000, 1.5) },
          { floorId: 'floor.2', ...line(1, 10000, 1) },
        ],
        byAgent: [
          {
            employeeId: 'x',
            agentName: 'Natália Freitas',
            role: 'FULLSTACK_DEVELOPER',
            floorId: 'floor.1',
            ...line(2, 20000, 1.5),
          },
          {
            employeeId: 'y',
            agentName: 'Letícia Nunes',
            role: 'FULLSTACK_DEVELOPER',
            floorId: 'floor.2',
            ...line(1, 10000, 1),
          },
        ],
        byDay: [
          { day: '2026-12-15', ...line(1, 10000, 1) },
          { day: '2026-12-16', ...line(2, 20000, 1.5) },
        ],
        byModel: [{ model: 'claude-opus-5-5', ...line(3, 30000, 2.5) }],
      },
    });
  });

  await page.getByTestId('tab-team').click();
  await page
    .getByTestId('employee-list')
    .getByRole('button', { name: /Marcos Oliveira/ })
    .click();
  await expect(page.getByTestId('inspector-agent')).toContainText('livros');
  const books = page.getByTestId('books');
  await expect(books.getByTestId('books-connect')).toBeVisible();

  await books.getByTestId('books-token').fill('x'.repeat(40));
  await books.getByTestId('books-connect-submit').click();
  await expect(books.getByTestId('books-error')).toHaveText('Token do runner recusado.');

  await books.getByTestId('books-token').fill(TOKEN);
  await books.getByTestId('books-connect-submit').click();
  await expect(books.getByTestId('books-runs')).toHaveText('3');
  await expect(books.getByTestId('books-cost')).toContainText('2,50');
  await expect(books.getByTestId('books-floor-floor.1')).toContainText('1,50');
  await expect(books.getByTestId('books-floor-floor.2')).toContainText('1,00');
  await expect(books.getByTestId('books-agents')).toContainText('Letícia Nunes');
  await expect(books.getByTestId('books-days').locator('span')).toHaveCount(2);
  // The token travels in a header only.
  expect(seen.some((u) => u.includes(TOKEN))).toBe(false);

  await books.getByTestId('books-period-7').click();
  await expect(books.getByTestId('books-cost')).toContainText('1,00');
  expect(seen.at(-1)).toContain('days=7');

  // The connection is remembered (floor-1 vault) and the books reload after a reload.
  await page.reload();
  await page.getByTestId('cam-room').selectOption('room.finance');
  await expect(page.getByTestId('books-runs')).toHaveText('3');
  await page.getByTestId('books-disconnect').click();
  await expect(page.getByTestId('books-connect')).toBeVisible();
  // The browser logs the deliberate wrong-token 401; nothing else may fail.
  const errors = consoleErrors.get(page) ?? [];
  const rest = errors.filter((e) => !e.includes('status of 401'));
  errors.splice(0, errors.length, ...rest);
});
