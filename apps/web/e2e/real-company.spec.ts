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

test('the director hands a task to the agent team and approves the architecture', async ({
  page,
}) => {
  test.slow(); // Several rooms and a runner connection: longer than the default budget.
  // Stand-in runner with an in-memory flow (the real one never runs in E2E).
  const RUNNER = 'http://127.0.0.1:8787';
  const TOKEN = 'e2e-runner-token-0123456789abcdef0123456789';
  const zero = {
    runs: 0,
    runsWithoutUsage: 0,
    inputTokens: 0,
    outputTokens: 0,
    cacheReadTokens: 0,
    cacheCreationTokens: 0,
    costUsd: 0,
  };
  const step = (kind: string, agentName: string, attempt = 1, document: string | null = 'ok') => ({
    kind,
    role: null,
    agentName,
    attempt,
    status: 'DONE',
    runId: `run_${kind}_${attempt}`,
    startedAt: `2026-12-16T10:0${attempt}:00Z`,
    document,
    verdict: kind === 'QA' || kind === 'REVIEW' ? 'APPROVED' : null,
    note: null,
  });
  let flow: Record<string, unknown> | null = null;
  let posted: Record<string, unknown> | null = null;
  await page.route(`${RUNNER}/**`, async (route) => {
    const req = route.request();
    const url = new URL(req.url());
    if (url.pathname === '/health') {
      return route.fulfill({ json: { ok: true, engine: 'fake', running: 0 } });
    }
    if (req.headers().authorization !== `Bearer ${TOKEN}`) {
      return route.fulfill({ status: 401, json: { error: 'não autorizado' } });
    }
    if (url.pathname === '/ledger') {
      return route.fulfill({
        json: {
          since: '2026-11-16T00:00:00Z',
          until: '2026-12-16T00:00:00Z',
          estimate: true,
          currency: 'USD',
          totals: zero,
          byFloor: [],
          byAgent: [],
          byDay: [],
          byModel: [],
        },
      });
    }
    if (url.pathname === '/activity') return route.fulfill({ json: { agents: [] } });
    if (url.pathname === '/flows' && req.method() === 'GET') {
      return route.fulfill({ json: { flows: flow ? [flow] : [] } });
    }
    if (url.pathname === '/flows' && req.method() === 'POST') {
      posted = req.postDataJSON();
      flow = {
        id: 'flow_e2e',
        request: posted,
        branch: 'agents/flow_e2e',
        status: 'AWAITING_APPROVAL',
        steps: [
          step('REQUIREMENTS', 'Bruno Carvalho'),
          step('ARCHITECTURE', 'Fernanda Rocha', 1, '# Arquitetura v1\nUsar React.'),
        ],
        feedback: [],
        reworks: 0,
        pullRequestUrl: null,
        error: null,
        createdAt: '2026-12-16T10:00:00Z',
      };
      return route.fulfill({ status: 202, json: { flow } });
    }
    if (url.pathname === '/flows/flow_e2e/revise' && flow) {
      const steps = flow.steps as unknown[];
      flow = {
        ...flow,
        steps: [...steps, step('ARCHITECTURE', 'Fernanda Rocha', 2, '# Arquitetura v2\nSem libs.')],
        feedback: [{ at: 'x', text: req.postDataJSON().comment }],
      };
      return route.fulfill({ json: { flow } });
    }
    if (url.pathname === '/flows/flow_e2e/approve' && flow) {
      // First go: the developer's push is refused (token without write access).
      flow = {
        ...flow,
        status: 'FAILED',
        steps: [
          ...(flow.steps as unknown[]),
          step('PLAN', 'Igor Batista'),
          { ...step('IMPLEMENTATION', 'Natália Freitas'), status: 'FAILED' },
        ],
        error: 'Natália Freitas não terminou: git push falhou (403)',
      };
      return route.fulfill({ json: { flow } });
    }
    if (url.pathname === '/flows/flow_e2e/retry' && flow) {
      const steps = flow.steps as unknown[];
      flow = {
        ...flow,
        error: null,
        status: 'SUCCEEDED',
        steps: [
          ...steps,
          step('IMPLEMENTATION', 'Natália Freitas', 2),
          step('QA', 'Caio Martins'),
          step('REVIEW', 'Renata Dias'),
          step('PULL_REQUEST', '', 1, null),
        ],
        pullRequestUrl: 'https://github.com/acme/loja/pull/7',
      };
      return route.fulfill({ json: { flow } });
    }
    return route.fulfill({ status: 404, json: { error: 'não encontrado' } });
  });

  // A project with a repository, before the runner is connected.
  await page.getByTestId('cam-room').selectOption('room.engineering');
  await page.getByTestId('project-new').click();
  await page.getByTestId('project-name').fill('Loja virtual');
  await page.getByTestId('project-client').fill('Cliente X');
  await page.getByTestId('project-repository').fill('acme/loja');
  await page.getByTestId('project-submit').click();
  const project = () => page.getByTestId('project-item').filter({ hasText: 'Loja virtual' });
  await project()
    .getByRole('button', { name: /Loja virtual/ })
    .click();
  await expect(page.getByTestId('team-flows-offline')).toBeVisible();

  // Connect the runner where it lives: the accountant's books (floor-1 vault).
  await page.getByTestId('cam-room').selectOption('room.finance');
  await page.getByTestId('books-token').fill(TOKEN);
  await page.getByTestId('books-connect-submit').click();
  await expect(page.getByTestId('books-runs')).toHaveText('0');

  await page.getByTestId('cam-room').selectOption('room.engineering');
  await project()
    .getByRole('button', { name: /Loja virtual/ })
    .click();
  const flows = page.getByTestId('team-flows');
  await expect(flows).toContainText('Nenhuma tarefa da equipe');
  await flows.getByTestId('team-flow-new').click();
  await flows.getByTestId('team-flow-submit').click();
  await expect(flows.getByTestId('team-flow-form-error')).toContainText('título');
  await flows.getByTestId('team-flow-title').fill('Página de contato');
  await flows.getByTestId('team-flow-desc').fill('Formulário com nome, e-mail e mensagem.');
  await flows.getByTestId('team-flow-test').fill('npm test');
  await flows.getByTestId('team-flow-submit').click();

  const item = flows.getByTestId('team-flow-item');
  await expect(item.getByTestId('team-flow-status')).toHaveText('Aguardando sua aprovação');
  await expect(item.getByTestId('team-flow-arch')).toContainText('Arquitetura v1');
  // The floor-1 team went to the runner, with the project and the test command.
  const sent = posted as unknown as Record<string, unknown>;
  expect(sent.floorId).toBe('floor.1');
  expect(sent.repository).toBe('acme/loja');
  expect(sent.testCommand).toBe('npm test');
  const team = sent.team as Record<string, { agentName: string }>;
  expect(team.PRODUCT_OWNER?.agentName).toBe('Bruno Carvalho');
  expect(team.FULLSTACK_DEVELOPER?.agentName).toBe('Natália Freitas');

  await item.getByTestId('team-flow-revise').click();
  await expect(item).toContainText('Escreva o ajuste');
  await item.getByTestId('team-flow-revise-text').fill('Sem bibliotecas novas.');
  await item.getByTestId('team-flow-revise').click();
  await expect(item.getByTestId('team-flow-arch')).toContainText('Arquitetura v2');
  await expect(item).toContainText('(2ª vez)');

  await item.getByTestId('team-flow-approve').click();
  await expect(item.getByTestId('team-flow-status')).toHaveText('Parou');
  await expect(item.getByTestId('team-flow-failure')).toContainText('git push falhou');
  await item.getByTestId('team-flow-retry').click();
  await expect(item.getByTestId('team-flow-status')).toHaveText('PR aberto');
  await expect(item.getByTestId('team-flow-retry')).toHaveCount(0);
  await expect(item.getByTestId('team-flow-step')).toHaveCount(9);
  await expect(item.getByTestId('team-flow-pr')).toHaveAttribute(
    'href',
    'https://github.com/acme/loja/pull/7',
  );
  await expect(item.getByTestId('team-flow-arch')).toHaveCount(0);
  await expect(item.getByTestId('team-flow-cancel')).toHaveCount(0);
});

test('agents at work show a speech bubble and stay at their desk (stage 4)', async ({ page }) => {
  test.slow();
  const RUNNER = 'http://127.0.0.1:8787';
  const TOKEN = 'e2e-runner-token-0123456789abcdef0123456789';
  const zero = {
    runs: 0,
    runsWithoutUsage: 0,
    inputTokens: 0,
    outputTokens: 0,
    cacheReadTokens: 0,
    cacheCreationTokens: 0,
    costUsd: 0,
  };
  let working = true;
  let nataliaId = '';
  await page.route(`${RUNNER}/**`, async (route) => {
    const url = new URL(route.request().url());
    if (url.pathname === '/health') {
      return route.fulfill({ json: { ok: true, engine: 'fake', running: 1 } });
    }
    if (route.request().headers().authorization !== `Bearer ${TOKEN}`) {
      return route.fulfill({ status: 401, json: { error: 'não autorizado' } });
    }
    if (url.pathname === '/activity') {
      return route.fulfill({
        json: {
          agents: working
            ? [
                {
                  employeeId: nataliaId,
                  floorId: 'floor.1',
                  agentName: 'Natália Freitas',
                  role: 'FULLSTACK_DEVELOPER',
                  runId: 'run_1',
                  status: 'RUNNING',
                  summary: 'Implementação · Calculadora de gorjeta',
                  detail: 'Edit · src/tip.js',
                  since: '2026-12-16T10:00:00Z',
                },
              ]
            : [],
        },
      });
    }
    return route.fulfill({
      json: {
        since: '2026-11-16T00:00:00Z',
        until: '2026-12-16T00:00:00Z',
        estimate: true,
        currency: 'USD',
        totals: zero,
        byFloor: [],
        byAgent: [],
        byDay: [],
        byModel: [],
      },
    });
  });
  nataliaId = await page.evaluate(() => {
    const sim = (window as unknown as { __sim: { getState: () => { employees: object } } }).__sim;
    const all = Object.values(sim.getState().employees) as { id: string; name: string }[];
    return all.find((e) => e.name === 'Natália Freitas')?.id ?? '';
  });
  expect(nataliaId).not.toBe('');

  await page.getByTestId('cam-room').selectOption('room.finance');
  await page.getByTestId('books-token').fill(TOKEN);
  await page.getByTestId('books-connect-submit').click();
  await expect(page.getByTestId('books-runs')).toHaveText('0');

  // The next poll (every 5 s) marks her busy: bubble with the step and the last tool.
  const bubble = page.getByTestId('agent-bubble');
  await expect(bubble).toContainText('Implementação · Calculadora de gorjeta', { timeout: 15_000 });
  await expect(bubble).toContainText('Edit · src/tip.js');
  await page.getByTestId('tab-team').click();
  await page
    .getByTestId('employee-list')
    .getByRole('button', { name: /Natália Freitas/ })
    .click();
  await expect(page.getByTestId('inspector-agent-activity')).toContainText('Implementação');
  const intent = await page.evaluate((id) => {
    const sim = (window as unknown as { __sim: { getState: () => { employees: object } } }).__sim;
    const e = (sim.getState().employees as Record<string, { routineIntent: string }>)[id];
    return e?.routineIntent;
  }, nataliaId);
  expect(intent).toBe('DESK');

  // Work done: the bubble goes away.
  working = false;
  await expect(bubble).toHaveCount(0, { timeout: 15_000 });
  await expect(page.getByTestId('inspector-agent-activity')).toHaveCount(0);
});
