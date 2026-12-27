import { expect, type Page, test } from '@playwright/test';
import { openApp } from './setup.ts';

/**
 * Voice call with the receptionist (ADR-0020). The runner, the browser's speech recognition
 * and its speech synthesis are stand-ins: no Claude, no microphone, no audio.
 */
const RUNNER = 'http://127.0.0.1:8787';
const TOKEN = 'e2e-runner-token-0123456789abcdef0123456789';

/** Fake Web Speech API: recognition hears one fixed sentence; synthesis "speaks" by timers. */
function installSpeechStubs() {
  const w = window as unknown as Record<string, unknown>;
  const log = {
    spoken: [] as string[],
    cancels: 0,
    recognitions: 0,
    aborts: 0,
    utterances: ['O que tenho hoje?'] as string[],
  };
  w.__speech = log;
  class Utterance {
    text: string;
    voice: unknown = null;
    lang = '';
    rate = 1;
    pitch = 1;
    onstart: ((e: unknown) => void) | null = null;
    onend: ((e: unknown) => void) | null = null;
    onerror: ((e: unknown) => void) | null = null;
    onboundary: ((e: unknown) => void) | null = null;
    constructor(text: string) {
      this.text = text;
    }
  }
  let timers: number[] = [];
  w.SpeechSynthesisUtterance = Utterance;
  Object.defineProperty(window, 'speechSynthesis', {
    configurable: true,
    value: {
      getVoices: () => [{ name: 'Maria (teste)', lang: 'pt-BR', localService: true }],
      addEventListener() {},
      removeEventListener() {},
      speak(u: Utterance) {
        log.spoken.push(u.text);
        const words = u.text.split(' ').length;
        timers.push(
          window.setTimeout(() => {
            u.onstart?.({});
            let i = 0;
            const iv = window.setInterval(() => {
              if (i++ >= words) {
                window.clearInterval(iv);
                u.onend?.({});
              } else u.onboundary?.({ name: 'word' });
            }, 120);
            timers.push(iv);
          }, 50),
        );
      },
      cancel() {
        log.cancels += 1;
        for (const t of timers) {
          window.clearTimeout(t);
          window.clearInterval(t);
        }
        timers = [];
      },
    },
  });
  class Recognition {
    lang = '';
    continuous = false;
    interimResults = false;
    maxAlternatives = 1;
    onresult: ((e: unknown) => void) | null = null;
    onerror: ((e: unknown) => void) | null = null;
    onend: (() => void) | null = null;
    private t: number[] = [];
    start() {
      log.recognitions += 1;
      const result = (text: string, isFinal: boolean) => ({
        resultIndex: 0,
        results: [Object.assign([{ transcript: text }], { isFinal })],
      });
      // What the director "says", one sentence per listening; silence when there is none.
      const said = log.utterances.shift();
      if (!said) {
        this.t.push(
          window.setTimeout(() => {
            this.onerror?.({ error: 'no-speech' });
            this.onend?.();
          }, 400),
        );
        return;
      }
      this.t.push(
        window.setTimeout(() => this.onresult?.(result(said.slice(0, 11), false)), 100),
        // The rest only comes after a pause, longer than the browser's own cut.
        window.setTimeout(() => this.onresult?.(result(said, true)), 2100),
      );
    }
    stop() {
      this.onend?.();
    }
    abort() {
      log.aborts += 1;
      for (const t of this.t) window.clearTimeout(t);
    }
  }
  w.webkitSpeechRecognition = Recognition;
  w.SpeechRecognition = Recognition;
}

type Turn = {
  profileId: string;
  text: string;
  context: string;
  history: unknown[];
  turnId: string;
  today?: string;
};

async function standInRunner(page: Page) {
  const turns: Turn[] = [];
  const financePosts: string[] = [];
  const teamPosts: Array<{ path: string; body: unknown }> = [];
  let speechAsks = 0;
  let delayMs = 0;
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
      const zero = {
        runs: 0,
        runsWithoutUsage: 0,
        inputTokens: 0,
        outputTokens: 0,
        cacheReadTokens: 0,
        cacheCreationTokens: 0,
        costUsd: 0,
      };
      return route.fulfill({
        json: {
          since: '2026-12-01T00:00:00Z',
          until: '2026-12-20T00:00:00Z',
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
    if (url.pathname === '/finance' && req.method() === 'GET') {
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
          today: '2026-12-21',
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
    if (url.pathname.startsWith('/finance/') && req.method() === 'POST') {
      financePosts.push(url.pathname);
      return route.fulfill({ status: 201, json: { ok: true, value: null } });
    }
    if (url.pathname === '/flows' && req.method() === 'GET') {
      return route.fulfill({ json: { flows: [] } });
    }
    if (url.pathname === '/plans' && req.method() === 'GET') {
      return route.fulfill({ json: { plans: [] } });
    }
    if (
      req.method() === 'POST' &&
      (url.pathname === '/flows' ||
        url.pathname === '/plans' ||
        url.pathname === '/repos' ||
        url.pathname.endsWith('/cancel'))
    ) {
      const body = req.postData() ? req.postDataJSON() : null;
      teamPosts.push({ path: url.pathname, body });
      if (url.pathname === '/repos') {
        return route.fulfill({
          status: 201,
          json: { repository: { fullName: `gabriel/${body.name}`, url: 'https://github.com/x' } },
        });
      }
      const stamp = { createdAt: '2026-12-21T10:00:00Z', error: null, feedback: [] };
      if (url.pathname.startsWith('/plans')) {
        return route.fulfill({
          status: 202,
          json: {
            plan: {
              id: 'plan_1',
              request: body ?? {},
              status: url.pathname.endsWith('/cancel') ? 'CANCELLED' : 'PLANNING',
              items: [],
              planning: [],
              approvedAt: null,
              spentUsd: 0,
              finishedAt: null,
              ...stamp,
            },
          },
        });
      }
      return route.fulfill({
        status: 202,
        json: {
          flow: {
            id: 'flow_1',
            request: body ?? {
              projectId: 'x',
              projectName: 'Loja da Ana',
              title: 'Página inicial',
            },
            branch: 'agents/flow_1',
            status: url.pathname.endsWith('/cancel') ? 'CANCELLED' : 'RUNNING',
            steps: [],
            reworks: 0,
            pullRequestUrl: null,
            ...stamp,
          },
        },
      });
    }
    if (url.pathname === '/conversations/turn') {
      const body = req.postDataJSON() as Turn;
      turns.push(body);
      if (body.profileId === 'recruiter') {
        return route.fulfill({
          json: {
            turnId: body.turnId,
            runId: 'run_l',
            reply: 'Abri a vaga de Dev Frontend Sênior; eu entrevisto e contrato.',
            proposals: [],
            actions: [
              {
                kind: 'position_requested',
                role: 'FRONTEND_DEVELOPER',
                seniority: 'SENIOR',
                skills: ['React', 'TypeScript'],
              },
            ],
            ms: 600,
          },
        });
      }
      if (body.profileId === 'project_manager') {
        const first = body.text.includes('Loja da Ana');
        return route.fulfill({
          json: {
            turnId: body.turnId,
            runId: 'run_p',
            reply: first
              ? 'Abri a Loja da Ana e já passei a primeira tarefa para a equipe.'
              : 'Preparei o repositório e o plano; confirme para eu começar.',
            proposals: [],
            actions: first
              ? [
                  {
                    kind: 'project_requested',
                    name: 'Loja da Ana',
                    client: 'Ana Souza',
                    repository: 'acme/loja-ana',
                    description: 'Loja virtual',
                  },
                  {
                    kind: 'task_requested',
                    project: 'Loja da Ana',
                    title: 'Página inicial',
                    description: 'Vitrine com os produtos.',
                  },
                ]
              : [
                  {
                    kind: 'repo_requested',
                    repoName: 'padaria-ze',
                    projectName: 'Padaria do Zé',
                    client: 'Zé',
                    description: 'Site da padaria',
                  },
                  {
                    kind: 'plan_requested',
                    project: 'Padaria do Zé',
                    goal: 'Site com cardápio e pedidos',
                    budgetUsd: 5,
                  },
                ],
            ms: 500,
          },
        });
      }
      if (body.profileId === 'accountant') {
        return route.fulfill({
          json: {
            turnId: body.turnId,
            runId: 'run_m',
            reply: 'Anotei cinquenta reais no mercado.',
            proposals: [],
            actions: [
              {
                kind: 'entry_added',
                entry: {
                  id: 'ent_1',
                  date: body.today,
                  kind: 'EXPENSE',
                  amountCents: 5000,
                  category: 'Mercado',
                  description: 'Compras',
                  recurringId: null,
                  createdAt: 'x',
                },
              },
            ],
            ms: 700,
          },
        });
      }
      if (delayMs) await new Promise((r) => setTimeout(r, delayMs));
      const task = body.text.includes('contador');
      try {
        await route.fulfill({
          json: {
            turnId: body.turnId,
            runId: `run_${turns.length}`,
            reply: task
              ? 'Deixei a tarefa pronta para você confirmar.'
              : 'Hoje você não tem nada marcado na agenda.',
            proposals: task
              ? [{ kind: 'task', title: 'Ligar para o contador', priority: 'HIGH' }]
              : [],
            ms: 900,
          },
        });
      } catch {
        // The browser hung up (interrupted): nothing to answer.
      }
      return;
    }
    if (url.pathname === '/conversations/speech') {
      speechAsks += 1;
      // No ElevenLabs key on this runner: the browser voice takes over.
      return route.fulfill({ status: 503, json: { error: 'voz ElevenLabs não configurada' } });
    }
    if (new URL(route.request().url()).pathname === '/github/account') {
      return route.fulfill({ json: { account: { login: 'gabriel', name: null, repos: [] } } });
    }
    return route.fulfill({ status: 404, json: { error: 'não encontrado' } });
  });
  return {
    financePosts,
    teamPosts,
    speechAsks: () => speechAsks,
    turns,
    slow: (ms: number) => {
      delayMs = ms;
    },
  };
}

const errors = new WeakMap<Page, string[]>();

test.beforeEach(async ({ page }) => {
  const list: string[] = [];
  errors.set(page, list);
  page.on('pageerror', (e) => list.push(e.message));
  page.on('console', (m) => {
    // An interrupted turn aborts its request on purpose; the runner has no ElevenLabs key.
    const speechFallback = m.location().url.includes('/conversations/speech');
    if (m.type() === 'error' && !m.text().includes('ERR_ABORTED') && !speechFallback) {
      list.push(m.text());
    }
  });
  await page.addInitScript(installSpeechStubs);
  await openApp(page, { demo: false, tab: 'team' });
  await expect(page.getByTestId('company-name')).toBeVisible();
});

test.afterEach(async ({ page }) => {
  expect(errors.get(page)).toEqual([]);
});

const speech = (page: Page) =>
  page.evaluate(
    () =>
      (
        window as unknown as {
          __speech: { spoken: string[]; cancels: number; aborts: number; recognitions: number };
        }
      ).__speech,
  );

test('the director talks to the receptionist by voice and by text', async ({ page }) => {
  test.slow();
  const runner = await standInRunner(page);

  // Connect the runner where it lives (the accountant's books).
  const list = page.getByTestId('employee-list');
  await list.getByRole('button', { name: /Marcos Oliveira/ }).click();
  await page.getByTestId('books-token').fill(TOKEN);
  await page.getByTestId('books-connect-submit').click();
  await expect(page.getByTestId('books-connected')).toBeVisible();

  await list.getByRole('button', { name: /Danielly Laise/ }).click();
  await page.getByTestId('inspector-call').click();
  const call = page.getByTestId('call-modal');
  await expect(call).toBeVisible();
  await expect(call.getByRole('img', { name: /Danielly Laise, aguardando/ })).toBeVisible();
  await expect(call.getByTestId('call-state')).toHaveAttribute('data-state', 'idle');

  // The browser would send audio to its own service: the director allows it once; then the
  // mic is always on (no button to talk).
  const mic = call.getByTestId('call-mic');
  await expect(mic).toBeDisabled();
  await call.getByTestId('call-allow-remote').click();
  await expect(mic).toHaveText(/Mutar/);
  await expect(call.getByTestId('call-state')).toHaveAttribute('data-state', /listening|thinking/);

  // He pauses in the middle: nothing is sent. "Terminei de falar" skips the last wait.
  const done = call.getByTestId('call-done');
  await expect(call.getByTestId('call-caption')).toContainText('O que tenho');
  await page.waitForTimeout(1000);
  expect(runner.turns).toHaveLength(0);
  await expect(call.getByTestId('call-caption')).toContainText('O que tenho hoje?');
  await expect(call.getByTestId('call-pause')).toHaveValue('3000');
  await done.click();

  // One turn per final transcript, to the receptionist profile, with the agenda.
  await expect(call.getByTestId('call-msg-agent')).toHaveText(/nada marcado/);
  expect(runner.turns).toHaveLength(1);
  expect(runner.turns[0]).toMatchObject({ profileId: 'receptionist', text: 'O que tenho hoje?' });
  expect(runner.turns[0]?.context).toContain('Agenda do diretor');
  expect(runner.turns[0]).not.toHaveProperty('allowedTools');

  // She speaks (mouth moves), then goes back to rest.
  await expect(call.getByTestId('call-state')).toHaveAttribute('data-state', 'speaking');
  await expect(call.getByTestId('call-caption')).toContainText('nada marcado');
  // When she is done, the mic opens again by itself (silence: it keeps listening).
  await expect(call.getByTestId('call-state')).toHaveAttribute('data-state', 'listening', {
    timeout: 10_000,
  });
  expect((await speech(page)).spoken).toEqual(['Hoje você não tem nada marcado na agenda.']);
  expect(runner.turns).toHaveLength(1);
  await expect(call.getByText('Não ouvi')).toHaveCount(0);

  // Muting stops listening until the director unmutes.
  await mic.click();
  await expect(mic).toHaveText(/mutado/);
  await expect(mic).toHaveAttribute('aria-pressed', 'true');
  await expect(call.getByTestId('call-state')).toHaveAttribute('data-state', 'idle');
  const heard = (await speech(page)).recognitions;
  await page.waitForTimeout(1200);
  expect((await speech(page)).recognitions).toBe(heard);
  // ElevenLabs was asked first; without a key the call says so and uses the browser voice.
  expect(runner.speechAsks()).toBe(1);
  await expect(call.getByTestId('call-notice')).toContainText('Voz do ElevenLabs indisponível');
  await expect(call.getByTestId('call-timing')).toContainText('Última resposta em');

  // Text works too; a proposal only becomes a task after "Confirmar".
  await call.getByTestId('call-text').fill('Anota ligar para o contador');
  await call.getByTestId('call-send').click();
  const proposal = call.getByTestId('call-proposal');
  await expect(proposal).toContainText('Ligar para o contador');
  expect(runner.turns[1]?.history).toHaveLength(2);
  const before = await page.evaluate(
    () =>
      Object.values(
        (
          window as unknown as {
            __sim: { getState(): { directorTasks: Record<string, { title: string }> } };
          }
        ).__sim.getState().directorTasks,
      ).filter((t) => t.title === 'Ligar para o contador').length,
  );
  expect(before).toBe(0);
  await proposal.getByTestId('call-proposal-confirm').click();
  await expect(proposal).toHaveAttribute('data-status', 'done');
  const after = await page.evaluate(
    () =>
      Object.values(
        (
          window as unknown as {
            __sim: { getState(): { directorTasks: Record<string, { title: string }> } };
          }
        ).__sim.getState().directorTasks,
      ).filter((t) => t.title === 'Ligar para o contador').length,
  );
  expect(after).toBe(1);
});

test('interrupting drops the late answer and hanging up stops everything', async ({ page }) => {
  test.slow();
  const runner = await standInRunner(page);
  const list = page.getByTestId('employee-list');

  // Without the runner, the call explains and text still gets an answer… of error.
  await list.getByRole('button', { name: /Danielly Laise/ }).click();
  await page.getByTestId('inspector-call').click();
  const call = page.getByTestId('call-modal');
  await expect(call.getByTestId('call-no-runner')).toBeVisible();
  await call.getByTestId('call-text').fill('Oi');
  await call.getByTestId('call-send').click();
  await expect(call.getByTestId('call-error')).toContainText('Runner dos agentes não conectado');
  await call.getByTestId('call-end').click();
  await expect(call).toHaveCount(0);

  await list.getByRole('button', { name: /Marcos Oliveira/ }).click();
  await page.getByTestId('books-token').fill(TOKEN);
  await page.getByTestId('books-connect-submit').click();
  await expect(page.getByTestId('books-connected')).toBeVisible();

  await list.getByRole('button', { name: /Danielly Laise/ }).click();
  await page.getByTestId('inspector-call').click();
  runner.slow(1500);
  await call.getByTestId('call-text').fill('Qual meu próximo compromisso?');
  await call.getByTestId('call-send').click();
  await expect(call.getByTestId('call-state')).toHaveAttribute('data-state', 'thinking');
  await call.getByTestId('call-interrupt').click();
  await expect(call.getByTestId('call-state')).toHaveAttribute('data-state', /interrupted|idle/);
  await expect(call.getByTestId('call-state')).toHaveAttribute('data-state', 'idle');
  await page.waitForTimeout(2000);
  await expect(call.getByTestId('call-msg-agent')).toHaveCount(0);
  expect((await speech(page)).spoken).toEqual([]);

  // A turn in flight, then hang up: no voice, no listening, no window.
  await call.getByTestId('call-text').fill('E amanhã?');
  await call.getByTestId('call-send').click();
  await call.getByTestId('call-end').click();
  await expect(call).toHaveCount(0);
  await page.waitForTimeout(2000);
  const s = await speech(page);
  expect(s.spoken).toEqual([]);
  // The dropped answers never reached the voice (ElevenLabs or the browser's).
  expect(runner.speechAsks()).toBe(0);
  // The office is drawn again.
  await expect(page.getByTestId('call-modal')).toHaveCount(0);
});

test('Marcos books what the director says at once, with an undo (ADR-0021)', async ({ page }) => {
  test.slow();
  const runner = await standInRunner(page);
  const list = page.getByTestId('employee-list');
  await list.getByRole('button', { name: /Marcos Oliveira/ }).click();
  await page.getByTestId('books-token').fill(TOKEN);
  await page.getByTestId('books-connect-submit').click();
  await expect(page.getByTestId('books-connected')).toBeVisible();
  // His card no longer lists the agents' spend: that lives in the Finance window.
  await expect(page.getByTestId('books-runs')).toHaveCount(0);

  await page.getByTestId('inspector-call').click();
  const call = page.getByTestId('call-modal');
  await expect(call.getByRole('img', { name: /Marcos Oliveira/ })).toBeVisible();
  await call.getByTestId('call-text').fill('Gastei 50 no mercado');
  await call.getByTestId('call-send').click();
  const action = call.getByTestId('call-action');
  await expect(action).toContainText('Gasto lançado');
  await expect(action).toContainText('Mercado');
  // The browser sends only the clock and the day; the book comes from the runner.
  const sent = runner.turns.at(-1);
  expect(sent?.profileId).toBe('accountant');
  expect(sent?.today).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  expect(sent?.context).not.toContain('Agenda');

  await action.getByTestId('call-action-undo').click();
  await expect(action).toHaveAttribute('data-undone', 'true');
  expect(runner.financePosts).toEqual(['/finance/entries/ent_1/delete']);
});

test('Luana only opens job positions; Eduardo opens projects, tasks, repositories and plans (ADR-0022)', async ({
  page,
}) => {
  test.slow();
  const runner = await standInRunner(page);
  const list = page.getByTestId('employee-list');
  await list.getByRole('button', { name: /Marcos Oliveira/ }).click();
  await page.getByTestId('books-token').fill(TOKEN);
  await page.getByTestId('books-connect-submit').click();
  await expect(page.getByTestId('books-connected')).toBeVisible();

  type SimState = {
    projects: Record<
      string,
      {
        name: string;
        floorId: string;
        status: string;
        repository: string | null;
        client: string | null;
      }
    >;
    positions: Record<
      string,
      { role: string; status: string; recruiterId: string | null; seniority: string }
    >;
  };
  const sim = () =>
    page.evaluate(() =>
      (window as unknown as { __sim: { getState(): SimState } }).__sim.getState(),
    );

  // HR: people only. She opens the position at once, with "Fechar vaga".
  await list.getByRole('button', { name: /Luana Lima/ }).click();
  await page.getByTestId('inspector-call').click();
  let call = page.getByTestId('call-modal');
  await expect(call).toContainText('Projetos são com o gerente de projetos');
  await call.getByTestId('call-text').fill('Preciso de um dev frontend sênior');
  await call.getByTestId('call-send').click();
  const position = call.getByTestId('call-action');
  await expect(position).toContainText('Vaga aberta: Dev Frontend');
  expect(runner.turns.at(-1)?.context).toContain('Eduardo Santana: Gerente de Projetos');
  expect(runner.turns.at(-1)?.context).toContain('## Vagas abertas');
  const open = Object.values((await sim()).positions).filter((p) => p.status === 'OPEN');
  expect(open).toEqual([
    expect.objectContaining({ role: 'FRONTEND_DEVELOPER', seniority: 'SENIOR' }),
  ]);
  await position.getByTestId('call-action-undo').click();
  await expect(position).toContainText('Vaga fechada');
  expect(Object.values((await sim()).positions).filter((p) => p.status === 'OPEN')).toHaveLength(0);
  await call.getByTestId('call-end').click();

  // Projects: the manager opens the project and gives the team its first task at once.
  await list.getByRole('button', { name: /Eduardo Santana/ }).click();
  await page.getByTestId('inspector-call').click();
  call = page.getByTestId('call-modal');
  await call.getByTestId('call-text').fill('Abre a Loja da Ana e começa pela página inicial');
  await call.getByTestId('call-send').click();
  const actions = call.getByTestId('call-action');
  await expect(actions.nth(0)).toContainText('Projeto aberto no 1º andar: Loja da Ana');
  await expect(actions.nth(1)).toContainText('Tarefa para a equipe: "Página inicial"');
  expect(runner.turns.at(-1)?.profileId).toBe('project_manager');
  const project = Object.values((await sim()).projects).find((p) => p.name === 'Loja da Ana');
  expect(project).toMatchObject({
    floorId: 'floor.1',
    status: 'ACTIVE',
    repository: 'acme/loja-ana',
  });
  const flow = runner.teamPosts.find((p) => p.path === '/flows')?.body as {
    repository: string;
    projectName: string;
    team: Record<string, { agentName: string }>;
  };
  expect(flow).toMatchObject({ repository: 'acme/loja-ana', projectName: 'Loja da Ana' });
  expect(flow.team.UI_DESIGNER?.agentName).toBe('Aline Moraes');
  await actions.nth(1).getByTestId('call-action-undo').click();
  await expect(actions.nth(1)).toContainText('Cancelado');
  expect(runner.teamPosts.map((p) => p.path)).toContain('/flows/flow_1/cancel');

  // A new repository and a plan wait for "Confirmar".
  await call.getByTestId('call-text').fill('Cria o repositório da padaria e um plano');
  await call.getByTestId('call-send').click();
  const repo = actions.nth(2);
  const plan = actions.nth(3);
  await expect(repo).toContainText('Criar repositório privado "padaria-ze"');
  await expect(plan).toContainText('Começar plano em Padaria do Zé');
  expect(runner.teamPosts.some((p) => p.path === '/repos')).toBe(false);
  await repo.getByTestId('call-action-confirm').click();
  await expect(repo).toContainText('Repositório gabriel/padaria-ze criado');
  expect(runner.teamPosts.find((p) => p.path === '/repos')?.body).toMatchObject({
    floorId: 'floor.1',
    name: 'padaria-ze',
    private: true,
  });
  await plan.getByTestId('call-action-confirm').click();
  await expect(plan).toContainText('Plano pedido ao PO em Padaria do Zé');
  expect(runner.teamPosts.find((p) => p.path === '/plans')?.body).toMatchObject({
    repository: 'gabriel/padaria-ze',
    goal: 'Site com cardápio e pedidos',
    budgetUsd: 5,
  });
  expect(
    Object.values((await sim()).projects).find((p) => p.name === 'Padaria do Zé'),
  ).toMatchObject({
    client: 'Zé',
    repository: 'gabriel/padaria-ze',
  });
});
