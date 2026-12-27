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
    projects: Record<
      string,
      { repository: string | null; client: string | null; kind: string; floorId: string }
    >;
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
  // Two AI-agent teams (ADR-0014), six per floor, the accountant (ADR-0015) and the
  // nine of the content house (ADR-0025).
  expect(people.filter((e) => e.agent?.engine === 'CLAUDE_CODE')).toHaveLength(22);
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
  await page.getByTestId('project-client').fill('Cliente X');
  await page.getByTestId('project-repository').fill('not a repo');
  await page.getByTestId('project-submit').click();
  await expect(page.getByTestId('project-form-error')).toContainText('dono/nome');
  await page.getByTestId('project-repository').fill('acme/loja');
  await page.getByTestId('project-submit').click();
  await expect(page.getByTestId('project-repo')).toHaveText('acme/loja');
});

test('the accountant reads what the agents spent from the runner', async ({ page }) => {
  test.slow();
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
    if (new URL(req.url()).pathname === '/finance') {
      const empty = (month: string) => ({
        month,
        incomeCents: 0,
        expenseCents: 0,
        balanceCents: 0,
        byCategory: [],
      });
      return route.fulfill({
        json: {
          month: '2026-12',
          today: '2026-12-16',
          summary: empty('2026-12'),
          previous: empty('2026-11'),
          entries: [],
          recurring: [],
          budgets: {},
          reports: [],
          categories: { expense: ['Mercado'], income: ['Salário'] },
        },
      });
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
  // Marcos's card only connects and opens the Finance window; the spend lives there.
  await expect(books.getByTestId('books-connected')).toBeVisible();
  await expect(books.getByTestId('books-runs')).toHaveCount(0);
  await books.getByTestId('finance-open').click();
  const fin = page.getByTestId('finance');
  await fin.getByTestId('finance-tab-agents').click();
  await expect(fin.getByTestId('books-runs')).toHaveText('3');
  await expect(fin.getByTestId('books-cost')).toContainText('2,50');
  await expect(fin.getByTestId('books-floor-floor.1')).toContainText('1,50');
  await expect(fin.getByTestId('books-floor-floor.2')).toContainText('1,00');
  await expect(fin.getByTestId('books-agents')).toContainText('Letícia Nunes');
  await expect(fin.getByTestId('books-days').locator('span')).toHaveCount(2);
  // The token travels in a header only.
  expect(seen.some((u) => u.includes(TOKEN))).toBe(false);

  await fin.getByTestId('books-period-7').click();
  await expect(fin.getByTestId('books-cost')).toContainText('1,00');
  expect(seen.filter((u) => u.includes('/ledger')).at(-1)).toContain('days=7');

  // The connection is remembered (floor-1 vault) after a reload.
  await page.reload();
  await page.getByTestId('cam-room').selectOption('room.finance');
  await expect(page.getByTestId('books-connected')).toBeVisible();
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
    if (url.pathname === '/plans') return route.fulfill({ json: { plans: [] } });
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
    if (new URL(route.request().url()).pathname === '/github/account') {
      return route.fulfill({ json: { account: { login: 'gabriel', name: null, repos: [] } } });
    }
    return route.fulfill({ status: 404, json: { error: 'não encontrado' } });
  });

  // A project with a repository, before the runner is connected.
  await page.getByTestId('cam-room').selectOption('room.engineering');
  await page.getByTestId('project-new').click();
  await page.getByTestId('project-client').fill('Cliente X');
  await page.getByTestId('project-repository').fill('acme/loja');
  await page.getByTestId('project-submit').click();
  const project = () => page.getByTestId('project-item').filter({ hasText: 'acme/loja' });
  await expect(project()).toBeVisible();
  await expect(page.getByTestId('team-flows-offline')).toBeVisible();
  await expect(project().getByTestId('project-new-task')).toHaveCount(0);

  // Connect the runner where it lives: the accountant's books (floor-1 vault).
  await page.getByTestId('cam-room').selectOption('room.finance');
  await page.getByTestId('books-token').fill(TOKEN);
  await page.getByTestId('books-connect-submit').click();
  await expect(page.getByTestId('books-connected')).toBeVisible();

  await page.getByTestId('cam-room').selectOption('room.engineering');
  await project().getByTestId('project-open').click();
  const flows = page.getByTestId('team-tasks');
  // Plans and one-off tasks have their own tabs.
  await flows.getByTestId('team-tab-tasks').click();
  await expect(flows).toContainText('Nenhuma tarefa avulsa');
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
  // The 1st floor's pipeline (ADR-0021): designers, no architect, QA or code reviewer.
  expect(team.UI_DESIGNER?.agentName).toBe('Aline Moraes');
  expect(team.DESIGN_REVIEWER?.agentName).toBe('Gustavo Reis');
  expect(team.SOFTWARE_ARCHITECT).toBeUndefined();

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

test('the director asks for a plan, edits and approves it, and follows its steps', async ({
  page,
}) => {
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
  const item = (title: string, status = 'PENDING', extra: Record<string, unknown> = {}) => ({
    id: `item_${title.length}`,
    title,
    description: `Entregar ${title}.`,
    status,
    flowId: null,
    pullRequestUrl: null,
    pullRequestNumber: null,
    startedAt: null,
    finishedAt: null,
    ...extra,
  });
  let plan: Record<string, unknown> | null = null;
  let flow: Record<string, unknown> | null = null;
  const bodies: Record<string, unknown> = {};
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
    if (url.pathname === '/flows') return route.fulfill({ json: { flows: flow ? [flow] : [] } });
    if (url.pathname === '/plans' && req.method() === 'GET') {
      // The product owner "finishes" planning by the next poll.
      if (plan?.status === 'PLANNING') {
        plan = {
          ...plan,
          status: 'AWAITING_APPROVAL',
          items: [item('Catálogo'), item('Carrinho e checkout')],
          planning: [
            {
              runId: 'run_po',
              agentName: 'Bruno Carvalho',
              status: 'DONE',
              startedAt: '2026-12-16T10:00:00Z',
              finishedAt: '2026-12-16T10:01:00Z',
              document: 'Hoje o repositório só tem o README.',
            },
          ],
          spentUsd: 0.4,
        };
      }
      return route.fulfill({ json: { plans: plan ? [plan] : [] } });
    }
    if (url.pathname === '/plans' && req.method() === 'POST') {
      bodies.start = req.postDataJSON();
      plan = {
        id: 'plan_e2e',
        request: bodies.start,
        status: 'PLANNING',
        items: [],
        planning: [],
        feedback: [],
        approvedAt: null,
        spentUsd: 0,
        error: null,
        createdAt: '2026-12-16T10:00:00Z',
        finishedAt: null,
      };
      return route.fulfill({ status: 202, json: { plan } });
    }
    const action = /^\/plans\/plan_e2e\/(\w+)$/.exec(url.pathname)?.[1];
    if (action && plan) {
      bodies[action] = req.postData() ? req.postDataJSON() : null;
      if (action === 'items') {
        const list = (bodies.items as { items: Array<{ title: string }> }).items;
        plan = { ...plan, items: list.map((i) => item(i.title)) };
      }
      if (action === 'approve') {
        const [first, ...rest] = plan.items as Array<Record<string, unknown>>;
        flow = {
          id: 'flow_plan',
          request: { ...(plan.request as object), title: 'Etapa 1/1: Catálogo', description: 'd' },
          branch: 'agents/flow_plan',
          status: 'AWAITING_APPROVAL',
          steps: [],
          feedback: [],
          reworks: 0,
          pullRequestUrl: null,
          error: null,
          createdAt: '2026-12-16T10:05:00Z',
        };
        plan = {
          ...plan,
          status: 'RUNNING',
          approvedAt: 'x',
          items: [{ ...first, status: 'IN_PROGRESS', flowId: 'flow_plan' }, ...rest],
        };
      }
      if (action === 'budget') {
        plan = {
          ...plan,
          request: {
            ...(plan.request as object),
            budgetUsd: (bodies.budget as { budgetUsd: number }).budgetUsd,
          },
        };
      }
      if (action === 'retry') {
        flow = {
          ...flow,
          status: 'SUCCEEDED',
          pullRequestUrl: 'https://github.com/acme/loja/pull/9',
        };
        const [first, ...rest] = plan.items as Array<Record<string, unknown>>;
        plan = {
          ...plan,
          status: 'RUNNING',
          error: null,
          items: [
            {
              ...first,
              status: 'WAITING_MERGE',
              pullRequestUrl: 'https://github.com/acme/loja/pull/9',
              pullRequestNumber: 9,
            },
            ...rest,
          ],
        };
      }
      return route.fulfill({ json: { plan } });
    }
    if (new URL(route.request().url()).pathname === '/github/account') {
      return route.fulfill({ json: { account: { login: 'gabriel', name: null, repos: [] } } });
    }
    return route.fulfill({ status: 404, json: { error: 'não encontrado' } });
  });

  // Runner connected in the accountant's books; a project with a repository.
  await page.getByTestId('cam-room').selectOption('room.finance');
  await page.getByTestId('books-token').fill(TOKEN);
  await page.getByTestId('books-connect-submit').click();
  await expect(page.getByTestId('books-connected')).toBeVisible();
  await page.getByTestId('cam-room').selectOption('room.engineering');
  await page.getByTestId('project-new').click();
  await page.getByTestId('project-client').fill('Cliente X');
  await page.getByTestId('project-repository').fill('acme/loja');
  await page.getByTestId('project-submit').click();
  const project = page.getByTestId('project-item').filter({ hasText: 'acme/loja' });
  await project.getByTestId('project-open').click();
  const modal = page.getByTestId('team-tasks');

  // The goal goes to the product owner with the floor's team and the limit.
  await modal.getByTestId('plan-new').click();
  await modal.getByTestId('plan-submit').click();
  await expect(modal.getByTestId('plan-form-error')).toContainText('objetivo');
  await modal.getByTestId('plan-goal').fill('v1 da loja: catálogo, carrinho e checkout');
  await modal.getByTestId('plan-budget').fill('3');
  await modal.getByTestId('plan-submit').click();
  // (Planning ends at the stand-in's next poll; the "Planejando" state may be too quick to see.)
  await expect(modal.getByTestId('plan-detail')).toBeVisible();
  const start = bodies.start as Record<string, unknown>;
  expect(start).toMatchObject({ floorId: 'floor.1', repository: 'acme/loja', budgetUsd: 3 });
  expect((start.team as Record<string, { agentName: string }>).PRODUCT_OWNER?.agentName).toBe(
    'Bruno Carvalho',
  );

  // The director trims the plan and approves it.
  await expect(modal.getByTestId('plan-status')).toHaveText('Aguardando sua aprovação', {
    timeout: 15_000,
  });
  await expect(modal.getByTestId('plan-doc')).toContainText('só tem o README');
  // Steps one by one: a number per step, the chosen one below.
  await expect(modal.getByTestId('plan-step-chip')).toHaveCount(2);
  await expect(modal.getByTestId('plan-draft-title')).toHaveValue('Catálogo');
  // The platform says it waits for the director, wherever he is.
  await expect(page.getByTestId('attention-bar')).toContainText('plano pronto para você aprovar');
  await expect(modal.getByTestId('team-tab-plans')).toContainText('1');
  if (process.env.E2E_SHOTS) await page.screenshot({ path: 'test-results/plan-approval.png' });
  await modal.getByTestId('plan-step-chip').nth(1).click();
  await expect(modal.getByTestId('plan-draft-title')).toHaveValue('Carrinho e checkout');
  await modal.getByTestId('plan-draft-remove').click();
  await expect(modal.getByTestId('plan-step-chip')).toHaveCount(1);
  await modal.getByTestId('plan-approve').click();
  expect(bodies.items).toEqual({
    items: [{ title: 'Catálogo', description: 'Entregar Catálogo.' }],
  });
  await expect(modal.getByTestId('plan-status')).toHaveText('Em execução');
  await expect(modal.getByTestId('plan-item-status')).toHaveText('Arquitetura espera você');

  // The step is a team task: its window leads back to the plan.
  await modal.getByTestId('plan-item-open').click();
  await expect(modal.getByTestId('team-flow-status')).toHaveText('Aguardando sua aprovação');
  await modal.getByTestId('flow-back-plan').click();

  // The limit pauses the plan; the director raises it and resumes.
  // (The route handler changes `plan`; TypeScript does not see it.)
  plan = {
    ...(plan as unknown as Record<string, unknown>),
    status: 'PAUSED',
    error: 'limite de US$ 3.00 atingido',
  };
  await expect(modal.getByTestId('plan-error')).toContainText('limite de US$ 3.00', {
    timeout: 15_000,
  });
  await modal.getByTestId('plan-budget-edit').click();
  await modal.getByTestId('plan-budget-input').fill('10');
  await modal.getByTestId('plan-budget-save').click();
  await expect(modal.getByTestId('plan-spent')).toContainText('US$ 10,00');
  expect(bodies.budget).toEqual({ budgetUsd: 10 });
  await modal.getByTestId('plan-retry').click();
  await expect(modal.getByTestId('plan-item-status')).toHaveText('Esperando seu merge');
  await expect(modal.getByTestId('plan-item-pr')).toHaveAttribute(
    'href',
    'https://github.com/acme/loja/pull/9',
  );

  // The room's card says what the plan waits for; the room itself shows the alert.
  await page.keyboard.press('Escape');
  await expect(project.getByTestId('project-team')).toHaveText(
    /Etapa 1\/1 · PR #9 espera seu merge/,
  );
  await expect(page.getByTestId('attention-bar')).toContainText('PR #9 espera seu merge');
  await expect(page.getByTestId('room-attention')).toContainText('Precisa de atenção');
  if (process.env.E2E_SHOTS) await page.screenshot({ path: 'test-results/room-attention.png' });
  // "Abrir" goes straight to the plan.
  await page.getByTestId('attention-open').click();
  await expect(page.getByTestId('team-tasks').getByTestId('plan-detail')).toBeVisible();
});

test('epics: the director approves the tech lead breakdown and follows tasks and PRs on the board', async ({
  page,
}) => {
  test.setTimeout(240_000);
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
  const dev = { employeeId: 'emp_dev', agentName: 'Natália Freitas' };
  const task = (
    id: string,
    title: string,
    status: string,
    extra: Record<string, unknown> = {},
  ) => ({
    id,
    title,
    description: `Fazer ${title}.`,
    dependsOn: [],
    ui: false,
    status,
    assignee: dev,
    flowId: null,
    pullRequestUrl: null,
    pullRequestNumber: null,
    startedAt: null,
    finishedAt: null,
    ...extra,
  });
  const epic = (id: string, title: string, status: string, tasks: unknown[], doc?: string) => ({
    id,
    title,
    description: `Entregar ${title}.`,
    status,
    flowId: null,
    pullRequestUrl: null,
    pullRequestNumber: null,
    startedAt: null,
    finishedAt: null,
    tasks,
    breakdown: doc
      ? [
          {
            runId: 'run_tl',
            agentName: 'Igor Batista',
            status: 'DONE',
            startedAt: '2026-12-16T10:00:00Z',
            finishedAt: null,
            document: doc,
          },
        ]
      : [],
  });
  let plan: Record<string, unknown> | null = null;
  let approved: unknown = null;
  const makePlan = (projectId: string) => ({
    id: 'plan_ep',
    request: {
      floorId: 'floor.1',
      repository: 'acme/loja',
      projectId,
      projectName: 'Cliente X',
      goal: 'v1 da loja',
      budgetUsd: 5,
      mode: 'epics',
    },
    status: 'RUNNING',
    items: [
      epic('item_a', 'Catálogo', 'IN_PROGRESS', [
        task('t1', 'Modelo de produto', 'WAITING_MERGE', {
          pullRequestUrl: 'https://github.com/acme/loja/pull/11',
          pullRequestNumber: 11,
        }),
        task('t2', 'Página de lista', 'IN_PROGRESS', { ui: true }),
        task('t3', 'Filtro por preço', 'PENDING', { dependsOn: ['t1'] }),
      ]),
      epic(
        'item_b',
        'Carrinho',
        'AWAITING_APPROVAL',
        [
          task('t4', 'Modelo do carrinho', 'PENDING'),
          task('t5', 'Botão adicionar', 'PENDING', { dependsOn: ['t4'], ui: true }),
          task('t6', 'Resumo', 'PENDING', { dependsOn: ['t5'] }),
        ],
        'Arquitetura: módulo cart/ com estado local.',
      ),
    ],
    planning: [
      {
        runId: 'run_po',
        agentName: 'Bruno Carvalho',
        status: 'DONE',
        startedAt: '2026-12-16T09:00:00Z',
        finishedAt: null,
        document: 'Análise.',
      },
    ],
    feedback: [],
    approvedAt: 'x',
    spentUsd: 0.5,
    error: null,
    createdAt: '2026-12-16T09:00:00Z',
    finishedAt: null,
  });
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
    if (url.pathname === '/flows') return route.fulfill({ json: { flows: [] } });
    if (url.pathname === '/plans') return route.fulfill({ json: { plans: plan ? [plan] : [] } });
    if (url.pathname === '/plans/plan_ep/epics/item_b/approve' && plan) {
      approved = req.postDataJSON();
      const items = plan.items as Array<Record<string, unknown>>;
      plan = { ...plan, items: [items[0], { ...items[1], status: 'IN_PROGRESS' }] };
      return route.fulfill({ json: { plan } });
    }
    if (url.pathname === '/github/account') {
      return route.fulfill({ json: { account: { login: 'gabriel', name: null, repos: [] } } });
    }
    return route.fulfill({ status: 404, json: { error: 'não encontrado' } });
  });

  await page.getByTestId('cam-room').selectOption('room.finance');
  await page.getByTestId('books-token').fill(TOKEN);
  await page.getByTestId('books-connect-submit').click();
  await expect(page.getByTestId('books-connected')).toBeVisible();
  await page.getByTestId('cam-room').selectOption('room.engineering');
  await page.getByTestId('project-new').click();
  await page.getByTestId('project-client').fill('Cliente X');
  await page.getByTestId('project-repository').fill('acme/loja');
  await page.getByTestId('project-submit').click();
  const projectId = await sim(
    page,
    (s) => Object.entries(s.getState().projects).find(([, p]) => p.repository === 'acme/loja')?.[0],
  );
  plan = makePlan(projectId as string);

  // The platform tells the epic to approve and each open task PR.
  const bar = page.getByTestId('attention-bar');
  await expect(bar).toContainText('épico "Carrinho" para aprovar', { timeout: 40_000 });

  // The board, from the project card: epics as lanes, tasks with the developer and the PR.
  const project = page.getByTestId('project-item').filter({ hasText: 'acme/loja' });
  await project.getByTestId('project-board').click();
  const modal = page.getByTestId('team-tasks');
  await expect(modal.getByTestId('board-lane')).toHaveCount(2);
  await expect(modal.getByTestId('board-count-merge')).toHaveText('1');
  const merge = modal.locator('[data-testid="board-card"][data-column="merge"]');
  await expect(merge).toContainText('Modelo de produto');
  await expect(merge).toContainText('Natália Freitas');
  await expect(merge.getByTestId('board-card-pr')).toHaveAttribute(
    'href',
    'https://github.com/acme/loja/pull/11',
  );
  await expect(
    modal.locator('[data-testid="board-card"][data-column="todo"]').first(),
  ).toContainText('espera o merge de: Modelo de produto');
  await expect(modal.getByTestId('board').getByText('Dono: ').first()).toBeVisible();
  if (process.env.E2E_SHOTS) await page.screenshot({ path: 'test-results/board.png' });

  // The epic waits in the plan: the tech lead's architecture and tasks; one is dropped.
  await modal.getByTestId('team-tab-plans').click();
  const approval = modal.getByTestId('epic-approval');
  await expect(approval.getByTestId('epic-doc')).toContainText('módulo cart/');
  await expect(approval.getByTestId('epic-task')).toHaveCount(3);
  await expect(approval.getByTestId('epic-task').nth(1)).toContainText('depois de 1');
  if (process.env.E2E_SHOTS) await page.screenshot({ path: 'test-results/epic-approval.png' });
  await approval.getByTestId('epic-task-toggle').nth(2).click();
  await approval.getByTestId('epic-approve').click();
  expect(approved).toEqual({
    tasks: [
      {
        title: 'Modelo do carrinho',
        description: 'Fazer Modelo do carrinho.',
        ui: false,
        dependsOn: [],
      },
      { title: 'Botão adicionar', description: 'Fazer Botão adicionar.', ui: true, dependsOn: [1] },
    ],
  });
  await expect(modal.getByTestId('epic-approval')).toHaveCount(0);

  // GitHub comes from the runner's .env: no token field in Connections.
  await page.keyboard.press('Escape');
  await page.getByTestId('dock-connections').click();
  const conn = page.getByTestId('connections-modal');
  await expect(conn.getByTestId('github-floor.1-via-runner')).toBeVisible();
  await expect(conn.getByTestId('github-floor.1-token')).toHaveCount(0);
  await page.keyboard.press('Escape');

  // A plan of a project created in another browser: both alerts still open it.
  plan = makePlan('prj_de_outro_navegador');
  await expect(bar).toContainText('épico "Carrinho" para aprovar', { timeout: 40_000 });
  await bar.getByTestId('attention-open').click();
  await expect(modal.getByTestId('team-other-browser')).toContainText('acme/loja');
  await expect(modal.getByTestId('epic-approve')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(modal).toHaveCount(0);
  // It bounces, so the click does not wait for it to stand still.
  await page.getByTestId('room-attention').dispatchEvent('click');
  await expect(modal.getByTestId('epic-approve')).toBeVisible();
});

test('a new floor-1 project can get a brand-new repository from the runner', async ({ page }) => {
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
  const created: unknown[] = [];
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
    if (url.pathname === '/flows') return route.fulfill({ json: { flows: [] } });
    if (url.pathname === '/plans') return route.fulfill({ json: { plans: [] } });
    if (url.pathname === '/repos' && req.method() === 'POST') {
      const body = req.postDataJSON() as { name: string };
      created.push(body);
      return route.fulfill({
        status: 201,
        json: {
          repository: {
            fullName: `gabriel/${body.name}`,
            url: `https://github.com/gabriel/${body.name}`,
          },
        },
      });
    }
    if (new URL(route.request().url()).pathname === '/github/account') {
      return route.fulfill({ json: { account: { login: 'gabriel', name: null, repos: [] } } });
    }
    return route.fulfill({ status: 404, json: { error: 'não encontrado' } });
  });

  // Without the runner, only an existing repository can be given.
  await page.getByTestId('cam-room').selectOption('room.engineering');
  await page.getByTestId('project-new').click();
  await expect(page.getByTestId('project-repo-create')).toHaveCount(0);

  await page.getByTestId('cam-room').selectOption('room.finance');
  await page.getByTestId('books-token').fill(TOKEN);
  await page.getByTestId('books-connect-submit').click();
  await expect(page.getByTestId('books-connected')).toBeVisible();
  await page.getByTestId('cam-room').selectOption('room.engineering');
  await page.getByTestId('project-new').click();
  await page.getByTestId('project-repo-create').click();
  // A missing name stops the form before anything is created on GitHub.
  await page.getByTestId('project-submit').click();
  await expect(page.getByTestId('project-form-error')).toHaveText('Informe o nome do repositório.');
  expect(created).toHaveLength(0);
  await page.getByTestId('project-new-repo-name').fill('Padaria Pão Quente');
  await expect(page.getByText('Será criado como padaria-pao-quente')).toBeVisible();
  await page.getByTestId('project-client').fill('Seu Zé');
  await page.getByTestId('project-submit').click();
  const project = page.getByTestId('project-item').filter({ hasText: 'padaria-pao-quente' });
  await expect(project.getByTestId('project-repo')).toHaveText('gabriel/padaria-pao-quente');
  expect(created).toEqual([
    {
      floorId: 'floor.1',
      name: 'padaria-pao-quente',
      description: 'Seu Zé',
      private: true,
    },
  ]);

  // Floor 2 never offers it.
  await page.getByTestId('floor-floor.2').click();
  await page.getByTestId('cam-room').selectOption('f2.room.engineering');
  await page.getByTestId('project-new').click();
  await expect(page.getByTestId('project-repo-create')).toHaveCount(0);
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
  await expect(page.getByTestId('books-connected')).toBeVisible();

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

test('the director keeps his month in the Financeiro window and asks Marcos for an analysis', async ({
  page,
}) => {
  // Many steps, each paced by the 3D scene's frames (software WebGL in CI).
  test.setTimeout(180_000);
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
  // A tiny stand-in for the runner's finance book (the real one is tested in apps/runner).
  type Entry = { id: string; date: string; kind: string; amountCents: number; category: string };
  const entries: Array<Entry & { description: string; recurringId: null; createdAt: string }> = [];
  const recurring: Array<Record<string, unknown>> = [];
  const budgets: Record<string, number> = {};
  const reports: Array<Record<string, unknown>> = [];
  let accountCents: number | null = null;
  let expected: Array<Record<string, unknown>> = [];
  const posts: Array<{ path: string; body: Record<string, unknown> }> = [];
  const months: string[] = [];
  const cents = (n: unknown) => Math.round(Number(n) * 100);
  const summary = (month: string) => {
    const of = entries.filter((e) => e.date.startsWith(month));
    const sum = (k: string) =>
      of.filter((e) => e.kind === k).reduce((t, e) => t + e.amountCents, 0);
    const cats = new Set([
      ...of.filter((e) => e.kind === 'EXPENSE').map((e) => e.category),
      ...Object.keys(budgets),
    ]);
    return {
      month,
      incomeCents: sum('INCOME'),
      expenseCents: sum('EXPENSE'),
      balanceCents: sum('INCOME') - sum('EXPENSE'),
      byCategory: [...cats].map((category) => ({
        category,
        spentCents: of
          .filter((e) => e.kind === 'EXPENSE' && e.category === category)
          .reduce((t, e) => t + e.amountCents, 0),
        budgetCents: budgets[category] ?? null,
      })),
    };
  };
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
          totals: { ...zero, runs: 1, costUsd: 0.42 },
          byFloor: [],
          byAgent: [],
          byDay: [],
          byModel: [],
        },
      });
    }
    if (url.pathname === '/activity') return route.fulfill({ json: { agents: [] } });
    if (url.pathname === '/flows') return route.fulfill({ json: { flows: [] } });
    if (url.pathname === '/plans') return route.fulfill({ json: { plans: [] } });
    if (url.pathname === '/finance') {
      const month = url.searchParams.get('month') ?? '';
      months.push(month);
      // Marcos finishes on the next look.
      for (const r of reports) {
        if (r.status === 'RUNNING' && r.seen) {
          Object.assign(r, {
            status: 'DONE',
            document:
              '## Resumo\nVocê gastou pouco com lazer.\n## Alertas\nLazer passou do orçamento.',
            costUsd: 0.12,
          });
        }
        r.seen = true;
      }
      const prev = (() => {
        const [y, m] = month.split('-').map(Number) as [number, number];
        return m === 1 ? `${y - 1}-12` : `${y}-${String(m - 1).padStart(2, '0')}`;
      })();
      return route.fulfill({
        json: {
          month,
          today: url.searchParams.get('today'),
          summary: summary(month),
          previous: summary(prev),
          entries: entries.filter((e) => e.date.startsWith(month)),
          recurring,
          budgets,
          reports: reports.filter((r) => r.month === month),
          expected,
          usuals: [
            {
              id: 'usu_1',
              name: 'Fraldas',
              category: 'Filhos',
              monthlyCents: 18_000,
              createdAt: 'x',
            },
          ],
          notes: [{ id: 'note_1', text: 'Praia em janeiro, 5 dias', createdAt: 'x' }],
          outlook: [
            {
              month,
              incomeCents: 0,
              fixedCents: 0,
              plannedCents: 0,
              usualCents: 6_000,
              leftCents: -6_000,
              expectedIncomeCents: 0,
              expectedExpenseCents: 0,
              endCents: 62_647,
              endIfExpectedCents: 112_647,
            },
          ],
          forecast: {
            today: url.searchParams.get('today'),
            basis: 'month',
            cycleStart: `${month}-01`,
            nextPayday: `${month}-28`,
            daysLeft: 5,
            incomeCents: 0,
            spentCents: 0,
            plannedExpenseCents: 0,
            plannedIncomeCents: 0,
            pendingExpenseCents: 0,
            pendingIncomeCents: 0,
            accountCents,
            expectedIncomeCents: expected.reduce((t, x) => t + Number(x.amountCents), 0),
            expectedExpenseCents: 0,
            ifExpectedCents: 118_647,
            ifExpectedPerDayCents: 23_729,
            availableCents: accountCents ?? 0,
            perDayCents: 0,
            perWeekCents: 0,
            avgDailyCents: 0,
            projectedCents: 0,
            status: 'ok',
          },
          categories: {
            expense: ['Moradia', 'Alimentação', 'Lazer', 'Ferramentas e IA', 'Outros'],
            income: ['Salário', 'Freela', 'Outros'],
          },
        },
      });
    }
    if (url.pathname.startsWith('/finance/') && req.method() === 'POST') {
      const path = url.pathname.slice('/finance/'.length);
      const body = req.postDataJSON() as Record<string, unknown>;
      posts.push({ path, body });
      if (path === 'entries') {
        entries.push({
          id: `ent_${entries.length}`,
          date: String(body.date),
          kind: String(body.kind),
          amountCents: cents(body.amount),
          category: String(body.category),
          description: String(body.description),
          recurringId: null,
          createdAt: new Date().toISOString(),
        });
      } else if (path === 'expected') {
        expected.push({ ...body, id: 'exp_1', amountCents: cents(body.amount), createdAt: 'x' });
      } else if (path === 'expected/exp_1/confirm') {
        expected = [];
      } else if (path === 'balance') {
        accountCents = cents(body.amount);
      } else if (path === 'budgets') {
        budgets[String(body.category)] = cents(body.monthly);
      } else if (path === 'recurring') {
        recurring.push({
          id: 'rec_1',
          ...body,
          amountCents: cents(body.amount),
          startMonth: String(body.today).slice(0, 7),
          active: true,
          createdAt: 'x',
        });
      } else if (path === 'recurring/rec_1') {
        Object.assign(recurring[0] ?? {}, { active: body.active });
      } else if (path === 'reports') {
        reports.push({
          id: 'rep_1',
          month: body.month,
          status: 'RUNNING',
          runId: 'run_1',
          agentName: (body.accountant as { agentName: string }).agentName,
          document: null,
          error: null,
          costUsd: null,
          createdAt: new Date().toISOString(),
          finishedAt: null,
        });
      }
      return route.fulfill({ status: 201, json: { ok: true, value: null } });
    }
    if (new URL(route.request().url()).pathname === '/github/account') {
      return route.fulfill({ json: { account: { login: 'gabriel', name: null, repos: [] } } });
    }
    return route.fulfill({ status: 404, json: { error: 'não encontrado' } });
  });

  await page.getByTestId('cam-room').selectOption('room.finance');
  await expect(page.getByTestId('finance-open')).toHaveCount(0);
  await page.getByTestId('books-token').fill(TOKEN);
  await page.getByTestId('books-connect-submit').click();
  await page.getByTestId('finance-open').click();
  const fin = page.getByTestId('finance');
  await expect(fin.getByTestId('finance-expense')).toHaveText(/R\$\s0,00/);
  const thisMonth = months.at(-1) as string;

  // The account balance: told by the director, never read from a bank.
  await expect(fin.getByTestId('finance-account-value')).toHaveText('Não informado');
  await fin.getByTestId('finance-account-edit').click();
  await fin.getByTestId('finance-account-input').fill('686,47');
  await fin.getByTestId('finance-account-save').click();
  await expect(fin.getByTestId('finance-account-value')).toHaveText(/686,47/);
  expect(posts.pop()).toMatchObject({ path: 'balance', body: { amount: 686.47 } });

  await expect(fin.getByTestId('finance-outlook-month')).toContainText('626,47');
  await expect(fin.getByTestId('finance-usuals')).toContainText('Fraldas');
  await expect(fin.getByTestId('finance-notes')).toContainText('Praia em janeiro');
  if (process.env.E2E_SHOTS) await page.screenshot({ path: 'test-results/finance-overview.png' });

  // Money that may come: apart from the entries, with the margin, until he says it came.
  await fin.getByTestId('finance-tab-entries').click();
  await fin.getByTestId('finance-kind-INCOME').click();
  await fin.getByTestId('finance-entry-amount').fill('500');
  await fin.getByTestId('finance-entry-uncertain').check();
  await fin.getByTestId('finance-entry-submit').click();
  await expect(fin.getByTestId('finance-entry-uncertain')).not.toBeChecked();
  await fin.getByTestId('finance-tab-overview').click();
  await expect(fin.getByTestId('finance-expected-item')).toContainText('500,00');
  await expect(fin.getByTestId('finance-if-expected')).toContainText('1.186,47');
  await fin.getByTestId('finance-expected-yes').click();
  await expect(fin.getByTestId('finance-expected')).toHaveCount(0);
  expect(posts.splice(0).map((p) => p.path)).toEqual(['expected', 'expected/exp_1/confirm']);

  // Entries: a bad amount never leaves the browser.
  await fin.getByTestId('finance-tab-entries').click();
  await fin.getByTestId('finance-entry-amount').fill('abc');
  await fin.getByTestId('finance-entry-submit').click();
  await expect(fin.getByTestId('finance-entry-error')).toContainText('maior que zero');
  expect(posts).toHaveLength(0);
  await fin.getByTestId('finance-entry-amount').fill('45,90');
  await fin.getByTestId('finance-entry-category').selectOption('Lazer');
  await fin.getByTestId('finance-entry-description').fill('Cinema');
  await fin.getByTestId('finance-entry-submit').click();
  await expect(fin.getByTestId('finance-entry')).toHaveCount(1);
  await fin.getByTestId('finance-kind-INCOME').click();
  await fin.getByTestId('finance-entry-amount').fill('5.000');
  await fin.getByTestId('finance-entry-category').selectOption('Freela');
  await fin.getByTestId('finance-entry-submit').click();
  await expect(fin.getByTestId('finance-entry')).toHaveCount(2);
  expect(posts[0]).toMatchObject({
    path: 'entries',
    body: { kind: 'EXPENSE', amount: 45.9, category: 'Lazer', description: 'Cinema' },
  });
  expect(String(posts[0]?.body.date)).toMatch(new RegExp(`^${thisMonth}-\\d{2}$`));
  expect(posts[1]?.body).toMatchObject({ kind: 'INCOME', amount: 5000, category: 'Freela' });

  // Budget: Lazer at R$ 30 is already over.
  await fin.getByTestId('finance-tab-budget').click();
  await fin.getByTestId('finance-budget-Lazer').fill('30');
  await fin.getByTestId('finance-budget-Lazer').press('Enter');
  await expect.poll(() => budgets.Lazer).toBe(3000);
  await fin.getByTestId('finance-tab-overview').click();
  await expect(fin.getByTestId('finance-income')).toHaveText(/5\.000,00/);
  await expect(fin.getByTestId('finance-expense')).toHaveText(/45,90/);
  await expect(fin.getByTestId('finance-balance')).toHaveText(/4\.954,10/);
  await expect(fin.getByTestId('finance-over')).toHaveCount(1);

  // Recurring: added, then paused (the whole item goes back with active false).
  await fin.getByTestId('finance-tab-recurring').click();
  await fin.getByTestId('finance-recurring-name').fill('Claude Max');
  await fin.getByTestId('finance-recurring-amount').fill('550');
  await fin.getByTestId('finance-recurring-category').selectOption('Ferramentas e IA');
  await fin.getByTestId('finance-recurring-day').selectOption('10');
  await fin.getByTestId('finance-recurring-submit').click();
  await expect(fin.getByTestId('finance-recurring-item')).toContainText('Claude Max');
  await expect(fin.getByTestId('finance-recurring-total')).toHaveText(/550,00 por mês/);
  await fin.getByTestId('finance-recurring-toggle').click();
  await expect(fin.getByTestId('finance-recurring-item')).toContainText('pausado');
  expect(posts.at(-1)).toMatchObject({
    path: 'recurring/rec_1',
    body: { name: 'Claude Max', amount: 550, dayOfMonth: 10, active: false },
  });

  // The agents' spend moved here too.
  await fin.getByTestId('finance-tab-agents').click();
  await expect(fin.getByTestId('books-cost')).toContainText('0,42');

  // Marcos analyses the month.
  await fin.getByTestId('finance-tab-marcos').click();
  await fin.getByTestId('finance-report-ask').click();
  await expect(fin.getByTestId('finance-report-doc')).toContainText('Lazer passou do orçamento', {
    timeout: 15_000,
  });
  expect(posts.find((p) => p.path === 'reports')?.body).toMatchObject({
    month: thisMonth,
    accountant: { agentName: 'Marcos Oliveira' },
  });

  // Another month is another page of the book.
  await fin.getByTestId('finance-next').click();
  await expect.poll(() => months.at(-1)).not.toBe(thisMonth);
  await expect(fin.getByTestId('finance-report')).toContainText('Nenhuma análise');
});

test('the director prepares a client meeting and the system transcribes it live', async ({
  page,
}) => {
  test.setTimeout(180_000);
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
  // A stand-in runner keeping one meeting (the real one is tested in apps/runner).
  type M = Record<string, unknown> & {
    id: string;
    status: string;
    segments: Array<Record<string, unknown>>;
  };
  const meetings: M[] = [];
  const posts: Array<{ path: string; body: unknown }> = [];
  const summary = ({ segments, ...m }: M) => ({ ...m, segmentCount: segments.length });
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
    if (url.pathname === '/flows') return route.fulfill({ json: { flows: [] } });
    if (url.pathname === '/plans') return route.fulfill({ json: { plans: [] } });
    if (url.pathname === '/repos') {
      const body = req.postDataJSON() as { name: string };
      posts.push({ path: '/repos', body });
      return route.fulfill({
        status: 201,
        json: {
          repository: {
            fullName: `gabriel/${body.name}`,
            url: `https://github.com/gabriel/${body.name}`,
          },
        },
      });
    }
    if (url.pathname === '/stt/token') {
      posts.push({ path: '/stt/token', body: null });
      return route.fulfill({
        status: 503,
        json: { error: 'ELEVENLABS_API_KEY não configurada no runner' },
      });
    }
    if (url.pathname === '/meetings/agenda') {
      posts.push({ path: '/meetings/agenda', body: req.postDataJSON() });
      return route.fulfill({
        json: { agenda: ['Entender como os pedidos chegam', 'Prazo', 'Próximos passos'] },
      });
    }
    if (url.pathname === '/meetings' && req.method() === 'GET') {
      return route.fulfill({ json: { meetings: meetings.map(summary) } });
    }
    if (url.pathname === '/meetings' && req.method() === 'POST') {
      const body = req.postDataJSON() as Record<string, unknown>;
      posts.push({ path: '/meetings', body });
      const m: M = {
        ...body,
        id: 'mtg_e2e1',
        status: 'SCHEDULED',
        segments: [],
        calendar: null,
        insights: [],
        assist: {
          cursor: 0,
          pending: null,
          objectiveReachedAt: null,
          busy: false,
          lastRunAt: null,
          error: null,
        },
        briefing: null,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
        startedAt: null,
        endedAt: null,
      };
      meetings.unshift(m);
      return route.fulfill({ status: 201, json: { meeting: summary(m) } });
    }
    const hit = /^\/meetings\/(mtg_\w+)(?:\/(\w+))?$/.exec(url.pathname);
    const m = hit ? meetings.find((x) => x.id === hit[1]) : undefined;
    if (hit && m) {
      const action = hit[2];
      if (!action) {
        const after = Number(url.searchParams.get('after') ?? 0);
        return route.fulfill({
          json: { meeting: { ...summary(m), segments: m.segments.slice(after) } },
        });
      }
      const body = req.postDataJSON() as { segments?: Array<Record<string, unknown>> } | null;
      posts.push({ path: `/meetings/${action}`, body });
      if (action === 'start') m.status = 'LIVE';
      if (action === 'end') {
        m.status = 'ENDED';
        // The minutes start by themselves (Sonnet on the real runner).
        const at = new Date().toISOString();
        const base = { error: null, at };
        m.minutes = { ...base, status: 'RUNNING', text: null, outcome: null, planGoal: null };
        setTimeout(() => {
          m.minutes = {
            ...base,
            status: 'READY',
            text: '## O que foi acordado\n- Site com pedidos pelo WhatsApp\n- Entrega em março',
            outcome: 'PLAN',
            planGoal:
              'Site da Padaria do Zé com cardápio e pedidos pelo WhatsApp, pronto em março.',
          };
        }, 1500);
      }
      if (action === 'calendar') m.calendar = body;
      if (action === 'briefing') {
        const at = new Date().toISOString();
        m.briefing = { status: 'RUNNING', text: null, error: null, at };
        // The helper (Sonnet on the real runner) finishes a moment later.
        setTimeout(() => {
          m.briefing = {
            status: 'READY',
            text: '## Em uma frase\nPadaria quer pedidos pelo WhatsApp.\n- Pergunte o volume',
            error: null,
            at,
          };
        }, 1500);
        return route.fulfill({ status: 202, json: { meeting: summary(m) } });
      }
      if (action === 'segments') {
        for (const s of body?.segments ?? []) {
          m.segments.push({ ...s, id: `S${m.segments.length + 1}`, receivedAt: 'x' });
        }
        // The live helper (Haiku on the real runner) reads the new lines.
        const insight = {
          id: 'I1',
          kind: 'alert',
          title: 'Não prometa prazo ainda',
          body: 'O escopo do WhatsApp não está claro.',
          sourceIds: ['S2'],
          resolution: null as string | null,
          createdAt: 'x',
          resolvedAt: null,
        };
        const assist = m.assist as Record<string, unknown>;
        if (m.segments.length >= 3) {
          m.insights = [{ ...insight, resolution: 'Prazo combinado: março' }];
          Object.assign(assist, { cursor: 3, pending: [], objectiveReachedAt: 'x' });
        } else if (m.segments.length >= 2) {
          m.insights = [insight];
          Object.assign(assist, { cursor: 2, pending: ['Orçamento', 'Prazo de entrega'] });
        }
        return route.fulfill({ json: { count: m.segments.length } });
      }
      return route.fulfill({ json: { meeting: summary(m) } });
    }
    if (new URL(route.request().url()).pathname === '/github/account') {
      return route.fulfill({ json: { account: { login: 'gabriel', name: null, repos: [] } } });
    }
    return route.fulfill({ status: 404, json: { error: 'não encontrado' } });
  });

  // Without the runner the room only explains.
  await page.getByTestId('cam-room').selectOption('room.meeting');
  await expect(page.getByTestId('meetings-offline')).toBeVisible();
  await page.getByTestId('cam-room').selectOption('room.finance');
  await page.getByTestId('books-token').fill(TOKEN);
  await page.getByTestId('books-connect-submit').click();
  await expect(page.getByTestId('books-connected')).toBeVisible();
  await page.getByTestId('cam-room').selectOption('room.meeting');
  await page.getByTestId('meeting-new').click();

  const dlg = page.getByTestId('meeting');
  // No project chosen = a possible new client.
  await expect(dlg.getByTestId('meeting-project')).toHaveValue('');
  await dlg.getByTestId('meeting-submit').click();
  await expect(dlg.getByTestId('meeting-form-error')).toHaveText('Diga com quem é a reunião.');
  await dlg.getByTestId('meeting-client').fill('Padaria do Zé');
  await dlg.getByTestId('meeting-agenda-suggest').click();
  await expect(dlg.getByTestId('meeting-form-error')).toContainText('Escreva o objetivo');
  await dlg.getByTestId('meeting-objective').fill('Apresentar o site e sair com o sim.');
  await dlg.getByTestId('meeting-context').fill('Hoje anota pedidos no caderno.');
  // The helper suggests topics from the objective; the director edits them.
  await dlg.getByTestId('meeting-agenda-suggest').click();
  await expect(dlg.getByTestId('meeting-agenda')).toHaveValue(
    'Entender como os pedidos chegam\nPrazo\nPróximos passos',
  );
  expect(posts.find((p) => p.path === '/meetings/agenda')?.body).toEqual({
    kind: 'LEAD',
    objective: 'Apresentar o site e sair com o sim.',
    context: 'Hoje anota pedidos no caderno.',
    projectName: null,
    repository: null,
    clientName: 'Padaria do Zé',
  });
  await dlg.getByTestId('meeting-agenda').fill('Prazo\nPreço\n');
  // Always in the future: a past day cannot be booked in the office agenda.
  const day = new Date(Date.now() + 2 * 86_400_000);
  const pad = (n: number) => String(n).padStart(2, '0');
  await dlg
    .getByTestId('meeting-date')
    .fill(`${day.getFullYear()}-${pad(day.getMonth() + 1)}-${pad(day.getDate())}`);
  await dlg.getByTestId('meeting-time').fill('14:30');
  await dlg.getByTestId('meeting-duration').selectOption('45');
  await dlg.getByTestId('meeting-submit').click();
  await expect(dlg.getByTestId('meeting-view-status')).toHaveText('Marcada');
  const created = posts.find((p) => p.path === '/meetings')?.body as Record<string, unknown>;
  expect(created).toMatchObject({
    floorId: 'floor.1',
    kind: 'LEAD',
    title: 'Reunião · Padaria do Zé',
    clientName: 'Padaria do Zé',
    projectId: null,
    agenda: ['Prazo', 'Preço'],
    durationMinutes: 45,
  });
  const at = new Date(String(created.scheduledAt));
  expect([at.getDate(), at.getHours(), at.getMinutes()]).toEqual([day.getDate(), 14, 30]);
  // Google is not connected here: the receptionist books it in the office agenda.
  await expect(dlg.getByTestId('meeting-view-calendar')).toHaveText('Na agenda do escritório');
  expect(posts.find((p) => p.path === '/meetings/calendar')?.body).toEqual({
    source: 'LOCAL',
    eventId: null,
    link: null,
  });
  const booked = await sim(page, (s) =>
    Object.values(s.getState().agenda).filter((a) => a.title === 'Reunião · Padaria do Zé'),
  );
  expect(booked).toHaveLength(1);

  // Before the call, the helper writes a briefing (in the background on the runner).
  const assist = dlg.getByTestId('meeting-assist');
  await expect(assist.getByTestId('meeting-objective-done')).toHaveCount(0);
  await assist.getByTestId('meeting-briefing-ask').click();
  await expect(assist.getByTestId('meeting-briefing-running')).toBeVisible();
  await expect(assist.getByTestId('meeting-briefing')).toContainText(
    'Padaria quer pedidos pelo WhatsApp.',
  );
  expect(posts.some((p) => p.path === '/meetings/briefing')).toBe(true);

  // No ElevenLabs key: it says so before asking for the microphone.
  await dlg.getByTestId('meeting-listen').click();
  await expect(dlg.getByTestId('meeting-error')).toContainText('ELEVENLABS_API_KEY');
  expect(posts.some((p) => p.path === '/meetings/start')).toBe(false);

  // Listening with the test capture (no microphone, tab or ElevenLabs in E2E).
  await page.evaluate(() => {
    (window as unknown as { __meetingTest: object }).__meetingTest = { fakeCapture: true };
  });
  await dlg.getByTestId('meeting-listen').click();
  await expect(dlg.getByTestId('meeting-view-status')).toHaveText('Escutando');
  await page.evaluate(() => {
    const hook = (window as unknown as { __meetingTest: { emit: (s: string, t: string) => void } })
      .__meetingTest;
    hook.emit('ME', 'Bom dia, Zé! Vamos ver o site?');
    hook.emit('CLIENT', 'Bom dia. Quero receber pedidos pelo WhatsApp.');
  });
  await expect(dlg.getByTestId('meeting-line')).toHaveCount(2);
  await expect(dlg.getByTestId('meeting-line').nth(1)).toContainText(
    'Cliente: Bom dia. Quero receber pedidos pelo WhatsApp.',
  );
  const sent = posts.find((p) => p.path === '/meetings/segments')?.body as {
    segments: Array<{ speaker: string; text: string }>;
  };
  expect(sent.segments.map((s) => [s.speaker, s.text])).toEqual([
    ['ME', 'Bom dia, Zé! Vamos ver o site?'],
    ['CLIENT', 'Bom dia. Quero receber pedidos pelo WhatsApp.'],
  ]);
  // Live hints: an alert tied to the client's line, and what the objective still needs.
  const hint = assist.getByTestId('meeting-insight');
  await expect(hint).toHaveCount(1);
  await expect(hint).toHaveAttribute('data-kind', 'alert');
  await expect(hint).toContainText('Não prometa prazo ainda');
  await expect(hint).toContainText('Quero receber pedidos pelo WhatsApp.');
  await expect(assist.getByTestId('meeting-pending')).toContainText('Orçamento');
  // The conversation settles it and reaches the objective.
  await page.evaluate(() => {
    const hook = (window as unknown as { __meetingTest: { emit: (s: string, t: string) => void } })
      .__meetingTest;
    hook.emit('CLIENT', 'Pode ser para março, fechado.');
  });
  await expect(assist.getByTestId('meeting-objective-done')).toHaveText(
    'Objetivo da chamada cumprido',
  );
  await expect(assist.getByTestId('meeting-insight')).toHaveCount(0);
  await expect(assist.getByTestId('meeting-insight-resolved')).toHaveCount(1);

  await dlg.getByTestId('meeting-end').click();
  await expect(dlg.getByTestId('meeting-view-status')).toHaveText('Encerrada');
  // Ending writes the minutes; the scope was agreed, so the next step is a plan.
  await expect(assist.getByTestId('meeting-minutes-running')).toBeVisible();
  await expect(assist.getByTestId('meeting-minutes')).toContainText('Entrega em março');
  await expect(assist.getByTestId('meeting-outcome')).toHaveText('Próximo passo: plano');
  await expect(assist.getByTestId('meeting-plan-repo')).toHaveValue('padaria-do-ze');
  await assist.getByTestId('meeting-plan-create').click();
  // New client: private repository + project, then "Novo plano" already filled in.
  const team = page.getByTestId('team-tasks');
  await expect(team.getByTestId('plan-goal')).toHaveValue(
    'Site da Padaria do Zé com cardápio e pedidos pelo WhatsApp, pronto em março.',
  );
  expect(posts.find((p) => p.path === '/repos')?.body).toMatchObject({
    floorId: 'floor.1',
    name: 'padaria-do-ze',
    private: true,
  });
  const project = await sim(page, (s) =>
    Object.values(s.getState().projects).find((p) => p.repository === 'gabriel/padaria-do-ze'),
  );
  expect(project).toMatchObject({ client: 'Padaria do Zé', kind: 'FREELANCE', floorId: 'floor.1' });
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('meeting-item')).toContainText('Encerrada');
  // The browser logs the deliberate missing-key 503s; nothing else may fail.
  const errors = consoleErrors.get(page) ?? [];
  const rest = errors.filter((e) => !e.includes('status of 503'));
  errors.splice(0, errors.length, ...rest);
});
